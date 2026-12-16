
from pydantic import BaseModel
import os
import json
import re
import hashlib
from collections import OrderedDict

import pymupdf
from dotenv import load_dotenv
from google import genai
from google.genai import types
from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware


load_dotenv()

api_key = os.getenv("GEMINI_API_KEY")

client = (
    genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(timeout=20000)
    )
    if api_key
    else None
)

GEMINI_MODELS = [
    "gemini-3.8-flash",
    "gemini-3.5-flash-lite"
]


# 동일한 PDF 분석 결과를 재사용하는 디스크 캐시.
# 프롬프트와 Gemini 모델 설정은 변경하지 않는다.
PDF_CACHE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".cache", "pdf_analysis")
os.makedirs(PDF_CACHE_DIR, exist_ok=True)

# 동일한 신청자 정보·분석 결과로 반복 비교할 때만 재사용하는 메모리 캐시.
COMPARISON_CACHE_MAX_SIZE = 64
comparison_cache = OrderedDict()


def make_cache_key(value):
    serialized = json.dumps(
        value,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
        default=str
    )
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


def get_pdf_analysis_cache(file_hash):
    cache_path = os.path.join(PDF_CACHE_DIR, file_hash + ".json")
    if not os.path.isfile(cache_path):
        return None

    try:
        with open(cache_path, "r", encoding="utf-8") as cache_file:
            cached = json.load(cache_file)
        if not isinstance(cached, dict) or not isinstance(cached.get("analysis"), dict):
            return None
        return cached
    except (OSError, json.JSONDecodeError):
        return None


def save_pdf_analysis_cache(file_hash, payload):
    cache_path = os.path.join(PDF_CACHE_DIR, file_hash + ".json")
    temporary_path = cache_path + ".tmp"
    try:
        with open(temporary_path, "w", encoding="utf-8") as cache_file:
            json.dump(payload, cache_file, ensure_ascii=False)
        os.replace(temporary_path, cache_path)
    except OSError as error:
        print("PDF 분석 캐시 저장 실패:", repr(error))
        try:
            if os.path.exists(temporary_path):
                os.remove(temporary_path)
        except OSError:
            pass


def get_comparison_cache(cache_key):
    cached = comparison_cache.get(cache_key)
    if cached is None:
        return None
    comparison_cache.move_to_end(cache_key)
    return json.loads(json.dumps(cached, ensure_ascii=False))


def save_comparison_cache(cache_key, payload):
    comparison_cache[cache_key] = json.loads(json.dumps(payload, ensure_ascii=False))
    comparison_cache.move_to_end(cache_key)
    while len(comparison_cache) > COMPARISON_CACHE_MAX_SIZE:
        comparison_cache.popitem(last=False)



def generate_with_fallback(prompt, config=None):
    if not client:
        raise HTTPException(
            status_code=500,
            detail="Gemini API 키를 찾을 수 없습니다."
        )

    failures = []

    # 모델마다 한 번만 호출한다. 503/504가 나면 재시도 대기 없이 즉시 다음 모델로 전환한다.
    for model in GEMINI_MODELS:
        try:
            print(f"Gemini 모델 요청: {model}")

            response = client.models.generate_content(
                model=model,
                contents=prompt,
                config=config
            )

            if not response.text:
                raise ValueError("Gemini 응답 내용이 비어 있습니다.")

            print(f"Gemini 분석 성공: {model}")
            return response, model

        except Exception as error:
            error_text = repr(error)
            print(f"{model} 오류:", error_text)
            failures.append(f"{model}: {error_text}")
            # 같은 모델 재호출이나 sleep 없이 다음 모델로 바로 넘어간다.
            continue

    print("모든 Gemini 모델 호출 실패:", " | ".join(failures))
    raise HTTPException(
        status_code=503,
        detail="Gemini 서버 응답이 지연되거나 일시적으로 사용할 수 없습니다. 잠시 후 다시 시도해 주세요."
    )


