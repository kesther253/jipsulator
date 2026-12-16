
import { useEffect, useMemo, useState } from "react";
import "./App.css";

const API = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

const NAV_ITEMS = [
  { id: "home", label: "홈" },
  { id: "analysis", label: "공고문 분석" },
  { id: "comparison", label: "자격 비교" },
  { id: "history", label: "분석 이력" },
  { id: "guide", label: "이용 안내" },
];

const INITIAL_PROFILE = {
  age: "",
  status: "대학생",
  studentEnrollmentStatus: "unknown",
  householdSize: "1",
  monthlyIncome: "",
  parentIncome: "",
  universityLocation: "",
  totalAssets: "",
  parentAssets: "",
  vehicleValue: "",
  noHome: "yes",
  residence: "",
  subscriptionStatus: "unknown",
  maritalStatus: "unknown",
  hasChild: "unknown",
  childAge: "",
  singleParentFamily: "unknown",
  housingBenefit: "unknown",
};

function readStorage(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

const FIELD_LABELS = {
  announcement_date: "공고일",
  "announcement date": "공고일",
  application_period: "신청 기간",
  "application period": "신청 기간",
  result_date: "당첨자 발표일",
  "result date": "당첨자 발표일",
  announcement_name: "공고명",
  housing_type: "주택 유형",
  target: "신청 대상",
  age_condition: "연령 조건",
  income_condition: "소득 조건",
  asset_condition: "자산 조건",
  housing_condition: "무주택 조건",
  supply_information: "공급 정보",
  required_documents: "제출 서류",
  cautions: "유의사항",
  overall_result: "종합 판정",
  overall_assessment: "종합 판정",
  eligibility: "신청 자격",
  eligibility_result: "자격 판정",
  regional_priority_comparison: "지역 우선순위 비교",
  category_results: "신청 계층별 비교",

  // 자격 비교 결과 항목
  summary: "종합 판정",
  matched_conditions: "충족 조건",
  unmatched_conditions: "미충족 조건",
  unknown_conditions: "확인 필요 조건",
  condition_evidence: "판정 근거",
  matched: "충족 조건",
  unmatched: "미충족 조건",
  unknown: "확인 필요 조건",
  evidence: "판정 근거",
  condition: "판정 항목",
  requirement: "공고문 기준",
  applicant_value: "신청자 정보",
  user_value: "신청자 정보",
  result: "판정 결과",
  status: "판정 상태",
  reason: "판정 사유",
  source: "근거 내용",
  page: "페이지",
  page_number: "페이지",
  quote: "공고문 인용",
  evidence_text: "근거 내용",
  assessment: "판정 결과", explanation: "판정 설명", notice_evidence: "공고문 기준",
  source_page: "페이지", total_assets: "총자산", vehicle_value: "자동차 가액",
  income: "소득", household_size: "가구원 수", regional_priority: "지역 우선순위",
  priority: "우선순위", category: "신청 계층", category_name: "신청 계층", eligible: "자격 여부",
  age: "만 나이", student_enrollment_status: "대학 재학 상태",
  monthly_income: "본인 월평균 소득", parent_income: "부모 월평균 소득",
  university_location: "대학 소재지", parent_assets: "부모 총자산",
  no_home: "무주택 여부", subscription_status: "청약통장 가입 여부",
  marital_status: "혼인 여부", has_child: "자녀 여부", child_age: "자녀 나이",
  single_parent_family: "한부모가족 여부", housing_benefit: "주거급여 수급 여부",
};

function formatFieldLabel(value) {
  const key = String(value ?? "").trim();
  const normalized = key
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .replace(/[\s-]+/g, "_")
    .toLowerCase();

  return FIELD_LABELS[key.toLowerCase()] || FIELD_LABELS[normalized] || "세부 내용";
}

function App() {
  const [page, setPage] = useState("home");
  const [file, setFile] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [comparison, setComparison] = useState(null);
  const [profile, setProfile] = useState(() =>
    readStorage("jipsulator-profile", INITIAL_PROFILE)
  );
  const [history, setHistory] = useState(() =>
    readStorage("jipsulator-analysis-history", [])
  );
  const [currentHistoryId, setCurrentHistoryId] = useState(null);
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyFilter, setHistoryFilter] = useState("all");
  const [loading, setLoading] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem(
        "jipsulator-analysis-history",
        JSON.stringify(history.slice(0, 8))
      );
    } catch (storageError) {
      console.error("분석 이력 저장 실패:", storageError);
    }
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem(
        "jipsulator-profile",
        JSON.stringify(profile)
      );
    } catch {
      // 프로필 저장 실패 시 현재 입력은 유지한다.
    }
  }, [profile]);

  const updateProfile = (event) => {
    const { name, value } = event.target;
    setProfile((previous) => ({ ...previous, [name]: value }));
    setComparison(null);
    setError("");
  };

  const navigate = (nextPage) => {
    setPage(nextPage);
    setMessage("");
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleUpload = async () => {
    if (!file) {
      setError("분석할 공고문 PDF 파일을 선택해 주세요.");
      return;
    }

    setLoading(true);
    setError("");
    setMessage("공고문을 분석하고 있습니다.");
    setAnalysis(null);
    setComparison(null);

    const body = new FormData();
    body.append("file", file);

    try {
      const response = await fetch(`${API}/analyze-pdf`, {
        method: "POST",
        body,
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "공고문 분석에 실패했습니다.");
      }

      if (!data.analysis || typeof data.analysis !== "object") {
        throw new Error("분석 결과 형식이 올바르지 않습니다.");
      }

      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const item = {
        id,
        savedAt: new Date().toISOString(),
        fileName: file.name,
        announcementName: data.analysis.announcement_name || file.name,
        housingType: data.analysis.housing_type || "주택 유형 확인 필요",
        analysis: data.analysis,
        comparison: null,
        profile: null,
      };

      setAnalysis(data.analysis);
      setCurrentHistoryId(id);
      setHistory((previous) => [
        item,
        ...previous.filter(
          (old) => old.announcementName !== item.announcementName
        ),
      ].slice(0, 20));

      setMessage(
        data.cached
          ? "저장된 분석 결과를 불러왔습니다."
          : "공고문 분석이 완료되었습니다."
      );
    } catch (err) {
      setError(err.message || "서버 연결에 실패했습니다.");
      setMessage("");
    } finally {
      setLoading(false);
    }
  };

  const handleCompare = async () => {
    if (!analysis) {
      setError("먼저 공고문 분석을 완료해 주세요.");
      return;
    }

    const required = [
      ["나이", profile.age],
      ["월평균 소득", profile.monthlyIncome],
      ["총자산", profile.totalAssets],
      ["자동차 가액", profile.vehicleValue],
      ["거주 지역", profile.residence],
    ];

    const missing = required
      .filter(([, value]) => String(value ?? "").trim() === "")
      .map(([label]) => label);

    if (missing.length) {
      setError(`필수 정보를 입력해 주세요: ${missing.join(", ")}`);
      return;
    }

    const numeric = [
      ["나이", profile.age],
      ["가구원 수", profile.householdSize],
      ["월평균 소득", profile.monthlyIncome],
      ["총자산", profile.totalAssets],
      ["자동차 가액", profile.vehicleValue],
      ["부모 소득", profile.parentIncome],
      ["부모 자산", profile.parentAssets],
      ["자녀 나이", profile.childAge],
    ];

    const invalid = numeric.find(
      ([, value]) =>
        String(value ?? "").trim() !== "" &&
        (!Number.isFinite(Number(value)) || Number(value) < 0)
    );

    if (invalid) {
      setError(`${invalid[0]} 항목을 올바르게 입력해 주세요.`);
      return;
    }

    if (Number(profile.householdSize) < 1) {
      setError("가구원 수는 1명 이상이어야 합니다.");
      return;
    }

    setComparing(true);
    setComparison(null);
    setError("");
    setMessage("신청 계층별 자격을 비교하고 있습니다.");

    try {
      const response = await fetch(`${API}/compare-eligibility`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile, analysis }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "자격 비교에 실패했습니다.");
      }

      if (!data.comparison || typeof data.comparison !== "object") {
        throw new Error("자격 비교 결과 형식이 올바르지 않습니다.");
      }

      setComparison(data.comparison);
      setHistory((previous) =>
        previous.map((item) =>
          item.id === currentHistoryId
            ? { ...item, comparison: data.comparison, profile: { ...profile } }
            : item
        )
      );
      setMessage("청약 자격 비교가 완료되었습니다.");
    } catch (err) {
      setError(err.message || "자격 비교 중 오류가 발생했습니다.");
      setMessage("");
    } finally {
      setComparing(false);
    }
  };

  const openHistory = (item) => {
    setAnalysis(item.analysis);
    setComparison(item.comparison || null);
    setCurrentHistoryId(item.id);
    if (item.profile) setProfile(item.profile);
    setFile(null);
    navigate(item.comparison ? "comparison" : "analysis");
  };

  const deleteHistory = (id) => {
    setHistory((previous) => previous.filter((item) => item.id !== id));
    if (currentHistoryId === id) {
      setCurrentHistoryId(null);
      setAnalysis(null);
      setComparison(null);
    }
  };

  const filteredHistory = useMemo(() => {
    const keyword = historyQuery.trim().toLowerCase();

    return history.filter((item) => {
      const matchesText =
        !keyword ||
        [item.announcementName, item.fileName, item.housingType]
          .some((value) => String(value || "").toLowerCase().includes(keyword));

      const matchesFilter =
        historyFilter === "all" ||
        (historyFilter === "compared" && Boolean(item.comparison)) ||
        (historyFilter === "analyzed" && !item.comparison) ||
        (historyFilter === "favorite" && Boolean(item.favorite));

      return matchesText && matchesFilter;
    });
  }, [history, historyQuery, historyFilter]);

  const toggleFavorite = (id) => {
    setHistory((previous) =>
      previous.map((item) =>
        item.id === id ? { ...item, favorite: !item.favorite } : item
      )
    );
  };

  const assessmentType = (value) => {
    const text = String(value ?? "");
    if (/미충족|불충족|부적격|충족하지 못|fail|ineligible/i.test(text)) {
      return "fail";
    }
    if (/충족|적격|eligible|passed/i.test(text)) {
      return "pass";
    }
    return "unknown";
  };

  const assessmentLabel = (value) => {
    const type = assessmentType(value);
    if (type === "pass") return "충족";
    if (type === "fail") return "미충족";
    return "확인 필요";
  };

  const assessmentIcon = (value) => {
    const type = assessmentType(value);
    if (type === "pass") return "●";
    if (type === "fail") return "✕";
    return "▲";
  };

  const renderAssessment = (value) => {
    const type = assessmentType(value);
    return (
      <span className={`assessment ${type}`}>
        <span>{assessmentIcon(value)}</span>
        {assessmentLabel(value)}
      </span>
    );
  };

  const renderList = (items) => {
    if (!Array.isArray(items) || items.length === 0) {
      return <p className="muted">확인된 항목이 없습니다.</p>;
    }

    return (
      <ul className="content-list">
        {items.map((item, index) => (
          <li key={index}>
            {typeof item === "string" ? item : JSON.stringify(item)}
          </li>
        ))}
      </ul>
    );
  };

  // 공고문 분석 결과
  const renderAnalysis = () => {
    if (!analysis) {
      return (
        <div className="empty-state">
          <span className="empty-icon">▤</span>
          <h3>분석된 공고문이 없습니다.</h3>
          <p>PDF 공고문을 업로드하면 주요 조건과 일정을 확인할 수 있습니다.</p>
          <button className="button primary" onClick={() => navigate("analysis")}>
            공고문 분석 시작
          </button>
        </div>
      );
    }

    const fields = [
      ["신청 대상", analysis.target],
      ["연령 조건", analysis.age_condition],
      ["소득 조건", analysis.income_condition],
      ["자산 조건", analysis.asset_condition],
      ["무주택 조건", analysis.housing_condition],
      ["공급 정보", analysis.supply_information],
    ];

    const fieldDescriptions = {
      "신청 대상": "모집 대상과 신청 가능한 계층",
      "연령 조건": "신청 계층별 연령 및 나이 기준",
      "소득 조건": "가구원 수와 계층에 따른 소득 기준",
      "자산 조건": "총자산 및 자동차 보유 기준",
      "무주택 조건": "신청자와 세대원의 주택 소유 기준",
      "공급 정보": "모집 단지와 주택 유형 및 공급 규모",
    };

    const displayValue = (value) => {
      if (value === null || value === undefined || value === "") {
        return "공고문에서 확인하지 못했습니다.";
      }

      if (Array.isArray(value)) {
        return value.map((item) =>
          typeof item === "object" ? JSON.stringify(item) : String(item)
        ).join("\n");
      }

      if (typeof value === "object") {
        return Object.entries(value)
          .map(([key, item]) => `${formatFieldLabel(key)}: ${String(item ?? "확인 필요")}`)
          .join("\n");
      }

      return String(value);
    };

    // 금액, 비율, 연령, 호수 등 주요 수치 강조
    const renderEmphasizedText = (text) => {
      const parts = String(text).split(
        /(\d{1,3}(?:,\d{3})+(?:\.\d+)?\s*(?:원|만원|억원|%|세|호|개월|년)?|\d+(?:\.\d+)?\s*(?:%|세|호|개월|년|원|만원|억원))/g
      );

      return parts.map((part, index) =>
        /^\d/.test(part.trim()) ? (
          <strong
            key={index}
            style={{
              color: "#2459a6",
              fontWeight: 750,
              whiteSpace: "nowrap",
            }}
          >
            {part}
          </strong>
        ) : (
          <span key={index}>{part}</span>
        )
      );
    };

    // 문자열을 문장과 항목 단위로 나눈다.
    const splitReadableLines = (text) => {
      return String(text)
        .replace(/\r\n/g, "\n")
        .replace(/\r/g, "\n")
        .replace(/[●◆▪]/g, "\n")
        .split(/\n|(?<=[.!?])\s+|;\s*/)
        .map((line) => line.trim().replace(/^[-•·]\s*/, ""))
        .filter(Boolean);
    };

    // 계층명이나 기준명이 앞에 붙은 문장을 별도 영역으로 정리한다.
    const getLeadingLabel = (text) => {
      const match = String(text).match(
        /^([^:：]{2,35})\s*[:：]\s*(.+)$/
      );

      if (!match) return null;

      const label = match[1].trim();
      const content = match[2].trim();

      if (
        label.length > 35 ||
        content.length === 0 ||
        /이하|이상|초과|미만/.test(label)
      ) {
        return null;
      }

      return { label, content };
    };

    const renderReadableContent = (value, label) => {
      const rawText = displayValue(value);

      if (rawText === "공고문에서 확인하지 못했습니다.") {
        return (
          <div className="analysis-empty-value">
            <span>확인 필요</span>
            <p>{rawText}</p>
          </div>
        );
      }

      if (typeof value === "object" && value !== null && !Array.isArray(value)) {
        return (
          <div style={{ display: "grid", gap: 9 }}>
            {Object.entries(value).map(([key, item]) => (
              <div
                key={key}
                style={{
                  display: "grid",
                  gridTemplateColumns: "minmax(105px, 0.32fr) 1fr",
                  gap: 12,
                  padding: "12px 14px",
                  border: "1px solid #e7ebf1",
                  borderRadius: 9,
                  background: "#fff",
                }}
              >
                <strong style={{ color: "#526174", fontSize: 13 }}>
                  {formatFieldLabel(key)}
                </strong>
                <span style={{ lineHeight: 1.75, overflowWrap: "anywhere" }}>
                  {renderEmphasizedText(String(item ?? "확인 필요"))}
                </span>
              </div>
            ))}
          </div>
        );
      }

      const noteParts = rawText.split(/※/);
      const mainText = noteParts.shift()?.trim() || "";
      const noteText = noteParts.join("※").trim();
      const lines = splitReadableLines(mainText);

      const cards = lines.map((line, index) => {
        const labeled = getLeadingLabel(line);
        return {
          id: `${label}-${index}`,
          label: labeled?.label || "",
          content: labeled?.content || line,
        };
      });

      return (
        <div style={{ display: "grid", gap: 10 }}>
          {cards.map((item, index) => (
            <div
              key={item.id}
              style={{
                display: "grid",
                gridTemplateColumns: item.label
                  ? "minmax(125px, 0.34fr) 1fr"
                  : "24px 1fr",
                alignItems: "start",
                gap: 12,
                padding: "13px 15px",
                border: "1px solid #e8edf3",
                borderRadius: 10,
                background: index % 2 === 0 ? "#fbfcfe" : "#ffffff",
              }}
            >
              {item.label ? (
                <strong
                  style={{
                    color: "#465a75",
                    fontSize: 13,
                    lineHeight: 1.75,
                    overflowWrap: "anywhere",
                  }}
                >
                  {item.label}
                </strong>
              ) : (
                <span
                  style={{
                    display: "grid",
                    placeItems: "center",
                    width: 22,
                    height: 22,
                    borderRadius: 7,
                    background: "#edf3fb",
                    color: "#3565a3",
                    fontSize: 11,
                    fontWeight: 800,
                  }}
                >
                  {index + 1}
                </span>
              )}

              <div
                style={{
                  color: "#303b4b",
                  fontSize: 14,
                  lineHeight: 1.85,
                  overflowWrap: "anywhere",
                  minWidth: 0,
                }}
              >
                {renderEmphasizedText(item.content)}
              </div>
            </div>
          ))}

          {noteText && (
            <div
              style={{
                padding: "13px 15px",
                border: "1px solid #f0dfb5",
                borderRadius: 10,
                background: "#fffaf0",
              }}
            >
              <strong
                style={{
                  display: "block",
                  marginBottom: 6,
                  color: "#946516",
                  fontSize: 13,
                }}
              >
                참고 사항
              </strong>
              <p style={{ margin: 0, lineHeight: 1.8, color: "#66532f" }}>
                {renderEmphasizedText(noteText)}
              </p>
            </div>
          )}
        </div>
      );
    };

    // 공급 정보는 단지별 정보가 한눈에 보이도록 정리한다.
    const renderSupplyInformation = (value) => {
      if (value === null || value === undefined || value === "") {
        return renderReadableContent(value, "공급 정보");
      }

      if (Array.isArray(value)) {
        return (
          <div style={{ display: "grid", gap: 10 }}>
            {value.map((item, index) => (
              <div
                key={index}
                style={{
                  padding: "15px 16px",
                  border: "1px solid #e5eaf1",
                  borderRadius: 10,
                  background: "#fbfcfe",
                }}
              >
                <strong
                  style={{
                    display: "block",
                    marginBottom: 8,
                    color: "#2459a6",
                    fontSize: 14,
                  }}
                >
                  공급 항목 {index + 1}
                </strong>
                {typeof item === "object" && item !== null ? (
                  <div style={{ display: "grid", gap: 8 }}>
                    {Object.entries(item).map(([key, itemValue]) => (
                      <div
                        key={key}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "minmax(90px, 0.3fr) 1fr",
                          gap: 10,
                          lineHeight: 1.7,
                        }}
                      >
                        <span style={{ color: "#68778a", fontSize: 13 }}>
                          {formatFieldLabel(key)}
                        </span>
                        <strong style={{ color: "#303b4b", fontSize: 14 }}>
                          {renderEmphasizedText(String(itemValue ?? "확인 필요"))}
                        </strong>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ lineHeight: 1.8 }}>
                    {renderEmphasizedText(String(item))}
                  </div>
                )}
              </div>
            ))}
          </div>
        );
      }

      if (typeof value === "object") {
        return (
          <div style={{ display: "grid", gap: 10 }}>
            {Object.entries(value).map(([key, item], index) => (
              <div
                key={key}
                style={{
                  padding: "14px 15px",
                  border: "1px solid #e5eaf1",
                  borderRadius: 10,
                  background: "#fbfcfe",
                }}
              >
                <strong
                  style={{
                    display: "block",
                    marginBottom: 7,
                    color: "#2459a6",
                    fontSize: 14,
                  }}
                >
                  {formatFieldLabel(key) || `공급 항목 ${index + 1}`}
                </strong>
                {typeof item === "object" && item !== null
                  ? renderReadableContent(item, "공급 정보")
                  : (
                    <div style={{ lineHeight: 1.8 }}>
                      {renderEmphasizedText(String(item ?? "확인 필요"))}
                    </div>
                  )}
              </div>
            ))}
          </div>
        );
      }

      return renderReadableContent(value, "공급 정보");
    };

    const renderFieldValue = (label, value) => {
      if (label === "공급 정보") {
        return renderSupplyInformation(value);
      }

      return renderReadableContent(value, label);
    };

    return (
      <div className="stack">
        <section className="surface">
          <div className="result-heading">
            <div>
              <span className="eyebrow">PDF ANALYSIS RESULT</span>
              <h2>{analysis.announcement_name || "공고명 확인 필요"}</h2>
              <p className="muted">{analysis.housing_type || "주택 유형 확인 필요"}</p>
            </div>
            <span className="status-pill">분석 완료</span>
          </div>

          <div className="information-grid">
            {fields.map(([label, value], index) => (
              <article
                className="information-card"
                key={label}
                style={{
                  padding: "22px",
                  minWidth: 0,
                  alignSelf: "stretch",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 11,
                    marginBottom: 17,
                    paddingBottom: 14,
                    borderBottom: "1px solid #e9edf2",
                  }}
                >
                  <span
                    style={{
                      display: "grid",
                      placeItems: "center",
                      flexShrink: 0,
                      width: 30,
                      height: 30,
                      borderRadius: 9,
                      background: "#edf3fb",
                      color: "#2459a6",
                      fontSize: 13,
                      fontWeight: 800,
                    }}
                  >
                    0{index + 1}
                  </span>
                  <div>
                    <h3 style={{ margin: "1px 0 4px" }}>{label}</h3>
                    <p
                      style={{
                        margin: 0,
                        color: "#8290a1",
                        fontSize: 12,
                        lineHeight: 1.5,
                      }}
                    >
                      {fieldDescriptions[label]}
                    </p>
                  </div>
                </div>
                {renderFieldValue(label, value)}
              </article>
            ))}
          </div>
        </section>

        <section className="surface">
          <h2>모집 일정</h2>
          {analysis.schedule && typeof analysis.schedule === "object" ? (
            <div className="detail-list">
              {Object.entries(analysis.schedule).map(([key, value]) => (
                <div className="detail-row" key={key}>
                  <strong>{formatFieldLabel(key)}</strong>
                  <span>{displayValue(value)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">공고문에서 확인된 일정이 없습니다.</p>
          )}
        </section>

        <div className="information-grid">
          <section className="surface">
            <h2>제출 서류</h2>
            {renderList(analysis.required_documents)}
          </section>

          <section className="surface">
            <h2>신청 시 유의사항</h2>
            {renderList(analysis.cautions)}
          </section>
        </div>

        <section className="surface">
          <div className="section-title">
            <div>
              <h2>공고문 조건별 근거</h2>
              <p className="muted">
                주요 조건의 원문 인용과 출처 페이지를 확인할 수 있습니다.
              </p>
            </div>
          </div>

          {Array.isArray(analysis.condition_evidence) &&
          analysis.condition_evidence.length > 0 ? (
            <div className="evidence-list">
              {analysis.condition_evidence.map((item, index) => (
                <details className="evidence-card" key={index}>
                  <summary>
                    <strong>{item.condition || `조건 ${index + 1}`}</strong>
                    <span className="muted">
                      {item.source_page || "페이지 확인 필요"}
                    </span>
                  </summary>
                  <div>
                    <p>{item.announcement_quote || "인용 근거 확인 필요"}</p>
                    <span className="muted">
                      출처: {item.source_page || "페이지 확인 필요"}
                    </span>
                  </div>
                </details>
              ))}
            </div>
          ) : (
            <p className="muted">확인된 근거 항목이 없습니다.</p>
          )}
        </section>

        <div className="page-actions">
          <button className="button primary" onClick={() => navigate("comparison")}>
            내 자격 비교하기
          </button>
          <button className="button secondary" onClick={() => window.print()}>
            인쇄
          </button>
        </div>
      </div>
    );
  };

  // 홈 화면
  const renderHome = () => (
    <div className="stack">
      <section className="home-hero">
        <div className="hero-copy">
          <span className="eyebrow">SMART HOUSING · AI ANALYSIS</span>
          <h1>
            복잡한 청약 공고문,
            <br />
            내 조건에 맞게 한눈에.
          </h1>
          <p>
            청년 임대주택 공고문을 AI로 분석하고,
            입력한 정보를 바탕으로 신청 계층별 자격을 비교해 보세요.
          </p>
          <div className="hero-actions">
            <button
              className="button primary"
              onClick={() => navigate("analysis")}
            >
              공고문 분석 시작
            </button>
            <button
              className="button secondary"
              onClick={() => navigate("comparison")}
            >
              자격 비교하기
            </button>
          </div>
        </div>

        <div className="hero-visual" aria-label="집슐레이터 분석 화면 예시">
          <div className="visual-window">
            <div className="visual-top">
              <span />
              <span />
              <span />
            </div>
            <div className="visual-document">
              <div className="document-mark">집</div>
              <div className="document-line long" />
              <div className="document-line medium" />
              <div className="document-divider" />
              <div className="document-row">
                <span />
                <span />
              </div>
              <div className="document-row">
                <span />
                <span />
              </div>
              <div className="document-row">
                <span />
                <span />
              </div>
              <div className="document-divider" />
              <div className="document-result">
  <span>자</span>
  <strong>조건별 비교 완료</strong>
</div>
            </div>
          </div>
        </div>
      </section>

      <section className="home-section">
        <div className="section-heading">
          <span className="eyebrow">SERVICE FEATURES</span>
          <h2>청약 준비에 필요한 정보를 한곳에서</h2>
          <p>공고문 확인부터 신청 자격 검토까지 순서대로 진행할 수 있습니다.</p>
        </div>

        <div className="feature-grid">
          <button
            className="feature-card"
            onClick={() => navigate("analysis")}
          >
            <span className="feature-icon">▤</span>
            <h3>공고문 AI 분석</h3>
            <p>
              PDF에서 신청 대상, 소득·자산 기준, 공급 정보와 모집 일정을 정리합니다.
            </p>
            <span className="feature-link">공고문 분석하기 →</span>
          </button>

          <button
            className="feature-card"
            onClick={() => navigate("comparison")}
          >
            <span className="feature-icon">✓</span>
            <h3>신청 자격 비교</h3>
            <p>
              입력한 신청자 정보를 공고문 기준과 대조해 계층별 자격을 확인합니다.
            </p>
            <span className="feature-link">자격 비교하기 →</span>
          </button>

          <button
            className="feature-card"
            onClick={() => navigate("history")}
          >
            <span className="feature-icon">◷</span>
            <h3>분석 이력 관리</h3>
            <p>
              이전에 분석한 공고문과 자격 비교 결과를 저장하고 다시 확인합니다.
            </p>
            <span className="feature-link">분석 이력 보기 →</span>
          </button>
        </div>
      </section>

      <section className="process-section">
        <div className="section-heading">
          <span className="eyebrow">HOW IT WORKS</span>
          <h2>간단한 세 단계로 확인하세요</h2>
        </div>
        <div className="process-grid">
          <article className="process-card">
            <span>01</span>
            <h3>공고문 업로드</h3>
            <p>확인하고 싶은 청년 임대주택 모집 공고문 PDF를 등록합니다.</p>
          </article>
          <article className="process-card">
            <span>02</span>
            <h3>신청자 정보 입력</h3>
            <p>나이, 소득, 자산, 거주 지역 등 자격 비교에 필요한 정보를 입력합니다.</p>
          </article>
          <article className="process-card">
            <span>03</span>
            <h3>자격 비교 결과 확인</h3>
            <p>공고문 조건별 판정과 확인이 필요한 항목을 살펴봅니다.</p>
          </article>
        </div>
      </section>

      <section className="home-bottom">
        <div>
          <h2>내게 맞는 청약 조건을 확인해 보세요.</h2>
          <p>공고문 PDF를 업로드하고 주요 조건을 한눈에 확인할 수 있습니다.</p>
        </div>
        <button
          className="button primary"
          onClick={() => navigate("analysis")}
        >
          분석 시작하기
        </button>
      </section>
    </div>
  );

  // 신청자 정보 입력 필드
  const renderInputField = (label, name, options = {}) => (
    <label className="profile-field" key={name}>
      <span className="field-label">{label}</span>
      <input
        type={options.type || "text"}
        name={name}
        value={profile[name] ?? ""}
        onChange={updateProfile}
        placeholder={options.placeholder || ""}
        min={options.min}
        step={options.step}
        required={options.required}
      />
      {options.help && <small className="field-help">{options.help}</small>}
    </label>
  );

  const renderSelectField = (label, name, options, help = "") => (
    <label className="profile-field" key={name}>
      <span className="field-label">{label}</span>
      <select
        name={name}
        value={profile[name] ?? ""}
        onChange={updateProfile}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {help && <small className="field-help">{help}</small>}
    </label>
  );

  // 결과 보드에는 사용자용 한글 항목만 표시하고 내부 데이터 키는 절대 노출하지 않는다.
  const knownComparisonKeys = new Set(Object.keys(FIELD_LABELS));

  const safeComparisonText = (value) => {
    if (value === null || value === undefined) return "";
    let text = String(value).trim();

    // JSON 문자열로 직렬화되어 전달된 데이터는 일반 문장처럼 출력하지 않는다.
    if ((text.startsWith("{") && text.endsWith("}")) || (text.startsWith("[") && text.endsWith("]"))) {
      try {
        return JSON.parse(text);
      } catch {
        // JSON이 아닌 일반 문장은 아래 정리 과정을 거친다.
      }
    }

    // 문장에 내부 키가 섞여 들어온 경우 키와 해당 값 구간을 제거한다.
    text = text
      // 영문/숫자 내부 키가 값과 함께 섞인 경우 키-값 쌍 전체를 제거한다.
      .replace(/(?:^|[\n;,|]\s*)[A-Za-z][A-Za-z0-9_-]*\s*[:=]\s*[^,\n;|]*/g, " ")
      .replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/gi, "")
      .replace(/\b[A-Za-z]+[A-Z][A-Za-z0-9]*\b/g, "")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\s+([,.;])/g, "$1")
      .replace(/[,:;|]\s*[,:;|]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    return text;
  };

  const renderSafeComparisonValue = (value, depth = 0) => {
    if (value === null || value === undefined || value === "") {
      return <span className="muted">확인된 정보가 없습니다.</span>;
    }
    if (depth > 5) return null;

    if (typeof value === "string") {
      const safeValue = safeComparisonText(value);
      if (safeValue && typeof safeValue === "object") {
        return renderSafeComparisonValue(safeValue, depth + 1);
      }
      if (!safeValue) return null;
      return <span className="comparison-text">{safeValue}</span>;
    }

    if (typeof value === "number" || typeof value === "boolean") {
      return <span className="comparison-text">{String(value)}</span>;
    }

    if (Array.isArray(value)) {
      const safeItems = value.filter((item) => item !== null && item !== undefined && item !== "");
      if (!safeItems.length) return <span className="muted">확인된 항목이 없습니다.</span>;
      return (
        <ul className="comparison-readable-list">
          {safeItems.map((item, index) => (
            <li key={`safe-${depth}-${index}`}>
              {renderSafeComparisonValue(item, depth + 1)}
            </li>
          ))}
        </ul>
      );
    }

    if (typeof value === "object") {
      const entries = Object.entries(value).filter(([key]) => {
        const normalizedKey = String(key)
          .replace(/([a-z])([A-Z])/g, "$1_$2")
          .replace(/[\s-]+/g, "_")
          .toLowerCase();
        return knownComparisonKeys.has(key.toLowerCase()) || knownComparisonKeys.has(normalizedKey);
      });

      if (!entries.length) return null;
      return (
        <div className="comparison-nested">
          {entries.map(([key, item]) => (
            <div className="comparison-detail" key={key}>
              <strong>{FIELD_LABELS[key.toLowerCase()] || FIELD_LABELS[key.replace(/([a-z])([A-Z])/g, "$1_$2").replace(/[\s-]+/g, "_").toLowerCase()]}</strong>
              <div>{renderSafeComparisonValue(item, depth + 1)}</div>
            </div>
          ))}
        </div>
      );
    }
    return null;
  };

  // AI가 내부 프로필 키로 반환한 입력값은 허용된 신청자 항목만 한국어로 표시한다.
  const formatApplicantInput = (value) => {
    if (value === null || value === undefined || value === "") return null;
    if (typeof value !== "string") {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        return formatApplicantInput(Object.entries(value).map(([key, item]) => `${key}: ${item ?? ""}`).join(", "));
      }
      return renderSafeComparisonValue(value);
    }

    let raw = value.trim();
    if (raw.startsWith("{") && raw.endsWith("}")) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          raw = Object.entries(parsed).map(([key, item]) => `${key}: ${item ?? ""}`).join(", ");
        }
      } catch {
        // 일반 문자열이면 아래의 허용 키 파싱을 그대로 적용한다.
      }
    }
    const profileLabels = {
      age: "만 나이",
      status: "현재 신분",
      studentEnrollmentStatus: "대학 재학 상태",
      householdSize: "소득 산정 가구원 수",
      monthlyIncome: "본인 월평균 소득",
      parentIncome: "부모 월평균 소득",
      universityLocation: "대학 소재지",
      totalAssets: "본인 총자산",
      parentAssets: "부모 총자산",
      vehicleValue: "자동차 가액",
      noHome: "무주택 여부",
      residence: "거주 지역",
      subscriptionStatus: "청약통장 가입 여부",
      maritalStatus: "혼인 여부",
      hasChild: "자녀 여부",
      childAge: "자녀 나이",
      singleParentFamily: "한부모가족 여부",
      housingBenefit: "주거급여 수급 여부",
    };
    const valueLabels = {
      yes: "해당",
      no: "해당하지 않음",
      true: "예",
      false: "아니요",
      enrolled: "현재 재학 중",
      next_semester: "다음 학기 입학 또는 복학 예정",
      not_eligible: "재학 또는 입·복학 예정에 해당하지 않음",
      unknown: "확인 필요",
      student: "대학생",
      job_seeker: "취업준비생",
      youth_worker: "청년근로자",
      single: "미혼",
      married: "기혼",
    };

    // 내부 키가 포함된 문자열은 키 목록에 있는 항목만 추출하고, 미등록 키는 표시하지 않는다.
    const chunks = raw.split(/[,;\n|]+/).map((part) => part.trim()).filter(Boolean);
    const parsed = chunks.map((part) => {
      const match = part.match(/^([A-Za-z][A-Za-z0-9_-]*)\s*[:=]\s*(.+)$/);
      if (!match) return null;
      const key = match[1];
      const label = profileLabels[key];
      if (!label) return null;
      let displayValue = match[2].trim().replace(/[{}"']/g, "").replaceAll("[", "").replaceAll("]", "");
      displayValue = valueLabels[displayValue] || displayValue;
      if (!displayValue || /^(undefined|null)$/i.test(displayValue)) return null;
      return `${label}: ${displayValue}`;
    }).filter(Boolean);

    if (parsed.length) {
      return <ul className="comparison-readable-list">{parsed.map((line, index) => <li key={`profile-${index}`}>{line}</li>)}</ul>;
    }

    // 이미 한국어로 작성된 값은 유지하되 내부 식별자만 포함된 값은 차단한다.
    if (/^[A-Za-z][A-Za-z0-9_]*\s*[:=]/.test(raw) || /[a-z][a-z0-9]*(?:_[a-z0-9]+)+/.test(raw)) {
      return <span className="muted">입력 정보를 한국어로 표시할 수 없습니다.</span>;
    }
    return renderSafeComparisonValue(raw);
  };

  const renderConditionEvidence = (value) => {
    const evidenceItems = Array.isArray(value)
      ? value
      : value && typeof value === "object"
        ? [value]
        : [];

    if (evidenceItems.length === 0) {
      return <p className="muted">확인된 판정 근거가 없습니다.</p>;
    }

    const normalized = (text) =>
      String(text || "").replace(/\s+/g, "").replace(/[·ㆍ및과]/g, "").toLowerCase();
    const seen = new Set();

    const items = evidenceItems.filter((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return false;
      const rawCondition = item.condition || item.requirement || item.category_name || "";
      const conditionText = safeComparisonText(rawCondition);
      if (!conditionText || typeof conditionText !== "string") return false;
      const key = normalized(conditionText);

      // 같은 자산 조건이 상위·하위 항목으로 중복 반환되면 대표 항목만 남긴다.
      if (key.includes("총자산") && (key.includes("본인") || key.includes("대학생"))) {
        if ([...seen].some((existing) => existing.includes("자산") && existing.includes("자동차"))) return false;
      }
      if (key.includes("자산") && key.includes("자동차")) {
        for (const existing of [...seen]) {
          if (existing.includes("총자산") && (existing.includes("본인") || existing.includes("대학생"))) seen.delete(existing);
        }
      }
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    if (!items.length) {
      return <p className="muted">표시할 수 있는 판정 근거가 없습니다.</p>;
    }

    return (
      <div className="condition-evidence-list">
        {items.map((item, index) => {
          const condition = safeComparisonText(item.condition || item.requirement || item.category_name) || `판정 항목 ${index + 1}`;
          const assessment = item.assessment || item.status || item.result || "확인 필요";
          const page = item.page ?? item.page_number ?? item.source_page;
          const pageText =
            page === undefined || page === null || String(page).trim() === "" || /미기재|확인 필요|확인 불가/i.test(String(page))
              ? "페이지 정보 확인 필요"
              : /^\d+$/.test(String(page).trim())
                ? `${page}페이지`
                : safeComparisonText(page);
          const notice = item.notice_evidence ?? item.evidence_text ?? item.quote ?? item.source;
          const userInput = item.user_input ?? item.applicant_value ?? item.user_value;
          const explanation = item.explanation ?? item.reason;

          return (
            <article className={`condition-evidence-card ${assessmentType(assessment)}`} key={`${normalized(condition)}-${index}`}>
              <div className="condition-evidence-title-row">
                <h4>{condition}</h4>
                {renderAssessment(assessment)}
              </div>
              <div className="condition-evidence-body">
                <section>
                  <span className="condition-evidence-label">공고문 기준</span>
                  <div className="condition-evidence-value">
                    {notice !== undefined && notice !== null
                      ? renderSafeComparisonValue(notice)
                      : <p>공고문 근거가 제공되지 않았습니다.</p>}
                  </div>
                  <span className="condition-evidence-page">출처: {pageText || "페이지 정보 확인 필요"}</span>
                </section>
                <section>
                  <span className="condition-evidence-label">입력한 정보</span>
                  <div className="condition-evidence-value">
                    {userInput !== undefined && userInput !== null
                      ? formatApplicantInput(userInput)
                      : <p>입력 정보가 제공되지 않았습니다.</p>}
                  </div>
                </section>
                <section>
                  <span className="condition-evidence-label">판정 설명</span>
                  <div className="condition-evidence-value">
                    {explanation !== undefined && explanation !== null
                      ? renderSafeComparisonValue(explanation)
                      : <p>별도 설명이 제공되지 않았습니다.</p>}
                  </div>
                </section>
              </div>
            </article>
          );
        })}
      </div>
    );
  };

  // 결과 데이터의 객체 키는 한글 항목 사전에 등록된 값만 렌더링한다.
  const renderComparisonValue = (value, fieldName = "") => {
    if (fieldName === "condition_evidence") return renderConditionEvidence(value);
    if (typeof value === "string") {
      const safeValue = safeComparisonText(value);
      if (safeValue && typeof safeValue === "object") {
        return renderSafeComparisonValue(safeValue);
      }
      const trimmed = String(safeValue || "").trim();
      if (/^(●\s*)?충족$/.test(trimmed) || /^(✕|×)\s*미충족$/.test(trimmed) || /^(▲|△)\s*확인 필요$/.test(trimmed)) {
        return renderAssessment(trimmed);
      }
      return trimmed ? <span className="comparison-text">{trimmed}</span> : <span className="muted">표시할 내용이 없습니다.</span>;
    }
    return renderSafeComparisonValue(value);
  };

  // 미충족을 최우선으로 판정하고, 미충족이 없을 때 확인 필요를 반영한다.
  const getOverallDecision = (data) => {
    if (!data || typeof data !== "object") return "unknown";
    const items = (value) => Array.isArray(value) ? value : value == null || value === "" ? [] : [value];
    const evidence = items(data.condition_evidence).filter((item) => item && typeof item === "object");
    const statusOf = (item) => assessmentType(item.assessment ?? item.status ?? item.result);
    const summaryText = typeof data.summary === "string" ? data.summary : "";

    if (
      items(data.unmatched_conditions).length ||
      evidence.some((item) => statusOf(item) === "fail") ||
      /신청\s*(불가|어려움)|신청할 수 없|부적격|미충족/i.test(summaryText)
    ) return "fail";

    if (
      items(data.unknown_conditions).length ||
      evidence.some((item) => statusOf(item) === "unknown") ||
      /추가\s*확인\s*필요|확인\s*필요/i.test(summaryText)
    ) return "unknown";

    if (
      items(data.matched_conditions).length ||
      evidence.some((item) => statusOf(item) === "pass") ||
      /신청\s*가능|자격\s*충족/i.test(summaryText)
    ) return "pass";

    return "unknown";
  };

  const renderOverallDecision = (decision) => {
    const labels = {
      pass: ["●", "신청 가능"],
      fail: ["✕", "신청 불가"],
      unknown: ["▲", "추가 확인 필요"],
    };
    const [icon, label] = labels[decision] || labels.unknown;
    return (
      <span className={`overall-decision ${decision}`}>
        <span aria-hidden="true">{icon}</span>
        {label}
      </span>
    );
  };

  // 자격 비교 화면
  const renderComparison = () => {
    const overallDecision = getOverallDecision(comparison);
    return (
    <div className="stack">
      <section className="page-intro">
        <span className="eyebrow">ELIGIBILITY COMPARISON</span>
        <h1>청약 자격 비교</h1>
        <p>
          신청자 정보를 입력하면 분석한 공고문의 기준과 비교해
          신청 계층별 자격을 확인합니다.
        </p>
      </section>

      {!analysis && (
        <section className="notice warning">
          <strong>먼저 공고문을 분석해 주세요.</strong>
          <p>
            자격 비교를 진행하려면 비교 기준이 되는 모집 공고문 분석 결과가 필요합니다.
          </p>
          <button
            className="button primary"
            onClick={() => navigate("analysis")}
          >
            공고문 분석하러 가기
          </button>
        </section>
      )}

      {analysis && (
        <section className="surface comparison-notice">
          <span className="eyebrow">CURRENT ANNOUNCEMENT</span>
          <h2>{analysis.announcement_name || "공고명 확인 필요"}</h2>
          <p className="muted">
            {analysis.housing_type || "주택 유형 확인 필요"}
          </p>
          <button
            className="button secondary small"
            onClick={() => navigate("analysis")}
          >
            공고문 분석 결과 보기
          </button>
        </section>
      )}

      <section className="surface">
        <div className="section-title">
          <div>
            <h2>신청자 정보</h2>
            <p className="muted">
              공고문 자격 기준과 비교할 정보를 입력해 주세요.
            </p>
          </div>
        </div>

        <div className="profile-section">
          <h3>기본 정보</h3>
          <div className="form-grid">
            {renderInputField("나이 (만 나이)", "age", {
              type: "number",
              min: "0",
              required: true,
              placeholder: "예: 22",
            })}

            {renderSelectField("현재 신분", "status", [
              { value: "대학생", label: "대학생" },
              { value: "취업준비생", label: "취업준비생" },
              { value: "청년근로자", label: "청년근로자" },
              { value: "기타", label: "기타" },
            ])}

            {renderSelectField("대학 재학 상태", "studentEnrollmentStatus", [
              { value: "unknown", label: "해당 여부 미확인" },
              { value: "enrolled", label: "현재 재학 중" },
              { value: "next_semester", label: "다음 학기 입학 또는 복학 예정" },
              { value: "not_eligible", label: "재학 또는 입·복학 예정에 해당하지 않음" },
            ])}

            {renderInputField("소득 산정 가구원 수", "householdSize", {
              type: "number",
              min: "1",
              required: true,
              placeholder: "예: 3",
            })}

            {renderSelectField("무주택 여부", "noHome", [
              { value: "yes", label: "무주택" },
              { value: "no", label: "주택 보유" },
            ])}

            {renderSelectField("혼인 여부", "maritalStatus", [
              { value: "unknown", label: "확인 필요" },
              { value: "single", label: "미혼" },
              { value: "married", label: "기혼" },
            ])}
          </div>
        </div>

        <div className="profile-section">
          <h3>소득 정보</h3>
          <div className="form-grid">
            {renderInputField("본인 월평균 소득 (원)", "monthlyIncome", {
              type: "number",
              min: "0",
              required: true,
              placeholder: "소득이 없으면 0 입력",
            })}

            {renderInputField("공고문상 산정 대상 부모 월평균 소득 합계 (원)", "parentIncome", {
              type: "number",
              min: "0",
              placeholder: "해당하지 않거나 모르면 비워 두세요",
              help: "공고문에서 부모 소득을 합산하도록 정한 경우에 활용됩니다.",
            })}

            {renderInputField("대학 소재지", "universityLocation", {
              placeholder: "예: 서울특별시 성동구",
              help: "대학생 계층의 지역 기준 확인에 활용됩니다.",
            })}
          </div>
        </div>

        <div className="profile-section">
          <h3>자산 정보</h3>
          <div className="form-grid">
            {renderInputField("본인 총자산 (원)", "totalAssets", {
              type: "number",
              min: "0",
              required: true,
              placeholder: "예: 1000000",
            })}

            {renderInputField("부모 총자산 (원)", "parentAssets", {
              type: "number",
              min: "0",
              placeholder: "해당하지 않거나 모르면 비워 두세요",
              help: "공고문에서 부모 자산을 산정 대상으로 정한 경우에 활용됩니다.",
            })}

            {renderInputField("자동차 가액 (원)", "vehicleValue", {
              type: "number",
              min: "0",
              required: true,
              placeholder: "자동차가 없으면 0 입력",
            })}
          </div>
        </div>

        <div className="profile-section">
          <h3>거주 및 추가 정보</h3>
          <div className="form-grid">
            {renderInputField("현재 거주 지역", "residence", {
              required: true,
              placeholder: "예: 서울특별시 성동구",
            })}

            {renderSelectField("청약통장 가입 여부", "subscriptionStatus", [
              { value: "unknown", label: "확인 필요" },
              { value: "yes", label: "가입" },
              { value: "no", label: "미가입" },
            ])}

            {renderSelectField("자녀 여부", "hasChild", [
              { value: "unknown", label: "확인 필요" },
              { value: "yes", label: "있음" },
              { value: "no", label: "없음" },
            ])}

            {renderInputField("자녀 나이", "childAge", {
              type: "number",
              min: "0",
              placeholder: "해당하는 경우 입력",
            })}

            {renderSelectField("한부모가족 여부", "singleParentFamily", [
              { value: "unknown", label: "확인 필요" },
              { value: "yes", label: "해당" },
              { value: "no", label: "해당하지 않음" },
            ])}

            {renderSelectField("주거급여 수급 여부", "housingBenefit", [
              { value: "unknown", label: "확인 필요" },
              { value: "yes", label: "수급 중" },
              { value: "no", label: "수급하지 않음" },
            ])}
          </div>
        </div>

        <div className="form-actions">
          <button
            className="button primary"
            onClick={handleCompare}
            disabled={!analysis || comparing || loading}
          >
            {comparing ? "자격 비교 중..." : "신청 자격 비교하기"}
          </button>
        </div>

        {message && (
          <div className="notice success" role="status">
            {message}
          </div>
        )}
        {error && (
          <div className="notice error" role="alert">
            {error}
          </div>
        )}
      </section>

      {comparison && (
        <section className="surface comparison-result">
          <div className="result-heading">
            <div>
              <span className="eyebrow">COMPARISON RESULT</span>
              <div className="comparison-title-line">
                <h2>자격 비교 결과</h2>
                {renderOverallDecision(overallDecision)}
              </div>
              <p className="muted">공고문에 명시된 조건과 입력한 신청자 정보를 비교한 결과입니다.</p>
            </div>
          </div>

          <div className="legend-list comparison-legend">
            <div>
              {renderAssessment("충족")}
              <span>공고문 기준 충족</span>
            </div>
            <div>
              {renderAssessment("미충족")}
              <span>공고문 기준 미충족</span>
            </div>
            <div>
              {renderAssessment("확인 필요")}
              <span>정보 또는 기준 추가 확인 필요</span>
            </div>
          </div>

          <div className="comparison-result-content">
            <section className="comparison-summary-card">
              <span className="comparison-section-kicker">종합 판정</span>
              <div className="comparison-summary-content">
                {renderOverallDecision(overallDecision)}
                {comparison.summary !== undefined && renderComparisonValue(comparison.summary, "summary")}
              </div>
            </section>

            <div className="comparison-condition-grid">
              {[
                { key: "matched_conditions", title: "충족 조건", status: "pass", marker: "✓" },
                { key: "unmatched_conditions", title: "미충족 조건", status: "fail", marker: "×" },
                { key: "unknown_conditions", title: "확인 필요 조건", status: "unknown", marker: "△" },
              ].filter((group) => comparison[group.key] !== undefined).map((group) => {
                const items = Array.isArray(comparison[group.key])
                  ? comparison[group.key]
                  : comparison[group.key] == null || comparison[group.key] === ""
                    ? []
                    : [comparison[group.key]];

                return (
                  <section className={`comparison-condition-card ${group.status}`} key={group.key}>
                    <div className="comparison-condition-heading">
                      <h3>{group.title}</h3>
                      <span className={`comparison-condition-count ${group.status}`}>{items.length}건</span>
                    </div>
                    {items.length > 0 ? (
                      <ul className="comparison-condition-list">
                        {items.map((item, index) => (
                          <li key={`${group.key}-${index}`}>
                            <span className={`comparison-condition-marker ${group.status}`} aria-hidden="true">{group.marker}</span>
                            <div className="comparison-condition-item">
                              {typeof item === "object" && item !== null
                                ? renderComparisonValue(item, group.key)
                                : renderComparisonValue(item, group.key)}
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="comparison-empty">해당하는 항목이 없습니다.</p>
                    )}
                  </section>
                );
              })}
            </div>

            {comparison.condition_evidence !== undefined && (
              <section className="comparison-evidence-section">
                <div className="comparison-section-heading">
                  <span className="comparison-section-kicker">EVIDENCE</span>
                  <h3>판정 근거</h3>
                  <p>공고문에서 확인한 기준과 판정에 사용한 내용을 표시합니다.</p>
                </div>
                {renderConditionEvidence(comparison.condition_evidence)}
              </section>
            )}

            {Object.entries(comparison).filter(([key]) => ["regional_priority_comparison", "category_results"].includes(key)).map(([key, value]) => (
              <section className="comparison-extra-section" key={key}>
                <h3>{formatFieldLabel(key)}</h3>
                {renderComparisonValue(value, key)}
              </section>
            ))}
          </div>

          <div className="notice warning">
            <strong>결과 확인 시 유의사항</strong>
            <p>
              이 결과는 입력 정보와 AI가 분석한 공고문 내용을 바탕으로 한 참고 자료입니다.
              실제 신청 자격과 최종 선정 여부는 원본 모집 공고문 및 담당 기관의 안내를
              반드시 확인해 주세요.
            </p>
          </div>

          <div className="page-actions">
            <button
              className="button secondary"
              onClick={() => navigate("analysis")}
            >
              공고문 다시 확인
            </button>
            <button
              className="button secondary"
              onClick={() => window.print()}
            >
              결과 인쇄
            </button>
          </div>
        </section>
      )}
    </div>
    );
  };

  const renderAnalysisPage = () => (
    <div className="stack">
      <section className="page-intro">
        <span className="eyebrow">NOTICE ANALYSIS</span>
        <h1>공고문 분석</h1>
        <p>청년 임대주택 모집 공고문 PDF를 업로드하면 주요 조건과 일정을 정리합니다.</p>
      </section>

      <section className="surface upload-layout">
        <div className="upload-box">
          <span className="upload-symbol">↑</span>
          <h2>공고문 PDF 업로드</h2>
          <p>분석할 공고문 파일을 선택해 주세요.</p>
          <label className="file-select">
            파일 선택
            <input
              type="file"
              accept=".pdf,application/pdf"
              onChange={(event) => {
                setFile(event.target.files?.[0] || null);
                setError("");
                setMessage("");
              }}
            />
          </label>
          <strong className="selected-file">
            {file?.name || "선택된 파일이 없습니다."}
          </strong>
          <button
            className="button primary full"
            onClick={handleUpload}
            disabled={loading}
          >
            {loading ? "공고문 분석 중..." : "PDF 분석하기"}
          </button>
        </div>
        <div className="upload-info">
          <h3>분석 항목</h3>
          {[
            "신청 대상 및 계층별 조건",
            "연령·소득·자산 기준",
            "무주택 및 자동차 조건",
            "공급 단지와 모집 호수",
            "신청 기간 및 발표 일정",
            "제출 서류와 유의사항",
          ].map((item) => (
            <div className="upload-info-row" key={item}>
              <span>✓</span>
              {item}
            </div>
          ))}
          <p className="muted">
            ※ 분석 결과는 참고용이며 원본 공고문을 반드시 함께 확인해 주세요.
          </p>
        </div>
      </section>

      {message && (
        <div className="notice success" role="status">
          {message}
        </div>
      )}
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      {renderAnalysis()}
    </div>
  );

  const renderHistory = () => (
    <div className="stack">
      <section className="page-intro">
        <span className="eyebrow">ANALYSIS HISTORY</span>
        <h1>분석 이력</h1>
        <p>이전에 분석한 공고문과 자격 비교 결과를 다시 확인할 수 있습니다.</p>
      </section>

      <section className="surface">
        <div className="history-toolbar">
          <input
            type="search"
            value={historyQuery}
            onChange={(event) => setHistoryQuery(event.target.value)}
            placeholder="공고문 이름 또는 주택 유형 검색"
          />
          <select
            value={historyFilter}
            onChange={(event) => setHistoryFilter(event.target.value)}
          >
            <option value="all">전체 이력</option>
            <option value="compared">자격 비교 완료</option>
            <option value="analyzed">공고문 분석만 완료</option>
            <option value="favorite">즐겨찾기</option>
          </select>
        </div>

        <div className="history-summary">
          <strong>{filteredHistory.length}건</strong>
          <span>검색 결과</span>
        </div>

        {filteredHistory.length ? (
          <div className="history-list">
            {filteredHistory.map((item) => (
              <article className="history-item" key={item.id}>
                <div className="history-item-main">
                  <span className="eyebrow">
                    {item.comparison ? "비교 완료" : "분석 완료"}
                  </span>
                  <h3>{item.announcementName || item.fileName}</h3>
                  <p>
                    {item.housingType} ·{" "}
                    {new Date(item.savedAt).toLocaleString("ko-KR")}
                  </p>
                </div>
                <div className="history-item-actions">
                  <button
                    className="button secondary small"
                    onClick={() => openHistory(item)}
                  >
                    결과 보기
                  </button>
                  <button
                    className="icon-button"
                    onClick={() => toggleFavorite(item.id)}
                    title="즐겨찾기"
                  >
                    {item.favorite ? "★" : "☆"}
                  </button>
                  <button
                    className="icon-button danger-text"
                    onClick={() => deleteHistory(item.id)}
                    title="삭제"
                  >
                    삭제
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state compact">
            <span className="empty-icon">◷</span>
            <h3>저장된 분석 이력이 없습니다.</h3>
            <p>공고문 분석을 완료하면 이곳에 자동으로 저장됩니다.</p>
            <button
              className="button primary"
              onClick={() => navigate("analysis")}
            >
              공고문 분석하기
            </button>
          </div>
        )}
      </section>
    </div>
  );

  const renderGuide = () => (
    <div className="stack">
      <section className="page-intro">
        <span className="eyebrow">USER GUIDE</span>
        <h1>이용 안내</h1>
        <p>집슐레이터를 이용해 공고문 분석과 청약 자격 비교를 진행하는 방법입니다.</p>
      </section>

      <section className="guide-step surface">
        <span>01</span>
        <div>
          <h2>공고문 PDF 업로드</h2>
          <p>
            분석할 청년 임대주택 모집 공고문 PDF를 선택하고 분석을 실행합니다.
            문서에서 신청 대상, 소득·자산 기준, 일정과 제출 서류를 추출합니다.
          </p>
        </div>
      </section>
      <section className="guide-step surface">
        <span>02</span>
        <div>
          <h2>신청자 정보 입력</h2>
          <p>
            나이, 신분, 가구원 수, 소득, 자산, 거주 지역 등 공고문 자격 비교에
            필요한 정보를 입력합니다. 공고문에서 부모 소득이나 자산을 산정
            대상으로 정한 경우에만 해당 정보가 판정에 활용됩니다.
          </p>
        </div>
      </section>
      <section className="guide-step surface">
        <span>03</span>
        <div>
          <h2>자격 비교 결과 확인</h2>
          <p>
            공고문 기준과 신청자 정보를 비교한 결과를 확인합니다.
            조건별 판정과 판단 근거, 원문 페이지 정보를 함께 확인하세요.
          </p>
        </div>
      </section>

      <section className="surface">
        <h2>판정 표시 기준</h2>
        <div className="legend-list">
          <div>
            {renderAssessment("충족")}
            <span>입력 정보가 공고문에 명시된 조건을 충족합니다.</span>
          </div>
          <div>
            {renderAssessment("미충족")}
            <span>입력 정보가 공고문에 명시된 조건을 충족하지 않습니다.</span>
          </div>
          <div>
            {renderAssessment("확인 필요")}
            <span>정보가 부족하거나 공고문 기준을 명확하게 확인하지 못했습니다.</span>
          </div>
        </div>
      </section>

      <section className="notice warning">
        <strong>중요한 안내</strong>
        <p>
          집슐레이터의 분석 결과는 참고 자료입니다. 실제 신청 자격, 제출 서류,
          접수 기간 및 최종 선정 여부는 반드시 원본 모집 공고문과 담당 기관의
          안내를 확인해야 합니다.
        </p>
      </section>
    </div>
  );

  return (
    <div className="app-shell">
      <header className="site-header">
        <button className="brand" onClick={() => navigate("home")}>
          <span className="brand-mark">집</span>
          <span>
            <strong>집슐레이터</strong>
            <small>SMART HOUSING · AI ANALYSIS</small>
          </span>
        </button>

        <nav className="main-nav" aria-label="주요 메뉴">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              className={page === item.id ? "nav-item active" : "nav-item"}
              onClick={() => navigate(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <button
          className="header-cta"
          onClick={() => navigate("analysis")}
        >
          분석 시작
        </button>
      </header>

      <main className="main-content">
        {page === "home" && renderHome()}
        {page === "analysis" && renderAnalysisPage()}
        {page === "comparison" && renderComparison()}
        {page === "history" && renderHistory()}
        {page === "guide" && renderGuide()}
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <div className="footer-brand">
            <strong>집슐레이터</strong>
            <span>청년 임대주택 공고문 AI 분석 서비스</span>
          </div>
          <p>
            본 서비스는 청약 정보 확인을 돕는 참고용 도구이며,
            최종 자격은 원본 공고문과 담당 기관을 통해 확인해야 합니다.
          </p>
          <span>© 2026 JIPSULATOR. All rights reserved.</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
