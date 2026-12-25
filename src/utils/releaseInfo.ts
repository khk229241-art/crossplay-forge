// GitHub Release v12.5 배포 정보 (단일 출처)
// ZIP · APK · JAR 실행 파일은 저장소에 커밋하지 않고 GitHub Release 자산으로만 배포합니다.

export const RELEASE_TAG = 'v12.5';
export const RELEASE_ASSET_COUNT = 24;
export const RELEASE_NAME = 'PaperMC Crossplay v12.5 (PC + mod_converter v12.5.1 · v2 + Mobile APK 12.5.2)';
export const RELEASE_DATE = '2026-12-25';
export const RELEASE_URL = 'https://github.com/khk229241-art/crossplay-forge/releases/tag/v12.5';
const RELEASE_DOWNLOAD_BASE =
  'https://github.com/khk229241-art/crossplay-forge/releases/download/v12.5';

/** PC 통합 패키지(ZIP) 직접 다운로드 URL — 정적 GitHub Pages의 '플러그인 JAR 포함 풀 패키지' 버튼이 사용 */
export const PC_ALLINONE_ZIP_URL = `${RELEASE_DOWNLOAD_BASE}/PaperMC_PC_AllInOne_v12.5.zip`;
export const PC_ALLINONE_ZIP_FILE = 'PaperMC_PC_AllInOne_v12.5.zip';
export const PC_ALLINONE_ZIP_SIZE_BYTES = 2253654;
export const PC_ALLINONE_ZIP_SIZE_LABEL = '2,201 KB';
export const PC_ALLINONE_ZIP_SHA256 =
  'a01719b9e0624fa9386998c14b34eebc5db56a43b2fe39ed69091720e4446591';
export const PC_ALLINONE_ZIP_OS_LABEL = '🪟 Windows용 (.bat)';

/** 🐧 Linux 통합 패키지(ZIP, 2026-12-23 2단계 신규) — Windows PC 통합 패키지의 Linux 동반 패키지 */
export const LINUX_ALLINONE_ZIP_FILE = 'PaperMC_Linux_AllInOne_v12.5.zip';
export const LINUX_ALLINONE_ZIP_URL = `${RELEASE_DOWNLOAD_BASE}/${LINUX_ALLINONE_ZIP_FILE}`;
export const LINUX_ALLINONE_ZIP_SIZE_BYTES = 2245248;
export const LINUX_ALLINONE_ZIP_SIZE_LABEL = '2,193 KB';
export const LINUX_ALLINONE_ZIP_SHA256 =
  '7b8cbd93eeec7794a5428bfcd3ea28b977110fe16a8ceb8df386ad3a80b16c8f';
export const LINUX_ALLINONE_ZIP_OS_LABEL = '🐧 Linux용 (.sh)';
export const LINUX_ALLINONE_ZIP_ROLE =
  'Linux용 통합 패키지 (70개 파일 = server-pack 공용 61개 바이트 미러 + Linux 전용 9개) — start_server.sh · stop_and_backup.sh · update_pack.sh · ollama_setup_ai.sh · ai_autotune.sh · firewall_linux.sh · command_block_ai.sh · 🆕 setup_network_auto.sh(.sh 11개 전부 0755 · LF · bash -n) · LINUX_QUICKSTART.txt · NeoForge 26.3 · ViaProxy · Velocity 2서버 키트의 Linux 파일(start_velocity_all.sh · tools/apply_profile.sh) 포함 · Windows 전용 .bat/.ps1 24개 제외 · command_assistant.py · mod_converter.py v2 포함 · 🆕 tools/net_autofix.py(원클릭 방화벽+UPnP+CGNAT 진단) · 검증 389 PASS / 0 FAIL (SKIP 1: oracle_cloud 업스트림 shellcheck 경고)';

export const PC_EXTRAS_ZIP_FILE_LABEL = 'CrossPlay_Extras_v12.5.zip';

/**
 * 부가 기능 전용 ZIP (v12.5 신규) — 기본 서버 팩(start_server.ps1 · server.properties 등)은 빼고
 * 대시보드 · 모바일 리모컨 앱(APK) · 모드 변환기 플러그인(JAR) · 오라클 클라우드 연동 · 상세 설명서만 모은 패키지.
 * 다운로드 모달 2단계의 '나머지 부가 기능 ZIP 다운로드' 버튼이 이 직링크를 사용한다.
 */
export const PC_EXTRAS_ZIP_FILE = 'CrossPlay_Extras_v12.5.zip';
export const PC_EXTRAS_ZIP_URL = `${RELEASE_DOWNLOAD_BASE}/${PC_EXTRAS_ZIP_FILE}`;
export const PC_EXTRAS_ZIP_SIZE_BYTES = 11761025;
export const PC_EXTRAS_ZIP_SIZE_LABEL = '11.2 MB';
export const PC_EXTRAS_ZIP_SHA256 =
  'f91893ae6da2401e42ae13090c94a1d90481e3cbab9ac6d152de4e38823289df';
export const PC_EXTRAS_ZIP_ROLE =
  '딸깍 1클릭 시작(0_여기만_누르세요_서버시작.bat · 종료및백업 · 대시보드_열기 · tools/oneclick_ctl.ps1) · 스마트 적응형 자동 조절(ai_autotune.bat · tools/adaptive_tuner.py · mobile_bridge.py /api/adaptive) · 안전 자동 업데이터(update_pack.bat · tools/safe_updater.py) · VRAM별 로컬 AI 프리셋(ollama_setup_ai.bat · tools/ollama_vram_helper.py · Modelfile.crossplay) · 대시보드(최신 viewer.py · dashboard.html) · 모바일 리모컨 앱(APK) · 모드 변환기 플러그인(JAR) · 5단계 AI 파이프라인·Geyser Extension 스캐폴드 · 로컬 샌드박스 빌더(sandbox_builder) · 오라클 연동 · 세부 설명.txt · bat_실행방법.txt · ☰ 28주제 도움말 메뉴 설명서까지 모은 81개 파일 · command_assistant.py(자연어→명령어) · command_block_ai.bat · mod_converter.py v2(사전 판별·StagedModPipeline·--resume) · 🆕 fix_network_auto.bat · tools/net_autofix.py(원클릭 방화벽+UPnP+CGNAT 진단) · APK v12.5.2';

/** GitHub Pages 라이브 사이트 (메인 화면) */
export const LIVE_SITE_URL = 'https://khk229241-art.github.io/crossplay-forge/';

/**
 * 빠른 시작 가이드 HTML — v12.5 표기 통일.
 * - 파일명은 북마크·pages.yml 호환을 위해 PaperMC_v12.2_QuickStart.html 그대로 유지한다.
 * - 화면에 보이는 링크 라벨만 QUICKSTART_HTML_LABEL 로 바꿔 v12.2 혼선을 없앤다.
 */
export const QUICKSTART_HTML_URL = `${import.meta.env.BASE_URL}PaperMC_v12.2_QuickStart.html`;
export const QUICKSTART_HTML_LABEL = '빠른 시작 가이드 (v12.5)';
export const QUICKSTART_HTML_NOTE = '기존 파일명 호환 유지';
/**
 * GitHub Pages(`.io`)에서 클릭 한 번으로 열리는 HTML 설명서 (ASCII 파일명 → URL 인코딩 오류 없음).
 * - public/guides/topic-guide.html  (주제별 정리.html)
 * - public/guides/auto-server-guide.html (PaperMC_AutoServer_Guide.html)
 */
export const TOPIC_GUIDE_HTML_URL = `${import.meta.env.BASE_URL}guides/topic-guide.html`;
export const AUTO_SERVER_GUIDE_HTML_URL = `${import.meta.env.BASE_URL}guides/auto-server-guide.html`;
/**
 * GitHub Pages(`.io`)에서 클릭 한 번으로 열리는 보안·바로가기·주제별 HTML 가이드.
 * - public/guides/security-and-guide.html
 * - #windows-security / #smart-app-control / #achievements / #live-reload 등 해시 앵커로 주제 자동 펼침
 */
export const SECURITY_GUIDE_HTML_URL = `${import.meta.env.BASE_URL}guides/security-and-guide.html`;

/**
 * 단독 배포 ZIP 2종(v12.5 신규) — 원하는 기능만 따로 받을 때 사용.
 * 통합 패키지(PaperMC_PC_AllInOne_v12.5.zip)에는 둘 다 들어 있으므로, 통합 패키지를 이미 받았다면 필요 없습니다.
 */
/** 📱 최신 안드로이드 리모컨 앱 v12.5.2 (2026-12-25) — versionCode 6 · 같은 v2 서명 · Release v12.5 의 기존 v12.5 APK 자산은 그대로 보존 */
export const ANDROID_APK_FILE = 'PaperMC_Remote_v12.5.2.apk';
export const ANDROID_APK_URL = `${RELEASE_DOWNLOAD_BASE}/${ANDROID_APK_FILE}`;
export const ANDROID_APK_SIZE_BYTES = 9680748;
export const ANDROID_APK_SIZE_LABEL = '9.2 MB';
export const ANDROID_APK_SHA256 =
  '461ccf5bbe0d43a0bfbb7dcbc5d5d7aeaa7471b242a9d40c8479be411e2d9942';
export const ANDROID_SOURCE_ZIP_FILE = 'papermc-remote-android-v12.5.2.zip';
export const ANDROID_SOURCE_ZIP_URL = `${RELEASE_DOWNLOAD_BASE}/${ANDROID_SOURCE_ZIP_FILE}`;
export const ANDROID_SOURCE_ZIP_SIZE_BYTES = 293916;
export const ANDROID_SOURCE_ZIP_SIZE_LABEL = '287 KB';
export const ANDROID_SOURCE_ZIP_SHA256 =
  '99f54ab5f46c14c86897292e15867072f5f43112517191ef21301224788b81c6';
export const REMOTE_STANDALONE_ZIP_FILE = 'PaperMC_Remote_Standalone_v12.5.zip';
export const REMOTE_STANDALONE_ZIP_URL = `${RELEASE_DOWNLOAD_BASE}/${REMOTE_STANDALONE_ZIP_FILE}`;
export const REMOTE_STANDALONE_ZIP_SIZE_BYTES = 10122596;
export const REMOTE_STANDALONE_ZIP_SIZE_LABEL = '9.7 MB';
export const REMOTE_STANDALONE_ZIP_SHA256 =
  '486bba945543d77cdbe23af93722b87c91b170e95bfb82cb405673e7c2b647ef';
