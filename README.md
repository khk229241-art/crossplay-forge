# CrossPlay Forge — PaperMC Crossplay **v12.2**

PC(자바 에디션 · PaperMC) 서버에 모바일(베드락 에디션) 유저가 함께 접속할 수 있도록
**GeyserMC · Floodgate · ViaVersion** 크로스플레이 환경을 만들고 관리하는 프로젝트입니다.

이 저장소에는 세 가지가 함께 들어 있습니다.

- **CrossPlay Forge 웹 앱** (`src/`, `index.html`, `server.ts`): 서버 설정 파일·런처를 브라우저에서 만들고, 기존 서버를 업그레이드·진단하는 React + Vite + Express 앱
- **PaperMC PC 통합 패키지 v12.2 정본 소스** (`server-pack/`): PC 대시보드·휴대폰 리모컨 브리지·PC 모드(.jar) 변환기·리소스팩 변환기·오라클 클라우드 연동이 들어간 올인원 패키지
- **Rust 휴대폰 리모컨 브리지 소스** (`papermc-bridge-rs/`): Python 설치 없이 단일 실행 파일로 동작하는 `mobile_bridge.py` 호환 브리지 (HTTP 8765 · UDP 8766)

> **배포 원칙** — `.zip` · `.apk` 실행 파일은 Git 저장소에 커밋하지 않고
> **GitHub Release `v12.2` 자산으로만 배포**합니다.

---

## 최신 릴리스 — `v12.2` (2026-12-22)

- Release 페이지: <https://github.com/khk229241-art/crossplay-forge/releases/tag/v12.2>
- 제목: `PaperMC Crossplay v12.2 (PC + Mobile APK v1.1.0)`

| 자산 (Release 파일명) | 표시 이름 | 크기 | SHA-256 | 다운로드 |
| --- | --- | ---: | --- | --- |
| `PaperMC_PC_AllInOne_v12.2.zip` | PC 통합 패키지 | 1,004,304 B (약 981 KB) | `d1687dc88d0da253b22b1c99c1e739400620db251c844a8d3f83e457f0cf5f59` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.2/PaperMC_PC_AllInOne_v12.2.zip) |
| `PaperMC_Remote_v12.2.apk` | 안드로이드 리모컨 앱 v1.1.0 | 9,139,732 B (약 8.7 MB) | `4422e443d47b2342a0518412b7a50d3789c0b4d3ddc0dec514a5bd779c5b6476` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.2/PaperMC_Remote_v12.2.apk) |
| `pc_manual_ko.txt` | 컴퓨터용_사용설명서.txt | 61,689 B (약 60 KB) | `9ee16900e2e6427b859cc34548293d8f2ef5b1bfcd0faa13f72bfd32fb4c7f1f` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.2/pc_manual_ko.txt) |
| `mobile_manual_ko.txt` | 휴대폰용_사용설명서.txt | 8,958 B (약 8.7 KB) | `bb966c23349fd111a402192a6f3016ca42e1e5b306b1a08c070df7d46150f998` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.2/mobile_manual_ko.txt) |

> GitHub Release 자산 파일명은 한글을 `_` 로 치환해 ASCII 파일명(`pc_manual_ko.txt`,
> `mobile_manual_ko.txt`)으로 올라갔습니다. 표시 이름은 `컴퓨터용_사용설명서.txt`,
> `휴대폰용_사용설명서.txt` 와 같습니다. 링크는 위 ASCII 파일명을 그대로 사용해야 깨지지 않습니다.

---

## v12.2 핵심 변경 · 수정 사항

### 🔴 확정 버그 3건 수정

- **PaperMC 자동 다운로드 API를 Fill v3로 교체** (`start_server.ps1`) — 종료된 `api.papermc.io/v2` 대신
  `fill.papermc.io/v3/projects/paper/versions/<버전>/builds?channel=STABLE` 를 조회하고, 내려받은 `server.jar` 의
  SHA-256 을 `checksums.sha256` 과 비교해 불일치 시 임시 파일을 지우고 실패합니다. 실패 시 수동 다운로드 안내도 추가했습니다.
- **로컬 CSRF / DNS 리바인딩 방어 + 웹훅 마스킹** (`viewer.py`) — POST 최상단에서 `Host`(127.0.0.1·localhost·[::1]),
  `Origin`, `Sec-Fetch-Site`, `Content-Type: application/json`, `Content-Length`(음수/비정수 400 · 1MB 초과 413)을 검사하고
  GET 에도 `Host` 검사를 적용합니다. `/api/status` 는 웹훅 원문 주소 대신 `has_webhook` + `webhook_masked`(끝 4자리만)를 돌려줍니다.
