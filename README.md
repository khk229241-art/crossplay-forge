# CrossPlay Forge — PaperMC Crossplay **v12.5**

PC(자바 에디션 · PaperMC) 서버에 모바일(베드락 에디션) 유저가 함께 접속할 수 있도록
**GeyserMC · Floodgate · ViaVersion** 크로스플레이 환경을 만들고 관리하는 프로젝트입니다.

이 저장소에는 다섯 가지가 함께 들어 있습니다.

- **CrossPlay Forge 웹 앱** (`src/`, `index.html`, `server.ts`): 서버 설정 파일·런처를 브라우저에서 만들고, 기존 서버를 업그레이드·진단하는 React + Vite + Express 앱
- **PaperMC PC 통합 패키지 v12.5 정본 소스** (`server-pack/`): PC 대시보드·휴대폰 리모컨 브리지·PC 모드(.jar) 변환기 v12.5·리소스팩 변환기·오라클 클라우드 연동이 들어간 올인원 패키지 — `0_여기만_누르세요_서버시작.bat` 하나만 더블클릭하는 **딸깍 1클릭** 시작 · 대시보드 초간단 모드 · `POST /api/apply-and-restart`(공지 → 저장 → 자동 재시작) 포함 (`1순위 설명서.txt` · `세부 설명.txt` · `bat_실행방법.txt` · `3줄_빠른시작.txt` · `주제별 정리.html`)
- **단독 Paper 모드 변환 플러그인 소스** (`modconverter-plugin/`): `ModConverterPlugin-1.0.0.jar` 소스(Java 17 · Paper API) — `build/` · `libs/` 제외, 컴파일용 `libs/*.jar` 는 Release `ModConverterPlugin-1.0.0-source.zip` 에 포함
- **Rust 휴대폰 리모컨 브리지 소스** (`papermc-bridge-rs/`): Python 설치 없이 단일 실행 파일로 동작하는 `mobile_bridge.py` 호환 브리지 (HTTP 8765 · UDP 8766 — Bluetooth RFCOMM 4는 미포함)
- **선택(옵셔널) CrossPlayPack v1.0.0** (`crossplaypack-plugin/`): 모드 없이 PC(Java)+모바일(Bedrock) 양쪽에 같은 기능 6종을 더하는 단독 Paper 1.21.1(Java 21) 플러그인 — 설명서 공개 미러 `crossplaypack-plugin/README_KO.txt` 만 저장소에 두고, JAR·`.mcpack`·소스 ZIP 은 Release `v12.5` 자산으로만 배포합니다

> **배포 원칙** — `.zip` · `.apk` · `.jar` 실행 파일은 Git 저장소에 커밋하지 않고
> **GitHub Release `v12.5` 자산으로만 배포**합니다.

---

## 📥 뭘 받아야 할지 헷갈리면 딱 2개만 받으세요!

- **💻 컴퓨터 (Windows)** → **`PaperMC_PC_AllInOne_v12.5.zip`** (🪟 **Windows용 (.bat)** · 87개 파일 · 압축 풀고 **`0_여기만_누르세요_서버시작.bat` 더블클릭** — 서버 실행 + 리모컨 브리지 + 모드 변환기 v2(사전 판별 · `--resume`) + 🆕 커맨드 블록 AI(`command_assistant.py` · `command_block_ai.bat`) + `1순위 설명서.txt` · `세부 설명.txt` · `bat_실행방법.txt` · `3줄_빠른시작.txt` · `주제별 정리.html` · NeoForge/ViaProxy/Velocity 키트 전부 포함)
- **🐧 Linux** → **`PaperMC_Linux_AllInOne_v12.5.zip`** (🐧 **Linux용 (.sh)** · 70개 파일 · 같은 공용 61개 미러 + `.sh` 11개(전부 0755 · `command_block_ai.sh` 포함) + `LINUX_QUICKSTART.txt` · NeoForge/ViaProxy/Velocity 키트의 Linux 파일 포함 · Windows 전용 `.bat`/`.ps1` 24개 제외 · `bash -n` · 검증 389 PASS / 0 FAIL)
- **📱 휴대폰 (Android)** → **`PaperMC_Remote_v12.5.2.apk`** (선택용 원격 관리 앱 · 게임 접속 앱 아님 · 기존 앱이 있으면 그대로 덮어 설치 가능)

> 🆕 **서버에 단독으로 넣는 모드 변환 플러그인이 필요하면** → **`ModConverterPlugin-1.0.0.jar`** (201 KB)
> `plugins/` 폴더에 jar 하나만 넣고 서버를 재시작하면 파이썬 없이 `/modconvert` 명령이 생깁니다.
> 사용법은 `ModConverterPlugin_설치및사용법.txt` (`modconverter_guide_ko.txt`), 전체 소스(빌드용 `libs/` 포함)는 `ModConverterPlugin-1.0.0-source.zip` 에 있습니다.

> ⚔️ **선택(옵셔널) — 모드 없이 PC + 모바일 공통 기능 6종이 필요하면** → **`CrossPlayPackPlugin-1.0.0.jar`** (116 KB · Paper 1.21.1 / Java 21) + **`CrossPlayPack_Bedrock.mcpack`** (5.4 KB · 베드락 리소스팩) + 소스 ZIP (`CrossPlayPackPlugin-1.0.0-source.zip` · 78 KB) + 설명서 (`crossplaypack_readme_ko.txt` · 24 KB)
> `plugins/` 폴더에 jar를 넣고 재시작하면 기능 6종(`custom-items` · `teleport` · `economy-shop` · `mobile-menu` · `quests` · `boss` — 전부 선택식 ON/OFF, 기본 전부 ON)이 생깁니다. 기능 토글은 `config.yml` `features:` 또는 OP `/cpp toggle <기능> on|off` · `/cpp features`. 모바일 터치 우선(단일 탭 상점 `[구매]`/`[판매]` · `/cpp use` 스킬 폴백 · `/tpa` 무인자 친구 선택 · Floodgate `.닉네임` 접두사 무시 매칭). Bedrock에서 커스텀 텍스처로 보이려면 Geyser custom item 매핑을 추가로 설정해야 하며(없어도 기본 외형으로 기능은 동작) `.mcpack` 은 `plugins/Geyser-Spigot/packs/` 에 복사합니다. **통합 패키지(ZIP)에는 들어 있지 않습니다** — 원할 때만 받으세요. 설명서 미러: `crossplaypack-plugin/README_KO.txt`. 실제 인게임 플레이 · Floodgate SimpleForm · Geyser 텍스처 로딩은 미확인(Paper 1.21.1 콘솔 기동 · 단위 테스트 168/168 · Paper API 컴파일까지 확인).

> 🧩 **웹에서 '맞춤 설정 ZIP'만 받은 경우** → **`CrossPlay_Extras_v12.5.zip`** (11.2 MB · 81개 파일) — 딸깍 1클릭(`0_여기만_누르세요_서버시작.bat` · 종료및백업 · 대시보드_열기 · `3줄_빠른시작.txt` · `tools/oneclick_ctl.ps1`) · 최신 대시보드 · 모바일 리모컨 앱(APK) · 모드 변환기 플러그인(JAR) · 오라클 연동 · `세부 설명.txt` · `bat_실행방법.txt` · 상세 설명서만 따로 모은 부가 기능 ZIP. 통합 패키지와 겹치는 67개 파일은 바이트 동일이며, 맞춤 설정 ZIP과 같은 폴더에 풀면 겹치는 파일 덮어쓰기로 합쳐집니다.

> 🛠️ **2026-12-25 v12.5.2 — 원클릭 네트워크 자동 설정(UPnP/방화벽/CGNAT) · APK v12.5.2 · 단계별 가이드 · UI/UX 3건 · Release `v12.5` 자산 24개 유지**
> - **🛠️ 원클릭 자동 설정** — Windows `fix_network_auto.bat`(방화벽 `19132 TCP+UDP` · `25565 TCP` 자동 + `tools/net_autofix.py`) · Linux `setup_network_auto.sh`(ufw + 같은 진단) · 순수 Python 표준 라이브러리(외부 패키지 0): 로컬 IPv4 · 공인 IP 조회(2곳 폴백) · SSDP UPnP IGD 자동 탐색 + `AddPortMapping`(`19132/TCP` · `19132/UDP` · `25565/TCP`) · 공유기 WAN vs 공인 IP 비교로 이중 공유기/CGNAT 판별 · 로컬 TCP `19132` 대기 확인 · 접속 주소 분리 출력(같은 집 Wi-Fi `내부 IP:19132` / 다른 집 친구 `공인 IP:19132`) · `--dry-run`/`--json`/`--check-only` · 단위 테스트 **31/31**
> - **🪜 단계별 네트워크 가이드** — `NetworkSetupStepsGuide`(기본 접힘 4단계 · 개별 펼침 + 모두 펼치기/접기 · 순수 CSS `grid-template-rows: 0fr→1fr` + `opacity` · reduced-motion `0s` · `aria-expanded`/`aria-controls` · 44px+)
> - **📱 APK v12.5.2** — `PaperMC_Remote_v12.5.2.apk` **9,680,748 B** `461ccf5b…9942` (versionCode 6 / versionName 12.5.2 · Liquid Glass·App Store HIG·60fps UI/UX · 349/349) + 소스 ZIP `papermc-remote-android-v12.5.2.zip` **293,916 B** `99f54ab5…81c6`
> - **♿ UI 3건** — `DownloadFlowModal` IME 가드 · `CommandBlockGeneratorCard` 단일 `role=switch` + 동적 `aria-checked` · `ProfileAndPacksPanel` `기본 추천` `bg-emerald-700`
> - **재포장 · Release `v12.5` 자산 24개 유지** — `PaperMC_PC_AllInOne_v12.5.zip` **2,253,654 B** `a01719b9…6591`(87개) · `PaperMC_Linux_AllInOne_v12.5.zip` **2,245,248 B** `7b8cbd93…6c8f`(70개) · `crossplay-server-pack.zip` **2,256,442 B** `e413d5df…b86f` · `CrossPlay_Extras_v12.5.zip` **11,761,025 B** `f91893ae…89df`(81개) · `PaperMC_Remote_Standalone_v12.5.zip` **10,122,596 B** `486bba94…47ef` · 기존 `v12.3` 18자산 무변경

