// GitHub Release v12.3 배포 정보 (단일 출처)
// ZIP · APK · JAR 실행 파일은 저장소에 커밋하지 않고 GitHub Release 자산으로만 배포합니다.

export const RELEASE_TAG = 'v12.3';
export const RELEASE_NAME = 'PaperMC Crossplay v12.3 (PC + mod_converter v12.3 + Mobile APK v1.2.0)';
export const RELEASE_DATE = '2026-12-22';
export const RELEASE_URL = 'https://github.com/khk229241-art/crossplay-forge/releases/tag/v12.3';
const RELEASE_DOWNLOAD_BASE =
  'https://github.com/khk229241-art/crossplay-forge/releases/download/v12.3';

/** PC 통합 패키지(ZIP) 직접 다운로드 URL — 정적 GitHub Pages의 '플러그인 JAR 포함 풀 패키지' 버튼이 사용 */
export const PC_ALLINONE_ZIP_URL = `${RELEASE_DOWNLOAD_BASE}/PaperMC_PC_AllInOne_v12.3.zip`;

/**
 * 부가 기능 전용 ZIP (v12.3 신규) — 기본 서버 팩(start_server.ps1 · server.properties 등)은 빼고
 * 대시보드 · 모바일 리모컨 앱(APK) · 모드 변환기 플러그인(JAR) · 오라클 클라우드 연동 · 상세 설명서만 모은 패키지.
 * 다운로드 모달 2단계의 '나머지 부가 기능 ZIP 다운로드' 버튼이 이 직링크를 사용한다.
 */
export const PC_EXTRAS_ZIP_FILE = 'CrossPlay_Extras_v12.3.zip';
export const PC_EXTRAS_ZIP_URL = `${RELEASE_DOWNLOAD_BASE}/${PC_EXTRAS_ZIP_FILE}`;
export const PC_EXTRAS_ZIP_SIZE_BYTES = 11010576;
export const PC_EXTRAS_ZIP_SIZE_LABEL = '10.5 MB';
export const PC_EXTRAS_ZIP_SHA256 =
  '24c3a5a9d2ad2dd457f4b9dae77021ec4d771296dfe2327ba523f433403bf101';
export const PC_EXTRAS_ZIP_ROLE =
  '대시보드 · 모바일 리모컨 앱(APK) · 모드 변환기 플러그인(JAR) · 5단계 AI 파이프라인·Geyser Extension 스캐폴드 · 로컬 샌드박스 빌더(sandbox_builder) · 오라클 연동 · ☰ 28주제 도움말 메뉴 설명서까지 모은 34개 파일';

/** GitHub Pages 라이브 사이트 (메인 화면) */
export const LIVE_SITE_URL = 'https://khk229241-art.github.io/crossplay-forge/';

/** AI 모드 변환기 탭이 쓰는 다운로드 링크 (Release v12.3 자산 · Pages QuickStart) */
export const QUICKSTART_HTML_URL = `${import.meta.env.BASE_URL}PaperMC_v12.2_QuickStart.html`;
/**
 * GitHub Pages(`.io`)에서 클릭 한 번으로 열리는 HTML 설명서 (ASCII 파일명 → URL 인코딩 오류 없음).
 * - public/guides/topic-guide.html  (주제별 정리.html)
 * - public/guides/auto-server-guide.html (PaperMC_AutoServer_Guide.html)
 */
export const TOPIC_GUIDE_HTML_URL = `${import.meta.env.BASE_URL}guides/topic-guide.html`;
export const AUTO_SERVER_GUIDE_HTML_URL = `${import.meta.env.BASE_URL}guides/auto-server-guide.html`;
export const PLUGIN_JAR_FILE = 'ModConverterPlugin-1.0.0.jar';
export const PLUGIN_JAR_URL = `${RELEASE_DOWNLOAD_BASE}/${PLUGIN_JAR_FILE}`;
export const PLUGIN_SOURCE_ZIP_URL = `${RELEASE_DOWNLOAD_BASE}/ModConverterPlugin-1.0.0-source.zip`;
export const PLUGIN_GUIDE_URL = `${RELEASE_DOWNLOAD_BASE}/modconverter_guide_ko.txt`;
export const GUIDE_BY_TOPIC_URL = `${RELEASE_DOWNLOAD_BASE}/guide_by_topic_ko.html`;
export const GUIDE_1ST_URL = `${RELEASE_DOWNLOAD_BASE}/guide_1st_ko.txt`;
/** 예시 도식 이미지 (Pages public/images) — 이해용 구조 비교 예시 도식(실제 게임 캡처 아님) */
export const COMPARE_DIAGRAM_URL = `${import.meta.env.BASE_URL}images/java-vs-bedrock-flow.png`;

