# CrossPlay Forge — PaperMC Crossplay **v12.1**

PC(자바 에디션 · PaperMC) 서버에 모바일(베드락 에디션) 유저가 함께 접속할 수 있도록
**GeyserMC · Floodgate · ViaVersion** 크로스플레이 환경을 만들고 관리하는 프로젝트입니다.

이 저장소에는 두 가지가 함께 들어 있습니다.

- **CrossPlay Forge 웹 앱** (`src/`, `index.html`, `server.ts`): 서버 설정 파일·런처를 브라우저에서 만들고, 기존 서버를 업그레이드·진단하는 React + Vite + Express 앱
- **PaperMC PC 통합 패키지 v12.1 정본 소스** (`server-pack/`): PC 대시보드·휴대폰 리모컨 브리지·PC 모드 분석기·오라클 클라우드 연동이 들어간 올인원 패키지

> **배포 원칙** — `.zip` · `.apk` 실행 파일은 Git 저장소에 커밋하지 않고
> **GitHub Release `v12.1` 자산으로만 배포**합니다.

---

## 최신 릴리스 — `v12.1` (2026-12-22)

- Release 페이지: <https://github.com/khk229241-art/crossplay-forge/releases/tag/v12.1>
- 제목: `PaperMC Crossplay v12.1 (PC + Mobile APK)`

| 자산 (Release 파일명) | 표시 이름 | 크기 | SHA-256 | 다운로드 |
| --- | --- | ---: | --- | --- |
| `PaperMC_PC_AllInOne_v12.1.zip` | PC 통합 패키지 | 990,234 B (약 967 KB) | `6edf5f9265915ef3a1980828de63f9583646f05b8a372d051735361cba5f1be0` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.1/PaperMC_PC_AllInOne_v12.1.zip) |
| `PaperMC_Remote_v11.apk` | 안드로이드 리모컨 앱 v1.0.0 | 9,160,108 B (약 8.7 MB) | `d7603b44287fd44acb00333fce9535c447b19d73ea7c2d0393333b88596a5227` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.1/PaperMC_Remote_v11.apk) |
| `pc_manual_ko.txt` | 컴퓨터용_사용설명서.txt | 58,825 B | `4863797a98e2a1cfad67c2d22b566bba46c593d864a6b1c2c3dd513e5dbc2d8a` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.1/pc_manual_ko.txt) |
| `mobile_manual_ko.txt` | 휴대폰용_사용설명서.txt | 7,677 B | `359a9e5635d1f7661126f8d9f2ed9a91c70d5c6d560bfdb2a709bba20d14e828` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.1/mobile_manual_ko.txt) |

> GitHub Release 자산 파일명은 한글을 `_` 로 치환해 ASCII 파일명(`pc_manual_ko.txt`,
> `mobile_manual_ko.txt`)으로 올라갔습니다. 표시 이름은 `컴퓨터용_사용설명서.txt`,
> `휴대폰용_사용설명서.txt` 와 같습니다. 링크는 위 ASCII 파일명을 그대로 사용해야 깨지지 않습니다.

---

## v12.1 핵심 변경 · 수정 사항

- **포트 분리 및 충돌 해결**: PC 대시보드(`viewer.py`) **8787** / 휴대폰 리모컨(`mobile_bridge.py`) **8765** —
  포트가 달라 동시에 켜도 충돌하지 않습니다. Windows `SO_REUSEADDR` 포트 감지도 보완했습니다.
- **UI 개편**: 8탭 대시보드(`상태·전원 / 콘솔 / 초대·접속 / 백업 / 리소스팩·플러그인 / PC 모드 분석 / 로그·오류 / 진단·도움말`)와
  모바일 웹 UI를 새로 구성했습니다.
- **브라우저 창 목업 제품 화면 미리보기**: `PaperMC_AutoServer_Guide.html` · `manual.html` 에
  실제 v12.1 실행 화면 캡처를 브라우저 창 목업 틀에 넣어 크게 보여 줍니다.
  PC 대시보드(8787) ↔ 휴대폰 리모컨(8765) 탭 전환, 클릭/Enter로 확대(라이트박스), ←/→ 전환, ESC/배경/✕ 닫기.
- **차오르는 스크롤 진행 바**: `dashboard.html` · `mobile_app.html` · `manual.html` · `PaperMC_AutoServer_Guide.html`
  4종 HTML 상단에 스크롤 비율만큼 차오르는 진행 바를 추가했습니다.
