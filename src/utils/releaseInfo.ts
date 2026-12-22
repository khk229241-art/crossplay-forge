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
export const PC_EXTRAS_ZIP_SIZE_BYTES = 9983565;
export const PC_EXTRAS_ZIP_SIZE_LABEL = '9.5 MB';
export const PC_EXTRAS_ZIP_SHA256 =
  '5fe1e9c4d74db61b7fc9464146a17c3ea7cc315309661e04f1153480a3f35638';
export const PC_EXTRAS_ZIP_ROLE =
  '대시보드 · 모바일 리모컨 앱(APK) · 모드 변환기 플러그인(JAR) · 오라클 연동 · 상세 설명서만 모은 26개 파일';

/** GitHub Pages 라이브 사이트 (메인 화면) */
export const LIVE_SITE_URL = 'https://khk229241-art.github.io/crossplay-forge/';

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
    sizeLabel: '1,043 KB',
    sizeBytes: 1068227,
    sha256: '47a2207ae5620654cf6e42f34096b9b52f844b510998b489018f4f5678cc3269',
    description:
      'PC 통합 패키지 v12.3 (필터 확장 갱신) — 비속어·커뮤니티 은어·성드립·혐오표현·우회 표기(초성·자모·영문 leet·두벌식 타자) 자동 차단 필터(viewer.py·dashboard.html) · 스마트 앱 컨트롤(GUI+CMD) 강조 안내 · mod_converter.py v12.3 · 1순위 설명서.txt · 주제별 정리.html · Fill v3 자동 다운로드(SHA-256 검증) · 로컬 CSRF/DNS 리바인딩 방어 · 원자적 백업/복원',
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
      '부가 기능 전용 ZIP (맞춤 설정 ZIP만 받은 분용, 2026-12-23 신규) — 기본 서버 팩(start_server.ps1 · start-server.bat · server.properties 등)은 빼고 대시보드(viewer.py · dashboard.html) · 모바일 리모컨 앱(PaperMC_Remote_v12.3.apk) · 모드 변환기 플러그인(ModConverterPlugin-1.0.0.jar) · 오라클 클라우드 연동 · 상세 설명서 · 부가기능_구성안내.txt 만 모은 26개 파일 (맞춤 설정 ZIP과 같은 폴더에 풀면 겹치는 파일 덮어쓰기로 합쳐짐)',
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
    sizeLabel: '128 KB',
    sizeBytes: 130850,
    sha256: '770aee96b4f00a1c6cee69ea817f2a0f971eb972211f878398b7f8df80792fe9',
    description:
      '⭐ 새 단독 플러그인 v1.0.0 — plugins/ 폴더에 jar 하나만 넣으면 파이썬 없이 동작. /modconvert analyze·convert·install·ai-rebuild, 모드 .jar 분석·Bedrock 초안(RP/BP/Geyser v2 매핑)·한국어 호환성 리포트 (Paper 1.20.4~1.21.x · Java 17+)',
    url: `${RELEASE_DOWNLOAD_BASE}/ModConverterPlugin-1.0.0.jar`,
    kind: 'plugin-jar',
  },
  {
    id: 'plugin-guide',
    displayName: 'ModConverterPlugin_설치및사용법.txt',
    fileName: 'modconverter_guide_ko.txt',
    sizeLabel: '26 KB',
    sizeBytes: 26510,
    sha256: '4200c636f36f708c096b0018ca87e66cb6e3eba9e8651ab04bfa79aabc4ff520',
    description:
      'ModConverterPlugin v1.0.0 설치·명령어·AI provider·한계 고지 안내 (Release 파일명 modconverter_guide_ko.txt · 표시 이름 ModConverterPlugin_설치및사용법.txt)',
    url: `${RELEASE_DOWNLOAD_BASE}/modconverter_guide_ko.txt`,
    kind: 'pc-manual',
  },
  {
    id: 'plugin-source',
    displayName: 'ModConverterPlugin-1.0.0-source.zip',
    fileName: 'ModConverterPlugin-1.0.0-source.zip',
    sizeLabel: '2.3 MB',
    sizeBytes: 2439354,
    sha256: '377c1f8b54ce118795fd9aa51429a40c46b3fcf7ff55c4426454b3b8c52b4ddb',
    description:
      'ModConverterPlugin v1.0.0 전체 소스 + 빌드용 libs/(paper-api · adventure · examination · bungeecord-chat) + build.sh · test.sh (JAVA_HOME 미지정 시 PATH의 JDK 17+ 사용 · Git 저장소에는 libs/*.jar 를 커밋하지 않아 이 zip 으로 제공)',
    url: `${RELEASE_DOWNLOAD_BASE}/ModConverterPlugin-1.0.0-source.zip`,
    kind: 'source-zip',
  },
  {
    id: 'pc-manual',
    displayName: '1순위 설명서.txt',
    fileName: 'guide_1st_ko.txt',
    sizeLabel: '69 KB',
    sizeBytes: 70856,
    sha256: '60fda885a4d7612ee4605e635dfaf75c296efca120ef72a8877057b95214beef',
    description:
      '맨 먼저 읽는 총괄 길잡이 — 3줄 요약 · 처음 시작 5단계 체크리스트 · "이럴 땐 이 파일" 길잡이 · FAQ (zip 안의 1순위 설명서.txt 와 같은 파일)',
    url: `${RELEASE_DOWNLOAD_BASE}/guide_1st_ko.txt`,
    kind: 'pc-manual',
  },
  {
    id: 'topic-html',
    displayName: '주제별 정리.html',
    fileName: 'guide_by_topic_ko.html',
    sizeLabel: '687 KB',
    sizeBytes: 703524,
    sha256: 'e4ae15d4edb60961a1915cae123e7d8f22dc3c590e4b846897907c3b2cc15c89',
    description:
      '브라우저용 상세 매뉴얼 v12.3 — 주제별 아코디언 정리 · 검색 · v12.3 변경 사항 (zip 안의 주제별 정리.html 과 같은 파일, 대시보드 📚 주제별 정리 버튼과 동일)',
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
  '🧩 ModConverterPlugin-1.0.0.jar (신규) — plugins/ 에 jar 하나만 넣으면 파이썬 없이 /modconvert analyze·convert·install·ai-rebuild · 모드 .jar 안전 분석(상한 15,000 엔트리·64MB·256MB·압축률 100x) · RP/BP 초안 · Geyser v2 매핑 · 한국어 호환성 리포트',
  '🧩 CrossPlay_Extras_v12.3.zip (신규 · 9.5 MB) — 기본 서버 팩은 빼고 대시보드 · 모바일 리모컨 앱(APK) · 모드 변환기 플러그인(JAR) · 오라클 연동 · 상세 설명서만 모은 부가 기능 ZIP(26개 파일). 웹 앱에서 맞춤 설정 ZIP을 받은 뒤 안내 모달 2단계에서 바로 받을 수 있습니다',
  '📄 PC 패키지 v12.3 갱신 — 설명서를 1순위 설명서.txt(총괄 길잡이) + 주제별 정리.html(브라우저 상세 매뉴얼)로 개편, 대시보드·런처·viewer.py 라우팅을 새 파일명에 맞춤 (zip 40개 파일 = server-pack/ 과 바이트 동일)',
  '🧩 mod_converter.py v12.3 — Zip-bomb 방어(15,000 엔트리·단일 64MB·누적 256MB·압축률 100x) · 경로 탈출 차단 · quilt.mod.json / 멀티라인 TOML / blockstates / 레시피 7종 · Geyser v2 식별자 정규화 · 손상·0바이트 자산 제외 (165/165 + 교차 패리티 112/112)',
  '📱 PaperMC_Remote_v12.3.apk (v1.2.0 · versionCode 3) — 게임 접속 앱이 아닌 선택용 원격 관리 앱 · InFlightGuard 중복 요청 방지 · 백그라운드 배터리 보호 · HTTP 1MB 상한 · BT Mutex · PIN 마스킹 · 최근 연결 PC 3개 · 로그 키워드 필터 · ConnectionBanner 원클릭 재시도 · 모던 UI 개편 (105/105 통과)',
  '🛡️ 보안 점검 — Rust zip 9.10.0 · apps/desktop electron 45.8.2 + overrides · 로컬/OSV 취약점 0건 · Rust 브리지 3종 & Desktop Setup EXE Actions 빌드 성공',
  '🌐 GitHub Pages 라이브 — https://khk229241-art.github.io/crossplay-forge/ 에서 웹 앱과 빠른 시작 페이지를 바로 사용할 수 있습니다',
];