export const MODCONVERTER_STANDALONE_ZIP_FILE = 'ModConverterPlugin_Standalone_v12.5.zip';
export const MODCONVERTER_STANDALONE_ZIP_URL = `${RELEASE_DOWNLOAD_BASE}/${MODCONVERTER_STANDALONE_ZIP_FILE}`;
export const MODCONVERTER_STANDALONE_ZIP_SIZE_BYTES = 2722940;
export const MODCONVERTER_STANDALONE_ZIP_SIZE_LABEL = '2.6 MB';
export const MODCONVERTER_STANDALONE_ZIP_SHA256 =
  'ab03962124f09d2f5366c6bca3e605e21fd9d41fa65066fed5dc709b08f04884';
export const PLUGIN_JAR_FILE = 'ModConverterPlugin-1.0.0.jar';
export const PLUGIN_JAR_URL = `${RELEASE_DOWNLOAD_BASE}/${PLUGIN_JAR_FILE}`;
export const PLUGIN_SOURCE_ZIP_URL = `${RELEASE_DOWNLOAD_BASE}/ModConverterPlugin-1.0.0-source.zip`;
export const PLUGIN_GUIDE_URL = `${RELEASE_DOWNLOAD_BASE}/modconverter_guide_ko.txt`;
export const GUIDE_BY_TOPIC_URL = `${RELEASE_DOWNLOAD_BASE}/guide_by_topic_ko.html`;
export const GUIDE_1ST_URL = `${RELEASE_DOWNLOAD_BASE}/guide_1st_ko.txt`;
/** 세부 설명.txt (Release 파일명 detail_guide_ko.txt · 2026-12-23 신규) */
export const DETAIL_GUIDE_FILE = 'detail_guide_ko.txt';
export const DETAIL_GUIDE_URL = `${RELEASE_DOWNLOAD_BASE}/${DETAIL_GUIDE_FILE}`;
export const DETAIL_GUIDE_SIZE_BYTES = 384995;
export const DETAIL_GUIDE_SIZE_LABEL = '376 KB';
export const DETAIL_GUIDE_SHA256 =
  '02b2c2ac9c6c799e60190838505247a7fd500eb59bc7b82a3922b6773c0ce0c3';
/** bat_실행방법.txt (Release 파일명 bat_guide_ko.txt · 2026-12-23 신규) */
export const BAT_GUIDE_FILE = 'bat_guide_ko.txt';
export const BAT_GUIDE_URL = `${RELEASE_DOWNLOAD_BASE}/${BAT_GUIDE_FILE}`;
export const BAT_GUIDE_SIZE_BYTES = 33617;
export const BAT_GUIDE_SIZE_LABEL = '33 KB';
export const BAT_GUIDE_SHA256 =
  'a13e1d4a60c358420863ccf4d2f4718c3bd116d046aa5a666420bb6728b39494';
/**
 * ⚔️ CrossPlayPack v1.0.0 (선택 · 옵셔널 · 2026-12-24 신규) — 모드 없이 PC(Java) + 모바일(Bedrock) 양쪽에서
 * 똑같이 쓰는 기능 6종을 더하는 단독 Paper 1.21.1 플러그인 + 베드락 리소스팩 + 소스/설명서.
 * 통합 패키지(ZIP)에는 들어 있지 않으며, 원하는 사람만 Release 에서 따로 받습니다.
 */
export const CROSSPLAYPACK_JAR_FILE = 'CrossPlayPackPlugin-1.0.0.jar';
export const CROSSPLAYPACK_JAR_URL = `${RELEASE_DOWNLOAD_BASE}/${CROSSPLAYPACK_JAR_FILE}`;
export const CROSSPLAYPACK_JAR_SIZE_BYTES = 118687;
export const CROSSPLAYPACK_JAR_SIZE_LABEL = '116 KB';
export const CROSSPLAYPACK_JAR_SHA256 =
  '33c305ce1b6ca5dae2c52ecd642fd561a73b159fda5220bf4fffd1109483fe6d';
export const CROSSPLAYPACK_MCPACK_FILE = 'CrossPlayPack_Bedrock.mcpack';
export const CROSSPLAYPACK_MCPACK_URL = `${RELEASE_DOWNLOAD_BASE}/${CROSSPLAYPACK_MCPACK_FILE}`;
export const CROSSPLAYPACK_MCPACK_SIZE_BYTES = 5550;
export const CROSSPLAYPACK_MCPACK_SIZE_LABEL = '5.4 KB';
export const CROSSPLAYPACK_MCPACK_SHA256 =
  'ad81976bb3c443af72b25cff63037559290f6d013b0584626576da773f61dcdd';
export const CROSSPLAYPACK_SOURCE_ZIP_FILE = 'CrossPlayPackPlugin-1.0.0-source.zip';
export const CROSSPLAYPACK_SOURCE_ZIP_URL = `${RELEASE_DOWNLOAD_BASE}/${CROSSPLAYPACK_SOURCE_ZIP_FILE}`;
export const CROSSPLAYPACK_SOURCE_ZIP_SIZE_BYTES = 80361;
export const CROSSPLAYPACK_SOURCE_ZIP_SIZE_LABEL = '78 KB';
export const CROSSPLAYPACK_SOURCE_ZIP_SHA256 =
  '67923ced39f17de0c9256357bdfabdc6e004043f3c725fbe3a2bdc10793ef880';
export const CROSSPLAYPACK_README_FILE = 'crossplaypack_readme_ko.txt';
export const CROSSPLAYPACK_README_URL = `${RELEASE_DOWNLOAD_BASE}/${CROSSPLAYPACK_README_FILE}`;
export const CROSSPLAYPACK_README_SIZE_BYTES = 24304;
export const CROSSPLAYPACK_README_SIZE_LABEL = '24 KB';
export const CROSSPLAYPACK_README_SHA256 =
  'aad4e0c0da58f54baeb200a91767f1e48ef42f827f3512abf0df5fe1f45e8a76';
/** CrossPlayPack 기능 6종 — config.yml `features:` 키 이름 · 기본값 전부 ON(true) · OP `/cpp toggle <키> on|off` */
export const CROSSPLAYPACK_FEATURES: Array<{ key: string; label: string; defaultOn: boolean }> = [
  { key: 'custom-items', label: '커스텀 무기 3종 — 번개 검 · 질풍 단검 · 치유 지팡이 (+ /cpp give)', defaultOn: true },
  { key: 'teleport', label: '이동 편의 — /sethome · /home · /delhome · /spawn · /tpa · /tpaccept', defaultOn: true },
  { key: 'economy-shop', label: '경제 & 상점 — /wallet(/돈) · /pay · /shop (단일 탭 상점)', defaultOn: true },
  { key: 'mobile-menu', label: '모바일 친화 통합 메뉴 — /menu (Floodgate SimpleForm 우선 · GUI/채팅 폴백)', defaultOn: true },
  { key: 'quests', label: '일일 퀘스트 3종 — /quest (hunter · artisan · slayer)', defaultOn: true },
  { key: 'boss', label: '미니 보스 — /boss spawn zombie|skeleton (BossBar 체력 · 참여 보상)', defaultOn: true },
];

/** 예시 도식 이미지 (Pages public/images) — 이해용 구조 비교 예시 도식(실제 게임 캡처 아님) */
export const COMPARE_DIAGRAM_URL = `${import.meta.env.BASE_URL}images/java-vs-bedrock-flow.png`;

export type ReleaseAssetKind =
  | 'pc-zip'
  | 'linux-zip'
  | 'extras-zip'
  | 'standalone-remote'
  | 'standalone-modconverter'
  | 'android-apk'
  | 'plugin-jar'
  | 'source-zip'
  | 'pc-manual'
  | 'topic-html'
  | 'mobile-manual'
  | 'bridge-bin'
  | 'server-pack-zip'
  | 'bedrock-mcpack';

export interface ReleaseAssetInfo {
  id: string;
  /** 화면에 보여 주는 파일 이름 */
  displayName: string;
  /** GitHub Release 자산의 실제 파일 이름 (한글은 _ 로 치환되어 올라갔습니다) */
  fileName: string;
  sizeLabel: string;
  sizeBytes: number;
  /** GitHub Release에 게시된 자산의 SHA-256 (소문자 16진수 64자) */
  sha256: string;
  description: string;
  url: string;
  kind: ReleaseAssetKind;
}

