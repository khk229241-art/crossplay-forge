# CrossPlay Forge v12.5 — Google Antigravity 인수인계 문서

> 목적: 이 저장소를 클론한 직후 **Google Antigravity** 가 바로 이어서 작업할 수 있도록 현재 상태·규칙·빌드/테스트 명령을 정리한 문서입니다.
> 이 파일은 공개 저장소 루트에 함께 커밋되는 인수인계 문서입니다(비밀값·토큰·개인 경로 없음).

---

## 1. 저장소 개요 · 디렉터리 지도

- 저장소: <https://github.com/khk229241-art/crossplay-forge> (공개, `main` 브랜치)
- 목적: PC(Java Edition · PaperMC) 서버에 모바일(Bedrock) 유저가 함께 접속하는 **크로스플레이 환경**을 만들고 관리하는 도구 모음
- 구성: React + Vite 웹 앱(서버 설정 ZIP 생성기) + PaperMC PC 통합 패키지(`server-pack/`) + 단독 Paper 플러그인 + Rust 리모컨 브리지 + Electron 데스크톱 앱

| 경로 | 내용 |
| --- | --- |
| `src/` | 웹 앱 소스 (React 19 + TypeScript + Vite 8 + Tailwind 4). 주요 파일: `App.tsx`, `components/`(서버 빌더·설치 가이드·`AiModConverterView.tsx`·`ReleaseDownload.tsx`·`HelpMenuDrawer.tsx`·`DownloadFlowModal.tsx`·`ProfileAndPacksPanel.tsx`(프로필 저장/불러오기 · 기본 프리셋 4종 · 실시간/재시작 표) 등), `data/helpTopics.ts`(☰ 도움말 28개 주제 데이터) · `data/defaultPacks.ts`(기본 리소스팩 프리셋 4종 + FAQ), `utils/`(`releaseInfo.ts` = Release v12.5 자산 크기·SHA-256·단독 배포 URL 단일 출처 · `commandBlockAssistant.ts` · `modPrecheck.ts`, `configGenerator.ts`, `bundleBuilder.ts`, `profanityFilter.ts`, `helpSearch.ts`, `profileIO.ts`(crossplay-forge-profile/v1 내보내기·불러오기·검증), `applyModeInfo.ts`(실시간 vs 재시작 메타데이터) 등) |
| `server.ts` · `index.html` · `metadata.json` · `package.json` | Express 서버(로컬 개발·임베드용) · 진입 HTML · 앱 메타데이터(`crossplay-forge@12.5.0`) |
| `server-pack/` | **PC 통합 패키지 v12.5 정본 87개 파일** — 🆕 `command_assistant.py` · `command_block_ai.bat` · `mod_converter.py` v2(사전 판별 · `StagedModPipeline` · `--resume`) · 🆕 1단계 키트(`tools/neoforge_config.py` · `tools/parity_loop_neoforge.py` · `tools/hardware_autotune.py` · `tools/velocity_dual_server.py` · `velocity_dual_server/` 25개 파일: NeoForge 26.3 + 26.3 미만 자동 ViaProxy + Velocity 2서버 듀얼 스타터) · 딸깍 1클릭 `0_여기만_누르세요_서버시작.bat` · `0_여기만_누르세요_종료및백업.bat` · `1_대시보드_열기.bat` · `3줄_빠른시작.txt` · `tools/oneclick_ctl.ps1`, `mod_converter.py`(PC 모드 .jar → Bedrock/Paper 재구현 5단계 AI 파이프라인), `viewer.py`(대시보드, 기본 포트 8787 · `--auto-start` · 초간단 모드 API · `POST /api/apply-and-restart`), `dashboard.html`(초간단 모드 · 자동 공지 후 재시작), `error_advisor.py`, `resource_pack_converter.py`, `mobile_bridge.py`(HTTP 8765 · UDP 8766), `bluetooth_bridge.py`(RFCOMM 4), `mobile_app.html`, `start_server.ps1`, `start-server.bat`, `*.bat` 런처, `oracle_cloud/`, `bedrock_packs/`, `java_mods/`, `server/` 자리표시자, 설명서(`1순위 설명서.txt`(CRLF) · 🆕 `세부 설명.txt`(4,893줄 CRLF) · 🆕 `bat_실행방법.txt`(513줄 CRLF) · `주제별 정리.html` · `PaperMC_AutoServer_Guide.html` · `필수_준비물_및_유의점_가이드.txt`(CRLF)) |
| `PaperMC_v12.2_QuickStart.html` (저장소 루트) | 빠른 시작 페이지 — **파일명은 레거시 `v12.2` 그대로 유지**(기존 북마크·`pages.yml` 복사 경로 유지), 내용은 **v12.5**. Pages 빌드 시 `dist/` 루트로 복사되어 `/crossplay-forge/PaperMC_v12.2_QuickStart.html` 로 열립니다(server-pack 47개 파일에는 포함되지 않음) |
| `modconverter-plugin/` | 단독 Paper 플러그인 **`ModConverterPlugin-1.0.0.jar`** 소스(Java 17, Paper API 1.20.4). `build.sh` · `test.sh` · `src/main/java` · `src/test/java` · `test-fixtures/` (컴파일용 `libs/` jar 는 git 제외, Release `ModConverterPlugin-1.0.0-source.zip` 에 포함). 명령어 `/modconvert`(=`/mc`) `analyze·convert·install·ai-rebuild·status` |
| `crossplaypack-plugin/` | 선택(옵셔널) **CrossPlayPack v1.0.0** 공개 문서 미러 — `README_KO.txt`(설치 4단계 · 모바일 터치 호환성 점검 표 · 기능 6종 선택(토글) 방법 · 검증/미확인). 바이너리(JAR · `.mcpack` · 소스 ZIP)는 git 에 커밋하지 않고 Release `v12.5` 자산(22개 중 4개)으로만 배포. Paper 1.21.1 · Java 21 · Floodgate/Geyser softdepend |
| `papermc-bridge-rs/` | Rust 버전 리모컨 브리지(`mobile_bridge.py` 와 HTTP 8765 / UDP 8766 프로토콜 호환, Bluetooth 제외). `Cargo.toml`, `src/`, `tests/`, `ci-templates/build.yml`. GitHub Actions `papermc-bridge-build.yml` 가 Windows `.exe` / Linux x86_64 / Linux aarch64(정적 musl)를 빌드 |
| `public/guides/` | GitHub Pages에서 여는 HTML 설명서 뷰어: `topic-guide.html`(= `주제별 정리.html`), `auto-server-guide.html`(= `PaperMC_AutoServer_Guide.html`), `security-and-guide.html`(보안·바로가기·주제별 가이드 10주제 · 131,919 B · 외부 CDN 0 · 해시 앵커 자동 펼침 · `#bat-to-exe`에 `bat_실행방법.txt` 요약 콜아웃), `icon-192.png` |
| `apps/desktop/` | Electron 45 메뉴얼·서버팩 런처(`main.js`, `preload.js`, `electron-builder`로 Windows NSIS EXE 빌드). `npm run dist` |
| `apps/android/` | 안드로이드 컴패니언 앱 문서만 있음(README). 실제 리모컨 APK(`com.geonhu.mcremote`, Kotlin + Jetpack Compose) 소스는 이 저장소에 커밋되어 있지 않음 |
| `legacy/` | 초기 버전 산출물 참고용 |
| `.github/workflows/` | `pages.yml`(Pages 배포), `build-exe.yml`(Windows Server EXE 빌드), `build-apps.yml`(Desktop EXE + Android), `papermc-bridge-build.yml`(Rust 브리지), `release-assets.yml`, `codacy.yml` |
| `README.md` · `CHANGELOG.md` | 배포 안내(맨 위 "딱 2개만 받으세요" · 자산 표 · 검증표) · 변경 이력 |

**배포 원칙**: `.zip` · `.apk` · `.jar` · `.exe` 같은 바이너리는 **git 에 커밋하지 않고** GitHub Release 자산으로만 배포합니다(`.gitignore` 에 `*.jar`, `*.zip`, `*.apk`).

---

## 2. 현재 배포 상태 (2026-12-23)

## 2. 현재 배포 상태 (2026-12-25 · v12.5 최종 통합)

> 이 문서의 날짜가 붙은 이전 절(2026-12-24·2026-12-23 등)은 당시의 과거 기록입니다(v12.3 자산·해시 포함). 현재 값은 아래 2026-12-25 절과 Release `v12.5` 를 따릅니다.

### 🛠️ 2026-12-25 v12.5.2 — 원클릭 네트워크 자동 설정 + 단계별 가이드 + APK v12.5.2 + UI/UX 3건

- **새 파일** — `server-pack/tools/net_autofix.py`(230줄+ · stdlib 전용 · SSDP/UPnP SOAP · CGNAT 판별 · `--dry-run`/`--json`/`--check-only`) · `server-pack/fix_network_auto.bat`(순수 ASCII+CRLF+BOM 0 · 19132 TCP+UDP · 25565 TCP 방화벽 + `tools/net_autofix.py`) · `ws-linux-pack/scripts/setup_network_auto.sh`(0755 · LF · ufw + 같은 진단 · `--dry-run`/`--check-only`/`--no-ufw`) · `src/components/NetworkSetupStepsGuide.tsx`(기본 접힘 4단계 · CSS grid `0fr→1fr` · `aria-expanded`/`aria-controls`).
- **수정** — `src/components/DownloadFlowModal.tsx`(IME 가드) · `CommandBlockGeneratorCard.tsx`(단일 `enableToggle` role=switch · 동적 `aria-checked`) · `ProfileAndPacksPanel.tsx`(`기본 추천` `bg-emerald-700`) · `NetworkGuideView.tsx`(단계별 가이드 상단 배치) · `index.css`(`.net-step-panel` 전환) · `server-pack/0_여기만_누르세요_서버시작.bat`(안내 1줄) · `ws-linux-pack/scripts/LINUX_QUICKSTART.txt` · `ws-linux-pack/build_linux_pack.py` · `ws-linux-pack/verify_linux_pack.py`(70개 = 공용 61 + Linux 9 · 389 PASS / 0 FAIL) · `tests/test_net_autofix.py`(31개).
- **APK v12.5.2 반영** — `PaperMC_Remote_v12.5.2.apk` **9,680,748 B** `461ccf5bbe0d43a0bfbb7dcbc5d5d7aeaa7471b242a9d40c8479be411e2d9942`(versionCode 6 · 349/349) · `papermc-remote-android-v12.5.2.zip` **293,916 B** `99f54ab5f46c14c86897292e15867072f5f43112517191ef21301224788b81c6`. Release `v12.5` 의 `v12.5.1` APK·소스 자산 교체(24자산 유지).
- **ZIP 5종 재포장** — PC **2,253,654 B** `a01719b9e0624fa9386998c14b34eebc5db56a43b2fe39ed69091720e4446591`(87개) · Linux **2,245,248 B** `7b8cbd93eeec7794a5428bfcd3ea28b977110fe16a8ceb8df386ad3a80b16c8f`(70개) · server-pack **2,256,442 B** `e413d5df016c2cd2e2904bcd733cbd0dbe0f22513517e212665f49f13418b86f`(87개 + 디렉터리 23) · Extras **11,761,025 B** `f91893ae6da2401e42ae13090c94a1d90481e3cbab9ac6d152de4e38823289df`(81개) · Remote Standalone **10,122,596 B** `486bba945543d77cdbe23af93722b87c91b170e95bfb82cb405673e7c2b647ef`.

### 🫧 2026-12-25 v12.5 — 웹(Liquid Glass v1 + UI/UX 플레이북) · `.bat` · Linux `.sh` UI/UX 업그레이드 · Release `v12.5` 자산 4종 재업로드

