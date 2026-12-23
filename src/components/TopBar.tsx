import { useCallback, useEffect, useRef, useState } from 'react';
import { Boxes, ChevronLeft, ChevronRight, Download, Menu } from 'lucide-react';
import type { WorkspaceTab } from '../types/server';
import { RELEASE_TAG } from '../utils/releaseInfo';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  onDownloadClick: () => void;
  onHelpClick: () => void;
  isDownloading: boolean;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string; mobileLabel?: string; accent?: boolean }> = [
  { id: 'builder', label: '서버 빌더' },
  // 🧩 모드+플러그인 전용 탭 — 기본 Velocity 2서버 · 서버 빌더의 엔진 카드와 같은 상태 공유
  { id: 'mods-plugins', label: '모드+플러그인' },
  // ☁️ 오라클 24시간 무료 서버 — 바로 찾기 쉬운 강조 탭(서버 빌더 바로 옆)
  { id: 'oracle', label: '☁️ 오라클 24시간', mobileLabel: '☁️ 오라클 무료 24시간', accent: true },
  { id: 'upgrader', label: '서버 업그레이드' },
  { id: 'optimization', label: '최적화 · 절전' },
  { id: 'network', label: '네트워크' },
  { id: 'invite', label: '모바일 초대' },
  { id: 'diagnostics', label: '접속 진단' },
  { id: 'ai-converter', label: 'AI 모드 변환기' },
  // 🤖 AI 제어판 — 원래 탭 컨트롤을 옮기지 않고 같은 상태를 복제한 미러 탭
  { id: 'ai-control', label: '🤖 AI 제어판' },
];

interface StripHints {
  canLeft: boolean;
  canRight: boolean;
}

/**
 * 가로 스크롤 탭 스트립 공용 훅.
 * - 좌/우로 더 볼 탭이 있는지 측정해 화살표·페이드 힌트를 표시합니다.
 * - 활성 탭이 바뀌면 그 칩이 스트립 안에 보이도록 가로 방향으로만 부드럽게 이동합니다.
 */
function useScrollableStrip(activeTab: WorkspaceTab) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [hints, setHints] = useState<StripHints>({ canLeft: false, canRight: false });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const canLeft = el.scrollLeft > 2;
    const canRight = maxScroll > 2 && el.scrollLeft < maxScroll - 2;
    setHints((prev) => (prev.canLeft === canLeft && prev.canRight === canRight ? prev : { canLeft, canRight }));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    const onScroll = () => measure();
    el.addEventListener('scroll', onScroll, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => measure()) : null;
    ro?.observe(el);
    window.addEventListener('resize', measure);
    const raf = window.requestAnimationFrame(measure);
    return () => {
      el.removeEventListener('scroll', onScroll);
      ro?.disconnect();
      window.removeEventListener('resize', measure);
      window.cancelAnimationFrame(raf);
    };
  }, [measure]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.scrollWidth - el.clientWidth <= 2) return;
    const chip = el.querySelector<HTMLElement>(`[data-tab-id="${activeTab}"]`);
    if (!chip) return;
    const c = chip.getBoundingClientRect();
    const s = el.getBoundingClientRect();
    // 좌우 가장자리의 44px 화살표 버튼 아래에 칩이 가리지 않도록 여유를 둔다
    const pad = 48;
    if (c.left < s.left + pad) {
      el.scrollBy({ left: c.left - s.left - pad, behavior: 'smooth' });
    } else if (c.right > s.right - pad) {
      el.scrollBy({ left: c.right - s.right + pad, behavior: 'smooth' });
    }
  }, [activeTab]);

  const scrollByStep = useCallback((dir: -1 | 1) => {
    const el = ref.current;
    if (!el) return;
    const step = Math.max(140, Math.round(el.clientWidth * 0.7));
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  }, []);

  return { ref, hints, scrollByStep };
}