> 🫧 **2026-12-25 v12.5 — 웹 · `.bat` · `.sh` UI/UX 업그레이드 (Liquid Glass v1 · WCAG 대비 · reduced-motion 0s · App Store 요약 스트립 · CLI 메뉴 박스) · Release `v12.5` 자산 4종 재업로드**
> - **🫧 웹 — Liquid Glass v1 경량 CSS 포인트 적용** (`src/components/liquid-glass/liquid-glass.css` 신규 422줄 + `src/index.css` import 2줄 · 순수 CSS · 외부 패키지 0 · WebGL2/`<canvas>` 0 · gzip +1.58 kB) — 상단 CTA `lg-btn-primary` · 활성 탭 렌즈 `lg-tab-active` · 히어로·Release·커맨드 생성기 카드 `lg-glass` · 추천 카드(Windows/Linux) `lg-glass-accent` · ON/OFF 스위치 `lg-switch`(`role="switch"` 유지) · 다운로드 모달 `lg-modal` · `@supports not (backdrop-filter)` 불투명 폴백. 기존 핵심 UI(`⭐ 가장 추천` · `X / 10` · `모드+플러그인` 기본 Velocity · `미지원·알파` · `모드 vs 베드락` · `CrossPlayPack v1.0.0` · `ServerNoiseHelpToggle` 딱 2항목 · `OH비` 차단) 100% 보존.
> - **♿ WCAG 대비 교정** — 흰 배경 위 `text-slate-400`(2.56:1) 33곳 → `text-slate-500`(4.76:1) (placeholder 포함 · 어두운 터미널 안 2곳은 유지) · **⏱️ `prefers-reduced-motion` 전역 `0.01ms` → `0s`** · **🏬 Apple App Store식 요약 스트립** `data-testid="release-summary-strip"` (`v12.5` · `Windows · Linux · Android` · `무료 오픈소스` · `24개 자산` · `tabular-nums`).
> - **🖥️ CLI 메뉴 UX 대칭** — `command_block_ai.bat`(순수 ASCII+CRLF+BOM 0 · 섹션 박스 헤더 · `[1]`~`[6]` 그룹핑 · `[RECOMMENDED]` 태그 · `[6]` 조용한 서버 도움말 딱 2항목 · `gamerule` 없음) + `command_block_ai.sh`(0755 · LF · 같은 박스 헤더/그룹/`[RECOMMENDED]` · `bash -n`).
> - **재포장 · Release `v12.5` 자산 24개 유지** — `PaperMC_PC_AllInOne_v12.5.zip` **2,253,654 B** `a01719b9…6591`(87개) · `PaperMC_Linux_AllInOne_v12.5.zip` **2,245,248 B** `7b8cbd93…6c8f`(70개 · `.bat` 제외 유지) · `crossplay-server-pack.zip` **2,256,442 B** `e413d5df…b86f`(87개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,761,025 B** `f91893ae…89df`(81개 · 공유 69/69 바이트 동일). 기존 `v12.3` 18자산 무변경. `tsc` 0 · `vite build` 성공 · `test_bat_safety.py` 7/7 · `verify_linux_pack.py` 389 PASS / 0 FAIL · 라이브 Playwright 390×844/844×390/1280×900 · 비로그인 GET 24/24 HTTP 200.

> 🚀 **2026-12-25 v12.5 — 최종 통합 배포 (커맨드 블록 AI · 모드 변환기 v2 · 소음 도움말 · APK v12.5.2 · Release 자산 24개)**
> - **📱 APK v12.5.2** — `PaperMC_Remote_v12.5.2.apk` **9,680,748 B** `461ccf5b…9942` (versionCode 6 / versionName 12.5.2 · 같은 v2 서명 `8c71b9fb…654b9` · 테스트 349/349 · 대시보드에 「커맨드 블록 자동 생성」 카드 · 「🔇 서버가 시끄러울 때?」 도움말) + 소스 ZIP `papermc-remote-android-v12.5.2.zip` **293,916 B** `99f54ab5…81c6`(61개 항목). 기존 `PaperMC_Remote_v12.5.apk` 자산은 그대로 보존합니다.
> - **🧱 커맨드 블록 자동 생성기 (웹 · PC · APK)** — `command_assistant.py`(자연어 → Java 명령어 · 상태 효과 39종 · Floodgate `.닉네임` · 위험 명령 경고 · AI 선택 연동 · Google 검색 링크/추출) · `command_block_ai.bat`(순수 ASCII+CRLF · 메뉴 `[6]` 조용한 서버 도움말 = **팬 소리 · 콘솔 로그 도배 딱 2항목** · `gamerule` 안내 없음) · 웹 `CommandBlockGeneratorCard`(ON/OFF 토글 · 예시 칩 6개 · 🤖 AI 생성·다듬기 · Google 검색 폴백 · 검색 결과에서 커맨드 추출 · 위험 명령 경고).
> - **🧪 모드 변환기 v2** — `mod_converter.py` **427,418 B** `fa9ac986…0e5a`: 고속 사전 판별 `SUPPORTED` / `PARTIAL_BEST_EFFORT` / `UNSUPPORTED_SKIP`(3D·셰이더·네이티브는 청크/AI 0회로 건너뜀) + 5단계 `StagedModPipeline`(scan → classify → chunk → process · `checkpoint.json` · `--resume` → merge_verify) · 웹 `ModPrecheckSummaryNote`(기본 접힘).
> - **🔇 서버 소음 도움말** — 웹 `ServerNoiseHelpToggle`(기본 접힘 · **딱 2항목**: ① 본체 팬 소리 → `view-distance=6~8` · `simulation-distance=4~5` 또는 저전력 Eco 모드 ② 콘솔 빨강/노랑 글씨 → `server/logs/latest.log` 끝부분 30줄 또는 캡처 1장 · 인게임 `gamerule` 항목 없음).
> - **재포장 · Release `v12.5` 자산 22 → 24개** — `PaperMC_PC_AllInOne_v12.5.zip` **2,253,654 B** `a01719b9…6591`(87개) · `PaperMC_Linux_AllInOne_v12.5.zip` **2,245,248 B** `7b8cbd93…6c8f`(70개 · `.bat` 제외 유지) · `crossplay-server-pack.zip` **2,256,442 B** `e413d5df…b86f`(87개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,761,025 B** `f91893ae…89df`(81개 · 공유 69/69 바이트 동일 · APK v12.5.2) · `PaperMC_Remote_Standalone_v12.5.zip` **10,122,596 B** `486bba94…47ef`(APK v12.5.2). 기존 `v12.3` 18자산 무변경. 검증: `tsc --noEmit` 0 · `vite build` 성공 · `test_bat_safety.py` 7/7 · `verify_linux_pack.py` 389 PASS / 0 FAIL · `pyflakes` 0 · 모드 변환기·커맨드 어시스턴트 테스트 55/55 · 비로그인 GET 24/24 HTTP 200 + 크기·SHA-256 일치.
> - **🛠️ 리눅스·윈도우 감사 수정 (H-1~H-4 · M-1~M-4 · 저위험 정리)** — `tools/safe_updater.py` 허용 목록에 `command_assistant.py` 추가(H-1) · `velocity_dual_server/*` 스크립트·`tools/*.py`·`VELOCITY_*`·`*.template` 허용 + `forwarding.secret`·`velocity.toml`·`server.properties`·`eula.txt`·`proxy/plugins/*/config.yml`·`user_jvm_args.txt` 보호(H-4) · 신규 파일 권한 ZIP `external_attr` 0644/0755(M-7) · 롤백 시 비게 된 자동 생성 폴더 정리 · `update_pack.sh` 모든 하위 `.sh` 0755 보정(H-4) · Linux 전용 **`command_block_ai.sh`** 래퍼 추가(H-2) · `LINUX_QUICKSTART.txt` 「🔇 서버가 시끄울 때? — 2가지」 절(H-3) · 파일 수 70개(공용 61 + Linux 9)·`.sh` 11개·chmod 안내·Java 25 병기(M-6·M-8·L-2) · `tools/adaptive_tuner.py` 로컬 LLM 자동 감지 `/api/ps→/api/tags→/v1/models`(M-1) · `base_url` https/로컬 http 검증(M-2, `mobile_bridge.py` 400 `AI_BASE_URL_REJECTED`) · `mod_converter.py`·`adaptive_tuner.py` 3xx 리다이렉트 시 키 헤더 유출 차단(M-3) · `command_assistant.py` `밤→낮`/`낮→밤`/`밤 -> 낮` 인식(M-4) · Claude `max_tokens` 유지(L-3) · DeepSeek `thinking disabled`(L-4) · `server/logs/latest.log` 경로(L-10) · 토글 단독 실행 도움말 생략(L-9) · `start_server.sh` `local_ip()` 폴백(M-11) · UA `12.5-Linux`(L-1) · 검증: `pyflakes` 0 · `verify_linux_pack.py` **389 PASS / 0 FAIL / SKIP 1** · AI 감사(mock) **77/77** · v12.3→v12.5 업데이트 실증 30/30 · `test_command_assistant.py` 37 passed(+65 subtests) · `test_mod_converter_v2.py` 18 passed · `test_safe_updater.py` 37 passed(+8 subtests) · `test_adaptive_tuner.py` 105 passed · `test_bat_safety.py` 7/7.

> 📦 **리모컨만 / 모드 변환기만 따로 받고 싶을 때 (단독 배포 2종, v12.5 신규)** — 둘 다 통합 패키지(`PaperMC_PC_AllInOne_v12.5.zip`)에 이미 들어 있으니, 통합 패키지를 받았다면 필요 없습니다.
> - **리모컨 단독** → **`PaperMC_Remote_Standalone_v12.5.zip`** (9.7 MB · 13개 파일) — 휴대폰 앱 v12.5.2 APK(5탭 · 커맨드 자동 생성 · 349/349) + Rust 브리지 3종 + Python/블루투스 브리지 + 웹 화면(PWA) + 실행 `.bat` 2개 + `리모컨_단독_설치및사용법.txt`. 서버 본체·모드 변환기·대시보드 없음.
> - **모드 변환기 단독** → **`ModConverterPlugin_Standalone_v12.5.zip`** (2.6 MB · 3개 파일) — `ModConverterPlugin-1.0.0.jar` + 소스 ZIP + 단독판 `ModConverterPlugin_설치및사용법.txt`. 리모컨·서버 도구 없음. `plugins/` 폴더에 JAR만 넣으면 파이썬 없이 `/modconvert` 사용.
> - 리모컨과 모드 변환기는 서로 독립적이라 원하는 것만 단독으로 받아 쓸 수 있습니다. 자세한 선택 안내: <https://khk229241-art.github.io/crossplay-forge/guides/security-and-guide.html#standalone-downloads>

> ⚖️ **2026-12-24 v12.5 — 웹·.bat·설명서에 「모드 vs 모바일(베드락): 되는 것 / 안 되는 것」 명시 · ZIP 4종 재포장**
> - **웹** — 공용 접이식 버튼 `모드 vs 모바일(베드락): 되는 것 / 안 되는 것 보기`(`src/components/CrossplayLimitsToggle.tsx` · 기본 접힘 · 44px+)를 「🧩 모드+플러그인」 탭과 `서버 빌더` 하단에 배치. **O 되는 것** = 서버 플러그인(홈/TP · 경제/상점 · TAB · 권한 · 미니게임 · 스킬/퀘스트/보스) · 커스텀 텍스처/이름/효과(`CustomModelData` + 베드락 리소스팩) · 모바일 UI 메뉴(Floodgate `Form`) · 순정 PaperMC + Geyser/Floodgate. **X 안 되는 것** = 클라이언트 전용 Java 모드(새 3D 블록/엔티티 · 복잡한 애니메이션 · 셰이더 · 엔진 개조) · 남의 컴파일/난독화 `.jar` 자동 재빌드/완벽 이식. **추천** = 모드 없이 `PaperMC 단독`.
> - **`.bat`** — 시작 배너에 `[INFO]` / `[LIMIT]` / `[TIP]` 3줄(순수 ASCII + CRLF 유지 · `test_bat_safety_v125.py` 7/7).
> - **설명서** — `3줄_빠른시작.txt` 2줄 · `1순위 설명서.txt` [12] 신규(**107,767 B** `9101facb…6105` · 1,376줄).
> - **재포장 · 자산 18개 갱신** — `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a1…4bf3`(83개) · `PaperMC_Linux_AllInOne_v12.5.zip` **2,181,924 B** `f2e0fa8e…15df`(66개) · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d7…b8a6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786…11c0`(77개) · `guide_1st_ko.txt` **107,767 B** `9101facb…6105`. 기존 `v12.3` Release 18자산은 무변경.

> 🚫 **2026-12-24 v12.5 — 비속어·은어·OH비·가족결합(패드립) 필터 v2 (웹 · PC 뷰어 · 대시보드 3중 패리티) · 링크 이름(초대 주소) 차단**
> - **필터 v2** — 비속어·은어·혐오·가족 지칭/패드립·성적 표현 사전 확장 + 우회 표기(초성/자모 · 두벌식 영문 타자 · leet · 한영/숫자/시각 결합 `OH비`·`OH미`·`0H미`·`ae비` → 애) 차단. 서버 이름·MOTD(소개 문구)에 더해 **링크 이름(초대 주소·도메인)** 까지 검사하며, 모바일 초대는 경고 후 복사·공유·딥링크·QR 생성을 막습니다. 안내 문구: `부적절한 표현(비속어·은어·혐오·가족 지칭/패드립 및 우회 결합 표현)은 서버 이름·소개 문구·링크 이름에 사용할 수 없습니다.`
> - **가이드 4곳 일치 · 재포장** — `PaperMC_AutoServer_Guide.html` · `주제별 정리.html` · `public/guides/auto-server-guide.html` · `public/guides/topic-guide.html` 문구 갱신 · `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a1…4bf3` · `PaperMC_Linux_AllInOne_v12.5.zip` **2,181,924 B** `f2e0fa8e…15df` · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d7…b8a6` · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786…11c0` · `guide_by_topic_ko.html` **1,268,960 B** `19ac912e…6b42` · 테스트 3종 **581/581 · 110/110**.

> ⭐ **2026-12-24 v12.5 — 「🧩 모드+플러그인」 전용 탭(기본 Velocity 2서버) · ⭐ 가장 추천 풀 패키지 배지 · 전체 v12.5 통일 · APK v12.5(versionCode 4)**
> - **새 탭 「🧩 모드+플러그인」 (`src/components/DualServerTab.tsx` 신규 · `src/components/engineStore.tsx` 신규)** — 상단 탭이 **10개(`X / 10`)**가 되었고 `서버 빌더` 바로 옆에 배치. **기본 엔진은 Velocity 2서버(mods + plugins 둘 다 사용)** 이며 `PaperMC 단독` · `NeoForge 26.3 단독` 으로 바꿀 수 있습니다. RAM 프로필 빠른 선택(자동 감지 · 16GB 게임 병행 · 16GB 서버 전용 · 저사양 · 고사양) · MC 버전과 ViaProxy 자동 브리지 상태 · 포트·명령어(`25565/TCP` · `19132/TCP+UDP` · `127.0.0.1:25566/25567` · `/server mods` ↔ `/server lobby`) · Windows/Linux 빠른 다운로드 · 상세 설명은 `자세한 설명 보기` 기본 접힘(44px+ · 390px 가로 넘침 0).
> - **상태 공유 (`engineStore.tsx` React Context)** — 엔진·RAM 프로필 상태를 `서버 빌더`의 `NeoForgeVelocityCard` 와 같은 소스로 공유합니다(한쪽에서 바꾸면 다른 쪽에 즉시 반영 · 중복 state 없음). 서버 빌더 엔진 카드 기본값도 Velocity 2서버로 맞췄습니다.
> - **⭐ 가장 추천 배지** — `ReleaseDownload.tsx` OS별 통합 패키지 카드(🪟 Windows용 / 🐧 Linux용) + 통합 자산 행 · `DownloadFlowModal.tsx` 1단계 풀 패키지 버튼 2종 · `DownloadModeGuide.tsx` 기본 설치 통합 ZIP 카드 · `DualServerTab.tsx` 빠른 다운로드에 **⭐ 가장 추천** 배지를 표시합니다(맞춤 설정 ZIP보다 먼저 보임).
> - **전체 v12.5 버전 통일** — `releaseInfo.ts`(Release URL · 다운로드 URL · 파일명 `*_v12.5.*`) · `index.html` · `metadata.json` · `package.json`(`12.5.0`) · `QuickStart` · HTML 가이드 · `.txt` 설명서 · `server-pack/` 스크립트 · `.github/workflows/build-exe.yml`(EXE 이름 `PaperMC_PC_Server_v12.5.exe`) · `src/` UI 문구. 기존 Release `v12.3` 는 그대로 보존합니다.
> - **PaperMC_Remote_v12.5.apk** — versionCode `4` · versionName `12.5` · **9,566,052 B** · SHA-256 `d369970ddad17b80462c8f11fb887b855fd8d704af5f6b3e20c3111eb1786e20` · 214/214 · 같은 v2 서명이라 덮어 설치 가능 · 소스 ZIP `papermc-remote-android-v12.5.zip` **247,756 B** `e166bb31…9a5f`.
> - **`tools/safe_updater.py` 기본 태그 `latest`** — 앞으로의 새 Release 를 자동으로 따라갑니다(특정 태그는 `--tag v12.5`). ⚠️ 이미 v12.3 서버 팩을 받은 분은 v12.3 안에 들어 있던 업데이터가 v12.3 으로 고정돼 있어 **한 번만 새 v12.5 패키지를 직접 받아** 덮어쓰면 그다음부터 latest 로 이어집니다.
> - **재포장 · Release `v12.5` 자산 18개** — ZIP 4종 + 단독 ZIP 2종 + APK + JAR/소스 + 설명서 7종 + Rust 브리지 3종(기존 `v12.3` Release 는 삭제·덮어쓰기 없음).

> 🌐 **2026-12-24 v12.5 추가 — 모든 마크 버전(1.8.8~26.3+) 열기 · 버전 직접 입력 · 권장 Java 자동 · 친구 모드 `1.21.1` ViaProxy**
> - **버전 드롭다운 50개 전체** — PaperMC 공식 Fill v3 실측 STABLE 빌드 `1.7.10`~`26.3`(26.3 · 26.2 · 26.1.2 · 1.21.11 · 1.21.10 · 1.21.8 · 1.21.7 · 1.21.6 · 1.21.4 · 1.21.3 · 1.21.1 · 1.21 · 1.20.6 · 1.20.4 · 1.20.2 · 1.20.1 · 1.20 · 1.19.x · 1.18.x · 1.17.x · 1.16.x · 1.15.x · 1.14.x · 1.13.x · 1.12.x · 1.11.2 · 1.10.2 · 1.9.4 · 1.8.8 · 1.7.10). 알파 전용(`26.4` · `26.4.1` · `26.1.1` · `1.21.5` · `1.21.9`)과 Fill v3 미등록(`1.21.2` · `1.20.3`)은 직접 입력 시 안내.
> - **버전 직접 입력** (`mc-version-custom-input` · `dual-mc-version-custom`) — `^\d+\.\d+(?:\.\d+)?$` 만 허용해 `1.21.1; rm -rf /` 같은 입력 차단. 서버 빌더 ↔ 「🧩 모드+플러그인」 탭 양방향 동기화 · 빠른 선택 `1.21.1` · `1.20.1` · `1.16.5` · `1.12.2` · `1.8.8`.
> - **권장 Java 자동** — 26.x · 1.20.5+ = **21** / 1.18~1.20.4 = 17 / 1.17 = 16 / 1.12~1.16.5 = 11(구형 모드팩 Java 8 권장) / 1.8~1.11(1.7.10 포함) = 8. `start-server.bat`/`.sh` · `모바일-접속-가이드.txt` 에도 자동 반영(순수 ASCII + CRLF 유지).
> - **버전 호환 안내** — 26.3 미만 모드 서버 = `ViaProxy + Geyser-ViaProxy` 자동 브리지 · 1.16.5 이하 = Geyser 직결 제한 → ViaProxy 필수 · TAB 6.3.0(1.20.5~1.21.4 전용 빌드) · ViaVersion 1.8~26.4 · Floodgate 26.3 미만 수동 선택 · Chunky 26.x 전용.
> - **친구가 모드 `1.21.1` 이면 (2줄)** — 웹 「🧩 모드+플러그인」 탭에서 `[1.21.1]` 선택 → "ViaProxy 자동 브리지 · 권장 Java: Java 21" 확인 → PC에서 `python neoforge_config.py --mc-version 1.21.1 --engine neoforge --out ./kit_1211` → `kit_1211/viaproxy_bridge/start_viaproxy.bat` 실행.
> - **`server-pack/tools/neoforge_config.py`** — `resolve_recommended_java()` 추가(`kit_plan.json` `recommended_java` · `java_label`), `.bat`/`.sh` Java 안내 반영, 1.8.8~26.3+ 임의 버전 허용(형식 검증), 레거시(1.12~1.16.5) Java 8 권장 · 1.16.5 이하 ViaProxy 필수 안내.
> - **재포장 · 자산 18개 갱신** — `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a1…4bf3`(83개) · `PaperMC_Linux_AllInOne_v12.5.zip` **2,181,924 B** `f2e0fa8e…15df`(66개) · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d7…b8a6` · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786…11c0`(77개 · 공유 65/65) · `guide_1st_ko.txt` **107,767 B** `9101facb…6105`(1,352줄) · `detail_guide_ko.txt` **384,995 B** `02b2c2ac…e0c3`(4,961줄). 기존 `v12.3` Release 는 그대로 보존.
> - **검증** — `tsc --noEmit` 0 (2회) · `vite build` 성공 (2회) · `test_bat_safety.py` 7/7 · `verify_linux_pack.py` 331 PASS / 0 FAIL · `test_neoforge_kit.py` 37/37 + 확장 TS 165/165 · Python 6/6 · `test_safe_updater.py` 34/34 · 로컬 Playwright 168/168 · 라이브 Playwright 168/168 · 비로그인 GET 18/18 HTTP 200 + 크기·SHA-256 일치.

> 🧩 **2026-12-23 1단계 — NeoForge 26.3 · 26.3 미만 자동 ViaProxy · Velocity 2서버(mods + plugins) · AI 반복 패리티 루프**
> - **웹 — `서버 엔진 · 듀얼 서버 선택` 카드 (`src/components/NeoForgeVelocityCard.tsx` · `ServerBuilderView.tsx` +10줄)** — 기본은 **PaperMC**(기존 흐름 100% 그대로)이고 선택 필 3개: ① `PaperMC` 기본 · 플러그인 ② `NeoForge 26.3` 모드 서버 · `mods/` ③ `Velocity 2서버` mods + plugins 동시 · RAM 자동 조절. MC 버전이 **26.3 미만**이면 `ViaProxy + Geyser-ViaProxy` 자동 브리지 안내 배너가 나타납니다. 상세 2개(`포트 격리 · 버전 매트릭스 · 메모리 자동 조절` / `AI 반복 비교(parity_score) · 클라이언트 모드 한계`)는 **`자세한 설명 보기` 뒤로 기본 접힘**. 엔진 선택은 UI 로컬 상태만 바꾸며 ZIP 생성 · EULA 가드 · 미리보기 탭은 기존 PaperMC 흐름 그대로입니다.
> - **PC 키트 (`server-pack/` 54 → 83개 파일)** — `tools/neoforge_config.py` (26.3 = `Geyser-NeoForge` + `Floodgate-NeoForge` 직접 연결 · 26.3 미만 = `ViaProxy 3.5.1` + `Geyser-ViaProxy` 브리지 자동 생성 · `transport: nethernet` · `19132/TCP+UDP` · `eula=false` 유지 · 수동 작업은 `kit_plan.json` · `STARTUP_ORDER_KO.txt` 에 명시) · `tools/parity_loop_neoforge.py` (portable ↔ `manual_required` 정직 분리 · `parity_score` 0–100% 목표 기본 90% · `TARGET_REACHED` / `MAX_ROUNDS` / `STALLED_NO_PROGRESS` · `PARITY_DIFF_REPORT.md` · API 키 마스킹) · `tools/hardware_autotune.py` (RAM/CPU 자동 감지 · Low / 16GB Gaming / 16GB Dedicated / High) · `tools/velocity_dual_server.py` · `velocity_dual_server/` (**25개 파일** — `start_velocity_all.bat` · `velocity.toml` · `forwarding.secret` 자리표시자 · `tools/apply_profile.ps1` · `VELOCITY_QUICKSTART.txt` · `VELOCITY_PINS.json` · `proxy/` · `lobby_backend/` · `mods_backend/`). 외부 공개 포트는 **25565/TCP(Java) · 19132/TCP+UDP(Bedrock NetherNet)** 뿐이고, 백엔드 **25566(Paper lobby)** · **25567(NeoForge mods)** 은 127.0.0.1 로컬 전용이며 게임 안에서 `/server lobby` ↔ `/server mods` 로 이동합니다.
> - **문서 동기화** — `server-pack/1순위 설명서.txt` [10] (1,352줄) · `README.md` · `CHANGELOG.md` · `ANTIGRAVITY_HANDOFF.md` · `PaperMC_v12.2_QuickStart.html` · `src/utils/releaseInfo.ts` · Release `v12.5` 본문.
> - **재포장 · Release `v12.5` 자산 18개** — `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a1…4bf3` (83개) · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d7…b8a6` (83개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786…11c0` (77개 · 공유 65/65) · `guide_1st_ko.txt` **107,767 B** `9101facb…6105` (1,352줄). 검증: `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공 · `test_neoforge_kit.py` **37/37** · `test_bat_safety.py` **7/7** · 로컬 Playwright **114/114** · 비로그인 GET **18/18 HTTP 200 + 크기·SHA-256 일치**.

> 🆕 **2026-12-23 최종 통합 — 경고 자동 수정(웹·BAT·APK) · `자세한 설명 보기` 접기 · 390px 헤더 정돈 · APK 214/214**
> - **웹 경고 자동 수정** — 빨간 차단/노란 성능 경고 행마다 **1-tap `자동 수정`**(그 키 1개만 즉시 수정), 맨 위 **`모든 경고 일괄 해결`**, **`🤖 AI로 모든 오류 자동 수정`**(AI 미연결 → 내장 규칙 엔진으로 즉시 전부 해결 + `AI 미연결 → 내장 규칙 엔진으로 경고 N건을 자동 해결했어요.` 안내 · AI 연결 실패 시에도 규칙 폴백). **사용자가 버튼을 직접 클릭할 때만 실행**(마운트·탭 전환·연결 상태 변경 자동 실행 0) · `최적화·절전` ↔ `🤖 AI 제어판` 즉시 미러링.
> - **`자세한 설명 보기 / 접기`** — 두 탭 모두 주요 버튼과 1줄 요약만 먼저 보이고 모드 설명·AI 연결/예산·가드레일·변경 요약(무엇을·왜)은 44px+ 토글 뒤로 접힘(기본 닫힘). `미리보기 (드라이런)` → `계획 미리보기`로 부드럽게 스크롤 + 강조 링.
> - **390px 상단 헤더(`TopBar.tsx`)** — 여백·간격을 좁혀 `서버 팩 다운로드` 마지막 글자 `드` 잘림 제거, 탭 스크롤 화살표에 `bg-white/95 backdrop-blur-sm` pill 배경.
> - **PC `adaptive_tuner.py` · `ai_autotune.bat`** — `--fix-all` · `--fix KEY` (같은 하드 가드레일 + 타임스탬프 백업 · 방화벽 `bedrock_protocols`는 수동 안내) · 메뉴 `[6] fix all warnings` · `[7] fix one warning key` 추가(순수 ASCII + CRLF 유지).
> - **새 APK 214/214** — `PaperMC_Remote_v12.5.apk` **9,566,052 B** `d369970d…6e20` (v12.5 · 경고 자동 수정 31개 테스트 추가) · `PaperMC_Remote_Standalone_v12.5.zip` **10,004,517 B** `6432cd82…6e43`.

> ♻️ **2026-12-23 최종 통합 — 안전 자동 업데이터(`update_pack.bat`) · 웹 `로그 파일(.log) 다운로드` · VRAM별 로컬 AI 프리셋(`ollama_setup_ai.bat` · `crossplay-admin`)**
> - **`server-pack/update_pack.bat` + `tools/safe_updater.py`** — 서버 폴더를 Release v12.5 ZIP 으로 안전하게 갱신하는 메뉴 런처(`[1]` 미리보기 · `[2]` 안전 업데이트 · `[3]` 롤백 · `[0]` 종료). **SHA-256 검증** 통과 전에는 아무 파일도 쓰지 않고, `world/` · `world_nether/` · `world_the_end/` · `plugins/` · `logs/` · `backups/` · `server.properties` · `ops.json` · `whitelist.json` · `banned-*.json` · `usercache.json` · `eula.txt` · `*.env` · `*.key` · `config.local.*` 는 **100% 보호**합니다. 갱신 허용: 최상위 스크립트·설명서 + 기능 `.py` 6종(`viewer.py` · `mobile_bridge.py` · `error_advisor.py` · `mod_converter.py` · `resource_pack_converter.py` · `bluetooth_bridge.py`) + `Modelfile.crossplay` + `tools/*` + `oracle_cloud/*`. 적용 전 `backups/update_YYYYMMDD_HHMMSS/` 자동 백업 · 중간 실패 시 자동 롤백 · 이미 최신이면 ZIP 을 받지 않습니다.
> - **웹 `로그 파일(.log) 다운로드`** (`src/utils/diagnosticLog.ts`) — 🤖 AI 제어판 상단 버튼(44px+ · 누를 때만 저장)이 `crossplay-diagnostic-YYYYMMDD_HHMMSS.log` 를 저장합니다. API 키(`sk-…` · `AIza…` · `gsk_…` 등) · 비밀번호 · PIN · 토큰 · `Authorization` 헤더 · URL 자격 증명은 `[REDACTED]` 로 자동 마스킹되며, 저장 직후 `"crossplay-diagnostic-….log 저장을 시작했어요 (비밀값 자동 마스킹)."` 1줄 확인이 뜹니다.
> - **`server-pack/ollama_setup_ai.bat` + `Modelfile.crossplay` + `tools/ollama_vram_helper.py`** — NVIDIA VRAM 자동 감지 → 4단계 티어(4GB/CPU · 6GB · 8GB `qwen2.5-coder:7b` 기본 추천 · 12GB+ VRAM) 메뉴 → `ollama pull` → `Modelfile.crossplay` 생성 → `ollama create crossplay-admin` → `ollama ps` 자동 진행. 서버 오류·경고 자동 수정 전용(허용 키 9개 · 엄격 JSON · world/·비밀값·방화벽 변경 금지).
> - **패키지 재포장** — `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a1…4bf3`(83개) · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d7…b8a6`(83개 + 디렉터리) · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786…11c0`(77개 · 공유 65/65 바이트 동일) · `detail_guide_ko.txt` **384,995 B** `02b2c2ac9c6c799e60190838505247a7fd500eb59bc7b82a3922b6773c0ce0c3`(4,961줄).

> 📱 **`PaperMC_Remote_v12.5.2.apk`(최신) · `PaperMC_Remote_v12.5.apk`(이전) 는 게임 접속 앱이 아닙니다.** 마인크래프트는 공식 앱으로 접속하고, 이 APK는 **폰에서 PC 서버 상태·접속자·백업을 원격으로 보고 관리하는 선택용 앱**입니다.

> ### ⚠️ Windows 11 스마트 앱 컨트롤(Smart App Control) 차단 안내 — 꼭 읽어 주세요!
>
> **왜 뜨나요?** 유료 **코드 서명 인증서(서명키/라이선스)**가 적용되지 않은 개인 배포용 `.exe`/`.bat` 파일이라, Windows 11의 **스마트 앱 컨트롤(Smart App Control)**이 "신뢰할 수 없는 앱"으로 차단할 수 있습니다. (바이러스가 아니더라도 서명이 없으면 차단됩니다.)
>
> **방법 1 — 설정에서 직접 끄기 (GUI)**
> 1. `시작` 메뉴 → **`Windows 보안`** 실행
> 2. **`앱 및 브라우저 컨트롤`** 선택
> 3. **`스마트 앱 컨트롤 설정`** → **`끄기(Off)`** 선택 → UAC 창에서 **`예`**
>
> **방법 2 — CMD(관리자 권한)로 끄기**
> ```cmd
> reg add "HKLM\SYSTEM\CurrentControlSet\Control\CI\Policy" /v VerifiedAndReputablePolicyState /t REG_DWORD /d 0 /f && CiTool.exe -r
> ```
> *(Enter 또는 재부팅으로 즉시 반영. 다시 켤 때는 `/d 0` 대신 `/d 1` 실행)*
>
> 📖 더 자세한 설명(URI 바로가기 버튼 · GUI 단계 · Defender 폴더 제외 · 되돌리기): <https://khk229241-art.github.io/crossplay-forge/guides/security-and-guide.html#smart-app-control>
>
> **꼭 확인하세요 (주의사항)**
> - `Windows 11` **2026년 4월 업데이트(KB5083769, 24H2/25H2) 및 26H2 이상**은 초기화 없이 설정에서 다시 **`켬`**으로 돌릴 수 있습니다. 그 이전 구버전 Windows 11에서는 한 번 끄면 **초기화 전까지 다시 켜기 어려울 수 있습니다.**
> - 스마트 앱 컨트롤을 꺼도 **Microsoft Defender 기본 실시간 보호는 유지**되지만, 출처를 알 수 없는 다른 파일은 주의해서 실행하세요. (단일 파일만 막힌 경우 파일 **우클릭 → 속성 → `차단 해제`** 또는 `추가 정보 → 실행`을 먼저 시도해 보세요.)

### Release `v12.5` 자산 전체 26개 파일 (실제 자산 24개 + GitHub 자동 소스 2개) — 용도 표

| # | 파일명 (Release 파일명) | 받아야 하나요? | 설명 |
| ---: | --- | :---: | --- |
| 1 | `PaperMC_PC_AllInOne_v12.5.zip` | **⭐ 가장 추천 (🪟 Windows · .bat)** | 윈도우 PC 통합 패키지 (**87개 파일**) — 풀고 **`0_여기만_누르세요_서버시작.bat` 하나만 더블클릭**하면 됩니다. 대시보드 초간단 모드 · `POST /api/apply-and-restart`(공지 → 저장 → 자동 재시작) · `1순위 설명서.txt` · `세부 설명.txt` · `bat_실행방법.txt` · `3줄_빠른시작.txt` · `주제별 정리.html` · `mod_converter.py` v2 포함 · 🆕 `command_assistant.py` · `command_block_ai.bat` |
| 2 | `PaperMC_Linux_AllInOne_v12.5.zip` | **⭐ 가장 추천 (🐧 Linux)** | 🐧 **Linux용 (.sh)** 통합 패키지 (**70개 파일** = server-pack 공용 61개 바이트 미러 + Linux 전용 9개) — `start_server.sh` · `stop_and_backup.sh` · `update_pack.sh` · `ollama_setup_ai.sh` · `ai_autotune.sh` · `firewall_linux.sh` · `command_block_ai.sh`(.sh 11개 전부 0755 · LF · `bash -n`) · `LINUX_QUICKSTART.txt` · `velocity_dual_server/start_velocity_all.sh` · `tools/apply_profile.sh` 포함 · Windows 전용 `.bat`/`.ps1` 없음 · 2,245,248 B `7b8cbd93…6c8f` |
| 3 | `CrossPlay_Extras_v12.5.zip` | **선택 (맞춤 ZIP만 받은 경우)** | 부가 기능 전용 ZIP (11.2 MB · 81개 파일 · 2026-12-25 최종 통합 갱신) — 기본 서버 팩은 빼고 딸깍 1클릭 · 최신 대시보드 · 모바일 리모컨 앱(APK) · 모드 변환기 플러그인(JAR) · 오라클 클라우드 연동 · 상세 설명서(`세부 설명.txt` · `bat_실행방법.txt` 포함)만 모음 (`부가기능_구성안내.txt` 포함). 겹치는 67개 파일은 통합 패키지와 바이트 동일 |
| 4 | `PaperMC_Remote_Standalone_v12.5.zip` | **선택 (리모컨 단독)** | 🆕 리모컨만 필요할 때 — APK v12.5.2(5탭 · 커맨드 자동 생성 · 349/349) + Rust 브리지 3종 + Python/블루투스 브리지 + 웹 화면 + 실행 `.bat` 2개 + `리모컨_단독_설치및사용법.txt` (13개 파일 · 9.5 MB). 서버·모드 변환기 없음. 통합 패키지에 이미 포함 |
| 5 | `ModConverterPlugin_Standalone_v12.5.zip` | **선택 (모드 변환기 단독)** | 🆕 모드 변환기 플러그인만 필요할 때 — `ModConverterPlugin-1.0.0.jar` + 소스 ZIP + 단독판 설치·사용법 (3개 파일 · 2.6 MB). 리모컨·서버 도구 없음. 통합 패키지에 이미 포함 |
| 6 | `PaperMC_Remote_v12.5.2.apk` | **⭐ 최신 (휴대폰)** | 안드로이드 원격 관리 앱 **v12.5.2** (versionCode 6 · 5탭 · 3단계 스마트 적응형 AI · 🆕 커맨드 블록 자동 생성 카드 · 🆕 서버 소음 도움말 · **349/349**) — 게임 접속 앱 아님 · 같은 v2 서명이라 덮어 설치 · **9,680,748 B** `461ccf5b…9942` |
| 7 | `papermc-remote-android-v12.5.2.zip` | 개발자용 | 안드로이드 앱 v12.5.2 전체 소스 ZIP (61개 항목 · Kotlin/Compose · 단위 테스트 349/349 · **293,916 B** `99f54ab5…81c6`) |
| 8 | `PaperMC_Remote_v12.5.apk` | 이전 버전 (보존) | v12.5 APK (**9,566,052 B** `d369970d…6e20` · versionCode 4 · 214/214) — 최신 v12.5.2 로 덮어 설치하면 됩니다 |
| 9 | `ModConverterPlugin-1.0.0.jar` | **선택 (서버 플러그인)** | 🆕 단독 Paper 모드 변환 플러그인 v1.0.0 (201 KB) — `plugins/` 에 넣기만 하면 `/modconvert analyze·convert·install·ai-rebuild` |
| 10 | `ModConverterPlugin_설치및사용법.txt` (`modconverter_guide_ko.txt`) | 선택 | 플러그인 설치·명령어·AI provider·한계 고지 안내 |
| 11 | `ModConverterPlugin-1.0.0-source.zip` | 개발자용 | 플러그인 전체 소스 + 빌드용 `libs/`(paper-api · adventure · examination · bungeecord-chat) + `build.sh` · `test.sh` |
| 12 | `1순위 설명서.txt` (`guide_1st_ko.txt`) | 선택 | 맨 먼저 읽는 총괄 길잡이 — 3줄 요약 · 시작 5단계 체크리스트 · [12] PC 모드 vs 모바일(베드락) — 되는 것 / 안 되는 것 · FAQ (zip 안의 `1순위 설명서.txt` 와 같은 파일) |
| 13 | `세부 설명.txt` (`detail_guide_ko.txt`) | 선택 | 🆕 초상세 백과사전급 오프라인 매뉴얼 (4,961줄 · 13챕터 · 376 KB) — zip 안의 `세부 설명.txt` 와 같은 파일 |
| 14 | `bat_실행방법.txt` (`bat_guide_ko.txt`) | 선택 | 🆕 `.bat` 실행 방법 왕초보 설명서 (33 KB · 513줄) — 압축 풀기 · SmartScreen · 차단 해제 · CMD 오류 확인 · `.bat`→`.exe` 비권장 (zip 안의 `bat_실행방법.txt` 와 같은 파일) |
| 15 | `주제별 정리.html` (`guide_by_topic_ko.html`) | 선택 | 브라우저용 상세 매뉴얼 v12.5 — 주제별 아코디언 정리 · 검색 (zip 안의 `주제별 정리.html` 과 같은 파일) |
| 16 | `휴대폰용_사용설명서.txt` (`mobile_manual_ko.txt`) | 선택 | 휴대폰(APK)용 사용 설명서 |
| 17 | `papermc-bridge-windows-x86_64.exe` | 선택 | 파이썬 설치 없이 가볍게 돌리는 Rust 브리지 단독 실행파일 (Windows) |
| 18 | `papermc-bridge-linux-x86_64` | 서버용 | 일반 리눅스(x86_64) 서버용 Rust 브리지 |
| 19 | `papermc-bridge-linux-aarch64` | 서버용 | 오라클 클라우드 ARM64 리눅스 서버용 Rust 브리지 |
| 20 | `crossplay-server-pack.zip` | 무시 | GitHub Actions가 자동 생성한 서버팩을 같은 날 갱신본으로 교체 (위 통합 zip 받으면 필요 없음 · 내용은 같은 83개 파일) |
| 21 | `CrossPlayPackPlugin-1.0.0.jar` | **선택 (옵셔널 · CrossPlayPack)** | ⚔️ 모드 없이 PC(Java)+모바일(Bedrock) 공통 기능 6종을 더하는 단독 Paper 1.21.1(Java 21) 플러그인 v1.0.0 (116 KB · 118,687 B `33c305ce…fe6d`) — `plugins/` 에 넣고 재시작 · 기능은 전부 선택식 ON/OFF(`/cpp toggle <기능> on|off` · `/cpp features`) · **통합 패키지 미포함** |
| 22 | `CrossPlayPack_Bedrock.mcpack` | **선택 (옵셔널 · CrossPlayPack)** | 베드락 리소스팩 (5.4 KB · 5,550 B `ad81976b…dcdd`) — 32×32 텍스처 3종 · manifest/UUID 2개 · `plugins/Geyser-Spigot/packs/` 에 복사. ⚠️ Bedrock 커스텀 텍스처는 Geyser custom item 매핑을 추가로 설정해야 보임(없어도 기본 외형으로 기능 동작) |
| 23 | `CrossPlayPackPlugin-1.0.0-source.zip` | 선택 (개발자용 · CrossPlayPack) | CrossPlayPack v1.0.0 전체 소스 40개 파일 (78 KB · 80,361 B `67923ced…f880`) — Java 소스 · 단위 테스트 168개 · `build.sh` · `.mcpack` 생성/검증 도구 · `README_KO.txt` · `VERIFICATION.txt` |
| 24 | `crossplaypack_readme_ko.txt` | 선택 (설명서 · CrossPlayPack) | `README_KO.txt` 설치·터치 호환 설명서 (24 KB · 24,304 B `aad4e0c0…8a76`) — 설치 4단계 · 모바일(베드락 터치) 상호작용 호환성 점검 표 · 기능 6종 토글 · Geyser 매핑 필요 여부 · 정직한 미확인 사항. 저장소 미러: `crossplaypack-plugin/README_KO.txt` |
| 25 | `Source code (zip)` | 무시 | GitHub이 자동으로 붙이는 개발자용 소스 코드 스냅샷 |
| 26 | `Source code (tar.gz)` | 무시 | GitHub이 자동으로 붙이는 개발자용 소스 코드 스냅샷 |

> 15~18번은 Release `v12.5` 태그 푸시에 반응해 저장소의 GitHub Actions가 자동으로 첨부한 파일입니다(작성자 `github-actions[bot]`).
> 19~22번(`CrossPlayPack` 4종)은 **선택(옵셔널)** 자산으로, 웹 앱 다운로드 카드의 `⚔️ 선택(옵셔널) — CrossPlayPack v1.0.0` 섹션에서 `CrossPlayPack v1.0.0 기능 6종 ON/OFF · 모바일 터치 호환 안내 보기`(기본 접힘)와 함께 내려받을 수 있습니다.
> 옛 `컴퓨터용_사용설명서.txt` (`pc_manual_ko.txt`) 자산은 삭제하고 새 `1순위 설명서.txt` (`guide_1st_ko.txt`) · `주제별 정리.html` (`guide_by_topic_ko.html`) 로 교체했습니다.

---

## 최신 릴리스 — `v12.5` (2026-12-25 최종 통합 갱신)

- Release 페이지: <https://github.com/khk229241-art/crossplay-forge/releases/tag/v12.5>
- 제목: `PaperMC Crossplay v12.5 (PC + mod_converter v12.5.1 · v2 + ModConverterPlugin v1.0.0 + Mobile APK 12.5.2)`
- GitHub Pages 라이브 사이트: <https://khk229241-art.github.io/crossplay-forge/> (HTTP 200 확인 · `main` 푸시 시 자동 배포)
- 🆕 **웹 앱 v12.5** — 「🧩 모드+플러그인」 전용 탭(상단 10개 탭 · 기본 **Velocity 2서버** · 서버 빌더와 상태 공유) · 다운로드 카드·모달·안내·모드+플러그인 탭에 **⭐ 가장 추천** 풀 패키지 배지
  - 빠른 시작 페이지(단일 HTML): <https://khk229241-art.github.io/crossplay-forge/PaperMC_v12.2_QuickStart.html>
  - 주제별 정리 HTML 뷰어: <https://khk229241-art.github.io/crossplay-forge/guides/topic-guide.html>
  - 자동 서버 가이드 HTML 뷰어: <https://khk229241-art.github.io/crossplay-forge/guides/auto-server-guide.html>
    (ASCII 파일명 — GitHub에서 코드로 보이지 않고 웹 화면으로 바로 열립니다. ☰ 메뉴 포함)
    (파일명은 Pages 배포 워크플로가 그 이름을 복사하므로 유지하고, 내용은 v12.5 기준으로 갱신했습니다)
  - 보안·바로가기·주제별 가이드 HTML 뷰어: <https://khk229241-art.github.io/crossplay-forge/guides/security-and-guide.html>
    (Windows 보안 설정 바로가기 URI 버튼 · SmartScreen/스마트 앱 컨트롤/Defender 안전 대응 · `.bat`→`.exe` 3가지 · Bedrock 도전과제 원리 · 실시간 적용 vs 재시작 비교표 · 단독 배포 2종 선택 · 프로필/프리셋 4종)

### 직접 첨부한 핵심 자산 24개

| 자산 (Release 파일명) | 표시 이름 | 크기 | SHA-256 | 다운로드 |
| --- | --- | ---: | --- | --- |
| `PaperMC_PC_AllInOne_v12.5.zip` | 🪟 Windows용 (.bat) PC 통합 패키지 (87개 파일 · 딸깍 1클릭 · 커맨드 블록 AI · 모드 변환기 v2 · 세부 설명 · bat_실행방법) | 2,253,654 B (약 2,191 KB) | `a01719b9e0624fa9386998c14b34eebc5db56a43b2fe39ed69091720e4446591` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/PaperMC_PC_AllInOne_v12.5.zip) |
| `PaperMC_Linux_AllInOne_v12.5.zip` | 🐧 Linux용 (.sh) 통합 패키지 (70개 파일 · 공용 61 미러 + Linux 전용 9 · `.sh` 11개 0755 · NeoForge/ViaProxy/Velocity 키트 포함, Windows 전용 `.bat`/`.ps1` 없음) | 2,245,248 B (약 2,181 KB) | `7b8cbd93eeec7794a5428bfcd3ea28b977110fe16a8ceb8df386ad3a80b16c8f` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/PaperMC_Linux_AllInOne_v12.5.zip) |
| `CrossPlay_Extras_v12.5.zip` | 부가 기능 전용 ZIP (맞춤 ZIP만 받은 경우 · 81개 파일 · APK v12.5.2 · command_assistant.py · command_block_ai.bat · mod_converter.py v2) | 11,761,025 B (약 11.2 MB) | `f91893ae6da2401e42ae13090c94a1d90481e3cbab9ac6d152de4e38823289df` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/CrossPlay_Extras_v12.5.zip) |
| `PaperMC_Remote_Standalone_v12.5.zip` | 리모컨 단독 (APK v12.5.2 5탭 · 커맨드 자동 생성 · 브리지 · 사용법, 13개 파일) | 10,122,596 B (약 9.7 MB) | `486bba945543d77cdbe23af93722b87c91b170e95bfb82cb405673e7c2b647ef` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/PaperMC_Remote_Standalone_v12.5.zip) |
| `ModConverterPlugin_Standalone_v12.5.zip` | 모드 변환기 단독 (JAR + 소스 + 단독판 사용법, 3개 파일) | 2,722,940 B (약 2.6 MB) | `ab03962124f09d2f5366c6bca3e605e21fd9d41fa65066fed5dc709b08f04884` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/ModConverterPlugin_Standalone_v12.5.zip) |
| `PaperMC_Remote_v12.5.2.apk` | ⭐ 최신 안드로이드 리모컨 앱 v12.5.2 (versionCode 6 · 5탭 + 커맨드 블록 자동 생성 카드 + 서버 소음 도움말 + 3단계 스마트 적응형 AI · **349/349**) | 9,680,748 B (약 9.2 MB) | `461ccf5bbe0d43a0bfbb7dcbc5d5d7aeaa7471b242a9d40c8479be411e2d9942` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/PaperMC_Remote_v12.5.2.apk) |
| `papermc-remote-android-v12.5.2.zip` | 안드로이드 앱 v12.5.2 전체 소스 ZIP (61개 항목 · 테스트 349/349) | 293,916 B (약 278 KB) | `99f54ab5f46c14c86897292e15867072f5f43112517191ef21301224788b81c6` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/papermc-remote-android-v12.5.2.zip) |
| `PaperMC_Remote_v12.5.apk` | 이전 버전 보존 (v12.5 · versionCode 4 · 214/214) | 9,566,052 B (약 9.1 MB) | `d369970ddad17b80462c8f11fb887b855fd8d704af5f6b3e20c3111eb1786e20` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/PaperMC_Remote_v12.5.apk) |
| `ModConverterPlugin-1.0.0.jar` | 단독 모드 변환 플러그인 v1.0.0 | 205,893 B (약 201 KB) | `7eb38d01d4bafbd6db22eb1d3a937d139cca5f86714be96ddffe766a6a7694e8` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/ModConverterPlugin-1.0.0.jar) |
| `modconverter_guide_ko.txt` | ModConverterPlugin_설치및사용법.txt | 41,161 B (약 40 KB) | `2b9d65ca2e2a886e1176aaa58f80b622522069540f1de012cb8a3776ee7b8033` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/modconverter_guide_ko.txt) |
| `ModConverterPlugin-1.0.0-source.zip` | 플러그인 전체 소스 + libs | 2,511,856 B (약 2.4 MB) | `a50014b14b32954da1085240f175c0a1289ff501de325dc43ab3483794d3c0c6` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/ModConverterPlugin-1.0.0-source.zip) |
| `guide_1st_ko.txt` | 1순위 설명서.txt | 107,767 B (약 105 KB) | `9101facb3705762484a1829b64791715d659888e3e16297c14ef931ec5a46105` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/guide_1st_ko.txt) |
| `detail_guide_ko.txt` | 🆕 세부 설명.txt (4,961줄) | 384,995 B (약 376 KB) | `02b2c2ac9c6c799e60190838505247a7fd500eb59bc7b82a3922b6773c0ce0c3` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/detail_guide_ko.txt) |
| `bat_guide_ko.txt` | 🆕 bat_실행방법.txt | 33,617 B (약 33 KB) | `a13e1d4a60c358420863ccf4d2f4718c3bd116d046aa5a666420bb6728b39494` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/bat_guide_ko.txt) |
| `guide_by_topic_ko.html` | 주제별 정리.html | 1,268,960 B (약 1.2 MB) | `19ac912ea69462a109713b9a43135bbfe5506622fe38958f3cc4ff57583c6b42` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/guide_by_topic_ko.html) |
| `mobile_manual_ko.txt` | 휴대폰용_사용설명서.txt | 8,958 B (약 8.7 KB) | `bb966c23349fd111a402192a6f3016ca42e1e5b306b1a08c070df7d46150f998` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/mobile_manual_ko.txt) |
| `CrossPlayPackPlugin-1.0.0.jar` | ⚔️ 선택 — CrossPlayPackPlugin v1.0.0 (Paper 1.21.1 · Java 21 · 선택식 기능 6종 ON/OFF) | 118,687 B (약 116 KB) | `33c305ce1b6ca5dae2c52ecd642fd561a73b159fda5220bf4fffd1109483fe6d` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/CrossPlayPackPlugin-1.0.0.jar) |
| `CrossPlayPack_Bedrock.mcpack` | ⚔️ 선택 — 베드락 리소스팩 (텍스처 3종 · 매핑 없어도 기능 동작) | 5,550 B (약 5.4 KB) | `ad81976bb3c443af72b25cff63037559290f6d013b0584626576da773f61dcdd` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/CrossPlayPack_Bedrock.mcpack) |
| `CrossPlayPackPlugin-1.0.0-source.zip` | ⚔️ 선택 — CrossPlayPackPlugin 전체 소스 (40개 파일 · 테스트 168개) | 80,361 B (약 78 KB) | `67923ced39f17de0c9256357bdfabdc6e004043f3c725fbe3a2bdc10793ef880` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/CrossPlayPackPlugin-1.0.0-source.zip) |
| `crossplaypack_readme_ko.txt` | ⚔️ 선택 — README_KO.txt (설치 · 모바일 터치 호환 설명서) | 24,304 B (약 24 KB) | `aad4e0c0da58f54baeb200a91767f1e48ef42f827f3512abf0df5fe1f45e8a76` | [다운로드](https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5/crossplaypack_readme_ko.txt) |

