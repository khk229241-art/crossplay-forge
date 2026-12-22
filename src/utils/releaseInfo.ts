// GitHub Release v12.2 배포 정보 (단일 출처)
// ZIP · APK 실행 파일은 저장소에 커밋하지 않고 GitHub Release 자산으로만 배포합니다.

export const RELEASE_TAG = 'v12.2';
export const RELEASE_NAME = 'PaperMC Crossplay v12.2 (PC + Mobile APK v1.1.0)';
export const RELEASE_DATE = '2026-12-22';
export const RELEASE_URL = 'https://github.com/khk229241-art/crossplay-forge/releases/tag/v12.2';
const RELEASE_DOWNLOAD_BASE =
  'https://github.com/khk229241-art/crossplay-forge/releases/download/v12.2';

export type ReleaseAssetKind = 'pc-zip' | 'android-apk' | 'pc-manual' | 'mobile-manual';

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
    displayName: 'PaperMC_PC_AllInOne_v12.2.zip',
    fileName: 'PaperMC_PC_AllInOne_v12.2.zip',
    sizeLabel: '981 KB',
    sizeBytes: 1004304,
    sha256: 'd1687dc88d0da253b22b1c99c1e739400620db251c844a8d3f83e457f0cf5f59',
    description:
      'PC 통합 패키지 v12.2 — Fill v3 자동 다운로드(무결성 검증) · 로컬 CSRF/DNS 리바인딩 방어 · 원자적 백업/복원 · 아코디언 한 줄 리스트 뷰 설명서 · PC 모드(.jar) 분석기',
    url: `${RELEASE_DOWNLOAD_BASE}/PaperMC_PC_AllInOne_v12.2.zip`,
    kind: 'pc-zip',
  },
  {
    id: 'android-remote',
    displayName: 'PaperMC_Remote_v12.2.apk',
    fileName: 'PaperMC_Remote_v12.2.apk',
    sizeLabel: '8.7 MB',
    sizeBytes: 9139732,
    sha256: '4422e443d47b2342a0518412b7a50d3789c0b4d3ddc0dec514a5bd779c5b6476',
    description:
      '안드로이드 리모컨 앱 v1.1.0 (versionCode 2) — 같은 Wi-Fi에서 서버 상태 확인 · 시작/종료 · 백업 · Bluetooth · 기존 v11과 같은 서명이라 덮어 설치 가능',
    url: `${RELEASE_DOWNLOAD_BASE}/PaperMC_Remote_v12.2.apk`,
    kind: 'android-apk',
  },
  {
    id: 'pc-manual',
    displayName: '컴퓨터용_사용설명서.txt',
    fileName: 'pc_manual_ko.txt',
    sizeLabel: '60 KB',
    sizeBytes: 61689,
    sha256: '9ee16900e2e6427b859cc34548293d8f2ef5b1bfcd0faa13f72bfd32fb4c7f1f',
    description: 'PC용 초보자 설명서 v12.2 — 3분 빠른 시작 · 파일 역할표 · 자주 묻는 질문 · 수동 다운로드 안내',
    url: `${RELEASE_DOWNLOAD_BASE}/pc_manual_ko.txt`,
    kind: 'pc-manual',
  },
  {
    id: 'mobile-manual',
    displayName: '휴대폰용_사용설명서.txt',
    fileName: 'mobile_manual_ko.txt',
    sizeLabel: '8.7 KB',
    sizeBytes: 8958,
    sha256: 'bb966c23349fd111a402192a6f3016ca42e1e5b306b1a08c070df7d46150f998',
    description: '휴대폰(리모컨 APK v1.1.0)용 연결 설명서 — 포트 8787(PC 대시보드) · 8765(리모컨) 구분 안내',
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
  '🔴 확정 버그 3건 수정 — PaperMC Fill v3 API 교체(sha256 검증) · 로컬 CSRF/DNS 리바인딩 방어+웹훅 마스킹 · G1 튜닝 플래그를 -jar 앞으로 이동',
  '🟡/🟢 PC 보완 — 미리보기 모바일 탭 403→8765 · v12.2 표기 통일(PaperMC_PC_Server_v12.2.exe) · 접두어별 백업 정리+원자적 백업/복원 · 오프라인 LAN IP 폴백 · PIN 실패 지연',
  '📑 설명서를 한 줄씩 펼쳐 보는 아코디언 리스트 뷰로 개편 (manual.html 81줄 · PaperMC_AutoServer_Guide.html 33줄) + 브라우저 창 목업·스크롤 진행 바',
  '📱 PaperMC_Remote_v12.2.apk (v1.1.0) — 활성 접속값 분리 · .imePadding() · 127.0.0.1 폴백 · BT 안정성/자동 갱신 · allowBackup=false · 저장된 연결 정보 지우기',
  'PC 모드(.jar) 분석기 mod_converter.py · 리소스팩 자동 변환 · 오라클 클라우드 24시간 서버(oracle_cloud/)',
  '🦀 papermc-bridge-rs — Python 없이 단일 바이너리로 동작하는 Rust 휴대폰 리모컨 브리지 소스가 저장소에 포함됨 (빌드 워크플로는 ci-templates/build.yml)',
];