- **웹 (`src/`)** — 🆕 `components/liquid-glass/liquid-glass.css`(422줄 · 순수 CSS · 외부 패키지 0 · WebGL2/`<canvas>` 0 · gzip +1.58 kB) + `index.css` import 2줄 · `TopBar`/`ReleaseDownload`/`DownloadFlowModal`/`DownloadModeGuide`/`CommandBlockGeneratorCard` 에 `lg-*` 클래스만 추가(문구·`data-testid`·`role`/`aria`·치수 유지) · `ReleaseDownload` 상단 요약 스트립 `data-testid="release-summary-strip"`(`v12.5` · `Windows · Linux · Android` · `무료 오픈소스` · `24개 자산`) + `RELEASE_ASSET_COUNT = 24` · 어두운 터미널 2곳을 뺀 `text-slate-400` 33곳 → `text-slate-500` · `index.css` `prefers-reduced-motion` 전역 `0.01ms` → `0s`.
- **CLI** — `server-pack/command_block_ai.bat`(순수 ASCII + 엄격 CRLF + BOM 0 · 섹션 박스 헤더 · `[1]`~`[6]` 그룹핑 · `[RECOMMENDED]` 태그 · `[6]` 조용한 서버 도움말 딱 2항목 · `gamerule` 없음) · `ws-linux-pack/scripts/command_block_ai.sh`(0755 · 엄격 LF · BOM 0 · `bash -n` OK · 같은 박스 헤더·그룹·`[RECOMMENDED]` 대칭).
- **ZIP 4종 재포장 · Release `v12.5` 자산 24개 유지** — `PaperMC_PC_AllInOne_v12.5.zip` **2,253,654 B** `a01719b9e0624fa9386998c14b34eebc5db56a43b2fe39ed69091720e4446591`(87개) · `PaperMC_Linux_AllInOne_v12.5.zip` **2,245,248 B** `7b8cbd93eeec7794a5428bfcd3ea28b977110fe16a8ceb8df386ad3a80b16c8f`(70개 = 공용 61 + Linux 9 · `.sh` 11개 0755) · `crossplay-server-pack.zip` **2,256,442 B** `e413d5df016c2cd2e2904bcd733cbd0dbe0f22513517e212665f49f13418b86f`(87개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,761,025 B** `f91893ae6da2401e42ae13090c94a1d90481e3cbab9ac6d152de4e38823289df`(81개 · 공유 69/69 바이트 동일). 기존 `v12.3` 18자산 무변경.
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `test_bat_safety.py` **7/7** · `verify_linux_pack.py` **389 PASS / 0 FAIL / SKIP 1** · 라이브 Playwright 390×844 / 844×390 / 1280×900 · 비로그인 GET **24/24 HTTP 200 + 크기·SHA-256 일치**.
- **미확인** — 실제 Windows `cmd.exe` `.bat` 실행 · 실제 Linux 터미널 글꼴·색 환경별 박스 정렬.

### 🚀 2026-12-25 v12.5 — 최종 통합 배포: 커맨드 블록 AI · 모드 변환기 v2 · 서버 소음 도움말 · APK v12.5.2 · Release `v12.5` 자산 24개

- **Release `v12.5` 자산 22 → 24개** — 신규 2개 `PaperMC_Remote_v12.5.2.apk` **9,680,748 B** `461ccf5b…9942`(versionCode 6 / versionName 12.5.2 · 같은 v2 서명 `8c71b9fb…654b9` · 349/349) · `papermc-remote-android-v12.5.2.zip` **293,916 B** `99f54ab5…81c6`(61개 항목). 기존 `PaperMC_Remote_v12.5.apk` 자산 보존 · 기존 `v12.3` 18자산 무변경.
- **ZIP 5종 재포장** — `PaperMC_PC_AllInOne_v12.5.zip` **2,253,654 B** `a01719b9e0624fa9386998c14b34eebc5db56a43b2fe39ed69091720e4446591`(87개) · `PaperMC_Linux_AllInOne_v12.5.zip` **2,245,248 B** `7b8cbd93eeec7794a5428bfcd3ea28b977110fe16a8ceb8df386ad3a80b16c8f`(70개 = 공용 61 미러 + Linux 전용 9 · `.bat` 제외 유지 · `verify_linux_pack.py` 389 PASS / 0 FAIL) · `crossplay-server-pack.zip` **2,256,442 B** `e413d5df016c2cd2e2904bcd733cbd0dbe0f22513517e212665f49f13418b86f`(87개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,761,025 B** `f91893ae6da2401e42ae13090c94a1d90481e3cbab9ac6d152de4e38823289df`(81개 · 공유 69/69 바이트 동일 · APK v12.5.2) · `PaperMC_Remote_Standalone_v12.5.zip` **10,122,596 B** `486bba945543d77cdbe23af93722b87c91b170e95bfb82cb405673e7c2b647ef`(APK v12.5.2).
- **PC `server-pack/` 83 → 87개 파일** — 🆕 `command_assistant.py` **81,546 B** `54fedeb6…d6d7`(자연어 → Java 명령어 · Floodgate `.닉네임` · 위험 명령 경고 · Google 검색 링크 · 선택형 AI) · 🆕 `command_block_ai.bat` **2,461 B** `afe7d492…db66`(순수 ASCII+CRLF · 메뉴 `[6]` 조용한 서버 도움말 = 팬 소리 · 콘솔 로그 도배 딱 2항목 · `gamerule` 안내 없음) · ♻️ `mod_converter.py` **427,418 B** `fa9ac986446488ed5cfded135fe76a6700ee17d9ea6c485e526a02037f770e5a`(v2: `SUPPORTED` / `PARTIAL_BEST_EFFORT` / `UNSUPPORTED_SKIP` 사전 판별 · `StagedModPipeline` 5단계 · `checkpoint.json` · `--resume`).
- **🛠️ 리눅스·윈도우 감사 수정 (H-1~H-4 · M-1~M-4 · 저위험 정리)** — `tools/safe_updater.py` 허용 목록에 `command_assistant.py` 추가(H-1) · `velocity_dual_server/*` 스크립트·`tools/*.py`·`VELOCITY_*`·`*.template` 허용 + `forwarding.secret`·`velocity.toml`·`server.properties`·`eula.txt`·`proxy/plugins/*/config.yml`·`user_jvm_args.txt` 보호(H-4) · 신규 파일 권한 ZIP `external_attr` 0644/0755(M-7) · 롤백 시 비게 된 자동 생성 폴더 정리 · `update_pack.sh` 모든 하위 `.sh` 0755 보정(H-4) · Linux 전용 **`command_block_ai.sh`** 래퍼 추가(H-2) · `LINUX_QUICKSTART.txt` 「🔇 서버가 시끄울 때? — 2가지」 절(H-3) · 파일 수 70개(공용 61 + Linux 9)·`.sh` 11개·chmod 안내·Java 25 병기(M-6·M-8·L-2) · `tools/adaptive_tuner.py` 로컬 LLM 자동 감지 `/api/ps→/api/tags→/v1/models`(M-1) · `base_url` https/로컬 http 검증(M-2, `mobile_bridge.py` 400 `AI_BASE_URL_REJECTED`) · `mod_converter.py`·`adaptive_tuner.py` 3xx 리다이렉트 시 키 헤더 유출 차단(M-3) · `command_assistant.py` `밤→낮`/`낮→밤`/`밤 -> 낮` 인식(M-4) · Claude `max_tokens` 유지(L-3) · DeepSeek `thinking disabled`(L-4) · `server/logs/latest.log` 경로(L-10) · 토글 단독 실행 도움말 생략(L-9) · `start_server.sh` `local_ip()` 폴백(M-11) · UA `12.5-Linux`(L-1) · 검증: `pyflakes` 0 · `verify_linux_pack.py` **389 PASS / 0 FAIL / SKIP 1** · AI 감사(mock) **77/77** · v12.3→v12.5 업데이트 실증 30/30 · `test_command_assistant.py` 37 passed(+65 subtests) · `test_mod_converter_v2.py` 18 passed · `test_safe_updater.py` 37 passed(+8 subtests) · `test_adaptive_tuner.py` 105 passed · `test_bat_safety.py` 7/7.
- **웹 (`src/`)** — 🆕 `utils/commandBlockAssistant.ts`(규칙 엔진 1,543줄 · 효과 39종 · 안전성 `analyzeCommandSafety` · 인젝션 정제 · `buildGoogleSearchUrl` · `extractCommandsFromText` · `requestAiCommandDraft`) · `utils/modPrecheck.ts` · `components/CommandBlockGeneratorCard.tsx`(ON/OFF 토글 `localStorage.command_block_enabled` · 예시 칩 6개 · AI 폴백 1줄 사유 · Google 폴백 · 검색 결과 추출 · 기본 접힘 설명) · `components/ServerNoiseHelpToggle.tsx`(기본 접힘 · 딱 2항목 · `gamerule` 없음) · `components/ModPrecheckSummaryNote.tsx`(기본 접힘). 배치: `ServerBuilderView.tsx` `<JavaCommandsTabCheatSheet />` 아래 `CommandBlockGeneratorCard` + 소음 도움말 섹션, `AiModConverterView.tsx` 히어로 아래 `ModPrecheckSummaryNote`. `releaseInfo.ts` 최신 APK 직링크 = `PaperMC_Remote_v12.5.2.apk` · `ANDROID_APK_*` · `ANDROID_SOURCE_ZIP_*` 상수 · 자산 목록 23행.
- **검증** — `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공 · `test_bat_safety.py` 7/7 · `verify_linux_pack.py` 389 PASS / 0 FAIL · AI 감사 77/77 · `pyflakes` 0 · 단위 테스트 전부 PASS(command_assistant 37 · mod_converter_v2 18 · safe_updater 37 · adaptive_tuner 105) · TS 단위 152/152 · Playwright 390×844 / 844×390 / 1280×900 · 비로그인 GET 24/24 HTTP 200 + 크기·SHA-256 일치.
- **미확인** — 실제 Windows `cmd.exe` `.bat` 실행 · Android 실기기 v12.5.2 화면 · 유료 AI 실호출 · 실제 서버에서의 명령 실행 · 대형 상용 모드 jar v2 실측.

### ⚔️ 2026-12-24 v12.5 — 선택(옵셔널) CrossPlayPack v1.0.0 배포 · Release `v12.5` 자산 18 → 22개 · 웹 선택 다운로드(기본 접힘 안내)

- **Release `v12.5` 자산 4종 추가(18 → 22개 · 기존 18자산·`v12.3` 18자산 무변경)** — `CrossPlayPackPlugin-1.0.0.jar` **118,687 B** `33c305ce…fe6d` · `CrossPlayPack_Bedrock.mcpack` **5,550 B** `ad81976b…dcdd` · `CrossPlayPackPlugin-1.0.0-source.zip` **80,361 B** `67923ced…f880` (40개 파일) · `crossplaypack_readme_ko.txt` **24,304 B** `aad4e0c0…8a76` (`README_KO.txt` · 저장소 미러 `crossplaypack-plugin/README_KO.txt`).
- **무엇인가** — 모드 없이 PC(Java)+모바일(Bedrock) 양쪽에서 같이 쓰는 기능 6종을 더하는 단독 Paper 1.21.1(Java 21) 플러그인 + 베드락 리소스팩. 기능 6종 전부 선택식 ON/OFF(`config.yml` `features:` · OP `/cpp toggle <기능> on|off` · `/cpp features` · 기본 전부 ON): `custom-items` · `teleport` · `economy-shop` · `mobile-menu` · `quests` · `boss`. 모바일 터치 우선(단일 탭 상점 `[구매]`/`[판매]` · `/cpp use` 스킬 폴백 · `/menu` TPA 선택 · Floodgate `.닉네임` 접두사 무시 매칭) · Geyser custom item 매핑은 선택(없어도 기본 외형으로 동작) · 실제 인게임 플레이는 미확인(Paper 1.21.1 콘솔 기동 · 단위 테스트 168/168 · 컴파일까지 확인).
- **웹** — `src/utils/releaseInfo.ts`(`CROSSPLAYPACK_*` 상수 · `CROSSPLAYPACK_ASSETS` 4종 · `CROSSPLAYPACK_FEATURES` · `'bedrock-mcpack'` kind · highlight) · `src/components/ReleaseDownload.tsx` `⚔️ 선택(옵셔널) — CrossPlayPack v1.0.0` 카드 4장(직링크 · 크기 · SHA-256) + 기본 접힘 토글 `CrossPlayPack v1.0.0 기능 6종 ON/OFF · 모바일 터치 호환 안내 보기`(`release-cpp-detail-toggle` · 44px+ · `aria-expanded` · `aria-controls="release-cpp-detail-toggle-panel"` · `CollapsePanel`). `⭐ 가장 추천` · `X / 10` · `모드+플러그인` 기본 Velocity 2서버 · `미지원·알파` / `모드 vs 베드락` 접힘 · 변경점 접힘 · `OH비` 차단 유지.
- **문서** — `README.md` · `CHANGELOG.md` · `ANTIGRAVITY_HANDOFF.md` · `make_release_body.py`/`assets_v125.json` → Release `v12.5` 본문 22개 자산 표. ZIP 4종 재포장 없음(기존 자산과 바이트 동일).
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · 비로그인 GET **22/22 HTTP 200 + 크기·SHA-256 일치** · `v12.3` 18자산 무변경 · Deploy GitHub Pages success · 로컬·라이브 Playwright 390×844 · 844×390 · 1280×900 (`overflow_px == 0` · 콘솔/페이지/HTTP 오류 0).

### ⚖️ 2026-12-24 v12.5 — 웹·.bat·설명서에 「모드 vs 모바일(베드락): 되는 것 / 안 되는 것」 명시 · ZIP 4종 재포장 · Release `v12.5` 5자산 교체

- **웹**: `src/components/CrossplayLimitsToggle.tsx` 신규(기본 접힘 · `DetailToggle`/`CollapsePanel` · 44px+ · `aria-expanded`/`aria-controls`) → `DualServerTab.tsx`(`dual-crossplay-limits-toggle`) · `ServerBuilderView.tsx` 하단(`builder-crossplay-limits-toggle`). O(서버 플러그인 · 커스텀 텍스처/효과 · Floodgate Form · 순정 PaperMC+Geyser/Floodgate) / X(클라이언트 전용 Java 모드 · 남의 `.jar` 자동 재빌드) / 추천(PaperMC 단독).
- **`.bat`**: `0_여기만_누르세요_서버시작.bat` 배너에 `[INFO]`/`[LIMIT]`/`[TIP]` 3줄(순수 ASCII + CRLF) · `ws-oneclick/` 미러 동기화.
- **설명서**: `3줄_빠른시작.txt` 2줄 추가 · `1순위 설명서.txt` [12] 신규(1,376줄 · **107,767 B** `9101facb…6105`).
- **자산(18개 유지 · `v12.3` 보존)**: PC **2,194,261 B** `710a84a1…4bf3` · Linux **2,181,924 B** `f2e0fa8e…15df` · server-pack **2,197,049 B** `d22d95d7…b8a6` · Extras **11,583,659 B** `8b869786…11c0` · guide_1st **107,767 B** `9101facb…6105`.
- **검증**: `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공 · `test_bat_safety_v125.py` 7/7 · `verify_linux_pack.py` 0 FAIL · `test_safe_updater.py` OK · 비로그인 GET 18/18 HTTP 200 + 크기·SHA-256 일치 · Deploy GitHub Pages success.

### 🧹 2026-12-24 v12.5 — 세부 설명.txt 주제별 정리 자산 표 최신값 정리 · ZIP 4종 재포장 · Release `v12.5` 5자산 교체

- `server-pack/세부 설명.txt` 786행·903행의 구 `guide_by_topic_ko.html` 크기·해시 표기를 최신값(**1,268,960 B** · `19ac912e…6b42`)으로 정정(4,961줄 · 384,995 B 유지 · 구 값 0건).
- ZIP 4종 재포장 · Release `v12.5` 5자산 교체(PC · Linux · server-pack · Extras · `detail_guide_ko.txt`, 자산 18개 유지 · `v12.3` 18자산 무변경 보존): PC **2,194,261 B** `710a84a1…4bf3` · Linux **2,181,924 B** `f2e0fa8e…15df` · server-pack **2,197,049 B** `d22d95d7…b8a6` · Extras **11,583,659 B** `8b869786…11c0` · detail **384,995 B** `02b2c2ac…e0c3`.
- 검증: `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공 · `test_bat_safety_v125.py` 7/7 · `verify_linux_pack.py` 0 FAIL · `test_safe_updater.py` OK · 비로그인 GET 18/18 HTTP 200 + 크기·SHA-256 일치 · Deploy GitHub Pages success.

### 🌐 2026-12-24 v12.5 추가 — 모든 마크 버전(1.8.8~26.3+) · 버전 직접 입력 · 권장 Java 자동 (`src/utils/mcVersion.ts` · `neoforge_config.py`)

- **웹**: `defaultCatalog.ts` `PAPER_VERSIONS` = Fill v3 실측 STABLE 50개(1.7.10~26.3) · `mergePaperVersionsWithFallback` 로 라이브 12개 + 내장 병합 · `mcVersion.ts` 의 `resolveRecommendedJava`(8/11/16/17/21) · `getMcVersionSupportInfo`(ViaProxy <26.3 · Geyser 제한 ≤1.16.5 · TAB 구간 · Chunky 26.x) · `ServerBuilderView.tsx` / `DualServerTab.tsx` 직접 입력(`^\d+\.\d+(?:\.\d+)?$`, `data-testid="mc-version-custom-input"` · `"dual-mc-version-custom"`) + 빠른 선택(`1.21.1` 포함) + `mc-version-compat` · `dual-java-note` · `App.tsx` `applyCatalog` 가 직접 입력 버전을 되돌리지 않음 · `bundleBuilder.ts` / `server.ts` `.bat`/`.sh`/가이드에 Java·ViaProxy 안내 반영(공식 목록 없는 버전은 Paper jar 자동 다운로드 안 함).
- **server-pack**: `tools/neoforge_config.py` `resolve_recommended_java()` · `describe_recommended_java()` · `kit_plan.json.recommended_java` · `.bat`/`.sh` Java 안내 · 레거시(1.12~1.16.5 Java 8 권장, ≤1.16.5 ViaProxy 필수) 경고. 1.21.1 예: `python neoforge_config.py --mc-version 1.21.1 --engine neoforge --out ./kit_1211`.
- **문서**: `1순위 설명서.txt` [11](1,352줄) · `세부 설명.txt` 13-14(4,961줄) · `3줄_빠른시작.txt` · `README.md` · `CHANGELOG.md` · `releaseInfo.ts`.
- **자산(18개 유지 · `v12.3` 보존)**: PC **2,194,261 B** `710a84a1…4bf3` · Linux **2,181,924 B** `f2e0fa8e…15df` · server-pack **2,197,049 B** `d22d95d7…b8a6` · Extras **11,583,659 B** `8b869786…11c0` · guide_1st **107,767 B** `9101facb…6105` · detail_guide **384,995 B** `02b2c2ac…e0c3`.

### 🧩 2026-12-24 v12.5 — 「모드+플러그인」 전용 탭(기본 Velocity 2서버) · ⭐ 가장 추천 풀 패키지 · 전체 v12.5 통일 · APK v12.5

1. **새 탭** — `src/components/DualServerTab.tsx`(신규) · `src/components/engineStore.tsx`(신규 React Context) · `src/components/NeoForgeVelocityCard.tsx`(공유 상태 사용) · `src/components/TopBar.tsx`(탭 10개, `builder` 옆 `mods-plugins` = `모드+플러그인`) · `src/App.tsx`(`EngineChoiceProvider` + `DualServerTab` 렌더). 기본 엔진 `velocity`(Velocity 2서버 = mods + plugins). RAM 프로필 `auto`/`low`/`balanced_gaming`/`dedicated_16g`/`high`. `자세한 설명 보기` 기본 접힘 · 44px+ · 390px 넘침 0.
2. **⭐ 가장 추천 배지** — `ReleaseDownload.tsx`(OS 카드 + 자산 행) · `DownloadFlowModal.tsx`(1단계 풀 패키지 버튼 2종) · `DownloadModeGuide.tsx`(기본 설치 카드 hero·builder) · `DualServerTab.tsx`(빠른 다운로드).
3. **버전 통일** — 모든 활성 UI·문서·스크립트·워크플로를 `v12.5` 로 갱신(Release URL `.../releases/download/v12.5/...` · `*_v12.5.*` · `package.json 12.5.0` · `PaperMC_PC_Server_v12.5.exe`). 과거 기록(`CHANGELOG.md` v12.3 이하 · 이 문서의 2026-12-23 이전 날짜 절 · `modconverter-plugin/` 의 v12.3 포팅 주석)은 역사 기록으로 보존.
4. **APK** — `PaperMC_Remote_v12.5.apk` **9,566,052 B** `d369970ddad17b80462c8f11fb887b855fd8d704af5f6b3e20c3111eb1786e20` · versionCode 4 / versionName 12.5 · 214/214 · 같은 v2 서명(`8c71b9fb…654b9`) · 소스 ZIP `papermc-remote-android-v12.5.zip` 247,756 B `e166bb31…9a5f`.
5. **업데이터** — `server-pack/tools/safe_updater.py` 기본 태그 `latest` (구 v12.3 업데이터는 v12.3 고정 → 기존 사용자는 v12.5 패키지 1회 수동 수령 후 자동 추적).
6. **Release `v12.5` 자산 18개** — 기존 Release `v12.3` 는 삭제·덮어쓰기 없이 보존. 비로그인 GET 18/18 HTTP 200 + 크기·SHA-256 일치 검증.


### 🐧 2026-12-23 2단계 (최종) — Linux 통합 패키지 신규 · 83개 파일 최신 미러 · 🪟 Windows용 / 🐧 Linux용 분리 · Release 자산 18개

1. **Linux 통합 패키지 신규 — `PaperMC_Linux_AllInOne_v12.3.zip`** (66개 파일 · **2,167,509 B** `79635086bc05d6bc5e86957f98001b7ae72710cc56751937de7125b6d004eb10`) — `server-pack/` 최신 83개 중 Windows 전용 24개(`.bat` 20 · `.ps1` 3 · `.github` 1) 제외 + 공용 59개 바이트 미러 + Linux 전용 7개(`start_server.sh` · `stop_and_backup.sh` · `update_pack.sh` · `ollama_setup_ai.sh` · `ai_autotune.sh` · `firewall_linux.sh` · `LINUX_QUICKSTART.txt`) · keys: `ws-linux-pack/build_linux_pack.py` · `verify_linux_pack.py`.
2. **실행 권한 · 검증** — `.sh` 9개 전부 0755(Unix `create_system=3`) · LF 0 CR · `bash -n` · `shellcheck -S warning` 무경고 · `verify_linux_pack.py` **PASS 331 / FAIL 0 / SKIP 1 (332)**.
3. **문서 정리** — `server-pack/세부 설명.txt` **379,123 B** `667c27fb…6af6`(4,893줄 · 54개 → 83개 · 48개 → 77개 · `bd515546…` → `b0860794…ae76` · 자산 18개 · [F군] 키트 29개 · 13-12) · `주제별 정리.html`/`public/guides/topic-guide.html` **1,265,097 B** `fc857006…f6c4` · `PaperMC_AutoServer_Guide.html`/`guides/auto-server-guide.html` **1,122,694 B** · `bat_실행방법.txt` **33,617 B** `48a6f99a…ca63`(513줄).
4. **웹 `ReleaseDownload.tsx` · `releaseInfo.ts`** — 🪟 Windows용 (.bat) / 🐧 Linux용 (.sh) 분리 카드(`release-os-cards`) + 통합 자산 OS 배지 + Linux 자산(`linux-allinone`) · `LINUX_ALLINONE_ZIP_*` 상수 · 기본 접힘 토글 유지.
5. **ZIP 4종 재포장 · Release `v12.3` 자산 18개** — PC **2,179,875 B** `2f67e8e4…dba7`(83개) · Linux **2,167,509 B** `79635086…eb10`(66개) · server-pack **2,182,663 B** `ebb52b05…edc6`(83개 + 디렉터리 23) · Extras **11,574,117 B** `9e309777…9778`(77개 · 공유 65/65) · 비로그인 GET **18/18 HTTP 200 + 크기·SHA-256 일치**.
6. **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `test_bat_safety.py` 7/7 · 라이브 Playwright 390×844 · 844×390 · 1280×900 · Deploy GitHub Pages success.

### 🧩 2026-12-23 1단계 — NeoForge 26.3 · 자동 ViaProxy · Velocity 2서버 · AI 반복 패리티 루프 (Windows + 웹, 커밋은 이 절차 마지막에 기록)

1. **웹 UI 패치 (`ws-neoforge-ui/neoforge-velocity-ui.patch`)** — `src/components/NeoForgeVelocityCard.tsx` 신규(518줄) + `ServerBuilderView.tsx` +10줄. 서버 빌더 1번 카드 아래 `서버 엔진 · 듀얼 서버 선택` 카드(`data-testid="engine-selector-card"`, `data-engine="paper|neoforge|velocity"`): 선택 필 3개(`engine-choice-paper` / `engine-choice-neoforge` / `engine-choice-velocity`), 1줄 요약(`engine-selector-summary`), 조건부 ViaProxy 안내(`engine-viaproxy-notice`: `engine !== 'paper' && mcVersion < 26.3`), 복사 버튼(`engine-copy-choice` · `engine-choice-code`), 다운로드 안내(`engine-download-note`). 상세 2개(`engine-detail-toggle` · `engine-limits-toggle`)는 `DetailToggle`/`CollapsePanel`(기본 접힘 · `inert`/`aria-hidden`/`visibility:hidden` · 44px+)이고 엔진을 바꾸면 다시 접힙니다. 컴포넌트 로컬 상태만 사용해 `ServerConfig` · `configGenerator` · ZIP 생성 · EULA 가드 · 미리보기 탭 무변경.
2. **PC 키트 복사 (`ws-neoforge/` → `server-pack/`)** — `tools/neoforge_config.py` · `tools/parity_loop_neoforge.py` · `tools/hardware_autotune.py` · `tools/velocity_dual_server.py` · `velocity_dual_server/`(25개 파일: `start_velocity_all.bat` · `start_velocity_all.sh` · `velocity.toml` · `forwarding.secret` 자리표시자 · `VELOCITY_QUICKSTART.txt` · `VELOCITY_PINS.json` · `VELOCITY_KIT_MANIFEST.json` · `tools/apply_profile.ps1` · `tools/apply_profile.sh` · `tools/hardware_autotune.py` · `proxy/` · `lobby_backend/` · `mods_backend/` · `logs/`). `server-pack/` **54 → 83개 파일**(실제 75 + `.keep` 8).
3. **검증** — `ws-neoforge/tests/test_neoforge_kit.py` **37/37** (복사본 레이아웃 `/workspace/.neoforge-verify/` 에서 재실행) · `ws-oneclick/tests/test_bat_safety.py` **7/7** (새 `start_velocity_all.bat` 포함 전체 `.bat` + ZIP 3종 내부) · `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · 로컬 Playwright(저장소 `dist` 대상) **114/114** (390×844 · 844×390 · 1280×900 · `overflow_px == 0` · pageerror 0).
4. **설명서 동기화** — `server-pack/1순위 설명서.txt` **98,694 B** · 1,352줄 (`[3]` 파일 정리 갱신 · `[10]` 신규 · UTF-8 no BOM + CRLF) · `README.md` · `CHANGELOG.md` · `ANTIGRAVITY_HANDOFF.md` · `PaperMC_v12.2_QuickStart.html`(엔진 카드) · `src/utils/releaseInfo.ts` · Release `v12.3` 본문.
5. **ZIP 3종 재포장 · Release `v12.3` 자산 18개 (Linux ZIP 은 2단계에서 추가 완료)** — `PaperMC_PC_AllInOne_v12.3.zip` **2,179,875 B** `2f67e8e4f559e048333a3e585d2c105bf0fa064e8f5761a9118a15265122dba7`(83개 · `server-pack/` 과 83/83 바이트 동일) · `crossplay-server-pack.zip` **2,182,663 B** `ebb52b05fd9668ff481cb9ae353f87d80ec42edf0b15c7e16263104bc15cedc6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.3.zip` **11,574,117 B** `9e30977753e61171af65530364dbfce66ba2c57e1ca8a8f49c16341bc8b59778`(77개 · 키트 29개 포함 · 공유 65/65 바이트 동일) · `guide_1st_ko.txt` **98,694 B** `b086079459516b7a7269324f7800522c6d6fc92007aa276cd1ff73f68cd6ae76`. 세 ZIP 모두 `zipfile.testzip() == None`, `__pycache__` · `.pyc` · `private-feedback-app/` 0건.
6. **미확인** — 실제 NeoForge 26.3 / ViaProxy 3.5.1 / Velocity 4.4.1 서버 런타임 접속(Java·Bedrock 인게임 · Geyser/Floodgate 핸드셰이크 · NeoForge modern forwarding), Windows 실기기 `.bat`/PowerShell(`apply_profile.ps1`) 실행, Windows 메모리 감지 경로, 실제 외부 AI API 호출. `parity_loop_neoforge.py` 초안은 스캐폴드이며 셰이더·클라이언트 3D 렌더링·커스텀 GUI·코어믹스는 `manual_required` 로 분리됩니다.

### ♻️ 2026-12-23 최종 통합 2 — 안전 자동 업데이터(`update_pack.bat`) · 웹 `로그 파일(.log) 다운로드` · VRAM별 로컬 AI 프리셋(`ollama_setup_ai.bat` · `crossplay-admin`)

1. **안전 자동 업데이터 (`server-pack/update_pack.bat` · `server-pack/tools/safe_updater.py`)** — 순수 ASCII · 엄격 CRLF · BOM 없음 메뉴 런처(`[1]` 드라이런 · `[2]` 안전 업데이트 · `[3]` 롤백 · `[0]` 종료). Release v12.3 ZIP 을 받아 **SHA-256 검증** 후에만 적용. 보호 경로(`world/` · `world_nether/` · `world_the_end/` · `plugins/` · `logs/` · `backups/` · `server.properties` · `ops.json` · `whitelist.json` · `banned-*.json` · `usercache.json` · `eula.txt` · `*.env` · `*.key` · `config.local.*`) **100% 불변**. 갱신 허용: 최상위 스크립트·설명서 + 기능 `.py` 6종(`viewer.py` · `mobile_bridge.py` · `error_advisor.py` · `mod_converter.py` · `resource_pack_converter.py` · `bluetooth_bridge.py`) + `Modelfile.crossplay` + `tools/*` + `oracle_cloud/*`. `backups/update_YYYYMMDD_HHMMSS/` 자동 백업 · 원자적 교체 · 실패 시 자동 롤백 · 바이트 단위 롤백 · 최신이면 ZIP 다운로드 0.
2. **웹 `로그 파일(.log) 다운로드` (`src/utils/diagnosticLog.ts` · `src/components/AiControlCenterTab.tsx`)** — AI 제어판 상단 버튼(44px+ · 수동 클릭 전용). `crossplay-diagnostic-YYYYMMDD_HHMMSS.log` 저장 + `"crossplay-diagnostic-….log 저장을 시작했어요 (비밀값 자동 마스킹)."` 1줄 확인. API 키 · JWT · Bearer/Authorization · apiKey/password/token/secret/pin/otp · URL 자격 증명 자동 마스킹.
3. **VRAM별 로컬 AI 프리셋 (`server-pack/ollama_setup_ai.bat` · `server-pack/Modelfile.crossplay` · `server-pack/tools/ollama_vram_helper.py`)** — NVIDIA VRAM 자동 감지 → 4단계 티어 8개 모델 메뉴(`[5]` `qwen2.5-coder:7b` num_ctx 8192 기본 추천) → `ollama pull` → `ollama create crossplay-admin` → `ollama ps`. 오류·경고 자동 수정 전용(허용 키 9개 · 엄격 JSON).
4. **패키지 재포장** — `PaperMC_PC_AllInOne_v12.3.zip` **2,179,875 B** `2f67e8e4f559e048333a3e585d2c105bf0fa064e8f5761a9118a15265122dba7`(83개) · `crossplay-server-pack.zip` **2,182,663 B** `ebb52b05fd9668ff481cb9ae353f87d80ec42edf0b15c7e16263104bc15cedc6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.3.zip` **11,574,117 B** `9e30977753e61171af65530364dbfce66ba2c57e1ca8a8f49c16341bc8b59778`(77개 · 공유 65/65) · `detail_guide_ko.txt` **379,123 B** `667c27fb5eee1a4b28fdc5aee727370c2288194fd4b0cc5833b884aa194a6af6`(4,893줄).
5. **문서 동기화** — `src/utils/releaseInfo.ts` · `README.md` · `CHANGELOG.md` · `PaperMC_v12.2_QuickStart.html` · `public/guides/security-and-guide.html` · `server-pack/1순위 설명서.txt` · `bat_실행방법.txt` · `세부 설명.txt` · `주제별 정리.html` · `PaperMC_AutoServer_Guide.html` · Release `v12.3` 본문.
6. **커밋·배포** — 커밋 `63be25e`(텍스트/소스 22개 파일 · 바이너리 0건) `origin/main` 푸시 · Deploy GitHub Pages run `51334004613` **success** · 라이브 <https://khk229241-art.github.io/crossplay-forge/> Playwright **63/63 PASS**(`final-integration-3/live_final_v123_all_verify.py` · 스크린샷 `ws-seo-eula/live_final_v123_all_mobile.png` · `로그 파일(.log) 다운로드` 실제 브라우저 다운로드 `crossplay-diagnostic-*.log` · 입력한 API 키 원문 0건 · `[REDACTED]` 1건 · 390×844/844×390/1280×900 overflow 0 · console/page error 0 · HTTP≥400 0) · Release `v12.3` 자산 18개(7개 교체) · 비로그인 GET **18/18 HTTP 200 + 크기·SHA-256 일치**(`final-integration-3/release_verify_17.json`)

### 🚀 2026-12-23 최종 통합 — 경고 자동 수정(웹·BAT·APK) · `자세한 설명 보기` 접기 · 390px 헤더 · APK 214/214

1. **웹 경고 자동 수정** — `src/components/aiControlStore.tsx` 에 `computeFixableWarnings` · `isValidFixValue` · `sanitizeAiFixChanges` · `buildPreviewPlan` · `createAiControlActions` 와 액션 `fixWarning(key)` · `fixAllWarnings()` · `aiFixAllWarnings(runner?)` 추가. 공용 UI `src/components/AdaptiveWarningsSection.tsx` 신규 — 빨간 차단(conflicts)/노란 성능(warnings) 행마다 1-tap **`자동 수정`**(그 키 1개만 즉시 수정·경고 제거·변경 건수 갱신), 맨 위 **`모든 경고 일괄 해결`**, **`🤖 AI로 모든 오류 자동 수정`**(AI 미연결 → 내장 규칙 엔진으로 즉시 전부 해결 + `"AI 미연결 → 내장 규칙 엔진으로 경고 N건을 자동 해결했어요."` + 선택 `AI 연결하기 (선택)` 링크, 연결 패널 강제 열지 않음. AI 연결됨 → 허용 목록·하드 범위·고정값 검증 통과 제안만 반영, 브리지 없음/예외/검증 거부 시 규칙 엔진 폴백 + `AI 연결 실패(사유) → …` 안내).
   - 자동 수정 대상: `geyser_transport`→`nethernet`, `bedrock_port`→`19132`, `bedrock_protocols`→`TCP+UDP`, `view-distance`, `simulation-distance`, `max-players`, `jvm_ram_mb`, `difficulty`, `gamemode`, `tab_enabled`.
   - **사용자가 버튼을 직접 클릭했을 때만 실행** — 마운트·페이지 로드·탭 전환·`useEffect`·AI 연결 상태 변경으로 자동 실행하지 않음(Playwright 검증 항목 포함).
   - 최적화·절전(`AdaptiveModePanel.tsx`) ↔ 🤖 AI 제어판(`AiControlCenterTab.tsx`) 같은 store 를 쓰므로 한쪽에서 고치면 다른 쪽에 즉시 미러링.
2. **`자세한 설명 보기 / 접기` 점진적 공개** — `DetailToggle` · `CollapsePanel`(grid-rows 전환 · 닫힘 시 `inert`/`invisible` · 44px+ · 기본 닫힘) 을 두 탭에 적용. 주요 버튼과 1줄 요약만 먼저 보이고 모드 설명·AI 연결/예산·가드레일·변경 요약(무엇을·왜)은 토글 뒤로. `미리보기 (드라이런)`/`드라이런 미리보기` 클릭 시 계획 미리보기로 부드럽게 스크롤 + 강조 링(`data-highlighted="true"`).
3. **390px 상단 헤더 (`TopBar.tsx`)** — 모바일 헤더 여백·로고/버튼 간격 축소로 `서버 팩 다운로드` 마지막 글자 `드` 잘림 제거(버튼 `data-testid="download-pack-button"` · 390px 에서 rect.right ≤ 390 · 글자 span 넘침 0) · 좌우 탭 스크롤 화살표에 `bg-white/95 backdrop-blur-sm` pill 배경.
4. **PC 서버 팩** — `server-pack/tools/adaptive_tuner.py` 에 `--fix-all` · `--fix KEY` (허용 목록·하드 범위 재검증 + 타임스탬프 백업 + 롤백 · 방화벽 `bedrock_protocols` 는 차단 행동이라 자동 수정 거부·수동 안내) · `server-pack/ai_autotune.bat` 메뉴 `[6] fix all warnings` · `[7] fix one warning key` 추가(순수 ASCII · 엄격 CRLF · BOM 없음 · `chcp 65001 >nul`).
5. **APK 214/214 · 패키지 재포장** — `PaperMC_Remote_v12.3.apk` **10,051,966 B** `5477fc34fea67a875a0ed1297dde955786b15faaeaded8bd5282ed84e03fe167` (v1.2.0 · versionCode 3 · 같은 v2 서명 키 · 경고 자동 수정 테스트 31개 추가) · `PaperMC_Remote_Standalone_v12.3.zip` **10,009,367 B** `d7bc0eda98fb01196472849ea2d9e71477095c335b259e421e9a5287e159655b`(13개) · `PaperMC_PC_AllInOne_v12.3.zip` **2,179,875 B** `2f67e8e4f559e048333a3e585d2c105bf0fa064e8f5761a9118a15265122dba7`(83개) · `crossplay-server-pack.zip` **2,182,663 B** `ebb52b05fd9668ff481cb9ae353f87d80ec42edf0b15c7e16263104bc15cedc6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.3.zip` **11,574,117 B** `9e30977753e61171af65530364dbfce66ba2c57e1ca8a8f49c16341bc8b59778`(77개 · 공유 65/65) · `detail_guide_ko.txt` **379,123 B** `667c27fb5eee1a4b28fdc5aee727370c2288194fd4b0cc5833b884aa194a6af6`(4,893줄).
6. **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `adaptive_tuner` 기존 101/101 + 신규 `ws-autofix/tests/test_adaptive_fix.py` 15/15 · `ws-oneclick/tests/test_bat_safety.py` 7/7 · `test_bat_safety_adaptive.py` 3/3 · 로컬 Playwright `ws-autofix/local_verify.py` **183개 항목 전부 통과** (390×844 · 844×390 · 1280×900 · overflow 0 · 자동 트리거 0).
7. **문서 동기화** — `src/utils/releaseInfo.ts` · `README.md` · `CHANGELOG.md` · `PaperMC_v12.2_QuickStart.html` · `public/guides/security-and-guide.html` · `server-pack/세부 설명.txt` · `리모컨_단독_설치및사용법.txt` · Release `v12.3` 본문(자산 18개).
8. **커밋·배포** — 커밋 `93bd26b`(텍스트/소스 14개 파일 · 바이너리 0건) `origin/main` 푸시 · Deploy GitHub Pages run `51328827496` **success** · 라이브 <https://khk229241-art.github.io/crossplay-forge/> Playwright 검증 183개 항목 전부 통과(`ws-autofix/live_final_autofix_verify.py` · 스크린샷 `ws-seo-eula/live_final_autofix_mobile.png` · `ws-seo-eula/live_final_autofix_pc.png`) · Release `v12.3` 자산 18개 · 비로그인 GET **18/18 HTTP 200 + 크기·SHA-256 일치**(`ws-autofix/release_verify_17.json`).

- 최신 커밋 계보: `06ca3c8` (로컬 LLM no-cap) → `a71b666` → `d2374f5` → `1f1d770` → `015bd92` → `c1c3f1a` (단독 배포 2종 · 보안 가이드 · 프로필/프리셋) → `94a8a90` (딸깍 1클릭 · 세부 설명 · bat_실행방법) → `4f0429c` → `1a6141e` (Terracotta/NetherNet 전수 패치) → `4dae426` (모든 .bat 순수 ASCII+CRLF) → `57a25ce` (설명서 .bat 인코딩 문구 정정) → `7c77b80` (EULA 미동의 최상단 고정 경고 배너) → `85cb3a0` (Java 명령어·모바일 Tab 치트시트 · TAB(NEZNAMY) 기본 플러그인 · 오라클 24시간 무료 서버 강조) → `28fb9a2` (ChatGPT Top 5 UX 피드백) → `adae606` (3단계 스마트 적응형 AI · 🤖 AI 제어판 미러 탭 · `X / N` 탭 카운터 · `ai_autotune.bat` · `/api/adaptive`) → **`2c86474` (최종 동기화 — 새 APK 5탭 · 214/214 · Standalone ZIP 재포장 · 다운로드 모달 ① 기본 풀 패키지 바로 다운로드 버튼)** → 이번 `세부 설명.txt`·`ANTIGRAVITY_HANDOFF.md` 잔여 구 해시 정리 + ZIP 3종 재포장
- GitHub Pages: <https://khk229241-art.github.io/crossplay-forge/> — workflow **Deploy GitHub Pages** run `51323559067` **success** (`858e18a` 배포 · 번들 `assets/index-l5AQwo8i.js`) · 직전 `2c86474` run `51318526888` success
  - <https://khk229241-art.github.io/crossplay-forge/guides/topic-guide.html>
  - <https://khk229241-art.github.io/crossplay-forge/guides/auto-server-guide.html>
  - <https://khk229241-art.github.io/crossplay-forge/guides/security-and-guide.html> (`#windows-security` `#smart-app-control` `#achievements` `#live-reload` 등 해시 앵커 자동 펼침)
  - QuickStart: <https://khk229241-art.github.io/crossplay-forge/PaperMC_v12.2_QuickStart.html>
- GitHub Release **`v12.3`** (id `RE_kwDOWaDS2s4dXtsW`, 태그 `v12.3`): <https://github.com/khk229241-art/crossplay-forge/releases/tag/v12.3>

### Release `v12.3` 자산 18개 (2026-12-23 2단계 최종 · Linux ZIP 포함 · 비로그인 GET HTTP 200 · 크기·SHA-256 일치 확인)

| 자산 파일명 (Release) | 크기 (B) | SHA-256 |
| --- | ---: | --- |
| `PaperMC_PC_AllInOne_v12.3.zip` (83개 파일 · 딸깍 1클릭 · 적응형 AI) | 2,179,875 | `2f67e8e4f559e048333a3e585d2c105bf0fa064e8f5761a9118a15265122dba7` |
| `PaperMC_Linux_AllInOne_v12.3.zip` (🐧 Linux용 (.sh) · 66개 파일) | 2,167,509 | `79635086bc05d6bc5e86957f98001b7ae72710cc56751937de7125b6d004eb10` |
| `crossplay-server-pack.zip` (83개 파일 + 디렉터리 23) | 2,182,663 | `ebb52b05fd9668ff481cb9ae353f87d80ec42edf0b15c7e16263104bc15cedc6` |
| `CrossPlay_Extras_v12.3.zip` (77개 파일) | 11,574,117 | `9e30977753e61171af65530364dbfce66ba2c57e1ca8a8f49c16341bc8b59778` |
| `PaperMC_Remote_Standalone_v12.3.zip` (리모컨 단독 · 13개 파일) | 10,009,367 | `d7bc0eda98fb01196472849ea2d9e71477095c335b259e421e9a5287e159655b` |
| `ModConverterPlugin_Standalone_v12.3.zip` (모드 변환기 단독 · 3개 파일) | 2,722,940 | `3e97cd3cf400c77f152596429986f3a7d3ae61f61337b15fbf257069a56410f5` |
| `PaperMC_Remote_v12.3.apk` (v1.2.0 · 5탭 · 214/214) | 10,051,966 | `5477fc34fea67a875a0ed1297dde955786b15faaeaded8bd5282ed84e03fe167` |
| `guide_1st_ko.txt` (표시명 `1순위 설명서.txt`) | 98,694 | `b086079459516b7a7269324f7800522c6d6fc92007aa276cd1ff73f68cd6ae76` |
| `detail_guide_ko.txt` (표시명 `세부 설명.txt` · 4,893줄) | 379,123 | `667c27fb5eee1a4b28fdc5aee727370c2288194fd4b0cc5833b884aa194a6af6` |
| `bat_guide_ko.txt` (표시명 `bat_실행방법.txt` · 513줄) | 33,617 | `48a6f99a4c3c26eced58c3b8070128c2ccadc4e08aa7b493bbcb81de47f3ca63` |
| `guide_by_topic_ko.html` (표시명 `주제별 정리.html`) | 1,265,097 | `fc8570063710100017460da64f6627734cf1982b54f8a60f74c43f00a698f6c4` |
| `ModConverterPlugin-1.0.0.jar` | 205,893 | `7eb38d01d4bafbd6db22eb1d3a937d139cca5f86714be96ddffe766a6a7694e8` |
| `ModConverterPlugin-1.0.0-source.zip` | 2,511,856 | `a50014b14b32954da1085240f175c0a1289ff501de325dc43ab3483794d3c0c6` |
| `modconverter_guide_ko.txt` (표시명 `ModConverterPlugin_설치및사용법.txt`) | 41,161 | `0f596951ece6eabd9af6bfe8e7f0a75ca5487252a1a6630c86b51458759a2aa5` |
| `mobile_manual_ko.txt` (표시명 `휴대폰용_사용설명서.txt`) | 8,958 | `bb966c23349fd111a402192a6f3016ca42e1e5b306b1a08c070df7d46150f998` |
| `papermc-bridge-windows-x86_64.exe` | 396,288 | `83b5b2916354fc383ed12ac2d59279ac5fb29ef93f586b66678cc7882ea06d79` |
| `papermc-bridge-linux-x86_64` | 572,128 | `dfc62ebf21ecbc70778585a7df28f132ab333d393a40e86c92bb1f1c04b1c866` |
| `papermc-bridge-linux-aarch64` | 594,912 | `94ee08722ab5ee950522fe73778eedcb8d86fecd59dc9e8a182baf4079ad21d0` |

> ZIP 구성: `PaperMC_PC_AllInOne_v12.3.zip`(83개 파일)과 `crossplay-server-pack.zip`(같은 83개 파일 + 디렉터리 엔트리 13)은 **핵심 서버 팩 83개 파일**(`server-pack/` 과 83/83 바이트 동일)이고, `CrossPlay_Extras_v12.3.zip` 은 기본 서버 팩을 뺀 **부가 기능 77개 파일**(딸깍 1클릭 5개 · 적응형 AI 2개 · 최신 대시보드 · APK · 플러그인 · 변환기 · `세부 설명.txt` · `bat_실행방법.txt` · 설명서 · `sandbox_builder/` 8개 포함, 통합 ZIP과 공유하는 65개 파일 바이트 동일)입니다. 3종 ZIP 안의 `세부 설명.txt` 는 모두 `server-pack/세부 설명.txt`(379,123 B · `667c27fb…6af6`)와 바이트 동일합니다. Rust 브리지 3개는 Actions 가 태그 빌드로 자동 첨부합니다. `PaperMC_Remote_Standalone_v12.3.zip`(13개 파일)과 `ModConverterPlugin_Standalone_v12.3.zip`(3개 파일)은 2026-12-23 수동 업로드한 단독 배포본입니다.

### 🧹 2026-12-23 `세부 설명.txt`·`ANTIGRAVITY_HANDOFF.md` 잔여 구 해시 정리

1. **대상** — `server-pack/세부 설명.txt`(Release `detail_guide_ko.txt`)와 이 문서에 남아 있던 구 APK·구 Standalone ZIP 크기·해시와, 설명서 안 3종 ZIP 의 구 해시·크기를 정리했습니다.
2. **정확값 반영** — `PaperMC_Remote_v12.3.apk` **10,051,966 B** `5477fc34…e167` · 5탭(대시보드/알림/로그/튜너/AI 제어) · **214/214** 단위 테스트, `PaperMC_Remote_Standalone_v12.3.zip` **10,009,367 B** `d7bc0eda…655b`(13개 파일 · 내부 설명서 38,555 B · 최신 브리지 반영). 설명서 자체 자산 표(4-1)는 실제 Release 자산 18개로 갱신하고, 설명서가 ZIP 안에 들어 있어 자기 참조가 되는 3종 ZIP·자기 자신의 최종 해시는 README.md·Release 페이지를 보도록 정리했습니다(4,893줄 유지 · UTF-8 no BOM + CRLF).
3. **ZIP 3종 재포장** — `PaperMC_PC_AllInOne_v12.3.zip` **2,179,875 B** `2f67e8e4…dba7`(83개) · `crossplay-server-pack.zip` **2,182,663 B** `ebb52b05…edc6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.3.zip` **11,574,117 B** `9e309777…9778`(77개 · 공유 65/65 바이트 동일). 3종 모두 `zipfile.testzip() == None`, `__pycache__`·`private-feedback-app/` 없음, 내부 `세부 설명.txt` SHA-256 `667c27fb5eee1a4b28fdc5aee727370c2288194fd4b0cc5833b884aa194a6af6`(모든 사본 동일).
4. **`detail_guide_ko.txt`** — 379,123 B · 4,893줄 · `667c27fb5eee1a4b28fdc5aee727370c2288194fd4b0cc5833b884aa194a6af6`(UTF-8 no BOM + CRLF)로 갱신, Release 자산 교체.
5. **문서 동기화** — `src/utils/releaseInfo.ts` · `README.md` · `CHANGELOG.md` · `PaperMC_v12.2_QuickStart.html` · Release 본문에 새 `detail_guide_ko.txt`·ZIP 3종 크기·SHA-256 반영. 활성 문서에서 구 APK·구 Standalone ZIP 해시·크기 **0건**.
6. **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `ws-oneclick/tests/test_bat_safety.py` **7/7** 통과 · Release 자산 18개 비로그인 GET **18/18 HTTP 200** + 크기·SHA-256 일치 · 라이브 Playwright **50/50** (390×844 · 844×390 · 1280×900 · pageerror 0 · console error 0 · HTTP≥400 0 · 번들 `assets/index-l5AQwo8i.js` 새 해시 포함).
7. **커밋·배포** — 커밋 `858e18a9d25514ada19535a077eb18ed0c61a0da`(`858e18a`) · Deploy GitHub Pages run `51323559067` **success** (푸시 직후 run `51320970579` 은 동시 실행 한도를 점유한 Codacy Security Scan 20개가 토큰 미설정으로 `in_progress` 고착 상태여서 대기 → 고착 run 정리 후 `workflow_dispatch` run `51323559067` 성공) · 라이브 <https://khk229241-art.github.io/crossplay-forge/> HTTP 200.

### 2026-12-23 설명서 3곳 `.bat` 인코딩 문구 정정 (한글 CP949 줄밀림 후속)

1. **정정 대상** — `1순위 설명서.txt` Q18(“.bat은 UTF-8 + chcp 65001”)·확인 목록(`.bat/.txt 인코딩(UTF-8 BOM 없음)`) · `세부 설명.txt` [A-7](“.bat 은 UTF-8 + chcp 65001로 만들어짐”) · `주제별 정리.html`/`PaperMC_AutoServer_Guide.html` FAQ #14 `cause`(UTF-8 + `chcp 65001`) 및 한글 깨짐 행. 실제(100% 순수 ASCII + 엄격 CRLF + BOM 없음 + `@echo off` / `chcp 65001 >nul` / `setlocal EnableExtensions` · 한글 출력은 `.ps1`·Python)에 맞게 수정.
2. **동기화** — `public/guides/topic-guide.html`·`public/guides/auto-server-guide.html` 사본 바이트 동일 · `주제별 정리.html` `cfFaqData` #14 = `src/data/helpTopics.ts` 문구 일치 · `세부 설명.txt` 4,893줄 유지 · 원본 인코딩(CRLF/LF·BOM 없음) 보존.
3. **재빌드 ZIP 3종 · Release 자산 18개** — `PaperMC_PC_AllInOne_v12.3.zip` 2,003,856 B `5344b083…06dc`(47개) · `crossplay-server-pack.zip` 2,005,150 B `4a2235c1…7d0b`(47개 + 디렉터리 23) · `CrossPlay_Extras_v12.3.zip` 11,173,086 B `4b72b82a…81a6`(41개 · 공유 29/29 바이트 동일) · `guide_1st_ko.txt` 98,694 B `b0860794…ae76` · `detail_guide_ko.txt` 379,123 B `667c27fb…6af6` · `guide_by_topic_ko.html` 1,265,097 B `fc857006…f6c4` 교체. `releaseInfo.ts` `sizeBytes` 누락 2건(`pc-allinone` 2005968→2003856 · Actions 서버팩 2007262→2005150) 정정.
4. **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `ws-oneclick/tests/test_bat_safety.py` 7/7 · `test_nethernet.py` 42/42 · Release 자산 18개 비로그인 GET 18/18 HTTP 200 + SHA-256 일치.
5. **커밋·배포** — 커밋 `57a25ce9341f6bac34b878041c84d31dc932bf6b` · Deploy GitHub Pages run `51284411808` success (라이브 `guides/topic-guide.html`·`PaperMC_v12.2_QuickStart.html` SHA-256 로컬과 일치).

### 2026-12-23 모든 .bat 순수 ASCII + CRLF 전수 수정 (한글 CP949 줄밀림 버그)

1. **원인** — 서버 빌더 `buildStartBat()`(`src/utils/bundleBuilder.ts` · `server.ts`)이 `\n` LF 줄바꿈과 한글 UTF-8 output을 그대로 넣어 `start-server.bat` 을 생성했습니다. 한글 Windows CP949 `cmd.exe` 가 다중 바이트 한글을 건너뛸 때 바이트 오프셋을 잘못 계산해 `'19132'은(는)…`, `'s" mkdir plugins'`, `'Spigot.jar…'`, `'wershell'`, `'rver'`, `'GC'` 같은 조각을 명령으로 실행했습니다.
2. **생성기** — `buildStartBat` 을 `bundleBuilder.ts` 단일 출처로 합치고(`server.ts` import) **순수 ASCII + CRLF + BOM 없음 + 첫 3줄 `@echo off` / `chcp 65001 >nul` / `setlocal EnableExtensions`** 로 출력. `if (...)` 블록 제거, 서버 이름 ASCII 정규화.
3. **정적 `.bat` 전수 ASCII화** — `server-pack/` 15개 + `legacy/…/start-server.bat`(+ `ws-oneclick` 사본 3개). 한글 참조는 ASCII 와일드카드(`1*.txt`, `??? ??.html`, `????????????????.txt`)로 대체, 출력·프롬프트·제목 영어. `setlocal EnableExtensions` 3줄 통일.
4. **신규 검증** — `ws-oneclick/tests/test_bat_safety.py` **7/7**(정적 전수 + tsx 생성 2케이스 + ZIP 3종 내부). `run_all.py` 단계 추가. `test_static_assets` 12/12 · `test_nethernet` 42/42 · `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공(1721 모듈).
5. **ZIP 3종 재포장 · Release `v12.3` 자산 18개** — `PaperMC_PC_AllInOne_v12.3.zip` 2,003,856 B `5344b083…06dc`(47개) · `crossplay-server-pack.zip` 2,005,150 B `4a2235c1…7d0b`(47개 + 디렉터리 23) · `CrossPlay_Extras_v12.3.zip` 11,173,086 B `4b72b82a…81a6`(41개 · 공유 29/29 바이트 동일).
6. **검증·배포** — Release 자산 18개 비로그인 GET **18/18 HTTP 200 + SHA-256 일치** · Deploy GitHub Pages run `51281718985` **success** · 커밋 `4dae426`.
7. **미확인** — 실제 한글 Windows 실기기 `cmd.exe` 에서의 더블클릭 실행(사용자 확인 필요).

### 2026-12-23 Terracotta / NetherNet 전수 패치 (Bedrock 26.60+ TCP+UDP 19132 · `bedrock.transport: nethernet`)

1. **원인 · 범위** — Bedrock 26.60+(2026-10)·26.70+(2026-12)는 NetherNet 전용입니다. 구버전 raknet 또는 TCP 19132 시그널링 차단 시 `Terracotta`/`InitialConnection-149`, UDP·NAT 차단 시 `Door`/`InitialConnection-83`, 응답 없음 `InitialConnection-13`, 연결 후 끊김 `InitialConnection-122` 오류가 납니다. Geyser 최신 빌드(26.60+ → 1273+, 26.70+ → 1326+) · `bedrock.transport: nethernet` · 같은 `19132` 번호의 **TCP·UDP 둘 다** 개방이 필요합니다.
2. **Geyser 설정** — `src/utils/configGenerator.ts` · `src/utils/bundleBuilder.ts` · `server.ts` · `src/utils/optimizationGenerator.ts` 에 `transport: nethernet` · `webrtc-port: 0` · `signaling: { mode: builtin, stun-discovery: true, advertise-addresses: [] }` 추가. `src/utils/serverUpgrader.ts` 는 `nethernet-transport` 이슈 감지 + 업그레이드 출력 `transport: nethernet` 강제. `server-pack/viewer.py` `ensure_geyser_floodgate()` 가 `auth-type: online→floodgate` 와 함께 `transport` 를 `nethernet` 으로 자동 보정.
3. **방화벽** — `server-pack/firewall.bat` 이 TCP 25565 · UDP 19132 · **TCP 19132**(`Minecraft Bedrock TCP (TCP 19132)`) 3규칙을 추가, `remove_firewall.bat` 이 삭제. `start_all.bat` · `0_여기만_누르세요_서버시작.bat` · `dashboard.html` · `mobile_bridge.py`/`bluetooth_bridge.py`(TCP 19132 생존 확인) · `oracle_cloud`(`setup_oracle_mc.sh` 는 이미 TCP+UDP 19132) 도 맞췄습니다.
4. **진단** — `server-pack/error_advisor.py`: `nethernet_terracotta` / `nethernet_door` / `nethernet_13` / `nethernet_122` / `raknet_transport_removed` 규칙 · `_read_geyser_transport()` · 자동 진단 `geyser_transport`(error) · `port_bedrock_tcp` 점검.
5. **설명서·FAQ** — `1순위 설명서.txt`(Q26) · `세부 설명.txt`(4,893줄 · [C-10]) · `주제별 정리.html` · `PaperMC_AutoServer_Guide.html`(cfFaqData 28주제 유지) · `필수_준비물_및_유의점_가이드.txt` · `bat_실행방법.txt` · `oracle_cloud/오라클_클라우드_24시간_가이드.txt` · `public/guides/security-and-guide.html` · `src/data/helpTopics.ts` · `NetworkGuideView`/`ServerBuilderView`/`LiveDiagnosticsView`/`DownloadFlowModal` · `applyModeInfo.ts` · `releaseInfo.ts`(`RELEASE_PORTS` 19132 `TCP+UDP`) · `PaperMC_v12.2_QuickStart.html` · `legacy/`.
6. **ZIP 3종 재포장 · Release `v12.3` 자산 18개** — `PaperMC_PC_AllInOne_v12.3.zip` 2,003,856 B `5344b083…06dc`(47개) · `crossplay-server-pack.zip` 2,005,150 B `4a2235c1…7d0b`(47개+디렉터리 23) · `CrossPlay_Extras_v12.3.zip` 11,173,086 B `4b72b82a…81a6`(41개 · 공유 29/29 바이트 동일) · `detail_guide_ko.txt` 379,123 B `667c27fb…6af6` · `bat_guide_ko.txt` 33,617 B `48a6f99a…ca63` · `guide_1st_ko.txt` 98,694 B `b0860794…ae76` · `guide_by_topic_ko.html` 1,265,097 B `fc857006…f6c4`.
7. **검증** — `test_nethernet.py` **42/42** 신규 · 딸깍 1클릭 **179/179**(37+12+27+61+42) · `py_compile` OK · `pyflakes` 0 · `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공(1721 모듈) · 프로필 IO **61/61** · `tests/test_context_overflow_500.py` **13/13** · `ws-guides/verify_guides.py` **75/75**.

### 2026-12-23 최종 통합 (커밋 `c1c3f1a`) — 단독 배포 2종 · 보안·바로가기 가이드 HTML · 프로필 저장/불러오기 · 기본 프리셋/실시간 적용 표

1. **단독 배포 ZIP 2종을 Release `v12.3` 에 추가 (자산 13 → 15개)**
   - `PaperMC_Remote_Standalone_v12.3.zip` — 10,009,367 B · SHA-256 `d7bc0eda…655b` · 13개 파일(APK v1.2.0 + Rust 브리지 3종 + Python/블루투스 브리지 + 웹 화면 + 실행 `.bat` 2개 + `리모컨_단독_설치및사용법.txt`). 서버·모드 변환기·대시보드 없음
   - `ModConverterPlugin_Standalone_v12.3.zip` — 2,722,940 B · SHA-256 `3e97cd3c…10f5` · 3개 파일(JAR + source ZIP + 단독판 설치·사용법). 리모컨·서버 도구 없음
   - `src/utils/releaseInfo.ts` 에 `REMOTE_STANDALONE_ZIP_*` · `MODCONVERTER_STANDALONE_ZIP_*` 상수와 `RELEASE_ASSETS` 2개 항목 추가, `ReleaseDownload.tsx` 에 "뭘 받아야 하는지" 단독 배포 구분 카드(`release-standalone-block` · `release-standalone-remote` · `release-standalone-modconverter`)와 `release-guide-security` 버튼 추가, Release 본문 갱신
2. **보안·바로가기·주제별 가이드 HTML** — `public/guides/security-and-guide.html` (초기 128,370 B → 2차 갱신 **131,919 B** · SHA-256 `67b8d50f861b38ddbbe925d8f2f22fccbe9df44e7f4898e2be53542193e36cc8` · 외부 CDN 0 · 10개 주제 아코디언 · `windowsdefender://` URI 4종 · 1클릭 복사 · 해시 앵커 자동 펼침). `SECURITY_GUIDE_HTML_URL` 로 `ReleaseDownload` · `HelpMenuDrawer`(`help-guide-security`) · `README.md` 에 연결
3. **프로필 저장·불러오기 · 기본 프리셋 · 실시간 적용 표** — `src/utils/profileIO.ts` · `src/utils/applyModeInfo.ts` · `src/data/defaultPacks.ts` · `src/components/ProfileAndPacksPanel.tsx` 4개 파일 추가 + `ServerBuilderView.tsx` 에 패널 마운트(import 1줄 + JSX 1줄). 스키마 `crossplay-forge-profile/v1` · 최대 512KB · 엄격 검증 · 한국어 오류 · 비밀값·EULA·JAR 미저장 · 프리셋 4종(`fullbright-gamma` · `server-night-vision` · `engineering-automation` · `ui-optimization-base`) · 실시간 vs 재시작 표 · `/reload` 주의 문구
4. **검증** — `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공 · `ws-profiles/test_profile_io.mjs` **61/61** · WS2 UI 스모크 **27/27** · 라이브 Playwright(`final_v123_live_verify.py`) **87/87** (PC 1280×900 + 모바일 390×844, console/page error 0 · HTTP 4xx/5xx 0 · 가로 넘침 0) · Release 자산 15개 비로그인 GET **15/15 HTTP 200** + 크기 일치, 단독 ZIP 2종 실제 다운로드 SHA-256 일치 · Deploy GitHub Pages run `51267024141` **success**

### 2026-12-23 최종 통합 2차 (딸깍 1클릭 · 세부 설명.txt · bat_실행방법.txt · 자동 공지 후 재시작 · Release 자산 18개)

1. **딸깍 1클릭 (`server-pack/` 40 → 47개 파일)** — `0_여기만_누르세요_서버시작.bat`(Java 21·EULA 확인 → `viewer.py --auto-start` → 대시보드 자동 열림 → PaperMC Fill v3 자동 다운로드 → 서버 자동 시작 · winget 설치 안내 · EULA 동의 · 5초 카운트다운 · 오류 시 `자동진단_실행.bat`·`logs\launcher_log.txt`) · `0_여기만_누르세요_종료및백업.bat`(백업 → 안전 종료) · `1_대시보드_열기.bat` · `3줄_빠른시작.txt` · `tools/oneclick_ctl.ps1`
2. **대시보드 초간단 모드 + `POST /api/apply-and-restart`** — `viewer.py` 10곳(`--auto-start` · `provision_server_jar` · `GET /api/simple-settings` · `POST /api/apply-and-restart` · 화이트리스트 6종 명령 · `server.properties` 화이트리스트 원자적 쓰기 · 비속어/패드립 필터 · `view-distance` 등 5개 프로필 관리 키 400 거부 · 동시 적용 409 잠금) · `dashboard.html` 10곳(`<body class="simple-mode">` · 초간단 모드 UI · 설정 저장 → 공지 → `save-all flush` → 자동 재시작 · 카운트다운 0~30초). 기존 CSRF/DNS 리바인딩 검사·`ALLOWED_STATIC_FILES`·기존 API 그대로
3. **새 설명서 2종 (UTF-8 no BOM + CRLF)** — `bat_실행방법.txt`(33,617 B · 513줄 · `.bat`란? · 압축 완전히 풀기 · SmartScreen 추가 정보→실행 · 속성 차단 해제 · PowerShell `Unblock-File` · `C:\mcserver` 권장 · 관리자 권한 구분 · 방화벽 개인/공용 · CMD로 오류 확인 · `.bat`→`.exe` 비권장) · `세부 설명.txt`(379,123 B · 4,893줄 · 13챕터)
4. **보안 가이드 HTML 갱신** — `public/guides/security-and-guide.html` **131,919 B** · SHA-256 `67b8d50f861b38ddbbe925d8f2f22fccbe9df44e7f4898e2be53542193e36cc8` (`#bat-to-exe` “가장 쉬운 길 — `.bat` 그대로 쓰세요” 요약 콜아웃 · `#windows-security` 처음 `.bat` 여는 분 안내)
5. **ZIP 3종 재포장 · Release `v12.3` 자산 18개** — `PaperMC_PC_AllInOne_v12.3.zip` 2,003,856 B `5344b083…06dc`(47개) · `crossplay-server-pack.zip` 2,005,150 B `4a2235c1…7d0b`(47개 + 디렉터리 23) · `CrossPlay_Extras_v12.3.zip` 11,173,086 B `4b72b82a…81a6`(41개 · 통합 ZIP과 공유 29개 바이트 동일 · `sandbox_builder/` 8개 유지) · `detail_guide_ko.txt` 379,123 B `667c27fb…6af6` · `bat_guide_ko.txt` 33,617 B `48a6f99a…ca63` 추가. `releaseInfo.ts`(크기·SHA-256 · `DETAIL_GUIDE_*`/`BAT_GUIDE_*` · `RELEASE_ASSETS` 13개 항목) · `README.md` · `CHANGELOG.md` · `PaperMC_v12.2_QuickStart.html` · Release 본문 동기화
6. **검증** — 딸깍 1클릭 **137/137** (`test_apply_and_restart` 37/37 · `test_static_assets` 12/12 · `test_full_pack_integration` 27/27 · `test_ui_smoke` 61/61 Playwright) · `py_compile` OK · `pyflakes` 0 · `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공(1721 모듈 · 경고 0 · `index-CofxuVbu.js`) · `ws-profiles/test_profile_io.mjs` **61/61** · `tests/test_context_overflow_500.py` **13/13** · `ws-guides/verify_guides.py` **75/75** · Release 자산 18개 비로그인 GET **18/18 HTTP 200** + 크기·SHA-256 일치 · 라이브 Playwright PC 1280×900 + 모바일 390×844 통과
7. **미확인(그대로)** — Windows 실기기 `.bat`/PowerShell 5.1/UAC/winget, 실제 Paper 1.21.1 서버에서의 공지·재시작·`server.jar` 실다운로드, 실기기 Android/Wi-Fi/Bluetooth, 실제 Ollama/LM Studio, 오라클 VM

### 이번 갱신의 핵심 (커밋 `06ca3c8`)

1. **로컬 LLM 진짜 no-cap 모드** — `server-pack/mod_converter.py` 와 `sandbox_builder.py`
   - 대상: provider 가 로컬 LLM(`ollama` · `lmstudio` · 로컬 loopback OpenAI 호환 URL)이고 예산이 `unlimited`(`--ai-budget auto` 가 로컬 LLM 이면 자동 선택)일 때
   - 출력 토큰 상한 제거: OpenAI 호환 `/v1/chat/completions` 는 `max_tokens` 미전송, Ollama 네이티브(`…/api`)는 `options.num_predict = -1`
   - 프롬프트 미절단: `--ai-prompt-limit 0`, `unlimited` 프로필 `prompt_chars = 0`
   - 재시도: `--ai-max-retries 0`(mod_converter) · `--max-rounds 0`(sandbox_builder) = 오류가 바뀌면 계속. 같은 오류 3회 연속 → `STALLED_IDENTICAL_ERROR` 안전 중단, HTTP 400/413/422 · 500(컨텍스트 마커가 있을 때만) 컨텍스트 초과 → `CONTEXT_LIMIT_EXCEEDED` + 한국어 해결 안내. `--no-stall-stop` 로 정지 해제(비권장)
   - 타임아웃 기본값: no-cap 1800초 · 일반 120초(mod_converter) / 90초(sandbox)
   - 유료/클라우드(`claude`·`gemini`·`deepseek`·`openai`, 클라우드 URL)는 `auto` 에서 기존 유한 상한 유지(프롬프트 6,000자 · `max_tokens` 8192 / sandbox 4096)
2. **새 `PaperMC_Remote_v12.3.apk`** (v1.2.0 · versionCode 3 · 같은 v2 서명 키 · 덮어 설치 가능)
   - `알림` 탭(서버/포트/백업/로그 오류 자동 기록 · 배지 · 필터 · 최대 100건)
   - 연결된 AI/LLM 오류 자동 진단(프로바이더 7종: Claude · Gemini · DeepSeek · OpenAI · Ollama · LM Studio · OpenAI 호환, 오류 로그 40줄 → `원인` + `해결 단계 1→2→3`, PIN/API 키/IPv4 마스킹)
   - 10가지 관점 개선(성능·메모리·지수 백오프 10→60초·배터리·보안·오류 처리·상태 복원·48dp 접근성·WCAG 대비·빌드 무결성) · 단위 테스트 **139/139**
3. **설명서·웹 반영** — `1순위 설명서.txt`, `필수_준비물_및_유의점_가이드.txt`, `주제별 정리.html`, `PaperMC_AutoServer_Guide.html`, `sandbox_builder/사용법_왕초보.txt`, `faq_topics`(→ `src/data/helpTopics.ts`), `public/guides/*`, `AiModConverterView.tsx`(no-cap 안내 문단), `README.md`, `CHANGELOG.md`, `PaperMC_v12.2_QuickStart.html`, `src/utils/releaseInfo.ts`, Release 본문

### 2026-12-23 후속 점검 (커밋 `1f1d770` · `015bd92`) — Antigravity 인수인계 `a71b666`·`d2374f5` 점검 후 보강

1. **HTTP 500 컨텍스트 초과 감지 (마커 게이트)** — `server-pack/mod_converter.py` `_context_overflow_detail` · Extras `sandbox_builder/sandbox_builder.py` `_post_json` 이 HTTP `400/413/422` 에 더해 **HTTP 500 + `AI_CONTEXT_OVERFLOW_MARKERS`(context length · num_ctx 등)** 도 `CONTEXT_LIMIT_EXCEEDED` + 한국어 해결 안내로 분류합니다. 마커 없는 일반 500 은 기존처럼 HTTP 500 서버 오류(`code` 없음 · status 500)로 유지합니다.
   - 단위 테스트: `mod_converter` **139/139**(+8) · `sandbox_builder` **102/102**(+2) · 저장소 `tests/test_context_overflow_500.py` **13/13**(HTTP 500 + 마커/마커 없음/503 게이트 실제 왕복).
2. **PC 명령어 모델 이름 이스케이프** — `src/components/AiModConverterView.tsx` 의 bash 전용 `\"` 이스케이프를 **화이트리스트 정제**(`A-Za-z0-9._:/@+-` · 공백) + 공백만 큰따옴표로 교체해 bash · PowerShell · cmd 공통 안전하게 했습니다. 정제 시 화면에 안내(`ai-model-sanitized-note`)를 띄웁니다.
3. **no-cap 토글 안전 제한** — Claude · Gemini · DeepSeek · OpenAI(또는 복합 라우팅의 유료 역할)가 선택되면 `ai-nocap-toggle` 을 비활성화하고 명령어에서 `--ai-prompt-limit 0 --ai-max-retries 0 --ai-max-tokens 0` 을 빼 최대 상한 해제·무제한 재시도로 인한 유료 요금 폭주를 막습니다. `auto` + 토글 시에는 주의 안내.
4. **콘솔 404 제거** — `src/App.tsx` `fetchCatalog` 가 `*.github.io` 정적 호스팅에서는 `/api/catalog` 백엔드 요청을 건너뜁니다(라이브 console error 0). 로컬 Express 서버에서는 기존처럼 사용.
5. **Antigravity 변경 점검 결과** — `a71b666`(Release v12.3 자산 13개 해시·크기 동기화, QuickStart/CHANGELOG/README/handoff, vite `import.meta.dirname`)와 `d2374f5`(no-cap 토글, `ProductPreview` 의미론적 `<button>` 래퍼 — 키보드 Enter · 라이트박스 · 390px 레이아웃 정상, `og:image`/`twitter:image` HTTP 200, `vendor-react`/`vendor-utils` 청크 분리, `@google/genai`·`dotenv` 제거 — 미사용 확인 · `npm ci` 정합, Release 보조 자산 4종 `RELEASE_AUX_ASSETS` 표시)는 모두 정상 확인. 단, 명령어 이스케이프와 유료 no-cap 조합은 위 2·3항으로 보강했습니다.
6. **ZIP 3종 재포장 + Release 자산 교체** — `PaperMC_PC_AllInOne_v12.3.zip`(40개 · 1,858,290 B) · `crossplay-server-pack.zip`(40개 + 디렉터리 12 · 1,859,496 B) · `CrossPlay_Extras_v12.3.zip`(34개 · 11,027,449 B, `sandbox_builder/sandbox_builder.py` 도 500 감지 반영). 바뀐 멤버는 `mod_converter.py`(3종 모두) · `sandbox_builder/sandbox_builder.py`(Extras)뿐이며 Release `v12.3` 의 3개 자산을 교체 업로드하고 `releaseInfo.ts` · `QuickStart` · `README` · `CHANGELOG` · Release 본문 해시를 실제 값으로 동기화했습니다.
7. **라이브 Playwright 검증** — PC 1280×900 + 모바일 390×844 **90/90** 통과(console/page error 0 · HTTP 4xx/5xx 0 · 가로 넘침 0px · no-cap 토글 · 모델 이스케이프 · 유료 토글 차단 · 라이트박스 · 사본 버튼 · Release 자산 9종+보조 4종 · ☰ 28주제 · guides HTML 2종 · Release 자산 13개 비로그인 HEAD 200 + 크기 일치). 재현 스크립트: `/workspace/crossplay-forge-verify/antigravity_d2374f5_live_verify.py`

---

## 3. 프로젝트 고정 규칙 (반드시 지킬 것)

1. **버전 표기 통일** — 현재 Release 태그는 **`v12.5`** 이며 모든 활성 UI·문서·스크립트·파일명은 이 태그로 통일합니다(리모컨 APK 는 `PaperMC_Remote_v12.5.apk` · versionCode 4 / versionName 12.5). `PaperMC_v12.2_QuickStart.html` 만 **파일명은 그대로** 두고 내용만 갱신합니다(`pages.yml` 에 파일명이 박혀 있음). 과거 기록(`CHANGELOG.md` 의 이전 버전 절 · 이 문서의 2026-12-23 이전 날짜 절)은 역사 기록으로 보존합니다.
2. **바이너리 git 커밋 금지** — `.zip` · `.apk` · `.jar` · `.exe` 는 저장소에 커밋하지 않고 GitHub Release `v12.5` 자산으로만 올립니다(기존 `v12.3` Release 는 삭제·덮어쓰기 금지).
3. **`.github/workflows/*` 무단 수정 금지** — 워크플로 파일은 사용자 리뷰 없이 바꾸지 않습니다(GitHub App 에 workflows 쓰기 권한이 없어 푸시가 거절될 수 있음).
4. **한국어 `.txt` 설명서는 CRLF 유지** — `1순위 설명서.txt`, `필수_준비물_및_유의점_가이드.txt`, `sandbox_builder/사용법_왕초보.txt`, `ModConverterPlugin_설치및사용법.txt` 등은 UTF-8 + **CRLF** 줄바꿈. HTML/TS/MD 는 LF.
5. **푸시 전 검증** — `pyflakes`(Python) · `tsc --noEmit` · `vite build --base=/crossplay-forge/` · 관련 테스트를 모두 통과시킨 뒤 푸시합니다.
6. **비밀값** — API 키는 환경 변수(`ANTHROPIC_API_KEY` · `GEMINI_API_KEY` · `DEEPSEEK_API_KEY` · `OPENAI_API_KEY` 또는 `OLLAMA_BASE_URL`/`LMSTUDIO_BASE_URL`)로만 다루고, 코드·리포트·로그·문서·커밋에 절대 남기지 않습니다. 도구는 로그에서 키를 마스킹합니다.
7. **ZIP 재포장 시** — `server-pack/` 변경 후에는 `PaperMC_PC_AllInOne_v12.5.zip`(server-pack 83개 파일과 바이트 동일), `crossplay-server-pack.zip`(같은 내용 + 디렉터리 엔트리), `PaperMC_Linux_AllInOne_v12.5.zip`, `CrossPlay_Extras_v12.5.zip`(부가 기능 77개 파일 + 최신 `sandbox_builder/`)을 다시 만들고, `src/utils/releaseInfo.ts` · `README.md` · `CHANGELOG.md` · `PaperMC_v12.2_QuickStart.html` · Release 본문의 **크기·SHA-256 을 실제 값으로 동기화**합니다. `zipfile.testzip()` 과 `__pycache__`/`sandbox_out` 미포함도 확인합니다.
8. **GitHub Pages** — `main` 에 푸시하면 `pages.yml` 이 `dist/` 를 배포합니다. `public/guides/*.html` 은 `server-pack/주제별 정리.html`·`PaperMC_AutoServer_Guide.html` 의 사본이므로 설명서를 고치면 함께 복사합니다.
9. **사용자 소통** — 사용자는 짧고 직관적인 한국어 설명과 "뭘 받아야 하는지 딱 짚어 주는" 안내를 선호합니다. 과장·빈말을 빼고 검증하지 못한 것은 못했다고 정직하게 말합니다.

---

## 4. 로컬 빌드 · 테스트 명령 (저장소 루트 기준)

### 4.1 웹 앱 (`src/`, React + Vite)

```bash
npm ci                                   # 또는 npm install
npx tsc --noEmit                         # 타입체크 (오류 0 기대)
npx vite build --base=/crossplay-forge/  # 프로덕션 빌드 → dist/
npm run dev                              # 로컬 개발 (tsx server.ts)
```

- Playwright 로 라이브/로컬 UI 를 점검할 때: `pageerror 0`, `console error 0`, `HTTP 4xx/5xx 0`, 가로 넘침 `0px`, AI 모드 변환기 탭(no-cap 토글 · 모델 이름 이스케이프 · 유료 API 선택 시 토글 비활성화 · 복사 버튼)·☰ 도움말 메뉴(28주제)·`ProductPreview` `<button>` 라이트박스·다운로드 2단계 모달이 핵심 회귀 포인트입니다.
- `tests/test_context_overflow_500.py` — `server-pack/mod_converter.py` `_context_overflow_detail` / `_post_ai_json` 의 HTTP 500 마커 게이트 단위 테스트(외부 네트워크 없음).
- `src/data/helpTopics.ts` 는 28개 주제 도움말의 단일 출처를 생성해 넣은 파일입니다. 주제 문구를 바꿀 때는 `helpTopics.ts` 와 `server-pack/주제별 정리.html` · `PaperMC_AutoServer_Guide.html` 안의 `cfFaqData` JSON 을 함께 맞춥니다.

### 4.2 `mod_converter.py` (PC 모드 변환기 · 5단계 AI 파이프라인)

```bash
python3 -m py_compile server-pack/mod_converter.py
python3 -m pyflakes  server-pack/mod_converter.py
python3 tests/test_context_overflow_500.py   # HTTP 500 컨텍스트 초과 마커 게이트 단위 테스트 (13/13)
python3 server-pack/mod_converter.py --help
```

```bash
# (server-pack 폴더를 압축 해제한 위치에서) 기본 분석
python mod_converter.py --sync-geyser --no-prompt

# 로컬 LLM(Ollama) no-cap — 출력 토큰 상한 없음 · 프롬프트 무제한 · 재시도 무제한(안전 정지장치 포함)
python mod_converter.py --ai-rebuild --no-prompt --ai-provider ollama --ai-budget auto \
  --ai-prompt-limit 0 --ai-max-retries 0 --ai-output-mode full

# 유료 API 예시(자동 medium: 프롬프트 6,000자 · max_tokens 8192)
set GEMINI_API_KEY=...        # Windows CMD (PowerShell: $env:GEMINI_API_KEY="...")
python mod_converter.py --ai-rebuild --no-prompt --ai-provider gemini
```

- 주요 옵션: `--ai-provider`, `--ai-model`, `--ai-timeout`(미지정 시 일반 120초 · no-cap 1800초), `--ai-budget auto|low|medium|high|adaptive|unlimited`, `--ai-output-mode full|rp-mapping|bedrock-addon|paper-plugin|geyser-extension`, `--ai-light-provider/--ai-light-model`, `--ai-strong-provider/--ai-strong-model`, `--ai-prompt-limit`(0=무제한), `--ai-max-retries`(0=무제한), `--ai-max-tokens`(0=상한 생략), `--no-stall-stop`
- 결과: `server-pack/bedrock_addons_out/<모드ID>/ai_rebuild_draft/` (`analysis_blueprint.json` · `pipeline_report.json` · `파이프라인_검증리포트.txt` · `files/`)
- 보고서 상태값: `PASSED` · `PASSED_AFTER_REPAIR` · `FAILED_NEEDS_MANUAL_REVIEW` · `STALLED_IDENTICAL_ERROR` · `CONTEXT_LIMIT_EXCEEDED` · `API_ERROR`

### 4.3 `sandbox_builder.py` (로컬 javac 빌드·AI 재수정 러너)

- 이 파일은 저장소가 아니라 **`CrossPlay_Extras_v12.5.zip`** 안의 `sandbox_builder/sandbox_builder.py` 로 배포됩니다. Release 에서 Extras ZIP 을 받아 압축을 풀어 사용합니다.

```bash
cd sandbox_builder
python3 sandbox_builder.py --help
python3 sandbox_builder.py --source ./paper_bridge                      # 샘플 빌드 (JDK 17+ 필요)
python3 sandbox_builder.py --source ./paper_bridge --smoke-server <paper.jar 경로>   # Paper 1.20.4 로드 스모크
python3 sandbox_builder.py --source ./내플러그인 --ai-provider ollama --max-rounds 0 --ai-prompt-limit 0   # 로컬 LLM no-cap
```

- 주요 옵션: `--max-rounds`(기본 5 · 0=무제한), `--ai-provider auto|claude|gemini|deepseek|openai|ollama|lmstudio|none`, `--ai-model`, `--ai-base-url`, `--ai-budget`, `--ai-timeout`(미지정 시 일반 90초 · no-cap 1800초), `--ai-prompt-limit`(0=무제한), `--ai-max-tokens`(0=상한 생략), `--no-stall-stop`, `--smoke-server`, `--smoke-timeout`
- 필요물: JDK 17+ (PATH 또는 `--jdk`), Paper API jar(자동 탐색 또는 `--paper-api`). Python 표준 라이브러리만 사용(`pip install` 불필요).

### 4.4 `ModConverterPlugin` (Java 17 · Paper API 1.20.4)

```bash
cd modconverter-plugin
./build.sh      # 컴파일 + ../ModConverterPlugin-1.0.0.jar 생성 (JAVA_HOME 미지정 시 PATH의 JDK 17+ 사용)
./test.sh       # 핵심 E2E + AI mock 통합 + 5단계 파이프라인 자체 테스트
```

- `libs/` 에 `paper-api-1.20.4.jar` 와 adventure 관련 jar 가 들어 있어야 합니다(바이너리 커밋 금지 규칙상 **git 저장소에는 미포함** · Release `ModConverterPlugin-1.0.0-source.zip` 에 포함).
- 서버 반영: `server/plugins/` 에 `ModConverterPlugin-1.0.0.jar` 를 넣고 재시작 → `/modconvert`(=`/mc`) 명령.
- 참고: 이 플러그인(Java)은 PC용 `mod_converter.py` 와 별개 코드베이스이며, 이번 no-cap 패치는 Python 두 파일(`mod_converter.py` · `sandbox_builder.py`)에만 적용되었습니다.

### 4.5 `papermc-bridge-rs` (Rust)

```bash
cd papermc-bridge-rs
cargo test
cargo build --release                                         # 호스트 타깃
# 크로스 빌드 예시(CI: .github/workflows/papermc-bridge-build.yml, ci-templates/build.yml 참고)
cargo build --release --target x86_64-unknown-linux-musl
cargo build --release --target aarch64-unknown-linux-musl
cargo build --release --target x86_64-pc-windows-gnu
```

### 4.6 Android 리모컨 앱 `PaperMC_Remote_v12.5.apk`

- 패키지 `com.geonhu.mcremote` · `versionCode 3` · `versionName "1.2.0"` · minSdk 26 / targetSdk 36 · Kotlin + Jetpack Compose(Material 3)
- **소스 프로젝트는 이 저장소에 커밋되어 있지 않습니다**(`apps/android/README.md` 만 존재). 별도 Android Gradle 프로젝트에서 빌드합니다:

```bash
./gradlew :app:testDebugUnitTest          # 단위 테스트 139개 (알림 19 · AI 진단 14 · 팔레트 10 포함)
./gradlew :app:assembleDebug              # 또는 assembleRelease → APK
apksigner verify --print-certs app/build/outputs/apk/.../app-debug.apk   # 기존 v2 서명 키와 같은지 확인
```

- 기존 앱 위에 덮어 설치하려면 **서명 키가 이전 APK 와 같아야** 합니다. 다르면 삭제 후 설치해야 하며 설정이 초기화됩니다.
- 앱은 PC 의 `mobile_bridge.py`(HTTP 8765 · UDP 8766 · `X-PIN`) 또는 `bluetooth_bridge.py`(RFCOMM 4)에 연결합니다.

### 4.7 Electron 데스크톱 앱 (`apps/desktop`)

```bash
cd apps/desktop
npm ci
npm start        # electron .
npm run dist     # electron-builder --win nsis (Windows 타깃)
```

---

## 5. 완료된 것 vs. 아직 실기기·실서비스에서 확인하지 못한 것

### ✅ 완료·검증됨 (2026-12-23)

- **최종 통합 2차 (딸깍 1클릭 · 세부 설명 · bat_실행방법 · 자동 공지 후 재시작)** — `main` @ `94a8a90` 푸시 · Deploy GitHub Pages run `51272035190` **success** (번들 `assets/index-CofxuVbu.js`) · Release `v12.3` 자산 **17개** 비로그인 GET **18/18 HTTP 200** + 크기·SHA-256 일치 · 딸깍 1클릭 **137/137** (`37+12+27+61`) · `pyflakes` 0 · `tsc --noEmit` 0 · `vite build` 성공(1721 모듈 · 경고 0) · `test_profile_io.mjs` **61/61** · `test_context_overflow_500.py` **13/13** · `verify_guides.py` **75/75** · 라이브 Playwright **56/56** (PC 1280×900 + 모바일 390×844 · console/page error 0 · HTTP ≥400 0 · 가로 넘침 0 · 보안 가이드 `#bat-to-exe` 콜아웃 · QuickStart · ReleaseDownload 13개 카드/4개 보조 자산 확인) · 스크린샷 `final-integration-2/live_pc.png` · `live_mobile.png` · `live_guide_mobile.png`
- **최종 통합 (`c1c3f1a`)**: 단독 배포 ZIP 2종 Release 업로드(자산 15개)·Release 본문 갱신 · `public/guides/security-and-guide.html`(128,370 B · SHA-256 `94c7eabab5b5dd60976389eec739ad31e3021eaf74de14102b3896120b98c159`) · 프로필 저장/불러오기 · 기본 프리셋 4종 · 실시간/재시작 적용 표 — 테스트 `test_profile_io.mjs` **61/61** · WS2 UI 스모크 **27/27** · 라이브 Playwright(`final_v123_live_verify.py`) **87/87** · Release 자산 15개 비로그인 GET **15/15 HTTP 200** + 단독 ZIP 2종 실제 다운로드 SHA-256 일치 · 스크린샷 `crossplay-forge-verify/final_profiles_mobile.png` · `final_security_guide_mobile.png`
- 로컬 LLM no-cap 패치: `mod_converter.py` · `sandbox_builder.py` (코드 + 설명서 + 웹 안내) + **HTTP 500 컨텍스트 초과 마커 게이트**(`1f1d770`)
- 자동 테스트(모의 HTTP 서버 · 실제 javac)
  - no-cap 전용: `mod_converter` **139/139**(500 케이스 +8) · `sandbox_builder` **102/102**(500 케이스 +2) · `tests/test_context_overflow_500.py` **13/13**
  - 기존 회귀: PC 파이프라인 **234/234** · `sandbox_builder` 기존 **10/10**(Paper 1.20.4 실제 스모크 포함) · `pyflakes` 0 · `py_compile` OK
- 웹: `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공 · 로컬 UI Playwright **50/50** · 설명서 HTML 3종 **60/60** · ☰ FAQ **102/102** · 후속 점검 라이브 Playwright **90/90** (PC 1280×900 + 모바일 390×844 · console/page error 0 · HTTP 4xx/5xx 0 · 가로 넘침 0px)
- 배포: `main` @ `c1c3f1a` 푸시 · Deploy GitHub Pages run `51267024141` **success** · Release `v12.3` 자산 **15개** (단독 배포 2종 추가) · 비로그인 GET **15/15 HTTP 200 + 크기 일치** (단독 ZIP 2종 실제 다운로드 SHA-256 `d7bc0eda…655b` · `3e97cd3c…10f5` 일치) · 라이브 Playwright **87/87** 통과
- 이전: `main` @ `015bd92` (기능 `1f1d770`) 푸시 · Deploy GitHub Pages run `51198802125` **success** · Release `v12.3` 자산 13개 중 ZIP 3종 교체 및 본문 갱신 · 비로그인 GET **13/13 HTTP 200 + 크기·SHA-256 일치** (3종 ZIP 직접 GET SHA-256 일치 확인) · 라이브 Playwright 통과
- 새 APK: 단위 테스트 **139/139**, v2 서명 인증서 동일(덮어 설치 가능), `apksigner` 검증 완료

### ⚠️ 미확인 (실제 환경에서만 알 수 있음)

- **실제 Ollama / LM Studio** 서버에서의 장시간 무제한 생성(모델이 컨텍스트 창/VRAM 한계에 닿는 동작, `num_ctx` 설정, `CONTEXT_LIMIT_EXCEEDED` 실제 문구)·`--ai-timeout 1800` 동작 — 테스트는 모의 HTTP 서버 기준
- **유료 AI API 실호출** (Claude · Gemini · DeepSeek · OpenAI): 실제 키로 과금·모델명·응답 형식 확인은 미실시(모의 서버로 요청 JSON/헤더만 검증)
- **Windows 실기기**: `.bat` · PowerShell 5.1 · UAC · `build_exe.bat`/`PaperMC_PC_Server_v12.5.exe` · 스마트 앱 컨트롤 안내 · 한국어 콘솔 인코딩
- **Android 실기기**(Android 16 / HyperOS 3): `PaperMC_Remote_v12.5.apk` 실제 화면·알림 탭 동작·백그라운드 전환·Wi-Fi/Bluetooth 연결·AI 진단 실호출
- **Bedrock 인게임**: Geyser 커스텀 아이템/리소스팩/Extension 이 실제 모바일 클라이언트에서 어떻게 보이는지, `enable-custom-content: true` · `packs/` · `custom_mappings/` 적용 결과
- **오라클 클라우드 VM** 실설치(해외결제 카드 본인인증이 필요해 사용자가 직접 해야 함), 실제 상용 대형 모드 `.jar` 변환 품질
- **GitHub Actions Codacy Security Scan**: 시크릿(`CODACY_PROJECT_TOKEN`) 미설정 시 결과가 `in_progress` 로 남거나 실패할 수 있음

---

## 6. 이어서 물어보면 좋은 첫 프롬프트 3개 (Google Antigravity 에 붙여넣기용)

1. **"저장소 클론했어. `README.md` 와 `server-pack/1순위 설명서.txt` 를 읽고, `npm ci && npx tsc --noEmit && npx vite build --base=/crossplay-forge/` 와 `python -m pyflakes server-pack/mod_converter.py` 까지 돌려서 현재 상태가 깨끗한지 확인해 줘. 실패한 게 있으면 원인과 최소 수정안을 알려 줘."**
2. **"`server-pack/mod_converter.py` 의 로컬 LLM no-cap 모드(`--ai-provider ollama --ai-budget auto --ai-prompt-limit 0 --ai-max-retries 0`)가 실제로 어떻게 동작하는지 코드 기준으로 다시 점검해 줘. 특히 출력 토큰 상한 생략, 프롬프트 미절단, `STALLED_IDENTICAL_ERROR`/`CONTEXT_LIMIT_EXCEEDED` 안전 중단, 유료 API 유한 상한 유지가 유지되는지 확인하고, 빠진 설명이 있으면 `1순위 설명서.txt`(CRLF 유지)와 `주제별 정리.html` 에 반영해 줘."**
3. **"Release `v12.3` 자산의 크기·SHA-256 을 `src/utils/releaseInfo.ts` · `README.md` · `CHANGELOG.md` · Release 본문과 하나하나 대조해서 불일치가 있으면 정정해 줘. `CrossPlay_Extras_v12.3.zip` 안의 `sandbox_builder/sandbox_builder.py` 로 `./paper_bridge` 샘플 빌드와 `--ai-provider ollama --max-rounds 0 --ai-prompt-limit 0` 경로도 실제로 한 번 돌려서 리포트를 보여 줘."**