> GitHub Release 자산 파일명은 한글을 `_` 로 치환해 ASCII 파일명(`guide_1st_ko.txt`, `detail_guide_ko.txt`,
> `bat_guide_ko.txt`, `guide_by_topic_ko.html`, `modconverter_guide_ko.txt`, `mobile_manual_ko.txt`)으로 올라갔습니다.
> 표시 이름(label)은 각각 `1순위 설명서.txt`, `세부 설명.txt`, `bat_실행방법.txt`, `주제별 정리.html`,
> `ModConverterPlugin_설치및사용법.txt`, `휴대폰용_사용설명서.txt` 와 같습니다. 링크는 위 ASCII 파일명을 그대로 사용해야 깨지지 않습니다.
>
> 참고: `guide_1st_ko.txt` · `detail_guide_ko.txt` · `bat_guide_ko.txt` · `guide_by_topic_ko.html` 은 새 PC 통합 패키지 zip 안의 `1순위 설명서.txt` · `세부 설명.txt` · `bat_실행방법.txt` · `주제별 정리.html` 과 **바이트 단위로 같은 파일**입니다.
> `mobile_manual_ko.txt` 는 v12.2 릴리스와 같은 파일입니다.

### GitHub Actions가 자동 첨부한 자산 4개

| 자산 (Release 파일명) | 크기 | SHA-256 | 용도 |
| --- | ---: | --- | --- |
| `papermc-bridge-windows-x86_64.exe` | 396,288 B | `83b5b2916354fc383ed12ac2d59279ac5fb29ef93f586b66678cc7882ea06d79` | Rust 휴대폰 리모컨 브리지 — Windows x86_64 단독 실행 파일 |
| `papermc-bridge-linux-x86_64` | 572,128 B | `dfc62ebf21ecbc70778585a7df28f132ab333d393a40e86c92bb1f1c04b1c866` | Rust 브리지 — Linux x86_64 |
| `papermc-bridge-linux-aarch64` | 594,912 B | `94ee08722ab5ee950522fe73778eedcb8d86fecd59dc9e8a182baf4079ad21d0` | Rust 브리지 — Linux ARM64 (오라클 클라우드 Always Free) |
| `crossplay-server-pack.zip` | 2,256,442 B | `e413d5df016c2cd2e2904bcd733cbd0dbe0f22513517e212665f49f13418b86f` | `server-pack/` 폴더 zip (갱신) — 위 통합 zip과 **같은 87개 파일** + 디렉터리 엔트리 23개(내용 동일, 압축 껍데기만 다름) |

