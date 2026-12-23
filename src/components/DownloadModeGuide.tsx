import { FileArchive, MousePointerClick, Package } from 'lucide-react';

type DownloadModeGuidePlacement = 'hero' | 'builder';

/**
 * 파일명 코드 스타일 (v12.3 모바일 줄바꿈 다듬기)
 * - inline-block + max-w-full: 파일명을 한 덩어리로 두어 줄 끝에서 확장자 중간(`..._서버시작.ba` / `t을`)에
 *   끊기지 않고, 남은 공간이 부족하면 통째로 다음 줄로 내려간다.
 * - break-keep + overflow-wrap: anywhere: 줄 폭보다 긴 파일명은 마지막 수단으로만 줄바꿈해 넘침을 막는다.
 */
const FILE_CODE_CLASS =
  'inline-block max-w-full break-keep font-mono text-[11px] [overflow-wrap:anywhere]';
/** 짧은 파일명·명령은 한 덩어리로 한 줄 고정 (하이픈·공백에서도 끊지 않는다) */
const SHORT_CODE_CLASS = 'inline-block max-w-full whitespace-nowrap font-mono text-[11px]';

interface DownloadModeGuideProps {
  /** 렌더 위치: hero(상단 히어로) | builder(서버 빌더 다운로드 영역) — id·data-testid 구분용 */
  placement: DownloadModeGuidePlacement;
}

/**
 * 다운로드 2종 차이 안내 (v12.3)
 * - '서버 팩 다운로드' · '빠른 설치 팩 (.zip)' : 지금 폼 설정을 그대로 반영해 브라우저에서 즉석 생성하는 맞춤 ZIP
 * - '플러그인 JAR 포함 풀 패키지' : 폼 설정과 무관한 Release 고정 통합 패키지(PaperMC_PC_AllInOne_v12.3.zip)
 * 상단 히어로(상단 다운로드 버튼 근처)와 서버 빌더 다운로드 영역 두 곳에 같은 문구를 짧은 2줄 카드로 보여 준다.
 */