def extract_pdf_text(contents):
    document = pymupdf.open(
        stream=contents,
        filetype="pdf"
    )

    page_count = len(document)
    page_texts = []

    for page_number, page in enumerate(document, start=1):
        page_content = page.get_text("text")
        page_content = re.sub(r"[ \t]+", " ", page_content)
        page_content = re.sub(r"\n{3,}", "\n\n", page_content)
        page_content = page_content.strip()

        if page_content:
            page_texts.append(
                f"[페이지 {page_number}]\n{page_content}"
            )

    document.close()

    return "\n\n".join(page_texts), page_count


def extract_student_eligibility_limits(pdf_text):
    """공고문 원문에서 대학생 계층의 기본 소득·자산 기준을 추출한다."""
    section_match = re.search(
        r"3\s*[-.]\s*1\.\s*대학생 계층(.*?)(?=3\s*[-.]\s*2\.\s*청년 계층|$)",
        pdf_text,
        re.S
    )
    section = section_match.group(1) if section_match else pdf_text

    income_limits = {}
    # PyMuPDF는 표의 '3인'과 금액을 서로 다른 줄로 추출할 수 있으므로
    # 줄 단위가 아닌 대학생 계층 전체 텍스트에서 공백·줄바꿈을 함께 처리한다.
    for match in re.finditer(
        r"(?<!\d)([1-6])\s*인\s+([0-9][0-9,]{5,})\s*원\s*이하",
        section
    ):
        member_count = int(match.group(1))
        amount = int(match.group(2).replace(",", ""))
        income_limits.setdefault(member_count, amount)

    asset_limit = None
    asset_match = re.search(
        r"신청자\s*본인의\s*총\s*자산가액\s*합산기준이\s*([0-9][0-9,]*)\s*만원\s*이하",
        section
    )
    if asset_match:
        asset_limit = int(asset_match.group(1).replace(",", "")) * 10000

    # PDF 텍스트 추출 결과가 줄바꿈으로 분리된 경우를 위한 보조 추출
    if asset_limit is None:
        asset_match = re.search(
            r"본인의\s*총\s*자산가액.{0,80}?([0-9][0-9,]*)\s*만원\s*이하",
            section,
            re.S
        )
        if asset_match:
            asset_limit = int(asset_match.group(1).replace(",", "")) * 10000

    return {
        "income_limits": income_limits,
        "asset_limit": asset_limit,
        "asset_scope": "applicant_only" if asset_limit is not None else None,
        "source": "공고문 원문 자동 추출"
    }


# 대학생 계층의 누락 정보에 따른 판정 결과 보정