- **G1 자동 튜닝 플래그 위치 수정** (`start_server.ps1`) — `$g1Flags` 를 `-jar <server.jar> nogui` **앞**으로 옮겼습니다.

### 🟡 / 🟢 PC 보완

- 미리보기 모바일 탭 링크 `403` → `8765` (`manual.html` · `PaperMC_AutoServer_Guide.html`) — `실제 화면 열기 ↗` 가
  `8787/mobile_app.html`(403) 대신 `http://<PC IP>:8765/` 를 열도록 수정하고 안내 한 줄 추가
- 버전 표기 `v12.2` 통일 — 내부 버전 상수·제목·`User-Agent`·`build_exe.bat`·문서 폴더 트리, EXE 이름 `PaperMC_PC_Server_v12.2.exe`, APK 참조 `PaperMC_Remote_v12.2.apk`
- 접두어별 백업 정리 + 원자적 백업/복원 (`viewer.py`) — `world_backup_*` 7개 / `world_mobile_*` 5개 / `world_bt_*` 5개만 정리(사용자 임의 zip 보존),
  `create_backup` 은 `.part` → `os.replace`, `restore_backup` 은 임시 폴더 추출·검증 후 교체하고 실패 시 롤백
- 오프라인 LAN `get_local_ip()` 폴백 (`viewer.py` · `mobile_bridge.py`) — UDP 라우팅이 실패하면 호스트명 해석·비루프백 IPv4 로 폴백
- `mobile_bridge.py` — QR 안내 문구를 "휴대폰 카메라나 QR 스캐너로 찍으면 `mcremote://` 링크가 열립니다"로 정정(APK에 카메라 스캐너 없음),
  PIN 5회 실패마다 1초 지연, 백업 락/마이크로초 충돌 방지 (기존 프로토콜 `X-PIN` · `/api/status` 6필드 · `/api/backup` · UDP 8766 · `mcremote://` 유지)
- `oracle_connect.bat` — PowerShell 5.1 리다이렉트를 `Out-File -Encoding ascii` 로 바꿔 UTF-16LE 깨짐 방지
- Windows 블루투스 안내 — `Python 3.9 이상` 필요 명시 (`bluetooth_bridge.py` · `필수_준비물_및_유의점_가이드.txt` · `사용설명서.txt`)
- `error_advisor.py` — `run_health_check(panel_port=PORT)` 로 실제 패널 포트 전달, `dashboard.html` — 클립보드 복사 `.catch` 추가
- `사용설명서.txt` Q&A — 자동 다운로드 실패 시 수동 다운로드 안내, `TIME_WAIT` 로 8788 대체 후 복귀 안내

### 📑 설명서 · UI — 아코디언 한 줄 리스트 뷰

- `manual.html` **81줄** · `PaperMC_AutoServer_Guide.html` **33줄** — 카드 그리드·표·목록을 모두
  **한 줄짜리 세로 리스트**로 통일하고, 각 줄을 클릭/탭/Enter 하면 아래로 상세 설명이 **부드럽게 펼쳐지는 아코디언**
  (`<details class="rowacc">` + `▾` 셰브론 회전)으로 개편했습니다. 검색 시 일치 줄 자동 펼침, `모두 펼치기 / 모두 접기` 연동.
- 기존의 **차오르는 스크롤 진행 바**와 **브라우저 창 목업 제품 화면 미리보기**(PC 대시보드 8787 ↔ 휴대폰 리모컨 8765,
  클릭/Enter 확대 라이트박스)는 유지하고, 미리보기 캡처를 v12.2 실제 화면으로 교체했습니다.
- 웹 앱 다운로드 목록도 그리드 대신 한 줄 리스트 행 + SHA-256 표시로 정리했습니다.

### 📱 `PaperMC_Remote_v12.2.apk` (앱 v1.1.0)

- `versionName 1.1.0` · `versionCode 2` · **기존 v11과 같은 서명이라 덮어 설치 가능**, 프로토콜(`X-PIN` · `/api/status` 6필드 · `/api/backup` · UDP 8766 · `mcremote://` · Bluetooth RFCOMM 4) 그대로
- 활성 접속값 분리(자동 갱신이 입력 칸을 덮어쓰지 않음) · `.imePadding()` 키보드 inset · `127.0.0.1` 폴백
- Bluetooth 안정성 개선 · 권한 오류 문구 분리 · 10초 자동 갱신 정리 · `allowBackup=false` · `저장된 연결 정보 지우기`