- **PC 모드 기능 강화**: `.jar` 모드 분석·자산 추출·Geyser 연동(`mod_converter.py`)과
  선택적 AI/로컬 LLM 재구현 초안(`--ai-rebuild`, Ollama 자동 모델 감지 `/api/ps` → `/api/tags` → `/v1/models`).
- **리소스팩 자동 변환**: `resource_pack_converter.py` + `리소스팩_자동변환.bat` (Geyser `packs/` 연동).
- **오라클 클라우드 연동(선택)**: 오라클 Always Free로 24시간 무료 서버를 운영하는 `oracle_cloud/` 스크립트와 가이드.
- **백업 복원 롤백**: 백업 복원이 실패하면 원래 상태로 되돌립니다.
- **초보자용 쉬운 설명서 3종**: `사용설명서.txt`(3분 빠른 시작 · 파일 역할표 · Q&A),
  `필수_준비물_및_유의점_가이드.txt`, `oracle_cloud/오라클_클라우드_24시간_가이드.txt`.
- **EXE 빌드**: `build_exe.bat` → `PaperMC_PC_Server_v12.exe` (PyInstaller onefile, 3개 hidden import).

전체 변경 이력은 [CHANGELOG.md](CHANGELOG.md)를 참고하세요.

---

## 빠른 시작 — PC 통합 패키지 v12.1

1. Release에서 `PaperMC_PC_AllInOne_v12.1.zip` 을 내려받아 `C:\mc_server` 같은 일반 폴더에 **완전히 압축 해제**합니다.
2. 준비물 3가지를 넣습니다.
   - **Java 21(64비트)** 설치 — <https://adoptium.net/temurin/releases/?version=21>
   - **PaperMC 코어** — <https://papermc.io/downloads/paper> 에서 받아 `server/server.jar` 로 넣기
   - **크로스플레이 플러그인** — <https://geysermc.org/download> 에서 `Geyser-Spigot.jar` 와 `Floodgate-Spigot.jar` 를 `server/plugins/` 에 한 쌍으로 넣기
3. `start_all.bat` 실행 → `[1] 대시보드 시작` (또는 최초 1회 `build_exe.bat` 으로 만든 `PaperMC_PC_Server_v12.exe` 실행)
4. 브라우저에 <http://127.0.0.1:8787/dashboard.html> 이 열리면 **`▶ 서버 시작`** → 콘솔에 `Done (X.XXXs)! For help, type help` 확인
5. 끌 때는 창을 X로 닫지 말고 반드시 **`■ 안전 종료`**
6. 휴대폰 리모컨: `모바일앱_실행.bat` 실행 → 검은 창의 PIN/주소를 `PaperMC_Remote_v11.apk` 앱이나 휴대폰 브라우저(`http://내PC아이피:8765`)에 입력

## 포트 안내

| 용도 | 포트 | 프로토콜 | 실행 스크립트 |
| --- | ---: | --- | --- |
| PC 대시보드 | **8787** | HTTP (`127.0.0.1`) | `viewer.py` (`start_all.bat` [1]) |
| 휴대폰 리모컨 브리지 | **8765** | HTTP (같은 Wi-Fi) | `mobile_bridge.py` (`모바일앱_실행.bat`) |
| 휴대폰 리모컨 자동 검색 | **8766** | UDP | `mobile_bridge.py` |
| 마인크래프트 PC(Java) 접속 | **25565** | TCP | PaperMC |
| 마인크래프트 모바일(Bedrock) 접속 | **19132** | UDP | GeyserMC + Floodgate |
| 블루투스 리모컨 (RFCOMM 채널 4) | — | Bluetooth SPP | `bluetooth_bridge.py` |

> 대시보드(8787)와 휴대폰 리모컨(8765)은 포트가 달라 **동시에 켜도 충돌하지 않습니다.**
> 8787이 이미 쓰이면 대시보드가 다음 빈 포트(8788~)를 자동으로 찾아 안내합니다.

---

## 저장소 구성