def correct_student_comparison(result, profile, analysis):
    if profile.get("status") != "대학생":
        return result

    income_text = str(analysis.get("income_condition", ""))
    asset_text = str(analysis.get("asset_condition", ""))

    # 부모 정보가 명시적으로 제외된 경우에는 입력을 요구하지 않는다.
    parent_excluded_pattern = (
        r"부모.{0,25}(제외|미포함|포함하지 않|산정하지 않|반영하지 않|합산하지 않)"
        r"|(제외|미포함|포함하지 않|산정하지 않|반영하지 않|합산하지 않).{0,25}부모"
    )
    parent_included_pattern = (
        r"부모.{0,25}(포함|합산|산정|반영)"
        r"|(본인\s*(및|과|\+)\s*부모)"
        r"|(부모\s*(및|와|\+)\s*본인)"
    )

    def parent_scope_requires_input(text, is_asset=False):
        # '부모 자산은 제외'처럼 명시적으로 제외한 경우
        if re.search(parent_excluded_pattern, text):
            return False

        # 대학생 본인 자산으로 명확히 한정하고 부모 포함 문구가 없는 경우
        applicant_only = bool(
            re.search(r"(대학생\s*본인|신청자\s*본인|본인\s*명의)", text)
        )
        explicitly_included = bool(re.search(parent_included_pattern, text))
        mentions_parent = "부모" in text

        if is_asset and applicant_only and not explicitly_included:
            return False

        # 부모가 명시적으로 포함되었거나, 부모 산정 범위가 언급되어 모호한 경우 확인 필요
        return explicitly_included or mentions_parent

    parent_income_required = parent_scope_requires_input(income_text)
    parent_assets_required = parent_scope_requires_input(asset_text, is_asset=True)
    extracted_limits = analysis.get("student_eligibility_limits", {})
    if isinstance(extracted_limits, dict) and extracted_limits.get("asset_scope") == "applicant_only":
        # 공고문 원문에서 대학생 자산이 신청자 본인 기준으로 확인되면
        # AI가 부모 자산을 언급했더라도 부모 자산 입력을 요구하지 않는다.
        parent_assets_required = False

    missing_parent_income = (
        parent_income_required
        and str(profile.get("parentIncome", "")).strip() == ""
    )
    missing_parent_assets = (
        parent_assets_required
        and str(profile.get("parentAssets", "")).strip() == ""
    )

    matched_conditions = result.get("matched_conditions", [])
    unmatched_conditions = result.get("unmatched_conditions", [])
    unknown_conditions = result.get("unknown_conditions", [])
    evidence = result.get("condition_evidence", [])

    if not isinstance(matched_conditions, list):
        matched_conditions = []
    if not isinstance(unmatched_conditions, list):
        unmatched_conditions = []
    if not isinstance(unknown_conditions, list):
        unknown_conditions = []
    if not isinstance(evidence, list):
        evidence = []

    def is_income_item(item):
        value = str(item)
        return "소득" in value or "월평균" in value

    def is_asset_item(item):
        value = str(item)
        return "자산" in value or "자동차" in value

    def add_unknown_once(message, predicate):
        if not any(predicate(item) for item in unknown_conditions):
            unknown_conditions.append(message)

    # 부모 소득이 필요한 공고인데 입력하지 않았다면 충족 판정을 취소한다.
    if missing_parent_income:
        matched_conditions = [
            item for item in matched_conditions if not is_income_item(item)
        ]
        add_unknown_once(
            "대학생 계층 부모 소득 및 본인과의 합산 소득 기준 확인 필요",
            is_income_item
        )

    # 부모 자산이 필요한 공고인데 입력하지 않았다면 충족 판정을 취소한다.
    if missing_parent_assets:
        matched_conditions = [
            item for item in matched_conditions if not is_asset_item(item)
        ]
        add_unknown_once(
            "대학생 계층 부모 자산 포함 여부 및 자산 기준 확인 필요",
            is_asset_item
        )

    # AI가 근거 항목을 만들지 않았더라도, 누락된 조건은 결과 근거에 표시한다.
    def find_analysis_evidence(keyword):
        source_items = analysis.get("condition_evidence", [])
        if not isinstance(source_items, list):
            return {}
        for source_item in source_items:
            if isinstance(source_item, dict) and keyword in str(source_item.get("condition", "")):
                return source_item
        return {}

    def update_or_add_evidence(keyword, missing_label, user_information, explanation):
        target = None
        for item in evidence:
            if isinstance(item, dict) and keyword in str(item.get("condition", "")):
                target = item
                break

        if target is None:
            source_item = find_analysis_evidence(keyword)
            target = {
                "condition": "대학생 계층 " + keyword + " 조건",
                "announcement_quote": source_item.get(
                    "announcement_quote", "공고문 근거 확인 필요"
                ),
                "source_page": source_item.get("source_page", "확인 필요"),
            }
            evidence.append(target)

        target["assessment"] = "확인 필요"
        target["user_information"] = user_information
        target["user_input"] = user_information
        target["explanation"] = explanation
        target["notice_evidence"] = target.get(
            "announcement_quote", target.get("notice_evidence", "공고문 근거 확인 필요")
        )
        target["page"] = target.get(
            "source_page", target.get("page", "확인 필요")
        )

    if missing_parent_income:
        update_or_add_evidence(
            "소득",
            "부모 소득 미입력",
            "본인 월평균 소득: "
            + str(profile.get("monthlyIncome", "미입력"))
            + ", 부모 소득: 미입력",
            "공고문에서 부모 소득을 산정 대상으로 다루고 있으나 부모 소득이 입력되지 않아 소득 조건의 충족 여부를 확정할 수 없습니다."
        )

    if missing_parent_assets:
        update_or_add_evidence(
            "자산",
            "부모 자산 미입력",
            "본인 총자산: "
            + str(profile.get("totalAssets", "미입력"))
            + ", 부모 자산: 미입력",
            "공고문에서 부모 자산을 산정 대상으로 다루고 있으나 부모 자산이 입력되지 않아 자산 조건의 충족 여부를 확정할 수 없습니다."
        )

    # 대학생 계층 소득은 본인과 부모의 합산 소득을 서버에서 직접 검증한다.
    # 공고문 분석 결과에 가구원 수별 원화 기준이 있을 때만 판정한다.
    income_source_parts = [income_text]
    analysis_evidence = analysis.get("condition_evidence", [])
    if isinstance(analysis_evidence, list):
        for source_item in analysis_evidence:
            if isinstance(source_item, dict) and "소득" in str(source_item.get("condition", "")):
                income_source_parts.extend([
                    str(source_item.get("announcement_quote", "")),
                    str(source_item.get("explanation", "")),
                ])
    income_source_text = re.sub(r"\s+", " ", " ".join(income_source_parts))

    structured_limits = analysis.get("student_eligibility_limits", {})
    income_limits = {}
    if isinstance(structured_limits, dict):
        raw_limits = structured_limits.get("income_limits", {})
        if isinstance(raw_limits, dict):
            for key, value in raw_limits.items():
                try:
                    income_limits[int(key)] = int(value)
                except (TypeError, ValueError):
                    pass

    # 구조화된 기준이 없을 때만 AI 분석 문장에서 보조 추출한다.
    # 예: "3인 8,168,429원 이하"
    for match in re.finditer(
        r"(\d+)\s*인(?:\s*가구)?[^0-9]{0,100}?([0-9][0-9,]{4,})\s*원",
        income_source_text
    ):
        member_count = int(match.group(1))
        limit_amount = int(match.group(2).replace(",", ""))
        if 1 <= member_count <= 20:
            income_limits.setdefault(member_count, limit_amount)

    household_size_raw = str(profile.get("householdSize", "")).strip()
    monthly_income_raw = str(profile.get("monthlyIncome", "")).strip()
    parent_income_raw = str(profile.get("parentIncome", "")).strip()
    income_check_applies = parent_income_required or bool(
        re.search(r"부모.{0,30}(소득|합산)|소득.{0,30}부모", income_text)
    )

    if income_check_applies and monthly_income_raw and parent_income_raw and household_size_raw:
        try:
            household_size = int(float(household_size_raw))
            applicant_income = int(float(monthly_income_raw))
            parent_income = int(float(parent_income_raw))
            combined_income = applicant_income + parent_income
            income_limit = income_limits.get(household_size)
        except (TypeError, ValueError):
            household_size = None
            combined_income = None
            income_limit = None

        if income_limit is not None and combined_income is not None:
            income_assessment = "충족" if combined_income <= income_limit else "미충족"
            income_description = (
                f"소득 산정 가구원 {household_size}명 기준 {income_limit:,}원 이하이며, "
                f"본인과 부모의 합산 월평균 소득은 {combined_income:,}원입니다."
            )
            income_item = (
                f"대학생 계층 본인·부모 합산 월평균 소득 "
                f"({combined_income:,}원 / 기준 {income_limit:,}원)"
            )

            # AI가 만든 소득 판정을 제거하고 서버의 수치 비교 결과로 대체한다.
            matched_conditions = [item for item in matched_conditions if not is_income_item(item)]
            unmatched_conditions = [item for item in unmatched_conditions if not is_income_item(item)]
            unknown_conditions = [item for item in unknown_conditions if not is_income_item(item)]
            if income_assessment == "충족":
                matched_conditions.append(income_item)
            else:
                unmatched_conditions.append(income_item)

            income_evidence = next(
                (item for item in evidence if isinstance(item, dict) and is_income_item(item.get("condition", ""))),
                None
            )
            if income_evidence is None:
                source_item = next(
                    (item for item in analysis_evidence if isinstance(item, dict) and "소득" in str(item.get("condition", ""))),
                    {}
                )
                income_evidence = {
                    "condition": "대학생 계층 본인·부모 합산 소득 기준",
                    "notice_evidence": source_item.get("announcement_quote") or income_text or "공고문 소득 기준",
                    "page": source_item.get("source_page", "확인 필요"),
                }
                evidence.append(income_evidence)
            income_evidence["assessment"] = income_assessment
            income_evidence["user_input"] = (
                f"본인 {applicant_income:,}원 + 부모 {parent_income:,}원 "
                f"= 합산 {combined_income:,}원 / 가구원 수 {household_size}명"
            )
            income_evidence["explanation"] = income_description

            # 소득 미충족이면 전체 결과도 신청 어려움으로 확정한다.
            if income_assessment == "미충족":
                result["overall_result"] = "신청 어려움"
                result["summary"] = income_description + " 소득 기준을 초과하여 대학생 계층 자격을 충족하지 못합니다."
            elif not unmatched_conditions and not unknown_conditions:
                result["overall_result"] = "신청 가능성 있음"
                result["summary"] = income_description + " 소득 기준을 충족합니다."
        elif household_size is not None and combined_income is not None:
            # 기준 금액을 추출하지 못한 경우 AI의 추정 판정을 그대로 두지 않는다.
            matched_conditions = [item for item in matched_conditions if not is_income_item(item)]
            unmatched_conditions = [item for item in unmatched_conditions if not is_income_item(item)]
            if not any(is_income_item(item) for item in unknown_conditions):
                unknown_conditions.append(
                    f"대학생 계층 합산 소득 기준 확인 필요 (입력 합산액 {combined_income:,}원, 가구원 수 {household_size}명)"
                )

    # 대학생 계층 본인 총자산 기준을 공고문 원문에서 추출한 금액과 직접 비교한다.
    student_asset_limit = None
    if isinstance(structured_limits, dict):
        try:
            student_asset_limit = int(structured_limits.get("asset_limit"))
        except (TypeError, ValueError):
            student_asset_limit = None

    total_assets_raw = str(profile.get("totalAssets", "")).strip()
    if student_asset_limit is not None and total_assets_raw:
        try:
            total_assets = int(float(total_assets_raw.replace(",", "")))
        except (TypeError, ValueError):
            total_assets = None

        if total_assets is not None:
            asset_assessment = "충족" if total_assets <= student_asset_limit else "미충족"
            asset_item = (
                f"대학생 계층 본인 총자산 ({total_assets:,}원 / 기준 {student_asset_limit:,}원)"
            )
            matched_conditions = [item for item in matched_conditions if not ("자산" in str(item) and "부모" not in str(item))]
            unmatched_conditions = [item for item in unmatched_conditions if not ("자산" in str(item) and "부모" not in str(item))]
            unknown_conditions = [item for item in unknown_conditions if not ("자산" in str(item) and "부모" not in str(item))]
            if asset_assessment == "충족":
                matched_conditions.append(asset_item)
            else:
                unmatched_conditions.append(asset_item)

            asset_evidence = next(
                (item for item in evidence if isinstance(item, dict) and "자산" in str(item.get("condition", "")) and "부모" not in str(item.get("condition", ""))),
                None
            )
            if asset_evidence is None:
                asset_evidence = {
                    "condition": "대학생 계층 신청자 본인 총자산 기준",
                    "notice_evidence": "신청자 본인의 총 자산가액 합산기준 10,800만원 이하",
                    "page": "공고문 대학생 계층 기준 페이지"
                }
                evidence.append(asset_evidence)
            asset_evidence["assessment"] = asset_assessment
            asset_evidence["user_input"] = f"본인 총자산 {total_assets:,}원 / 기준 {student_asset_limit:,}원"
            asset_evidence["explanation"] = (
                f"신청자 본인 총자산 {total_assets:,}원이 공고문 기준 {student_asset_limit:,}원 이하인지 비교했습니다."
            )

    # 같은 조건이 충족/확인 필요에 동시에 나타나지 않도록 정리한다.
    if missing_parent_income:
        unmatched_conditions = [
            item for item in unmatched_conditions if not is_income_item(item)
        ]
    if missing_parent_assets:
        unmatched_conditions = [
            item for item in unmatched_conditions if not is_asset_item(item)
        ]

    result["matched_conditions"] = matched_conditions
    result["unmatched_conditions"] = unmatched_conditions
    result["unknown_conditions"] = unknown_conditions
    result["condition_evidence"] = evidence

    if unmatched_conditions:
        result["overall_result"] = "신청 어려움"
    elif unknown_conditions and not missing_parent_income and not missing_parent_assets:
        result["overall_result"] = "추가 확인 필요"

    if missing_parent_income or missing_parent_assets:
        result["overall_result"] = "추가 확인 필요"
        missing_messages = []
        if missing_parent_income:
            missing_messages.append("부모 소득 정보가 입력되지 않아 소득 조건")
        if missing_parent_assets:
            missing_messages.append("부모 자산 정보가 입력되지 않아 자산 조건")

        result["summary"] = (
            "대학생 계층은 "
            + " 및 ".join(missing_messages)
            + "의 충족 여부를 확정할 수 없습니다. 확인 필요 항목을 확인한 뒤 판단해야 합니다."
        )

        recommendation = str(result.get("recommendation", "")).strip()
        additional_notice = []
        if missing_parent_income:
            additional_notice.append(
                "부모 소득을 확인한 뒤 공고문의 산정 기준에 따라 본인 소득과 함께 판단해야 합니다."
            )
        if missing_parent_assets:
            additional_notice.append(
                "부모 자산을 확인한 뒤 공고문의 자산 산정 범위에 따라 판단해야 합니다."
            )
        if additional_notice:
            result["recommendation"] = " ".join(
                part for part in [recommendation, " ".join(additional_notice)] if part
            )

    return result