### 🦀 `papermc-bridge-rs/` — Rust 휴대폰 리모컨 브리지

- Python 설치 없이 **단일 실행 파일**(Windows `.exe` / Linux `x86_64` / Linux `aarch64`)로 24시간 동작하는
  `mobile_bridge.py` 프로토콜 호환 브리지 소스입니다 (`Cargo.toml` · `Cargo.lock` · `src/` 9개 · `tests/integration.rs` · `README_KO.txt`).
- HTTP `8765` · UDP `8766` 자동 탐색 · `mobile_config.json` PIN 고정 · `X-PIN` 인증(5회 실패 시 1초 지연) · `/api/status` 6필드 · `/api/backup` 원자적 zip · `mcremote://connect` 딥링크 · Unix 전용 `SO_REUSEADDR`(Windows 충돌 감지 보존).
- **검증** — `cargo test` **57 / 57 통과**, 정적 링크 `x86_64-unknown-linux-musl` 릴리스 빌드 성공(**692,344 B**, 경고 0), 실제 바이너리 E2E **61 / 61 통과**, 원본 `mobile_bridge.py` 와 같은 조건 대조 일치.
- Windows `.exe` 링크·실행과 ARM64 실행은 이 환경에 MSVC import lib / ARM 장비가 없어 **미확인**이며, `cargo check` 타입 검사만 통과했습니다.
- 이 환경의 GitHub App 토큰에는 `.github/workflows/` 쓰기 권한이 없어 빌드 워크플로는 실행 위치가 아닌
  **`papermc-bridge-rs/ci-templates/build.yml`** 로 보관합니다. 저장소 관리자가 이 파일을 루트 `.github/workflows/`(또는
  저장소 설정에서 워크플로 권한을 허용한 뒤 `papermc-bridge-rs/.github/workflows/`)에 옮기면
  Windows `.exe` · Linux `x86_64` · Oracle ARM64 자동 빌드가 실행됩니다.

### PC 모드(.jar) 변환기 · 리소스팩 변환기

- **PC 모드(.jar) 분석기** `mod_converter.py` + `PC모드_베드락변환_분석기.bat` — Fabric/Forge/NeoForge 모드 분석, 텍스처·소리 등 변환 가능 자산 추출,
  Geyser v2 매핑 초안, 선택적 AI 재구현 초안(`--ai-rebuild`, Gemini · DeepSeek · OpenAI 호환 · Ollama/LM Studio 자동 감지). Java 바이트코드 자체를 자동 변환하지는 않고 "변환 불가 코드"를 정직하게 리포트합니다.
- **리소스팩 자동 변환** `resource_pack_converter.py` + `리소스팩_자동변환.bat` (Geyser `packs/` 연동).
- **오라클 클라우드 연동(선택)** `oracle_cloud/` — Always Free 24시간 서버 스크립트와 가이드.
- **EXE 빌드**: `build_exe.bat` → `PaperMC_PC_Server_v12.2.exe` (PyInstaller onefile).

전체 변경 이력은 [CHANGELOG.md](CHANGELOG.md)를 참고하세요.

---

## 빠른 시작 — PC 통합 패키지 v12.2

1. Release에서 `PaperMC_PC_AllInOne_v12.2.zip` 을 내려받아 `C:\mc_server` 같은 일반 폴더에 **완전히 압축 해제**합니다.
2. 준비물 3가지를 넣습니다.
   - **Java 21(64비트)** 설치 — <https://adoptium.net/temurin/releases/?version=21>
   - **PaperMC 코어** — `start_server.ps1` 자동 다운로드(Fill v3 · SHA-256 검증) 또는 <https://papermc.io/downloads/paper> 에서 받아 `server/server.jar` 로 넣기
   - **크로스플레이 플러그인** — <https://geysermc.org/download> 에서 `Geyser-Spigot.jar` 와 `Floodgate-Spigot.jar` 를 `server/plugins/` 에 한 쌍으로 넣기
3. `start_all.bat` 실행 → `[1] 대시보드 시작` (또는 최초 1회 `build_exe.bat` 으로 만든 `PaperMC_PC_Server_v12.2.exe` 실행)
4. 브라우저에 <http://127.0.0.1:8787/dashboard.html> 이 열리면 **`▶ 서버 시작`** → 콘솔에 `Done (X.XXXs)! For help, type help` 확인
5. 끌 때는 창을 X로 닫지 말고 반드시 **`■ 안전 종료`**
6. 휴대폰 리모컨: `모바일앱_실행.bat` 실행 → 검은 창의 PIN/주소를 `PaperMC_Remote_v12.2.apk` 앱이나 휴대폰 브라우저(`http://내PC아이피:8765`)에 입력
   (Python 없이 쓰려면 `papermc-bridge-rs` 로 만든 바이너리를 같은 옵션으로 실행해도 같은 프로토콜로 동작합니다)