### 🧩 부가 기능 전용 ZIP — `CrossPlay_Extras_v12.5.zip` (2026-12-25 최종 통합 갱신: 딸깍 1클릭 · 세부 설명 · bat_실행방법 · 커맨드 블록 AI · mod_converter v2 포함 81개 파일)

웹 앱에서 **맞춤 설정 ZIP**(기본 서버 설정 + 자동 다운로더)만 받은 분들을 위해, 기본 서버 팩(`start_server.ps1` · `start-server.bat` · `server.properties` 등)은 빼고 **딸깍 1클릭 · 최신 대시보드 · 모바일 리모컨 앱(APK) · 모드 변환기 플러그인(JAR) · 오라클 클라우드 연동 · 상세 설명서**만 따로 모은 81개 파일짜리 추가 패키지입니다.

- **크기 · SHA-256** — 11,761,025 B (약 11.2 MB) · `f91893ae6da2401e42ae13090c94a1d90481e3cbab9ac6d152de4e38823289df`
- **구성 (81개 파일)** — 🆕 `PaperMC_Remote_v12.5.2.apk` · 🆕 `command_assistant.py` · 🆕 `command_block_ai.bat` · `mod_converter.py` v2 · 딸깍 1클릭 `0_여기만_누르세요_서버시작.bat` · `0_여기만_누르세요_종료및백업.bat` · `1_대시보드_열기.bat` · `3줄_빠른시작.txt` · `tools/oneclick_ctl.ps1` · 🆕 `ai_autotune.bat` · `tools/adaptive_tuner.py` · `세부 설명.txt` · 🆕 `bat_실행방법.txt` · `sandbox_builder/sandbox_builder.py` · `sandbox_builder/사용법_왕초보.txt` · `sandbox_builder/paper_bridge/` 샘플(로컬 javac 자동 빌드·AI 재수정 러너) · `부가기능_구성안내.txt` · `1순위 설명서.txt` · `주제별 정리.html` · `PaperMC_AutoServer_Guide.html` · `필수_준비물_및_유의점_가이드.txt` · `ModConverterPlugin_설치및사용법.txt` · `viewer.py`(딸깍 패치 최신) · `dashboard.html`(초간단 모드 최신) · `error_advisor.py` · `PaperMC_Remote_v12.5.apk` · `mobile_bridge.py` · `mobile_app.html` · `bluetooth_bridge.py` · `mod_converter.py` · `PC모드_베드락변환_분석기.bat` · `resource_pack_converter.py` · `리소스팩_자동변환.bat` · `ModConverterPlugin-1.0.0.jar` · `oracle_cloud/`(3개) · `가이드열기.bat` · `설명서_바로열기.bat` · `모바일앱_실행.bat` · `자동진단_실행.bat` · `블루투스_실행.bat`
- **사용법** — ① 맞춤 설정 ZIP(`<서버이름>-crossplay-pack.zip`)의 압축을 푼 폴더에 ② 이 ZIP을 같은 폴더로 풀면(겹치는 파일 덮어쓰기) 통합 패키지와 같은 상태가 됩니다. `PaperMC_PC_AllInOne_v12.5.zip` 을 이미 받았다면 필요 없습니다.
- **바이트 동일** — 이 ZIP 안의 파일 중 통합 패키지(`PaperMC_PC_AllInOne_v12.5.zip`)와 공유하는 67개는 전부 바이트 단위로 같습니다(viewer.py · dashboard.html · 딸깍 bat 3종 · `3줄_빠른시작.txt` · `tools/oneclick_ctl.ps1` · `세부 설명.txt` · `bat_실행방법.txt` 포함. APK · JAR · 플러그인 설명서는 Release 자산과 동일).

### 🧩 새로 추가된 단독 플러그인 — `ModConverterPlugin-1.0.0.jar`

PC 통합 패키지의 파이썬 변환기(`mod_converter.py` v12.5)를 **서버에 jar 하나만 넣어 쓰는 Paper 플러그인**으로 옮긴 단독 배포본입니다.

- **설치** — `plugins/ModConverterPlugin-1.0.0.jar` 를 넣고 서버 재시작 (Paper 1.20.4 ~ 1.21.x · Java 17+ · 외부 라이브러리 0개 · Python 불필요)
- **명령어** — `/modconvert` (별칭 `/mc`, 권한 `modconverter.admin` 기본 `op`)
  - `list` · `analyze <파일.jar>` · `convert <파일.jar>` · `install <모드ID>` · `ai-rebuild <파일.jar> [provider] [model]` · `status` · `help`
  - 입력: `plugins/ModConverter/input/` → 출력: `plugins/ModConverter/output/<modId>/` (`호환성_리포트.txt` · `<mod>_rp.zip` · `<mod>_bp.zip` · `geyser_mappings/`)
- **안전장치** — zip-bomb 상한(엔트리 15,000 · 단일 64 MB · 누적 256 MB · 압축률 100x) · 경로 탈출 차단 · Geyser `config.yml` 무변경 · `install` 시 기존 파일 `.bak` 백업
- **AI 초안** — `gemini` · `deepseek` · `openai` · `ollama` · `lmstudio` · `auto`. API 키는 환경 변수(`GEMINI_API_KEY` · `DEEPSEEK_API_KEY` · `OPENAI_API_KEY`)에서만 읽고 `config.yml`·로그·초안에 저장하지 않습니다
- **정직한 한계** — Java 바이트코드(`*.class`) · Mixin · 커스텀 AI/GUI/월드젠/셰이더는 Bedrock으로 자동 실행·완벽 변환하지 않습니다. 자산 추출·레시피 초안·Geyser v2 매핑·한국어 호환성 리포트까지만 제공합니다
- **소스** — 저장소 `modconverter-plugin/` (Java 22개 파일 + `plugin.yml` · `config.yml` · `build.sh` · `test.sh` · `README.md`). `build/` 와 `libs/` 는 git에 커밋하지 않으며, 컴파일용 `libs/*.jar` 는 Release 의 `ModConverterPlugin-1.0.0-source.zip` 에 들어 있습니다

### ⚔️ 선택(옵셔널) 신규 — `CrossPlayPackPlugin-1.0.0.jar` + `CrossPlayPack_Bedrock.mcpack` (2026-12-24)

모드 없이 **PC(Java)와 모바일(Bedrock) 양쪽에서 똑같이 쓰는 기능 6종**을 더하는 단독 Paper `1.21.1`(Java 21) 플러그인입니다. 통합 패키지(ZIP)에는 들어 있지 않으며, 웹 앱 다운로드 카드의 `⚔️ 선택(옵셔널) — CrossPlayPack v1.0.0` 섹션에서 4개 자산을 각각 받을 수 있습니다.

- **설치** — `CrossPlayPackPlugin-1.0.0.jar` → 서버 `plugins/` 폴더에 넣고 재시작(Paper 1.21.1 · Java 21 · 외부 의존성 없음, Floodgate/Geyser는 선택 softdepend) · `CrossPlayPack_Bedrock.mcpack` → `plugins/Geyser-Spigot/packs/` 에 복사 후 서버 재시작(또는 `/geyser reload`)
- **기능 6종 — 전부 선택식 ON/OFF(기본 전부 ON)** — `config.yml` 의 `features:` 에서 편집 후 `/cpp reload`, 또는 OP가 게임 안에서 `/cpp toggle <기능> on|off`(저장 + 즉시 반영) · `/cpp features` 로 현재 ON/OFF 확인
  - `custom-items` — 커스텀 무기 3종(번개 검 · 질풍 단검 · 치유 지팡이) + `/cpp give <thunder|gale|heal> [플레이어] [수량]`
  - `teleport` — `/sethome` · `/home` · `/delhome` · `/spawn` · `/tpa` · `/tpaccept` · `/tpdeny` (요청 60초 만료)
  - `economy-shop` — `/wallet`(별칭 `/돈`, `/money`) · `/pay` · `/shop` (오버플로·음수·상한·일일 한도 방어)
  - `mobile-menu` — `/menu` (PC=인벤토리 GUI · Bedrock=Floodgate `SimpleForm` 우선 → 실패 시 단일 탭 GUI → 채팅 버튼 폴백)
  - `quests` — `/quest` 일일 퀘스트 3종(hunter · artisan · slayer)
  - `boss` — `/boss spawn zombie|skeleton` 미니 보스 + `BossBar` 체력 · 참여자 코인 보상
- **모바일(베드락 터치) 호환** — Shift+클릭 · 우클릭 · F키 · Q키 · 숫자키 · 더블클릭 · 드래그가 필요 없습니다.
  - 상점 `/shop` — 상단 `[구매]`/`[판매]` 탭 버튼을 1탭해 모드 전환 → 상품을 1탭(단일 탭 상점 · Shift/우클릭 구분 없음)
  - 스킬 — 길게 누르기/사용 + 터치 폴백 `/cpp use` · `/menu` 의 「손에 든 무기 스킬 발동」 버튼 · 쿨다운·안내는 `ActionBar` + 소리/파티클
  - 이동 — `/tpa` 를 인자 없이 치면 「친구에게 이동(TPA)」 선택 화면(온라인 플레이어 1탭) · Floodgate 접두사 `.닉네임` 은 접두사 없이도 매칭(대소문자 무시 · 부분 일치 안 함)
- **Geyser 커스텀 아이템 매핑은 선택** — Bedrock에서 `CustomModelData` 12001~12003 아이템이 커스텀 텍스처로 보이려면 Geyser의 custom item 매핑(Java `CustomModelData` ↔ Bedrock item identifier)을 Geyser 버전에 맞게 추가로 설정해야 합니다. 매핑이 없어도 기본 외형으로 기능은 그대로 동작합니다.
- **정직한 미확인** — 실제 PC·모바일 클라이언트 접속 인게임 플레이(아이템 지급·타격·상점 탭·GUI·퀘스트·보스) · Floodgate `SimpleForm` 실제 표시/콜백 · Geyser `packs/` 텍스처 로딩 · `BossBar` 의 Bedrock 표시는 이 환경에서 검증하지 못했습니다(확인 범위: JDK 21 · Paper API 1.21.1 컴파일, 단위 테스트 168/168, Paper 1.21.1 build 133 콘솔 기동 2회 · `config.yml` 저장/재시작 유지, `.mcpack` ZIP/JSON/UUID/PNG 검증).
- **자산 4종** — `CrossPlayPackPlugin-1.0.0.jar` **118,687 B** `33c305ce…fe6d` · `CrossPlayPack_Bedrock.mcpack` **5,550 B** `ad81976b…dcdd` · `CrossPlayPackPlugin-1.0.0-source.zip` **80,361 B** `67923ced…f880` (40개 파일) · `crossplaypack_readme_ko.txt` **24,304 B** `aad4e0c0…8a76` (저장소 미러 `crossplaypack-plugin/README_KO.txt`)

---

## v12.5 핵심 변경 · 수정 사항

### ⚔️ 2026-12-24 v12.5 — 선택(옵셔널) CrossPlayPack v1.0.0 배포 · Release `v12.5` 자산 18 → 22개 · 웹 선택 다운로드(기본 접힘 안내)

- **Release `v12.5` 자산 4종 추가(18 → 22개)** — `CrossPlayPackPlugin-1.0.0.jar` **118,687 B** `33c305ce…fe6d` · `CrossPlayPack_Bedrock.mcpack` **5,550 B** `ad81976b…dcdd` · `CrossPlayPackPlugin-1.0.0-source.zip` **80,361 B** `67923ced…f880` · `crossplaypack_readme_ko.txt` **24,304 B** `aad4e0c0…8a76` (`README_KO.txt`). 기존 `v12.3` Release 18자산은 무변경 · 기존 `v12.5` 18자산도 그대로.
- **웹 — 선택(옵셔널) 섹션 (`src/components/ReleaseDownload.tsx` · `src/utils/releaseInfo.ts`)** — `⚔️ 선택(옵셔널) — CrossPlayPack v1.0.0` 카드 4장(직링크 · 실측 크기 · SHA-256) + 기본 접힘 토글 `CrossPlayPack v1.0.0 기능 6종 ON/OFF · 모바일 터치 호환 안내 보기`(44px+ · `aria-expanded` · `aria-controls=\"release-cpp-detail-toggle-panel\"` · `CollapsePanel`). 안내 내용: 기능 6종 토글 키(`custom-items` · `teleport` · `economy-shop` · `mobile-menu` · `quests` · `boss`) · `/cpp toggle` · `/cpp features` · 단일 탭 상점 · `/cpp use` · `.닉네임` 매칭 · Geyser 커스텀 아이템 매핑 필요 여부 · 실게임 미확인. `⭐ 가장 추천` 풀 패키지 배지 · `X / 10` 탭 카운터 · `모드+플러그인` 탭 기본 `Velocity 2서버` · `미지원·알파` / `모드 vs 베드락` 접힘 버튼 · 변경점 접힘 · `OH비` 차단 전부 유지.
- **문서 · Release 본문** — `README.md` · `CHANGELOG.md` · `ANTIGRAVITY_HANDOFF.md` · `crossplaypack-plugin/README_KO.txt`(미러) · `make_release_body.py`/`assets_v125.json` → Release `v12.5` 본문 **22개 자산 표** 갱신. ZIP 4종은 재포장하지 않았습니다(변경 없음 · 기존 자산과 바이트 동일).
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · 비로그인 GET **22/22 HTTP 200 + 크기·SHA-256 일치** · `v12.3` 18자산 무변경 · Deploy GitHub Pages success · 로컬·라이브 Playwright 390×844 · 844×390 · 1280×900 (CrossPlayPack 링크 4/4 · 접힘/펼침/재접힘 · `overflow_px == 0` · 오류 0).

### 🧹 2026-12-24 v12.5 — 세부 설명.txt 주제별 정리 자산 표 최신값 정리 · ZIP 4종 재포장 · Release `v12.5` 5자산 교체

- **`server-pack/세부 설명.txt` 786행·903행** — 구 `guide_by_topic_ko.html` 크기·해시 표기를 실제 최신값 **1,268,960 B** `19ac912e…6b42`로 정정(4,961줄 · 384,995 B 유지 · 구 값 0건).
- **ZIP 4종 재포장 · Release `v12.5` 5자산 교체(자산 18개 유지 · `v12.3` 보존)** — `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a1…4bf3`(83개) · `PaperMC_Linux_AllInOne_v12.5.zip` **2,181,924 B** `f2e0fa8e…15df`(66개) · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d7…b8a6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786…11c0`(77개 · 공유 65/65) · `detail_guide_ko.txt` **384,995 B** `02b2c2ac…e0c3`(4,961줄).
- **검증** — `tsc --noEmit` 0 · `vite build` 성공 · `zipfile.testzip() == None` · PC↔server-pack 83/83 · Linux 공용 59 미러 · `test_bat_safety_v125.py` 7/7 · `verify_linux_pack.py` 0 FAIL · `test_safe_updater.py` OK · 비로그인 GET 18/18 HTTP 200 + 크기·SHA-256 일치 · Deploy GitHub Pages success.

### 🐧 2026-12-23 2단계 (최종) — Linux 통합 패키지 신규 · 83개 파일 최신 미러 · 🪟 Windows용 / 🐧 Linux용 분리 · Release 자산 18개

- **Linux 통합 패키지 신규 — `PaperMC_Linux_AllInOne_v12.5.zip`** (66개 파일 · **2,181,924 B** `f2e0fa8e09b9c5ad449bb14b6f2cd5b3aa56135a8e23941134404541a78a15df`) — `server-pack/` 최신 83개 중 Windows 전용 24개(`.bat` 20 · `.ps1` 3 · `.github` 1)를 빼고 **공용 59개를 바이트 그대로 미러** + Linux 전용 7개(`start_server.sh` · `stop_and_backup.sh` · `update_pack.sh` · `ollama_setup_ai.sh` · `ai_autotune.sh` · `firewall_linux.sh` · `LINUX_QUICKSTART.txt`). 최신 1단계 키트(`tools/neoforge_config.py` · `parity_loop_neoforge.py` · `hardware_autotune.py` · `velocity_dual_server.py` · `velocity_dual_server/` 25개 중 Linux 파일 23개 — `start_velocity_all.sh` · `tools/apply_profile.sh` 포함) 그대로 포함.
- **실행 권한 · 검증** — `.sh` 9개 전부 ZIP `external_attr 0100755`(Unix `create_system=3`) · LF 전용(0 CR) · `bash -n` 통과 · `shellcheck -S warning` 무경고 · `ws-linux-pack/verify_linux_pack.py` **PASS 331 / FAIL 0 / SKIP 1 (332)** · `build_linux_pack.py` 미러 59 + Linux 전용 7 = 66개 · `update_pack.sh` 는 Release 의 Linux ZIP 자산명 가드(없으면 rc=5).
- **문서 잔여 구 값 정리** — `세부 설명.txt` **384,995 B** `02b2c2ac…e0c3`(4,961줄 · 54개 → **83개** · 48개 → **77개** · 구 `guide_1st` 해시 `bd515546…` → **`9101facb…6105`** · 자산 17 → **18개** · [F군] 키트 29개 파일 사전 추가 · 13-12 NeoForge/ViaProxy/Velocity 섹션 추가 · 🪟 Windows용 vs 🐧 Linux용 명시) · `주제별 정리.html`(+ `public/guides/topic-guide.html`) **1,268,960 B** `19ac912e…6b42` · `PaperMC_AutoServer_Guide.html`(+ `guides/auto-server-guide.html`) **1,122,694 B** · `bat_실행방법.txt` **33,617 B** `a13e1d4a…9494`(513줄 · Linux 안내 추가) · `src/data/helpTopics.ts` FAQ 동기화.
- **웹 `src/components/ReleaseDownload.tsx`** — 다운로드 카드 맨 위에 **🪟 Windows용 (.bat)** / **🐧 Linux용 (.sh)** 2장 분리 카드(`release-os-cards` · `release-os-windows` · `release-os-linux`) · 통합 자산 행에 OS 배지(`release-asset-os-*`) · 상세 설명·SHA-256 은 기존처럼 `자세한 설명 보기 / 접기` 기본 접힘(회귀 0). `releaseInfo.ts` 에 `LINUX_ALLINONE_ZIP_*` 상수 · `'linux-zip'` kind 추가.
- **ZIP 재포장(4종) · Release `v12.5` 자산 18개** — `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a11baab04966901554762584cda33620837a7a87491c4ea8646c324bf3`(83개) · `PaperMC_Linux_AllInOne_v12.5.zip` **2,181,924 B** `f2e0fa8e09b9c5ad449bb14b6f2cd5b3aa56135a8e23941134404541a78a15df`(66개) · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d714faf69febac080581d931801b8f0e82872ad75dc334ad1ea168b8a6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786ce52b5afcb8b6c5c6686ea187886d8dc736fc4c14626f827c24311c0`(77개 · 공유 65/65) · `detail_guide_ko.txt` **384,995 B** · `guide_by_topic_ko.html` **1,268,960 B** · `bat_guide_ko.txt` **33,617 B** · `guide_1st_ko.txt` **107,767 B** `9101facb…6105`. ZIP 4종 `zipfile.testzip() == None` · `__pycache__`/`.pyc`/`private-feedback-app/` 0건.
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `test_bat_safety.py` **7/7** · 비로그인 GET **18/18 HTTP 200 + 크기·SHA-256 일치** · 라이브 Playwright(390×844 · 844×390 · 1280×900 · 🪟/🐧 카드 렌더 · 기본 접힘 · overflow 0 · 오류 0).
- **미확인** — 실제 Linux 서버 런타임(Java 21 · ufw 실제 적용 · NeoForge/ViaProxy/Velocity 인게임 접속)과 Windows 실기기 `.bat`/`.ps1` 실행은 이 환경에서 미검증(`bash -n` · mock · 라이브 viewer 통합까지만 확인).