export const RELEASE_ASSETS: ReleaseAssetInfo[] = [
  {
    id: 'pc-allinone',
    displayName: 'PaperMC_PC_AllInOne_v12.5.zip',
    fileName: 'PaperMC_PC_AllInOne_v12.5.zip',
    sizeLabel: PC_ALLINONE_ZIP_SIZE_LABEL,
    sizeBytes: PC_ALLINONE_ZIP_SIZE_BYTES,
    sha256: PC_ALLINONE_ZIP_SHA256,
    description:
      '🪟 Windows용 (.bat) PC 통합 패키지 v12.5 (2026-12-25 최종 통합 갱신 · 87개 파일) — 🆕 NeoForge 26.3 · 26.3 미만 자동 ViaProxy(`tools/neoforge_config.py`) · Velocity 2서버(`velocity_dual_server/` 25개 파일 · start_velocity_all.bat) · AI 반복 패리티 루프(`tools/parity_loop_neoforge.py`) · 0_여기만_누르세요_서버시작.bat 딸깍 1클릭 · 🆕 `fix_network_auto.bat` + `tools/net_autofix.py`(원클릭 방화벽 19132 TCP+UDP · 25565 TCP + UPnP 포트 매핑 + 이중 공유기/CGNAT 진단 + 접속 주소 분리 출력) · update_pack.bat + tools/safe_updater.py(안전 자동 업데이터 · SHA-256 검증 · 월드·설정 보호 · 자동 백업/롤백) · ollama_setup_ai.bat + tools/ollama_vram_helper.py + Modelfile.crossplay(VRAM별 로컬 AI 프리셋 crossplay-admin) · ai_autotune.bat(Windows 1-click · 순수 ASCII·CRLF) · tools/adaptive_tuner.py(--fix-all/--fix KEY 경고 자동 수정) · 3줄_빠른시작.txt · bat_실행방법.txt(513줄) · 세부 설명.txt(4,961줄 · 83개 파일 전수 사전 · 18개 자산 표 · [F군] 키트 29개) · `command_assistant.py`(자연어 → Java 명령어 · Floodgate `.닉네임` · 위험 명령 경고 · AI 선택) · `command_block_ai.bat`(순수 ASCII+CRLF · 메뉴 [6] 조용한 서버 도움말 = 팬 소음·로그 도배 2항목) · `mod_converter.py` v2(사전 판별 SUPPORTED/PARTIAL_BEST_EFFORT/UNSUPPORTED_SKIP · StagedModPipeline · `--resume`) · 주제별 정리.html(83개 파일 최신) · 비속어/패드립 차단 필터 · 스마트 앱 컨트롤 안내 · Fill v3 자동 다운로드(SHA-256 검증) · 로컬 LLM no-cap · tools/hardware_autotune.py · velocity_dual_server/ 25개(velocity.toml · forwarding.secret 자리표시자 · start_velocity_all.bat · VELOCITY_QUICKSTART.txt) · Linux 사용자는 PaperMC_Linux_AllInOne_v12.5.zip(🐧 Linux용 .sh · 70개 파일)',
    url: `${RELEASE_DOWNLOAD_BASE}/PaperMC_PC_AllInOne_v12.5.zip`,
    kind: 'pc-zip',
  },
  {
    id: 'linux-allinone',
    displayName: LINUX_ALLINONE_ZIP_FILE,
    fileName: LINUX_ALLINONE_ZIP_FILE,
    sizeLabel: LINUX_ALLINONE_ZIP_SIZE_LABEL,
    sizeBytes: LINUX_ALLINONE_ZIP_SIZE_BYTES,
    sha256: LINUX_ALLINONE_ZIP_SHA256,
    description: LINUX_ALLINONE_ZIP_ROLE,
    url: LINUX_ALLINONE_ZIP_URL,
    kind: 'linux-zip',
  },
  {
    id: 'pc-extras',
    displayName: PC_EXTRAS_ZIP_FILE,
    fileName: PC_EXTRAS_ZIP_FILE,
    sizeLabel: PC_EXTRAS_ZIP_SIZE_LABEL,
    sizeBytes: PC_EXTRAS_ZIP_SIZE_BYTES,
    sha256: PC_EXTRAS_ZIP_SHA256,
    description:
      '부가 기능 전용 ZIP (맞춤 설정 ZIP만 받은 분용, 2026-12-25 최종 통합 갱신 — 81개 파일) — 기본 서버 팩(start_server.ps1 · start-server.bat · server.properties 등)은 빼고 딸깍 1클릭(0_여기만_누르세요_서버시작.bat · 0_여기만_누르세요_종료및백업.bat · 1_대시보드_열기.bat · 3줄_빠른시작.txt · tools/oneclick_ctl.ps1) · 스마트 적응형 자동 조절(ai_autotune.bat · tools/adaptive_tuner.py · mobile_bridge.py /api/adaptive) · 최신 대시보드(viewer.py · dashboard.html) · 모바일 리모컨 앱(PaperMC_Remote_v12.5.2.apk) · 모드 변환기 플러그인(ModConverterPlugin-1.0.0.jar) · 오라클 클라우드 연동 · 상세 설명서(1순위 설명서.txt · 세부 설명.txt · bat_실행방법.txt · 주제별 정리.html · ☰ 28주제 검색 메뉴) · 로컬 샌드박스 빌더(sandbox_builder/ — javac 자동 빌드·AI 재수정 러너 + paper_bridge 샘플) · command_assistant.py(자연어→명령어) · command_block_ai.bat · mod_converter.py v2 · 🆕 fix_network_auto.bat · tools/net_autofix.py(원클릭 방화벽+UPnP+CGNAT 진단) · 부가기능_구성안내.txt 를 모은 81개 파일. 통합 패키지와 겹치는 69개 파일은 바이트 단위 동일 (맞춤 설정 ZIP과 같은 폴더에 풀면 겹치는 파일 덮어쓰기로 합쳐짐)',
    url: PC_EXTRAS_ZIP_URL,
    kind: 'extras-zip',
  },
  {
    id: 'remote-standalone',
    displayName: REMOTE_STANDALONE_ZIP_FILE,
    fileName: REMOTE_STANDALONE_ZIP_FILE,
    sizeLabel: REMOTE_STANDALONE_ZIP_SIZE_LABEL,
    sizeBytes: REMOTE_STANDALONE_ZIP_SIZE_BYTES,
    sha256: REMOTE_STANDALONE_ZIP_SHA256,
    description:
      '📦 리모컨 단독 — 휴대폰 리모컨만 필요할 때. PaperMC_Remote_v12.5.2.apk(v12.5.2 · versionCode 6 · 5탭 대시보드/알림/로그/튜너/AI 제어 · Liquid Glass·App Store HIG·60fps UI/UX · 자연어 커맨드 자동 생성 · 349/349) + Rust 브리지 3종(Windows/Linux x86_64/Linux ARM64) + mobile_bridge.py(적응형 API 포함)·bluetooth_bridge.py + mobile_app.html(PWA) + 실행 .bat 2개 + 리모컨_단독_설치및사용법.txt (13개 파일). 서버 본체·모드 변환기·대시보드 없음. 통합 패키지에는 이미 포함',
    url: REMOTE_STANDALONE_ZIP_URL,
    kind: 'standalone-remote',
  },
  {
    id: 'modconverter-standalone',
    displayName: MODCONVERTER_STANDALONE_ZIP_FILE,
    fileName: MODCONVERTER_STANDALONE_ZIP_FILE,
    sizeLabel: MODCONVERTER_STANDALONE_ZIP_SIZE_LABEL,
    sizeBytes: MODCONVERTER_STANDALONE_ZIP_SIZE_BYTES,
    sha256: MODCONVERTER_STANDALONE_ZIP_SHA256,
    description:
      '📦 모드 변환기 단독 — 서버 플러그인만 필요할 때. ModConverterPlugin-1.0.0.jar + ModConverterPlugin-1.0.0-source.zip(소스 · 선택) + ModConverterPlugin_설치및사용법.txt(단독판) (3개 파일). plugins/ 폴더에 JAR만 넣으면 파이썬 없이 /modconvert 사용. 리모컨·서버 실행 도구 없음. 통합 패키지에는 이미 포함',
    url: MODCONVERTER_STANDALONE_ZIP_URL,
    kind: 'standalone-modconverter',
  },
  {
    id: 'android-remote',
    displayName: ANDROID_APK_FILE,
    fileName: ANDROID_APK_FILE,
    sizeLabel: ANDROID_APK_SIZE_LABEL,
    sizeBytes: ANDROID_APK_SIZE_BYTES,
    sha256: ANDROID_APK_SHA256,
    description:
      '⭐ 최신 안드로이드 리모컨 앱 v12.5.2 (versionCode 6 · 9,680,748 B · 🆕 Liquid Glass UI/UX · App Store HIG 요약 스트립 · 60fps 마이크로인터랙션(눌림 0.97f·페이드) · 알림 탭 + AI/LLM 오류 자동 진단 + 3단계 스마트 적응형 AI + 명령어 자연어 → Java 커맨드 자동 생성/복사 · 5탭 대시보드/알림/로그/튜너/AI 제어 · 349/349 · 같은 v2 서명이라 기존 앱 위에 덮어 설치) — 게임 접속 앱 아님(마크는 공식 앱으로 접속, 이 APK는 폰에서 PC 서버 상태·접속자·백업을 원격 관리) · 알림 탭(서버 열림/꺼짐 · 연결 끊김/재연결 · 포트 닫힘 · 백업 성공/실패 · 로그 ERROR 자동 기록 · 배지 · 필터 전체/오류/연결/백업 · 최근 100건) · AI/LLM 오류 자동 진단(Claude·Gemini·DeepSeek·OpenAI·Ollama·LM Studio·OpenAI 호환 7종 · 오류 로그 40줄 · 원인 + 해결 단계 1→2→3 · PIN/API 키/IPv4 마스킹 · 자동 요청 10분 1회) · 3단계 스마트 적응형 자동 조절(튜너 탭 · rule/hybrid/ai_delegate · 허용 10키 가드레일 · 드라이런·적용·1-click 롤백 · PC 브리지 /api/adaptive/preview|apply|rollback · 오프라인이면 앱 로컬 미리보기 폴백) · AI 제어 탭(튜너와 같은 상태 공유 · [API / 로컬 LLM 연동] 버튼 + 상태 알약 미연결/로컬 LLM 연결됨(키 불필요)/API 연결됨 · 로컬·클라우드 프리셋 · 연결 테스트/해제 · 예산·라우팅 · 자동 진단) · 경고 자동 수정(경고 행 1-tap 자동 수정 · 모든 경고 일괄 해결 · 🤖 AI로 모든 오류 자동 수정 = AI 미연결 시 내장 규칙 엔진으로 즉시 해결) · 하단 5탭 X / N 카운터(344dp 미만 가로 스크롤) · 48dp 터치 타겟 · WCAG 대비 · 같은 서명이라 덮어 설치 가능',
    url: ANDROID_APK_URL,
    kind: 'android-apk',
  },
  {
    id: 'android-remote-source',
    displayName: ANDROID_SOURCE_ZIP_FILE,
    fileName: ANDROID_SOURCE_ZIP_FILE,
    sizeLabel: ANDROID_SOURCE_ZIP_SIZE_LABEL,
    sizeBytes: ANDROID_SOURCE_ZIP_SIZE_BYTES,
    sha256: ANDROID_SOURCE_ZIP_SHA256,
    description:
      '📱 PaperMC Remote v12.5.2 안드로이드 앱 소스 ZIP — Kotlin + Jetpack Compose 전체 소스(61개 항목 · `app/src` · Gradle 래퍼 · README) · versionCode 6 / versionName 12.5.2 · 단위 테스트 349/349 · 같은 v2 서명(`8c71b9fb…654b9`) · `local.properties` 없이 Android Studio에서 열면 됩니다',
    url: ANDROID_SOURCE_ZIP_URL,
    kind: 'source-zip',
  },
  {
    id: 'modconverter-plugin',
    displayName: 'ModConverterPlugin-1.0.0.jar',
    fileName: 'ModConverterPlugin-1.0.0.jar',
    sizeLabel: '201 KB',
    sizeBytes: 205893,
    sha256: '7eb38d01d4bafbd6db22eb1d3a937d139cca5f86714be96ddffe766a6a7694e8',
    description:
      '⭐ 단독 플러그인 v1.0.0 (2026-12-23 갱신) — plugins/ 폴더에 jar 하나만 넣으면 파이썬 없이 동작. /modconvert analyze·convert·install·ai-rebuild(5단계 A~E · Geyser Extension 스캐폴드 · 출력 모드 5종 · BedrockBundler 안내 · 복합 라우팅 · 예산 6종) (Paper 1.20.4~1.21.x · Java 17+, 자체 테스트 530/530)',
    url: `${RELEASE_DOWNLOAD_BASE}/ModConverterPlugin-1.0.0.jar`,
    kind: 'plugin-jar',
  },
  {
    id: 'plugin-guide',
    displayName: 'ModConverterPlugin_설치및사용법.txt',
    fileName: 'modconverter_guide_ko.txt',
    sizeLabel: '40 KB',
    sizeBytes: 41161,
    sha256: '2b9d65ca2e2a886e1176aaa58f80b622522069540f1de012cb8a3776ee7b8033',
    description:
      'ModConverterPlugin v1.0.0 설치·명령어·AI provider·출력 모드·Geyser Extension·BedrockBundler·필수/선택 체크리스트·한계 고지 안내 (Release 파일명 modconverter_guide_ko.txt · 표시 이름 ModConverterPlugin_설치및사용법.txt)',
    url: `${RELEASE_DOWNLOAD_BASE}/modconverter_guide_ko.txt`,
    kind: 'pc-manual',
  },
  {
    id: 'plugin-source',
    displayName: 'ModConverterPlugin-1.0.0-source.zip',
    fileName: 'ModConverterPlugin-1.0.0-source.zip',
    sizeLabel: '2.4 MB',
    sizeBytes: 2511856,
    sha256: 'a50014b14b32954da1085240f175c0a1289ff501de325dc43ab3483794d3c0c6',
    description:
      'ModConverterPlugin v1.0.0 전체 소스(Chunk E Geyser Extension · 출력 모드 · BedrockBundler 포함) + 빌드용 libs/ + build.sh · test.sh (JAVA_HOME 미지정 시 PATH의 JDK 17+ 사용 · 자체 테스트 530/530 · Git 저장소에는 jar/zip 미커밋)',
    url: `${RELEASE_DOWNLOAD_BASE}/ModConverterPlugin-1.0.0-source.zip`,
    kind: 'source-zip',
  },
  {
    id: 'pc-manual',
    displayName: '1순위 설명서.txt',
    fileName: 'guide_1st_ko.txt',
    sizeLabel: '105 KB',
    sizeBytes: 107767,
    sha256: '9101facb3705762484a1829b64791715d659888e3e16297c14ef931ec5a46105',
    description:
      '맨 먼저 읽는 총괄 길잡이 — 3줄 요약 · 왕초보 필수/선택 설치 체크리스트 · 처음 시작 5단계 체크리스트 · [8] AI 모드 변환기(5단계 파이프라인 · Geyser Extension · BedrockBundler · 로컬 LLM no-cap · 무거운 모드 판별 · 결과물 공유) · [9] 안전 자동 업데이트 · 웹 로그 저장 · VRAM별 로컬 AI 프리셋 · [10] NeoForge 26.3 · 자동 ViaProxy · Velocity 2서버 · AI 반복 비교 · [11] 모든 마크 버전(1.8.8~26.3+)·버전 직접 입력 · [12] PC 모드 vs 모바일(베드락) — 되는 것 / 안 되는 것 · FAQ (zip 안의 1순위 설명서.txt 와 같은 파일)',
    url: `${RELEASE_DOWNLOAD_BASE}/guide_1st_ko.txt`,
    kind: 'pc-manual',
  },
  {
    id: 'detail-guide',
    displayName: '세부 설명.txt',
    fileName: DETAIL_GUIDE_FILE,
    sizeLabel: DETAIL_GUIDE_SIZE_LABEL,
    sizeBytes: DETAIL_GUIDE_SIZE_BYTES,
    sha256: DETAIL_GUIDE_SHA256,
    description:
      '🆕 초상세 백과사전급 오프라인 매뉴얼 (4,961줄 · 384,995 B · 13개 챕터 + 13-12 NeoForge/ViaProxy/Velocity · 13-14 모든 마크 버전) — 초보자부터 서버 운영자·개발자까지 원리·전체 파일 구조(83개 [F군] 키트 29개 포함)·18개 자산 표·문제 해결·모드 변환·브리지·클라우드까지 가장 자세하게 설명 (zip 안의 세부 설명.txt 와 같은 파일)',
    url: DETAIL_GUIDE_URL,
    kind: 'pc-manual',
  },
  {
    id: 'bat-guide',
    displayName: 'bat_실행방법.txt',
    fileName: BAT_GUIDE_FILE,
    sizeLabel: BAT_GUIDE_SIZE_LABEL,
    sizeBytes: BAT_GUIDE_SIZE_BYTES,
    sha256: BAT_GUIDE_SHA256,
    description:
      '🆕 .bat 실행 방법 왕초보 설명서 (.bat란? · 압축 완전히 풀기 · SmartScreen “추가 정보 → 실행” · 속성 → 차단 해제 · PowerShell Unblock-File · C:\mcserver 권장 · 관리자 권한 구분 · 방화벽 개인/공용 · 창이 바로 꺼질 때 CMD로 확인 · .bat→.exe 비권장) (zip 안의 bat_실행방법.txt 와 같은 파일)',
    url: BAT_GUIDE_URL,
    kind: 'pc-manual',
  },
  {
    id: 'topic-html',
    displayName: '주제별 정리.html',
    fileName: 'guide_by_topic_ko.html',
    sizeLabel: '1.2 MB',
    sizeBytes: 1268960,
    sha256: '19ac912ea69462a109713b9a43135bbfe5506622fe38958f3cc4ff57583c6b42',
    description:
      '브라우저용 왕초보 상세 매뉴얼 v12.5 — ☰ 전체 도움말·문제 해결 메뉴(28개 미세 주제 실시간 검색 · 동의어 · 1클릭 복사 · 오프라인 동작) · 2026-12-23 로컬 LLM no-cap 섹션 · 2026-12-23 최종 통합 섹션(필수/선택 체크리스트 · 비교 예시 도식 인라인 · 5단계 AI 파이프라인/복합 라우팅/토큰 예산/90% 기준선 · 복사 버튼) · 주제별 아코디언 · 검색 (zip 안의 주제별 정리.html 과 같은 파일)',
    url: `${RELEASE_DOWNLOAD_BASE}/guide_by_topic_ko.html`,
    kind: 'topic-html',
  },
  {
    id: 'mobile-manual',
    displayName: '휴대폰용_사용설명서.txt',
    fileName: 'mobile_manual_ko.txt',
    sizeLabel: '8.7 KB',
    sizeBytes: 8958,
    sha256: 'bb966c23349fd111a402192a6f3016ca42e1e5b306b1a08c070df7d46150f998',
    description: '휴대폰(리모컨 APK)용 연결 설명서 — 포트 8787(PC 대시보드) · 8765(리모컨) 구분 안내 (v12.2와 같은 파일)',
    url: `${RELEASE_DOWNLOAD_BASE}/mobile_manual_ko.txt`,
    kind: 'mobile-manual',
  },
];

