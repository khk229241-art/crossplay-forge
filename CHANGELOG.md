# Changelog

CrossPlay Forge / PaperMC Crossplay 패키지의 주요 변경 사항을 버전별로 기록합니다.
형식은 [Keep a Changelog](https://keepachangelog.com/ko/1.0.0/)를 참고했습니다.

배포 위치: <https://github.com/khk229241-art/crossplay-forge/releases>
(`.zip` · `.apk` 실행 파일은 저장소에 커밋하지 않고 GitHub Release 자산으로만 배포합니다.)

---

## [v12.1] — 2026-12-22

Release: `PaperMC Crossplay v12.1 (PC + Mobile APK)`
자산: `PaperMC_PC_AllInOne_v12.1.zip` (990,234 B) · `PaperMC_Remote_v11.apk` (9,160,108 B) ·
`pc_manual_ko.txt` (58,825 B) · `mobile_manual_ko.txt` (7,677 B)

### Added

- **제품 화면 미리보기 섹션** (`PaperMC_AutoServer_Guide.html`, `manual.html`)
  - 실제 v12.1 실행 화면을 헤드리스 Chromium으로 캡처해 HTML 안에 인라인(data URI)으로 삽입
  - macOS 스타일 브라우저 창 목업(신호등 점 3개 · 탭 · 주소창 · `v12.1 받기/실제 화면 열기` 버튼)
  - `PC 대시보드 (8787)` ↔ `휴대폰 리모컨 (8765)` 탭 전환(클릭 · 좌우 화살표), 주소창 문구 전환
  - 화면 클릭/Enter로 **확대 보기 라이트박스** — ESC · 배경 클릭 · ✕ 닫기, 라이트박스 안에서 ←/→ 로 화면 전환
  - `manual.html` 사이드 목차에 `🖥️ 제품 화면 미리보기` 항목 추가
- **차오르는 스크롤 진행 바** — `dashboard.html`, `mobile_app.html`, `manual.html`, `PaperMC_AutoServer_Guide.html` 4종 HTML
  - 상단 고정 3px 그라데이션 바, `scroll`/`resize` 를 `requestAnimationFrame`으로 묶어 스크롤 비율만큼 차오름
  - 스크롤이 없는 짧은 화면에서는 width 0% / opacity 0으로 숨김, 다크/라이트 색상 대응

### Changed

- v12에서 고친 포트 분리(`viewer.py` **8787** / `mobile_bridge.py` **8765**)와 `SO_REUSEADDR` 감지 보완을 그대로 유지
- 캡처한 실제 화면은 마인크래프트 서버가 실행 중이 아닌 상태(`STOPPED (꺼짐)`)로 찍힘 — 정직하게 기재

### Tests

- v12 회귀 테스트 `v12_test.py`: **238 / 238 통과** (`v12.1_regression.log`)
- 브라우저 검증 `verify_preview.py` (guide/manual × dark/light + 390px 모바일): **82 / 82 통과**
- 인라인 JS 문법 4종 모두 통과(`node --check` · quickjs), UTF-8(BOM 없음) + LF, 중복 ID 0
- 변경 파일은 HTML 4개뿐 — 나머지 36개 파일은 v12와 바이트 단위 동일

### Unverified

- Windows 실기기 `.bat` / `.exe` / UAC 동작, 실제 Geyser 인게임, 실제 Android APK, 외부 AI/Ollama, Oracle VM 실기기

---

## [v12] — 2026-12-22

자산: `PaperMC_PC_AllInOne_v12.zip` (227,851 B, 40개 파일)

### Added / Fixed

- **포트 충돌 해결**: PC 대시보드(`viewer.py`) 기본 포트를 **8787** 로 분리, 휴대폰 리모컨(`mobile_bridge.py`)은 **8765** 유지
  — 두 프로그램을 동시에 켜도 충돌하지 않음. 8787이 사용 중이면 다음 빈 포트(8788~)를 자동 탐색
- Windows `SO_REUSEADDR` 포트 감지 오류 보완
- **백업 복원 롤백**: 복원 실패 시 원래 상태로 되돌림
- 전체 코드 오류·예외·인코딩 정리(`pyflakes` 경고 0건, 6개 Python 모듈 `py_compile` 통과)
- **8탭 대시보드**(`상태·전원 / 콘솔 / 초대·접속 / 백업 / 리소스팩·플러그인 / PC 모드 분석 / 로그·오류 / 진단·도움말`)와
  모바일 웹 UI(`mobile_app.html`) 전면 개편, `.bat` 메뉴 UI 개편
- 초보자용 **쉬운 설명서 3종** 재작성: `사용설명서.txt`(3분 빠른 시작 · 파일 역할표 · Q&A),
  `필수_준비물_및_유의점_가이드.txt`, `oracle_cloud/오라클_클라우드_24시간_가이드.txt`

### Tests

- v12 회귀 `v12_test.py` **238 / 238**, 변환기·LLM E2E `converters_e2e.py` **292 / 292** (총 530/530)
- `viewer.py(8787)` + `mobile_bridge.py(8765)` 동시 실행 충돌 0건

---

## [v11] — 2026-12-22

자산: `PaperMC_PC_AllInOne_v11.zip` (206,182 B, 40개 파일)

### Added

- **PC 모드(.jar) 분석기** `mod_converter.py` + `PC모드_베드락변환_분석기.bat`
  - Fabric / Forge / NeoForge 모드 분석, 텍스처·소리 등 변환 가능한 자산 추출, Geyser v2 매핑 초안,
    표준 조합법 BP 초안, 대체 플러그인 리포트
  - Java 바이트코드 자체를 베드락으로 자동 변환하지는 않고 "변환 불가 코드"를 정직하게 리포트
- **선택적 AI 재구현 초안** (`--ai-rebuild`): Gemini(`gemini-3.8-flash`) · DeepSeek(`deepseek-flash`) ·
  OpenAI 호환 · Ollama/LM Studio(무키) 호출, `ai_rebuild_draft/` 분리 저장, 경로 탈출 차단, 키 미저장·마스킹
- **로컬 LLM 모델 자동 감지**: `GET /api/ps`(실행 중) → `/api/tags`(설치됨) → `/v1/models` 순으로 선택,
  `hf.co/owner/repo:quant` 태그 보존
- **리소스팩 변환기 강화** `resource_pack_converter.py` + `리소스팩_자동변환.bat`: Geyser `packs/` 복사,
  `config.yml` 무변경 점검

### Tests

- 변환기 · LLM E2E **292 / 292** 통과, 기존 v10 31개 파일 회귀 없음

### Unverified

- 실제 상용 모드 `.jar`, 실제 Geyser 인게임 렌더링 · 커스텀 매핑 로드, 실제 외부 AI API 키 · 실제 Ollama/LM Studio 호출

---

## [v10] — 2026-12-21

자산: `PaperMC_PC_AllInOne_v10.zip` (154,034 B, 36개 파일)

### Added

- **오라클 클라우드 선택 연동** `oracle_cloud/`: Always Free VM 설치 스크립트(`setup_oracle_mc.sh`),
  SSH/SCP 도우미(`oracle_connect.bat`), `오라클_클라우드_24시간_가이드.txt`
- PaperMC Fill v3 API · Aikar 플래그 · Oracle Ubuntu `iptables` 규칙 · GeyserMC TCP+UDP 19132 · systemd 안전 종료 관례 반영

---

## [v9] — 2026-12-21

자산: `PaperMC_PC_AllInOne_v9.zip` (121,931 B, 33개 파일)

### Changed

- v8 Windows 빌드 zip과 모바일 브리지 zip을 하나의 PC 통합 zip으로 통합, 중복 설명서 8개를 정리
- 이 시점 확인된 `viewer.py` / `mobile_bridge.py` 간 포트 **8765 충돌 가능성**은 v12에서 분리(8787/8765)로 해결

---

## [v8] — 2026-12-21

자산: `PaperMC_PC_Server_v8_WinBuild.zip` (102,363 B)

### Added

- Windows **EXE 원클릭 빌드 패키지**: `build_exe.bat`(PyInstaller onefile) + GitHub Actions(`windows-latest`) 워크플로

---

## [저장소 UI] — 2026-12-22 (v12.1 반영 후속)

### Changed — 설명서 한 줄씩 보는 아코디언 리스트 뷰

- `server-pack/manual.html`
  - 포트 카드 **그리드**(`.ports`, 3열)와 표 4개(크로스플레이 비교 · 스마트 모드 4종 · 포트 4종 · 로그 파일 6종),
    모든 `<ul>/<ol>` 목록(3분 빠른 시작 5단계 · 파일 역할 19개 · 설치 순서 6단계 · 문제 해결 Q&A 8개 · 휴대폰 리모컨 순서 · 오라클 등)
    → **한 줄씩 보이는 세로 리스트 뷰**로 통일 (총 81줄)
  - 각 줄은 `<details class="row">` 아코디언(기본 접힘). 클릭/탭/Enter로 바로 아래에 상세 설명이 **부드럽게 펼쳐짐**
    (Web Animations `Element.animate`, 240ms, `prefers-reduced-motion` 존중) + 우측 `▾` 셰브론 180° 회전
  - 상단 주제(`details.acc`) 요약줄도 `▾` 셰브론 회전으로 통일, 검색 시 일치하는 주제·줄만 남기고 자동 펼침,
    `모두 펼치기 / 모두 접기`는 주제와 모든 줄에 함께 적용
  - 그리드·표 CSS(`.ports`, `.port-card`, `.qsteps`) 제거 — `<table>` 0개, `grid-template-columns` 0개
- `server-pack/PaperMC_AutoServer_Guide.html` — 같은 방식으로 주제 5개 + `<ul>/<ol>` 6묶음(빠른 시작 5단계, 포함 파일 역할 표 9줄 등 33줄)을 아코디언 리스트로 전환
- 웹 앱 `src/components/ReleaseDownload.tsx` — 다운로드 자산 4개 카드 그리드(4열)를 **단일 열 리스트 행**(파일명 · Release 파일명 · 설명 · 크기 · 다운로드)으로 전환

### Tests

- `v12_test.py` (저장소 `server-pack/` 대상) **238 / 238**, `verify_preview.py` **82 / 82** (미리보기·라이트박스·스크롤 바 회귀 없음)
- 아코디언 리스트 전담 Chromium 검증 **94 / 94** — 단일 열 배치 · 기본 접힘 · 클릭 펼침/접힘 · 애니메이션 실행 · 셰브론 회전 ·
  모두 펼치기/접기 · 검색 필터·자동 펼침 · 1280/390px 가로 넘침 0 · 콘솔 오류 0
- 웹 앱: `tsc --noEmit` 0건, `vite build` 성공, 헤드리스 Chromium **43 / 43**
- 인라인 JS `quickjs` + `node --check` 통과, UTF-8(BOM 없음) + LF, 내장 캡처 이미지 2장 동일 유지

---

## [저장소] — 2026-12-22

### Changed

- **`server-pack/` v12.1 정본 동기화**: `/workspace/papermc-v12.1-build/PaperMC_PC_AllInOne_v12.1/` 의 40개 파일을
  바이트 단위로 동일하게 반영(`diff -rq` 일치, `.zip`·`.apk` 아카이브 미포함)
- 기존 `server-pack/` 의 CrossPlay Forge 템플릿 10개 파일은 `legacy/crossplay-forge-server-pack/` 으로 원형 보존
- `apps/desktop` 의 `extraResources` · `main.js` 경로를 `legacy/crossplay-forge-server-pack` 으로 맞춰 기존 동작 유지
- `README.md` 신규 작성, `CHANGELOG.md` 신규 작성 (v8~v12.1 이력)
- `index.html` · `metadata.json` · `package.json`(`crossplay-forge@12.1.0`) · `package-lock.json` v12.1 표기

### Added (웹 앱)

- `src/components/ScrollProgressBar.tsx` + `src/index.css` — 상단 차오르는 스크롤 진행 바
- `src/components/ProductPreview.tsx` + `src/assets/v12.1/*.png` — 실제 v12.1 화면 캡처 2장을 브라우저 창 목업으로 표시,
  PC(8787)/휴대폰(8765) 탭 · 주소창 · 클릭/Enter 확대 라이트박스(ESC · 배경 · ✕ · ←/→)
- `src/components/ReleaseDownload.tsx` + `src/utils/releaseInfo.ts` — GitHub Release `v12.1` 자산 4개 다운로드 카드,
  포트 안내, v12.1 하이라이트. 모든 다운로드 링크는 Release 자산의 ASCII 파일명
  (`PaperMC_PC_AllInOne_v12.1.zip`, `PaperMC_Remote_v11.apk`, `pc_manual_ko.txt`, `mobile_manual_ko.txt`)을 사용
- `src/components/TopBar.tsx` — `v12.1` 버전 배지, 좁은 화면 헤더 간격 보완(390px 가로 넘침 0)
- `src/App.tsx` — 푸터에 `GitHub Release v12.1 다운로드` 링크와 버전 표기
- `.gitignore` — v12.1 실행 시 자동 생성되는 개인 설정·서버 파일 무시 규칙 추가

### Tests

- `tsc --noEmit` 오류 0건, `vite build` 성공
- 헤드리스 Chromium 검증 **43 / 43 통과** (1440×900 · 390×844)
- 저장소 `server-pack/` 대상 `v12_test.py` **238 / 238 통과**

### Unverified

- 웹 앱의 실제 접속 서버 대상 `/api/ping-server` 실측
- Electron 데스크톱 앱 Windows 패키징(`build-apps.yml`) 결과
