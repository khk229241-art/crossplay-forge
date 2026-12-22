import { FileArchive, Package } from 'lucide-react';

type DownloadModeGuidePlacement = 'hero' | 'builder';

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

  return (
    <section
      aria-labelledby={titleId}
      data-testid={`download-mode-guide-${placement}`}
      className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 space-y-3 sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <h2 id={titleId} className="font-display text-sm font-bold text-slate-900">
          다운로드 2종 차이 — 뭐가 다른가요?
        </h2>
        <span className="text-[11px] text-slate-500">이름은 비슷해도 받아지는 파일이 다릅니다</span>
      </div>

      <ul className="space-y-2.5">
        <li className="min-w-0 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 sm:px-3.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900">
              <FileArchive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              서버 팩 다운로드
            </span>
            <span className="text-xs font-bold text-emerald-700" aria-hidden="true">
              ·
            </span>
            <span className="text-xs font-bold text-emerald-900">빠른 설치 팩 (.zip)</span>
            <span className="rounded-full border border-emerald-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
              내 설정 그대로 · 맞춤 생성
            </span>
          </div>
          <p className="mt-1.5 break-words text-xs leading-relaxed text-slate-700 sm:text-[13px]">
            지금 고르신{' '}
            <strong className="font-semibold text-slate-900">
              버전·서버 이름·MOTD·포트·게임 모드·난이도·플러그인 옵션이 그대로 반영된 맞춤 ZIP
            </strong>
            (설정 파일 + <code className="font-mono text-[11px]">start-server.bat</code>/
            <code className="font-mono text-[11px]">.sh</code> 자동 다운로더)을 브라우저에서 바로
            생성합니다.
          </p>
        </li>

        <li className="min-w-0 rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2.5 sm:px-3.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-900">
              <Package className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              플러그인 JAR 포함 풀 패키지
            </span>
            <span className="rounded-full border border-sky-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-sky-800">
              고정 통합 패키지 · Release에서 다운로드
            </span>
          </div>
          <p className="mt-1.5 break-words text-xs leading-relaxed text-slate-700 sm:text-[13px]">
            위 폼 설정과 무관한{' '}
            <strong className="font-semibold text-slate-900">
              고정 통합 패키지(
              <code className="break-all font-mono text-[11px]">PaperMC_PC_AllInOne_v12.3.zip</code>)
            </strong>
            를 Release에서 그대로 내려받습니다. (<code className="font-mono text-[11px]">1순위 설명서.txt</code>,{' '}
            <code className="font-mono text-[11px]">주제별 정리.html</code>, 대시보드, 모바일 브리지, 모드
            변환기, 오라클 연동 포함)
          </p>
        </li>
      </ul>
    </section>
  );
}