export function DownloadModeGuide({ placement }: DownloadModeGuideProps) {
  const titleId = `downloadModeGuideTitle-${placement}`;
  const noCmdTitleId = `noCmdNoticeTitle-${placement}`;
  const isHero = placement === 'hero';

  return (
    <section
      aria-labelledby={titleId}
      data-testid={`download-mode-guide-${placement}`}
      className={
        isHero
          ? '@container min-w-0 space-y-3.5 rounded-2xl border border-hairline bg-white/90 p-4 shadow-card backdrop-blur-sm sm:p-5'
          : '@container min-w-0 space-y-3 rounded-xl border border-hairline bg-slate-50/70 p-4'
      }
    >
      {/* CMD 불필요 안내 (v12.3) — "서버 설정할 때 CMD로 작업해야 하나?" 질문에 답하는 초보자용 콜아웃 */}
      <div
        role="note"
        aria-labelledby={noCmdTitleId}
        data-testid={`no-cmd-callout-${placement}`}
        className="rounded-xl border border-emerald-200/80 bg-gradient-to-b from-emerald-50/90 to-white p-3.5 sm:p-4"
      >
        <div className="flex items-start gap-2.5">
          <span
            aria-hidden="true"
            className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-sm shadow-emerald-900/15"
          >
            <MousePointerClick className="h-4 w-4" />
          </span>
          <div className="min-w-0 space-y-1.5">
            <h3
              id={noCmdTitleId}
              className="font-display text-[13.5px] font-bold tracking-tight text-emerald-950 sm:text-sm"
            >
              CMD를 직접 칠 필요는 없어요!
            </h3>
            <ul className="space-y-1 text-xs leading-relaxed text-slate-700 sm:text-[13px]">
              <li className="break-words">
                <strong className="font-semibold text-slate-900">평소 서버 설정</strong>은{' '}
                <code className={FILE_CODE_CLASS}>PaperMC_PC_AllInOne_v12.3.zip</code>{' '}
                압축을 풀고{' '}
                <code className={FILE_CODE_CLASS}>0_여기만_누르세요_서버시작.bat</code>을
                더블클릭 → 자동으로 열리는{' '}
                <strong className="font-semibold text-slate-900">
                  브라우저 대시보드(
                  <code className={FILE_CODE_CLASS}>http://localhost:8787</code>)
                </strong>
                에서 마우스 클릭으로 하면 됩니다.
              </li>
              <li className="break-words">
                <strong className="font-semibold text-slate-900">CMD는 예외 2가지만</strong>: ① Windows 스마트
                앱 컨트롤·방화벽을 강제로 손볼 때, ② 대시보드 대신 수동 명령어로 직접 만지고 싶을 때.
              </li>
            </ul>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <h2 id={titleId} className="font-display text-sm font-bold tracking-tight text-slate-900">
          다운로드 2종 차이 — 뭐가 다른가요?
        </h2>
        <span className="text-[11px] text-slate-500">이름은 비슷해도 받아지는 파일이 다릅니다</span>
      </div>

      {/* 2종 카드 그리드: 섹션 폭 기준 컨테이너 쿼리 — 좁은 사이드바(builder)에서는 1열로 쌓아 파일명이 끊기지 않게 */}
      <ul className="grid grid-cols-1 gap-2.5 @xl:grid-cols-2">
        <li className="min-w-0 rounded-xl border border-emerald-200/70 bg-gradient-to-b from-emerald-50/80 to-white px-3.5 py-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900">
              <FileArchive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              서버 팩 다운로드
            </span>
            <span className="text-xs font-bold text-emerald-700" aria-hidden="true">
              ·
            </span>
            <span className="text-xs font-bold text-emerald-900">빠른 설치 팩 (.zip)</span>
            <span className="rounded-full border border-emerald-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
              내 설정 그대로 · 맞춤 생성
            </span>
          </div>
          <p className="mt-1.5 break-words text-xs leading-relaxed text-slate-700 sm:text-[13px]">
            지금 고르신{' '}
            <strong className="font-semibold text-slate-900">
              버전·서버 이름·MOTD·포트·게임 모드·난이도·플러그인 옵션이 그대로 반영된 맞춤 ZIP
            </strong>
            (설정 파일 + <code className={SHORT_CODE_CLASS}>start-server.bat</code>/
            <code className={SHORT_CODE_CLASS}>.sh</code> 자동 다운로더)을 브라우저에서 바로
            생성합니다. 다운로드 후에는 대시보드 · 모바일 리모컨 앱 · 모드 변환기 플러그인 · 설명서가 담긴
            부가 기능 ZIP(<code className={FILE_CODE_CLASS}>CrossPlay_Extras_v12.3.zip</code>)을
            이어서 받도록 안내해 드려요.
          </p>
        </li>

        <li className="min-w-0 rounded-xl border border-teal-200/70 bg-gradient-to-b from-teal-50/70 to-white px-3.5 py-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-900">
              <Package className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              플러그인 JAR 포함 풀 패키지
            </span>
            <span className="rounded-full border border-teal-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-teal-800">
              고정 통합 패키지 · Release에서 다운로드
            </span>
          </div>
          <p className="mt-1.5 break-words text-xs leading-relaxed text-slate-700 sm:text-[13px]">
            위 폼 설정과 무관한{' '}
            <strong className="font-semibold text-slate-900">
              고정 통합 패키지(
              <code className={FILE_CODE_CLASS}>PaperMC_PC_AllInOne_v12.3.zip</code>)
            </strong>
            를 Release에서 그대로 내려받습니다. (<code className={SHORT_CODE_CLASS}>1순위 설명서.txt</code>,{' '}
            <code className={SHORT_CODE_CLASS}>주제별 정리.html</code>, 대시보드, 모바일 브리지, 모드
            변환기, 오라클 연동 포함)
          </p>
        </li>
      </ul>
    </section>
  );
}