### 🧩 2026-12-23 1단계 — NeoForge 26.3 · 자동 ViaProxy · Velocity 2서버 · AI 반복 패리티 루프

- **서버 엔진 선택 카드 (웹)** — `src/components/NeoForgeVelocityCard.tsx` 신규 + `ServerBuilderView.tsx` 10줄. `DetailToggle`/`CollapsePanel` 을 `AdaptiveWarningsSection.tsx` 에서 재사용해 두 상세(`engine-detail-toggle` · `engine-limits-toggle`)는 기본 닫힘(닫힘 시 `inert` · `aria-hidden` · `visibility:hidden` · 44px+), 엔진을 바꾸면 다시 접힙니다. 복사 버튼(`min-h-[44px]`)은 PowerShell/CMD 에 붙여넣을 명령을 복사합니다.
- **NeoForge 26.3 크로스플레이 (`tools/neoforge_config.py`)** — 26.3 은 `mods/` 에 `Geyser-NeoForge`(2.12.2 build 1351) + `Floodgate-Neoforge`(2.2.7-b69) 를 넣고 `config/Geyser-NeoForge/config.yml` 에 `bedrock.port: 19132` · `transport: nethernet` · `java.auth-type: floodgate` 설정. **26.3 미만**(1.21.11 · 1.21.8 · 1.20.4 · 1.20.1 …)은 `viaproxy_bridge/`(`viaproxy.yml` 127.0.0.1:25568 → 127.0.0.1:25565 · `start_viaproxy.bat` · `plugins/Geyser/config.yml` · `Geyser-ViaProxy.jar` 자리)를 자동 생성합니다. `Geyser-NeoForge.jar` 는 26.3 전용이라 구버전에는 넣지 말라고 `MODS_PINS.txt` 에 적힙니다. 자동 다운로드 · 서버 설치 · EULA 동의 · 방화벽 열기 · `key.pem` 복사는 하지 않고 `kit_plan.json` · `STARTUP_ORDER_KO.txt` 에 남깁니다.
- **Velocity 2서버 (`velocity_dual_server/`, 25개 파일)** — `start_velocity_all.bat` 더블클릭 하나로 `tools/apply_profile.ps1` 이 RAM·CPU 를 감지해 자동 프로필(Low / 16GB Gaming / 16GB Dedicated / High)을 적용하고 `logs/profile_banner.txt` · `mods_backend/user_jvm_args.txt` · 양쪽 `server.properties` 를 맞춘 뒤 Paper lobby(**127.0.0.1:25566**) + NeoForge mods(**127.0.0.1:25567**) + Velocity(**0.0.0.0:25565**, Geyser Bedrock **19132/TCP+UDP**)를 띄웁니다. `/server mods` ↔ `/server lobby` · `forwarding.secret` 은 첫 실행 때 무작위 48자로 생성(화면·로그에 미출력) · 수동 오버라이드 `--profile low` / `1` / `--max-mods` 는 선택입니다.
- **AI 반복 비교 (`tools/parity_loop_neoforge.py`)** — Stage 1 `.jar` 분석 → `portable` / `manual_required`(`shader` · `client_3d_render` · `custom_gui` · `coremixin`) 정직 분리 → Bedrock behavior pack + Paper 데이터팩 초안 → 라운드마다 비교·AI 패치(allowlist 재검증)·재점수 → `TARGET_REACHED` / `MAX_ROUNDS` / `STALLED_NO_PROGRESS`. 제공자 `gemini` · `deepseek` · `openai` · `claude` · `ollama`(기본 `crossplay-admin`) · `lmstudio` · `mock`. API 키는 환경변수로만 받고 리포트·초안·로그에 기록하지 않습니다(마스킹).
- **공용 하드웨어 자동 감지 (`tools/hardware_autotune.py`)** — Linux `/proc/meminfo` · Windows `GlobalMemoryStatusEx` → `wmic` → `powershell` 폴백 · CPU 코어. `neoforge_config.py` 와 `velocity_dual_server/tools/hardware_autotune.py` 가 같은 규칙을 씁니다.
- **문서 동기화** — `server-pack/1순위 설명서.txt` [3] 파일 정리 + [10] 신규 섹션 · `README.md` · `CHANGELOG.md` · `ANTIGRAVITY_HANDOFF.md` · `PaperMC_v12.2_QuickStart.html` · `src/utils/releaseInfo.ts` · Release `v12.5` 본문.
- **재포장 · 배포** — `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a11baab04966901554762584cda33620837a7a87491c4ea8646c324bf3`(83개 · `server-pack/` 과 83/83 바이트 동일) · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d714faf69febac080581d931801b8f0e82872ad75dc334ad1ea168b8a6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786ce52b5afcb8b6c5c6686ea187886d8dc736fc4c14626f827c24311c0`(77개 · 공유 65/65 바이트 동일) · `guide_1st_ko.txt` **107,767 B** `9101facb3705762484a1829b64791715d659888e3e16297c14ef931ec5a46105`(1,352줄). `__pycache__` · `.pyc` · `private-feedback-app/` 0건 · `zipfile.testzip() == None`. Release `v12.5` 자산 **17개 유지**(Linux ZIP 은 2단계에서 추가). 검증: `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `test_neoforge_kit.py` **37/37** (복사본 기준) · `test_bat_safety.py` **7/7** (새 `start_velocity_all.bat` 포함 전체 `.bat` + ZIP 3종) · 로컬 Playwright **114/114** (390×844 · 844×390 · 1280×900 · overflow_px 0 · pageerror 0) · 비로그인 GET **18/18 HTTP 200 + 크기·SHA-256 일치**.

### 🚀 2026-12-23 최종 통합 — 경고 자동 수정(웹·BAT·APK) · `자세한 설명 보기` 접기 · 390px 헤더 · APK 214/214

- **웹 경고 자동 수정 (`src/components/aiControlStore.tsx` · `AdaptiveWarningsSection.tsx` · `AdaptiveModePanel.tsx` · `AiControlCenterTab.tsx`)**
  - 개별: 자동 수정 가능한 경고 행(`geyser_transport`→`nethernet`, `bedrock_port`→`19132`, `bedrock_protocols`→`TCP+UDP`, `view-distance`, `simulation-distance`, `max-players`, `jvm_ram_mb`, `difficulty`, `gamemode`, `tab_enabled`)마다 1-tap **`자동 수정`** — 그 키 1개만 즉시 수정하고 경고 제거·미리보기 변경 건수 갱신.
  - 일괄: 경고 섹션 맨 위 **`모든 경고 일괄 해결`** — 자동 수정 가능 경고 전부를 한 번에.
  - **`🤖 AI로 모든 오류 자동 수정`** — AI 미연결이면 멈추지 않고 내장 규칙 엔진으로 즉시 전부 해결 + `"AI 미연결 → 내장 규칙 엔진으로 경고 N건을 자동 해결했어요."` 1줄 안내(+ 선택 `AI 연결하기` 버튼). AI 연결됨이면 허용 목록·하드 범위·고정값(19132 · TCP+UDP · nethernet)을 통과한 제안만 반영하고, 브리지 없음/오류/검증 거부 시에도 규칙 엔진으로 폴백 + 명확한 안내.
  - **모든 수정은 사용자가 해당 버튼을 직접 클릭했을 때만 실행** — 마운트·페이지 로드·탭 전환·`useEffect`·AI 연결 상태 변경으로는 절대 자동 실행하지 않음(Playwright로 검증).
  - `자세한 설명 보기 / 접기`(44px+ · 기본 닫힘) 점진적 공개 — 주요 버튼 + 1줄 요약만 먼저 보이고 모드 설명·AI 연결/예산·가드레일·변경 요약(무엇을·왜)은 토글 뒤로. `미리보기 (드라이런)` 클릭 시 `계획 미리보기`로 부드럽게 스크롤 + 강조 링.
- **390px 상단 헤더 (`TopBar.tsx`)** — 모바일 여백·간격을 좁혀 `서버 팩 다운로드` 마지막 글자 `드` 잘림 제거(rect.right ≤ 390 · 글자 넘침 0) · 좌우 탭 스크롤 화살표에 `bg-white/95 backdrop-blur-sm` pill 배경.
- **PC 서버 팩** — `tools/adaptive_tuner.py` 에 `--fix-all` · `--fix KEY` CLI 추가(같은 허용 목록·하드 범위 재검증 + 타임스탬프 백업 · 방화벽 `bedrock_protocols` 는 차단 행동이라 수동 안내). `ai_autotune.bat` 메뉴에 `[6] fix all warnings - rule engine, applies with timestamped backup` · `[7] fix one warning key - apply one key with timestamped backup` 추가(100% 순수 ASCII · 엄격 CRLF · BOM 없음 · `chcp 65001 >nul`).
- **APK · 패키지** — `PaperMC_Remote_v12.5.apk` **9,566,052 B** `d369970ddad17b80462c8f11fb887b855fd8d704af5f6b3e20c3111eb1786e20` (v12.5 · versionCode 4 · 5탭 · **214/214** — 경고 자동 수정 테스트 31개 추가) · `PaperMC_Remote_Standalone_v12.5.zip` **10,004,517 B** `6432cd828544690c67ae0a8d0bad6e4c342be9e867c9cc7fb5c0876005c86e43` (13개) · `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a11baab04966901554762584cda33620837a7a87491c4ea8646c324bf3` (83개) · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d714faf69febac080581d931801b8f0e82872ad75dc334ad1ea168b8a6` (83개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786ce52b5afcb8b6c5c6686ea187886d8dc736fc4c14626f827c24311c0` (77개 · 공유 65/65) · `detail_guide_ko.txt` **384,995 B** `02b2c2ac9c6c799e60190838505247a7fd500eb59bc7b82a3922b6773c0ce0c3` (4,961줄).
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `adaptive_tuner` 101/101 + 신규 `--fix` 15/15 · `test_bat_safety.py` 7/7 · 로컬 Playwright 검증 183개 항목 전부 통과 (390×844 · 844×390 · 1280×900).
- **커밋·배포** — 커밋 `93bd26b`(`feat(v12.5): 경고 자동 수정…`) · Deploy GitHub Pages run `51328827496` **success** · 라이브 <https://khk229241-art.github.io/crossplay-forge/> Playwright 검증 183개 항목 전부 통과(390×844 · 844×390 · 1280×900) · Release `v12.5` 자산 18개 · 비로그인 GET **18/18 HTTP 200 + 크기·SHA-256 일치**.

### 🔄 2026-12-23 최종 동기화 — 새 APK v12.5(5탭 · 적응형 AI · 214/214) · Standalone ZIP 재포장 · 다운로드 모달 ① 기본 풀 패키지 바로 다운로드

- **새 `PaperMC_Remote_v12.5.apk`** — **9,566,052 B** (약 9.1 MB) · SHA-256 `d369970ddad17b80462c8f11fb887b855fd8d704af5f6b3e20c3111eb1786e20` · `versionCode 4 / versionName 12.5` · 같은 v2 서명 키(인증서 SHA-256 `8c71b9fb…654b9` · 덮어 설치 가능) · 단위 테스트 **214/214** (기존 139 + `AdaptiveTunerTest` 35 + `AdaptiveBridgeIntegrationTest` 9). **5탭** 대시보드 / 알림 / 로그 / **튜너** / **AI 제어** — 3단계 스마트 적응형 자동 조절(`rule`/`hybrid`/`ai_delegate` · 예산·라우팅 · 허용 10키 가드레일 · 드라이런·적용·1-click 롤백 · PC 브리지 `/api/adaptive/preview|apply|rollback` · 오프라인이면 앱 규칙 미리보기로 폴백) · AI 제어 탭은 튜너와 같은 상태를 공유하며 상단 `API / 로컬 LLM 연동` 버튼 + 상태 알약(미연결 / 로컬 LLM 연결됨(키 불필요) / API 연결됨) · 344dp 미만 하단 탭 가로 스크롤 + `X / 5` 위치 표시 · `apksigner` v2 서명 · `zipalign` 통과.
- **`PaperMC_Remote_Standalone_v12.5.zip` 재포장** — **10,004,517 B** (약 9.5 MB) · SHA-256 `6432cd828544690c67ae0a8d0bad6e4c342be9e867c9cc7fb5c0876005c86e43` · 13개 파일 · `zipfile.testzip() == None`. 새 APK + 최신 `mobile_bridge.py`(33,864 B · `/api/adaptive` API 포함) · `bluetooth_bridge.py`(12,315 B · TCP 19132 NetherNet 확인) · `mobile_app.html`(21,247 B) + `리모컨_단독_설치및사용법.txt`(5탭 · 새 크기·해시 · 214/214 반영). 단독 ZIP에는 `tools/adaptive_tuner.py`가 없어 튜너/AI 제어 탭은 로컬 미리보기만 동작하며, 실제 적용·롤백은 통합 패키지/Extras의 브리지로 사용합니다.
- **다운로드 모달 ① 기본 풀 패키지 바로 다운로드** — `src/components/DownloadFlowModal.tsx` 1단계에서 기존 `맞춤 설정 ZIP 다운로드` 버튼 **바로 위**에 고정 통합 패키지 직링크 버튼을 추가했습니다: `① 기본 풀 패키지 바로 다운로드 (PaperMC_PC_AllInOne_v12.5.zip)` · 1줄 안내 `고정 패키지 · 폼 설정 미반영 · 초보자 바로 실행` · 52px+ 터치 타겟 · `target="_blank" rel="noopener noreferrer"` · 390×844 / 844×390 / 1280×900 가로 넘침 0.
- **Release `v12.5` 자산 교체 (자산 18개)** — `PaperMC_Remote_v12.5.apk` · `PaperMC_Remote_Standalone_v12.5.zip` · 비로그인 GET HTTP 200 + 크기·SHA-256 일치 전수 확인.
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · 라이브 Playwright 390×844 모달 확인(`ws-seo-eula/live_modal_fullpack_mobile.png`) · Deploy GitHub Pages success.

### 🤖 2026-12-23 3단계 스마트 적응형 자동 조절 + 🤖 AI 제어판 미러 탭 + `X / N` 탭 카운터 (웹 · `.bat` · 브리지)

- **웹 앱 — 🤖 AI 제어판 미러 탭 (`src/components/AiControlCenterTab.tsx`)**: 원래 탭(최적화 탭 하단 «스마트 적응형 자동 조절» = `AdaptiveModePanel`)의 컨트롤을 옮기거나 지우지 않고, 같은 공유 상태(`useAiControl`, `src/components/aiControlStore.tsx`)를 구독하는 복제 탭을 추가했습니다. 상단에 큰 **`API / 로컬 LLM 연동` 버튼 + 실시간 상태 알약**(`미연결` / `로컬 LLM 연결됨 (키 불필요)` / `API 연결됨`), 로컬 LLM 프리셋(Ollama · LM Studio · 루프백 OpenAI 호환 — API 키 불필요), 클라우드 API 프리셋(Gemini · DeepSeek · Claude · OpenAI — 본인 키는 메모리에만), `연결 테스트` / `연결 해제`, 예산·라우팅, AI 오류 자동 진단, 허용 10키·가드레일·드라이런 미리보기·적용(타임스탬프 백업)·1-click 롤백. 한쪽에서 바꾸면 다른 쪽 컨트롤에 즉시 반영됩니다.
- **3모드** — `rule`(규칙 · API 키 불필요) / `hybrid`(규칙 + 선택 AI 보조) / `ai_delegate`(AI 위임 · 명시적 옵트인 후에만). 하드 가드레일: 허용 10키 · 범위(view 2~32 · simulation 2~16 · max-players 1~200 · compression 0~6 · jvm_ram_mb 512~동적 상한) · `geyser_transport=nethernet` · Bedrock 19132 TCP+UDP 고정 · 방화벽/파일 삭제/결제/API 키 노출 차단. 브라우저 미리보기는 즉시 확인용 규칙 미러이고, 실제 적용 권위는 `adaptive_tuner.py` 입니다. 정적 GitHub Pages에는 백엔드가 없으므로 `/api/adaptive/*` 요청을 보내지 않습니다.
- **`X / N` 탭 카운터 + 스크롤 힌트 (`src/components/TopBar.tsx`)** — 현재 탭 위치를 `2 / 9` 처럼 컴팩트한 배지로 표시(탭 목록에서 동적으로 계산 · 목록이 바뀌면 자동 반영). 탭 스트립이 가로로 넘치면 좌우 페이드 + 44px 화살표 버튼을 자동으로 표시합니다(모바일 390×844 · 가로 844×390 · 1024~1279px · 데스크톱 1280px 포함). 화살표 클릭으로 스크롤, 활성 탭이 바뀌면 그 칩이 보이도록 자동 이동합니다. 390px 헤더에서 버전 배지가 ☰ 버튼과 겹치던 문제도 정리했습니다.
- **PC 서버 팩** — `server-pack/ai_autotune.bat`(Windows 1-click 대화형 런처 · 100% 순수 ASCII · 엄격 CRLF · BOM 없음 · `chcp 65001 >nul` · rule/hybrid/ai_delegate/rollback/프로필 편집) + `server-pack/tools/adaptive_tuner.py`(표준 라이브러리만 · `pip install` 불필요 · 타임스탬프 백업 + 바이트 단위 롤백).
- **휴대폰 리모컨 브리지 (`server-pack/mobile_bridge.py`)** — 기존 `X-PIN` 인증을 재사용해 `POST /api/adaptive/preview|apply|rollback` · `GET /api/adaptive/backups` 추가(기존 엔드포인트 무변경 · 본문 64KB 상한 · API 키는 응답·로그에 남기지 않음 · 마지막 미리보기와 다른 changes 는 409로 거부). `tools/adaptive_tuner.py` 가 없으면 이 경로만 503을 돌려줍니다.
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `ws-adaptive-ai/tests/test_adaptive_tuner.py` 101/101 · `test_bat_safety_adaptive.py` 3/3 · `ws-oneclick/tests/test_bat_safety.py` (새 `ai_autotune.bat` + ZIP 3종 포함) · 브리지 실HTTP 테스트 21/21 · 로컬 Playwright 132/132 (390×844 · 844×390 · 1024×768 · 1280×900: overflow 0 · 터치 타겟 44px+ · 오류 0).

### 📝 2026-12-23 설명서 3곳 `.bat` 인코딩 문구 정정 — 순수 ASCII + CRLF + BOM 없음 + `chcp 65001 >nul`

- **정정 내용** — 남아 있던 “`.bat`은 UTF-8 + `chcp 65001`” 문구 3곳을 실제와 일치하게 정정했습니다: `1순위 설명서.txt` Q18·확인 목록 · `세부 설명.txt` [A-7] · `주제별 정리.html`/`PaperMC_AutoServer_Guide.html` FAQ #14 `cause` 및 한글 깨짐 행. `.bat`은 **100% 순수 ASCII + 엄격 CRLF + BOM 없음 + 첫 3줄 `@echo off` / `chcp 65001 >nul` / `setlocal EnableExtensions`**(콘솔 안내는 영어, 한글 출력은 `.ps1`·Python 담당)이며 `public/guides/topic-guide.html` · `public/guides/auto-server-guide.html` 사본도 바이트 동일하게 동기화했습니다.
- **ZIP 3종 재포장 · Release 자산 18개** — `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a1…4bf3` · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d7…b8a6` · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786…11c0` · `guide_1st_ko.txt` 107,767 B · `detail_guide_ko.txt` 384,995 B(4,961줄 유지) · `guide_by_topic_ko.html` 1,268,960 B (나머지 11개 자산 동일). `src/utils/releaseInfo.ts` 의 `sizeBytes` 누락 2건도 정정했습니다.
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `ws-oneclick/tests/test_bat_safety.py` 7/7 · `test_nethernet.py` 42/42 · Release `v12.5` 자산 18개 비로그인 GET HTTP 200 + 크기·SHA-256 일치 · Deploy GitHub Pages 성공.

### 🪟 2026-12-23 모든 .bat 순수 ASCII + CRLF 전수 수정 — 한글 Windows CP949 줄밀림(바이트 오프셋) 버그