export type ReleaseAssetKind =
  | 'pc-zip'
  | 'extras-zip'
  | 'android-apk'
  | 'plugin-jar'
  | 'source-zip'
  | 'pc-manual'
  | 'topic-html'
  | 'mobile-manual';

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
    displayName: 'PaperMC_PC_AllInOne_v12.3.zip',
    fileName: 'PaperMC_PC_AllInOne_v12.3.zip',
    sizeLabel: '1,803 KB',
    sizeBytes: 1845761,
    sha256: 'b011d25246ba5d8584b35664f68551bb483461f5b97c6f8f39c4152bd4e603ce',
    description:
      'PC 통합 패키지 v12.3 (2026-12-23 ☰ 도움말 메뉴 갱신) — mod_converter.py v12.3 5단계 AI 파이프라인(청크 A~E · Geyser Extension 스캐폴드 · 출력 모드 5종 · BedrockBundler 안내) · ☰ 28개 미세 주제 실시간 검색 설명서 주입 · 왕초보 개편 설명서(필수/선택 체크리스트 · 비교 예시 도식 인라인 · 복사 버튼) · 비속어/패드립 차단 필터 · 스마트 앱 컨트롤 안내 · Fill v3 자동 다운로드(SHA-256 검증)',
    url: `${RELEASE_DOWNLOAD_BASE}/PaperMC_PC_AllInOne_v12.3.zip`,
    kind: 'pc-zip',
  },
  {
    id: 'pc-extras',
    displayName: PC_EXTRAS_ZIP_FILE,
    fileName: PC_EXTRAS_ZIP_FILE,
    sizeLabel: PC_EXTRAS_ZIP_SIZE_LABEL,
    sizeBytes: PC_EXTRAS_ZIP_SIZE_BYTES,
    sha256: PC_EXTRAS_ZIP_SHA256,
    description:
      '부가 기능 전용 ZIP (맞춤 설정 ZIP만 받은 분용, 2026-12-23 갱신) — 기본 서버 팩(start_server.ps1 · start-server.bat · server.properties 등)은 빼고 대시보드(viewer.py · dashboard.html) · 모바일 리모컨 앱(PaperMC_Remote_v12.3.apk) · 모드 변환기 플러그인(ModConverterPlugin-1.0.0.jar) · 오라클 클라우드 연동 · 상세 설명서(☰ 28주제 검색 메뉴) · 로컬 샌드박스 빌더(sandbox_builder/ — javac 자동 빌드·AI 재수정 러너 + paper_bridge 샘플) · 부가기능_구성안내.txt 만 모은 34개 파일 (맞춤 설정 ZIP과 같은 폴더에 풀면 겹치는 파일 덮어쓰기로 합쳐짐)',
    url: PC_EXTRAS_ZIP_URL,
    kind: 'extras-zip',
  },
  {
    id: 'android-remote',
    displayName: 'PaperMC_Remote_v12.3.apk',
    fileName: 'PaperMC_Remote_v12.3.apk',
    sizeLabel: '9.1 MB',
    sizeBytes: 9590053,
    sha256: '224bebe46913202947742cae40d0603fd241d8183442ac53ee5c727810a5a0bb',
    description:
      '선택용 안드로이드 리모컨 앱 v1.2.0 (versionCode 3 · 모던 UI 개편) — 게임 접속 앱 아님(마크는 공식 앱으로 접속, 이 APK는 폰에서 PC 서버 상태·접속자·백업을 원격 관리) · Material 3 Compose 매트 UI(상태 칩 · 2×2 지표 타일 · 다크 로그 콘솔 · 연결 설정 바텀시트 · 밤/낮 테마 자동 전환) · InFlightGuard 중복 요청 방지 · 백그라운드 배터리 보호 · HTTP 1MB 상한 · BT 소켓 Mutex · PIN 마스킹 · 최근 연결 PC 3개 · 로그 키워드 필터 · ConnectionBanner 원클릭 재시도 · 같은 서명이라 덮어 설치 가능',
    url: `${RELEASE_DOWNLOAD_BASE}/PaperMC_Remote_v12.3.apk`,
    kind: 'android-apk',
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
    sha256: '0f596951ece6eabd9af6bfe8e7f0a75ca5487252a1a6630c86b51458759a2aa5',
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
    sizeLabel: '79 KB',
    sizeBytes: 80479,
    sha256: '39c2c9b74b2cbce067a67cffded01752cb1dfa35436214cbcd936175c344a571',
    description:
      '맨 먼저 읽는 총괄 길잡이 — 3줄 요약 · 왕초보 필수/선택 설치 체크리스트 · 처음 시작 5단계 체크리스트 · [8] AI 모드 변환기(5단계 파이프라인 · Geyser Extension · BedrockBundler · 무거운 모드 판별 · 결과물 공유) · FAQ (zip 안의 1순위 설명서.txt 와 같은 파일)',
    url: `${RELEASE_DOWNLOAD_BASE}/guide_1st_ko.txt`,
    kind: 'pc-manual',
  },
  {
    id: 'topic-html',
    displayName: '주제별 정리.html',
    fileName: 'guide_by_topic_ko.html',
    sizeLabel: '1.2 MB',
    sizeBytes: 1252654,
    sha256: 'c489688c770cfdb6c7ef148f2daf3bebe6a8eec65f15a9433aa73e70d6130c41',
    description:
      '브라우저용 왕초보 상세 매뉴얼 v12.3 — ☰ 전체 도움말·문제 해결 메뉴(28개 미세 주제 실시간 검색 · 동의어 · 1클릭 복사 · 오프라인 동작) · 2026-12-23 최종 통합 섹션(필수/선택 체크리스트 · 비교 예시 도식 인라인 · 5단계 AI 파이프라인/복합 라우팅/토큰 예산/90% 기준선 · 복사 버튼) · 주제별 아코디언 · 검색 (zip 안의 주제별 정리.html 과 같은 파일)',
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

export const RELEASE_PORTS: Array<{ port: string; proto: string; label: string }> = [
  { port: '8787', proto: 'HTTP', label: 'PC 대시보드 (viewer.py · 127.0.0.1)' },
  { port: '8765', proto: 'HTTP', label: '휴대폰 리모컨 브리지 (mobile_bridge.py / Rust papermc-bridge)' },
  { port: '8766', proto: 'UDP', label: '휴대폰 리모컨 자동 검색' },
  { port: '25565', proto: 'TCP', label: '마인크래프트 PC(Java) 접속' },
  { port: '19132', proto: 'UDP', label: '마인크래프트 모바일(Bedrock) 접속' },
];

export const RELEASE_HIGHLIGHTS: string[] = [
  '🧭 ☰ 전체 도움말·문제 해결 메뉴 (신규) — 우상단 ☰ 버튼으로 28개 미세 주제를 실시간 검색(한글 부분검색 · 동의어 · 에러 코드 매칭) · 카테고리 칩 8개 · 항목 펼침 + 1클릭 복사. 웹 앱과 오프라인 HTML 설명서 2종에 동일 적용.',
  '📖 GitHub Pages HTML 뷰어 정리 — guides/topic-guide.html · guides/auto-server-guide.html (ASCII 파일명으로 코드 화면 없이 웹 화면 바로 열기) · 웹 앱 TopBar·ReleaseDownload·AI 탭에 바로 열기 버튼 · 여백·행간·제목 위계 정돈.',
  '🤖 AI 모드 변환기 탭 (신규) — 왕초보 명령어 생성기(실행 환경·출력 모드 5종·프로바이더·복합 라우팅·예산 6종) + 1클릭 복사 · 필수 vs 선택 체크리스트 · Java(PC) vs Bedrock(모바일) 비교 예시 도식 · 5단계 AI 파이프라인/90% 기준선/무거운 모드 판별(UNCONVERTIBLE_STOP) 안내 · 설명서·플러그인 다운로드 링크',
  '🧩 Chunk E Geyser Extension 스캐폴드 + 출력 모드 선택 (mod_converter.py · ModConverterPlugin 공통) — geyser_ext/extension.yml + GeyserDefineCustomItemsEvent · NonVanillaCustomItemDefinition Java 초안(비-바닐라 모드 아이템 등록, Geyser API 2.9.3+/2.11.0+) · BedrockBundler(Nexo/ItemsAdder, Java 21+·Paper 1.21.4+·Geyser 2.11.0+) 안내',
  '📚 설명서 왕초보 개편 — 1순위 설명서.txt · 필수_준비물_및_유의점_가이드.txt · 주제별 정리.html · PaperMC_AutoServer_Guide.html · QuickStart · 플러그인 사용법에 필수/선택 체크리스트, 용어 풀이, 복사-붙여넣기 4단계, 비교 도식 이미지 인라인',
  '🧩 ModConverterPlugin-1.0.0.jar (신규) — plugins/ 에 jar 하나만 넣으면 파이썬 없이 /modconvert analyze·convert·install·ai-rebuild · 모드 .jar 안전 분석(상한 15,000 엔트리·64MB·256MB·압축률 100x) · RP/BP 초안 · Geyser v2 매핑 · 한국어 호환성 리포트',
  '🧩 CrossPlay_Extras_v12.3.zip (신규 · 10.5 MB) — 기본 서버 팩은 빼고 대시보드 · 모바일 리모컨 앱(APK) · 모드 변환기 플러그인(JAR) · 오라클 연동 · 상세 설명서 · sandbox_builder 로컬 빌드 러너만 모은 부가 기능 ZIP(34개 파일). 웹 앱에서 맞춤 설정 ZIP을 받은 뒤 안내 모달 2단계에서 바로 받을 수 있습니다',
  '📄 PC 패키지 v12.3 갱신 — 설명서를 1순위 설명서.txt(총괄 길잡이) + 주제별 정리.html(브라우저 상세 매뉴얼)로 개편, 대시보드·런처·viewer.py 라우팅을 새 파일명에 맞춤 (zip 40개 파일 = server-pack/ 과 바이트 동일)',
  '🧩 mod_converter.py v12.3 — Zip-bomb 방어(15,000 엔트리·단일 64MB·누적 256MB·압축률 100x) · 경로 탈출 차단 · quilt.mod.json / 멀티라인 TOML / blockstates / 레시피 7종 · Geyser v2 식별자 정규화 · 손상·0바이트 자산 제외 (165/165 + 교차 패리티 112/112)',
  '📱 PaperMC_Remote_v12.3.apk (v1.2.0 · versionCode 3) — 게임 접속 앱이 아닌 선택용 원격 관리 앱 · InFlightGuard 중복 요청 방지 · 백그라운드 배터리 보호 · HTTP 1MB 상한 · BT Mutex · PIN 마스킹 · 최근 연결 PC 3개 · 로그 키워드 필터 · ConnectionBanner 원클릭 재시도 · 모던 UI 개편 (105/105 통과)',
  '🛡️ 보안 점검 — Rust zip 9.10.0 · apps/desktop electron 45.8.2 + overrides · 로컬/OSV 취약점 0건 · Rust 브리지 3종 & Desktop Setup EXE Actions 빌드 성공',
  '🌐 GitHub Pages 라이브 — https://khk229241-art.github.io/crossplay-forge/ 에서 웹 앱과 빠른 시작 페이지를 바로 사용할 수 있습니다',
];
