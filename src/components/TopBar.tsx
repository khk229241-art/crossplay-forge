import { Boxes, Download, Menu } from 'lucide-react';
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
  // ☁️ 오라클 24시간 무료 서버 — 바로 찾기 쉬운 강조 탭(서버 빌더 바로 옆)
  { id: 'oracle', label: '☁️ 오라클 24시간', mobileLabel: '☁️ 오라클 무료 24시간', accent: true },
  { id: 'upgrader', label: '서버 업그레이드' },
  { id: 'optimization', label: '최적화 · 절전' },
  { id: 'network', label: '네트워크' },
  { id: 'invite', label: '모바일 초대' },
  { id: 'diagnostics', label: '접속 진단' },
  { id: 'ai-converter', label: 'AI 모드 변환기' },
];

export function TopBar({ activeTab, onTabChange, onDownloadClick, onHelpClick, isDownloading }: TopBarProps) {
  return (
    <header className="cf-topbar sticky top-0 z-40 border-b border-hairline bg-white/75 backdrop-blur-xl backdrop-saturate-150">
      <div className="cf-topbar-row mx-auto flex h-14 max-w-[1320px] items-center justify-between gap-2 px-4 sm:h-16 sm:gap-5 sm:px-6">
        {/* Zone 1: 로고 마크 + 워드마크 + 버전 배지 */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={() => onTabChange('builder')}
            className="group flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl"
          >
            <span
              aria-hidden="true"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-[0_1px_2px_rgba(4,120,87,0.4),inset_0_1px_0_rgba(255,255,255,0.18)] transition-transform duration-150 group-hover:scale-[1.03]"
            >
              <Boxes className="h-[17px] w-[17px]" strokeWidth={2.2} />
            </span>
            <span className="font-display whitespace-nowrap text-[15px] font-bold tracking-[-0.025em] text-slate-900 sm:text-[17px]">
              CrossPlay Forge
            </span>
          </button>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-hairline bg-white/80 px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums text-slate-600 shadow-[0_1px_0_rgba(15,23,42,0.03)] sm:px-2.5 sm:text-[11px]">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            {RELEASE_TAG}
          </span>
        </div>

        {/* Zone 2: 데스크톱 세그먼트형 내비게이션 — xl(1280px+)에서만 표시해 좁은 폭은 스크롤 칩으로 대체 */}
        <nav
          className="hidden items-center gap-0.5 rounded-full border border-hairline bg-slate-100/70 p-1 xl:flex"
          aria-label="주요 작업 메뉴"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                data-testid={`nav-tab-${item.id}`}
                onClick={() => onTabChange(item.id)}
                className={`relative h-9 shrink-0 cursor-pointer whitespace-nowrap rounded-full px-2.5 text-[12.5px] transition-all duration-150 ${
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
        </nav>

        {/* Zone 3: ☰ 도움말 메뉴 + 단 하나의 Primary Action */}
        <div className="flex shrink-0 items-center gap-1.5">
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
            className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-700 px-3 text-[13px] font-semibold text-white shadow-primary transition-all duration-150 hover:bg-emerald-800 active:translate-y-px disabled:cursor-default disabled:opacity-60 sm:gap-2 sm:px-4 sm:text-sm"
          >
            <Download className="h-4 w-4 shrink-0" strokeWidth={2.2} />
            <span>{isDownloading ? '패키지 생성 중...' : '서버 팩 다운로드'}</span>
          </button>
        </div>
      </div>

      {/* 모바일 내비게이션 — 한 줄 가로 스크롤 칩, 터치 타겟 44px (xl 미만에서 표시) */}
      <nav
        className="cf-topbar-nav border-t border-hairline bg-white/55 xl:hidden"
        aria-label="모바일 작업 메뉴"
      >
        <div className="cf-no-scrollbar flex items-center gap-1.5 overflow-x-auto px-4 py-2">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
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
      </nav>
    </header>
  );
}