```
.
├── src/                     CrossPlay Forge 웹 앱 (React + Vite + Tailwind)
│   ├── components/          ServerBuilderView · ServerUpgraderView · OptimizationGuideView ·
│   │                        NetworkGuideView · MobileInviteView · LiveDiagnosticsView ·
│   │                        TopBar · ScrollProgressBar(v12.1) · ProductPreview(v12.1) · ReleaseDownload(v12.1)
│   ├── utils/               configGenerator · optimizationGenerator · serverUpgrader · releaseInfo
│   ├── assets/v12.1/        실제 v12.1 실행 화면 캡처 2장 (PC 대시보드 2160×1350, 휴대폰 리모컨 960×1600)
│   └── types/
├── server.ts                Express API (/api/catalog, /api/build-bundle, /api/ping-server)
├── index.html · metadata.json · package.json · tsconfig.json · vite.config.ts
├── server-pack/             v12.1 정본 소스 40개 파일 (Release zip과 동일한 구성)
│   ├── viewer.py            PC 대시보드 서버 (8787)
│   ├── dashboard.html · manual.html · PaperMC_AutoServer_Guide.html · mobile_app.html
│   ├── mobile_bridge.py · bluetooth_bridge.py · mobile_app.html · manifest.json · icon-*.png
│   ├── error_advisor.py · mod_converter.py · resource_pack_converter.py
│   ├── start_all.bat · 서버실행.bat · start_server.ps1 · 모바일앱_실행.bat · firewall.bat · build_exe.bat …
│   ├── oracle_cloud/        오라클 클라우드 24시간 서버 스크립트 + 가이드
│   ├── 사용설명서.txt · 필수_준비물_및_유의점_가이드.txt
│   └── .github/workflows/build-exe.yml   (v12.1 원본 zip에 포함된 EXE 빌드 워크플로)
├── legacy/crossplay-forge-server-pack/   v12.1 이전 웹 빌더/데스크톱용 템플릿 (보존용 원본)
├── apps/desktop/            Electron 데스크톱 서버 관리자 스캐폴드
├── apps/android/            안드로이드 동반 앱 안내
└── .github/workflows/       build-apps.yml (데스크톱 앱) · release-assets.yml (태그 시 server-pack zip)
```

### `server-pack/` 와 `legacy/`

- `server-pack/` 은 `/workspace`에서 만든 v12.1 정본과 **바이트 단위로 동일한** 40개 파일입니다
  (`.zip`·`.apk` 아카이브는 넣지 않았습니다). 단, `manual.html` · `PaperMC_AutoServer_Guide.html` 두 설명서는
  추가 UI 요청에 따라 **한 줄씩 보이는 아코디언 리스트 뷰**로 개선했습니다(표·그리드·목록 → 기본 접힘 `<details class="row">` 행,
  클릭·탭으로 부드럽게 펼침, 우측 `▾` 셰브론 회전, 검색·모두 펼치기 연동).
- v12.1 이전에 `server-pack/` 에 있던 CrossPlay Forge 웹 빌더/데스크톱용 템플릿 10개 파일
  (`server.properties`, `eula.txt`, `spigot.yml`, `config/paper-world-defaults.yml`, `plugins/.../config.yml`,
  `start-server.bat`, `start-server.sh`, 안내 문서 2종)은 잃어버리지 않도록
  `legacy/crossplay-forge-server-pack/` 에 원형 그대로 보존했습니다.
- `apps/desktop` 은 이 `legacy/crossplay-forge-server-pack/` 을 `extraResources` 로 묶어
  기존 `start-server.bat` 동작을 그대로 유지합니다.

---

## CrossPlay Forge 웹 앱

브라우저에서 크로스플레이 서버 설정을 만들고 바로 `.zip` 으로 내려받는 도구입니다.

| 작업 탭 | 내용 |
| --- | --- |
| 서버 빌더 | 서버 이름·버전·포트·인증·최적화 프리셋을 고르고 `server.properties` · Geyser · Floodgate · `start.bat` 미리보기 후 패키지(.zip) 생성 |
| 서버 업그레이드 | 기존 서버 폴더/설정 파일을 불러와 모바일 접속을 막는 충돌 항목 진단·업그레이드 |
| 최적화 · 절전 | 저지연·균형·저전력·저사양 프리셋과 `paper-world-defaults.yml` · `spigot.yml` · JVM 플래그 |
| 네트워크 | playit.gg · 포트포워딩 · LAN 3가지 연결 모드 안내 |
| 모바일 초대 | `minecraft://` 딥링크 + QR 코드 초대장 생성 |
| 접속 진단 | PC(TCP)·모바일(UDP) 실시간 핑 테스트 |

v12.1 반영 사항 (웹 앱):