function StripEdge({
  side,
  variant,
  onScrollBy,
  tone,
}: {
  side: 'left' | 'right';
  variant: 'desktop' | 'mobile';
  onScrollBy: (dir: -1 | 1) => void;
  tone: 'slate' | 'white';
}) {
  const isLeft = side === 'left';
  return (
    <>
      <span
        aria-hidden="true"
        data-testid={`tab-scroll-fade-${variant}-${side}`}
        className={`pointer-events-none absolute inset-y-0 z-[1] w-10 ${
          isLeft ? 'left-0 rounded-l-full bg-gradient-to-r' : 'right-0 rounded-r-full bg-gradient-to-l'
        } ${tone === 'slate' ? 'from-slate-100 via-slate-100/85 to-transparent' : 'from-white via-white/85 to-transparent'}`}
      />
      <button
        type="button"
        data-testid={`tab-scroll-${variant}-${side}`}
        aria-label={isLeft ? '이전 탭 보기 (좌우로 스크롤)' : '다음 탭 보기 (좌우로 스크롤)'}
        title={isLeft ? '이전 탭 보기' : '다음 탭 보기'}
        onClick={() => onScrollBy(isLeft ? -1 : 1)}
        className={`absolute top-1/2 z-[2] inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-hairline bg-white/95 text-emerald-800 shadow-card backdrop-blur-sm transition-colors duration-150 hover:border-emerald-300 hover:bg-white ${
          isLeft ? 'left-0' : 'right-0'
        }`}
      >
        {isLeft ? (
          <ChevronLeft className="h-[18px] w-[18px]" strokeWidth={2.4} aria-hidden="true" />
        ) : (
          <ChevronRight className="h-[18px] w-[18px]" strokeWidth={2.4} aria-hidden="true" />
        )}
      </button>
    </>
  );
}