/**
 * 변경점(RELEASE_HIGHLIGHTS) 표시용 파싱 결과.
 * - title: 목록에 보이는 짧은 제목 (원문의 첫 ' — ' 앞 구간 · 날짜 접두어는 요약 구간과 결합)
 * - details: 항목을 펼쳤을 때 보이는 상세 본문 (원문의 사실 정보를 그대로 보존)
 */
export interface ReleaseHighlightEntry {
  title: string;
  details: string;
}

const HIGHLIGHT_SEP = ' — ';
const HIGHLIGHT_TITLE_MAX = 80;

/** 백틱(`코드`) 안쪽은 자르지 않고 ' · ' 구간 경계에서만 제목 문구를 줄인다. */
function shortenHighlightClause(clause: string, maxLen: number): string {
  if (clause.length <= maxLen) return clause;
  let inCode = false;
  let lastBreak = -1;
  let lastSafeSpace = -1;
  for (let i = 0; i < clause.length; i += 1) {
    const ch = clause[i];
    if (ch === '`') inCode = !inCode;
    if (inCode) continue;
    if (clause.startsWith(' · ', i)) {
      if (i <= maxLen) lastBreak = i;
      else break;
    }
    if (ch === ' ' && i <= maxLen) lastSafeSpace = i;
  }
  if (lastBreak > 0) return `${clause.slice(0, lastBreak).trimEnd()}…`;
  if (lastSafeSpace > 0) return `${clause.slice(0, lastSafeSpace).trimEnd()}…`;
  return `${clause.slice(0, maxLen).trimEnd()}…`;
}

/**
 * 변경점 한 줄을 제목 + 접이식 상세로 나눈다.
 * - "🐧 2026-12-23 2단계 (최종) — Linux 통합 패키지 신규 · … — 상세 …" → 날짜 접두어 + 요약 구간을 제목으로
 * - 제목이 길면 괄호 부연을 상세 본문 앞으로 옮겨 제목을 짧게 유지(내용 손실 없음)
 */
export function parseReleaseHighlight(raw: string): ReleaseHighlightEntry {
  const text = raw.trim();
  const sepIndex = text.indexOf(HIGHLIGHT_SEP);
  if (sepIndex < 0) {
    return { title: text, details: '' };
  }
  let title = text.slice(0, sepIndex).trim();
  let details = text.slice(sepIndex + HIGHLIGHT_SEP.length).trim();

  if (/\d{4}-\d{2}-\d{2}/.test(title) && title.length <= 30) {
    const nextSep = details.indexOf(HIGHLIGHT_SEP);
    if (nextSep > 0) {
      const clause = details.slice(0, nextSep).trim();
      const rest = details.slice(nextSep + HIGHLIGHT_SEP.length).trim();
      const combined = `${title}${HIGHLIGHT_SEP}${clause}`;
      if (combined.length <= HIGHLIGHT_TITLE_MAX) {
        title = combined;
        details = rest;
      } else {
        const budget = HIGHLIGHT_TITLE_MAX - title.length - HIGHLIGHT_SEP.length;
        title = `${title}${HIGHLIGHT_SEP}${shortenHighlightClause(clause, budget)}`;
        // details 는 요약 구간까지 포함한 원문을 그대로 유지해 정보 손실이 없다.
      }
    }
  }

  if (title.length > HIGHLIGHT_TITLE_MAX) {
    const paren = title.indexOf(' (');
    if (paren > 0) {
      const parenNote = title.slice(paren + 1).trim();
      title = title.slice(0, paren).trim();
      details = details ? `${parenNote}${HIGHLIGHT_SEP}${details}` : parenNote;
    }
  }

  return { title, details };
}

export interface ReleaseHighlightPart {
  kind: 'text' | 'code' | 'bold';
  value: string;
}

/** 원문의 인라인 마크다운(`코드` · **굵게**)을 조각으로 분리한다 — 화면에 ` 나 ** 기호가 그대로 보이지 않게 한다. */
export function splitHighlightInline(text: string): ReleaseHighlightPart[] {
  const parts: ReleaseHighlightPart[] = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*)/g;
  let lastIndex = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > lastIndex) parts.push({ kind: 'text', value: text.slice(lastIndex, index) });
    const token = match[0];
    if (token.startsWith('`')) {
      parts.push({ kind: 'code', value: token.slice(1, -1) });
    } else {
      parts.push({ kind: 'bold', value: token.slice(2, -2) });
    }
    lastIndex = index + token.length;
  }
  if (lastIndex < text.length) parts.push({ kind: 'text', value: text.slice(lastIndex) });
  return parts;
}

/**
 * GitHub Actions 자동 첨부 보조 자산 4종 (Rust 리모컨 브리지 3종 + 서버팩 ZIP 사본).
 * 기본 다운로드 목록(9종)은 단순하게 유지하되, 단일 출처 정합성을 위해 크기·SHA-256을 함께 관리합니다.
 */
