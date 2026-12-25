# Changelog

CrossPlay Forge / PaperMC Crossplay 패키지의 주요 변경 사항을 버전별로 기록합니다.
형식은 [Keep a Changelog](https://keepachangelog.com/ko/1.0.0/)를 참고했습니다.

배포 위치: <https://github.com/khk229241-art/crossplay-forge/releases>
(`.zip` · `.apk` 실행 파일은 저장소에 커밋하지 않고 GitHub Release 자산으로만 배포합니다.)

---

## [v12.5] — 2026-12-24

> 이 절은 v12.5 변경 기록입니다. 아래 `## [v12.3]` 이하는 v12.3 당시의 과거 기록 그대로 보존합니다(역사 기록).

### Added — 🛠️ 2026-12-25 원클릭 네트워크 자동 설정(UPnP/방화벽/CGNAT) · APK v12.5.2 · 단계별 가이드 · UI/UX 3건 · Release `v12.5` 자산 24개 유지

- **🛠️ `server-pack/tools/net_autofix.py`** (순수 Python 표준 라이브러리 · 외부 패키지 0 · 31개 단위 테스트 통과) — 로컬 IPv4 자동 탐지(UDP socket connect 트릭 — 패킷 전송 없음) · 외부 공인 IP 조회(짧은 타임아웃 HTTPS 공개 API 3곳 폴백 · 실패 시 `미확인`) · **SSDP UPnP IGD 자동 탐색 + `GetExternalIPAddress` + `AddPortMapping`(`19132/TCP` · `19132/UDP` · `25565/TCP` — SOAP XML 직접 처리)** · **이중 공유기/통신사 CGNAT 자동 판별**(공유기 WAN IP vs 공인 IP 비교 + 사설 대역 `10.` · `100.64–127.` · `172.16–31.` · `192.168.` 판별) · 로컬 TCP `19132` 시그널링 대기 확인 · **접속 주소 분리 출력**(같은 집 Wi-Fi `내부 IP:19132` vs 다른 집 친구 `공인 IP:19132`) · UPnP 실패/CGNAT 시 다음 조치 안내(공유기 TCP+UDP `19132` 수동 포워딩 · Playit.gg · 오라클 24시간 무료 서버) · `--dry-run` · `--json` · `--check-only` · `--timeout`.
- **🪟 `server-pack/fix_network_auto.bat`** (100% 순수 ASCII + 엄격 CRLF + BOM 0 · 섹션 박스 헤더) — 관리자 UAC 자동 요청 → Windows 방화벽 인바운드 규칙 `19132 TCP` · `19132 UDP` · `25565 TCP` 자동 추가(기존 규칙 delete 후 add 로 중복 방지) → `tools\net_autofix.py` 자동 실행. `0_여기만_누르세요_서버시작.bat` 에 안내 1줄 추가.
- **🐧 `ws-linux-pack/scripts/setup_network_auto.sh`** (0755 · LF · BOM 0 · `bash -n` · shellcheck 경고 0) — ufw 상태 확인 → `19132/tcp` · `19132/udp` · `25565/tcp` 허용(확인 후 · sudo 가능 시) → `tools/net_autofix.py` 실행(대칭). `--apply` · `--show` · `--dry-run` · `--check-only` · `--no-ufw` · `--yes` · `--help`. `LINUX_QUICKSTART.txt` 에 절차·Terracotta(InitialConnection-149) 주의 추가.
- **`tools/safe_updater.py`** 허용 목록 확인 — `tools/net_autofix.py` · `fix_network_auto.bat` · `setup_network_auto.sh` 모두 허용(`is_allowlisted` True) · 기존 보호 경로(`server.properties` · `world/`) 차단 유지(단위 테스트 검증).
- **🪜 웹 `src/components/NetworkSetupStepsGuide.tsx` + `NetworkGuideView` 상단 배치** — 기본 접힘 **4단계**(1 원클릭 자동 설정 실행 · 2 접속 주소 구분 · 3 UPnP 꺼짐 — 공유기 수동 포워딩 · 4 이중 공유기 / 통신사 CGNAT) · 각 단계 개별 `<button aria-expanded aria-controls>` + `모두 펼치기`/`모두 접기` · **순수 CSS `grid-template-rows: 0fr→1fr` + `opacity` 전환**(`prefers-reduced-motion` 에서 `0s`) · 닫힌 패널 `inert` · 44px+ 터치 타겟 · `text-slate-500` 이상 대비 · `lg-glass` 톤.
- **♿ UI/UX 3건** — ① `DownloadFlowModal.tsx` 한국어 IME 조합 중 `Esc`/`Tab` 가드(`if (event.isComposing || event.keyCode === 229) return;`) ② `CommandBlockGeneratorCard.tsx` 단일 토글 `enableToggle`(`role="switch"` · 동적 `aria-checked={enabled}` · `aria-controls`, 기존 `data-testid="cb-enable-toggle"` 유지) ③ `ProfileAndPacksPanel.tsx` `기본 추천` 배지 `bg-emerald-600` → `bg-emerald-700`(WCAG 4.5:1+).
- **📱 APK v12.5.2 반영** — `PaperMC_Remote_v12.5.2.apk` **9,680,748 B** · SHA-256 `461ccf5bbe0d43a0bfbb7dcbc5d5d7aeaa7471b242a9d40c8479be411e2d9942` (versionCode 6 / versionName 12.5.2 · 단위 테스트 349/349 · 같은 v2 서명 `8c71b9fb…654b9`) + 소스 ZIP `papermc-remote-android-v12.5.2.zip` **293,916 B** · SHA-256 `99f54ab5f46c14c86897292e15867072f5f43112517191ef21301224788b81c6`. Release `v12.5` 의 `v12.5.1` APK·소스 자산을 `v12.5.2` 로 교체(24자산 유지 · `PaperMC_Remote_v12.5.apk` 이전 버전 보존 · `v12.3` 18자산 무변경).
- **📦 ZIP 5종 재포장** — `PaperMC_PC_AllInOne_v12.5.zip` **2,253,654 B** `a01719b9…6591`(87개 · `fix_network_auto.bat` · `tools/net_autofix.py` 추가) · `PaperMC_Linux_AllInOne_v12.5.zip` **2,245,248 B** `7b8cbd93…6c8f`(70개 = 공용 61 + Linux 9 · `.sh` 11개 0755) · `crossplay-server-pack.zip` **2,256,442 B** `e413d5df…b86f`(87개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,761,025 B** `f91893ae…89df`(81개 · 공유 69/69 바이트 동일 · APK v12.5.2) · `PaperMC_Remote_Standalone_v12.5.zip` **10,122,596 B** `486bba94…47ef`(APK v12.5.2). `releaseInfo.ts` · `ReleaseDownload.tsx` · `helpTopics.ts` · `ProductPreview.tsx` · `AiModConverterView.tsx` · README · 본 문서 동기화.
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `test_bat_safety.py` **7/7** · `verify_linux_pack.py` **389 PASS / 0 FAIL / SKIP 1** · `test_net_autofix.py` **31/31** · 라이브 Playwright 390×844 / 844×390 / 1280×900(단계별 가이드 기본 접힘 · 개별 펼침 · 모두 펼치기/접기 · CSS 전환 · `overflow_px == 0` · 터치 44px+) · 비로그인 GET 24/24 HTTP 200 + 크기·SHA-256 일치.
- **미확인** — 실제 가정용 공유기 UPnP/CGNAT · 실제 Windows `cmd.exe` `fix_network_auto.bat` 실행 · Android 실기기 v12.5.2 화면.

### Added — 🫧 2026-12-25 웹(Liquid Glass v1 + UI/UX 플레이북) · `.bat` · Linux `.sh` UI/UX 업그레이드 · Release `v12.5` 자산 4종 재업로드

- **🫧 웹 — Liquid Glass v1 경량 CSS 포인트 적용** (`src/components/liquid-glass/liquid-glass.css` 신규 422줄 + `src/index.css` import 2줄 · 순수 CSS · 외부 패키지 0 · WebGL2/`<canvas>` 0 · gzip +1.58 kB) — 상단 CTA `lg-btn-primary` · 활성 탭 렌즈 `lg-tab-active`/`lg-tab-active-mobile` · 히어로(`DownloadModeGuide`)·Release(`ReleaseDownload`)·커맨드 생성기(`CommandBlockGeneratorCard`) 카드 `lg-glass` · 추천 카드(Windows/Linux) `lg-glass-accent` · ON/OFF 스위치 `lg-switch`(`role="switch"`·`aria-checked` 유지) · 모달 `lg-modal` · `@supports not (backdrop-filter)` 불투명 폴백 · 모바일 blur 12px. 기존 문구·`data-testid`·`⭐ 가장 추천`·`X / 10`·`모드+플러그인`(기본 Velocity)·`미지원·알파`·`모드 vs 베드락`·`CrossPlayPack v1.0.0`·`ServerNoiseHelpToggle`(딱 2항목 · `gamerule` 없음)·`OH비` 차단 100% 보존.
- **♿ WCAG 대비 교정** — 흰 배경 위 `text-slate-400`(2.56:1) 33곳 → `text-slate-500`(4.76:1) (`ReleaseDownload`·`CommandBlockGeneratorCard`·`DownloadModeGuide`·`DownloadFlowModal`·`ServerNoiseHelpToggle`·`HelpMenuDrawer`·`ProfileAndPacksPanel`·`AiModConverterView`·`NetworkGuideView`·`MobileInviteView`·`JavaCommandsTabCheatSheet`·`ServerBuilderView`·`AdaptiveModePanel`·`AiConnectionPanel` — `placeholder:text-slate-400` 포함 · 어두운 터미널 안 2곳은 유지).
- **⏱️ reduced-motion 완전 `0s`** — `src/index.css` 전역 `@media (prefers-reduced-motion: reduce)` `0.01ms` → `0s` (+ `animation-delay`/`transition-delay` 0s · `scroll-behavior: auto`).
- **🏬 Apple App Store식 요약 스트립** — `ReleaseDownload.tsx` 상단 `data-testid="release-summary-strip"` : `v12.5` · `Windows · Linux · Android` · `무료 오픈소스` · `24개 자산` (한 줄 · `tabular-nums` · `RELEASE_ASSET_COUNT = 24`) + 주요 제목 `keep-all`/`text-wrap: balance` 유지.
- **🖥️ CLI 메뉴 UX 대칭 반영** — `server-pack/command_block_ai.bat`(순수 ASCII + 엄격 CRLF + BOM 0 · 섹션 박스 헤더 · `[1]`~`[6]` 그룹핑 `[RECOMMENDED]`/`[SETTINGS]`/`[HELP]`/`[EXIT]` · 메뉴 `[6]` 조용한 서버 도움말 = 팬 소리 · 콘솔 로그 도배 딱 2항목 · `gamerule` 없음) · `ws-linux-pack/scripts/command_block_ai.sh`(0755 · 엄격 LF · BOM 0 · `bash -n` OK · 같은 박스 헤더·그룹·`[RECOMMENDED]` 대칭).
- **📦 ZIP 4종 재포장 · Release `v12.5` 자산 24개 유지** — `PaperMC_PC_AllInOne_v12.5.zip` **2,253,654 B** `a01719b9e0624fa9386998c14b34eebc5db56a43b2fe39ed69091720e4446591`(87개) · `PaperMC_Linux_AllInOne_v12.5.zip` **2,245,248 B** `7b8cbd93eeec7794a5428bfcd3ea28b977110fe16a8ceb8df386ad3a80b16c8f`(70개 = 공용 61 + Linux 9 · `.sh` 11개 0755) · `crossplay-server-pack.zip` **2,256,442 B** `e413d5df016c2cd2e2904bcd733cbd0dbe0f22513517e212665f49f13418b86f`(87개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,761,025 B** `f91893ae6da2401e42ae13090c94a1d90481e3cbab9ac6d152de4e38823289df`(81개 · 공유 69/69 바이트 동일). 기존 `v12.3` 18자산 무변경.
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `test_bat_safety.py` **7/7** · `verify_linux_pack.py` **389 PASS / 0 FAIL / SKIP 1** · 라이브 Playwright 390×844 / 844×390 / 1280×900 · 비로그인 GET **24/24 HTTP 200 + 크기·SHA-256 일치**.
- **미확인** — 실제 Windows `cmd.exe`에서 새 `command_block_ai.bat` 실행 · 실제 Linux 터미널 글꼴·색 환경별 박스 정렬.

### Fixed — 🛠️ 2026-12-25 리눅스·윈도우 감사 수정 (H-1~H-4 · M-1~M-4) · Release `v12.5` 자산 4종 재업로드

- **🛠️ 리눅스·윈도우 감사 수정 (H-1~H-4 · M-1~M-4 · 저위험 정리)** — `tools/safe_updater.py` 허용 목록에 `command_assistant.py` 추가(H-1) · `velocity_dual_server/*` 스크립트·`tools/*.py`·`VELOCITY_*`·`*.template` 허용 + `forwarding.secret`·`velocity.toml`·`server.properties`·`eula.txt`·`proxy/plugins/*/config.yml`·`user_jvm_args.txt` 보호(H-4) · 신규 파일 권한 ZIP `external_attr` 0644/0755(M-7) · 롤백 시 비게 된 자동 생성 폴더 정리 · `update_pack.sh` 모든 하위 `.sh` 0755 보정(H-4) · Linux 전용 **`command_block_ai.sh`** 래퍼 추가(H-2) · `LINUX_QUICKSTART.txt` 「🔇 서버가 시끄울 때? — 2가지」 절(H-3) · 파일 수 70개(공용 61 + Linux 9)·`.sh` 11개·chmod 안내·Java 25 병기(M-6·M-8·L-2) · `tools/adaptive_tuner.py` 로컬 LLM 자동 감지 `/api/ps→/api/tags→/v1/models`(M-1) · `base_url` https/로컬 http 검증(M-2, `mobile_bridge.py` 400 `AI_BASE_URL_REJECTED`) · `mod_converter.py`·`adaptive_tuner.py` 3xx 리다이렉트 시 키 헤더 유출 차단(M-3) · `command_assistant.py` `밤→낮`/`낮→밤`/`밤 -> 낮` 인식(M-4) · Claude `max_tokens` 유지(L-3) · DeepSeek `thinking disabled`(L-4) · `server/logs/latest.log` 경로(L-10) · 토글 단독 실행 도움말 생략(L-9) · `start_server.sh` `local_ip()` 폴백(M-11) · UA `12.5-Linux`(L-1) · 검증: `pyflakes` 0 · `verify_linux_pack.py` **389 PASS / 0 FAIL / SKIP 1** · AI 감사(mock) **77/77** · v12.3→v12.5 업데이트 실증 30/30 · `test_command_assistant.py` 37 passed(+65 subtests) · `test_mod_converter_v2.py` 18 passed · `test_safe_updater.py` 37 passed(+8 subtests) · `test_adaptive_tuner.py` 105 passed · `test_bat_safety.py` 7/7.
- **재업로드 자산 4종** — `PaperMC_PC_AllInOne_v12.5.zip` **2,253,654 B** `a01719b9e0624fa9386998c14b34eebc5db56a43b2fe39ed69091720e4446591` · `PaperMC_Linux_AllInOne_v12.5.zip` **2,245,248 B** `7b8cbd93eeec7794a5428bfcd3ea28b977110fe16a8ceb8df386ad3a80b16c8f`(70개 = 공용 61 + Linux 9 · `.sh` 11개 0755) · `crossplay-server-pack.zip` **2,256,442 B** `e413d5df016c2cd2e2904bcd733cbd0dbe0f22513517e212665f49f13418b86f` · `CrossPlay_Extras_v12.5.zip` **11,761,025 B** `f91893ae6da2401e42ae13090c94a1d90481e3cbab9ac6d152de4e38823289df`. Release `v12.5` 자산 **24개 유지** · 기존 `v12.3` 18자산 무변경.

### Added — 🚀 2026-12-25 최종 통합 배포: 커맨드 블록 AI · 모드 변환기 v2 · 서버 소음 도움말 · APK v12.5.2 · Release `v12.5` 자산 22 → 24개

- **📱 APK `v12.5.2` (`PaperMC_Remote_v12.5.2.apk`)** — **9,680,748 B** · SHA-256 `461ccf5bbe0d43a0bfbb7dcbc5d5d7aeaa7471b242a9d40c8479be411e2d9942` · `versionCode 6 / versionName 12.5.2` · 같은 v2 서명(`8c71b9fb…654b9`)이라 덮어 설치 · 단위 테스트 **349/349**(기존 214 + `CommandBlockAssistantTest` 127) · 🆕 대시보드 「커맨드 블록 자동 생성」 카드(한국어 자연어 → Java 1.21 명령어 · 규칙 엔진 + 선택형 AI 보조·폴백) · 🆕 「🔇 서버가 시끄러울 때?」 접이식 도움말(팬 소리 · 콘솔 로그 도배 딱 2항목). 소스 ZIP `papermc-remote-android-v12.5.2.zip` **293,916 B** `99f54ab5f46c14c86897292e15867072f5f43112517191ef21301224788b81c6`(61개 항목). 기존 `PaperMC_Remote_v12.5.apk` 자산은 그대로 보존.
- **🧱 커맨드 블록 AI (PC · `.bat` · 웹)** — `server-pack/command_assistant.py` **81,546 B** `54fedeb6…d6d7`(자연어 → Java 명령어 · 상태 효과 39종 · 로마숫자/레벨/초·분·시간·무한 · 파티클 숨김 · 대상 `@a/@p/@r/@e/@s` · Floodgate `.닉네임` · 반경 `kill` · `summon`/`give`/`time`/`weather`/`gamemode`/`tp`/`title` · 위험 명령 경고 · 인젝션 정제 · Google 검색 링크 · 선택형 AI) · `server-pack/command_block_ai.bat` **2,461 B** `afe7d492…db66`(순수 ASCII + CRLF + BOM 없음 · 메뉴 `[6]` 조용한 서버 도움말 = **팬 소리 · 콘솔 로그 도배 딱 2항목 · `gamerule` 안내 없음**) · 웹 `src/utils/commandBlockAssistant.ts` + `src/components/CommandBlockGeneratorCard.tsx`(ON/OFF 토글 · `localStorage.command_block_enabled` · 예시 칩 6개 · 🤖 AI 생성·다듬기 → 미연결/실패 시 규칙 엔진 폴백 1줄 사유 · Google 검색 폴백 직링크 · 검색 결과 텍스트에서 커맨드 추출(인젝션 제거 · 위험 경고) · `자세한 설명 보기` 기본 접힘) — 서버 빌더 `<JavaCommandsTabCheatSheet />` 바로 아래 배치.
- **🧪 모드 변환기 v2 (`server-pack/mod_converter.py`)** — **427,418 B** `fa9ac986446488ed5cfded135fe76a6700ee17d9ea6c485e526a02037f770e5a` · 고속 사전 판별 `SUPPORTED` / `PARTIAL_BEST_EFFORT` / `UNSUPPORTED_SKIP`(3D `.obj/.gltf/.glb/.bbmodel/GeckoLib` · 셰이더 · 네이티브는 `EARLY_SKIP` — 청크/AI 0회) · 5단계 `StagedModPipeline`(scan → classify → chunk → process · `checkpoint.json` · `--resume` → merge_verify · `parity_report_ko.txt`) · AI 토큰 초과 시 청크 절반 재분할 · zip-bomb 가드 · 레거시 CLI 유지. 웹 `src/utils/modPrecheck.ts` + `ModPrecheckSummaryNote.tsx`(히어로 아래 · 기본 접힘).
- **🔇 서버 소음 도움말 (웹)** — `src/components/ServerNoiseHelpToggle.tsx`(기본 접힘 · **딱 2항목**: ① 본체 팬 소리 → `view-distance=6~8` · `simulation-distance=4~5` 또는 저전력 Eco 모드 ② 콘솔 빨강/노랑 글씨 → `server/logs/latest.log` 끝부분 30줄 또는 캡처 1장 · 인게임 `gamerule` 항목·복사 버튼 없음) — 서버 빌더 배치.
- **📦 ZIP 5종 재포장 · Release `v12.5` 자산 24개(22 + 신규 2)** — `PaperMC_PC_AllInOne_v12.5.zip` **2,253,654 B** `a01719b9e0624fa9386998c14b34eebc5db56a43b2fe39ed69091720e4446591`(87개 파일) · `PaperMC_Linux_AllInOne_v12.5.zip` **2,245,248 B** `7b8cbd93eeec7794a5428bfcd3ea28b977110fe16a8ceb8df386ad3a80b16c8f`(70개 = 공용 61 미러 + Linux 전용 9 · `.bat` 제외 유지 · 검증 389 PASS / 0 FAIL) · `crossplay-server-pack.zip` **2,256,442 B** `e413d5df016c2cd2e2904bcd733cbd0dbe0f22513517e212665f49f13418b86f`(87개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,761,025 B** `f91893ae6da2401e42ae13090c94a1d90481e3cbab9ac6d152de4e38823289df`(81개 · 공유 69/69 바이트 동일 · APK v12.5.2) · `PaperMC_Remote_Standalone_v12.5.zip` **10,122,596 B** `486bba945543d77cdbe23af93722b87c91b170e95bfb82cb405673e7c2b647ef`(APK v12.5.2). 신규 자산 2개 = `PaperMC_Remote_v12.5.2.apk` · `papermc-remote-android-v12.5.2.zip`. 기존 `v12.3` 18자산 무변경.
- **🌐 웹 · 문서** — `src/utils/releaseInfo.ts`(`ANDROID_APK_*` · `ANDROID_SOURCE_ZIP_*` 상수 · 최신 APK 직링크 `v12.5.2` · 자산 23행 = 최신 APK + 소스 ZIP · 해시·크기 동기화) · `ReleaseDownload.tsx` · `helpTopics.ts` · `ProductPreview.tsx` · `AiModConverterView.tsx` · `index.html` · `README.md` · `CHANGELOG.md` · `ANTIGRAVITY_HANDOFF.md` · Release `v12.5` 본문 24개 자산 표.
- **검증** — `npx tsc --noEmit` **0 오류** · `npx vite build --base=/crossplay-forge/` 성공 · `test_bat_safety.py` **7/7** · `verify_linux_pack.py` **389 PASS / 0 FAIL / SKIP 1** · `pyflakes` 0 · 단위 테스트(command_assistant 37 · mod_converter_v2 18 · safe_updater 37 · adaptive_tuner 105 · bat_safety 7/7) 전부 PASS · TS 단위 테스트 152/152 · 비로그인 GET **24/24 HTTP 200 + 크기·SHA-256 일치** · `v12.3` 18자산 무변경 · 로컬·라이브 Playwright 390×844 / 844×390 / 1280×900 (`overflow_px == 0` · 오류 0).
- **미확인** — 실제 Windows `cmd.exe`에서 `command_block_ai.bat` 더블클릭 실행 · 실제 Android 실기기 v12.5.2 화면 · 유료 AI API 실호출 · 실제 마인크래프트 서버에서의 명령 실행 · 실제 대형 상용 모드 jar 로 v2 변환 실측.

### Added — ⚔️ 선택(옵셔널) CrossPlayPack v1.0.0 배포 · Release `v12.5` 자산 18 → 22개 · 웹 선택 다운로드(기본 접힘 안내) (2026-12-24)

- **Release `v12.5` 자산 4종 추가(18 → 22개 · 기존 18자산·`v12.3` 18자산 무변경)** — `CrossPlayPackPlugin-1.0.0.jar` **118,687 B** `33c305ce…fe6d` · `CrossPlayPack_Bedrock.mcpack` **5,550 B** `ad81976b…dcdd` · `CrossPlayPackPlugin-1.0.0-source.zip` **80,361 B** `67923ced…f880` · `crossplaypack_readme_ko.txt` **24,304 B** `aad4e0c0…8a76` (`README_KO.txt` · 저장소 미러 `crossplaypack-plugin/README_KO.txt`). 모드 없이 PC(Java)+모바일(Bedrock) 공통 기능 6종(`custom-items` · `teleport` · `economy-shop` · `mobile-menu` · `quests` · `boss` — 전부 선택식 ON/OFF, 기본 ON · OP `/cpp toggle <기능> on|off` · `/cpp features`) · 모바일 터치 우선(단일 탭 상점 · `/cpp use` 폴백 · `/tpa` 친구 선택 · Floodgate `.닉네임` 매칭) · Geyser custom item 매핑은 선택 · 실게임 미확인.
- **웹 · 문서** — `src/utils/releaseInfo.ts`(`CROSSPLAYPACK_*` 상수 · `CROSSPLAYPACK_ASSETS` 4종 · `CROSSPLAYPACK_FEATURES` · highlight) · `ReleaseDownload.tsx` `⚔️ 선택(옵셔널) — CrossPlayPack v1.0.0` 카드 4장 + 기본 접힘 토글 `CrossPlayPack v1.0.0 기능 6종 ON/OFF · 모바일 터치 호환 안내 보기`(44px+ · `aria-expanded` · `CollapsePanel`) · `README.md` · `CHANGELOG.md` · `ANTIGRAVITY_HANDOFF.md` · `make_release_body.py`/`assets_v125.json` → Release `v12.5` 본문 22개 자산 표. `⭐ 가장 추천` · `X / 10` · `모드+플러그인` 기본 Velocity 2서버 · `미지원·알파` / `모드 vs 베드락` 접힘 · 변경점 접힘 · `OH비` 차단 유지.
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · 비로그인 GET **22/22 HTTP 200 + 크기·SHA-256 일치** · `v12.3` 18자산 무변경 · Deploy GitHub Pages success · 로컬·라이브 Playwright 390×844 / 844×390 / 1280×900 (4링크 · 접힘/펼침/재접힘 · `overflow_px == 0` · 오류 0).

### Added — ⚖️ 웹·.bat·설명서에 「모드 vs 모바일(베드락): 되는 것 / 안 되는 것」 명시 · ZIP 4종 재포장 · Release `v12.5` 5자산 교체 (2026-12-24)

- **웹 — 공용 접이식 안내 `src/components/CrossplayLimitsToggle.tsx` 신규** — 버튼 `모드 vs 모바일(베드락): 되는 것 / 안 되는 것 보기`(기본 접힘 · 44px+ · `aria-expanded`/`aria-controls`)를 「🧩 모드+플러그인」 탭(`dual-crossplay-limits-toggle`)과 `서버 빌더` 하단 참고 영역(`builder-crossplay-limits-toggle`)에 배치.
  - **O 되는 것 (PC·모바일 동시 · 접속만 하면 자동 적용)** — 서버 플러그인(홈/TP · 경제/상점 · TAB · 권한 · 미니게임 · 스킬/퀘스트/보스) · 커스텀 텍스처·이름·효과(`CustomModelData` + 베드락 리소스팩) · 모바일 전용 UI 메뉴(Floodgate `Form`) · 순정 PaperMC + Geyser/Floodgate 크로스플레이.
  - **X 안 되는 것 (베드락 엔진 한계)** — 클라이언트 전용 Java 모드(새 3D 블록/엔티티 · 복잡한 애니메이션 · 셰이더 · Java 엔진 개조) · 남의 컴파일/난독화 `.jar` 자동 재빌드/완벽 이식.
  - **추천 안내** — 모드 없이 `PaperMC 단독`으로 열면 RAM · 충돌 · `ViaProxy` 복잡함 없이 가장 안정적.
- **`.bat` 배너 (`server-pack/0_여기만_누르세요_서버시작.bat`)** — 순수 ASCII + 엄격 CRLF 유지, 시작 배너에 3줄 추가: `[INFO] Bedrock crossplay supports server plugins, basic resource packs, and Floodgate Forms.` · `[LIMIT] Java client mods - 3D/shaders/engine changes - cannot run on Bedrock.` · `[TIP] For easiest setup, use PaperMC standalone without client mods.`
- **설명서** — `server-pack/3줄_빠른시작.txt` 2줄 추가 · `server-pack/1순위 설명서.txt` **107,767 B** `9101facb…6105` (1,376줄 · `[12] PC 모드 vs 모바일(베드락) — 되는 것 / 안 되는 것` 신규).
- **ZIP 4종 재포장** (`zipfile.testzip() == None` · `__pycache__`/`.pyc`/`private-feedback` 0건 · PC↔server-pack 83/83 · Linux 공용 59 미러 · Extras 공유 65/65 바이트 일치) — `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a1…4bf3`(83개) · `PaperMC_Linux_AllInOne_v12.5.zip` **2,181,924 B** `f2e0fa8e…15df`(66개) · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d7…b8a6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786…11c0`(77개).
- **문서 동기화** — `src/utils/releaseInfo.ts`(크기·SHA-256 · `guide_1st_ko.txt` 105 KB · 하이라이트) · `README.md` · `CHANGELOG.md` · `ANTIGRAVITY_HANDOFF.md` · `PaperMC_v12.2_QuickStart.html` · `make_release_body.py`/`assets_v125.json`.
- **Release `v12.5` 교체 업로드(5자산 · 자산 18개 유지)** — PC · Linux · server-pack · Extras · `guide_1st_ko.txt` 교체, 비로그인 GET **18/18 HTTP 200 + 크기·SHA-256 일치**. 기존 Release `v12.3` 18자산은 무변경.
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `test_bat_safety_v125.py` 7/7 · `verify_linux_pack.py` PASS 331 / FAIL 0 · `test_safe_updater.py` OK · 라이브 Playwright 390×844 · 844×390 · 1280×900 (새 토글 기본 접힘/펼침/재접힘 · 가로 넘침 0 · 터치 44px+ · 오류 0) · Deploy GitHub Pages success.
- **미확인** — 실제 Windows 실기기 `.bat` 실행 · 실제 인게임 접속.

### Fixed — 🧹 세부 설명.txt 잔여 구 guide_by_topic_ko.html 값 2줄 정리 · ZIP 4종 재포장 · Release `v12.5` 5자산 교체 (2026-12-24)

- **`server-pack/세부 설명.txt` 786행·903행** — 구 `guide_by_topic_ko.html` 크기·해시 표기 2곳을 실제 최신값(**1,268,960 B** · `19ac912e…6b42`)으로 정정(4,961줄 · 384,995 B 그대로, 잔여 구 값 0건). 루트 사본(`detail_guide_ko.txt` · `세부 설명.txt`)도 같은 바이트로 동기화.
- **ZIP 4종 재포장** (`zipfile.testzip() == None` · `__pycache__`/`.pyc`/`private-feedback` 0건 · PC↔server-pack 83/83 · Linux 공용 59 미러 · Extras 공유 65/65 바이트 일치) — `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a1…4bf3`(83개) · `PaperMC_Linux_AllInOne_v12.5.zip` **2,181,924 B** `f2e0fa8e…15df`(66개) · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d7…b8a6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786…11c0`(77개).
- **재검토에서 함께 정정한 구 값** — 4-1 자산 표 3·4·17행(`PaperMC_Remote_Standalone_v12.5.zip` 10,004,517 B `6432cd82…6e43` · `ModConverterPlugin_Standalone_v12.5.zip` 2,722,940 B `ab039621…4884` · `bat_guide_ko.txt` `a13e1d4a…9494`), 4-2 ④⑤, 4-5 단독 배포 파일 크기·해시 7건, 4-3 `viewer.py`(160,206 B) · `dashboard.html`(133,073 B) · `neoforge_config.py`(57,333 B) · `safe_updater.py`(44,752 B) · `remove_firewall.bat`(2,185 B) · `3줄_빠른시작.txt`(864 B) · `PaperMC_AutoServer_Guide.html`(1,124,322 B).
- **`detail_guide_ko.txt`** — 384,995 B `02b2c2ac…e0c3`(4,961줄). `src/utils/releaseInfo.ts` · `README.md` · `PaperMC_v12.2_QuickStart.html` · `ANTIGRAVITY_HANDOFF.md` 새 해시 동기화 + `releaseInfo.ts` `REMOTE_STANDALONE_ZIP_SIZE_BYTES` **10,004,517** 정정.
- **Release `v12.5` 교체 업로드(5자산 · 자산 18개 유지)** — PC · Linux · server-pack · Extras · `detail_guide_ko.txt` 교체, 비로그인 GET **18/18 HTTP 200 + 크기·SHA-256 일치**. 기존 Release `v12.3` 18자산은 무변경.
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `test_bat_safety_v125.py` 7/7 · `verify_linux_pack.py` PASS 331 / FAIL 0 · `test_safe_updater.py` OK · Deploy GitHub Pages success.

### Changed — 🚫 비속어·은어·OH비·가족결합(패드립) 필터 v2 — 웹 · PC 뷰어 · 대시보드 3중 패리티 · 링크 이름 차단 (2026-12-24)

- **필터 v2 (`src/utils/profanityFilter.ts` · `server.ts` · `src/App.tsx` · `src/components/MobileInviteView.tsx` · `server-pack/viewer.py` · `server-pack/dashboard.html`)** — 비속어·은어·혐오·가족 지칭/패드립·성적 표현 사전 확장 + 우회 표기(초성/자모 · 두벌식 영문 타자 · leet · 한영/숫자/시각 결합 `OH비`·`OH미`·`0H미`·`ae비` → 애) 차단. 서버 이름·MOTD(소개 문구)에 더해 **링크 이름(초대 주소·도메인)** 까지 검사하며 모바일 초대는 경고 후 복사·공유·딥링크·QR 생성을 막습니다. 안내 문구 `부적절한 표현(비속어·은어·혐오·가족 지칭/패드립 및 우회 결합 표현)은 서버 이름·소개 문구·링크 이름에 사용할 수 없습니다.` · 테스트 **581/581 차단 · 110/110 오탐 방지** 3종(TS · `viewer.py` · `dashboard.html`) 전부 통과.
- **가이드 4곳 문구 일치 · 재포장 · Release `v12.5` 갱신(자산 18개 유지 · `v12.3` 보존)** — `server-pack/PaperMC_AutoServer_Guide.html` · `server-pack/주제별 정리.html` · `public/guides/auto-server-guide.html` · `public/guides/topic-guide.html` 새 문구 반영 · `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a1…4bf3`(83개) · `PaperMC_Linux_AllInOne_v12.5.zip` **2,181,924 B** `f2e0fa8e…15df`(66개) · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d7…b8a6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786…11c0`(77개 · 공유 65/65) · `guide_by_topic_ko.html` **1,268,960 B** `19ac912e…6b42` 교체 업로드 · `zipfile.testzip() == None` · `__pycache__`/`.pyc`/`private-feedback` 0건 · `test_bat_safety.py` 7/7 · `verify_linux_pack.py` 331 PASS / 0 FAIL · `test_safe_updater.py` 34/34.

### Added — 🌐 모든 마크 버전(1.8.8~26.3+) 열기 · 버전 직접 입력 · 권장 Java 자동 · 친구 모드 `1.21.1` ViaProxy (2026-12-24)

- **웹 — PaperMC 안정 버전 50개 전체(1.7.10~26.3) + 직접 입력 (`src/utils/mcVersion.ts` 신규 · `defaultCatalog.ts` · `ServerBuilderView.tsx` · `DualServerTab.tsx` · `App.tsx`)**
  - `PAPER_VERSIONS` 오프라인 폴백을 2026-12-24 KST Fill v3 실측 STABLE 빌드 50개(1.7.10 · 1.8.8 · 1.9.4 · 1.10.2 · 1.11.2 · 1.12~1.12.2 · 1.13~1.13.2 · 1.14~1.14.4 · 1.15~1.15.2 · 1.16.1~1.16.5 · 1.17~1.17.1 · 1.18.1~1.18.2 · 1.19~1.19.4 · 1.20~1.20.2 · 1.20.4 · 1.20.6 · 1.21 · 1.21.1 · 1.21.3 · 1.21.4 · 1.21.6~1.21.8 · 1.21.10 · 1.21.11 · 26.1.2 · 26.2 · 26.3)으로 확장. **알파 전용 26.4 · 26.4.1 · 26.1.1 · 1.21.5 · 1.21.9 와 Fill v3 에 없는 1.21.2 · 1.20.3 은 목록에서 제외**(직접 입력 시 안내).
  - 실시간 `fetchBrowserCatalog()` 는 상위 12개 버전의 최신 STABLE 빌드만 다시 조회하고 나머지는 검증된 내장 값으로 합쳐(`mergePaperVersionsWithFallback`) 드롭다운이 항상 50개 전체를 유지. `server.ts` `/api/catalog` 도 같은 병합 사용.
  - **버전 직접 입력 칸**(`mc-version-custom-input` · `dual-mc-version-custom`) — 형식 `^\d+\.\d+(?:\.\d+)?$` 만 허용. `1.21.1; rm -rf /` 같은 셸 문자는 차단(빨간 경고 · 설정 미반영). 서버 빌더 ↔ 「🧩 모드+플러그인」 탭이 같은 `config.mcVersion` 을 공유해 양방향 동기화. 빠른 선택 버튼 5개(`1.21.1` · `1.20.1` · `1.16.5` · `1.12.2` · `1.8.8`).
  - **권장 Java 자동 계산 `resolveRecommendedJava()`**: 26.x · 1.20.5+ = 21 / 1.18~1.20.4 = 17 / 1.17 = 16 / 1.12~1.16.5 = 11(구형 모드팩 Java 8 권장) / 1.8~1.11(1.7.10 포함) = 8. 서버 빌더 코어 카드(`core-engine-java`) · 호환 안내(`mc-version-compat`) · 모드+플러그인 상태(`dual-java-note`)에 표시.
  - **버전 호환 안내 자동 분기** — 26.3 미만 모드 서버 = `ViaProxy + Geyser-ViaProxy` 자동 브리지 · 1.16.5 이하 = Geyser 직결 제한 → ViaProxy 필수 · TAB 6.3.0 = 1.20.5~1.21.4 전용 빌드 / 그 외 통합 빌드(1.7.10~26.4) · ViaVersion/ViaBackwards 5.13 = 1.8~26.4 · Floodgate = 26.3 미만 수동 버전 선택 · Chunky 1.5.123 = 26.x 전용(구버전 수동 다운로드).
  - **`bundleBuilder.ts` · `server.ts`** — `buildStartBat`/`buildStartSh`/`buildReadmeGuide` 에 권장 Java · 26.3 미만 ViaProxy · 1.16.5 이하 안내를 자동 반영(순수 ASCII + CRLF 유지). 공식 목록에 없는 직접 입력 버전은 **엉뚱한 Paper jar 를 내려받지 않고** 수동 `server.jar` 안내 출력. Chunky 는 26.x 에서만 자동 다운로드. `index.html` 정적 배지도 `PaperMC 1.7.10–1.21.x · 26.x` 로 동기화.
- **PC/Linux `server-pack/tools/neoforge_config.py`** — `resolve_recommended_java()` · `describe_recommended_java()` 추가, `kit_plan.json` 에 `recommended_java` · `java_label` 출력. `start_neoforge`/`start_paper` `.bat`/`.sh` Java 안내와 `STARTUP_ORDER_KO.txt` 포트 정리에 권장 Java 반영. 26.3 미만 모든 버전(`1.21.1` · `1.20.1` · `1.12.2` · `1.8.8` 등)에서 `viaproxy_bridge/` 자동 생성 유지 + 1.12~1.16.5 Java 8 권장 · 1.16.5 이하 레거시 모드팩 안내(PC 모드 클라이언트 필요 · 클라이언트 자동 변환 없음) 추가. 친구 모드 **`1.21.1`** 빠른 예: `python neoforge_config.py --mc-version 1.21.1 --engine neoforge --out ./kit_1211` → `kit_1211/viaproxy_bridge/start_viaproxy.bat` (Java 21).
- **문서** — `server-pack/1순위 설명서.txt` **107,767 B** `9101facb…6105` (1,352줄 · [11] 신규) · `server-pack/세부 설명.txt` **384,995 B** `02b2c2ac…e0c3` (4,961줄 · 13-14 신규) · `3줄_빠른시작.txt` · `README.md` · `CHANGELOG.md` · `ANTIGRAVITY_HANDOFF.md` · `src/utils/releaseInfo.ts` · `PaperMC_v12.2_QuickStart.html` · Release `v12.5` 본문. 정직 안내: 남의 컴파일·난독화 모드 `.jar` 를 임의로 다시 빌드해 다른 버전에 호환시키는 기능은 넣지 않았습니다.
- **재포장 · Release `v12.5` 갱신(자산 18개 유지 · 기존 `v12.3` 완전 보존)** — `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a11baab04966901554762584cda33620837a7a87491c4ea8646c324bf3`(83개) · `PaperMC_Linux_AllInOne_v12.5.zip` **2,181,924 B** `f2e0fa8e09b9c5ad449bb14b6f2cd5b3aa56135a8e23941134404541a78a15df`(66개) · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d714faf69febac080581d931801b8f0e82872ad75dc334ad1ea168b8a6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786ce52b5afcb8b6c5c6686ea187886d8dc736fc4c14626f827c24311c0`(77개 · 공유 65/65) · `guide_1st_ko.txt` · `detail_guide_ko.txt` 교체 업로드. `zipfile.testzip() == None` · `__pycache__`/`.pyc`/`private-feedback` 0건.
- **검증** — `npx tsc --noEmit` 0 (2회) · `npx vite build --base=/crossplay-forge/` 성공 (2회) · `py_compile`/`pyflakes` 0 · `test_bat_safety.py` 7/7 · `verify_linux_pack.py` 331 PASS / 0 FAIL · `test_neoforge_kit.py` 37/37 + 버전 확장 테스트(TS 165/165 · Python 6/6) · `test_safe_updater.py` 34/34 · 로컬 Playwright 168/168 · 라이브 Playwright 168/168 (390×844 · 844×390 · 1280×900 · `overflow_px == 0` · 오류 0) · Release `v12.5` 비로그인 GET 18/18 HTTP 200 + 크기·SHA-256 일치 · `v12.3` 18/18 보존.
- **미확인** — 실제 Windows 실기기 `.bat`/`.ps1` · Android 실기기 · 실제 서버 런타임(NeoForge/ViaProxy/Velocity 인게임 접속).


### Added — 🧩 「모드+플러그인」 전용 탭(기본 Velocity 2서버) · ⭐ 가장 추천 풀 패키지 배지 · 전체 v12.5 통일

- **새 탭 「🧩 모드+플러그인」 (`src/components/DualServerTab.tsx` 신규)** — 상단 탭 10개(`X / 10`), `서버 빌더` 바로 옆. **기본 엔진 = Velocity 2서버(mods + plugins 둘 다 사용)** · `PaperMC 단독` · `NeoForge 26.3 단독` 선택 필. RAM 프로필 빠른 선택(`자동 감지` 기본 · `16GB 게임 병행` · `16GB 서버 전용` · `저사양` · `고사양`) · MC 버전 선택 + 자동 `ViaProxy` 브리지 상태(`26.3` 미만 안내) · 포트·명령어(`25565/TCP` · `19132/TCP+UDP` · `127.0.0.1:25566/25567` · `/server mods` ↔ `/server lobby`) · Windows(`PaperMC_PC_AllInOne_v12.5.zip`)/Linux(`PaperMC_Linux_AllInOne_v12.5.zip`) 빠른 다운로드 · 상세 설명은 `자세한 설명 보기` 기본 접힘 · 44px+ 터치 타겟 · 390px 가로 넘침 0.
- **공유 상태 (`src/components/engineStore.tsx` 신규 · `EngineChoiceProvider`)** — 엔진·RAM 프로필 상태를 `서버 빌더`의 `NeoForgeVelocityCard` 와 같은 React Context 로 공유(중복 state 없음). 두 화면 중 한쪽에서 바꾸면 다른 쪽에 즉시 반영되며, 서버 빌더 카드 기본값도 Velocity 2서버로 변경했습니다. 엔진·RAM 프로필 선택은 UI 상태만 바꾸며 `ServerConfig` · ZIP 생성 · EULA 가드는 기존과 동일합니다.
- **⭐ 가장 추천 배지** — `ReleaseDownload.tsx`(OS별 통합 패키지 카드 2장 · 통합 자산 행 2개) · `DownloadFlowModal.tsx` 1단계 풀 패키지 버튼 2종(`download-full-package` · `download-linux-full-package`) · `DownloadModeGuide.tsx`(기본 설치 통합 ZIP 카드 — hero·builder) · `DualServerTab.tsx` 빠른 다운로드에 `⭐ 가장 추천` 배지/문구. 맞춤 설정 ZIP보다 먼저 보입니다.
- **전체 `v12.3 → v12.5` 버전 통일** — `src/utils/releaseInfo.ts`(Release URL·다운로드 URL `.../releases/download/v12.5/...`·파일명 `*_v12.5.*`·새 하이라이트) · `index.html` · `metadata.json` · `package.json`/`package-lock.json`(`12.5.0`) · `PaperMC_v12.2_QuickStart.html` · `public/guides/*` · `server-pack/` 문서·스크립트·`.bat`·`.ps1`·`.sh`·`.py` · `.github/workflows/build-exe.yml`(`PaperMC_PC_Server_v12.5.exe`) · `papermc-bridge-rs/README_KO.txt`. 과거 기록(`CHANGELOG.md` 의 v12.3 이하 절 · `ANTIGRAVITY_HANDOFF.md` 의 2026-12-23 이전 날짜 절 · `modconverter-plugin/` 의 "mod_converter v12.3 포팅" 주석)은 역사 기록으로 보존합니다.
- **`server-pack/tools/safe_updater.py`** — 기본 태그 `latest`(GitHub `/releases/latest` 자동 추적)로 바꿔 앞으로의 새 Release 도 이어서 받게 했습니다(`--tag v12.5` 로 고정 가능). v12.3 안의 구 업데이터는 v12.3 으로 고정되어 있으므로 기존 사용자는 한 번만 새 v12.5 패키지를 직접 받으면 됩니다.
- **`PaperMC_Remote_v12.5.apk`** — versionCode `4` · versionName `12.5` · **9,566,052 B** · SHA-256 `d369970ddad17b80462c8f11fb887b855fd8d704af5f6b3e20c3111eb1786e20` · 단위 테스트 214/214 · 같은 v2 서명 인증서(`8c71b9fb…654b9`)라 기존 앱 덮어 설치 가능 · 소스 ZIP `papermc-remote-android-v12.5.zip` **247,756 B** `e166bb31c635fc6b0be8a625f89e53f39e4a3081d525bd9366807655fc7b9a5f`.
- **Release `v12.5` 자산 18개** — ZIP 4종(`PaperMC_PC_AllInOne_v12.5.zip` · `PaperMC_Linux_AllInOne_v12.5.zip` · `crossplay-server-pack.zip` · `CrossPlay_Extras_v12.5.zip`) · 단독 ZIP 2종(`PaperMC_Remote_Standalone_v12.5.zip` · `ModConverterPlugin_Standalone_v12.5.zip`) · `PaperMC_Remote_v12.5.apk` · `ModConverterPlugin-1.0.0.jar` · `ModConverterPlugin-1.0.0-source.zip` · `modconverter_guide_ko.txt` · `guide_1st_ko.txt` · `detail_guide_ko.txt` · `bat_guide_ko.txt` · `guide_by_topic_ko.html` · `mobile_manual_ko.txt` · Rust 브리지 3종. **기존 Release `v12.3` 는 삭제·덮어쓰기 없이 그대로 보존**합니다.
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `test_bat_safety.py` · `verify_linux_pack.py` · `py_compile`/`pyflakes` · ZIP 4종 `zipfile.testzip() == None` · Release 비로그인 GET 18/18 HTTP 200 + 크기·SHA-256 일치 · GitHub Pages `Deploy GitHub Pages` success · 라이브 Playwright 390×844 / 844×390 / 1280×900 (`overflow_px == 0` · 오류 0).

## [v12.3] — 2026-12-22 (2026-12-23 최종 통합: NeoForge 26.3 · ViaProxy · Velocity 2서버 · AI 반복 패리티 루프 · 경고 자동 수정 · `자세한 설명 보기` 접기 · 390px 헤더 · APK 214/214)

### Added — 🐧 2026-12-23 2단계 (최종): Linux 통합 패키지 신규 · 83개 파일 최신 미러 · 🪟 Windows용 / 🐧 Linux용 분리 · Release 자산 18개

- **Linux 통합 패키지 신규 — `PaperMC_Linux_AllInOne_v12.3.zip`** (66개 파일 = server-pack 공용 59개 바이트 미러 + Linux 전용 7개 · **2,167,509 B** `79635086bc05d6bc5e86957f98001b7ae72710cc56751937de7125b6d004eb10`) — `start_server.sh` · `stop_and_backup.sh` · `update_pack.sh` · `ollama_setup_ai.sh` · `ai_autotune.sh` · `firewall_linux.sh` · `LINUX_QUICKSTART.txt` · 최신 1단계 키트의 Linux 파일(`velocity_dual_server/start_velocity_all.sh` · `tools/apply_profile.sh` · `tools/neoforge_config.py` 등) 포함 · Windows 전용 `.bat` 20 · `.ps1` 3 · `.github` 1 제외.
- **`.sh` 9개 전부 `external_attr 0100755`(Unix `create_system=3`) · LF 전용(0 CR) · `bash -n` 통과 · `shellcheck -S warning` 무경고** — `ws-linux-pack/build_linux_pack.py`(mirror 59 + linux-native 7) · `verify_linux_pack.py` **PASS 331 / FAIL 0 / SKIP 1 (332)** · `update_pack.sh` Release Linux 자산명 가드(없으면 rc=5).
- **문서 잔여 구 값 정리** — `server-pack/세부 설명.txt` **379,123 B** `667c27fb5eee1a4b28fdc5aee727370c2288194fd4b0cc5833b884aa194a6af6`(4,893줄 · 54개 → 83개 · 48개 → 77개 · 구 `guide_1st` 해시 `bd515546…` → `b0860794…ae76` · 자산 17 → 18개 · [F군] 키트 29개 파일 사전 · 13-12 섹션 · Windows/Linux 명시) · `주제별 정리.html`/`public/guides/topic-guide.html` **1,265,097 B** `fc8570063710100017460da64f6627734cf1982b54f8a60f74c43f00a698f6c4` · `PaperMC_AutoServer_Guide.html`/`guides/auto-server-guide.html` **1,122,694 B** · `bat_실행방법.txt` **33,617 B** `48a6f99a4c3c26eced58c3b8070128c2ccadc4e08aa7b493bbcb81de47f3ca63`(513줄 · Linux 안내) · `src/data/helpTopics.ts` FAQ · `README.md` · `CHANGELOG.md` · `ANTIGRAVITY_HANDOFF.md` · `PaperMC_v12.2_QuickStart.html` · `src/utils/releaseInfo.ts`.
- **웹 — 🪟 Windows용 (.bat) / 🐧 Linux용 (.sh) 분리 (`src/components/ReleaseDownload.tsx`)** — 다운로드 카드 맨 위 OS별 통합 패키지 2장 카드(`release-os-cards` · `release-os-windows` · `release-os-linux`) · 각 통합 자산 행에 OS 배지(`release-asset-os-pc-allinone` / `release-asset-os-linux-allinone`) · 상세 설명·SHA-256 은 `자세한 설명 보기 / 접기` 기본 접힘 · `releaseInfo.ts` `LINUX_ALLINONE_ZIP_*` 상수 + `'linux-zip'` kind + `RELEASE_ASSETS` 에 Linux 자산 추가 · 새 하이라이트.
- **ZIP 4종 재포장 · Release `v12.3` 자산 18개** — `PaperMC_PC_AllInOne_v12.3.zip` **2,179,875 B** `2f67e8e4f559e048333a3e585d2c105bf0fa064e8f5761a9118a15265122dba7`(83개) · `PaperMC_Linux_AllInOne_v12.3.zip` **2,167,509 B** `79635086bc05d6bc5e86957f98001b7ae72710cc56751937de7125b6d004eb10`(66개) · `crossplay-server-pack.zip` **2,182,663 B** `ebb52b05fd9668ff481cb9ae353f87d80ec42edf0b15c7e16263104bc15cedc6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.3.zip` **11,574,117 B** `9e30977753e61171af65530364dbfce66ba2c57e1ca8a8f49c16341bc8b59778`(77개 · 공유 65/65 바이트 동일) · `detail_guide_ko.txt` · `guide_by_topic_ko.html` · `bat_guide_ko.txt` 교체 업로드 · 비로그인 GET **18/18 HTTP 200 + 크기·SHA-256 일치**.
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `test_bat_safety.py` 7/7 · `verify_linux_pack.py` 331/331(0 FAIL) · 라이브 Playwright 390×844 · 844×390 · 1280×900 · Deploy GitHub Pages success.
- **미확인** — 실제 Linux 서버 런타임 · NeoForge/ViaProxy/Velocity 인게임 · Windows 실기기 `.bat`/`.ps1` 실행.

### Added — 🧩 2026-12-23 1단계: NeoForge 26.3 · 자동 ViaProxy · Velocity 2서버(듀얼 서버) · AI 반복 패리티 루프 · 무설정 RAM/CPU 자동 조절 (83개 파일 · Release 자산 18개)

- **웹 — `서버 엔진 · 듀얼 서버 선택` 카드 (`src/components/NeoForgeVelocityCard.tsx` 신규 · `src/components/ServerBuilderView.tsx` +10줄)** — 1번 카드(서버 기본 설정 · MC 버전) 바로 아래, 2번 카드(인증) 앞에 배치. 선택 필 3개(`engine-choice-paper` · `engine-choice-neoforge` · `engine-choice-velocity`, `aria-pressed`, `min-h-[56px]`): ① **PaperMC** 기본 · 플러그인(기존 흐름 100% 그대로) ② **NeoForge 26.3** 모드 서버 · `mods/` ③ **Velocity 2서버** mods + plugins 동시 · RAM 자동 조절. MC 버전을 `26.3` 미만으로 고르면 `engine-viaproxy-notice` 배너(`viaproxy.yml` · `start_viaproxy.bat` · Geyser-ViaProxy · `127.0.0.1:25568` 자동 생성)가 나타나고 `26.3` 이상이면 숨김. 상세 2개(`engine-detail-toggle` = 포트 격리 · 버전 매트릭스 · 메모리 자동 조절 / `engine-limits-toggle` = AI 반복 비교(parity_score) · 클라이언트 모드 한계)는 `AdaptiveWarningsSection.tsx` 의 `DetailToggle`/`CollapsePanel` 을 재사용해 **기본 접힘**(닫힘 `자세한 설명 보기` · 펼침 `접기` · `aria-expanded` · `aria-controls="<testId>-panel"` · 닫힘 시 `inert` + `aria-hidden` + `visibility:hidden` · 44px+ 터치 타겟). 엔진을 바꾸면 두 토글·복사 상태가 초기화되어 다시 접힙니다. 복사 버튼(`engine-copy-choice`, `min-h-[44px]`)은 `python neoforge_config.py --mc-version <v> --engine <paper|neoforge> --ram-mb <ramGb×1024> --out ./neoforge_kit` 또는 Velocity 선택 요약을 클립보드에 복사합니다(`복사` → `복사됨`/`복사 실패`). **엔진 선택은 컴포넌트 로컬 상태만 바꿔** `ServerConfig` · `configGenerator` · ZIP 다운로드 · 미리보기 탭 · EULA 가드가 기존 PaperMC 흐름 그대로 유지됩니다. 다운로드 안내는 🪟 Windows 먼저(`neoforge_config.py` → `start_neoforge.bat`, 26.3 미만은 `viaproxy_bridge/start_viaproxy.bat` · 듀얼 서버 `velocity_dual_server/` · AI 반복 비교 `parity_loop_neoforge.py`).
- **NeoForge 26.3 크로스플레이 (`server-pack/tools/neoforge_config.py`)** — 26.3 = `Geyser-NeoForge`(2.12.2 build 1351) + `Floodgate-Neoforge`(2.2.7-b69) 직접 연결(`config/Geyser-NeoForge/config.yml` `bedrock.port: 19132` · `transport: nethernet` · `java.auth-type: floodgate` · `25565/TCP` · `19132/TCP+UDP`). **26.3 미만**은 `viaproxy_bridge/` 자동 생성(`viaproxy.yml` `127.0.0.1:25568 → 127.0.0.1:25565` · `target-version <ver>` · `auth-method: NONE` · `start_viaproxy.bat` · `plugins/Geyser/config.yml` · `Geyser-ViaProxy.jar` 자리 · `ViaProxy-3.5.1.jar` 핀 · `MODS_PINS.txt` 에 "Geyser-NeoForge.jar 는 26.3 전용" 명시 · `STARTUP_ORDER_KO.txt` 5단계). `server.properties` · `eula.txt`(`eula=false` 유지) · `user_jvm_args.txt` · `kit_plan.json`(`warnings`/`manual_steps`) 생성. 자동으로 하지 않는 것: 서버 설치 · jar 다운로드 · EULA 동의 · 방화벽/포터 포워딩 · `key.pem` 복사.
- **Velocity 2서버 (`server-pack/velocity_dual_server/` 25개 파일 · `tools/velocity_dual_server.py` 생성기)** — `Velocity 4.4.1` 프론트(`0.0.0.0:25565`, Geyser-Velocity `19132/TCP+UDP` nethernet, floodgate-velocity) → `lobby = 127.0.0.1:25566` Paper 26.3(플러그인 서버) · `mods = 127.0.0.1:25567` NeoForge 26.3(모드 서버) → 게임 안 `/server lobby` ↔ `/server mods`. `start_velocity_all.bat`(순수 ASCII · CRLF · BOM 없음) 더블클릭 하나로 `tools/apply_profile.ps1` 이 RAM·CPU 를 감지해 프로필(Low / 16GB Gaming / 16GB Dedicated / High)을 자동 적용하고 `logs/profile_banner.txt` · `logs/profile.env` · `mods_backend/user_jvm_args.txt` · 양쪽 `server.properties`(view/sim/max-players)를 맞춥니다. 선택 오버라이드 `--profile low|balanced_gaming|dedicated_16g|high|1|2|3|--max-mods`. `forwarding.secret` 은 자리표시자(`REPLACE_WITH_RANDOM_SECRET…`)만 배포하며 첫 실행 때 무작위 48자로 생성(화면·로그 미출력). 백엔드 25566/25567 은 `velocity.toml` `[servers]` 와 `server-ip=127.0.0.1` 로 루프백 전용. 수동 준비물: `velocity-4.4.1-1.jar` · `Geyser-Velocity.jar` · `floodgate-velocity.jar` · `paper-26.3-277.jar` · NeoForge 26.3 · 양쪽 `eula.txt` · Java 25+ · NeoForge modern forwarding 모드(`VELOCITY_FORWARDING_KO.txt`). 안내 `VELOCITY_QUICKSTART.txt` · 핀 `VELOCITY_PINS.json` · `VELOCITY_KIT_MANIFEST.json`.
- **AI 반복 비교 (`server-pack/tools/parity_loop_neoforge.py`)** — `.jar` Stage 1 분석 → `portable`(items · blocks · recipes · commands · events · configs) / `manual_required`(`shader` · `client_3d_render` · `custom_gui` · `coremixin` — 점수 제외 · AI 패치 거부) 정직 분리 → Bedrock behavior pack + Paper 데이터팩 초안 → 라운드마다 원본 spec 과 결정적 `parity_score = round(100 × 구현 portable / 전체 portable)` → AI 패치(allowlist 재검증 · `__proto__`/`constructor`/`prototype` 금지 · 16KB 상한) → 재점수. 종료: `TARGET_REACHED`(목표 기본 90%) · `MAX_ROUNDS` · `STALLED_NO_PROGRESS`(3회 연속 동일 오류/정체). 산출물 `PARITY_DIFF_REPORT.md` · `parity_report.json` · `draft/`. 제공자 `gemini` · `deepseek` · `openai` · `claude` · `ollama`(기본 `crossplay-admin`) · `lmstudio` · `mock` · `auto`. API 키는 환경변수/인자로만 받고 리포트·초안·프롬프트·HTTP 오류에서 마스킹(`***REDACTED***`).
- **무설정 하드웨어 감지 (`server-pack/tools/hardware_autotune.py`)** — stdlib 전용. Linux `/proc/meminfo` · Windows `ctypes GlobalMemoryStatusEx` → `wmic` → `powershell` 폴백 · 기타 `sysconf`. 다섯 프로필(`low` · `balanced_gaming` · `dedicated_16g` · `high` · `max_mods_8g`)과 BOM 배너. `neoforge_config.py` 와 `velocity_dual_server/tools/hardware_autotune.py` 가 같은 규칙 공유.
- **설명서 동기화** — `server-pack/1순위 설명서.txt` **98,694 B** · **1,352줄** (`[3]` 파일 정리 갱신 + `[10] NeoForge 26.3 · 자동 ViaProxy · Velocity 2서버 · AI 반복 비교` 신규 · UTF-8 no BOM + CRLF) · `README.md` · `CHANGELOG.md` · `ANTIGRAVITY_HANDOFF.md` · `PaperMC_v12.2_QuickStart.html`(엔진 카드 신규) · `src/utils/releaseInfo.ts` · Release `v12.3` 본문.
- **ZIP 3종 재포장 · Release `v12.3` 자산 18개 (Linux ZIP 은 2단계에서 추가 완료)** — `PaperMC_PC_AllInOne_v12.3.zip` **2,179,875 B** `2f67e8e4f559e048333a3e585d2c105bf0fa064e8f5761a9118a15265122dba7`(83개 · `server-pack/` 과 83/83 바이트 동일) · `crossplay-server-pack.zip` **2,182,663 B** `ebb52b05fd9668ff481cb9ae353f87d80ec42edf0b15c7e16263104bc15cedc6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.3.zip` **11,574,117 B** `9e30977753e61171af65530364dbfce66ba2c57e1ca8a8f49c16341bc8b59778`(77개 · 새 키트 29개 포함 · 공유 65/65 바이트 동일) · `guide_1st_ko.txt` **98,694 B** `b086079459516b7a7269324f7800522c6d6fc92007aa276cd1ff73f68cd6ae76`. 세 ZIP 모두 `zipfile.testzip() == None`, `__pycache__` · `.pyc` · `private-feedback-app/` 0건.
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `test_neoforge_kit.py` **37/37** (복사본 `server-pack/` 기준) · `test_bat_safety.py` **7/7** (새 `start_velocity_all.bat` 포함 전체 `.bat` + ZIP 3종 내부) · 로컬 Playwright `local_verify.py` **114/114** (390×844 · 844×390 · 1280×900 · `overflow_px == 0` · pageerror 0) · Release 자산 비로그인 GET **18/18 HTTP 200 + 크기·SHA-256 일치**.
- **미확인** — 실제 NeoForge/ViaProxy/Velocity 서버 런타임 접속(Java·Bedrock 인게임 · Geyser/Floodgate 핸드셰이크 · NeoForge modern forwarding), Windows 실기기 `.bat`/PowerShell 실행, Windows 메모리 감지 경로, 실제 외부 AI API 호출은 이 환경에서 검증하지 못했습니다.

### Added — ♻️ 2026-12-23 최종 통합: 안전 자동 업데이터(`update_pack.bat`) · 웹 `로그 파일(.log) 다운로드` · VRAM별 로컬 AI 프리셋(`ollama_setup_ai.bat` · `crossplay-admin`)

- **안전 자동 업데이터 (`server-pack/update_pack.bat` · `server-pack/tools/safe_updater.py`)** — 순수 ASCII · 엄격 CRLF · BOM 없음 메뉴 런처(`[1]` 드라이런 미리보기 · `[2]` 안전 업데이트 · `[3]` 마지막 업데이트 롤백 · `[0]` 종료). GitHub Release v12.3 `PaperMC_PC_AllInOne_v12.3.zip` 의 `digest`(sha256)로 **SHA-256 검증**을 통과한 뒤에만 적용합니다.
  - 보호(절대 덮어쓰기·삭제 안 함): `world/` · `world_nether/` · `world_the_end/` · `plugins/` · `logs/` · `backups/` · `server.properties` · `ops.json` · `whitelist.json` · `banned-*.json` · `usercache.json` · `eula.txt` · `*.env` · `*.key` · `config.local.*` · `.crossplay_pack_sha256`.
  - 갱신 허용 목록 확장: 최상위 스크립트·설명서(`*.bat/*.ps1/*.sh/*.txt/*.html`) + **기능 `.py` 6종**(`viewer.py` · `mobile_bridge.py` · `error_advisor.py` · `mod_converter.py` · `resource_pack_converter.py` · `bluetooth_bridge.py`) + `Modelfile.crossplay` + `tools/*` + `oracle_cloud/*`. 사전 안전 검사(`../` 순회 · 절대 경로 · 심볼릭 링크 · ZIP 폭탄) · `backups/update_YYYYMMDD_HHMMSS/` 자동 백업 + `manifest.json` · 원자적 교체 · 실패 시 자동 롤백 · 바이트 단위 롤백 · 최신이면 ZIP 다운로드 0.
- **웹 `로그 파일(.log) 다운로드` (`src/utils/diagnosticLog.ts` · `AiControlCenterTab.tsx`)** — 🤖 AI 제어판 상단의 1-tap 버튼(44px+ · 사용자가 누를 때만 실행). `crossplay-diagnostic-YYYYMMDD_HHMMSS.log` 로 앱 버전(v12.3) · 브라우저/뷰포트 · AI 제어 상태 · 서버 빌더 설정 요약 · 최근 이벤트 최대 100건을 저장하고, API 키(`sk-…` · `sk-ant-…` · `AIza…` · `gsk_…` · `xai-…` · `ghp_…` · `hf_…` · `AKIA…`) · JWT · `Bearer`/`Authorization` · `apiKey`/`api_key`/`password`/`token`/`secret`/`pin`/`otp` · 한국어 라벨 · URL 자격 증명을 `[REDACTED]` 로 자동 마스킹합니다. 저장 직후 1줄 확인: `"crossplay-diagnostic-….log 저장을 시작했어요 (비밀값 자동 마스킹)."`
- **VRAM별 로컬 AI 프리셋 (`server-pack/ollama_setup_ai.bat` · `Modelfile.crossplay` · `tools/ollama_vram_helper.py`)** — NVIDIA VRAM 자동 감지(5GB 미만 Tier 1 · 7GB 미만 Tier 2 · 11GB 미만 Tier 3 · 12GB+ Tier 4 · 복수 GPU 합산 · 없으면 수동 선택 폴백) → 8개 모델 메뉴(`qwen3:1.7b` · `qwen3:4b` · `qwen3.5:4b-q4_K_M` · `qwen2.5-coder:7b` · `qwen3:8b` · `qwen2.5-coder:14b` · `qwen3:14b`) → `ollama pull` → `Modelfile.crossplay` 생성 → `ollama create crossplay-admin` → `ollama ps`. 오류·경고 자동 수정 전용(허용 키 9개 · 엄격 JSON · `num_ctx` 상한 4096/8192 · world/·비밀값·방화벽 금지).
- **패키지 재포장** — `PaperMC_PC_AllInOne_v12.3.zip` **2,179,875 B** `2f67e8e4f559e048333a3e585d2c105bf0fa064e8f5761a9118a15265122dba7`(83개) · `crossplay-server-pack.zip` **2,182,663 B** `ebb52b05fd9668ff481cb9ae353f87d80ec42edf0b15c7e16263104bc15cedc6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.3.zip` **11,574,117 B** `9e30977753e61171af65530364dbfce66ba2c57e1ca8a8f49c16341bc8b59778`(77개 · 공유 65/65 바이트 동일) · `detail_guide_ko.txt` **379,123 B** `667c27fb5eee1a4b28fdc5aee727370c2288194fd4b0cc5833b884aa194a6af6`(4,893줄) · `guide_1st_ko.txt` **98,694 B** `b086079459516b7a7269324f7800522c6d6fc92007aa276cd1ff73f68cd6ae76` · `bat_guide_ko.txt` **33,617 B** `48a6f99a4c3c26eced58c3b8070128c2ccadc4e08aa7b493bbcb81de47f3ca63` · `guide_by_topic_ko.html` **1,265,097 B** `fc8570063710100017460da64f6627734cf1982b54f8a60f74c43f00a698f6c4`.
- **문서 동기화** — `src/utils/releaseInfo.ts` · `README.md` · `CHANGELOG.md` · `ANTIGRAVITY_HANDOFF.md` · `PaperMC_v12.2_QuickStart.html` · `public/guides/security-and-guide.html` · `server-pack/1순위 설명서.txt` · `server-pack/bat_실행방법.txt` · `server-pack/세부 설명.txt` · `server-pack/주제별 정리.html` · `server-pack/PaperMC_AutoServer_Guide.html` · Release `v12.3` 본문.
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `test_safe_updater.py` 34/34 · `test_diagnostic_log.mjs` 19/19 · `test_ollama_preset.py`+`test_bat_flow_sim.py` 95/95 · `test_bat_safety.py` · `test_adaptive_tuner.py` 101/101 · 라이브 Playwright(.log 실제 다운로드 포함) · Release `v12.3` 자산 18개 · 비로그인 GET 18/18 HTTP 200 + 크기·SHA-256 일치.
- **커밋·배포** — 커밋 `63be25e` · Deploy GitHub Pages run `51334004613` **success** · 라이브 Playwright **63/63 PASS** (`ws-seo-eula/live_final_v123_all_mobile.png`) · Release `v12.3` 자산 18개(7개 교체) · 비로그인 GET **18/18 HTTP 200 + 크기·SHA-256 일치**.

### Added — 🚀 2026-12-23 최종 통합: 경고 자동 수정(웹·BAT·APK) · `자세한 설명 보기` 접기 · 390px 헤더 · APK 214/214

- **웹 경고 자동 수정** — `src/components/aiControlStore.tsx`(`computeFixableWarnings` · `isValidFixValue` · `sanitizeAiFixChanges` · `fixWarning` · `fixAllWarnings` · `aiFixAllWarnings`) · `src/components/AdaptiveWarningsSection.tsx` 신규(공용 경고 섹션 · 개별 `자동 수정` · `모든 경고 일괄 해결` · `🤖 AI로 모든 오류 자동 수정` · `DetailToggle`/`CollapsePanel`).
  - 개별 1-tap `자동 수정`: `geyser_transport`→`nethernet`, `bedrock_port`→`19132`, `bedrock_protocols`→`TCP+UDP`, `view-distance`, `simulation-distance`, `max-players`, `jvm_ram_mb`, `difficulty`, `gamemode`, `tab_enabled` — 그 키 1개만 즉시 수정·경고 제거·변경 건수 갱신.
  - `🤖 AI로 모든 오류 자동 수정`: AI 미연결 → 내장 규칙 엔진으로 즉시 전부 해결 + `"AI 미연결 → 내장 규칙 엔진으로 경고 N건을 자동 해결했어요."` 1줄 안내(선택 `AI 연결하기` 링크 — 연결 패널 강제 열지 않음). AI 연결됨 → 허용 목록·하드 범위·고정값 검증을 통과한 제안만 반영, 실패/브리지 없음/검증 거부 시 규칙 엔진 폴백 + `AI 연결 실패(사유) → …` 안내.
  - **클릭 시에만 실행** — 마운트·탭 전환·`useEffect`·연결 상태 변경 자동 실행 0(Playwright 검증). `최적화·절전` ↔ `🤖 AI 제어판` 같은 공유 store 로 즉시 미러링.
  - `자세한 설명 보기 / 접기`(44px+ · 기본 닫힘 · grid-rows 전환 · 닫힘 시 inert/invisible): 모드 설명·AI 연결 상세/예산·가드레일·변경 요약(무엇을·왜)을 토글 뒤로. `미리보기 (드라이런)` → `계획 미리보기`로 부드럽게 스크롤 + 강조 링(`data-highlighted`).
- **390px 상단 헤더 (`TopBar.tsx`)** — 헤더 좌우 여백·로고/버튼 간격 축소로 `서버 팩 다운로드` 마지막 글자 `드` 잘림 제거(390×844: 버튼 rect.right ≤ 390 · 글자 span 넘침 0) · 탭 스크롤 화살표에 `bg-white/95 backdrop-blur-sm` pill 배경.
- **PC `tools/adaptive_tuner.py`** — `--fix-all` · `--fix KEY` CLI + `collect_fixable_warnings` · `fix_warnings` (같은 허용 목록·하드 범위 재검증 + 타임스탬프 백업 + 롤백 · 방화벽 `bedrock_protocols` 는 차단 행동이라 자동 수정 거부·수동 안내). 신규 테스트 `test_adaptive_fix.py` 15개.
- **`server-pack/ai_autotune.bat`** — 메뉴 `[6] fix all warnings - rule engine, applies with timestamped backup` · `[7] fix one warning key - apply one key with timestamped backup` 추가(100% 순수 ASCII · 엄격 CRLF · BOM 없음 · `chcp 65001 >nul`, `test_bat_safety.py` 7/7 · `test_bat_safety_adaptive.py` 3/3).
- **APK 214/214 · 패키지 재포장** — `PaperMC_Remote_v12.3.apk` **10,051,966 B** `5477fc34fea67a875a0ed1297dde955786b15faaeaded8bd5282ed84e03fe167`(v1.2.0 · versionCode 3 · 같은 v2 서명 키 · 경고 자동 수정 31개 테스트 추가) · `PaperMC_Remote_Standalone_v12.3.zip` **10,009,367 B** `d7bc0eda98fb01196472849ea2d9e71477095c335b259e421e9a5287e159655b`(13개) · `PaperMC_PC_AllInOne_v12.3.zip` **2,179,875 B** `2f67e8e4f559e048333a3e585d2c105bf0fa064e8f5761a9118a15265122dba7`(83개) · `crossplay-server-pack.zip` **2,182,663 B** `ebb52b05fd9668ff481cb9ae353f87d80ec42edf0b15c7e16263104bc15cedc6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.3.zip` **11,574,117 B** `9e30977753e61171af65530364dbfce66ba2c57e1ca8a8f49c16341bc8b59778`(77개 · 공유 65/65) · `detail_guide_ko.txt` **379,123 B** `667c27fb5eee1a4b28fdc5aee727370c2288194fd4b0cc5833b884aa194a6af6`(4,893줄).
- **문서 동기화** — `src/utils/releaseInfo.ts` · `README.md` · `PaperMC_v12.2_QuickStart.html` · `ANTIGRAVITY_HANDOFF.md` · `public/guides/security-and-guide.html` · `server-pack/세부 설명.txt` · `리모컨_단독_설치및사용법.txt` · Release `v12.3` 본문.
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `adaptive_tuner` 101/101 + 신규 15/15 · `test_bat_safety.py` 7/7 · 로컬 Playwright 검증 183개 항목 전부 통과 (390×844 · 844×390 · 1280×900).
- **커밋·배포** — 커밋 `93bd26b` · Deploy GitHub Pages run `51328827496` **success** · 라이브 <https://khk229241-art.github.io/crossplay-forge/> Playwright 검증 183개 항목 전부 통과(390×844 · 844×390 · 1280×900) · Release `v12.3` 자산 18개 · 비로그인 GET **18/18 HTTP 200 + 크기·SHA-256 일치**.


### Fixed — 🧹 2026-12-23 세부 설명.txt·ANTIGRAVITY_HANDOFF.md 잔여 구 해시 정리 + ZIP 3종 재포장

- **잔여 구 값 정리** — `server-pack/세부 설명.txt`(Release `detail_guide_ko.txt`)와 `ANTIGRAVITY_HANDOFF.md` 등 활성 문서에 남아 있던 구 APK·구 Standalone ZIP 해시·크기를 현재 배포값으로 교체했습니다. 활성 문서(`server-pack/`·`src/`·루트 문서) 구 값 검색 **0건**.
- **APK · Standalone 현재값** — `PaperMC_Remote_v12.3.apk` **10,051,966 B** · SHA-256 `5477fc34fea67a875a0ed1297dde955786b15faaeaded8bd5282ed84e03fe167` · 5탭(대시보드/알림/로그/튜너/AI 제어) · **214/214** 테스트 · `PaperMC_Remote_Standalone_v12.3.zip` **10,009,367 B** · SHA-256 `d7bc0eda98fb01196472849ea2d9e71477095c335b259e421e9a5287e159655b`.
- **`세부 설명.txt` 갱신** — Release 자산 표(4-1)를 실제 Release 자산 18개로 정리, 4-2 패키지 5종 비교표 · 4-3 파일 사전(83개 파일·추가 14개 목록) · 4-4 Extras(77개·공통 65개) · 4-5 단독 ZIP 내부 파일 13개 · 11장 APK 절(5탭·214/214)을 최신값으로 동기화. 설명서가 ZIP 안에 포함되어 자기 참조가 되는 3종 ZIP·자기 자신의 해시는 README.md·Release 페이지를 보도록 안내. **4,893줄 유지 · UTF-8 no BOM + CRLF** · 새 크기 **379,123 B** · SHA-256 `667c27fb5eee1a4b28fdc5aee727370c2288194fd4b0cc5833b884aa194a6af6`.
- **ZIP 3종 재포장 (서버팩 83/83 바이트 동일 · Extras 공유 65/65 바이트 동일 · 내부 `세부 설명.txt` 모두 바이트 동일)** — `PaperMC_PC_AllInOne_v12.3.zip` **2,179,875 B** `2f67e8e4…dba7`(83개) · `crossplay-server-pack.zip` **2,182,663 B** `ebb52b05…edc6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.3.zip` **11,574,117 B** `9e309777…9778`(77개). 3종 모두 `zipfile.testzip() == None`, `__pycache__`·`private-feedback-app/` 0건.
- **문서 동기화** — `src/utils/releaseInfo.ts`(ZIP 3종 · `detail_guide_ko.txt` 크기·SHA-256·라벨) · `README.md` · `PaperMC_v12.2_QuickStart.html`(ZIP 3종 카드 · 파일 수 54/77개 · 세부 설명 4,893줄) · Release `v12.3` 본문.
- **Release `v12.3` 자산 교체 (17개 유지)** — `detail_guide_ko.txt` + ZIP 3종 교체 후 비로그인 GET **18/18 HTTP 200** + 크기·SHA-256 일치 전수 확인. 검증: `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `ws-oneclick/tests/test_bat_safety.py` **7/7** 통과 · 커밋 `858e18a` · Deploy GitHub Pages run `51323559067` **success** · 라이브 Playwright **50/50** (390×844 · 844×390 · 1280×900 · pageerror 0 · console error 0 · HTTP≥400 0 · 번들 `assets/index-l5AQwo8i.js`).

### Changed — 🔄 2026-12-23 최종 동기화: 새 APK v1.2.0(5탭 · 3단계 적응형 AI · 214/214) · Standalone ZIP 재포장 · 다운로드 모달 ① 기본 풀 패키지 바로 다운로드

- **새 `PaperMC_Remote_v12.3.apk`** — **10,051,966 B** (약 9.6 MB) · SHA-256 `5477fc34fea67a875a0ed1297dde955786b15faaeaded8bd5282ed84e03fe167` · `versionCode 3 / versionName 1.2.0` · 같은 v2 서명 키(인증서 SHA-256 `8c71b9fb47341fa32a3d338d21d272344e7ceaa64b29ecdb4385719086e654b9` · 덮어 설치 가능) · **214/214 단위 테스트** (기존 139 + `AdaptiveTunerTest` 35 + `AdaptiveBridgeIntegrationTest` 9). **5탭**: 대시보드 / 알림 / 로그 / **튜너** / **AI 제어** — 3단계 스마트 적응형 자동 조절(`rule`/`hybrid`/`ai_delegate` · 예산·라우팅 · 허용 10키 가드레일 · 드라이런·적용·1-click 롤백 · PC 브리지 `POST /api/adaptive/preview|apply|rollback` · 오프라인이면 앱 규칙 미리보기로 폴백) · AI 제어 탭은 튜너와 같은 상태를 공유하며 상단 `API / 로컬 LLM 연동` 버튼 + 상태 알약(미연결 / 로컬 LLM 연결됨(키 불필요) / API 연결됨) · 344dp 미만 하단 탭 가로 스크롤 + `X / 5` 위치 표시 · `apksigner` v2 서명 · `zipalign` 통과 · 소스 ZIP `papermc-remote-android.zip` **230,142 B** `8a86f7f868e439a802666eca38346400d0f3c84d741a18f5028f40bbc2aa6e7e`.
- **`PaperMC_Remote_Standalone_v12.3.zip` 재포장** — **10,009,367 B** (약 9.5 MB) · SHA-256 `d7bc0eda98fb01196472849ea2d9e71477095c335b259e421e9a5287e159655b` · 13개 파일 · `zipfile.testzip() == None`. 새 APK + 최신 `mobile_bridge.py`(33,864 B · `/api/adaptive` API 포함 · `db100e35…2bc3`) · `bluetooth_bridge.py`(12,315 B · TCP 19132 NetherNet 확인 · `258b433d…1c5e`) · `mobile_app.html`(21,247 B · `b259c3c4…9594`) + `리모컨_단독_설치및사용법.txt`(38,555 B · 5탭·새 크기·해시·214/214 반영 · `94a070ed…6c84`) · Rust 브리지 3종 · 실행 `.bat` 2개 · PWA 자산 3개 유지. 단독 ZIP에는 `tools/adaptive_tuner.py`가 없어 튜너/AI 제어 탭은 로컬 미리보기만 동작(실제 적용·롤백은 통합 패키지/Extras의 브리지).
- **다운로드 모달 ① 기본 풀 패키지 바로 다운로드 (`src/components/DownloadFlowModal.tsx`)** — 1단계에서 기존 `맞춤 설정 ZIP 다운로드` 버튼 **바로 위**에 고정 통합 패키지 직링크 버튼 추가: `① 기본 풀 패키지 바로 다운로드 (PaperMC_PC_AllInOne_v12.3.zip)` (`PC_ALLINONE_ZIP_URL` · `target="_blank" rel="noopener noreferrer"` · `data-testid="download-full-package"`) + 1줄 안내 `고정 패키지 · 폼 설정 미반영 · 초보자 바로 실행` · 52px+ 터치 타겟(slate-900 고대비) · 390×844 / 844×390 / 1280×900 가로 넘침 0. `RELEASE_HIGHLIGHTS` 에도 안내 문구 추가.
- **Release `v12.3` 자산 교체 (자산 18개)** — `PaperMC_Remote_v12.3.apk` · `PaperMC_Remote_Standalone_v12.3.zip` 교체 후 비로그인 GET HTTP 200 + 크기·SHA-256 일치 전수 확인.
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · 라이브 Playwright 390×844 모달 확인(`ws-seo-eula/live_modal_fullpack_mobile.png`) · Deploy GitHub Pages success.

### Added — 🤖 2026-12-23 3단계 스마트 적응형 자동 조절 · 🤖 AI 제어판 미러 탭 · `X / N` 탭 카운터/스크롤 힌트

- **웹 — 🤖 AI 제어판 미러 탭** — `src/components/AiControlCenterTab.tsx` · `AiConnectionPanel.tsx` · `AdaptiveModePanel.tsx` · `aiControlStore.tsx` 추가. `App.tsx` 를 `AiControlProvider` 로 감싸고 최적화 탭 하단에 `AdaptiveModePanel`(원래 탭)을 그대로 임베드, `WorkspaceTab`/`TopBar` 에 `🤖 AI 제어판` 탭을 추가했습니다(기존 컨트롤 이동·삭제 없음). 두 탭은 같은 `useAiControl()` 상태를 구독해 모드·제공자·no-cap·예산·라우팅·자동진단·옵트인·계획·백업이 즉시 동기화됩니다. 상단 `API / 로컬 LLM 연동` 버튼 + 상태 알약(`미연결` / `로컬 LLM 연결됨 (키 불필요)` / `API 연결됨`), 로컬·클라우드 프리셋, 연결 테스트/해제, 3모드(rule/hybrid/ai_delegate · 위임은 명시적 옵트인), 드라이런 미리보기·적용·1-click 롤백·가드레일.
- **`X / N` 탭 카운터 + 스크롤 힌트 (`TopBar.tsx`)** — 현재 탭을 `2 / 9` 배지로 표시(탭 목록에서 동적 계산)하고, 탭 스트립이 넘치면 좌우 페이드 + 44px 화살표 버튼을 표시합니다. 화살표로 스크롤, 활성 탭 변경 시 해당 칩으로 자동 이동. 390px 헤더의 버전 배지 겹침도 정리. 데스크톱 탭 버튼 높이를 44px 로 맞췄습니다.
- **PC 서버 팩 · 브리지** — `server-pack/ai_autotune.bat`(순수 ASCII · 엄격 CRLF · BOM 없음 · `chcp 65001 >nul`) · `server-pack/tools/adaptive_tuner.py`(표준 라이브러리만) 추가. `server-pack/mobile_bridge.py` 에 기존 `X-PIN` 인증 재사용 `POST /api/adaptive/preview|apply|rollback` · `GET /api/adaptive/backups` 추가(기존 엔드포인트 무변경 · 64KB 본문 상한 · API 키 비노출 · 변조된 changes 409 거부 · `tools/adaptive_tuner.py` 없으면 503).
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `test_adaptive_tuner.py` 101/101 · `test_bat_safety_adaptive.py` 3/3 · `ws-oneclick/tests/test_bat_safety.py` 통과(새 bat + ZIP 3종 포함) · 브리지 실HTTP 21/21 · 로컬 Playwright 132/132 · 라이브 검증은 Release 자산 교체 후 확인.

### Fixed — 📝 2026-12-23 설명서 3곳 `.bat` 인코딩 문구 정정 (순수 ASCII + CRLF + BOM 없음 + `chcp 65001 >nul`)

- **정정 대상** — 이전 `.bat` ASCII 수정 때 범위 밖으로 남긴 안내 문구 3곳: `1순위 설명서.txt` Q18(“`.bat`은 UTF-8 + chcp 65001”)과 확인 목록의 “`.bat/.txt` 인코딩(UTF-8 BOM 없음)” · `세부 설명.txt` [A-7](“`.bat` 은 UTF-8 + chcp 65001로 만들어짐”) · `주제별 정리.html`/`PaperMC_AutoServer_Guide.html` FAQ #14 `cause` 및 한글 깨짐 행(UTF-8 + `chcp 65001`). 실제와 일치하게 **100% 순수 ASCII + 엄격 CRLF + BOM 없음 + 첫 3줄 `@echo off` / `chcp 65001 >nul` / `setlocal EnableExtensions`**(화면 안내는 영어, 한글 출력은 `.ps1`·Python 담당)으로 수정하고 `public/guides/topic-guide.html` · `public/guides/auto-server-guide.html` 사본도 바이트 동일하게 동기화했습니다. `주제별 정리.html` 의 `cfFaqData` #14 는 `src/data/helpTopics.ts` 와 같은 문구입니다.
- **재빌드 ZIP 3종 · Release 자산 18개** — `PaperMC_PC_AllInOne_v12.3.zip` **2,179,875 B** `2f67e8e4…dba7`(83개) · `crossplay-server-pack.zip` **2,182,663 B** `ebb52b05…edc6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.3.zip` **11,574,117 B** `9e309777…9778`(77개 · 공유 65/65 바이트 동일) · `guide_1st_ko.txt` **98,694 B** `b0860794…ae76` · `detail_guide_ko.txt` **379,123 B** `667c27fb…6af6`(4,893줄 유지) · `guide_by_topic_ko.html` **1,265,097 B** `fc857006…f6c4` 교체(나머지 11개 자산 동일). `src/utils/releaseInfo.ts` 의 이전 `sizeBytes` 누락 2건(`pc-allinone` 2005968→2003856 · Actions 서버팩 2007262→2005150)도 실제 값으로 정정.
- **검증** — `npx tsc --noEmit` 0 · `npx vite build --base=/crossplay-forge/` 성공 · `ws-oneclick/tests/test_bat_safety.py` 7/7 · `test_nethernet.py` 42/42 · Release `v12.3` 자산 18개 비로그인 GET HTTP 200 + 크기·SHA-256 일치 · Deploy GitHub Pages 성공.

### Fixed — 🪟 2026-12-23 모든 .bat 한글 CP949 줄밀림(바이트 오프셋) 버그 전수 수정

- **원인** — `src/utils/bundleBuilder.ts`·`server.ts` 의 `buildStartBat()` 이 생성하는 `start-server.bat` 이 **LF 줄바꿈 + 한글 UTF-8 텍스트**였습니다. 한글 Windows `cmd.exe`(CP949)가 다중 바이트 한글을 지날 때 바이트 오프셋을 잘못 잡아 줄 중간부터 명령으로 실행했습니다(`'19132'은(는) 내부 또는 외부 명령…`, `'s" mkdir plugins'`, `'wershell'`, `'rver'`, `'GC'`). 정적 `.bat` 15개도 CRLF 였지만 한글 바이트가 들어 있었습니다.
- **생성기** — `buildStartBat` 을 `bundleBuilder.ts` 단일 출처로 통합(`server.ts` 가 import), **100% 순수 ASCII + 엄격 CRLF + BOM 없음 + `@echo off` / `chcp 65001 >nul` / `setlocal EnableExtensions`**, `if (...)` 괄호 블록 제거, 사용자 서버 이름 ASCII 정규화. `generateStartBatPreview` 도 동일 결과.
- **정적 `.bat` 17개 전수 ASCII화** — `server-pack/` 15개 + `legacy/crossplay-forge-server-pack/start-server.bat` + `ws-oneclick` 사본 3개. 한글 파일명 참조는 ASCII 와일드카드(`1*.txt`, `??? ??.html`, `????????????????.txt`)로, 화면 출력·프롬프트·제목은 영어로 변경. 1·2·3줄 머리줄과 `setlocal EnableExtensions` 통일. Python/PowerShell 스크립트의 한글 UI 는 유지.
- **검증** — 신규 `ws-oneclick/tests/test_bat_safety.py` **7/7**(정적 `.bat` 전수 + tsx 로 실제 생성한 `start-server.bat` 2케이스 + Release ZIP 3종 내부 `.bat`). `test_static_assets` 12/12 · `test_nethernet` 42/42 · `run_all` 전체 통과 · `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공(1721 모듈).
- **ZIP 3종 재포장 · Release 자산 18개** — `PaperMC_PC_AllInOne_v12.3.zip` **2,179,875 B** `2f67e8e4…dba7`(83개) · `crossplay-server-pack.zip` **2,182,663 B** `ebb52b05…edc6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.3.zip` **11,574,117 B** `9e309777…9778`(77개 · 공유 65/65 바이트 동일). 실제 Windows `cmd.exe` 실행은 사용자 실기기 확인 항목으로 남음.

### Fixed — 🌐 2026-12-23 Terracotta / NetherNet 전수 패치 (Bedrock 26.60+ TCP+UDP 19132 · `bedrock.transport: nethernet`)

- **원인** — Bedrock 26.60+ 는 NetherNet 전용으로 접속합니다. Geyser 가 구버전(1273 미만 / 26.70+ 는 1326 미만)이거나 `bedrock.transport` 가 `raknet`·누락, 또는 같은 `19132` 번호의 TCP(시그널링)가 막혀 있으면 모바일에서 `Terracotta`(`InitialConnection-149`) 오류가 납니다. UDP·공유기 NAT가 막히면 `Door`(`InitialConnection-83`), 응답이 없으면 `NetherNet`(`InitialConnection-13`), 연결 후 끊기면 `InitialConnection-122` 입니다.
- **Geyser 설정 생성기** — `src/utils/configGenerator.ts` · `src/utils/bundleBuilder.ts` · `server.ts` · `src/utils/optimizationGenerator.ts` 에 `transport: nethernet` · `webrtc-port: 0` · `signaling: { mode: builtin, stun-discovery: true, advertise-addresses: [] }` 추가. `src/utils/serverUpgrader.ts` 는 `nethernet-transport` 문제를 감지하고 업그레이드 출력에 `transport: nethernet` 을 강제합니다(샘플도 `raknet` → 자동 수정 시연).
- **Geyser 자동 보정 실패 방지** — `server-pack/viewer.py` `ensure_geyser_floodgate()` 가 `auth-type: online→floodgate` 와 함께 `bedrock.transport` 가 `nethernet`/`both` 가 아니면 `nethernet` 으로 고칩니다(줄 누락 시 bedrock 섹션에 삽입 · 줄바꿈 보존). `/api/fix-geyser` 메시지도 갱신.
- **방화벽 TCP 19132** — `server-pack/firewall.bat`(규칙 3개: TCP 25565 · UDP 19132 · TCP 19132 `Minecraft Bedrock TCP (TCP 19132)`) · `remove_firewall.bat` · `start_all.bat` · `0_여기만_누르세요_서버시작.bat`(모바일 주소 TCP+UDP·NetherNet 표기) · `dashboard.html`(포트 라벨·충돌 안내) · `mobile_bridge.py`/`bluetooth_bridge.py`(TCP 19132 생존 확인 `check_bedrock_open` 추가) 갱신. `oracle_cloud/setup_oracle_mc.sh` 는 이미 TCP+UDP 19132 를 엽니다.
- **error_advisor.py** — `nethernet_terracotta` / `nethernet_door` / `nethernet_13` / `nethernet_122` / `raknet_transport_removed` 한국어 진단 규칙 + `_read_geyser_transport()` + 자동 진단 `geyser_transport`(error) · `port_bedrock_tcp` 점검 추가. Bedrock 포트 충돌·네트워크 안내 문구도 TCP 19132 포함으로 수정.
- **설명서·FAQ·웹 UI** — `1순위 설명서.txt`(Q26 Terracotta/NetherNet 추가) · `세부 설명.txt`(4,893줄 · [C-10] 추가 · Geyser 설정 예시에 `transport: nethernet`·`signaling` 추가) · `주제별 정리.html`·`PaperMC_AutoServer_Guide.html`(cfFaqData 3개 주제 + 28개 유지) · `필수_준비물_및_유의점_가이드.txt` · `bat_실행방법.txt` · `oracle_cloud/오라클_클라우드_24시간_가이드.txt` · `public/guides/security-and-guide.html` · `src/data/helpTopics.ts` · `NetworkGuideView`/`ServerBuilderView`/`LiveDiagnosticsView`/`DownloadFlowModal` · `applyModeInfo.ts` · `releaseInfo.ts`(RELEASE_PORTS 19132 `TCP+UDP`) · `PaperMC_v12.2_QuickStart.html` · `legacy/` 갱신.
- **ZIP 3종 재포장 · Release 자산 18개** — `PaperMC_PC_AllInOne_v12.3.zip` **2,179,875 B** · SHA-256 `2f67e8e4f559e048333a3e585d2c105bf0fa064e8f5761a9118a15265122dba7` · 83개 파일 · `crossplay-server-pack.zip` **2,182,663 B** · SHA-256 `ebb52b05fd9668ff481cb9ae353f87d80ec42edf0b15c7e16263104bc15cedc6` · `CrossPlay_Extras_v12.3.zip` **11,574,117 B** · SHA-256 `9e30977753e61171af65530364dbfce66ba2c57e1ca8a8f49c16341bc8b59778` · 77개(공유 65/65 바이트 동일) · `detail_guide_ko.txt` 379,123 B `667c27fb…6af6` · `bat_guide_ko.txt` 33,617 B `48a6f99a…ca63` · `guide_1st_ko.txt` 98,694 B `b0860794…ae76` · `guide_by_topic_ko.html` 1,265,097 B `fc857006…f6c4`.
- **검증** — `test_nethernet.py` **42/42** 신규 · 딸깍 1클릭 **179/179**(37+12+27+61+42) · `py_compile` OK · `pyflakes` 0 · `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공(1721 모듈) · 프로필 IO **61/61** · `tests/test_context_overflow_500.py` **13/13** · `ws-guides/verify_guides.py` **75/75**.

### Added — 🖱️ 2026-12-23 최종 통합 2차: 딸깍 1클릭 서버 시작 · 세부 설명.txt · bat_실행방법.txt · 자동 공지 후 재시작 · Release 자산 18개

- **딸깍 1클릭 서버 시작 (`server-pack/` 신규 7개 파일 · 83개 파일로 확장)**
  - `0_여기만_누르세요_서버시작.bat` — 이 파일 하나만 더블클릭하면 Java 21·EULA 확인 → 대시보드 자동 열림(`viewer.py --auto-start`) → `server/server.jar` 없으면 PaperMC Fill v3 + SHA-256 검증으로 자동 다운로드 → 서버 자동 시작. Java 없으면 winget(`EclipseAdoptium.Temurin.21.JDK`) y/N 설치 안내·adoptium.net 열기, EULA 미동의 시 약관 안내 후 `server\eula.txt` 저장, 5초 카운트다운, 오류 시 코드·`자동진단_실행.bat` 안내·`logs\launcher_log.txt` 기록
  - `0_여기만_누르세요_종료및백업.bat` — 대시보드 포트(8787~8806)를 찾아 `POST /api/backup`(실행 중이면 save-off/save-all flush) → `POST /api/stop` → 최대 30초 종료 확인
  - `1_대시보드_열기.bat` — 서버 자동 시작 없이 대시보드만 열기(이미 켜져 있으면 브라우저만)
  - `3줄_빠른시작.txt` — 3줄 요약 카드(UTF-8 no BOM + CRLF) · `tools/oneclick_ctl.ps1` — precheck(Java 경로·버전·메이저 · 내부 IP · `server-port` · Bedrock 포트 · EULA · server.jar · Geyser/Floodgate jar)/stop-backup 도우미
- **대시보드 초간단 모드 + `POST /api/apply-and-restart`** — `server-pack/viewer.py`(10곳) · `dashboard.html`(10곳)
  - **초간단 모드**: 새 브라우저에서 기본 ON(`<body class="simple-mode">`, `localStorage['mc_panel_simple_mode']`), 서버 이름·MOTD·난이도·게임모드·최대 인원·죽어도 아이템 유지·날씨·시간을 한 화면에서 설정, `GET /api/simple-settings`로 현재 값 채움
  - **설정 저장 → 공지 → `/save-all flush` → 자동 재시작**: `POST /api/apply-and-restart`(기본 `restart=true`, `countdownSeconds` 0~30초, 카운트다운 공지 후 저장·재시작, `restart=false`면 실시간 명령만). 기존 `do_POST` 공통 CSRF/DNS 리바인딩 방어(Host·Origin·Sec-Fetch-Site·Content-Type·Content-Length ≤1MB) 뒤에 추가 · 콘솔 명령은 화이트리스트 6종(`difficulty`·`defaultgamemode`·`weather`·`time`·`gamerule`·`effect`)만 조립 · `server.properties` 화이트리스트 키만 원자적 쓰기 · `motd`/서버 이름은 비속어·가족 지칭 필터 통과 · 프로필 관리 키(`view-distance`·`simulation-distance` 등 5개)는 400 거부(거짓 저장 방지) · 동시 적용 409 잠금 · 이 패널이 켠 서버가 아니면 자동 재시작 대신 안내
  - `--auto-start` 옵션(`parse_panel_args` · `main()`), `provision_server_jar()` 자동 다운로드 추가
  - `viewer.py` `ALLOWED_STATIC_FILES`·기존 라우트·보안 검사는 그대로(변경 없음) · `build_exe.bat`/`.github/workflows/build-exe.yml` 파일 목록 영향 없음
- **새 설명서 2종 (UTF-8 no BOM + CRLF)**
  - **`bat_실행방법.txt`** — 33,617 B · 513줄 · SHA-256 `48a6f99a4c3c26eced58c3b8070128c2ccadc4e08aa7b493bbcb81de47f3ca63`. `.bat`가 뭔지 1줄 설명 · 압축 완전히 풀기(압축 안에서 바로 열면 실패) · SmartScreen “Windows의 PC 보호” → `추가 정보 → 실행` · 속성 → `차단 해제` + PowerShell `Unblock-File`(파일 1개/폴더 전체/`Zone.Identifier` 확인) · 한글·공백·OneDrive 피하기(`C:\mcserver` 권장) · 관리자 권한 필요/불필요 구분(`firewall.bat`·`remove_firewall.bat`만 관리자) · 방화벽 허용 팝업(`개인`만 체크, `공용` 해제) · `.bat` 창이 바로 꺼질 때 `cmd`로 직접 실행해 오류 문구 보기 · `.bat` → `.exe` 비권장(오탐·서명 없는 경고·%TEMP% 경로 문제)과 `0_여기만_누르세요_서버시작.bat` 그대로 사용 안내 · 체크리스트 · FAQ
  - **`세부 설명.txt`** — 379,123 B · 4,893줄 · SHA-256 `667c27fb5eee1a4b28fdc5aee727370c2288194fd4b0cc5833b884aa194a6af6` · 13챕터 초상세 백과사전급 매뉴얼
- **보안·바로가기 가이드 HTML 갱신** — `public/guides/security-and-guide.html` **131,919 B** · SHA-256 `67b8d50f861b38ddbbe925d8f2f22fccbe9df44e7f4898e2be53542193e36cc8` (`#bat-to-exe` 맨 위에 “가장 쉬운 길 — `0_여기만_누르세요_서버시작.bat` 그대로 쓰세요” 요약 · `#windows-security`에 처음 `.bat` 여는 분 안내 콜아웃 추가, 기존 10개 주제·URI 4종·복사 버튼 유지)
- **ZIP 3종 재포장 (`server-pack/` 83개 파일과 바이트 동일)**
  - `PaperMC_PC_AllInOne_v12.3.zip` — **2,179,875 B** · SHA-256 `2f67e8e4f559e048333a3e585d2c105bf0fa064e8f5761a9118a15265122dba7` · 83개 파일
  - `crossplay-server-pack.zip` — **2,182,663 B** · SHA-256 `ebb52b05fd9668ff481cb9ae353f87d80ec42edf0b15c7e16263104bc15cedc6` · 83개 파일 + 디렉터리 23
  - `CrossPlay_Extras_v12.3.zip` — **11,574,117 B** · SHA-256 `9e30977753e61171af65530364dbfce66ba2c57e1ca8a8f49c16341bc8b59778` · **77개 파일** — 딸깍 1클릭 5개(`0_...bat` 3종 · `3줄_빠른시작.txt` · `tools/oneclick_ctl.ps1`) · 최신 `viewer.py`·`dashboard.html` · `세부 설명.txt` · `bat_실행방법.txt` 추가, `sandbox_builder/` 8개 유지. 통합 ZIP과 공유하는 65개 파일 전부 바이트 동일
- **Release `v12.3` 자산 15개 → 17개** — 위 3개 ZIP 교체 + `detail_guide_ko.txt`(표시명 `세부 설명.txt`, 379,123 B, `667c27fb…6af6`) · `bat_guide_ko.txt`(표시명 `bat_실행방법.txt`, 33,617 B, `48a6f99a…ca63`) 추가. `src/utils/releaseInfo.ts`(크기·SHA-256·`DETAIL_GUIDE_*`/`BAT_GUIDE_*` · `RELEASE_ASSETS` 13개 항목 · `RELEASE_HIGHLIGHTS`) · `README.md` · `PaperMC_v12.2_QuickStart.html` · Release 본문 해시 동기화
- **검증** — 딸깍 1클릭 테스트 **137/137** (`test_apply_and_restart` 37/37 · `test_static_assets` 12/12 · `test_full_pack_integration` 27/27(통합 저장소 멱등 실행 허용으로 갱신) · `test_ui_smoke` 61/61 Playwright) · `py_compile` OK · `pyflakes` 0 · `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공(1721 모듈, 경고 0 · `index-CofxuVbu.js`) · `ws-profiles/test_profile_io.mjs` **61/61** · `tests/test_context_overflow_500.py` **13/13** · `ws-guides/verify_guides.py` **75/75**(PC 1280×900 + 모바일 390×844, 가로 넘침 0 · console/page error 0) · Release 자산 18개 비로그인 GET **18/18 HTTP 200** + 크기·SHA-256 일치 · 라이브 Playwright PC/모바일 통과.

### Added — 📦 2026-12-23 단독 배포 2종 · 보안·바로가기 가이드 HTML · 프로필 저장/불러오기 · 기본 프리셋/실시간 적용 표

- **단독 배포 ZIP 2종 (Release `v12.3` 자산 15개로 확장)**
  - `PaperMC_Remote_Standalone_v12.3.zip` — **10,009,367 B** (약 9.5 MB) · SHA-256 `d7bc0eda98fb01196472849ea2d9e71477095c335b259e421e9a5287e159655b` · 13개 파일 (2026-12-23 최종 재포장: 새 APK v1.2.0 5탭 · 214/214 + 최신 `mobile_bridge.py`·`bluetooth_bridge.py`·`mobile_app.html` + 새 크기·해시 반영 설명서). 휴대폰 리모컨만 필요할 때: `PaperMC_Remote_v12.3.apk`(v1.2.0) + Rust 브리지 3종 + `mobile_bridge.py`·`bluetooth_bridge.py` + `mobile_app.html`(PWA) + `모바일앱_실행.bat`·`블루투스_실행.bat` + `리모컨_단독_설치및사용법.txt`. 서버 본체·모드 변환기·대시보드 없음.
  - `ModConverterPlugin_Standalone_v12.3.zip` — **2,722,940 B** (약 2.6 MB) · SHA-256 `3e97cd3cf400c77f152596429986f3a7d3ae61f61337b15fbf257069a56410f5` · 3개 파일. 모드 변환기 플러그인만 필요할 때: `ModConverterPlugin-1.0.0.jar` + `ModConverterPlugin-1.0.0-source.zip` + 단독판 `ModConverterPlugin_설치및사용법.txt`. 리모컨·서버 실행 도구 없음.
  - 두 ZIP 모두 통합 패키지(`PaperMC_PC_AllInOne_v12.3.zip`)에 이미 포함되어 있고 서로 독립적입니다. `releaseInfo.ts` (`REMOTE_STANDALONE_ZIP_*` · `MODCONVERTER_STANDALONE_ZIP_*`) 와 `ReleaseDownload.tsx` 에 "뭘 받아야 하는지" 구분 카드(`release-standalone-remote` · `release-standalone-modconverter`)로 연결했습니다.
- **보안·바로가기·주제별 가이드 HTML — `public/guides/security-and-guide.html`** — 131,919 B · SHA-256 `67b8d50f861b38ddbbe925d8f2f22fccbe9df44e7f4898e2be53542193e36cc8` · 단일 파일 · 외부 CDN 0 · 390px/1280px 대응 · 다크/라이트 자동 · 10개 주제 아코디언(`#browser-cmd` `#bat-to-exe` `#windows-security` `#smartscreen` `#smart-app-control` `#defender` `#achievements` `#live-reload` `#standalone-downloads` `#profiles`, 해시 앵커 자동 펼침) · `windowsdefender://` · `windowsdefender://appbrowser/` · `windowsdefender://threat/` · `ms-settings:windowsdefender` URI 버튼 4종 · 1클릭 복사 버튼 32개. Pages URL: <https://khk229241-art.github.io/crossplay-forge/guides/security-and-guide.html>. `releaseInfo.ts` `SECURITY_GUIDE_HTML_URL` → `ReleaseDownload.tsx`(`release-guide-security`) · `HelpMenuDrawer.tsx`(`help-guide-security`) · `README.md` 링크 추가.
- **프로필 저장·불러오기 — `src/utils/profileIO.ts` · `src/components/ProfileAndPacksPanel.tsx`** — 서버 빌더 하단에 패널 추가(`ServerBuilderView.tsx` 패치). `crossplay-forge-profile/v1` 스키마를 `.crossplay-profile.json`(최대 512KB)으로 내보내기/불러오기 · 엄격 검증(필수 9개 · 포트 범위 · 포트 중복 거부 · enum 검사 · 카탈로그 호환 경고) · 한국어 오류 코드(`INVALID_JSON` · `NOT_A_PROFILE` · `UNSUPPORTED_VERSION` · `MISSING_FIELDS` · `INVALID_FIELD` · `PROFANITY_BLOCKED` · `FILE_TOO_LARGE` · `READ_FAILED`) · 비밀값·EULA·JAR·publicHost 미저장 · 불러오기 시 비속어 재검사 · 안전 병합(`applyProfileToConfig`).
- **기본 리소스팩 프리셋 4종 + FAQ — `src/data/defaultPacks.ts`** — `fullbright-gamma`(감마 Fullbright) · `server-night-vision`(나이트 비전 대안) · `engineering-automation`(공학·자동화) · `ui-optimization-base`(GeyserOptionalPack 공식 URL · 도전과제 유지 배지). 패널에 프리셋 카드(프로필에 포함 선택, `crossplay_forge_profile_extras_v1`)와 FAQ 3개.
- **실시간 적용 vs 서버 재시작 메타데이터 — `src/utils/applyModeInfo.ts`** — 설정·플러그인·리소스팩·프리셋별 적용 방식 배지, 운영 명령 치트시트, `/reload` 주의 문구(`RELOAD_CAVEAT` — `/geyser reload` 는 접속자 강퇴, 데이터팩·server.properties 는 재시작 필요).
- **검증** — `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공(1721 모듈, `dist/guides/security-and-guide.html` 생성 확인) · 프로필 IO·프리셋·적용 방식 테스트 **61/61** · Release `v12.3` 자산 15개 비로그인 GET **15/15 HTTP 200** 및 크기·SHA-256 일치.

### Fixed — 🛠️ 2026-12-23 웹·변환기 후속 점검 (Antigravity 인수인계 `a71b666`·`d2374f5` 점검 후 보강)

- **HTTP 500 컨텍스트 초과 감지 (로컬 LLM 실서버 대응)** — 실제 Ollama · LM Studio 가 컨텍스트 창/VRAM 초과 시 HTTP `500` + `context length` · `num_ctx` 문구를 보내는 경우를 `CONTEXT_LIMIT_EXCEEDED` + 한국어 해결 안내로 분류합니다(`server-pack/mod_converter.py` `_context_overflow_detail` · Extras `sandbox_builder/sandbox_builder.py` `_post_json`). **마커가 있을 때만** 500 을 컨텍스트 초과로 보고, 마커 없는 일반 500 은 기존처럼 HTTP 500 서버 오류로 유지합니다. 400/413/422 기존 판별은 그대로.
  - 단위 테스트: `mod_converter` **139/139**(+8) · `sandbox_builder` **102/102**(+2) · `tests/test_context_overflow_500.py` **13/13**.
- **PC 명령어 모델 이름 이스케이프 보강 (bash · PowerShell · cmd 공통)** — 기존 `\"` 백슬래시 이스케이프는 bash 전용이라 PowerShell 에서 `$(...)` 실행 · cmd 에서 `%VAR%` 확장 위험이 있었습니다. → 모델 이름을 화이트리스트(`A-Za-z0-9._:/@+-` · 공백)로 정리한 뒤 공백만 큰따옴표로 감싸 모든 Windows/Linux 셸에서 안전하게 동작하게 했고, 특수문자가 제거되면 화면에 안내를 띄웁니다(`src/components/AiModConverterView.tsx`).
- **no-cap 토글 안전 제한** — `--ai-max-tokens 0` · `--ai-max-retries 0` 는 유료 API 에서도 상한·재시도를 풀어 요금이 커질 수 있어, Claude · Gemini · DeepSeek · OpenAI(또는 복합 라우팅의 유료 역할)가 선택되면 토글을 비활성화하고 명령어에서도 뺍니다. `auto` + 토글 시에는 주의 안내를 표시합니다.
- **콘솔 404 제거** — GitHub Pages(`*.github.io`) 정적 호스팅에서는 `/api/catalog` 백엔드 요청을 건너뛰어 라이브 콘솔 오류 0 을 달성했습니다(`src/App.tsx`). 로컬 Express 서버에서는 기존처럼 `/api/catalog` 사용.
- **Antigravity 변경 점검 결과** — `ProductPreview` 의미론적 `<button>` 래퍼(키보드 · 라이트박스 · 390px 레이아웃 정상), `og:image`/`twitter:image` HTTP 200, `vendor-react`/`vendor-utils` 청크 분리, `@google/genai`·`dotenv` 제거(미사용 확인 · `npm ci` 정합), Release v12.3 자산 13개 SHA-256·크기 전부 일치 확인.
- **ZIP 3종 재포장 (500 감지 보강 반영)** — `PaperMC_PC_AllInOne_v12.3.zip` **1,858,290 B** `696e186acb36b5fbfe1e2802dbb06baf19d8bf8856db7f7b0f2de6ee3d9c329d` · `crossplay-server-pack.zip` **1,859,496 B** `1fa5f0178d8178c58e0b5af35f500d394fdc028a782fe742ac5b1ea9b5605fe7` · `CrossPlay_Extras_v12.3.zip` **11,027,449 B** `33b9b5967d6d061c342d04c3e0597f83ad3bec2ea718994f98c95a21288841cd`. Release `v12.3` 에서 3개 자산 교체.

### Added — 🔥 2026-12-23 로컬 LLM 진짜 no-cap 모드（mod_converter.py · sandbox_builder.py） + APK `알림` 탭·AI 오류 진단 (최종 214/214)

- **로컬 LLM no-cap 모드** — `provider` 가 로컬 LLM(`ollama` · `lmstudio` · 로컬 loopback OpenAI 호환 URL)이고 예산이 `unlimited`(`--ai-budget auto` 가 로컬 LLM 이면 자동 선택)일 때:
  - **출력 토큰 상한 제거** — OpenAI 호환 `/v1/chat/completions`(deepseek/openai/ollama/lmstudio)은 `max_tokens` 를 **아예 보내지 않고**, Ollama 네이티브(`…/api`) 주소는 `options.num_predict = -1` 로 무제한 생성합니다. `--ai-max-tokens 0` 으로 명시 요청 시 유료 chat 도 상한을 생략합니다(Anthropic `max_tokens` 는 API 필수라 8192 유지, Gemini `maxOutputTokens` 는 유한 8192 유지).
  - **프롬프트 미절단** — `--ai-prompt-limit 0` 지원. `unlimited` 프로필 `prompt_chars = 0`(무제한)이라 블루프린트·현재 파일 원문·재수정 프롬프트를 12,000자로 조용히 자르지 않습니다(레거시 단일 호출·`_build_chunk_prompt`·`_build_repair_prompt`·`sandbox_builder.build_repair_prompt`·`extract_signatures` 모두 무제한 처리).
  - **무제한 재시도 + 안전 정지장치** — `--ai-max-retries 0`(mod_converter) · `--max-rounds 0`(sandbox_builder) = 오류가 바뀌면 계속 재시도. 같은 오류 지문이 3회 연속이면 `STALLED_IDENTICAL_ERROR` 로, HTTP 400/413/422 · 500(컨텍스트 마커가 있을 때만) 컨텍스트 초과는 `CONTEXT_LIMIT_EXCEEDED` + 한국어 해결 안내(`--ai-prompt-limit` · `num_ctx`)로 정직하게 중단합니다. `--no-stall-stop` 으로 안전 정지 해제(비권장).
  - **타임아웃·기타** — no-cap 이면 `--ai-timeout` 미지정 시 1800초(일반 120초 · sandbox 90초). Ollama 루트 주소(`http://localhost:11434`)만 적어도 `/v1/chat/completions` 로 자동 보정(기존 404 버그 수정), Ollama 네이티브 `/api/chat` 응답(`message.content`) 파싱, HTTP 413 안내 추가.
  - **유료/클라우드 회귀 유지** — `claude` · `gemini` · `deepseek` · `openai`(클라우드 URL)는 `auto` 에서 기존처럼 `medium`(프롬프트 6,000자)과 유한 `max_tokens 8192`(sandbox 4096)를 유지합니다.
- **설명서 반영** — `1순위 설명서.txt` · `필수_준비물_및_유의점_가이드.txt` · `주제별 정리.html` · `PaperMC_AutoServer_Guide.html` · `sandbox_builder/사용법_왕초보.txt` · `faq_topics.py`→`src/data/helpTopics.ts`(주제 19·21·23) · `public/guides/*` 에 no-cap 안내와 복사-붙여넣기 명령을 추가했습니다.
- **새 `PaperMC_Remote_v12.3.apk`** — `10,051,966 B` · SHA-256 `5477fc34fea67a875a0ed1297dde955786b15faaeaded8bd5282ed84e03fe167`(같은 v2 서명 키 · 덮어 설치 가능 · 2026-12-23 최종 빌드: 5탭 대시보드/알림/로그/튜너/AI 제어 · 3단계 스마트 적응형 AI 추가). `알림` 탭(서버/포트/백업/로그 오류 자동 기록 · 배지 · 필터 · 최대 100건) + 연결된 AI/LLM 오류 자동 진단(7종 프로바이더 · 오류 로그 40줄 · 원인 + 해결 단계 1→2→3 · PIN/키/IPv4 마스킹) + 10가지 개선(성능·메모리·지수 백오프·배터리·보안·오류 처리·상태 복원·접근성·UI 일관성·빌드 무결성) + 적응형 튜너·AI 제어 탭. 단위 테스트 **214/214** 통과.
- **ZIP 3종 재포장 & Release 자산 갱신** — `PaperMC_PC_AllInOne_v12.3.zip` **1,858,290 B** `696e186acb36b5fbfe1e2802dbb06baf19d8bf8856db7f7b0f2de6ee3d9c329d` (server-pack 40개 파일 바이트 동일) · `crossplay-server-pack.zip` **1,859,496 B** `1fa5f0178d8178c58e0b5af35f500d394fdc028a782fe742ac5b1ea9b5605fe7` · `CrossPlay_Extras_v12.3.zip` **11,027,449 B** `33b9b5967d6d061c342d04c3e0597f83ad3bec2ea718994f98c95a21288841cd` (34개 파일, sandbox_builder 최신 no-cap 반영 · `private-feedback-app/` 없음) · `guide_1st_ko.txt` **98,694 B** `b086079459516b7a7269324f7800522c6d6fc92007aa276cd1ff73f68cd6ae76` · `guide_by_topic_ko.html` **1,265,097 B** `fc8570063710100017460da64f6627734cf1982b54f8a60f74c43f00a698f6c4` · `PaperMC_Remote_v12.3.apk` **10,051,966 B** `5477fc34fea67a875a0ed1297dde955786b15faaeaded8bd5282ed84e03fe167`
- **검증** — no-cap 전용 테스트 `mod_converter` **131/131** · `sandbox_builder` **100/100** · PC 파이프라인 회귀 **234/234** · `sandbox_builder` 기존 10/10(Paper 1.20.4 스모크 포함) · `pyflakes` 0 · `py_compile` OK.


### Added — 🧭 2026-12-23 후속 통합: ☰ 28주제 실시간 검색 메뉴 · HTML 뷰어(.io/guides) · sandbox_builder 포함 재포장

- **☰ 전체 도움말·문제 해결 메뉴** — `src/components/HelpMenuDrawer.tsx` · `src/data/helpTopics.ts` · `src/utils/helpSearch.ts` · `TopBar.tsx`·`App.tsx` 연결. 44px `☰` 버튼 → 슬라이드 드로어, 실시간 검색(부분검색 · 동의어 · 에러 코드 · 유사매칭) + 카테고리 칩 8개 + **28개 미세 주제**(1줄 뜻풀이 · 원인/파일 경로 · 1→2→3 해결 순서 · 1클릭 복사). `server-pack/주제별 정리.html` · `PaperMC_AutoServer_Guide.html` 에 동일한 오프라인 ☰ 드로어 주입.
- **GitHub Pages HTML 뷰어** — `public/guides/topic-guide.html` · `public/guides/auto-server-guide.html` (ASCII 파일명) + `icon-192.png` · `TopBar`·`ReleaseDownload`·`AiModConverterView` 에 바로 열기 버튼 · 설명서 여백/행간/제목 위계 정돈 · Pages에서 `dashboard.html` 링크를 홈으로 자동 전환.
- **Extras ZIP에 sandbox_builder 포함** — `sandbox_builder/sandbox_builder.py` · `사용법_왕초보.txt` · `paper_bridge/` 샘플(8개 항목) → `CrossPlay_Extras_v12.3.zip` **34개 파일**. `부가기능_구성안내.txt` "예정" → "포함됨!" 갱신.
- **ZIP 3종 재포장** — `PaperMC_PC_AllInOne_v12.3.zip` **1,858,290 B** `696e186acb36b5fbfe1e2802dbb06baf19d8bf8856db7f7b0f2de6ee3d9c329d` · `crossplay-server-pack.zip` **1,859,496 B** `1fa5f0178d8178c58e0b5af35f500d394fdc028a782fe742ac5b1ea9b5605fe7` · `CrossPlay_Extras_v12.3.zip` **11,027,449 B** `33b9b5967d6d061c342d04c3e0597f83ad3bec2ea718994f98c95a21288841cd` · `guide_by_topic_ko.html` **1,265,097 B** `fc8570063710100017460da64f6627734cf1982b54f8a60f74c43f00a698f6c4`.
- **Release v12.3 자산 4개 교체 + 본문 해시 갱신** — 비로그인 GET 13/13 HTTP 200 · SHA-256 일치. `.github/workflows/*` 무변경 · 바이너리 git 커밋 0 · `private-feedback-app/` 포함 0.
- **검증** — `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공 · 로컬 FAQ 102/102 · `docs_check.py` 60/60 · 라이브 Playwright(PC 1280×900 + 모바일 390×844) 통과.

### Added — 🚀 2026-12-23 최종 통합: Chunk E Geyser Extension·출력 모드 · 설명서 왕초보 개편 · Pages `AI 모드 변환기` 탭 · 5방면/7영역 검증

- **Chunk E Geyser Extension 스캐폴드 (mod_converter.py · ModConverterPlugin 공통)** — `geyser_ext/extension.yml` + `geyser_ext/src/main/java/com/geonhu/geyserext/*BridgeExtension.java`. 공식 Geyser API `GeyserDefineCustomItemsEvent` + `NonVanillaCustomItemDefinition` 기반(비-바닐라 모드 아이템 등록, Geyser API 2.9.3+/권장 2.11.0+) · extension.yml 스키마(id/name/main/api/version) 검증 · Java 정적 검증(`implements Extension` · `@Subscribe` · `GeyserDefineCustomItemsEvent` · `Identifier.of`) · 통합 교차 검증에 extension main↔Java↔블루프린트 아이템 등록 확인 추가
- **출력 모드 5종** — `full`(A~E 전체 통합, 기본) · `rp-mapping`(A,B) · `bedrock-addon`(C) · `paper-plugin`(D) · `geyser-extension`(E). PC `--ai-output-mode` · 플러그인 `/mc ai-rebuild <jar> [provider] [model] [budget] [mode]`(모델 자동은 `-`) · `config.yml ai.output-mode`. parity_score 를 모드 기준으로 정규화(모드가 만들 수 없는 구성요소는 분모 제외)
- **BedrockBundler 연동 안내** — Nexo/ItemsAdder 사용 시 요구 사항(Java 21+ · Paper 1.21.4+ · Geyser 2.11.0+ · Nexo 1.29+/ItemsAdder 4.0.x)과 4단계 안내를 리포트(`bedrockbundler_guide` · `파이프라인_검증리포트.txt`) · `analysis_blueprint.json > integrations.bedrockbundler` · 설명서 · 웹 UI · 플러그인 사용법에 추가
- **설명서 왕초보 개편** — `1순위 설명서.txt`(+8,481 B) · `필수_준비물_및_유의점_가이드.txt` · `주제별 정리.html`(1,265,097 B) · `PaperMC_AutoServer_Guide.html`(1,111,215 B) · `PaperMC_v12.2_QuickStart.html`(522,927 B) · `ModConverterPlugin_설치및사용법.txt`(41,161 B): 필수 vs 선택 체크리스트 · 로컬 LLM 2줄 안내 · 용어 풀이 · 복사-붙여넣기 4단계 + 복사 버튼 · 비교 예시 도식 인라인(base64) · 5단계 파이프라인/복합 라우팅/토큰 예산/90% 기준선/UNCONVERTIBLE_STOP · Stage 1 이유 · 결과물 공유 · 무거운 모드 판별
- **비교 예시 도식 PNG** — `public/images/java-vs-bedrock-flow.png` (Playwright HTML→PNG 2880px, "이해용 구조 비교 예시 도식 (실제 게임 캡처 아님)")
- **GitHub Pages `AI 모드 변환기` 탭** — `src/components/AiModConverterView.tsx`, `TopBar.tsx`·`App.tsx`·`types/server.ts` 연결. 대화형 명령어 생성기(실행 환경 2 · 출력 모드 5 · 프로바이더 7 · 복합 라우팅 토글 · 예산 6 → 정확한 명령어 + 1클릭 복사 · 재시도 프리셋 high/unlimited) · 필수/선택 체크리스트 · 웹 가능 vs 설치 필요 표 · 90% 기준선/무거운 모드 판별 카드 · Stage 1 이유/공유 · BedrockBundler · 다운로드 링크 6종·Release 링크 · 기존 탭/2단계 모달/비속어 필터 813개/DownloadModeGuide/SmartAppControlNotice 100% 보존
- **ZIP 3종 재포장** — `PaperMC_PC_AllInOne_v12.3.zip` 1,858,290 B `696e186acb36b5fbfe1e2802dbb06baf19d8bf8856db7f7b0f2de6ee3d9c329d` (server-pack 40개 파일 바이트 동일) · `crossplay-server-pack.zip` 1,859,496 B `1fa5f0178d8178c58e0b5af35f500d394fdc028a782fe742ac5b1ea9b5605fe7` · `CrossPlay_Extras_v12.3.zip` 11,027,449 B `33b9b5967d6d061c342d04c3e0597f83ad3bec2ea718994f98c95a21288841cd` (34개 파일 — 최신 `mod_converter.py`·`ModConverterPlugin-1.0.0.jar`·`ModConverterPlugin_설치및사용법.txt`·`1순위 설명서.txt`·`주제별 정리.html`·`필수_준비물_및_유의점_가이드.txt`·`PaperMC_AutoServer_Guide.html`·`PaperMC_Remote_v12.3.apk`·`부가기능_구성안내.txt`(향후 로컬 샌드박스 `javac` 빌더 `sandbox_builder.py` 1줄 안내))
- **플러그인·변환기 빌드** — `ModConverterPlugin-1.0.0.jar` 205,893 B `7eb38d01d4bafbd6db22eb1d3a937d139cca5f86714be96ddffe766a6a7694e8` (클래스 51개 · major 61) · `ModConverterPlugin-1.0.0-source.zip` 2,511,856 B `a50014b14b32954da1085240f175c0a1289ff501de325dc43ab3483794d3c0c6` (`JAVA_HOME` 미지정 재빌드·재테스트 530/530)
- **Release `v12.3` 자산 13개 교체** — 크기·SHA-256 반영, 비로그인 GET HTTP 200 및 SHA-256 일치 확인. `guide_1st_ko.txt` 98,694 B `b0860794…ae76` · `guide_by_topic_ko.html` 1,265,097 B `fc857006…f6c4` · `modconverter_guide_ko.txt` 41,161 B `0f596951…2aa5`
- **Tests** — `pyflakes` 0 · Python 회귀 165/165 · PC 파이프라인 233/233 · Java 530/530 · PC↔플러그인 패리티 15/15(청크 A~E) · Paper 1.20.4 E2E(청크 A~E PASSED·통합 PASSED_2X) · `tsc --noEmit` 0 · `vite build --base=/crossplay-forge/` 성공 · 로컬 UI Playwright 50/50 · 설명서 HTML 3종 60/60 · 라이브 Playwright(PC 1280×900 + 모바일 390×844)
- **저장소 위생** — `.gitignore` 에 `*.jar` · `*.zip` · `*.apk` 추가


### Added — 🧩 `CrossPlay_Extras_v12.3.zip` (부가 기능 전용 ZIP) + 다운로드 2단계 안내 모달 (2026-12-23)

- **Release `v12.3` 자산 13번째 추가** — `CrossPlay_Extras_v12.3.zip` **11,027,449 B** (약 10.5 MB) · SHA-256 `33b9b5967d6d061c342d04c3e0597f83ad3bec2ea718994f98c95a21288841cd` · 34개 파일. 기본 서버 팩(`start_server.ps1` · `start-server.bat` · `server.properties` 등)은 빼고 대시보드(`viewer.py` · `dashboard.html` · `error_advisor.py`) · 모바일 리모컨(`PaperMC_Remote_v12.3.apk` · `mobile_bridge.py` · `mobile_app.html` · `bluetooth_bridge.py`) · 모드·리소스팩 변환(`mod_converter.py` · `PC모드_베드락변환_분석기.bat` · `resource_pack_converter.py` · `리소스팩_자동변환.bat` · `ModConverterPlugin-1.0.0.jar` · `ModConverterPlugin_설치및사용법.txt`) · 오라클 클라우드(`oracle_cloud/` 3개) · 설명서(`1순위 설명서.txt` · `주제별 정리.html` · `PaperMC_AutoServer_Guide.html` · `필수_준비물_및_유의점_가이드.txt` · 새 `부가기능_구성안내.txt`) · 편의 `.bat` 5개. 비로그인 재다운로드 크기·SHA-256 일치 확인
- **다운로드 2단계 안내 모달 (`src/components/DownloadFlowModal.tsx`)** — 상단 `서버 팩 다운로드` · 빌더 `빠른 설치 팩 (.zip)` 클릭 시 먼저 비속어 검사를 통과해야 모달이 열림(비속어면 기존 빨간 오류 배너로 즉시 차단). 1단계 `맞춤 설정 ZIP 안내`(제목 "내 설정대로 맞춤 ZIP을 만들어요!" · 현재 선택 요약 배지 · 주 버튼 `맞춤 설정 ZIP 다운로드`) → 다운로드 시작 즉시 2단계 `부가 기능 추가 다운로드`("맞춤 설정 ZIP 다운로드를 시작했어요!" · `나머지 부가 기능 ZIP 다운로드 (CrossPlay_Extras_v12.3.zip)` 직링크 · `전체 통합 패키지 보기 (Release v12.3)` · `닫기`). 우상단 `X`(44px 터치 타겟) · `ESC` · 바깥 딤 클릭으로 닫힘. v12.3 매트 에메랄드 디자인 톤 유지
- `src/utils/releaseInfo.ts` — `PC_EXTRAS_ZIP_URL` · 크기 · SHA-256 · 역할 추가, `RELEASE_ASSETS` 에 `pc-extras` 자산 추가(기존 4개 자산의 오래된 크기 표기 70,856 / 703,524 / 26,510 / 2,439,354 B 로 정정)
- `README.md` · `CHANGELOG.md` · `PaperMC_v12.2_QuickStart.html` · Release `v12.3` 본문에 `CrossPlay_Extras_v12.3.zip` 크기·SHA-256·역할 반영
- 검증: `tsc --noEmit` 0건 · `vite build --base=/crossplay-forge/` 성공 · 라이브 Playwright **49/49** (비속어 차단 · 모달 1단계 · X/ESC/딤 닫기 · 맞춤 ZIP 실제 다운로드 · 2단계 전환 · Extras ZIP 실제 다운로드 크기·SHA-256 · PC 1280×900 / 모바일 390×844 가로 넘침 0 · pageerror 0)

### Added — 🛡️ 비속어·커뮤니티 은어·성드립 차단 필터 대폭 확장 (2026-12-23)

- 결정론적(규칙 기반) 차단 사전 확장 — 공개 오픈소스 금칙어 목록(LDNOOBW ko·en, korean-profanity-resources 등)과 알려진 커뮤니티 은어·성드립·우회 표기를 정리(디시·레딧·펨코 직접 크롤링/학습 없음): 한글 비속어 190 · 커뮤니티 은어 19 · 혐오표현 43 · 가족 지칭/패드립 43 · 성적 표현 114 · 영문 404
- 우회 표기 보강: 초성/자모(ㅁㅊ·ㅅㅅ·ㅂㅈ·ㅈㅈ), 음절+자모 약어(섹ㅅ·보ㅈ·자ㅈ), 자모 사이 숫자/기호(ㅅ1발·ㅆ1발·ㅅ|발), 자모 공백(ㅅ ㅣ ㅂ ㅏ ㄹ), 두벌식 영문 타자(tlqkf→시발), 영문 leet(p0rn·s3x·b1tch), 토큰 분리(f.u.c.k·p u s s y)
- 오탐 방지: 경계 제한 항목(보지·자지·후장·야동 등은 단어 시작/끝에서만), 허용어(노모드·시발점·보지마·자지러·섹션·등신대 등), 영문 단어 정확 일치 + 토큰 경계를 가로지르는 경우만 부분 일치(scunthorpe·assess·class·passion·grape·analysis·cocktail 등 통과)
- TS `profanityFilter.ts` ↔ Python `viewer.py` ↔ `dashboard.html` 동일 기준 유지 · 3자 동작 일치 401/401 · 단위 테스트 197/197(차단 154 · 정상 통과 43)
- Release 자산 교체: `PaperMC_PC_AllInOne_v12.3.zip` (당시값) · `crossplay-server-pack.zip` (당시값) — 최신 값은 위 자산 목록 및 Release 본문 참고 (40개 파일 server-pack/ 과 바이트 동일)

### Changed — ✨ 모던 UI 개편 (웹 앱 · Android APK, 2026-12-23)

- **웹 앱 모던 리디자인** — 스티키 글래스 헤더 · pill 탭 · 헤어라인 카드 · 다크 터미널 미리보기(`src/App.tsx` · `src/index.css` · `src/components/*`)로 개편, 회귀 46/46 · 다운로드 안내 34/34 · UI 리디자인 31/31 통과(PC 1280px · 모바일 390px 가로 넘침 0)
- **Android APK 모던 UI** — `PaperMC_Remote_v12.3.apk`(v1.2.0 · `versionCode 3` · 같은 서명 키라 덮어 설치 가능)를 Material 3 · Jetpack Compose 매트 UI로 개편(2×2 지표 타일 · 다크 로그 콘솔 · `ModalBottomSheet` 연결 설정 · 밤/낮 테마 자동 전환), 단위 테스트 **105 / 105** 통과(기존 96 + `UiPaletteTest` 9)
- Release 자산 교체: `PaperMC_Remote_v12.3.apk` **9,590,053 B**, SHA-256 `224bebe46913202947742cae40d0603fd241d8183442ac53ee5c727810a5a0bb`

Release: `PaperMC Crossplay v12.3 (PC + mod_converter v12.3 + Mobile APK v1.2.0)`
자산(2026-12-23 no-cap 통합 갱신): `PaperMC_PC_AllInOne_v12.3.zip` (1,858,290 B, SHA-256 `696e186acb36b5fbfe1e2802dbb06baf19d8bf8856db7f7b0f2de6ee3d9c329d`) ·
`PaperMC_Remote_v12.3.apk` (10,051,966 B, SHA-256 `5477fc34fea67a875a0ed1297dde955786b15faaeaded8bd5282ed84e03fe167`) ·
`ModConverterPlugin-1.0.0.jar` (205,893 B, SHA-256 `7eb38d01d4bafbd6db22eb1d3a937d139cca5f86714be96ddffe766a6a7694e8`) ·
`modconverter_guide_ko.txt` (41,161 B, `ModConverterPlugin_설치및사용법.txt`, SHA-256 `0f596951ece6eabd9af6bfe8e7f0a75ca5487252a1a6630c86b51458759a2aa5`) ·
`ModConverterPlugin-1.0.0-source.zip` (2,511,856 B, SHA-256 `a50014b14b32954da1085240f175c0a1289ff501de325dc43ab3483794d3c0c6`) ·
`guide_1st_ko.txt` (98,694 B, `1순위 설명서.txt`, SHA-256 `b086079459516b7a7269324f7800522c6d6fc92007aa276cd1ff73f68cd6ae76`) ·
`guide_by_topic_ko.html` (1,265,097 B, `주제별 정리.html`, SHA-256 `fc8570063710100017460da64f6627734cf1982b54f8a60f74c43f00a698f6c4`) ·
`mobile_manual_ko.txt` (8,958 B, `휴대폰용_사용설명서.txt`, SHA-256 `bb966c23349fd111a402192a6f3016ca42e1e5b306b1a08c070df7d46150f998`) ·
`CrossPlay_Extras_v12.3.zip` (11,027,449 B, SHA-256 `33b9b5967d6d061c342d04c3e0597f83ad3bec2ea718994f98c95a21288841cd`, 부가 기능 전용 ZIP 34개 파일)
자동 첨부(Actions): `papermc-bridge-windows-x86_64.exe` (396,288 B, SHA-256 `83b5b2916354fc383ed12ac2d59279ac5fb29ef93f586b66678cc7882ea06d79`) · `papermc-bridge-linux-x86_64` (572,128 B, SHA-256 `dfc62ebf21ecbc70778585a7df28f132ab333d393a40e86c92bb1f1c04b1c866`) ·
`papermc-bridge-linux-aarch64` (594,912 B, SHA-256 `94ee08722ab5ee950522fe73778eedcb8d86fecd59dc9e8a182baf4079ad21d0`) · `crossplay-server-pack.zip` (1,859,496 B, SHA-256 `1fa5f0178d8178c58e0b5af35f500d394fdc028a782fe742ac5b1ea9b5605fe7`)
(옛 `pc_manual_ko.txt` = `컴퓨터용_사용설명서.txt` 자산은 삭제)

### Added — 🧩 `ModConverterPlugin-1.0.0.jar` (단독 Paper 모드 변환 플러그인 v1.0.0)

- `mod_converter.py` v12.3의 핵심 기능을 **순수 Java 17(Paper API)** 로 옮긴 단독 플러그인 — `plugins/` 폴더에 jar 하나만 넣고 서버 재시작, Python·외부 라이브러리 0개
- 명령어: `/modconvert` (별칭 `/mc`, 권한 `modconverter.admin` 기본 `op`) — `help` · `list` · `analyze <파일.jar>` · `convert <파일.jar>` · `install <모드ID>` · `ai-rebuild <파일.jar> [provider] [model]` · `status`
- 출력: `plugins/ModConverter/output/<modId>/` — 한국어 `호환성_리포트.txt` · `<mod>_rp.zip` · `<mod>_bp.zip`(레시피 7종) · `geyser_mappings/`(Geyser v2) · `normalized_assets.json`
- 안전: zip-bomb 상한(엔트리 15,000 · 단일 64 MB · 누적 256 MB · 압축률 100x) · 경로 탈출·예약명 차단 · `install` 시 `.bak` 백업 + Geyser `config.yml` 무변경
- AI: `gemini` · `deepseek` · `openai` · `ollama` · `lmstudio` · `auto`, API 키는 환경 변수에서만 읽고 로그·리포트·초안에 평문 출력 안 함
- 정직한 한계: Java 바이트코드(`*.class`) · Mixin · 커스텀 AI/GUI/월드젠/셰이더는 Bedrock으로 자동 실행·완벽 변환하지 않음(자산 추출·초안·호환성 리포트까지만)
- 소스: 저장소 `modconverter-plugin/` (`build/` · `libs/` 제외, `.gitignore` 로 차단). 컴파일용 `libs/*.jar` 와 완성 jar 은 Release `ModConverterPlugin-1.0.0-source.zip` · `ModConverterPlugin-1.0.0.jar` 에만 배포
- 자체 테스트: 핵심 E2E **188 / 188** · AI mock 통합 **134 / 134** 통과

### Added — 📄 PC 패키지 v12.3 갱신본 (`1순위 설명서.txt` · `주제별 정리.html`)

- 옛 `사용설명서.txt` · `manual.html` 제거 → **`1순위 설명서.txt`**(70,856 B, 총괄 길잡이) · **`주제별 정리.html`**(703,524 B, 브라우저용 주제별 매뉴얼 v12.3) 추가
- `viewer.py` 정적 허용 목록 `/주제별 정리.html` + 한글 퍼센트 인코딩 경로를 `urllib.parse.unquote` 로 맞춤, `dashboard.html` · `start_all.bat` [10] · `설명서_바로열기.bat` · `필수_준비물_및_유의점_가이드.txt` · `PaperMC_AutoServer_Guide.html` 새 파일명 반영
- 버전 표기 v12.3 통일: `viewer.py` · `error_advisor.py` · `dashboard.html` · `mobile_app.html` · `bluetooth_bridge.py` · `mobile_bridge.py` · `resource_pack_converter.py` · 실행 `.bat` · `start_server.ps1` · `oracle_cloud/*` · `build_exe.bat`(EXE 이름 `PaperMC_PC_Server_v12.3.exe`)
- `server-pack/` 을 새 zip 40개 파일과 바이트 단위 동기화, `crossplay-server-pack.zip` 자산도 새 40개 파일로 교체
- `src/utils/releaseInfo.ts` · `src/components/ReleaseDownload.tsx` · `PaperMC_v12.2_QuickStart.html` — 자산 8개·SHA-256·파일명 갱신, `ModConverterPlugin-1.0.0.jar` 안내 추가
- **v12.3 통합 패치(같은 날)** — R1 업그레이드 탭 ZIP 즉시 다운로드 · R2 플러그인 소스 zip `JAVA_HOME` 독립 스크립트 재패키징 · 비속어/혐오/가족 지칭(패드립) 자동 차단 필터(웹·`server.ts`·PC `viewer.py`·`dashboard.html`) · Windows 11 스마트 앱 컨트롤(GUI+CMD) 강조 안내(웹·README·Release·PC 설명서) · 모바일 초대 UX 개선 · 생성 런처 TLS 1.2/Chunky/spark 정직 안내 · `defaultCatalog.ts`·`bundleBuilder.ts` 트리 반영 · 파비콘 404 제거 · 복사 버튼 예외 처리 · `PaperMC_Remote_v12.3.apk` 역할 명확화
- Release 자산 갱신(통합 패치, 2026-12-22 — 최신 값은 맨 위 2026-12-23 갱신 참고): `PaperMC_PC_AllInOne_v12.3.zip` `1,058,270 B (약 1,034 KB)` ``a59e63822844b9e450c68db20251810ba0eb907a6abf2af57ad8285a87b224f2`` · `guide_1st_ko.txt` `70,856 B (약 69 KB)` ``60fda885a4d7612ee4605e635dfaf75c296efca120ef72a8877057b95214beef`` · `guide_by_topic_ko.html` `703,524 B (약 687 KB)` ``e4ae15d4edb60961a1915cae123e7d8f22dc3c590e4b846897907c3b2cc15c89`` · `ModConverterPlugin-1.0.0-source.zip` `2,439,354 B (약 2.3 MB)` ``377c1f8b54ce118795fd9aa51429a40c46b3fcf7ff55c4426454b3b8c52b4ddb`` · `modconverter_guide_ko.txt` `26,510 B (약 26 KB)` ``4200c636f36f708c096b0018ca87e66cb6e3eba9e8651ab04bfa79aabc4ff520`` · `crossplay-server-pack.zip` `1,059,476 B` ``4b0ba8700faafaaf57f08794071031b9acbbba7528c76cd4830ba2ab4a875ccd``
- README 맨 위 "딱 2개만 받으세요" 아래에 새 단독 플러그인(`ModConverterPlugin-1.0.0.jar`) 1줄 안내 + 자산 용도 표 14개로 확장

### Changed — 🧩 `mod_converter.py` v12.3

- **Zip-bomb 방어** — 엔트리 15,000개 / 단일 64 MB / 누적 256 MB / 압축률 100x 초과 차단
- **경로 탈출 차단** — `..`, `C:\`, `\0`, Windows 예약명, 심볼릭 링크 거부
- **변환 지원 확장** — `quilt.mod.json`, 멀티라인 TOML(`${file.jarVersion}` 치환), `blockstates/*.json`, 레시피 7종(stonecutting 포함)
- **Geyser 호환** — v2 식별자 정규화, `custom_model_data` 충돌 해결, 손상·0바이트 자산 제외
- PC 패키지 v12.3은 v12.2 zip(40개)과 비교해 **변경 26개 · 삭제 2개**(`manual.html` · `사용설명서.txt`) · **추가 2개**(`1순위 설명서.txt` · `주제별 정리.html`), 바이트 동일 12개이며 `mod_converter.py` 는 132,268 B → 170,666 B 로 변경됨(이전 "1개 파일만 변경, 39개 동일" 표기가 사실과 달라 정정)

### Changed — 📱 `PaperMC_Remote_v12.3.apk` (앱 v1.2.0 · `versionCode 3`)

- 기존 v11·v1.1.0과 **같은 서명 키**라 덮어 설치 가능, 프로토콜(`X-PIN` · `/api/status` 6필드 · `/api/backup` · UDP 8766 · `mcremote://` · Bluetooth RFCOMM 4) 유지
- 중복 요청 방지(`InFlightGuard`) · 백그라운드 배터리 보호(`ON_START`/`ON_STOP`) · HTTP 1 MB 상한과 스트림 누수 방지 · BT 소켓 `Mutex` 직렬화 · IPv6/포트 범위 딥링크 강화
- PIN 입력 마스킹(보기/숨기기 토글) · 로그/오류 PIN redaction · `allowBackup=false`
- 최근 연결 PC 3개 칩 · 로그 키워드 필터 / 200줄 상한 · 상단 `ConnectionBanner` 원클릭 재시도
- **모던 UI 개편(2026-12-23)** — Material 3 · Jetpack Compose 매트 UI(헤더 모노그램 · 상태 칩 · 2×2 지표 타일 · 다크 로그 콘솔 · `ModalBottomSheet` 연결 설정 · 밤/낮 테마 상태바 명도 전환), `:app:testDebugUnitTest` **105 / 105** 통과(기존 96 + `UiPaletteTest` 9) → Release 자산 교체(9,590,053 B, SHA-256 `224bebe46913202947742cae40d0603fd241d8183442ac53ee5c727810a5a0bb`)

### Changed — 🛡️ 보안 · Actions

- Rust `zip 9.10.0`, `apps/desktop` `electron 45.8.2` + `overrides` — 로컬 · OSV 취약점 **0건**
- Rust 브리지 3종(Windows `.exe` · Linux x86_64 · Linux aarch64)과 **Desktop Setup EXE**(`apps/desktop` Electron 앱, Actions 아티팩트 `crossplay-forge-windows`) 빌드 성공
- **Server EXE** `PaperMC_PC_Server_v12.3.exe`(PyInstaller, `build-exe.yml`)는 Actions 아티팩트 `PaperMC_PC_Server_v12.3_exe`(GitHub 로그인 필요)에만 있고 Release 자산에는 포함되지 않음
- 루트 `.github/workflows/`에 `build-exe.yml`(Windows EXE) · `pages.yml`(GitHub Pages) 추가 — Pages 라이브 <https://khk229241-art.github.io/crossplay-forge/> (HTTP 200)
- `codacy.yml` 은 `CODACY_PROJECT_TOKEN` 시크릿 미설정 상태이며 최근 실행은 `in_progress` 지속

### Changed — 🌐 웹 앱 · README · 빠른 시작 페이지

- `README.md` 전면 갱신 — 제목 `CrossPlay Forge — PaperMC Crossplay v12.3`, 맨 위 `📥 뭘 받아야 할지 헷갈리면 딱 2개만 받으세요!` 안내 + 자산 용도 표(같은 날 갱신으로 14개 파일로 확장), 모든 Release 링크·크기·SHA-256을 `v12.3`으로 갱신, GitHub Pages 라이브 URL 반영
- `src/utils/releaseInfo.ts` · `src/components/ReleaseDownload.tsx` — Release `v12.3` 자산 링크·크기·SHA-256 반영(같은 날 갱신으로 4개 → 8개), "딱 2개" 안내 문구 추가
- `index.html` · `metadata.json` · `package.json`(`crossplay-forge@12.3.0`) · `package-lock.json` → `v12.3`
- `ProductPreview.tsx` — 캡처 이미지는 v12.2 화면 그대로 사용하고(대시보드 UI 변경 없음) 화면에 캡처 출처 v12.2를 명시, 휴대폰 캡션 APK 이름을 `PaperMC_Remote_v12.3.apk`(v1.2.0)로 갱신
- `PaperMC_v12.2_QuickStart.html` — 파일명은 `pages.yml` 호환을 위해 유지하고 내용을 v12.3 기준으로 갱신
- 설명서 2종(`pc_manual_ko.txt` · `mobile_manual_ko.txt`)은 v12.2 릴리스와 바이트 단위로 같은 파일을 다시 첨부(이후 같은 날 갱신에서 `pc_manual_ko.txt` 는 `guide_1st_ko.txt` · `guide_by_topic_ko.html` 로 교체)

### Tests

- `mod_converter.py` v12.3 **165 / 165** + 교차 패리티 **112 / 112**
- APK 단위 테스트 **105 / 105** (Kotlin/Gradle, 기존 96 + 모던 UI `UiPaletteTest` 9)
- 보안 점검 로컬/OSV **0건**, Rust 3종 · Desktop Setup EXE Actions 빌드 성공
- 웹 앱 `tsc --noEmit` 0건, `vite build` 성공
- Release `v12.3` 자산 12개 URL 비로그인 GET HTTP 200 (직접 첨부 8개 크기·SHA-256 일치 — 같은 날 갱신 후 재검증)
- GitHub Pages <https://khk229241-art.github.io/crossplay-forge/> HTTP 200
- PC 패키지 회귀(v12.2 기준 — v12.2 zip 대비 v12.3 갱신본은 변경 26 · 삭제 2 · 추가 2 · 바이트 동일 12): `v12_test.py` 247 / 247 · `v122_extra.py` 45 / 45 · `converters_e2e.py` 292 / 292 · Chromium 124 / 124

### Unverified

- Windows 실기기 `.bat` / PowerShell 5.1 / `.exe` / UAC, 실제 Android 16 · HyperOS 3 실기기(화면·백그라운드·Wi-Fi/BT),
  실제 상용 대형 모드 `.jar` 변환 · Geyser 인게임, 외부 AI/Ollama, Oracle VM 실기기, Rust Windows `.exe` 로컬 링크 검증 · ARM64 실행
- 화면 미리보기 캡처는 v12.2 시점 이미지(v12.3에서 새로 캡처하지 않음)

---

## [v12.2] — 2026-12-22

Release: `PaperMC Crossplay v12.2 (PC + Mobile APK v1.1.0)`
자산: `PaperMC_PC_AllInOne_v12.2.zip` (1,004,304 B) · `PaperMC_Remote_v12.2.apk` (9,139,732 B) ·
`pc_manual_ko.txt` (61,689 B) · `mobile_manual_ko.txt` (8,958 B)

### Fixed — 🔴 확정 버그 3건

- **PaperMC Fill v3 API 교체** (`start_server.ps1`) — `api.papermc.io/v2`(HTTP 410) 대신
  `fill.papermc.io/v3/projects/paper/versions/<버전>/builds?channel=STABLE` 를 조회하고, `checksums.sha256` 와
  `Get-FileHash -Algorithm SHA256` 을 비교(불일치 시 임시 파일 삭제·실패), 실패 시 수동 다운로드 안내 추가
- **로컬 CSRF / DNS 리바인딩 방어 + 웹훅 마스킹** (`viewer.py`) — POST에서 `Host` 화이트리스트 · `Origin` 일치 ·
  `Sec-Fetch-Site` same-origin/none · `Content-Type: application/json` · `Content-Length` 음수/비정수 400/1MB 초과 413 검사,
  GET에도 `Host` 검사. `/api/status` 는 raw `webhook` 대신 `has_webhook` + `webhook_masked`(끝 4자리만) 반환, `dashboard.html` 도 그에 맞춰 저장/삭제 UI 정리
- **G1 자동 튜닝 플래그 위치 수정** (`start_server.ps1`) — `$g1Flags` 를 `-jar <server.jar> nogui` 앞으로 이동

### Changed — 🟡 / 🟢 PC 보완

- 미리보기 모바일 탭 `실제 화면 열기 ↗` 링크 `8787/mobile_app.html`(403) → `http://<PC IP>:8765/` (`manual.html` · `PaperMC_AutoServer_Guide.html`)
- 버전 표기 `v12.2` 통일 — 내부 버전 상수 · 제목 · `User-Agent` · `build_exe.bat` · 폴더 트리, EXE 이름 `PaperMC_PC_Server_v12.2.exe`
- 접두어별 백업 정리(`world_backup_*` 7 · `world_mobile_*` 5 · `world_bt_*` 5, 사용자 임의 zip 보존) + `.part` → `os.replace` 원자적 백업 · 임시 폴더 추출 후 교체하는 복원 롤백
- 오프라인 LAN `get_local_ip()` 폴백(`viewer.py` · `mobile_bridge.py`) — UDP 실패 시 호스트명 해석 · 비루프백 IPv4 열거
- `mobile_bridge.py` — QR 안내 문구 정정(APK에 카메라 스캐너 없음, `mcremote://` 링크 안내) · PIN 5회 실패마다 1초 지연 · 백업 락/마이크로초 충돌 방지 (프로토콜 유지)
- `oracle_cloud/oracle_connect.bat` — PowerShell 5.1 `Out-File -Encoding ascii` 리다이렉트(UTF-16LE 방지)
- Windows 블루투스 `Python 3.9 이상` 안내 (`bluetooth_bridge.py` · `필수_준비물_및_유의점_가이드.txt` · `사용설명서.txt`)
- `error_advisor.py` `run_health_check(panel_port=PORT)` · `dashboard.html` 클립보드 `.catch` · `사용설명서.txt` Q&A 보강

### Added — 📑 설명서 아코디언 한 줄 리스트 뷰 · 📱 APK v1.1.0

- `manual.html` 81줄 · `PaperMC_AutoServer_Guide.html` 33줄 — 그리드·표·목록을 한 줄씩 보이는 세로 리스트로 통일,
  `<details class="rowacc">` 클릭/탭/Enter 아코디언 펼침, `▾` 셰브론 회전, 검색 자동 펼침 · 모두 펼치기/접기 연동
  (스크롤 진행 바 · 브라우저 창 목업 미리보기 유지, 미리보기 캡처를 v12.2 화면으로 교체)
- `PaperMC_Remote_v12.2.apk` (앱 **v1.1.0**, `versionCode 2`, 기존 v11과 같은 서명으로 덮어 설치 가능)
  — 활성 접속값 분리 · `.imePadding()` · `127.0.0.1` 폴백 · Bluetooth 안정성/권한 문구 · 10초 자동 갱신 정리 ·
  `allowBackup=false` · `저장된 연결 정보 지우기`
- **JAR 모드 변환기** `mod_converter.py` + `PC모드_베드락변환_분석기.bat` · 리소스팩 자동 변환기 · Oracle 클라우드 스크립트를 v12.2 정본으로 동기화

### Added — 저장소 · Rust 브리지

- `server-pack/` 을 v12.2 정본과 동기화 — 40개 파일 중 **39개 바이트 동일**.
  유일한 차이 `server-pack/.github/workflows/build-exe.yml` 은 토큰의 workflows 쓰기 권한 거절을 피하려고 v12.1 파일을 유지
  (v12.2 빌드본과는 버전 문자열 3곳만 다름: `PaperMC_PC_Server_v12` → `_v12.2`, 아티팩트 `…_v12_exe` → `…_v12.2_exe`)
- `papermc-bridge-rs/` 추가 — Python 없이 단일 바이너리로 도는 Rust 휴대폰 리모컨 브리지 소스
  (`Cargo.toml` · `Cargo.lock` · `src/` 9개 · `tests/integration.rs` · `README_KO.txt`, `target/` 제외)
  — `cargo test` **57 / 57**, 정적 `x86_64-unknown-linux-musl` 빌드 **692,344 B**, 실제 바이너리 E2E **61 / 61**,
  Windows/ARM64 는 `cargo check` 타입 검사만 통과(링크·실행은 미확인)
- 빌드 워크플로는 `papermc-bridge-rs/ci-templates/build.yml` 로 보관 — 루트 `.github/workflows/` 에 직접 옮기면
  Windows `.exe` · Linux x86_64 · Oracle ARM64 자동 빌드가 실행됨
- 웹 앱 `releaseInfo.ts` · `ReleaseDownload.tsx` · `ProductPreview.tsx` · `TopBar.tsx` · `App.tsx` ·
  `index.html` · `metadata.json` · `package.json`(`crossplay-forge@12.2.0`) · `package-lock.json` → **v12.2**
  (Release 자산 URL 4개 · 정확한 크기 · **SHA-256** 반영, `src/assets/v12.2/` 실제 화면 캡처 2장으로 교체)

### Tests

- PC `v12_test.py` **247 / 247**, `v122_extra.py` **45 / 45**, `converters_e2e.py` **292 / 292**
- 헤드리스 Chromium `verify_v122.py` **124 / 124**, APK 단위 테스트 **63 / 63**
- Rust `cargo test` **57 / 57**, 정적 musl 빌드 + E2E **61 / 61**
- 웹 앱 `tsc --noEmit` 0건, `vite build` 성공
- Release `v12.2` 자산 4개 URL HTTP 200 · 크기 · SHA-256 원본과 일치

### Unverified

- Windows 실기기 `.bat` / PowerShell 5.1 / `.exe` / UAC, 실제 Android 16 · HyperOS 3 실기기(화면·키보드 inset·Wi-Fi/BT),
  실제 Geyser 인게임, 외부 AI/Ollama, Oracle VM 실기기, Rust Windows `.exe` 링크·ARM64 실행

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
