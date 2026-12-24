import { useState } from 'react';
import { FileArchive, MousePointerClick, Package } from 'lucide-react';
import { CollapsePanel, DetailToggle } from './AdaptiveWarningsSection';

type DownloadModeGuidePlacement = 'hero' | 'builder';

/**
 * 파일명 코드 스타일 (v12.5 모바일 줄바꿈 다듬기)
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
 * 다운로드 2종 차이 안내 (v12.5 Top 5 피드백 #3)
 *
 * - hero: 초보자가 첫 화면에서 바로 고를 수 있는 2장 카드 + CMD 불필요 안내.
 *   ① 기본 설치 (통합 ZIP) — 고정 패키지 · 바로 실행 · 현재 폼 설정 미반영
 *   ② 설정 맞춤 (맞춤 ZIP) — 현재 폼 설정 반영됨 · 브라우저에서 생성
 * - builder: 같은 긴 설명을 반복하지 않고, 두 버튼의 차이만 짚는 컴팩트 리마인더.
 */
export function DownloadModeGuide({ placement }: DownloadModeGuideProps) {
  const titleId = `downloadModeGuideTitle-${placement}`;
  const noCmdTitleId = `noCmdNoticeTitle-${placement}`;
  const isHero = placement === 'hero';
  // 파일 설명은 기본 접힘 — 한 줄 요약(제목·배지)만 보이고 자세한 문단은 토글로 펼친다.
  const [noCmdOpen, setNoCmdOpen] = useState(false);
  const [fixedOpen, setFixedOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);

  if (!isHero) {
    return (
      <section
        aria-labelledby={titleId}
        data-testid="download-mode-guide-builder"
        className="@container min-w-0 space-y-2 rounded-xl border border-hairline bg-slate-50/70 px-3.5 py-3"
      >
        <h2 id={titleId} className="font-display text-[12px] font-bold tracking-tight text-slate-800">
          다운로드 2종 한눈에
        </h2>
        <ul className="grid grid-cols-1 gap-1.5 @md:grid-cols-2">
          <li className="min-w-0 rounded-lg border border-teal-200/70 bg-white px-2.5 py-2">
            <p className="flex flex-wrap items-center gap-1 text-[11.5px] font-bold text-teal-900">
              <span>① 기본 설치 (통합 ZIP)</span>
              <span
                data-testid="download-mode-builder-fixed-recommended"
                className="rounded-full border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-900"
              >
                ⭐ 가장 추천
              </span>
              <span className="rounded-full border border-teal-200 bg-teal-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-teal-800">
                고정 패키지 · 폼 설정 미반영
              </span>
            </p>
          </li>
          <li className="min-w-0 rounded-lg border border-emerald-200/70 bg-white px-2.5 py-2">
            <p className="flex flex-wrap items-center gap-1 text-[11.5px] font-bold text-emerald-900">
              <span>② 설정 맞춤 (맞춤 ZIP)</span>
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-800">
                현재 폼 설정 반영됨 · 위 버튼
              </span>
            </p>
          </li>
        </ul>
      </section>
    );
  }

  return (
    <section
      aria-labelledby={titleId}
      data-testid="download-mode-guide-hero"
      className="lg-glass @container min-w-0 space-y-3.5 rounded-2xl border border-hairline bg-white/90 p-4 shadow-card backdrop-blur-sm sm:p-5"
    >
      {/* CMD 불필요 안내 (v12.5) — "서버 설정할 때 CMD로 작업해야 하나?" 질문에 답하는 초보자용 콜아웃 */}
      <div
        role="note"
        aria-labelledby={noCmdTitleId}
        data-testid="no-cmd-callout-hero"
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
            <DetailToggle
              testId={`no-cmd-detail-toggle-${placement}`}
              open={noCmdOpen}
              onToggle={() => setNoCmdOpen((v) => !v)}
            />
            <CollapsePanel id={`no-cmd-detail-toggle-${placement}-panel`} open={noCmdOpen}>
              <ul className="mt-2 space-y-1 text-xs leading-relaxed text-slate-700 sm:text-[13px]">
                <li className="break-words">
                  <strong className="font-semibold text-slate-900">평소 서버 설정</strong>은{' '}
                  <code className={FILE_CODE_CLASS}>PaperMC_PC_AllInOne_v12.5.zip</code>{' '}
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
            </CollapsePanel>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <h2 id={titleId} className="font-display text-sm font-bold tracking-tight text-slate-900">
          다운로드 2종 — 기본 설치 vs 설정 맞춤
        </h2>
        <span className="text-[11px] text-slate-500">버튼 이름은 비슷해도 받아지는 파일이 다릅니다</span>
      </div>

      {/* 2종 카드 그리드: 섹션 폭 기준 컨테이너 쿼리 — 좁은 화면에서는 1열로 쌓아 파일명이 끊기지 않게 */}
      <ul className="grid grid-cols-1 gap-2.5 @xl:grid-cols-2">
        <li
          data-testid="download-mode-card-fixed"
          className="min-w-0 rounded-xl border border-teal-200/70 bg-gradient-to-b from-teal-50/70 to-white px-3.5 py-3"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-900">
              <Package className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ① 기본 설치 (통합 ZIP)
            </span>
            <span
              data-testid="download-mode-fixed-recommended"
              className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900"
            >
              ⭐ 가장 추천
            </span>
            <span className="rounded-full border border-teal-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-teal-800">
              고정 패키지 · 바로 실행 · 현재 폼 설정 미반영
            </span>
          </div>
          <div className="mt-1.5">
            <DetailToggle
              testId="download-mode-fixed-detail-toggle"
              open={fixedOpen}
              onToggle={() => setFixedOpen((v) => !v)}
            />
            <CollapsePanel id="download-mode-fixed-detail-toggle-panel" open={fixedOpen}>
              <p className="mt-2 break-words text-xs leading-relaxed text-slate-700 sm:text-[13px]">
                Release의{' '}
                <strong className="font-semibold text-slate-900">
                  고정 통합 패키지(<code className={FILE_CODE_CLASS}>PaperMC_PC_AllInOne_v12.5.zip</code>)
                </strong>
                를 그대로 내려받아 압축만 풀면 바로 실행됩니다. (
                <code className={SHORT_CODE_CLASS}>1순위 설명서.txt</code>,{' '}
                <code className={SHORT_CODE_CLASS}>주제별 정리.html</code>, 대시보드, 모바일 브리지, 모드 변환기,
                오라클 연동 포함) — 폼에서 바꾼 버전·포트·서버 이름은 반영되지 않습니다.
              </p>
            </CollapsePanel>
          </div>
        </li>

        <li
          data-testid="download-mode-card-custom"
          className="min-w-0 rounded-xl border border-emerald-200/70 bg-gradient-to-b from-emerald-50/80 to-white px-3.5 py-3"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900">
              <FileArchive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ② 설정 맞춤 (맞춤 ZIP)
            </span>
            <span className="rounded-full border border-emerald-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
              현재 폼 설정 반영됨 · 브라우저에서 생성
            </span>
          </div>
          <div className="mt-1.5">
            <DetailToggle
              testId="download-mode-custom-detail-toggle"
              open={customOpen}
              onToggle={() => setCustomOpen((v) => !v)}
            />
            <CollapsePanel id="download-mode-custom-detail-toggle-panel" open={customOpen}>
              <p className="mt-2 break-words text-xs leading-relaxed text-slate-700 sm:text-[13px]">
                지금 고르신{' '}
                <strong className="font-semibold text-slate-900">
                  버전·서버 이름·MOTD·포트·게임 모드·난이도·플러그인 옵션이 그대로 반영된 맞춤 ZIP
                </strong>
                (설정 파일 + <code className={SHORT_CODE_CLASS}>start-server.bat</code>/
                <code className={SHORT_CODE_CLASS}>.sh</code> 자동 다운로더)을 브라우저에서 바로
                생성합니다. 다운로드 후에는 대시보드 · 모바일 리모컨 앱 · 모드 변환기 플러그인 · 설명서가 담긴
                부가 기능 ZIP(<code className={FILE_CODE_CLASS}>CrossPlay_Extras_v12.5.zip</code>)을
                이어서 받도록 안내해 드려요.
              </p>
            </CollapsePanel>
          </div>
        </li>
      </ul>
    </section>
  );
}