export const RELEASE_AUX_ASSETS: ReleaseAssetInfo[] = [
  {
    id: 'bridge-windows',
    displayName: 'papermc-bridge-windows-x86_64.exe',
    fileName: 'papermc-bridge-windows-x86_64.exe',
    sizeLabel: '387 KB',
    sizeBytes: 396288,
    sha256: '83b5b2916354fc383ed12ac2d59279ac5fb29ef93f586b66678cc7882ea06d79',
    description: 'Python 없이 단독 실행하는 Rust 리모컨 브리지 (Windows x86_64 · HTTP 8765 · UDP 8766, Bluetooth 제외)',
    url: `${RELEASE_DOWNLOAD_BASE}/papermc-bridge-windows-x86_64.exe`,
    kind: 'bridge-bin',
  },
  {
    id: 'bridge-linux-x86_64',
    displayName: 'papermc-bridge-linux-x86_64',
    fileName: 'papermc-bridge-linux-x86_64',
    sizeLabel: '559 KB',
    sizeBytes: 572128,
    sha256: 'dfc62ebf21ecbc70778585a7df28f132ab333d393a40e86c92bb1f1c04b1c866',
    description: 'Rust 리모컨 브리지 (Linux x86_64 정적 musl · HTTP 8765 · UDP 8766)',
    url: `${RELEASE_DOWNLOAD_BASE}/papermc-bridge-linux-x86_64`,
    kind: 'bridge-bin',
  },
  {
    id: 'bridge-linux-aarch64',
    displayName: 'papermc-bridge-linux-aarch64',
    fileName: 'papermc-bridge-linux-aarch64',
    sizeLabel: '581 KB',
    sizeBytes: 594912,
    sha256: '94ee08722ab5ee950522fe73778eedcb8d86fecd59dc9e8a182baf4079ad21d0',
    description: 'Rust 리모컨 브리지 (Linux ARM64 정적 musl · 오라클 클라우드 Always Free용)',
    url: `${RELEASE_DOWNLOAD_BASE}/papermc-bridge-linux-aarch64`,
    kind: 'bridge-bin',
  },
  {
    id: 'actions-server-pack',
    displayName: 'crossplay-server-pack.zip',
    fileName: 'crossplay-server-pack.zip',
    sizeLabel: '2,204 KB',
    sizeBytes: 2256442,
    sha256: 'e413d5df016c2cd2e2904bcd733cbd0dbe0f22513517e212665f49f13418b86f',
    description: 'GitHub Actions 자동 생성 서버팩 (PaperMC_PC_AllInOne_v12.5.zip과 같은 87개 파일 + 디렉터리 엔트리 23 · 이미 통합 ZIP을 받았다면 무시)',
    url: `${RELEASE_DOWNLOAD_BASE}/crossplay-server-pack.zip`,
    kind: 'server-pack-zip',
  },
];

/**
 * ⚔️ 선택(옵셔널) CrossPlayPack v1.0.0 자산 4종 — 모드 없이 PC + 모바일 공통 기능을 더하는 단독 플러그인 세트.
 * 통합 패키지에는 포함되지 않으며, 통합 패키지를 받았다면 필요할 때만 추가로 받습니다.
 */
export const CROSSPLAYPACK_ASSETS: ReleaseAssetInfo[] = [
  {
    id: 'cpp-plugin-jar',
    displayName: CROSSPLAYPACK_JAR_FILE,
    fileName: CROSSPLAYPACK_JAR_FILE,
    sizeLabel: CROSSPLAYPACK_JAR_SIZE_LABEL,
    sizeBytes: CROSSPLAYPACK_JAR_SIZE_BYTES,
    sha256: CROSSPLAYPACK_JAR_SHA256,
    description:
      '⚔️ CrossPlayPackPlugin v1.0.0 (선택 · 옵셔널) — 모드 없이 PC(Java) + 모바일(Bedrock) 양쪽에서 함께 쓰는 기능 6종(전부 선택식 ON/OFF · 기본 ON)을 더하는 단독 Paper 1.21.1 / Java 21 플러그인. plugins/ 폴더에 넣고 서버 재시작 · Floodgate/Geyser는 선택(softdepend). 기능 토글 /cpp toggle <기능> on|off · /cpp features · 모바일 터치 폴백 /cpp use. 실제 인게임 플레이는 미확인(Paper 1.21.1 콘솔 기동 · 단위 테스트 168/168 · Paper API 컴파일까지 확인).',
    url: CROSSPLAYPACK_JAR_URL,
    kind: 'plugin-jar',
  },
  {
    id: 'cpp-bedrock-mcpack',
    displayName: CROSSPLAYPACK_MCPACK_FILE,
    fileName: CROSSPLAYPACK_MCPACK_FILE,
    sizeLabel: CROSSPLAYPACK_MCPACK_SIZE_LABEL,
    sizeBytes: CROSSPLAYPACK_MCPACK_SIZE_BYTES,
    sha256: CROSSPLAYPACK_MCPACK_SHA256,
    description:
      '베드락 리소스팩 (선택 동반 파일) — manifest format_version 2 · 고유 UUID 2개 · 32×32 픽셀아트 텍스처 3종(번개 검 · 질풍 단검 · 치유 지팡이) · pack_icon 128×128 · ko_KR/en_US.lang. plugins/Geyser-Spigot/packs/ 에 복사 후 서버 재시작(또는 /geyser reload). ⚠️ Bedrock에서 커스텀 텍스처로 보이려면 Geyser custom item 매핑(CustomModelData ↔ Bedrock item)을 버전에 맞게 추가로 설정해야 하며, 매핑이 없어도 기본 외형으로 기능은 그대로 동작합니다.',
    url: CROSSPLAYPACK_MCPACK_URL,
    kind: 'bedrock-mcpack',
  },
  {
    id: 'cpp-source-zip',
    displayName: CROSSPLAYPACK_SOURCE_ZIP_FILE,
    fileName: CROSSPLAYPACK_SOURCE_ZIP_FILE,
    sizeLabel: CROSSPLAYPACK_SOURCE_ZIP_SIZE_LABEL,
    sizeBytes: CROSSPLAYPACK_SOURCE_ZIP_SIZE_BYTES,
    sha256: CROSSPLAYPACK_SOURCE_ZIP_SHA256,
    description:
      '개발자용 전체 소스 (40개 파일) — Java 소스 · plugin.yml · config.yml · 단위 테스트 168개(src/test) · build.sh · .mcpack 생성/검증 스크립트(tools/) · README_KO.txt · VERIFICATION.txt. Release JAR·.mcpack 과 같은 소스입니다.',
    url: CROSSPLAYPACK_SOURCE_ZIP_URL,
    kind: 'source-zip',
  },
  {
    id: 'cpp-readme',
    displayName: 'README_KO.txt (설치 · 터치 호환 설명서)',
    fileName: CROSSPLAYPACK_README_FILE,
    sizeLabel: CROSSPLAYPACK_README_SIZE_LABEL,
    sizeBytes: CROSSPLAYPACK_README_SIZE_BYTES,
    sha256: CROSSPLAYPACK_README_SHA256,
    description:
      'CrossPlayPackPlugin v1.0.0 + CrossPlayPack_Bedrock.mcpack 한국어 사용 설명서 — 설치 4단계 · 명령어 한눈에 보기 · 모바일(베드락 터치) 상호작용 호환성 점검 표 · 기능 6종 선택(토글) 방법 · 커스텀 무기 상세 · 검증 결과와 정직한 미확인 사항. Release 자산 파일명은 crossplaypack_readme_ko.txt 입니다.',
    url: CROSSPLAYPACK_README_URL,
    kind: 'pc-manual',
  },
];

export const RELEASE_PORTS: Array<{ port: string; proto: string; label: string }> = [
  { port: '8787', proto: 'HTTP', label: 'PC 대시보드 (viewer.py · 127.0.0.1)' },
  { port: '8765', proto: 'HTTP', label: '휴대폰 리모컨 브리지 (mobile_bridge.py / Rust papermc-bridge)' },
  { port: '8766', proto: 'UDP', label: '휴대폰 리모컨 자동 검색' },
  { port: '25565', proto: 'TCP', label: '마인크래프트 PC(Java) 접속' },
  { port: '19132', proto: 'TCP+UDP', label: '마인크래프트 모바일(Bedrock) 접속 — NetherNet 시그널링(TCP)+게임(UDP)' },
];

