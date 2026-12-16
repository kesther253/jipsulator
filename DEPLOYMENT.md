# 집슐레이터 배포 준비본

이 압축파일은 제공받은 집슐레이터 소스코드에 온라인 배포를 위한 최소 설정을 추가한 버전입니다.

## 배포 구성
- 프론트엔드: Vercel (`frontend` 폴더를 Root Directory로 지정)
- 백엔드: Render (`render.yaml` 설정 사용)
- AI: Google Gemini API

## 1. Render 백엔드 배포
1. 이 프로젝트를 GitHub 저장소에 올립니다.
2. Render에서 New > Blueprint로 저장소를 연결하고 `render.yaml`을 배포합니다.
3. Render 서비스의 Environment에 다음 값을 입력합니다.
   - `GEMINI_API_KEY`: 새로 발급한 Gemini API 키
   - `CORS_ORIGINS`: 배포된 Vercel 주소 (예: `https://프로젝트명.vercel.app`)
4. 배포 완료 후 `https://백엔드주소.onrender.com/health`에 접속해 `{"status":"ok"}` 응답을 확인합니다.

## 2. Vercel 프론트엔드 배포
1. Vercel에서 같은 GitHub 저장소를 Import합니다.
2. Root Directory를 `frontend`로 지정합니다.
3. Environment Variables에 다음 값을 추가합니다.
   - Name: `VITE_API_URL`
   - Value: Render에서 발급된 백엔드 주소 (예: `https://jipsulator-api.onrender.com`)
4. Deploy를 실행합니다.

## 3. CORS 주소 연결
1. Vercel 배포 주소를 확인합니다.
2. Render 서비스의 `CORS_ORIGINS` 값을 해당 주소로 설정합니다.
3. Render 서비스를 재배포하거나 재시작합니다.

## 4. 최종 실동작 확인
배포된 Vercel 주소에서 직접 다음 순서로 확인합니다.
1. 페이지 접속
2. PDF 업로드 및 공고문 분석
3. 신청자 정보 입력
4. 자격 비교 실행
5. 결과 화면 표시 확인

주의:
- 프론트엔드의 `VITE_API_URL`은 빌드 시점에 반영되므로 값을 바꾼 뒤 Vercel 재배포가 필요합니다.
- Render 무료 인스턴스는 유휴 시간 이후 첫 요청에 기동 지연이 발생할 수 있습니다. 발표 전에 `/health`와 실제 분석 기능을 미리 호출해 둡니다.
- 실제 API 키는 GitHub나 ZIP에 넣지 말고 Render의 Environment에만 입력합니다.
- 원본 ZIP에 포함되어 있던 Gemini API 키는 배포용 파일에서 제거했습니다. 노출된 키는 재발급 후 사용하세요.
- 이 ZIP은 배포 설정을 준비한 것이며, 계정 인증 및 실제 클라우드 배포는 사용자의 Vercel/Render/GitHub 계정에서 완료해야 합니다.
