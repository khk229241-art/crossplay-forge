// GitHub Release v12.1 배포 정보 (단일 출처)
// ZIP · APK 실행 파일은 저장소에 커밋하지 않고 GitHub Release 자산으로만 배포합니다.

export const RELEASE_TAG = 'v12.1';
export const RELEASE_NAME = 'PaperMC Crossplay v12.1 (PC + Mobile APK)';
export const RELEASE_DATE = '2026-12-22';
export const RELEASE_URL = 'https://github.com/khk229241-art/crossplay-forge/releases/tag/v12.1';
const RELEASE_DOWNLOAD_BASE =
  'https://github.com/khk229241-art/crossplay-forge/releases/download/v12.1';

export type ReleaseAssetKind = 'pc-zip' | 'android-apk' | 'pc-manual' | 'mobile-manual';

export interface ReleaseAssetInfo {
  id: string;
  /** 화면에 보여 주는 파일 이름 */
  displayName: string;
  /** GitHub Release 자산의 실제 파일 이름 (한글은 _ 로 치환되어 올라갔습니다) */
  fileName: string;
  sizeLabel: string;
  sizeBytes: number;
  description: string;
  url: string;
  kind: ReleaseAssetKind;
}

export const RELEASE_ASSETS: ReleaseAssetInfo[] = [
  {
    id: 'pc-allinone',
    displayName: 'PaperMC_PC_AllInOne_v12.1.zip',
    fileName: 'PaperMC_PC_AllInOne_v12.1.zip',
    sizeLabel: '967 KB',
    sizeBytes: 990234,
    description:
      'PC 통합 패키지 — 대시보드(8787) · 휴대폰 리모컨 브리지(8765) · PC 모드 분석 · 오라클 클라우드 · 쉬운 설명서',
    url: `${RELEASE_DOWNLOAD_BASE}/PaperMC_PC_AllInOne_v12.1.zip`,
    kind: 'pc-zip',
  },
  {
    id: 'android-remote',
    displayName: 'PaperMC_Remote_v11.apk',
    fileName: 'PaperMC_Remote_v11.apk',
    sizeLabel: '8.7 MB',
    sizeBytes: 9160108,
    description:
      '안드로이드 리모컨 앱 v1.0.0 — 같은 Wi-Fi에서 서버 상태 확인 · 시작/종료 · 백업',
    url: `${RELEASE_DOWNLOAD_BASE}/PaperMC_Remote_v11.apk`,
    kind: 'android-apk',
  },
  {
    id: 'pc-manual',
    displayName: '컴퓨터용_사용설명서.txt',
    fileName: 'pc_manual_ko.txt',
    sizeLabel: '57 KB',
    sizeBytes: 58825,
    description: 'PC용 초보자 설명서 — 3분 빠른 시작 · 파일 역할표 · 자주 묻는 질문',
    url: `${RELEASE_DOWNLOAD_BASE}/pc_manual_ko.txt`,
    kind: 'pc-manual',
  },
  {
    id: 'mobile-manual',
    displayName: '휴대폰용_사용설명서.txt',
    fileName: 'mobile_manual_ko.txt',
    sizeLabel: '7.5 KB',
    sizeBytes: 7677,
    description: '휴대폰(리모컨 APK)용 연결 설명서',
    url: `${RELEASE_DOWNLOAD_BASE}/mobile_manual_ko.txt`,
    kind: 'mobile-manual',
  },
];

export const RELEASE_PORTS: Array<{ port: string; proto: string; label: string }> = [
  { port: '8787', proto: 'HTTP', label: 'PC 대시보드 (viewer.py · 127.0.0.1)' },
  { port: '8765', proto: 'HTTP', label: '휴대폰 리모컨 브리지 (mobile_bridge.py)' },
  { port: '8766', proto: 'UDP', label: '휴대폰 리모컨 자동 검색' },
  { port: '25565', proto: 'TCP', label: '마인크래프트 PC(Java) 접속' },
  { port: '19132', proto: 'UDP', label: '마인크래프트 모바일(Bedrock) 접속' },
];

export const RELEASE_HIGHLIGHTS: string[] = [
  '포트 분리 — PC 대시보드 8787 / 휴대폰 리모컨 8765 (동시에 켜도 충돌 없음) + Windows SO_REUSEADDR 감지 보완',
  '8탭 대시보드 · 브라우저 창 목업 제품 화면 미리보기 · 차오르는 스크롤 진행 바(HTML 4종)',
  'PC 모드(.jar) 분석기 mod_converter.py + AI/로컬 LLM(Ollama) 자동 모델 감지',
  '리소스팩 자동 변환 · 백업 복원 롤백 · 오라클 클라우드 24시간 서버(oracle_cloud/)',
  '초보자용 쉬운 설명서 3종 · build_exe.bat → PaperMC_PC_Server_v12.exe',
];