## 포트 안내

| 용도 | 포트 | 프로토콜 | 실행 스크립트 |
| --- | ---: | --- | --- |
| PC 대시보드 | **8787** | HTTP (`127.0.0.1`) | `viewer.py` (`start_all.bat` [1]) |
| 휴대폰 리모컨 브리지 | **8765** | HTTP (같은 Wi-Fi) | `mobile_bridge.py` · Rust `papermc-bridge` (`모바일앱_실행.bat`) |
| 휴대폰 리모컨 자동 검색 | **8766** | UDP | `mobile_bridge.py` · Rust `papermc-bridge` |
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
│   │                        TopBar · ScrollProgressBar · ProductPreview(v12.2) · ReleaseDownload(v12.2)
│   ├── utils/               configGenerator · optimizationGenerator · serverUpgrader · releaseInfo
│   ├── assets/v12.2/        실제 v12.2 실행 화면 캡처 2장 (PC 대시보드 2160×1350, 휴대폰 리모컨 960×1600)
│   └── types/
├── server.ts                Express API (/api/catalog, /api/build-bundle, /api/ping-server)
├── index.html · metadata.json · package.json · tsconfig.json · vite.config.ts
├── server-pack/             v12.2 정본 소스 40개 파일 (Release zip과 동일한 구성)
│   ├── viewer.py            PC 대시보드 서버 (8787) — CSRF/DNS 리바인딩 방어 · 원자적 백업/복원
│   ├── dashboard.html · manual.html · PaperMC_AutoServer_Guide.html · mobile_app.html
│   ├── mobile_bridge.py · bluetooth_bridge.py · mobile_app.html · manifest.json · icon-*.png
│   ├── error_advisor.py · mod_converter.py · resource_pack_converter.py
│   ├── start_all.bat · 서버실행.bat · start_server.ps1 · 모바일앱_실행.bat · firewall.bat · build_exe.bat …
│   ├── oracle_cloud/        오라클 클라우드 24시간 서버 스크립트 + 가이드
│   ├── 사용설명서.txt · 필수_준비물_및_유의점_가이드.txt
│   └── .github/workflows/build-exe.yml   (v12.1 시점 파일 — 아래 참고)
├── papermc-bridge-rs/       Rust 휴대폰 리모컨 브리지 소스 (Cargo.toml · Cargo.lock · src/ · tests/ · README_KO.txt)
│   └── ci-templates/build.yml   GitHub Actions 빌드 워크플로 템플릿 (Windows .exe / Linux x86_64 / ARM64)
├── legacy/crossplay-forge-server-pack/   v12.1 이전 웹 빌더/데스크톱용 템플릿 (보존용 원본)
├── apps/desktop/            Electron 데스크톱 서버 관리자 스캐폴드
├── apps/android/            안드로이드 동반 앱 안내
└── .github/workflows/       build-apps.yml (데스크톱 앱) · release-assets.yml (태그 시 server-pack zip)
```

### `server-pack/` 와 `legacy/` · 워크플로 파일 참고

- `server-pack/` 은 `/workspace`에서 만든 **v12.2 정본**과 40개 파일 중 **39개가 바이트 단위로 동일**합니다
  (`.zip`·`.apk` 아카이브는 넣지 않았습니다). 아코디언 한 줄 리스트 뷰 설명서도 v12.2 정본에 그대로 들어 있습니다.
- **예외 1개 — `server-pack/.github/workflows/build-exe.yml`**: v12.2 빌드의 같은 파일과 비교하면
  버전 문자열 3곳(`PaperMC_PC_Server_v12` → `PaperMC_PC_Server_v12.2`, 아티팩트 이름 `…_v12_exe` → `…_v12.2_exe`)만 다릅니다.
  이 환경의 GitHub App 토큰에 `.github/workflows/` 쓰기 권한이 없어 push 거절을 피하려고 **기존 v12.1 파일을 그대로 두었습니다**
  (실제 v12.2용 워크플로는 Release zip 안에 들어 있습니다). 저장소 관리자가 워크플로 권한으로 바꿔 커밋하면 됩니다.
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

v12.2 반영 사항 (웹 앱):

- `releaseInfo.ts` / `ReleaseDownload.tsx` — GitHub Release **`v12.2`** 자산 4개의 링크·크기·**SHA-256**을 정확히 반영하고, 자산 카드에 SHA-256을 함께 표시
- **제품 화면 미리보기** (`ProductPreview`) — 실제 **v12.2** 실행 화면 캡처(`src/assets/v12.2/`)로 교체,
  PC 대시보드 8787 ↔ 휴대폰 리모컨 8765 탭 전환 · 클릭/Enter 확대(라이트박스) · ←/→ 전환 · ESC/배경/✕ 닫기 유지
- `TopBar.tsx` · `App.tsx` · `index.html` · `metadata.json` · `package.json`(`crossplay-forge@12.2.0`) · `package-lock.json` 모두 `v12.2` 표기
- `ScrollProgressBar` — 상단 차오르는 스크롤 진행 바 유지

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
- `server-pack/.github/workflows/build-exe.yml` — v12.1 시점의 `PaperMC_PC_Server_v12.exe` PyInstaller 워크플로 (위 참고).
  GitHub Actions는 저장소 **루트**의 `.github/workflows/` 만 자동 실행하므로 자동으로 돌리려면 루트로 옮기고
  `working-directory: server-pack` 을 지정해야 합니다.
- `papermc-bridge-rs/ci-templates/build.yml` — Rust 브리지 3종 빌드 워크플로 템플릿. 루트 `.github/workflows/` 로 옮기면
  Windows `.exe` · Linux x86_64 · Linux ARM64 자동 빌드가 실행됩니다(이 저장소에서는 토큰 권한 때문에 템플릿으로만 보관).

---

## 검증 결과 (2026-12-22)

| 항목 | 결과 |
| --- | --- |
| PC `v12_test.py` (v12.2 기대값 사본 · 패키지 및 zip 압축 해제본) | **247 / 247 통과** |
| PC 추가 검증 `v122_extra.py` (CSRF · Host · Content-Length · 웹훅 마스킹 · 백업 정리/원복 · zip-slip · Fill v3/G1 정적 · panel_port) | **45 / 45 통과** |
| 변환기 · LLM E2E `converters_e2e.py` | **292 / 292 통과** |
| 헤드리스 Chromium `verify_v122.py` (진행 바 · 미리보기 목업/라이트박스 · 모바일 탭 8765 · 아코디언 펼침/접힘/검색 · 390px) | **124 / 124 통과** |
| APK 단위 테스트 (Kotlin/Gradle) | **63 / 63 통과** |
| Rust `cargo test` (단위 43 + main 5 + 실제 소켓 통합 9) | **57 / 57 통과** |
| Rust 정적 musl 빌드 + 실제 바이너리 E2E | **성공 · 692,344 B static-pie · 61 / 61 통과** |
| 웹 앱 타입체크 `tsc --noEmit` | **오류 0건** |
| 웹 앱 프로덕션 빌드 `vite build` | **성공** |
| GitHub Release `v12.2` 자산 4개 URL (비로그인 GET) | **HTTP 200 · 크기·SHA-256 원본 일치** |

## 미확인 사항 (솔직 기재)

아래 항목은 실제 환경에서 아직 검증하지 못했습니다.

- Windows 실기기에서의 `.bat` · PowerShell 5.1(`start_server.ps1`) · `.exe`(PyInstaller) 실행 및 UAC(관리자 권한) 동작
- 실제 Android 16 / HyperOS 3 실기기에서의 `PaperMC_Remote_v12.2.apk` 화면 · 키보드 inset · 실제 Wi-Fi/Bluetooth 연결
- 실제 Geyser 인게임 접속 · 커스텀 매핑 로드
- 외부 AI API(Gemini · DeepSeek · OpenAI 호환) · 실제 Ollama/LM Studio 호출 품질
- Oracle Cloud Always Free VM 실기기 설치 및 운영
- Rust 브리지 Windows `.exe` 링크/실행(MSVC import lib 없음) · ARM64 실행(장비 없음) — `cargo check` 타입 검사만 통과
- `apps/desktop` Electron 앱의 Windows 패키징(`build-apps.yml`) 실행 결과
- 웹 앱의 실제 접속 서버 대상 `/api/ping-server` 실측(로컬 UI·API 동작만 확인)

---

## 변경 이력

[CHANGELOG.md](CHANGELOG.md) 참고 — v8 · v9 · v10 · v11 · v12 · v12.1 · **v12.2** 및 저장소 정비 내역.

## 라이선스

별도 라이선스 파일은 아직 없습니다. 외부 사용 전 저장소 소유자에게 문의하세요.
