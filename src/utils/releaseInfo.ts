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

/** GitHub Pages 라이브 사이트 (메인 화면) */
export const LIVE_SITE_URL = 'https://khk229241-art.github.io/crossplay-forge/';

export type ReleaseAssetKind =
  | 'pc-zip'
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
    sizeLabel: '1,019 KB',
    sizeBytes: 1043844,
    sha256: '615664ce930665aec16313e1836fd77fdc9c72bfeefd1e12bed439933f8af391',
    description:
      'PC 통합 패키지 v12.3 (갱신) — mod_converter.py v12.3 · 1순위 설명서.txt · 주제별 정리.html · Fill v3 자동 다운로드(무결성 검증) · 로컬 CSRF/DNS 리바인딩 방어 · 원자적 백업/복원 · 아코디언 설명서',
    url: `${RELEASE_DOWNLOAD_BASE}/PaperMC_PC_AllInOne_v12.3.zip`,
    kind: 'pc-zip',
  },
  {
    id: 'android-remote',
    displayName: 'PaperMC_Remote_v12.3.apk',
    fileName: 'PaperMC_Remote_v12.3.apk',
    sizeLabel: '8.7 MB',
    sizeBytes: 9172504,
    sha256: '18831cf197f12f8b92eef8af2f531421074ddf36d1b23e303d595fc0ad7afdfd',
    description:
      '안드로이드 리모컨 앱 v1.2.0 (versionCode 3) — InFlightGuard 중복 요청 방지 · 백그라운드 배터리 보호 · HTTP 1MB 상한 · BT 소켓 Mutex · PIN 마스킹 · 최근 연결 PC 3개 · 로그 키워드 필터 · ConnectionBanner 원클릭 재시도 · 기존 앱과 같은 서명이라 덮어 설치 가능',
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
    sizeLabel: '24 KB',
    sizeBytes: 24540,
    sha256: '353a5d522a749677cf7c7dc3890e38368a98d20219d93671612d2670832ca919',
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
    sizeBytes: 2439065,
    sha256: '51bc1497948be259a8971f04a41024779b776f12b8b45f6d970a26da87c0b795',
    description:
      'ModConverterPlugin v1.0.0 전체 소스 + 빌드용 libs/(paper-api · adventure · examination · bungeecord-chat) + build.sh · test.sh (Git 저장소에는 libs/*.jar 를 커밋하지 않아 이 zip 으로 제공)',
    url: `${RELEASE_DOWNLOAD_BASE}/ModConverterPlugin-1.0.0-source.zip`,
    kind: 'source-zip',
  },
  {
    id: 'pc-manual',
    displayName: '1순위 설명서.txt',
    fileName: 'guide_1st_ko.txt',
    sizeLabel: '67 KB',
    sizeBytes: 69007,
    sha256: '65535da8e42171a7db035ad9a2c78c7ffce7e69dc576aaf89345c67963e8a3ed',
    description:
      '맨 먼저 읽는 총괄 길잡이 — 3줄 요약 · 처음 시작 5단계 체크리스트 · "이럴 땐 이 파일" 길잡이 · FAQ (zip 안의 1순위 설명서.txt 와 같은 파일)',
    url: `${RELEASE_DOWNLOAD_BASE}/guide_1st_ko.txt`,
    kind: 'pc-manual',
  },
  {
    id: 'topic-html',
    displayName: '주제별 정리.html',
    fileName: 'guide_by_topic_ko.html',
    sizeLabel: '684 KB',
    sizeBytes: 700400,
    sha256: 'e36f394021caae5f785688e24ae6b984ebee2b98b0ef2a32a6281ced41d9de52',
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
  '📄 PC 패키지 v12.3 갱신 — 설명서를 1순위 설명서.txt(총괄 길잡이) + 주제별 정리.html(브라우저 상세 매뉴얼)로 개편, 대시보드·런처·viewer.py 라우팅을 새 파일명에 맞춤 (zip 40개 파일 = server-pack/ 과 바이트 동일)',
  '🧩 mod_converter.py v12.3 — Zip-bomb 방어(15,000 엔트리·단일 64MB·누적 256MB·압축률 100x) · 경로 탈출 차단 · quilt.mod.json / 멀티라인 TOML / blockstates / 레시피 7종 · Geyser v2 식별자 정규화 · 손상·0바이트 자산 제외 (165/165 + 교차 패리티 112/112)',
  '📱 PaperMC_Remote_v12.3.apk (v1.2.0 · versionCode 3) — InFlightGuard 중복 요청 방지 · 백그라운드 배터리 보호 · HTTP 1MB 상한 · BT Mutex · PIN 마스킹 · 최근 연결 PC 3개 · 로그 키워드 필터 · ConnectionBanner 원클릭 재시도 (96/96 통과)',
  '🛡️ 보안 점검 — Rust zip 9.10.0 · apps/desktop electron 45.8.2 + overrides · 로컬/OSV 취약점 0건 · Rust 브리지 3종 & Desktop Setup EXE Actions 빌드 성공',
  '🌐 GitHub Pages 라이브 — https://khk229241-art.github.io/crossplay-forge/ 에서 웹 앱과 빠른 시작 페이지를 바로 사용할 수 있습니다',
];