export function TopBar({ activeTab, onTabChange, onDownloadClick, onHelpClick, isDownloading }: TopBarProps) {
  const activeIndex = NAV_ITEMS.findIndex((item) => item.id === activeTab);
  const activePosition = activeIndex >= 0 ? activeIndex + 1 : 1;
  const totalTabs = NAV_ITEMS.length;
  const activeLabel = activeIndex >= 0 ? NAV_ITEMS[activeIndex].label : '';
  const counterAria = `현재 탭 ${activePosition} / ${totalTabs}${activeLabel ? ` — ${activeLabel}` : ''}`;

  const desktopStrip = useScrollableStrip(activeTab);
  const mobileStrip = useScrollableStrip(activeTab);

  const counterBadgeClass =
    'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 font-mono text-[11px] font-bold tabular-nums text-emerald-800 shadow-[0_1px_0_rgba(15,23,42,0.03)]';

  return (
    <header className="cf-topbar sticky top-0 z-40 border-b border-hairline bg-white/75 backdrop-blur-xl backdrop-saturate-150">
      <div className="cf-topbar-row mx-auto flex h-14 max-w-[1320px] items-center justify-between gap-1.5 px-2.5 sm:h-16 sm:gap-4 sm:px-6">
        {/* Zone 1: 로고 마크 + 워드마크 + 버전 배지 */}
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
          <button
            type="button"
            onClick={() => onTabChange('builder')}
            className="group flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl sm:gap-2"
          >
            <span
              aria-hidden="true"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-[9px] bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-[0_1px_2px_rgba(4,120,87,0.4),inset_0_1px_0_rgba(255,255,255,0.18)] transition-transform duration-150 group-hover:scale-[1.03] sm:h-8 sm:w-8 sm:rounded-[10px]"
            >
              <Boxes className="h-4 w-4 sm:h-[17px] sm:w-[17px]" strokeWidth={2.2} />
            </span>
            <span className="font-display whitespace-nowrap text-[14px] font-bold tracking-[-0.025em] text-slate-900 sm:text-[17px]">
              CrossPlay Forge
            </span>
          </button>
          {/* 좁은 390px 폭에서는 ☰ 버튼과 겹치지 않도록 sm 이상에서만 표시 */}
          <span className="hidden shrink-0 items-center gap-1.5 rounded-full border border-hairline bg-white/80 px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums text-slate-600 shadow-[0_1px_0_rgba(15,23,42,0.03)] sm:inline-flex sm:px-2.5 sm:text-[11px]">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            {RELEASE_TAG}
          </span>
        </div>

        {/* Zone 2: 데스크톱 세그먼트형 내비게이션 — xl(1280px+)에서만 표시. 활성 탭 X / N 배지 + 넘치면 좌우 화살표/페이드 */}
        <nav
          className="hidden min-w-0 flex-1 items-center justify-center gap-2 xl:flex"
          aria-label="주요 작업 메뉴"
        >
          <span
            data-testid="tab-counter-badge"
            data-tab-counter="desktop"
            role="status"
            aria-live="polite"
            aria-label={counterAria}
            title={`현재 탭: ${activeLabel} (${activePosition} / ${totalTabs})`}
            className={counterBadgeClass}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            <span className="whitespace-nowrap">
              {activePosition} / {totalTabs}
            </span>
          </span>
          <div className="relative min-w-0 flex-1">
            <div
              ref={desktopStrip.ref}
              className="cf-no-scrollbar cf-tab-strip flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-full border border-hairline bg-slate-100/70 p-1"
            >
              {NAV_ITEMS.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    data-testid={`nav-tab-${item.id}`}
                    data-tab-id={item.id}
                    onClick={() => onTabChange(item.id)}
                    className={`relative h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-full px-2.5 text-[12.5px] transition-all duration-150 ${
                      isActive
                        ? item.accent
                          ? 'bg-sky-600 font-semibold text-white shadow-[0_1px_2px_rgba(3,105,161,0.35)]'
                          : 'bg-white font-semibold text-emerald-700 shadow-[0_1px_2px_rgba(15,23,42,0.08),0_0_0_1px_rgba(15,23,42,0.04)]'
                        : item.accent
                          ? 'border border-sky-200 bg-sky-50/80 font-semibold text-sky-800 hover:border-sky-300 hover:bg-sky-100'
                          : 'font-medium text-slate-600 hover:bg-white/60 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            {desktopStrip.hints.canLeft && (
              <StripEdge side="left" variant="desktop" tone="slate" onScrollBy={desktopStrip.scrollByStep} />
            )}
            {desktopStrip.hints.canRight && (
              <StripEdge side="right" variant="desktop" tone="slate" onScrollBy={desktopStrip.scrollByStep} />
            )}
          </div>
        </nav>

        {/* Zone 3: ☰ 도움말 메뉴 + 단 하나의 Primary Action */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={onHelpClick}
            aria-label="전체 도움말·문제 해결 메뉴"
            aria-haspopup="dialog"
            data-testid="help-menu-button"
            title="전체 도움말·문제 해결 메뉴 (28개 주제 실시간 검색)"
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-hairline bg-white/80 text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors duration-150 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
          >
            <Menu className="h-[19px] w-[19px]" strokeWidth={2.2} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onDownloadClick}
            disabled={isDownloading}
            data-testid="download-pack-button"
            className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-xl bg-emerald-700 px-2.5 text-[12px] font-semibold text-white shadow-primary transition-all duration-150 hover:bg-emerald-800 active:translate-y-px disabled:cursor-default disabled:opacity-60 sm:gap-2 sm:px-4 sm:text-sm"
          >
            <Download className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" strokeWidth={2.2} />
            <span className="shrink-0">{isDownloading ? '패키지 생성 중...' : '서버 팩 다운로드'}</span>
          </button>
        </div>
      </div>

      {/* 모바일 내비게이션 — 한 줄 가로 스크롤 칩, 터치 타겟 44px (xl 미만에서 표시)
          왼쪽에 현재 탭 X / N 배지, 스트립이 넘치면 좌우 페이드 + 44px 화살표 버튼 표시 */}
      <nav
        className="cf-topbar-nav border-t border-hairline bg-white/55 xl:hidden"
        aria-label="모바일 작업 메뉴"
      >
        <div className="flex items-center gap-2 px-3 py-2 sm:px-4">
          <span
            data-testid="tab-counter-badge"
            data-tab-counter="mobile"
            role="status"
            aria-live="polite"
            aria-label={counterAria}
            title={`현재 탭: ${activeLabel} (${activePosition} / ${totalTabs})`}
            className={counterBadgeClass}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            <span className="whitespace-nowrap">
              {activePosition} / {totalTabs}
            </span>
          </span>
          <div className="relative min-w-0 flex-1">
            <div
              ref={mobileStrip.ref}
              className="cf-no-scrollbar cf-tab-strip flex items-center gap-1.5 overflow-x-auto py-0.5"
            >
              {NAV_ITEMS.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    data-testid={`nav-tab-mobile-${item.id}`}
                    data-tab-id={item.id}
                    onClick={() => onTabChange(item.id)}
                    className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full px-3.5 text-[13px] transition-colors duration-150 ${
                      isActive
                        ? item.accent
                          ? 'bg-sky-600 font-semibold text-white shadow-[0_1px_2px_rgba(3,105,161,0.35)]'
                          : 'bg-emerald-700 font-semibold text-white shadow-[0_1px_2px_rgba(4,120,87,0.35)]'
                        : item.accent
                          ? 'border border-sky-200 bg-sky-50/80 font-semibold text-sky-800'
                          : 'border border-hairline bg-white/70 font-medium text-slate-600'
                    }`}
                  >
                    {item.mobileLabel ?? item.label}
                  </button>
                );
              })}
            </div>
            {mobileStrip.hints.canLeft && (
              <StripEdge side="left" variant="mobile" tone="white" onScrollBy={mobileStrip.scrollByStep} />
            )}
            {mobileStrip.hints.canRight && (
              <StripEdge side="right" variant="mobile" tone="white" onScrollBy={mobileStrip.scrollByStep} />
            )}
          </div>
        </div>
      </nav>
    </header>
  );
}