app = FastAPI(
    title="집슐레이터 API",
    description="청년 임대주택 청약 공고문 분석 서비스",
    version="0.6.0",
)


class ComparisonRequest(BaseModel):
    profile: dict
    analysis: dict


@app.post("/compare-eligibility")
def compare_eligibility(request: ComparisonRequest):

    comparison_cache_key = make_cache_key({
        "profile": request.profile,
        "analysis": request.analysis
    })
    cached_comparison = get_comparison_cache(comparison_cache_key)
    if cached_comparison is not None:
        return {
            "message": "저장된 자격 비교 결과 재사용",
            "model": cached_comparison.get("model", "캐시"),
            "comparison": cached_comparison["comparison"],
            "cached": True
        }

    prompt = f"""
너는 청년 임대주택 청약 자격을 비교하는 전문가야.

[사용자 정보]
{json.dumps(request.profile, ensure_ascii=False)}

[공고문 분석 결과]
{json.dumps(request.analysis, ensure_ascii=False)}

반드시 JSON 형식으로만 응답해.

다음 구조를 지켜 줘.

{{
    "overall_result": "신청 가능성 있음 / 신청 어려움 / 추가 확인 필요",
    "summary": "전체 비교 결과 요약",
    "matched_conditions": [],
    "unmatched_conditions": [],
    "unknown_conditions": [],
    "condition_evidence": [
        {{
            "condition": "확인할 자격 조건",
            "assessment": "충족 / 미충족 / 확인 필요",
            "notice_evidence": "공고문에 실제로 적힌 근거 문장",
            "page": "근거 페이지 번호",
            "user_input": "비교에 사용한 사용자 정보",
            "explanation": "판단 이유"
        }}
    ],
    "recommendation": "사용자에게 필요한 안내"
}}

비교 규칙:
- 공고문에 명시된 조건만 기준으로 판단해.
- 사용자 정보가 부족하면 확인 필요로 분류해.
- 대학생 계층의 소득에 부모 소득이 포함된다고 공고문에 명시되어 있으면 부모 소득을 확인해.
- parentIncome이 비어 있고 공고문상 부모 소득이 산정 대상이면 소득은 반드시 확인 필요로 판단해.
- 대학생 자산 기준이 "본인 총자산"이라고 명시되어 있으면 부모 자산을 요구하거나 부모 자산 미입력만으로 확인 필요 처리하지 마.
- 부모 자산이 산정 대상이라고 공고문에 명시된 경우에만 parentAssets를 확인해.
- 부모 소득과 자산의 포함 여부가 공고문에 명시되지 않았다면 추측하지 말고 확인 필요로 분류해.
- 신청 계층별 조건을 구분해.
- 1순위, 2순위, 3순위 조건을 구분해.
- 연령, 소득, 자산, 자동차, 무주택, 거주 지역을 각각 판단해.
- 금액과 단위를 정확하게 구분해.
- 공고문에 없는 조건을 만들지 마.
- condition, notice_evidence, explanation은 자연스러운 한국어 문장으로 작성해.
- user_input에는 사용자 정보의 내부 필드명(age, status, noHome, monthlyIncome 등), camelCase, snake_case, JSON 키를 절대 쓰지 마.
- user_input은 반드시 "만 나이 22세, 현재 신분 대학생"처럼 한국어 항목명과 값으로 작성해.
- 내부 필드명을 한국어로 해석할 수 없거나 해당 조건과 관련된 입력값을 확인할 수 없으면 그 필드를 출력하지 말고 "관련 입력 정보 확인 필요"라고 작성해.
- 근거 인용문과 페이지 번호를 임의로 만들지 마.
- 최종 자격은 원본 공고문과 담당 기관을 통해 확인해야 한다고 안내해.
"""

    response, selected_model = generate_with_fallback(
        prompt,
        config={
            "response_mime_type": "application/json"
        }
    )

    try:
        result = json.loads(response.text)
    except json.JSONDecodeError:
        raise HTTPException(
            status_code=500,
            detail="자격 비교 결과를 JSON으로 변환할 수 없습니다."
        )

    if not isinstance(result.get("condition_evidence"), list):
        result["condition_evidence"] = []

    # AI 결과를 서버에서 한 번 더 검증
    result = correct_student_comparison(
        result,
        request.profile,
        request.analysis
    )

    response_payload = {
        "model": selected_model,
        "comparison": result
    }
    save_comparison_cache(comparison_cache_key, response_payload)

    return {
        "message": "청약 자격 비교 성공",
        "model": selected_model,
        "comparison": result,
        "cached": False
    }