- 상단 **차오르는 스크롤 진행 바** (`ScrollProgressBar`) — 스크롤 비율만큼 차오르며, 스크롤이 없으면 숨김
- **제품 화면 미리보기** (`ProductPreview`) — 실제 v12.1 실행 화면(PC 대시보드 8787 / 휴대폰 리모컨 8765)을
  브라우저 창 목업 틀에 표시, 탭 전환 · 클릭/Enter 확대(라이트박스) · ←/→ 전환 · ESC/배경/✕ 닫기
- **v12.1 Release 다운로드 안내** (`ReleaseDownload`) — 위 Release 자산 4개와 포트 안내를 앱 안에서 바로 연결
  (ZIP · APK 는 저장소가 아니라 GitHub Release 자산을 가리킵니다)
- 헤더 버전 배지 `v12.1`, 푸터 Release 링크, `index.html` · `metadata.json` v12.1 표기, `package.json` `crossplay-forge@12.1.0`

### 웹 앱 실행

```bash
npm install
npm run dev      # 개발 서버 (기본 http://localhost:3000)
npm run build    # vite build → dist/
npm run lint     # tsc --noEmit 타입체크
NODE_ENV=production npm start   # 빌드 결과(dist)를 server.ts 로 서빙
```

Node.js 22 이상을 권장합니다. 외부 API 없이도 내장 표준 카탈로그(fallback)로 동작하며,
인터넷이 있으면 PaperMC Fill v3 · GeyserMC · Modrinth 공식 API에서 최신 빌드를 가져옵니다.

### GitHub Actions

- `build-apps.yml` — `main` 푸시/태그 시 `apps/desktop` Electron 앱을 `windows-latest`에서 패키징
- `release-assets.yml` — `v*` 태그 또는 수동 실행 시 웹 앱 빌드 후 `server-pack/` 을 zip으로 만들어 Release에 첨부
- `server-pack/.github/workflows/build-exe.yml` — v12.1 원본 zip에 포함된 `PaperMC_PC_Server_v12.exe` PyInstaller 워크플로.
  GitHub Actions는 저장소 **루트**의 `.github/workflows/` 만 자동 실행하므로, 이 워크플로를 자동으로 돌리려면
  루트로 옮기고 `working-directory: server-pack` 을 지정해야 합니다.

---

## 검증 결과 (2026-12-22)

| 항목 | 결과 |
| --- | --- |
| v12 회귀 테스트 `v12_test.py` (저장소 `server-pack/` 대상) | **238 / 238 통과** |
| 변환기 · LLM E2E `converters_e2e.py` (v12와 동일한 변환기 코드) | **292 / 292 통과** |
| v12.1 브라우저 검증 `verify_preview.py` (지원 가이드/매뉴얼 × 다크/라이트 + 390px) | **82 / 82 통과** |
| 웹 앱 타입체크 `tsc --noEmit` | **오류 0건** |
| 웹 앱 프로덕션 빌드 `vite build` | **성공** (dist 생성) |
| 웹 앱 헤드리스 Chromium 검증 (1440×900 · 390×844) | **43 / 43 통과** — 진행 바 0→50→100%, 탭 전환, 라이트박스(ESC·배경·✕·←/→), Release 링크 5개, 가로 넘침 0, 콘솔 오류 0 |

## 미확인 사항 (솔직 기재)

아래 항목은 실제 환경에서 아직 검증하지 못했습니다.

- Windows 실기기에서의 `.bat` · `.exe` 실행 및 UAC(관리자 권한) 동작
- 실제 Geyser 인게임 접속 · 커스텀 매핑 로드
- 실제 Android 기기에서의 `PaperMC_Remote_v11.apk` 실행 및 연결
- 외부 AI API(Gemini · DeepSeek · OpenAI 호환) · 실제 Ollama/LM Studio 호출
- Oracle Cloud Always Free VM 실기기 설치 및 운영
- `apps/desktop` Electron 앱의 Windows 패키징(`build-apps.yml`) 실행 결과
- 웹 앱의 실제 접속 서버 대상 `/api/ping-server` 실측(로컬 UI·API 동작만 확인)

---

## 변경 이력

[CHANGELOG.md](CHANGELOG.md) 참고 — v8 · v9 · v10 · v11 · v12 · **v12.1** 및 저장소 정비 내역.

## 라이선스

별도 라이선스 파일은 아직 없습니다. 외부 사용 전 저장소 소유자에게 문의하세요.