- **원인** — 웹 서버 빌더가 만드는 `start-server.bat`(`src/utils/bundleBuilder.ts`·`server.ts` 의 `buildStartBat`)이 **LF 줄바꿈 + 한글 UTF-8 echo/제목**을 그대로 써서, 한글 Windows `cmd.exe`(CP949 콘솔)가 다중 바이트 한글을 지날 때 바이트 오프셋을 잘못 계산해 줄 중간부터 명령으로 실행했습니다(`'19132'은(는)…`, `'s" mkdir plugins'`, `'wershell'`, `'rver'`, `'GC'` 등). 정적 `.bat` 들도 내용은 CRLF 였지만 한글 바이트가 들어 있어 같은 위험이 있었습니다.
- **생성기 수정** — `buildStartBat` 을 `bundleBuilder.ts` 단일 출처로 합치고(`server.ts` 가 import), 결과를 **100% 순수 ASCII + 엄격 CRLF + BOM 없음 + `@echo off` / `chcp 65001 >nul` / `setlocal EnableExtensions`** 로 만들도록 변경. `if (...)` 괄호 블록을 없애고, 서버 이름 등 사용자 입력은 ASCII 안전 토큰으로 정규화합니다. 설정 미리보기(`generateStartBatPreview`)도 같은 결과를 보여 줍니다.
- **정적 `.bat` 17개 전수 수정** — `server-pack/` 15개(`0_여기만_누르세요_서버시작.bat` · `종료및백업` · `1_대시보드_열기` · `start_all.bat` · `firewall.bat` · `remove_firewall.bat` · `build_exe.bat` · `서버실행.bat` · `자동진단_실행.bat` · `모바일앱_실행.bat` · `블루투스_실행.bat` · `가이드열기.bat` · `설명서_바로열기.bat` · `리소스팩_자동변환.bat` · `PC모드_베드락변환_분석기.bat` · `oracle_cloud/oracle_connect.bat`) + `legacy/…/start-server.bat`. 모든 한글 출력은 영어로 바꾸고, 한글 파일명 참조는 ASCII 와일드카드(`1*.txt`, `??? ??.html`, `????????????????.txt`)로 대체해 **0x80 이상 바이트 0개**로 만들었습니다. 한글 UI 는 Python/PowerShell 스크립트가 그대로 담당합니다.
- **검증** — 신규 `ws-oneclick/tests/test_bat_safety.py` **7/7**: 저장소의 모든 `.bat` + 생성된 `start-server.bat`(tsx 실제 실행·한글 서버 이름 포함) + Release ZIP 3종 안의 모든 `.bat` 에 대해 CRLF·BOM 없음·첫 3줄·순수 ASCII·따옴표/echo 특수문자·레이블 검사. `test_static_assets` 12/12 · `test_nethernet` 42/42 · `run_all` 전체 통과 · `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공.
- **ZIP 3종 재포장 · Release 자산 18개** — `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a1…4bf3` · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d7…b8a6` · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786…11c0` (나머지 14개 자산 동일). 실제 Windows `cmd.exe` 실행 확인은 사용자 실기기에서 남아 있습니다.

### 🌐 2026-12-23 Terracotta / NetherNet 전수 패치 — Bedrock 26.60+ TCP+UDP 19132 · `bedrock.transport: nethernet` (83개 파일 · Release 자산 18개)

- **원인** — Minecraft Bedrock 26.60+(2026-10) / 26.70+(2026-12)는 **NetherNet 전용**으로 접속합니다. 구버전 RakNet 설정이거나 TCP 시그널링이 막혀 있으면 `Terracotta` / `InitialConnection-149` 오류가 나고, UDP·NAT가 막히면 `Door` / `InitialConnection-83`이 납니다. Geyser 최신 빌드(26.60+ → 1273+, 26.70+ → 1326+) · `bedrock.transport: nethernet` · **같은 `19132` 번호의 TCP·UDP 둘 다 개방**이 필요합니다.
- **Geyser 설정 생성·보정 5곳** — `src/utils/configGenerator.ts` · `src/utils/bundleBuilder.ts` · `server.ts` · `src/utils/optimizationGenerator.ts` · `src/utils/serverUpgrader.ts` 에 `transport: nethernet` · `webrtc-port: 0` · `signaling: { mode: builtin, stun-discovery: true, advertise-addresses: [] }` 추가. `server-pack/viewer.py` `ensure_geyser_floodgate()` 는 서버 시작 시·`[Geyser floodgate 자동 수정]` 버튼에서 `auth-type: online→floodgate` 와 함께 `transport: raknet/누락→nethernet` 도 자동 보정합니다.
- **방화벽 TCP 19132 추가** — `server-pack/firewall.bat` 이 규칙 3개(`Minecraft Java (TCP 25565)` · `Minecraft Bedrock (UDP 19132)` · `Minecraft Bedrock TCP (TCP 19132)`)를 추가하고 `remove_firewall.bat` 이 삭제합니다. `start_all.bat` · `0_여기만_누르세요_서버시작.bat` · `dashboard.html` · `mobile_bridge.py`/`bluetooth_bridge.py`(TCP 19132 생존 확인) · `oracle_cloud`(`setup_oracle_mc.sh` 는 이미 TCP+UDP 19132) 도 동일하게 맞췄습니다.
- **error_advisor.py NetherNet 진단** — `Terracotta`/`InitialConnection-149` · `Door`/`InitialConnection-83` · `NetherNet`/`InitialConnection-13` · `InitialConnection-122` · `Raknet-only transport has now been REMOVED` 패턴과 한국어 해결 단계 추가 · 자동 진단의 `bedrock.transport` 검사(`geyser_transport`) · Bedrock TCP 19132 포트 점검(`port_bedrock_tcp`) 추가.
- **설명서·FAQ·웹 UI 동기화** — `1순위 설명서.txt`(Q26 추가) · `세부 설명.txt`(4,961줄 · C-10 추가) · `주제별 정리.html` · `PaperMC_AutoServer_Guide.html` · `bat_실행방법.txt` · `필수_준비물_및_유의점_가이드.txt` · `oracle_cloud/오라클_클라우드_24시간_가이드.txt` · `public/guides/security-and-guide.html` · `src/data/helpTopics.ts` · `NetworkGuideView`/`ServerBuilderView`/`LiveDiagnosticsView`/`DownloadFlowModal` · `PaperMC_v12.2_QuickStart.html` · `legacy/` 함께 갱신.
- **ZIP 3종 재포장 · Release 자산 18개** — `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a1…4bf3`(83개 파일 · `server-pack/` 과 83/83 바이트 동일) · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d7…b8a6` · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786…11c0`(77개 · 공유 65/65 바이트 동일) · `guide_1st_ko.txt`(107,767 B) · `guide_by_topic_ko.html`(1,268,960 B) · `detail_guide_ko.txt`(384,995 B) · `bat_guide_ko.txt`(33,617 B) 교체.
- **검증** — 딸깍 1클릭 **179/179** (37+12+27+61+42 NetherNet) · `py_compile` OK · `pyflakes` 0 · `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공(1721 모듈) · 프로필 IO **61/61** · `tests/test_context_overflow_500.py` **13/13** · `ws-guides/verify_guides.py` **75/75**.

### 🖱️ 2026-12-23 최종 통합 2차 — 딸깍 1클릭 서버 시작 · 세부 설명.txt · bat_실행방법.txt · 자동 공지 후 재시작 (83개 파일 · Release 자산 18개)

- **딸깍 1클릭** — `0_여기만_누르세요_서버시작.bat` 하나만 더블클릭하면 Java 21·EULA 확인 → 대시보드 자동 열림 → PaperMC 코어 자동 다운로드(Fill v3 + SHA-256) → 서버 자동 시작. `0_여기만_누르세요_종료및백업.bat`(월드 백업 + 안전 종료) · `1_대시보드_열기.bat` · `3줄_빠른시작.txt` · `tools/oneclick_ctl.ps1` 포함
- **대시보드 초간단 모드 + `POST /api/apply-and-restart`** — 새 브라우저에서 초간단 모드 기본 ON · 설정 저장 → 공지 → `/save-all flush` → 자동 재시작(카운트다운 0~30초). CSRF/DNS 리바인딩 방어 유지 · 콘솔 명령 화이트리스트 6종 · `server.properties` 화이트리스트 원자적 쓰기 · 비속어/가족 지칭 필터 · `view-distance` 등 프로필 관리 키 5개는 400 거부
- **새 설명서 2종** — `bat_실행방법.txt`(33,617 B · 513줄 · `.bat`란? · 압축 완전히 풀기 · SmartScreen `추가 정보 → 실행` · 속성 → `차단 해제` · PowerShell `Unblock-File` · `C:\mcserver` 권장 · 관리자 권한 구분 · 방화벽 개인/공용 · CMD로 오류 확인 · `.bat`→`.exe` 비권장) · `세부 설명.txt`(384,995 B · 4,961줄 · 13챕터). Release 자산 `bat_guide_ko.txt` · `detail_guide_ko.txt` 로도 받을 수 있습니다
- **보안 가이드 갱신** — `public/guides/security-and-guide.html`(131,919 B) `#bat-to-exe` 에 “가장 쉬운 길 — `.bat` 그대로 쓰세요” 요약, `#windows-security` 에 처음 `.bat` 여는 분 안내
- **ZIP 3종 재포장 · Release 자산 18개** — `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a1…4bf3`(83개 파일 · `server-pack/` 과 83/83 바이트 동일) · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d7…b8a6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786…11c0`(77개 · 딸깍 1클릭·최신 대시보드·새 설명서 2종 포함 · `sandbox_builder/` 8개 유지 · 통합 ZIP과 공유하는 65개 바이트 동일) · `detail_guide_ko.txt` **384,995 B** `02b2c2ac…e0c3` · `bat_guide_ko.txt` **33,617 B** `a13e1d4a…9494`
- **검증** — 딸깍 1클릭 **137/137**(37+12+27+61) · `py_compile` OK · `pyflakes` 0 · `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공(1721 모듈 · 경고 0) · 프로필 IO **61/61** · `tests/test_context_overflow_500.py` **13/13** · 보안 가이드 Playwright **75/75** · Release 자산 18개 비로그인 GET **18/18 HTTP 200** + 크기·SHA-256 일치

### 🛠️ 2026-12-23 웹·변환기 후속 점검 (HTTP 500 컨텍스트 초과 감지 · 안전한 명령어 이스케이프 · 콘솔 오류 0)
### 🛠️ 2026-12-23 웹·변환기 후속 점검 (HTTP 500 컨텍스트 초과 감지 · 안전한 명령어 이스케이프 · 콘솔 오류 0)

- **HTTP 500 컨텍스트 초과 감지** — 실제 Ollama · LM Studio 가 컨텍스트/VRAM 초과 시 HTTP `500` + `context length` · `num_ctx` 문구를 보낼 때도 `CONTEXT_LIMIT_EXCEEDED` + 해결 안내로 분류합니다(`mod_converter.py` · `sandbox_builder.py`). **마커가 있는 500 만** 해당하고, 마커 없는 일반 500 은 기존처럼 HTTP 500 서버 오류로 남습니다. 단위 테스트 `mod_converter` **139/139** · `sandbox_builder` **102/102** · `tests/test_context_overflow_500.py` **13/13**.
- **PC 명령어 모델 이름 이스케이프** — bash 전용 `\"` 이스케이프를 버리고 모델 이름을 화이트리스트(`A-Za-z0-9._:/@+-` · 공백)로 정리해 bash · PowerShell · cmd 모두에서 안전하게 붙여넣을 수 있게 했습니다. no-cap 토글은 유료 API(Claude · Gemini · DeepSeek · OpenAI) 선택 시 비활성화됩니다(요금 보호).
- **콘솔 404 제거** — GitHub Pages(`*.github.io`)에서는 `/api/catalog` 백엔드 요청을 건너뜁니다.
- **ZIP 3종 재포장** — `PaperMC_PC_AllInOne_v12.5.zip` **1,858,290 B** `696e186a…329d` · `crossplay-server-pack.zip` **1,859,496 B** `1fa5f017…5fe7` · `CrossPlay_Extras_v12.5.zip` **11,027,449 B** `33b9b596…41cd`.

### 🔥 2026-12-23 로컬 LLM 진짜 no-cap + 새 APK(`알림` 탭 · AI/LLM 오류 자동 진단 · 214/214)

- **로컬 LLM no-cap 모드** — `--ai-provider ollama` / `lmstudio` / 로컬 OpenAI 호환 URL + 예산 `unlimited`(`--ai-budget auto` 가 로컬 LLM 이면 자동 선택)일 때 `mod_converter.py`·`sandbox_builder.py` 가 **출력 토큰 상한과 12,000자 프롬프트 절단을 없앱니다**: OpenAI 호환 `/v1/chat/completions` 는 `max_tokens` 미전송 · Ollama 네이티브(`/api`)는 `options.num_predict = -1` · 프롬프트 한도 `0`(무제한) · 타임아웃 미지정 시 1800초. 유료/클라우드 API(`claude`·`gemini`·`deepseek`·`openai` 클라우드 URL)는 `auto` 에서 기존처럼 유한 상한(프롬프트 6,000자 · `max_tokens 8192`, sandbox 4096)을 유지합니다.
- **무제한 재시도 + 안전 정지장치** — `--ai-max-retries 0`(mod_converter) · `--max-rounds 0`(sandbox_builder) = 오류가 바뀌면 계속 재시도. 같은 오류가 3회 연속이면 `STALLED_IDENTICAL_ERROR` 로, HTTP 400/413/422 · 500(컨텍스트 마커가 있을 때만) 컨텍스트 초과는 `CONTEXT_LIMIT_EXCEEDED` + 한국어 해결 안내(`--ai-prompt-limit` · `num_ctx`)로 정직하게 중단합니다. 선택 옵션: `--ai-prompt-limit 0` · `--ai-max-tokens 0` · `--ai-timeout 1800` · `--no-stall-stop`.
- **복사-붙여넣기 예시** — `python mod_converter.py --ai-rebuild --no-prompt --ai-provider ollama --ai-budget auto --ai-prompt-limit 0 --ai-max-retries 0 --ai-output-mode full`
- **새 `PaperMC_Remote_v12.5.apk`** — **9,566,052 B** · SHA-256 `d369970ddad17b80462c8f11fb887b855fd8d704af5f6b3e20c3111eb1786e20`(같은 v2 서명 키 · 덮어 설치 가능 · 2026-12-23 최종 빌드: 5탭 대시보드/알림/로그/튜너/AI 제어 · 3단계 스마트 적응형 AI 추가) · `알림` 탭 + 연결된 AI/LLM 오류 자동 진단(7종) + 10가지 개선 · 단위 테스트 **214/214**.
- **검증** — no-cap 전용 테스트 `mod_converter` **131/131** · `sandbox_builder` **100/100** · PC 파이프라인 회귀 **234/234** · `sandbox_builder` 기존 **10/10**(Paper 1.20.4 스모크 포함) · `pyflakes` 0.

### 🧭 2026-12-23 후속 통합 — ☰ 28주제 검색 메뉴 · HTML 뷰어(.io/guides) · sandbox_builder 포함 재포장