# 배포 환경에서는 CORS_ORIGINS 환경 변수에 프론트엔드 주소를 쉼표로 구분해 입력한다.
# 예: https://jipsulator.vercel.app
configured_origins = os.getenv("CORS_ORIGINS", "http://localhost:5173")
allowed_origins = [
    origin.strip().rstrip("/")
    for origin in configured_origins.split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def read_root():
    return {
        "message": "집슐레이터 백엔드 서버가 정상적으로 실행 중입니다."
    }


@app.get("/health")
def health_check():
    return {"status": "ok"}


@app.get("/test-gemini")
def test_gemini():

    response, model = generate_with_fallback(
        "안녕. 집슐레이터 연결 테스트야. 짧게 대답해 줘."
    )

    return {
        "message": "Gemini 연결 성공",
        "model": model,
        "response": response.text
    }


@app.post("/analyze-pdf")
async def analyze_pdf(file: UploadFile = File(...)):

    if not client:
        raise HTTPException(
            status_code=500,
            detail="Gemini API 키를 찾을 수 없습니다."
        )

    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=400,
            detail="PDF 파일만 업로드할 수 있습니다."
        )

    contents = await file.read()
    file_hash = hashlib.sha256(contents).hexdigest()

    cached_analysis = get_pdf_analysis_cache(file_hash)
    if cached_analysis is not None:
        print("동일한 PDF 분석 캐시 사용:", file.filename)
        return {
            "message": "저장된 공고문 분석 결과 재사용",
            "filename": file.filename,
            "page_count": cached_analysis.get("page_count", 0),
            "model": cached_analysis.get("model", "캐시"),
            "analysis": cached_analysis["analysis"],
            "cached": True
        }

    try:
        text, page_count = extract_pdf_text(contents)

        if not text.strip():
            raise HTTPException(
                status_code=400,
                detail="PDF에서 텍스트를 추출할 수 없습니다."
            )

        if len(text) > 150000:
            raise HTTPException(
                status_code=400,
                detail="공고문 텍스트가 너무 깁니다."
            )

        prompt = f"""
너는 대한민국 공공 임대주택 청약 공고문을 분석하는 전문가야.

반드시 JSON 형식으로만 응답해.

다음 구조를 지켜 줘.

{{
    "announcement_name": "공고명",
    "housing_type": "주택 유형",
    "target": "신청 대상",
    "age_condition": "연령 조건",
    "income_condition": "소득 조건",
    "asset_condition": "자산 조건",
    "housing_condition": "무주택 조건",
    "supply_information": "모집 인원 및 주택 정보",
    "schedule": {{
        "announcement_date": "공고일",
        "application_period": "신청 기간",
        "result_date": "발표일"
    }},
    "required_documents": [],
    "cautions": [],
    "condition_evidence": [
        {{
            "condition": "확인할 자격 조건",
            "announcement_quote": "실제 공고문 문장",
            "source_page": "페이지 번호",
            "explanation": "해당 조건 설명"
        }}
    ]
}}

분석 규칙:
- 공고문에 실제로 명시된 내용만 작성해.
- 대학생, 청년, 신혼부부, 고령자, 주거급여수급자 계층을 구분해.
- 계층별 연령, 소득, 자산, 자동차, 무주택 조건을 구분해.
- 1순위, 2순위, 3순위 조건을 각각 구분해.
- 소득 기준의 가구원 수와 비율, 금액을 정확히 표시해.
- 부모 소득과 자산이 포함되는지 확인해.
- 부모 정보의 산정 범위가 명시되지 않았다면 확인 필요라고 작성해.
- 금액의 단위를 정확히 표시해.
- 모집 단지별 공급 계층과 모집 호수를 구분해.
- 공고일, 신청 기간, 발표일을 정확하게 작성해.
- 제출 서류와 주의사항을 정리해.
- 날짜, 금액, 페이지 번호를 추측하지 마.
- announcement_quote는 실제 공고문 문장만 인용해.
- 근거가 없으면 근거 확인 필요라고 작성해.
- 최종 자격은 원본 공고문과 담당 기관을 통해 확인해야 한다고 안내해.

[공고문 원문]
{text}
"""

        response, selected_model = generate_with_fallback(
            prompt,
            config={
                "response_mime_type": "application/json"
            }
        )

        try:
            analysis = json.loads(response.text)
        except json.JSONDecodeError:
            raise HTTPException(
                status_code=500,
                detail="AI 분석 결과를 JSON으로 변환할 수 없습니다."
            )

        if not isinstance(analysis.get("condition_evidence"), list):
            analysis["condition_evidence"] = []

        # Gemini의 요약문이 표의 숫자를 누락하더라도 PDF 원문에서 직접 추출한
        # 대학생 계층 기준을 비교 API에 전달한다.
        analysis["student_eligibility_limits"] = extract_student_eligibility_limits(text)

        cache_payload = {
            "page_count": page_count,
            "model": selected_model,
            "analysis": analysis
        }
        save_pdf_analysis_cache(file_hash, cache_payload)

        return {
            "message": "공고문 AI 분석 성공",
            "filename": file.filename,
            "page_count": page_count,
            "model": selected_model,
            "analysis": analysis,
            "cached": False
        }

    except HTTPException:
        raise

    except Exception as e:
        print("PDF 분석 오류:", repr(e))

        raise HTTPException(
            status_code=500,
            detail="PDF 분석 중 오류가 발생했습니다."
        )


@app.post("/upload-pdf")
async def upload_pdf(file: UploadFile = File(...)):

    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=400,
            detail="PDF 파일만 업로드할 수 있습니다."
        )

    contents = await file.read()

    try:
        text, page_count = extract_pdf_text(contents)

        if not text.strip():
            return {
                "message": "PDF에서 텍스트를 찾을 수 없습니다.",
                "text": ""
            }

        return {
            "message": "PDF 텍스트 추출 성공",
            "filename": file.filename,
            "page_count": page_count,
            "text": text
        }

    except Exception as e:
        print("PDF 처리 오류:", repr(e))

        raise HTTPException(
            status_code=400,
            detail="PDF 파일을 읽을 수 없습니다."
        )