export const RELEASE_HIGHLIGHTS: string[] = [
  '🛠️ 2026-12-25 v12.5.2 — **원클릭 네트워크 자동 설정(UPnP/방화벽/CGNAT) · APK v12.5.2 · 단계별 가이드 · UI/UX 3건** — ① 🛠️ **원클릭 자동 설정** `fix_network_auto.bat`(Windows: 방화벽 `19132 TCP+UDP` · `25565 TCP` 자동 추가 + `tools/net_autofix.py`) · `setup_network_auto.sh`(Linux: ufw + 같은 진단) — 로컬 IPv4 자동 탐지 · 공인 IP 조회(공개 API 2곳 폴백) · SSDP UPnP IGD 자동 탐색 + `AddPortMapping`(`19132/TCP` · `19132/UDP` · `25565/TCP` · SOAP XML 직접 처리 · 외부 패키지 0) · 공유기 WAN IP vs 공인 IP 비교로 이중 공유기/통신사 CGNAT 판별(`10.` · `100.64–127.` · `172.16–31.` · `192.168.`) · 로컬 TCP `19132` 시그널링 대기 확인 · 접속 주소 분리 출력(같은 집 Wi-Fi `내부 IP:19132` vs 다른 집 친구 `공인 IP:19132`) · UPnP 실패/CGNAT 시 Playit.gg / 오라클 24시간 무료 서버 안내 · `--dry-run` · `--json` · `--check-only` · 단위 테스트 31/31 ② 🪜 **웹 `NetworkSetupStepsGuide`** — 기본 접힘 4단계(1 원클릭 실행 · 2 접속 주소 구분 · 3 UPnP 꺼짐 수동 포워딩 · 4 이중 공유기/CGNAT) · 개별 펼침 + `모두 펼치기`/`모두 접기` · 순수 CSS `grid-template-rows: 0fr→1fr` + `opacity`(reduced-motion `0s`) · `aria-expanded`/`aria-controls` · 44px+ 터치 타겟 · `NetworkGuideView` 상단 배치 ③ 📱 **APK v12.5.2** (`PaperMC_Remote_v12.5.2.apk` **9,680,748 B** `461ccf5bbe0d43a0bfbb7dcbc5d5d7aeaa7471b242a9d40c8479be411e2d9942` · versionCode 6 / versionName 12.5.2 · 349/349 · Liquid Glass·App Store HIG·60fps UI/UX) + 소스 ZIP `papermc-remote-android-v12.5.2.zip` **293,916 B** `99f54ab5…81c6` ④ ♿ **UI 3건** — `DownloadFlowModal` 한국어 IME 조합 중 Esc/Tab 가드(`isComposing || keyCode === 229`) · `CommandBlockGeneratorCard` 단일 `role="switch"` + 동적 `aria-checked` · `ProfileAndPacksPanel` `기본 추천` 배지 `bg-emerald-700` 대비 교정 ⑤ 📦 **ZIP 5종 재포장** — PC **2,253,654 B** `a01719b9…6591`(87개) · Linux **2,245,248 B** `7b8cbd93…6c8f`(70개 = 공용 61 + Linux 9 · `.sh` 11개 0755 · 검증 389 PASS / 0 FAIL) · server-pack **2,256,442 B** `e413d5df…b86f`(87개 + 디렉터리 23) · Extras **11,761,025 B** `f91893ae…89df`(81개 · 공유 69/69 동일) · Remote Standalone **10,122,596 B** `486bba94…47ef`(APK v12.5.2) · Release `v12.5` 자산 **24개 유지**(기존 `v12.3` 18자산 무변경) · `tsc --noEmit` 0 · `vite build` 성공 · `test_bat_safety.py` 7/7 · 비로그인 GET 24/24 HTTP 200 + 크기·SHA-256 일치',
  '🫧 2026-12-25 v12.5 — **웹 · .bat · .sh UI/UX 업그레이드** — ① 🫧 **Liquid Glass v1 포인트 적용**(순수 CSS 경량 · WebGL2·`<canvas>` 0 · 외부 패키지 0 · gzip +1.58 kB) — 상단 CTA `lg-btn-primary` · 활성 탭 렌즈 `lg-tab-active` · 히어로·Release·생성기 카드 `lg-glass` · 추천 카드(Windows/Linux) `lg-glass-accent` · ON/OFF 스위치 `lg-switch`(`role=switch` 유지) · 다운로드 모달 `lg-modal` · `@supports not (backdrop-filter)` 불투명 폴백 · 저사양 모바일 blur 12px ② ♿ **WCAG 대비 교정** — 흰 배경 위 `text-slate-400`(2.56:1) 33곳 → `text-slate-500`(4.76:1) (placeholder 포함 · 어두운 터미널 안 2곳은 유지) ③ ⏱️ **`prefers-reduced-motion` 전역 `0.01ms` → `0s`** ④ 🏬 **Apple App Store식 요약 스트립** `release-summary-strip` (v12.5 · Windows · Linux · Android · 무료 오픈소스 · 24개 자산 · `tabular-nums` · 한 줄) ⑤ 🖥️ **CLI 메뉴 UX 대칭 반영** — `command_block_ai.bat`(순수 ASCII+CRLF+BOM 0 · 섹션 박스 헤더 · `[1]`~`[6]` 그룹핑 · `[RECOMMENDED]` 태그 · `[6]` 조용한 서버 도움말 딱 2항목 그대로 · `gamerule` 없음) + `command_block_ai.sh`(0755 · LF · 같은 박스 헤더/그룹/RECOMMENDED · `bash -n`) ⑥ 📦 **ZIP 4종 재포장 · Release `v12.5` 자산 24개 유지** — PC **2,253,654 B** `a01719b9…6591` · Linux **2,245,248 B** `7b8cbd93…6c8f`(70개 = 공용 61 + Linux 9) · server-pack **2,256,442 B** `e413d5df…b86f` · Extras **11,761,025 B** `f91893ae…89df`(81개 · 공유 69/69 동일) · 기존 `v12.3` 18자산 무변경 · `tsc` 0 · `vite build` 성공 · `test_bat_safety.py` 7/7 · `verify_linux_pack.py` 389 PASS / 0 FAIL · Playwright 390×844/844×390/1280×900 · 비로그인 GET 24/24 HTTP 200',
  '🚀 2026-12-25 v12.5 — **최종 통합 배포** — ① 📱 **APK v12.5.2** (`PaperMC_Remote_v12.5.2.apk` **9,680,748 B** `461ccf5b…9942` · versionCode 6 / versionName 12.5.2 · 같은 v2 서명 `8c71b9fb…654b9` · 명령어 자연어→자바 커맨드 자동 생성 · 테스트 349/349) + 소스 ZIP(`papermc-remote-android-v12.5.2.zip` **293,916 B** `99f54ab5…81c6`) ② 🧱 **커맨드 블록 자동 생성기 카드**(`CommandBlockGeneratorCard` · ON/OFF 토글 · 예시 칩 6개 · 🤖 AI 생성·다듬기 · Google 검색 폴백·검색 결과에서 커맨드 추출 · 위험 명령 경고 · Floodgate `.닉네임`) + 서버 소음 도움말(기본 접힘 · **딱 2항목**: 팬 소리 · 콘솔 로그 도배 · `gamerule` 없음) ③ 🧪 **모드 변환기 v2 사전 판별**(`ModPrecheckSummaryNote` · SUPPORTED / PARTIAL_BEST_EFFORT / UNSUPPORTED_SKIP · 5단계 파이프라인 · `--resume`) ④ PC `server-pack/` **87개 파일**(`command_assistant.py` · `command_block_ai.bat` 추가 · `mod_converter.py` v2) ⑤ ZIP 5종 재포장(PC **2,253,654 B** `a01719b9…6591` · Linux **2,245,248 B** `7b8cbd93…6c8f` 70개 · server-pack **2,256,442 B** `e413d5df…b86f` · Extras **11,761,025 B** `f91893ae…89df` 81개 · Remote Standalone **10,122,596 B** `486bba94…47ef`) ⑥ Release `v12.5` 자산 22 → **24개**(기존 `v12.3` 18자산 무변경) ⑦ 🛠️ **리눅스·윈도우 감사 수정 H-1~H-4 · M-1~M-4**(`safe_updater.py` `command_assistant.py`·`velocity_dual_server/*` 허용·비밀값 보호·신규 파일 권한 0644/0755 · Linux `command_block_ai.sh` 래퍼 · `LINUX_QUICKSTART.txt` 「🔇 서버가 시끄울 때?」 2항목 · `adaptive_tuner.py` 로컬 LLM 자동 감지·base_url 검증 · `mod_converter.py`·`adaptive_tuner.py` 리다이렉트 헤더 유출 차단 · `command_assistant.py` `밤→낮`/`낮→밤` 인식) · `verify_linux_pack.py` 389 PASS / 0 FAIL · AI 감사 77/77 · `tsc` 0 · `vite build` 성공 · Playwright 390×844/844×390/1280×900 · 비로그인 GET 24/24 HTTP 200',
  '⚔️ 2026-12-24 v12.5 — **선택(옵셔널) CrossPlayPack v1.0.0** — 모드 없이 PC(Java)+모바일(Bedrock) 공통 기능 6종(커스텀 무기 3종 · 이동/TPA · 경제/상점 · 모바일 `/menu` · 일일 퀘스트 · 미니 보스)을 더하는 단독 Paper 1.21.1 플러그인(`CrossPlayPackPlugin-1.0.0.jar` **118,687 B** `33c305ce…fe6d`) + 베드락 리소스팩(`CrossPlayPack_Bedrock.mcpack` **5,550 B** `ad81976b…dcdd`) + 소스 ZIP(**80,361 B** `67923ced…f880`) + 설치·터치 호환 설명서(`crossplaypack_readme_ko.txt` **24,304 B** `aad4e0c0…8a76`). 기능 6종은 전부 선택식 ON/OFF(`config.yml` `features:` · OP `/cpp toggle <기능> on|off` · `/cpp features` · 기본 전부 ON) · 모바일 터치 우선(단일 탭 상점 `[구매]`/`[판매]` 탭 전환 · `/cpp use` 스킬 폴백 · `/tpa` 무인자 친구 선택 · Floodgate `.닉네임` 접두사 무시 매칭) · Geyser custom item 매핑은 선택(없어도 기본 외형으로 동작) · 실제 인게임 플레이는 미확인. 웹 다운로드 카드에 **선택(옵셔널)** 섹션 + `CrossPlayPack v1.0.0 기능 6종 ON/OFF · 모바일 터치 호환 안내 보기` 기본 접힘 토글 · Release `v12.5` 자산 18 → **22개**(기존 `v12.3` 18자산 보존)',
  '⚖️ 2026-12-24 v12.5 — 웹·.bat·설명서에 「모드 vs 모바일(베드락): 되는 것 / 안 되는 것」 명시 — 공용 접이식 버튼 `모드 vs 모바일(베드락): 되는 것 / 안 되는 것 보기`(기본 접힘 · 44px+ · `aria-expanded`)를 「🧩 모드+플러그인」 탭과 `서버 빌더` 하단에 배치 · O(서버 플러그인 · 커스텀 텍스처/효과 · Floodgate Form · 순정 PaperMC+Geyser/Floodgate) / X(클라이언트 전용 Java 모드 · 남의 `.jar` 자동 재빌드) / 추천(모드 없이 `PaperMC 단독`) · `.bat` 배너 `[INFO]`/`[LIMIT]`/`[TIP]` 3줄(ASCII+CRLF) · `1순위 설명서.txt` [12] · `3줄_빠른시작.txt` 2줄 · ZIP 4종 재포장(PC 2,194,261 B · Linux 2,181,924 B · server-pack 2,197,049 B · Extras 11,583,659 B) · Release `v12.5` 5자산 교체(18개 유지 · `v12.3` 보존)',
  '🧩 2026-12-24 v12.5 — 「모드+플러그인」 전용 탭(기본 Velocity 2서버 · 서버 빌더와 같은 상태 공유) · ⭐ 가장 추천 풀 패키지 배지 · 전체 v12.5 버전 통일 · APK v12.5(versionCode 4 · 9,566,052 B `d369970d…6e20` · 214/214) — 상단 탭 10개(`X / 10`) · `모드+플러그인` 탭에서 엔진(Velocity 2서버 기본 / PaperMC 단독 / NeoForge 26.3 단독) · RAM 프로필 빠른 선택(자동 감지 / 16GB 게임 병행 / 16GB 서버 전용 / 저사양 / 고사양) · MC 버전과 ViaProxy 자동 브리지 상태 · 포트·명령어(25565 TCP · 19132 TCP+UDP · 127.0.0.1:25566/25567 · `/server mods` ↔ `/server lobby`) · Windows/Linux 빠른 다운로드 · `자세한 설명 보기` 기본 접힘(44px+ · 390px 넘침 0) · 엔진 상태는 `engineStore` 로 `서버 빌더` 엔진 카드와 즉시 공유 · 다운로드 모달·다운로드 카드·모드+플러그인 탭·안내 카드에 **⭐ 가장 추천** 배지 · Release `v12.5` 자산 18개(기존 `v12.3` Release 보존)',
  '🐧 2026-12-23 2단계 (최종) — Linux 통합 패키지 신규 · 83개 파일 최신 미러 · 🪟 Windows용 / 🐧 Linux용 분리 · Release 자산 18개 — `PaperMC_Linux_AllInOne_v12.5.zip`(66개 파일 = server-pack 공용 59개 바이트 미러 + Linux 전용 7개 · 2,181,924 B `f2e0fa8e…15df`) · `.sh` 9개 전부 0755(LF · `bash -n` · shellcheck 무경고) · NeoForge 26.3 · ViaProxy · Velocity 키트의 Linux 파일 포함 · `verify_linux_pack.py` 331 PASS / 0 FAIL. 문서 정리: `세부 설명.txt` 384,995 B `02b2c2ac…e0c3`(4,961줄 · 54개 → 83개 · `bd515546…` → `9101facb…6105` · [F군] 29개 사전 · 13-12 섹션) · `주제별 정리.html` 1,268,960 B `19ac912e…6b42` · `bat_실행방법.txt` 33,617 B `a13e1d4a…9494`(513줄) · 웹 다운로드 카드 맨 위 🪟 Windows용 (.bat) / 🐧 Linux용 (.sh) 2장 분리 카드 + 각 자산 OS 배지(상세는 기본 접힘) · ZIP 4종 재포장: PC 2,194,261 B `710a84a1…4bf3` · Linux 2,181,924 B `f2e0fa8e…15df` · server-pack 2,197,049 B `d22d95d7…b8a6` · Extras 11,583,659 B `8b869786…11c0` · Release `v12.5` 자산 17 → 18개 · 비로그인 GET 18/18 HTTP 200',
  '🧩 2026-12-23 1단계 — NeoForge 26.3 · 자동 ViaProxy · Velocity 2서버(mods + plugins) · AI 반복 패리티 루프 — 웹 `서버 엔진 · 듀얼 서버 선택` 카드(src/components/NeoForgeVelocityCard.tsx): 기본 PaperMC 그대로 · 선택 필 ① PaperMC ② NeoForge 26.3(mods/) ③ Velocity 2서버(RAM 자동 조절) · MC 버전 26.3 미만이면 ViaProxy + Geyser-ViaProxy 자동 브리지 안내 배너 · 상세 2개(포트 격리·버전 매트릭스 / parity_score 루프·클라이언트 모드 한계)는 `자세한 설명 보기` 뒤로 기본 접힘(엔진 변경 시 다시 접힘 · 엔진 선택은 UI 로컬 상태만 변경해 ZIP 생성·EULA 가드 무변경). PC `server-pack/` 83개 파일: tools/neoforge_config.py(26.3 = Geyser-NeoForge + Floodgate-NeoForge · transport: nethernet · 19132/TCP+UDP / 26.3 미만 = ViaProxy 3.5.1 + Geyser-ViaProxy 브리지 자동 생성 · eula=false 유지) · tools/parity_loop_neoforge.py(portable ↔ manual_required 정직 분리 · parity_score 0–100% 목표 90% · TARGET_REACHED/MAX_ROUNDS/STALLED_NO_PROGRESS · PARITY_DIFF_REPORT.md · API 키 마스킹) · tools/hardware_autotune.py(RAM/CPU 자동 감지 · Low/16GB Gaming/16GB Dedicated/High) · velocity_dual_server/(25개 파일 · start_velocity_all.bat 하나로 Paper lobby 127.0.0.1:25566 + NeoForge mods 127.0.0.1:25567 + Velocity 25565/TCP · Bedrock 19132/TCP+UDP · `/server mods` ↔ `/server lobby` · forwarding.secret 첫 실행 자동 생성). ZIP 3종 재포장: PaperMC_PC_AllInOne_v12.5.zip **2,194,261 B** `710a84a1…4bf3`(83개) · crossplay-server-pack.zip **2,197,049 B** `d22d95d7…b8a6`(83개 + 디렉터리 23) · CrossPlay_Extras_v12.5.zip **11,583,659 B** `8b869786…11c0`(77개 · 공유 65/65) · guide_1st_ko.txt **107,767 B** `9101facb…6105`(1,352줄). 검증: tsc 0 · vite build 성공 · test_neoforge_kit.py 37/37 · test_bat_safety.py 7/7 · 로컬 Playwright 114/114 · Release 자산 18개 · 비로그인 GET 18/18 HTTP 200',
  '♻️ 2026-12-23 최종 통합 2 — 안전 자동 업데이터(`update_pack.bat`) · 웹 `로그 파일(.log) 다운로드` · VRAM별 로컬 AI 프리셋(`ollama_setup_ai.bat` · `crossplay-admin`) — `update_pack.bat`(순수 ASCII·CRLF): `[1]` 미리보기 · `[2]` 안전 업데이트 · `[3]` 롤백 · SHA-256 검증 · world/·plugins/·server.properties·config 보호 · `backups/update_*` 자동 백업 · 실패 시 자동 롤백 · 기능 .py 6종·oracle_cloud·Modelfile.crossplay 안전 갱신 · 이미 최신이면 ZIP 다운로드 0. 🤖 AI 제어판 상단 `로그 파일(.log) 다운로드` 1-tap 버튼(44px+·누를 때만 저장) → `crossplay-diagnostic-YYYYMMDD_HHMMSS.log` (API 키·PIN·토큰 자동 `[REDACTED]` 마스킹 · "crossplay-diagnostic-….log 저장을 시작했어요 (비밀값 자동 마스킹)."). `ollama_setup_ai.bat` + `Modelfile.crossplay` + `tools/ollama_vram_helper.py` — NVIDIA VRAM 자동 감지 → 4GB/CPU · 6GB · 8GB `qwen2.5-coder:7b` 추천 · 12GB+ 티어 메뉴 8종 → `ollama pull` → `ollama create crossplay-admin` → `ollama ps` (오류·경고 자동 수정 전용 · 허용 키 9개 · 엄격 JSON). ZIP 3종 재포장: `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a1…4bf3`(83개) · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d7…b8a6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786…11c0`(77개 · 공유 65/65). 검증: tsc 0 · vite build 성공 · `test_safe_updater.py` 34/34 · `test_diagnostic_log.mjs` 19/19 · ollama 테스트 95/95 · bat 안전 전수 · adaptive tuner 101/101 · 라이브 Playwright(.log 실제 다운로드 포함) · Release 자산 18개 · 18/18 HTTP 200',
  '🚀 2026-12-23 최종 통합 — 경고 자동 수정(웹·BAT·APK) · `자세한 설명 보기` 접기 · 390px 헤더 · APK 214/214 — 빨간 차단/노란 성능 경고 행마다 1-tap `자동 수정`(그 키 1개만 즉시 수정·변경 건수 갱신) · `모든 경고 일괄 해결` · `🤖 AI로 모든 오류 자동 수정`(AI 미연결 → 내장 규칙 엔진으로 즉시 전부 해결 + "AI 미연결 → 내장 규칙 엔진으로 경고 N건을 자동 해결했어요." 안내 · 연결 실패 시 규칙 폴백). 사용자가 버튼을 직접 클릭할 때만 실행(마운트·탭 전환·연결 상태 변경 자동 실행 0) · 최적화·절전 ↔ 🤖 AI 제어판 즉시 미러링 · 모드 설명/가드레일/무엇을·왜는 `자세한 설명 보기 / 접기`(44px+·기본 닫힘) 뒤로 · 미리보기 클릭 시 계획 미리보기로 스크롤+강조 · 390px `서버 팩 다운로드` 마지막 글자 잘림 제거·탭 화살표 frosted pill · adaptive_tuner `--fix-all`/`--fix KEY` + ai_autotune.bat [6][7] · APK 214/214(경고 자동 수정 31개 테스트) · ZIP 3종·detail 재포장',
  '⬇️ 다운로드 모달 1단계 맨 위에 ① 기본 풀 패키지 바로 다운로드 버튼 추가 — 서버 팩 다운로드 버튼을 누르면 뜨는 모달에서 맞춤 설정 없이 고정 통합 패키지(PaperMC_PC_AllInOne_v12.5.zip)를 한 번에 받을 수 있습니다(「고정 패키지 · 폼 설정 미반영 · 초보자 바로 실행」 안내 · 바로 아래에 기존 맞춤 설정 ZIP 다운로드 버튼 유지 · 52px+ 터치 타겟 · 390×844/844×390/1280×900에서 넘침 0)',
  '🤖 3단계 스마트 적응형 자동 조절 + 🤖 AI 제어판 미러 탭 + `X / N` 탭 카운터/스크롤 힌트 (2026-12-23) — 원래 최적화 탭 하단의 «스마트 적응형 자동 조절» 컨트롤을 옮기지 않고 같은 공유 상태(useAiControl)를 구독하는 복제 탭 추가(상단 `API / 로컬 LLM 연동` 버튼 + 상태 알약 `미연결`/`로컬 LLM 연결됨 (키 불필요)`/`API 연결됨` · 로컬·클라우드 프리셋 · 연결 테스트/해제 · 3모드 rule/hybrid/ai_delegate · 예산·라우팅 · 자동진단 · 허용 10키 가드레일 · 드라이런·적용·1-click 롤백). TopBar 에 현재 탭 `X / N` 배지와 넘칠 때 좌우 페이드+44px 화살표 추가(모바일·가로·1024~1279px·1280px). PC 팩에 `ai_autotune.bat`(순수 ASCII+CRLF) · `tools/adaptive_tuner.py` 추가, `mobile_bridge.py` 에 기존 X-PIN 인증 재사용 `POST /api/adaptive/preview|apply|rollback` · `GET /api/adaptive/backups` 추가(기존 엔드포인트 무변경 · API 키 비노출 · 64KB 상한). ZIP 3종 재포장: `PaperMC_PC_AllInOne_v12.5.zip` **2,194,261 B** `710a84a1…4bf3`(83개) · `crossplay-server-pack.zip` **2,197,049 B** `d22d95d7…b8a6`(83개 + 디렉터리 23) · `CrossPlay_Extras_v12.5.zip` **11,583,659 B** `8b869786…11c0`(77개 · 공유 65/65 바이트 동일 · 새 APK 포함). 검증: tsc 0 · vite build 성공 · adaptive tuner 101/101 · bat 안전 3/3+7/7 · 브리지 실HTTP 21/21 · 로컬 Playwright 132/132. 🆕 2026-12-23 최종 통합: 경고 자동 수정(개별 1-tap · 일괄 · 🤖 AI 규칙 폴백) · `자세한 설명 보기` 접기 · `--fix-all`/`--fix KEY` · ai_autotune.bat [6][7].',
  '📝 설명서 .bat 인코딩 문구 정정 (2026-12-23) — 1순위 설명서.txt Q18 · 세부 설명.txt [A-7] · 주제별 정리.html/PaperMC_AutoServer_Guide.html FAQ #14 에 남아 있던 “.bat은 UTF-8 + chcp 65001” 문구를 실제(100% 순수 ASCII + 엄격 CRLF + BOM 없음 + chcp 65001 >nul · 한글 출력은 .ps1/Python)로 정정. public/guides 사본·helpTopics 동기화 · ZIP 3종 + 안내서 자산 3종 갱신(Release 자산 18개)',
  '🪟 모든 .bat 순수 ASCII + CRLF 전수 수정 (2026-12-23) — 웹 빌더 start-server.bat 생성기(bundleBuilder.ts·server.ts)가 LF+한글 UTF-8 이라 한글 Windows CP949 cmd.exe에서 줄이 밀리던 버그 해결. 정적 .bat 17개(server-pack 15·legacy 1·ws-oneclick 사본) 전부 0x80 이상 바이트 0개 · BOM 없음 · @echo off / chcp 65001 >nul / setlocal EnableExtensions · if(...) 블록 제거 · 한글 파일명은 ASCII 와일드카드 참조. 신규 test_bat_safety.py 7/7(정적·생성·ZIP 3종)',
  '🖱️ 딸깍 1클릭 서버 시작 (신규) — 0_여기만_누르세요_서버시작.bat 하나만 더블클릭하면 Java 21·EULA 확인 → 대시보드 자동 열림 → 서버 자동 시작 · 0_여기만_누르세요_종료및백업.bat(월드 백업 + 안전 종료) · 1_대시보드_열기.bat · 3줄_빠른시작.txt · tools/oneclick_ctl.ps1 · 대시보드 초간단 모드(새 브라우저 기본 ON) · POST /api/apply-and-restart(설정 저장 → 공지 → save-all flush → 자동 재시작, 카운트다운 0~30초 · CSRF/DNS 리바인딩 방어 유지 · 화이트리스트 6종 명령)',
  '📘 새 설명서 2종 — bat_실행방법.txt(33 KB · 513줄 · .bat가 뭔지부터 압축 풀기 · SmartScreen 추가 정보→실행 · 속성 차단 해제 · PowerShell Unblock-File · C:\mcserver 권장 · 관리자 권한 구분 · 방화벽 개인/공용 · 창이 바로 꺼질 때 CMD로 오류 확인 · .bat→.exe 비권장) · 세부 설명.txt(376 KB · 4,961줄 · 13챕터 초상세 매뉴얼) — Release 자산 detail_guide_ko.txt · bat_guide_ko.txt 로도 직접 다운로드 가능',
  '🛡️ 보안·바로가기·주제별 가이드 HTML (신규) — guides/security-and-guide.html: 10개 주제 아코디언(브라우저→CMD 원리 · .bat→.exe 3가지 · Windows 보안 바로가기 URI 4종(windowsdefender:// · ms-settings:windowsdefender) · SmartScreen · 스마트 앱 컨트롤 · Defender 폴더 제외 · Bedrock 도전과제 원리 · 실시간 적용 vs 재시작 비교표 · 단독 배포 2종 · 프로필/프리셋 4종) · 1클릭 복사 · 해시 앵커 자동 펼침 · 외부 CDN 0 · 390px/1280px 대응',
  '💾 프로필 저장·불러오기 (신규) — 서버 빌더 하단 패널에서 설정을 .crossplay-profile.json 으로 내보내기/불러오기(최대 512KB · 엄격 검증 · 한국어 오류 · 비밀값·EULA·JAR 미저장) · 기본 리소스팩 프리셋 4종(감마 Fullbright · 나이트 비전 대안 · 공학/자동화 · UI 최적화) · 실시간 적용 vs 서버 재시작 탭 표',
  '📦 단독 배포 2종 (신규) — PaperMC_Remote_Standalone_v12.5.zip(리모컨 전용 13개 파일 · 10,004,517 B · 9.5 MB · `6432cd82…6e43` · 경고 자동 수정 반영 새 APK 214/214) · ModConverterPlugin_Standalone_v12.5.zip(모드 변환기 플러그인 전용 3개 파일 · 2.6 MB). 통합 패키지에는 둘 다 포함되어 있어 원하는 것만 따로 받을 때만 쓰면 됩니다',
  '🧭 ☰ 전체 도움말·문제 해결 메뉴 (신규) — 우상단 ☰ 버튼으로 28개 미세 주제를 실시간 검색(한글 부분검색 · 동의어 · 에러 코드 매칭) · 카테고리 칩 8개 · 항목 펼침 + 1클릭 복사. 웹 앱과 오프라인 HTML 설명서 2종에 동일 적용.',
  '📖 GitHub Pages HTML 뷰어 정리 — guides/topic-guide.html · guides/auto-server-guide.html (ASCII 파일명으로 코드 화면 없이 웹 화면 바로 열기) · 웹 앱 TopBar·ReleaseDownload·AI 탭에 바로 열기 버튼 · 여백·행간·제목 위계 정돈.',
  '🤖 AI 모드 변환기 탭 (신규) — 왕초보 명령어 생성기(실행 환경·출력 모드 5종·프로바이더·복합 라우팅·예산 6종) + 1클릭 복사 · 필수 vs 선택 체크리스트 · Java(PC) vs Bedrock(모바일) 비교 예시 도식 · 5단계 AI 파이프라인/90% 기준선/무거운 모드 판별(UNCONVERTIBLE_STOP) 안내 · 설명서·플러그인 다운로드 링크',
  '🧩 Chunk E Geyser Extension 스캐폴드 + 출력 모드 선택 (mod_converter.py · ModConverterPlugin 공통) — geyser_ext/extension.yml + GeyserDefineCustomItemsEvent · NonVanillaCustomItemDefinition Java 초안(비-바닐라 모드 아이템 등록, Geyser API 2.9.3+/2.11.0+) · BedrockBundler(Nexo/ItemsAdder, Java 21+·Paper 1.21.4+·Geyser 2.11.0+) 안내',
  '📚 설명서 왕초보 개편 — 1순위 설명서.txt · 필수_준비물_및_유의점_가이드.txt · 주제별 정리.html · PaperMC_AutoServer_Guide.html · QuickStart · 플러그인 사용법에 필수/선택 체크리스트, 용어 풀이, 복사-붙여넣기 4단계, 비교 도식 이미지 인라인',
  '🧩 ModConverterPlugin-1.0.0.jar (신규) — plugins/ 에 jar 하나만 넣으면 파이썬 없이 /modconvert analyze·convert·install·ai-rebuild · 모드 .jar 안전 분석(상한 15,000 엔트리·64MB·256MB·압축률 100x) · RP/BP 초안 · Geyser v2 매핑 · 한국어 호환성 리포트',
  '🧩 CrossPlay_Extras_v12.5.zip (11.0 MB · 77개 파일 · 2026-12-23 최종 통합 갱신) — 기본 서버 팩은 빼고 딸깍 1클릭(0_여기만_누르세요_서버시작.bat 등) · 최신 대시보드 · 모바일 리모컨 앱(APK) · 모드 변환기 플러그인(JAR) · 오라클 연동 · 세부 설명.txt · bat_실행방법.txt · sandbox_builder 로컬 빌드 러너만 모은 부가 기능 ZIP. 통합 패키지와 겹치는 65개 파일 바이트 동일. 웹 앱에서 맞춤 설정 ZIP을 받은 뒤 안내 모달 2단계에서 바로 받을 수 있습니다',
  '📄 PC 패키지 v12.5 갱신 — 83개 파일(서버팩 45 + 딸깍 3 bat · 3줄_빠른시작.txt · tools/oneclick_ctl.ps1 · 세부 설명.txt · bat_실행방법.txt) = server-pack/ 과 바이트 동일 · 설명서 1순위 설명서.txt(총괄 길잡이) + 세부 설명.txt(4,961줄 백과사전) + bat_실행방법.txt + 주제별 정리.html(브라우저 상세 매뉴얼) · 🆕 Terracotta/NetherNet 전수 패치(bedrock.transport: nethernet · firewall.bat TCP 19132 · error_advisor InitialConnection 149/83/13/122 진단)',
  '🧩 mod_converter.py v12.5 — Zip-bomb 방어(15,000 엔트리·단일 64MB·누적 256MB·압축률 100x) · 경로 탈출 차단 · quilt.mod.json / 멀티라인 TOML / blockstates / 레시피 7종 · Geyser v2 식별자 정규화 · 손상·0바이트 자산 제외 (165/165 + 교차 패리티 112/112)',
  '📱 PaperMC_Remote_v12.5.2.apk (v12.5.2 · versionCode 6 · 9,680,748 B · `461ccf5b…9942` · 349/349 · 커맨드 블록 자동 생성 카드 · 서버 소음 도움말) — 이전 v12.5 APK `9,566,052 B d369970d…6e20` 도 Release 에 보존 — 게임 접속 앱이 아닌 선택용 원격 관리 앱 · 🆕 5탭(대시보드/알림/로그/튜너/AI 제어) · 🆕 3단계 스마트 적응형 자동 조절(튜너 탭 · rule/hybrid/ai_delegate · 가드레일 10키 · 드라이런/적용/1-click 롤백) · 🆕 AI 제어 탭(튜너와 상태 공유 · [API / 로컬 LLM 연동] 버튼 + 상태 알약 · 로컬/클라우드 프리셋) · 알림 탭(서버/포트/백업/로그 오류 자동 기록 · 배지 · 필터 · 100건) · 연결된 AI/LLM 오류 자동 진단(7종 · 오류 로그 40줄 · 원인+해결 단계 · 마스킹) · 지수 백오프 재시도 · 배터리 보호 · InFlightGuard · 48dp 터치 타겟 · WCAG 대비',
  '🔥 로컬 LLM 진짜 no-cap — ollama/lmstudio/로컬 OpenAI 호환 + 예산 auto(unlimited)에서 출력 토큰 상한(max_tokens) 생략(Ollama 네이티브 options.num_predict=-1) · 프롬프트 12,000자 절단 해제 · --ai-max-retries 0/--max-rounds 0(오류가 바뀌면 계속, 같은 오류 3회 연속이면 STALLED_IDENTICAL_ERROR 안전 중단) · HTTP 400 컨텍스트 초과는 CONTEXT_LIMIT_EXCEEDED 로 정직 실패 · 유료 API 는 유한 상한 유지',
  '🛡️ 보안 점검 — Rust zip 9.10.0 · apps/desktop electron 45.8.2 + overrides · 로컬/OSV 취약점 0건 · Rust 브리지 3종 & Desktop Setup EXE Actions 빌드 성공',
  '🌐 GitHub Pages 라이브 — https://khk229241-art.github.io/crossplay-forge/ 에서 웹 앱과 빠른 시작 페이지를 바로 사용할 수 있습니다',
];