- **☰ 전체 도움말·문제 해결 메뉴 (웹 + HTML 설명서 동일)** — `src/components/HelpMenuDrawer.tsx` · `src/data/helpTopics.ts` · `src/utils/helpSearch.ts`. 우상단 44px `☰` 버튼(`aria-label="전체 도움말·문제 해결 메뉴"`) → 슬라이드 드로어. 실시간 검색(한글 부분검색 · 동의어 · 에러 코드 매칭 · 2글자 유사매칭) + 카테고리 칩 8개 (전체 / 설치·실행 / 포트·접속 / 스마트 앱·보안 / AI·로컬 LLM / 모드·Geyser / 모바일 앱 / 파일·공유) + **28개 미세 주제**(쉬운 제목 · 1줄 뜻풀이 · 원인/파일 경로 · 1→2→3 해결 순서 · 1클릭 `복사` 명령어). `서버-pack/주제별 정리.html` · `PaperMC_AutoServer_Guide.html` 에 같은 28주제 오프라인 드로어 주입(base64 이미지·기존 검색/아코디언/라이트박스 유지).
- **보안·바로가기 가이드 (v12.5)** — `public/guides/security-and-guide.html` (단일 파일 · 외부 CDN 0 · 390px/1280px 대응 · 다크/라이트 자동). `windowsdefender://` · `windowsdefender://appbrowser/` · `windowsdefender://threat/` · `ms-settings:windowsdefender` 바로가기 버튼, SmartScreen/스마트 앱 컨트롤/Defender 폴더 제외 안내 + 1클릭 복사 명령어 + GUI 단계별 드롭다운. 주제별 아코디언 10개(`#browser-cmd` `#bat-to-exe` `#windows-security` `#smartscreen` `#smart-app-control` `#defender` `#achievements` `#live-reload` `#standalone-downloads` `#profiles`), 해시 앵커로 자동 펼침. Pages URL: <https://khk229241-art.github.io/crossplay-forge/guides/security-and-guide.html>
- **프로필 저장·불러오기 · 기본 리소스팩 프리셋 · 실시간 적용 표기 (v12.5)** — `src/utils/profileIO.ts` · `src/data/defaultPacks.ts` · `src/utils/applyModeInfo.ts` · `src/components/ProfileAndPacksPanel.tsx` (서버 빌더 하단). 설정을 `.crossplay-profile.json`(스키마 `crossplay-forge-profile/v1`, 최대 512KB)으로 내보내기/불러오기 — 엄격 검증 · 한국어 오류 문장 · 비밀값(EULA·JAR·publicHost 등) 미저장 · 비속어 재검사. 기본 리소스팩 프리셋 4종(`fullbright-gamma` · `server-night-vision` · `engineering-automation` · `ui-optimization-base`) + FAQ 3개 + 설정별 "실시간 적용 vs 서버 재시작" 표와 운영 명령 치트시트(`/reload` 주의 문구 포함).
- **단독 배포 2종 (v12.5)** — `PaperMC_Remote_Standalone_v12.5.zip`(리모컨 전용 13개 파일 · 10,004,517 B · 새 APK 5탭 포함) · `ModConverterPlugin_Standalone_v12.5.zip`(모드 변환기 전용 3개 파일 · 2,722,940 B). Release `v12.5` 자산으로 추가되고 `ReleaseDownload` 에 "뭘 받아야 하는지" 구분 카드로 연결.
- **GitHub Pages HTML 뷰어** — `public/guides/topic-guide.html` · `public/guides/auto-server-guide.html` (ASCII 파일명). `https://khk229241-art.github.io/crossplay-forge/guides/topic-guide.html` · `.../guides/auto-server-guide.html` 로 클릭 한 번에 웹 화면 열림. `TopBar` ☰ · `ReleaseDownload` · `AiModConverterView` 에 **설명서 바로 열기** 버튼 연결. 설명서 CSS 여백·행간·제목 위계 정돈 + `a.back` 링크를 Pages에서 홈으로 자동 전환(404 제거).
- **sandbox_builder 포함 재포장** — `CrossPlay_Extras_v12.5.zip` 에 `sandbox_builder/sandbox_builder.py` · `사용법_왕초보.txt` · `paper_bridge/` 샘플(8개 항목) 추가 → **34개 파일**. `부가기능_구성안내.txt` 의 "향후 추가 예정"을 "포함됨!"으로 갱신. `PaperMC_PC_AllInOne_v12.5.zip` · `crossplay-server-pack.zip` 은 최신 `주제별 정리.html`·`PaperMC_AutoServer_Guide.html` 포함 재포장(server-pack 40개 파일 바이트 동일). `private-feedback-app/` 포함 0건.
- **ZIP 3종 (2026-12-23 갱신)** — `PaperMC_PC_AllInOne_v12.5.zip` **1,858,290 B** `696e186a…329d` · `crossplay-server-pack.zip` **1,859,496 B** `1fa5f017…5fe7` · `CrossPlay_Extras_v12.5.zip` **11,027,449 B** `33b9b596…41cd` (34개 파일) · `guide_by_topic_ko.html` **1,268,960 B** `19ac912e…6b42`.
- **검증** — `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공 · 로컬 FAQ Playwright **102/102** · 설명서 HTML 3종 **60/60** · Release 자산 13개 비로그인 GET **13/13 HTTP 200 & SHA-256 일치** · 라이브 Playwright(PC 1280×900 + 모바일 390×844) 통과.


### 🚀 2026-12-23 최종 통합 — Geyser Extension · 설명서 왕초보 개편 · Pages AI 모드 변환기 탭 · 5방면/7영역 검증

- **Chunk E / 출력 모드 선택 (PC ↔ 플러그인 동일 구조)** — `Geyser Extension` 스캐폴드(`geyser_ext/extension.yml` + `geyser_ext/src/main/java/com/geonhu/geyserext/*BridgeExtension.java`, 공식 Geyser API `GeyserDefineCustomItemsEvent` + `NonVanillaCustomItemDefinition` 기반 — 비-바닐라(모드) 아이템 등록, Geyser API 2.9.3+/권장 2.11.0+). 출력 모드 5종: `full`(A~E 전체 통합, 기본) · `rp-mapping` · `paper-plugin` · `bedrock-addon` · `geyser-extension` (PC `--ai-output-mode` · 플러그인 `/mc ai-rebuild ... [mode]` · `config.yml ai.output-mode`, 패리티는 모드 기준으로 정규화)
- **BedrockBundler 연동 안내** — Nexo/ItemsAdder 서버용 요구 사항(Java 21+ · Paper 1.21.4+ · Geyser 2.11.0+ · Nexo 1.29+/ItemsAdder 4.0.x)과 4단계(plugins/ 배치 → `enable-custom-content: true` → 확장 자동 설치 → 재시작)를 리포트·설명서·웹 UI·플러그인 사용법에 반영, `analysis_blueprint.json > integrations.bedrockbundler` 에 기록
- **검증** — `pyflakes` 0 · Python 회귀 165/165 · PC 파이프라인 233/233 · Java 530/530(188+135+207) · PC↔플러그인 패리티 15/15 · Paper 1.20.4 E2E(청크 A~E PASSED · 통합 PASSED_2X) · `JAVA_HOME` 미지정 source zip 재빌드·재테스트 530/530
- **Java(PC) vs Bedrock(모바일) 비교 예시 도식** — `public/images/java-vs-bedrock-flow.png` (Playwright HTML→PNG, 2880px 선명 렌더, "이해용 구조 비교 예시 도식 (실제 게임 캡처 아님)" 정직 표기) · `주제별 정리.html` · `PaperMC_AutoServer_Guide.html` · `PaperMC_v12.2_QuickStart.html` 에 base64 인라인 삽입
- **모든 설명서 왕초보 개편** — `1순위 설명서.txt` · `필수_준비물_및_유의점_가이드.txt` · `주제별 정리.html` · `PaperMC_AutoServer_Guide.html` · `PaperMC_v12.2_QuickStart.html` · `ModConverterPlugin_설치및사용법.txt` · `README.md` · `CHANGELOG.md` · `부가기능_구성안내.txt`
  - 상단 **필수 vs 선택 설치 체크리스트** · 로컬 LLM 2줄 안내(무료 · RAM/VRAM · 연동 범위) · 1줄 용어 풀이(enable-custom-content · BedrockBundler · Geyser Extension · Ollama · 환경 변수 · CMD/PowerShell/.bat)
  - 복사-붙여넣기 4단계 + 정확한 파일 경로 + 바꾸기 전 vs 바꾼 후 코드 + HTML 1클릭 `복사` 버튼
  - 5단계 AI 파이프라인 · 복합 라우팅 · 토큰 예산 6종 · parity_score 90% 기준선 · UNCONVERTIBLE_STOP(`[다시 시도 / 수동 전환 / 포기]`) · Stage 1 분석이 필요한 이유 3가지 · 결과물 공유 방법(`output/<모드ID>/` zip 공유, 원본 .jar·API 키 포함 금지) · 무거운 모드 사전 판별
- **GitHub Pages `AI 모드 변환기` 탭** — `src/components/AiModConverterView.tsx` (실행 환경 PC/플러그인 · 출력 모드 5종 · 프로바이더 7종 · 복합 라우팅 토글 · 예산 6종 → 즉시 명령어 생성 + 1클릭 복사 · 재시도 프리셋 버튼 · 필수/선택 체크리스트 · 웹 가능 vs 설치 필요 2열 표 · 비교 도식 · 다운로드 링크 6종) · 기존 탭/모달/비속어 필터 100% 보존
- **ZIP 3종 재포장** — `PaperMC_PC_AllInOne_v12.5.zip` **1,858,290 B** `696e186a…329d` (server-pack 40개 파일 바이트 동일) · `crossplay-server-pack.zip` **1,859,496 B** `1fa5f017…5fe7` · `CrossPlay_Extras_v12.5.zip` **11,027,449 B** `33b9b596…41cd` (34개 파일 — 최신 변환기·플러그인·설명서·APK·`부가기능_구성안내.txt`(향후 `sandbox_builder.py` 예정 1줄 포함))
- **Release `v12.5` 자산 13개 교체** — 크기·SHA-256 전부 갱신 · 비로그인 GET HTTP 200 및 교체본 SHA-256 일치 확인 · `main` 푸시 → `Deploy GitHub Pages` 성공 · 라이브 Playwright(PC 1280×900 + 모바일 390×844) 검증
- **저장소 위생** — `.gitignore` 에 `*.jar` · `*.zip` · `*.apk` 추가(바이너리 실행물 git 커밋 금지)


### 🧩 `mod_converter.py` v12.5 — 업그레이드 · 안전성 · 최적화

- **Zip-bomb 방어** — 엔트리 15,000개 / 단일 64 MB / 누적 256 MB / 압축률 100x 초과 차단
- **경로 탈출 차단** — `..`, `C:\`, `\0`, Windows 예약명, 심볼릭 링크 거부
- **변환 지원 확장** — `quilt.mod.json`, 멀티라인 TOML(`${file.jarVersion}` 치환), `blockstates/*.json`, 레시피 7종(stonecutting 포함)
- **Geyser 호환** — v2 식별자 정규화, `custom_model_data` 충돌 해결
- **손상·0바이트 자산 제외**
- **검증** — `mod_converter.py` v12.5 **165 / 165** + 교차 패리티 **112 / 112** 통과 (파일 170,666 B)

### 📱 `PaperMC_Remote_v12.5.2.apk` (앱 v12.5.2 · 최신) · `PaperMC_Remote_v12.5.apk` (이전 v12.5 보존)

- **v12.5.2 (2026-12-25)** — `versionName 12.5.2` · `versionCode 6` · **9,680,748 B** `461ccf5b…9942` · 테스트 **349/349** · 같은 v2 서명(`8c71b9fb…654b9`)이라 덮어 설치 · 🆕 대시보드 **「커맨드 블록 자동 생성」 카드**(한국어 자연어 → Java 1.21 명령어 · 규칙 엔진 100% 자체 동작 + 선택형 AI 보조·폴백) · 🆕 **「🔇 서버가 시끄러울 때?」 접이식 도움말**(팬 소리 · 콘솔 로그 도배 딱 2항목 · `gamerule` 없음) · 소스 ZIP `papermc-remote-android-v12.5.2.zip` **293,916 B** `99f54ab5…81c6`(61개 항목).
- 아래는 v12.5 당시 기록입니다.

- `versionName 12.5` · `versionCode 4` · **기존 v11·v1.1.0과 같은 서명 키라 덮어 설치 가능**
- 프로토콜 100% 유지: HTTP `8765` · `X-PIN` · `GET /api/status` 6필드 · `POST /api/backup` · UDP `8766` · `mcremote://connect` · Bluetooth SPP RFCOMM 채널 4
- **안정화** — 중복 요청 방지(`InFlightGuard`) · 백그라운드 배터리 보호(`ON_START`/`ON_STOP`) · HTTP 응답 1 MB 상한과 스트림 누수 방지 · BT 소켓 `Mutex` 직렬화 · IPv6/포트 범위 딥링크 강화
- **보안** — PIN 입력 마스킹(보기/숨기기 토글) · 로그/오류 문구 PIN redaction · `allowBackup=false`
- **모던 UI 개편** — Material 3 · Jetpack Compose 매트 UI: `MC` 모노그램 헤더 · 상태 칩(온라인/대기/오프라인) · 2×2 지표 타일 · 다크 로그 콘솔(테마 무관) · `ModalBottomSheet` 연결 설정(Wi-Fi/블루투스 세그먼트 · 최근 PC 칩 · PIN 보기/숨김) · 밤/낮 테마에 따른 상태바·내비게이션 바 명도 자동 전환
- **최적화 · 편의** — 최근 연결 PC 3개 칩 · 로그 키워드 필터 / 200줄 상한 · 상단 `ConnectionBanner` 원클릭 재시도
- **🆕 `알림` 탭** — 상단 세그먼트 `대시보드` / `알림` / `로그`. 서버 열림·꺼짐, 연결 끊김/재연결, Java(25565)·Bedrock(19132) 포트 닫힘, 월드 백업 성공/실패, HTTP/BT 오류, 서버 로그 오류(`ERROR`/`Exception`/`OutOfMemory`/`FATAL`/`SEVERE`/`Caused by`)를 실제 상태 변화 순간에만 자동 기록(같은 알림 5분 중복 방지 · 최근 100건 · 64,000자 JSON 상한) · 안 읽은 개수 배지 · `모두 읽음 처리`/`알림 지우기` · 필터 `전체/오류/연결/백업` · 카드마다 `AI로 원인 찾기` 버튼.
- **🆕 AI/LLM 오류 자동 진단 (`AiDiagnosticsHelper`)** — 프로바이더 7종(Claude · Gemini · DeepSeek · OpenAI · Ollama(로컬) · LM Studio(로컬) · OpenAI 호환 URL), 로컬 모델 자동 감지(`/api/ps → /api/tags → /v1/models`), 오류 감지 시 최근 오류 로그 40줄을 보내 **`원인` + `바로 해볼 해결 단계 1→2→3`**으로 표시. 전송 전 PIN(6자리)·API 키(`sk-…`/`AIza…`/`Bearer …`)·Authorization/x-api-key 헤더·`?key=`·IPv4 일부(`192.168.•.•`)를 자동 마스킹하고, API 키는 `API 키 저장`을 켰을 때만 `SharedPreferences`에 남깁니다(끄면 즉시 삭제). 같은 오류 자동 요청은 10분에 1회 · 폰에서 `localhost`는 닿지 않으므로 PC의 LAN IP(예: `http://192.168.0.10:11434`)를 안내합니다.
- **10가지 관점 개선** — `LazyColumn` 전환과 remember 캐시(성능) · HTTP `use{}`/`disconnect()`·512KB 상한·모든 Job `onCleared()` 취소(메모리) · 10→20→40→최대 60초 지수 백오프와 타임아웃 일관화(네트워크 복구) · `inForeground` 일시정지 유지(배터리) · 마스킹(보안) · 브리지 400/403/429 + AI 401/402/403/404/429/5xx 한국어 오류(오류 처리) · 탭/필터/검색어/AI 설정 `UiState` 유지(상태 복원) · 모든 터치 타겟 48dp 이상·semantics(접근성) · WCAG 4.5:1+ 대비·`tabular-nums`·safeDrawing/imePadding(UI 일관성) · JDK 17 오프라인 빌드·apksigner v2 서명 인증서 일치(빌드 무결성).
- **단위 테스트 214 / 214 통과** (최종 빌드 — v12.2 63개 → v12.5 105개[96 + 모던 UI 9] → +34개: `NotificationStoreTest` 19 · `AiDiagnosticsHelperTest` 14 · `UiPaletteTest` 10 → **+44개**: `AdaptiveTunerTest` 35 · `AdaptiveBridgeIntegrationTest` 9)

### 🛡️ 보안 · 취약점 점검

- Rust `zip 2.6.1 → 9.10.0`, `apps/desktop` `electron 39 → 45.8.2` + `overrides`
- 로컬 · OSV 취약점 **0건**
- Rust 브리지 3종(Windows `.exe` · Linux x86_64 · Linux aarch64)과 **Desktop Setup EXE**(`apps/desktop` Electron 앱, Actions 아티팩트 `crossplay-forge-windows`) GitHub Actions 빌드 **성공**
- `build-exe.yml`(Windows EXE) · `pages.yml`(GitHub Pages) 워크플로가 저장소 루트 `.github/workflows/`에 추가되어 **Server EXE** `PaperMC_PC_Server_v12.5.exe` 아티팩트(`PaperMC_PC_Server_v12.5_exe`, GitHub 로그인 필요 · Release 자산 아님) 빌드와 Pages 자동 배포가 동작합니다

### 📦 PC 통합 패키지 v12.5 구성 (2026-12-22 갱신본)

- **설명서 개편** — 옛 `사용설명서.txt` · `manual.html` 을 빼고 **`1순위 설명서.txt`**(총괄 길잡이 · 3줄 요약 · 시작 5단계 체크리스트 · FAQ, 70,856 B)와 **`주제별 정리.html`**(브라우저용 상세 매뉴얼 v12.5, 703,524 B)로 교체
- **라우팅·파일명 반영** — `viewer.py` 정적 파일 허용 목록을 `/주제별 정리.html` 로 바꾸고 한글 퍼센트 인코딩 경로를 `urllib.parse.unquote` 로 비교, `dashboard.html` 버튼·`start_all.bat` [10] 메뉴·`설명서_바로열기.bat`·`필수_준비물_및_유의점_가이드.txt`·`PaperMC_AutoServer_Guide.html` 이 새 파일명을 가리키게 정리
- **버전 표기 v12.5 통일** — `viewer.py` `APP_VERSION` · `error_advisor.py` · `dashboard.html` · `mobile_app.html` · `bluetooth_bridge.py` · `mobile_bridge.py` · `resource_pack_converter.py` · 실행 `.bat` · `start_server.ps1` · `oracle_cloud/` · `build_exe.bat`(EXE 이름 `PaperMC_PC_Server_v12.5.exe`)
- `mod_converter.py` 는 v12.5 그대로(170,666 B, v12.2의 132,268 B → v12.5)
- `server-pack/` 83개 파일은 새 `PaperMC_PC_AllInOne_v12.5.zip` 안 83개 파일과 **바이트 단위로 동일**합니다(`crossplay-server-pack.zip` 도 같은 내용, 디렉터리 엔트리만 추가).
- 따라서 v12.2의 PC 수정 사항이 그대로 들어 있습니다.

<details>
<summary>v12.2에서 이어지는 PC 변경 사항 펼쳐 보기</summary>

- **PaperMC 자동 다운로드 Fill v3 교체** (`start_server.ps1`) — 종료된 `api.papermc.io/v2` 대신 `fill.papermc.io/v3/.../builds?channel=STABLE` 조회 + `server.jar` SHA-256 검증(불일치 시 임시 파일 삭제·실패), 실패 시 수동 다운로드 안내
- **로컬 CSRF / DNS 리바인딩 방어 + 웹훅 마스킹** (`viewer.py`) — POST `Host`·`Origin`·`Sec-Fetch-Site`·`Content-Type`·`Content-Length` 검사, GET `Host` 검사, `/api/status` 는 `has_webhook` + `webhook_masked`(끝 4자리)만 반환
- **G1 자동 튜닝 플래그 위치 수정** (`start_server.ps1`) — `$g1Flags` 를 `-jar server.jar nogui` **앞**으로 이동
- 미리보기 모바일 탭 링크 `403 → 8765`, 접두어별 백업 정리(`world_backup_*` 7 · `world_mobile_*` 5 · `world_bt_*` 5) + 원자적 백업/복원 롤백, 오프라인 LAN `get_local_ip()` 폴백, PIN 5회 실패 지연, `oracle_connect.bat` ASCII 리다이렉트
- `manual.html` 81줄 · `PaperMC_AutoServer_Guide.html` 33줄 **아코디언 한 줄 리스트 뷰** + 차오르는 스크롤 진행 바 + 브라우저 창 목업 미리보기

</details>

### 🌐 CrossPlay Forge 웹 앱 v12.5

- `src/utils/releaseInfo.ts` · `src/components/ReleaseDownload.tsx` — Release **`v12.5`** 링크·크기·**SHA-256** 반영(직접 첨부 자산 11개: PC zip · `CrossPlay_Extras_v12.5.zip` · 리모컨 단독 zip · 모드 변환기 단독 zip · APK · `ModConverterPlugin-1.0.0.jar` · 플러그인 설명서 · 플러그인 소스 zip · `1순위 설명서.txt` · `주제별 정리.html` · 휴대폰 설명서 · 오래된 크기 표기 4건도 실제 자산 값으로 정정)
- **다운로드 2단계 안내 모달** (`src/components/DownloadFlowModal.tsx` 신규) — 상단 `서버 팩 다운로드` · 빌더 `빠른 설치 팩 (.zip)` 클릭 시 **비속어 검사 통과 후** 모달 오픈(비속어면 기존 빨간 오류 배너로 즉시 차단). 1단계 `맞춤 설정 ZIP 안내`(현재 선택 요약 배지 · **① 기본 풀 패키지 바로 다운로드 (PaperMC_PC_AllInOne_v12.5.zip)** 직링크 버튼 + 1줄 안내 `고정 패키지 · 폼 설정 미반영 · 초보자 바로 실행` · `맞춤 설정 ZIP 다운로드`) → 다운로드 시작 즉시 2단계 `부가 기능 추가 다운로드`(`나머지 부가 기능 ZIP 다운로드 (CrossPlay_Extras_v12.5.zip)` 직링크 · `전체 통합 패키지 보기 (Release v12.5)` · `닫기`). 우상단 `X`(44px) · `ESC` · 바깥 딤 클릭으로 닫힘. 라이브 Playwright 검증 49/49 (PC 1280×900 · 모바일 390×844 가로 넘침 0 · pageerror 0)
- **모던 UI 개편** — 웹 앱은 스티키 글래스 헤더 · pill 탭 · 헤어라인 카드 · 다크 터미널 미리보기로(UI 리디자인 31/31 · 회귀 46/46), Android APK는 Material 3 Compose 매트 UI로 개편(당시 105/105 → 2026-12-23 알림 탭 · AI/LLM 오류 진단 · 10가지 개선 · 3단계 적응형 AI · 5탭 추가로 **214/214**)
- `PaperMC_v12.2_QuickStart.html` — 다운로드 목록 해시·파일명을 갱신본으로 교체
- `index.html` · `metadata.json` · `package.json`(`crossplay-forge@12.3.0`) · `package-lock.json` → `v12.5` 표기 통일
- 제품 화면 미리보기(`ProductPreview`) — 캡처 이미지는 v12.2 실행 화면 그대로 사용(대시보드 UI가 v12.5과 동일하기 때문이며, 캡처 출처를 화면에 v12.2로 명시)
- GitHub Pages 라이브: <https://khk229241-art.github.io/crossplay-forge/>

전체 변경 이력은 [CHANGELOG.md](CHANGELOG.md)를 참고하세요.

---

## 빠른 시작 — PC 통합 패키지 v12.5

1. Release에서 `PaperMC_PC_AllInOne_v12.5.zip` 을 내려받아 `C:\mcserver` 같은 짧은 영문 일반 폴더에 **완전히 압축 해제**합니다. (zip 안에서 bat을 바로 더블클릭하면 실패합니다)
2. **`0_여기만_누르세요_서버시작.bat` 하나만 더블클릭**합니다 — Java 21 · EULA 를 확인한 뒤 대시보드가 열리고 서버가 자동으로 켜집니다. (`.bat` 실행이 처음이라면 `3줄_빠른시작.txt` · `bat_실행방법.txt` 참고)
3. 또는 기존 방식: 준비물 3가지를 직접 넣고 `start_all.bat` → `[1] 대시보드 시작`.
   - **Java 21(64비트)** 설치 — <https://adoptium.net/temurin/releases/?version=21>
   - **PaperMC 코어** — `start_server.ps1` 자동 다운로드(Fill v3 · SHA-256 검증) 또는 <https://papermc.io/downloads/paper> 에서 받아 `server/server.jar` 로 넣기
   - **크로스플레이 플러그인** — <https://geysermc.org/download> 에서 `Geyser-Spigot.jar` 와 `Floodgate-Spigot.jar` 를 `server/plugins/` 에 한 쌍으로 넣기 (Bedrock 26.60+ NetherNet 은 `plugins/Geyser-Spigot/config.yml` 의 `bedrock.transport: nethernet` + 같은 `19132` 번호의 **TCP·UDP 둘 다** 필요 — 대시보드가 시작 시 자동 보정)
3. `start_all.bat` 실행 → `[1] 대시보드 시작` (또는 최초 1회 `build_exe.bat` 으로 만든 `PaperMC_PC_Server_v12.5.exe` 실행, 또는 Actions `build-exe.yml` 아티팩트 사용)
4. 브라우저에 <http://127.0.0.1:8787/dashboard.html> 이 열리면 **`▶ 서버 시작`** → 콘솔에 `Done (X.XXXs)! For help, type help` 확인
5. 끌 때는 창을 X로 닫지 말고 반드시 **`■ 안전 종료`**
6. 휴대폰 리모컨: `모바일앱_실행.bat` 실행 → 검은 창의 PIN/주소를 `PaperMC_Remote_v12.5.2.apk` 앱이나 휴대폰 브라우저(`http://내PC아이피:8765`)에 입력
   (Python 없이 쓰려면 `papermc-bridge-rs` 로 만든 바이너리를 같은 옵션으로 실행해도 Wi-Fi 리모컨(HTTP 8765 · UDP 8766)은 같은 프로토콜로 동작합니다. 단, **Bluetooth(RFCOMM 채널 4) 리모컨은 Rust 브리지에 포함되어 있지 않습니다** — `bluetooth_bridge.py` 전용입니다)
7. 브라우저만으로 빠르게 보고 싶으면 GitHub Pages의 [빠른 시작 페이지](https://khk229241-art.github.io/crossplay-forge/PaperMC_v12.2_QuickStart.html)를 열면 됩니다.
8. (선택) 서버에 **ModConverterPlugin-1.0.0.jar** 를 넣으면 서버 콘솔·게임 채팅에서 `/modconvert help` 로 모드 `.jar` 분석·Bedrock 초안 변환을 바로 쓸 수 있습니다.

## 포트 안내

| 용도 | 포트 | 프로토콜 | 실행 스크립트 |
| --- | ---: | --- | --- |
| PC 대시보드 | **8787** | HTTP (`127.0.0.1`) | `viewer.py` (`start_all.bat` [1]) |
| 휴대폰 리모컨 브리지 | **8765** | HTTP (같은 Wi-Fi) | `mobile_bridge.py` · Rust `papermc-bridge` (`모바일앱_실행.bat`) |
| 휴대폰 리모컨 자동 검색 | **8766** | UDP | `mobile_bridge.py` · Rust `papermc-bridge` |
| 마인크래프트 PC(Java) 접속 | **25565** | TCP | PaperMC |
| 마인크래프트 모바일(Bedrock) 접속 | **19132** | **TCP + UDP** | GeyserMC + Floodgate — NetherNet 시그널링(TCP 19132) + 게임(UDP 19132) |
| 블루투스 리모컨 (RFCOMM 채널 4) | — | Bluetooth SPP | `bluetooth_bridge.py` |

> 대시보드(8787)와 휴대폰 리모컨(8765)은 포트가 달라 **동시에 켜도 충돌하지 않습니다.**
> 8787이 이미 쓰이면 대시보드가 다음 빈 포트(8788~)를 자동으로 찾아 안내합니다.
> **Bedrock 26.60+ NetherNet**: 모바일은 `19132/TCP`(시그널링=서버 찾기)와 `19132/UDP`(게임)를 **둘 다** 씁니다. `firewall.bat` 이 TCP·UDP 19132 를 모두 열고, Geyser `config.yml` 은 `bedrock.transport: nethernet` 이어야 합니다. TCP가 막히면 `Terracotta`(`InitialConnection-149`), UDP·NAT면 `Door`(`InitialConnection-83`) 오류가 납니다.

---

## 저장소 구성

```
.
├── src/                     CrossPlay Forge 웹 앱 (React + Vite + Tailwind)
│   ├── components/          ServerBuilderView · ServerUpgraderView · OptimizationGuideView ·
│   │                        NetworkGuideView · MobileInviteView · LiveDiagnosticsView ·
│   │                        TopBar · ScrollProgressBar · ProductPreview · ReleaseDownload(v12.5) ·
│   │                        SmartAppControlNotice (스마트 앱 컨트롤 GUI+CMD 안내) · NeoForgeVelocityCard (서버 엔진·듀얼 서버 선택)
│   │                        DownloadFlowModal (다운로드 2단계 안내 — 맞춤 ZIP → 부가 기능 ZIP) · DownloadModeGuide
│   │                        ProfileAndPacksPanel (프로필 저장·불러오기 · 기본 프리셋 4종 · 실시간/재시작 표)
│   ├── data/                helpTopics (☰ 28주제) · defaultPacks (기본 리소스팩 프리셋 4종 + FAQ)
│   ├── utils/               configGenerator · optimizationGenerator · serverUpgrader · releaseInfo(v12.5) ·
│   │                        defaultCatalog (내장 표준 카탈로그 + 브라우저 API 조회) ·
│   │                        bundleBuilder (JSZip 클라이언트 ZIP) · profanityFilter (비속어·패드립 차단) · clipboard
│   │                        profileIO (crossplay-forge-profile/v1 저장·불러오기) · applyModeInfo (실시간 vs 재시작)
│   ├── assets/v12.2/        실행 화면 캡처 2장 (PC 대시보드 2160×1350, 휴대폰 리모컨 960×1600 — v12.2 캡처, 대시보드 UI는 v12.5과 동일)
│   └── types/
├── server.ts                Express API (/api/catalog, /api/build-bundle, /api/ping-server)
├── index.html · metadata.json · package.json · tsconfig.json · vite.config.ts
├── PaperMC_v12.2_QuickStart.html   GitHub Pages 빠른 시작 페이지 (내용은 v12.5 기준, 파일명은 pages.yml 호환용으로 유지)
├── server-pack/             v12.5 정본 소스 83개 파일 (Release zip과 바이트 단위 동일, 2026-12-23 최종 통합 갱신)
│   ├── 0_여기만_누르세요_서버시작.bat · 0_여기만_누르세요_종료및백업.bat · 1_대시보드_열기.bat (딸깍 1클릭)
│   ├── tools/oneclick_ctl.ps1   bat 도우미 (Java·IP·포트·EULA 점검, 종료+백업)
│   ├── viewer.py            PC 대시보드 서버 (8787) — CSRF/DNS 리바인딩 방어 · 원자적 백업/복원 · --auto-start · 초간단 모드 API
│   ├── dashboard.html       초간단 모드(새 브라우저 기본 ON) · 설정 저장 → 공지 → 자동 재시작 버튼
│   ├── 주제별 정리.html · PaperMC_AutoServer_Guide.html · mobile_app.html
│   ├── mobile_bridge.py · bluetooth_bridge.py · manifest.json · icon-*.png
│   ├── error_advisor.py · mod_converter.py (v12.5) · resource_pack_converter.py
│   ├── start_all.bat · 서버실행.bat · start_server.ps1 · 모바일앱_실행.bat · firewall.bat · build_exe.bat …
│   ├── oracle_cloud/        오라클 클라우드 24시간 서버 스크립트 + 가이드
│   ├── tools/neoforge_config.py · parity_loop_neoforge.py · hardware_autotune.py · velocity_dual_server.py (NeoForge·ViaProxy·parity·Velocity 생성기)
│   ├── velocity_dual_server/  Velocity 2서버 스타터 25개 파일 (start_velocity_all.bat · velocity.toml · tools/apply_profile.ps1 · proxy/ · lobby_backend/ · mods_backend/)
│   ├── 1순위 설명서.txt · 세부 설명.txt (4,961줄) · bat_실행방법.txt · 3줄_빠른시작.txt · 필수_준비물_및_유의점_가이드.txt
│   └── .github/workflows/build-exe.yml   (중첩 폴더 — GitHub Actions가 실행하지 않는 참고용 사본)
├── modconverter-plugin/     ModConverterPlugin v1.0.0 소스 (Java 17 · Paper API, build/ · libs/ 제외)
│   ├── src/main/java/com/geonhu/modconverter/   22개 .java · ModConverterPlugin · ModConvertCommand · ModAnalyzer …
│   ├── src/main/resources/  plugin.yml (api-version 1.20) · config.yml
│   ├── src/test/java/       ModConverterSelfTest (188) · AiRebuildSelfTest (134)
│   └── build.sh · test.sh · README.md · .gitignore (build/ · libs/ 제외)
├── papermc-bridge-rs/       Rust 휴대폰 리모컨 브리지 소스 (Cargo.toml · Cargo.lock · src/ · tests/ · README_KO.txt)
│   └── ci-templates/build.yml   GitHub Actions 빌드 워크플로 템플릿 (Windows .exe / Linux x86_64 / ARM64)
├── legacy/crossplay-forge-server-pack/   v12.1 이전 웹 빌더/데스크톱용 템플릿 (보존용 원본)
├── apps/desktop/            Electron 데스크톱 서버 관리자 스캐폴드
├── apps/android/            안드로이드 동반 앱 안내
├── CHANGELOG.md             버전별 변경 이력 (v12.5 포함)
└── .github/workflows/       build-apps.yml · release-assets.yml · papermc-bridge-build.yml ·
                             build-exe.yml · pages.yml · codacy.yml
```

### `server-pack/` 와 `legacy/` 참고

- `server-pack/` 은 Release `v12.5`의 `PaperMC_PC_AllInOne_v12.5.zip` 안 83개 파일과 **바이트 단위로 동일**합니다(`.zip`·`.apk` 아카이브는 넣지 않았습니다).
- v12.1 이전에 `server-pack/` 에 있던 CrossPlay Forge 웹 빌더/데스크톱용 템플릿 10개 파일
  (`server.properties`, `eula.txt`, `spigot.yml`, `config/paper-world-defaults.yml`, `plugins/.../config.yml`,
  `start-server.bat`, `start-server.sh`, 안내 문서 2종)은 잃어버리지 않도록
  `legacy/crossplay-forge-server-pack/` 에 원형 그대로 보존했습니다.
- `apps/desktop` 은 이 `legacy/crossplay-forge-server-pack/` 을 `extraResources` 로 묶어
  기존 `start-server.bat` 동작을 그대로 유지합니다.

---

## CrossPlay Forge 웹 앱

브라우저에서 크로스플레이 서버 설정을 만들고 바로 `.zip` 으로 내려받는 도구입니다.
라이브 사이트: <https://khk229241-art.github.io/crossplay-forge/>

| 작업 탭 | 내용 |
| --- | --- |
| 서버 빌더 | 서버 이름·버전·포트·인증·최적화 프리셋을 고르고 `server.properties` · Geyser · Floodgate · `start.bat` 미리보기 후 패키지(.zip) 생성 |
| 서버 업그레이드 | 기존 서버 폴더/설정 파일을 불러와 모바일 접속을 막는 충돌 항목 진단·업그레이드 |
| 최적화 · 절전 | 저지연·균형·저전력·저사양 프리셋과 `paper-world-defaults.yml` · `spigot.yml` · JVM 플래그 |
| 네트워크 | playit.gg · 포트포워딩 · LAN 3가지 연결 모드 안내 |
| 모바일 초대 | `minecraft://` 딥링크 + QR 코드 초대장 생성 |
| 접속 진단 | PC(TCP)·모바일(TCP+UDP · NetherNet) 실시간 핑 테스트 |
| AI 모드 변환기 (2026-12-23 신규) | 왕초보 명령어 생성기(실행 환경·출력 모드 5종·프로바이더·복합 라우팅·예산 6종) + 1클릭 복사 · 필수 vs 선택 체크리스트 · 비교 예시 도식 · 5단계 AI 파이프라인/90% 기준선/무거운 모드 판별 안내 · 설명서·플러그인 다운로드 링크 |

v12.5 반영 사항 (웹 앱):

- `releaseInfo.ts` / `ReleaseDownload.tsx` — GitHub Release **`v12.5`** 자산 11개(PC zip · Extras zip · 리모컨 단독 zip · 모드 변환기 단독 zip · APK · `ModConverterPlugin-1.0.0.jar` · 플러그인 설명서 · 플러그인 소스 zip · `1순위 설명서.txt` · `주제별 정리.html` · 휴대폰 설명서)의 링크·크기·**SHA-256**을 정확히 반영하고, 자산 행에 SHA-256을 함께 표시
- `index.html` · `metadata.json` · `package.json`(`crossplay-forge@12.3.0`) · `package-lock.json` 모두 `v12.5` 표기
- **제품 화면 미리보기** (`ProductPreview`) — 실제 캡처는 v12.2 화면(`src/assets/v12.2/`)을 그대로 사용 (v12.5에서 PC 대시보드 UI 변경 없음). 화면에는 캡처 출처를 v12.2로 표시하고, 휴대폰 캡션의 APK 이름만 v12.5·v12.5으로 맞췄습니다.
- `ScrollProgressBar` — 상단 차오르는 스크롤 진행 바 유지
- **비속어 자동 차단 필터** (`src/utils/profanityFilter.ts`) — `serverName`·`motd` 입력 즉시 빨간 경고 + ZIP 생성 강제 차단(웹 · `server.ts` · PC `viewer.py` · `dashboard.html` 동일 기준). 한글/영문 비속어·커뮤니티 은어·성드립/성적 비하·혐오표현 + 가족 지칭(패드립: 어머니·엄마·느금마·ㄴㄱㅁ 등) + 공백·특수문자·숫자·제로폭·반복 자모·초성·자모 약어(보ㅈ·섹ㅅ)·영문 leet(p0rn·s3x)·토큰 분리(f.u.c.k)·두벌식 영문 타자(tlqkf→시발) 우회 검사
- **스마트 앱 컨트롤 안내** (`SmartAppControlNotice.tsx`) — 코드 서명 미적용에 따른 Windows 11 차단 안내(GUI + CMD)를 다운로드 섹션에 강조 표시, `PaperMC_v12.2_QuickStart.html` 링크를 앱 UI에도 연결
- **리모컨 앱 역할 명확화** — `PaperMC_Remote_v12.5.apk`는 게임 접속 앱이 아닌 선택용 원격 관리 앱임을 ReleaseDownload 에 명시
- **모바일 초대 개선** — `minecraft://` 채팅 앱 한계 안내 · 한글 도메인 경고 · 서버 주소/포트/초대 문구 복사 버튼 강화 · 포트 줄바꿈 방지
- **`서버 업그레이드` 탭 수정** — `업그레이드 패치 적용 및 ZIP 받기` 버튼이 업그레이드 override 반영 ZIP 을 즉시 다운로드하고 빌더 미리보기에도 반영
- 생성 런처 수정 — `start-server.bat` PowerShell **TLS 1.2** 설정, `.sh` **Chunky** 다운로드 추가, **spark** 는 Modrinth paper/spigot 빌드 미제공을 정직 안내, `1.20.4` Java 17 안내 정확화, `start.bat` 미리보기 = 실제 생성물 일치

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
- `release-assets.yml` — `v*` 태그 또는 수동 실행 시 웹 앱 빌드 후 `server-pack/` 을 zip(`crossplay-server-pack.zip`)으로 만들어 Release에 첨부
- `papermc-bridge-build.yml` — `papermc-bridge-rs/` 변경 또는 `v*` 태그 시 Rust 브리지 3종을 빌드해 아티팩트 업로드(태그 시 Release 첨부)
- `build-exe.yml` — `server-pack/**` 변경 또는 `v*` 태그 시 Windows에서 PyInstaller로 `PaperMC_PC_Server_v12.5.exe` 빌드(아티팩트 업로드, 태그 시 Release 첨부)
- `pages.yml` — `main` 푸시 시 `vite build --base=/crossplay-forge/` + `PaperMC_v12.2_QuickStart.html` 복사본을 GitHub Pages에 배포
- `codacy.yml` — Codacy 보안 스캔(SARIF 업로드). 현재 `CODACY_PROJECT_TOKEN` 시크릿 미설정이며, 최근 실행은 `in_progress` 상태로 남아 있고 Code Scanning 결과는 비어 있습니다

---

## 검증 결과 (2026-12-22)

| 항목 | 결과 |
| --- | --- |
| `mod_converter.py` v12.5 단위 테스트 | **165 / 165 통과** |
| `mod_converter.py` v12.5 5단계 AI 파이프라인 mock 테스트 | **233 / 233 통과** (Chunk E Geyser Extension · 출력 모드 5종 · BedrockBundler 안내 포함) |
| `mod_converter.py` v12.5 교차 패리티 테스트 | **112 / 112 통과** (별도 5단계 PC↔플러그인 패리티 15/15 필드 일치 · 청크 A~E) |
| `ModConverterPlugin` v1.0.0 자체 테스트 (`modconverter-plugin/test.sh`, JDK 17) | 핵심 E2E **188 / 188** · AI mock 통합 **135 / 135** · 5단계 파이프라인 **207 / 207** = **530 / 530 통과** |
| APK 단위 테스트 (Kotlin/Gradle — 알림 19 · AI 진단 14 · 모던 UI 팔레트 10 · 적응형 튜너 35 · 브리지 통합 9 포함) | **214 / 214 통과** |
| 보안 점검 (로컬 `npm audit` · `cargo audit` · OSV) | **취약점 0건** (Rust `zip 9.10.0`, `apps/desktop` `electron 45.8.2` + `overrides`) |
| GitHub Actions Rust 브리지 3종 · Desktop Setup EXE 빌드 | **성공** |
| 웹 앱 타입체크 `tsc --noEmit` | **오류 0건** · AI 모드 변환기 탭 로컬 Playwright PC/모바일 50/50 · ☰ 도움말 메뉴 로컬 Playwright **102/102** · 설명서 HTML 3종 60/60 |
| 비속어·은어·성드립·혐오표현 차단 필터 단위 테스트 (웹 TS + PC `viewer.py` + `dashboard.html`) | 차단 154건 · 정상 이름 통과 43건 **197/197 통과** · TS/Python/JS 3자 동작 일치 401/401 |
| `ModConverterPlugin-1.0.0-source.zip` `JAVA_HOME` 미지정 `./build.sh` · `./test.sh` | 핵심 E2E 188/188 · AI mock 135/135 · 파이프라인 207/207(=530/530) **통과** |
| 웹 앱 프로덕션 빌드 `vite build` | **성공** |
| GitHub Release `v12.5` 자산 18개 URL (비로그인 GET) | **HTTP 200** · 18개 전부 크기·SHA-256 일치 (단독 ZIP 2종 · 세부 설명 · bat_실행방법 포함) |
| 프로필 IO · 프리셋 · 적용 방식 테스트 (`test_profile_io.mjs`) | **61 / 61 통과** |
| `test_neoforge_kit.py` (NeoForge 26.3 · ViaProxy · parity 루프 · Velocity 듀얼 서버 · 하드웨어 자동 선택) | **37 / 37 통과** (복사본 `server-pack/` 기준 재실행) |
| `ws-oneclick/tests/test_bat_safety.py` (정적 `.bat` 전수 + 생성기 + ZIP 3종 내부) | **7 / 7 통과** (새 `start_velocity_all.bat` 포함) |
| 서버 엔진 선택 카드 로컬 Playwright (`NeoForgeVelocityCard`) | **114 / 114 통과** (390×844 · 844×390 · 1280×900 · overflow_px 0 · pageerror 0) |
| `server-pack/` ↔ `PaperMC_PC_AllInOne_v12.5.zip` | 83개 파일 **바이트 단위 일치** (SHA-256 `710a84a1…4bf3`) · `CrossPlay_Extras_v12.5.zip` 공유 65개 바이트 일치 (`8b869786…11c0`) |
| GitHub Pages <https://khk229241-art.github.io/crossplay-forge/> | **HTTP 200** |
| PC 패키지 회귀 (v12.2 기준 — v12.2 zip 40개와 비교해 v12.5 갱신본은 변경 26개 · 삭제 2개(`manual.html`·`사용설명서.txt`) · 추가 2개(`1순위 설명서.txt`·`주제별 정리.html`), 바이트 동일 12개) | `v12_test.py` 247 / 247 · `v122_extra.py` 45 / 45 · `converters_e2e.py` 292 / 292 · Chromium `verify_v122.py` 124 / 124 |
| Rust 브리지 (v12.2 기준, `papermc-bridge-rs/` 변경 없음) | `cargo test` 57 / 57 · 정적 musl 빌드 성공 · E2E 61 / 61 |

## 미확인 사항 (솔직 기재)

아래 항목은 실제 환경에서 아직 검증하지 못했습니다.

- Windows 실기기에서의 `.bat` · PowerShell 5.1(`start_server.ps1`) · `.exe`(PyInstaller) 실행 및 UAC(관리자 권한) 동작
- 실제 Android 16 / HyperOS 3 실기기에서의 `PaperMC_Remote_v12.5.apk`(v12.5) 화면 · 백그라운드 전환 · 실제 Wi-Fi/Bluetooth 연결
- 실제 상용 대형 모드 `.jar`의 `mod_converter.py` v12.5 변환 결과 · Geyser 인게임 접속 · 커스텀 매핑 로드
- 실제 PaperMC 서버 런타임에 `ModConverterPlugin-1.0.0.jar`을 올려 `/modconvert` 명령을 실행하는 통합 검증(JDK 17 컴파일과 자체 테스트 188+134개까지만 확인)
- 외부 AI API(Gemini · DeepSeek · OpenAI 호환) · 실제 Ollama/LM Studio 호출 품질
- Oracle Cloud Always Free VM 실기기 설치 및 운영
- Rust 브리지 Windows `.exe` 링크/실행(CI `papermc-bridge-build.yml` 빌드는 성공했으나 로컬 MSVC 환경에서 재현 검증은 안 함) · ARM64 실행(장비 없음)
- 웹 앱의 실제 접속 서버 대상 `/api/ping-server` 실측(로컬 UI·API 동작만 확인)
- Codacy 보안 스캔 결과 (`CODACY_PROJECT_TOKEN` 미설정, 최근 실행은 `in_progress` 지속)
- 화면 미리보기 캡처는 v12.2 시점 이미지이며 v12.5에서 새로 캡처하지 않았습니다 (PC 대시보드 UI 변경 없음)
- NeoForge 26.3 · ViaProxy 3.5.1 · Velocity 4.4.1 듀얼 서버의 **실제 서버 런타임 접속**(Java/Bedrock 인게임 · Geyser/Floodgate 핸드셰이크 · NeoForge modern forwarding)은 Java·Minecraft 서버가 없는 이 환경에서 검증하지 못했습니다(설정·스크립트 생성, `.bat` 바이트 규칙, `.sh` `bash -n`, 단위 테스트까지만 확인)
- Windows 실기기에서의 `start_velocity_all.bat` · `tools/apply_profile.ps1`(PowerShell) 실행과 `hardware_autotune.py` 의 Windows 메모리 감지 경로는 미검증입니다(Linux 경로만 실측)
- `parity_loop_neoforge.py` 의 실제 외부 AI API 호출은 키가 없어 미검증이며 mock 러너와 키 마스킹 단위 테스트만 확인했습니다. 초안은 완전한 모드 포팅이 아닌 스캐폴드이며 셰이더·클라이언트 3D 렌더링·커스텀 GUI·코어믹스는 `manual_required` 로 분리됩니다
- 웹 카드의 엔진 선택은 안내·복사용이며 서버 팩(ZIP) 생성은 기존 PaperMC 흐름 그대로입니다

---

## 변경 이력

[CHANGELOG.md](CHANGELOG.md) 참고 — v8 · v9 · v10 · v11 · v12 · v12.1 · v12.2 · **v12.5** 및 저장소 정비 내역.

## 라이선스

별도 라이선스 파일은 아직 없습니다. 외부 사용 전 저장소 소유자에게 문의하세요.
