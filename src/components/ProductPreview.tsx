import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import dashboardShot from '../assets/v12.2/dashboard_actual_v12.2.png';
import mobileShot from '../assets/v12.2/mobile_remote_actual_v12.2.png';
import { RELEASE_TAG, RELEASE_URL } from '../utils/releaseInfo';

type PreviewKey = 'pc' | 'mobile';

/** 화면 캡처를 뜬 시점의 패키지 버전 — v12.3에서는 PC 대시보드 UI가 바뀌지 않아 v12.2 캡처를 그대로 씁니다. */
const PREVIEW_CAPTURE_TAG = 'v12.2';

interface PreviewPane {
  key: PreviewKey;
  tabLabel: string;
  url: string;
  img: string;
  alt: string;
  caption: string;
  width: number;
  height: number;
}

const PREVIEW_PANES: PreviewPane[] = [
  {
    key: 'pc',
    tabLabel: 'PC 대시보드 (8787)',
    url: 'http://localhost:8787',
    img: dashboardShot,
    alt: 'PC 대시보드 실제 화면 — 휴대폰 리모컨과 함께 쓰는 서버 상태·전원 화면 (클릭하면 크게 보기)',
    caption:
      'PC 대시보드 (8787) — 8탭 대시보드: 상태·전원 / 콘솔 / 초대·접속 / 백업 / 리소스팩·플러그인 / PC 모드 분석 / 로그·오류 / 진단·도움말',
    width: 2160,
    height: 1350,
  },
  {
    key: 'mobile',
    tabLabel: '휴대폰 리모컨 (8765)',
    url: 'http://내PC아이피:8765',
    img: mobileShot,
    alt: '휴대폰 리모컨(모바일) 실제 화면 — 서버 상태와 백업 버튼 (클릭하면 크게 보기)',
    caption:
      '휴대폰 리모컨 (8765) — 같은 Wi-Fi에서 브라우저나 PaperMC_Remote_v12.3.apk(v1.2.0)로 접속하는 모바일 화면 (캡처는 v12.2)',
    width: 960,
    height: 1600,
  },
];

export function ProductPreview() {
  const [activeKey, setActiveKey] = useState<PreviewKey>('pc');
  const [lightboxKey, setLightboxKey] = useState<PreviewKey | null>(null);
  const tabRefs = useRef<Record<PreviewKey, HTMLButtonElement | null>>({ pc: null, mobile: null });
  const imgRefs = useRef<Record<PreviewKey, HTMLImageElement | null>>({ pc: null, mobile: null });
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  const activePane = PREVIEW_PANES.find((p) => p.key === activeKey) ?? PREVIEW_PANES[0];
  const lightboxPane = lightboxKey
    ? PREVIEW_PANES.find((p) => p.key === lightboxKey) ?? null
    : null;

  const selectTab = (key: PreviewKey) => setActiveKey(key);

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, key: PreviewKey) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const idx = PREVIEW_PANES.findIndex((p) => p.key === key);
    const next =
      PREVIEW_PANES[
        (idx + (event.key === 'ArrowRight' ? 1 : PREVIEW_PANES.length - 1)) % PREVIEW_PANES.length
      ];
    selectTab(next.key);
    tabRefs.current[next.key]?.focus();
  };

  const closeLightbox = useCallback(() => {
    setLightboxKey(null);
    requestAnimationFrame(() => imgRefs.current[activeKey]?.focus());
  }, [activeKey]);

  useEffect(() => {
    if (!lightboxKey) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeLightbox();
        return;
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        const idx = PREVIEW_PANES.findIndex((p) => p.key === lightboxKey);
        const next =
          PREVIEW_PANES[
            (idx + (event.key === 'ArrowRight' ? 1 : PREVIEW_PANES.length - 1)) %
              PREVIEW_PANES.length
          ];
        setLightboxKey(next.key);
        setActiveKey(next.key);
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [lightboxKey, closeLightbox]);

  return (
    <section
      className="space-y-4 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6"
      aria-labelledby="productPreviewTitle"
    >
      <div className="max-w-3xl space-y-1.5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-emerald-700">
          브라우저 창 목업 · 실제 {PREVIEW_CAPTURE_TAG} 실행 화면 캡처 (PC 대시보드 UI는 {RELEASE_TAG}과 동일)
        </p>
        <h2
          id="productPreviewTitle"
          className="font-display text-2xl font-bold tracking-[-0.025em] text-slate-900"
        >
          🖥️ 제품 화면 미리보기
        </h2>
        <p className="text-sm leading-relaxed text-slate-600">
          설치하기 전에 실제 화면부터 구경해 보세요. 아래 탭을 눌러{' '}
          <strong>PC 대시보드(8787)</strong>와 <strong>휴대폰 리모컨(8765)</strong>을 바꿔 볼 수
          있고, 화면을 클릭하면 크게 확대됩니다.
        </p>
      </div>

      <div
        className="overflow-hidden rounded-2xl border border-white/[0.06] bg-[#0F172A] shadow-terminal ring-1 ring-slate-900/5"
        role="group"
        aria-label="제품 화면 브라우저 창 목업"
      >
        {/* 브라우저 창 상단 (신호등 + 탭 + 받기 버튼) */}
        <div className="flex flex-wrap items-center gap-2.5 border-b border-white/[0.08] bg-[#131c31] px-3 py-2.5">
          <span className="inline-flex shrink-0 items-center gap-1.5" aria-hidden="true">
            <i className="block h-3 w-3 rounded-full bg-[#ff5f57] ring-1 ring-inset ring-black/20" />
            <i className="block h-3 w-3 rounded-full bg-[#febc2e] ring-1 ring-inset ring-black/20" />
            <i className="block h-3 w-3 rounded-full bg-[#28c840] ring-1 ring-inset ring-black/20" />
          </span>

          <div
            className="order-3 flex w-full min-w-0 flex-wrap gap-1.5 sm:order-2 sm:w-auto sm:flex-1"
            role="tablist"
            aria-label="미리보기 화면 전환"
          >
            {PREVIEW_PANES.map((pane) => {
              const isActive = activeKey === pane.key;
              return (
                <button
                  key={pane.key}
                  ref={(el) => {
                    tabRefs.current[pane.key] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`previewTab-${pane.key}`}
                  aria-selected={isActive}
                  aria-controls={`previewPane-${pane.key}`}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => selectTab(pane.key)}
                  onKeyDown={(event) => handleTabKeyDown(event, pane.key)}
                  className={`inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-lg border px-3 text-xs font-bold leading-tight transition-colors cursor-pointer sm:min-h-0 sm:py-1.5 ${
                    isActive
                      ? 'border-emerald-400/60 bg-emerald-400/10 text-emerald-300 shadow-[inset_0_-2px_0_#34d399]'
                      : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-emerald-400/50 hover:text-white'
                  }`}
                >
                  {pane.tabLabel}
                </button>
              );
            })}
          </div>

          <a
            href={RELEASE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="order-2 ml-auto inline-flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-500 px-3 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 sm:order-3 sm:ml-0 sm:min-h-0 sm:py-1.5"
          >
            {RELEASE_TAG} 받기
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        {/* 주소창 */}
        <div className="flex items-center gap-2 border-b border-white/[0.08] bg-[#0F172A] px-3 py-2">
          <span
            className="shrink-0 select-none text-[11px] tracking-[2px] text-slate-500"
            aria-hidden="true"
          >
            ◀ ▶ ⟳
          </span>
          <span
            className="min-w-0 flex-1 truncate rounded-full border border-white/[0.08] bg-white/[0.05] px-3.5 py-1.5 text-left font-mono text-xs text-slate-300"
            title="현재 미리보기 주소"
          >
            🔒 {activePane.url}
          </span>
        </div>

        {/* 실제 화면 캡처 (클릭하면 크게 보기) */}
        <div className="flex items-center justify-center bg-[radial-gradient(circle_at_50%_0%,#16213a_0%,#0b1220_70%)]">
          {PREVIEW_PANES.map((pane) => {
            const isActive = activeKey === pane.key;
            return (
              <figure
                key={pane.key}
                id={`previewPane-${pane.key}`}
                role="tabpanel"
                aria-labelledby={`previewTab-${pane.key}`}
                hidden={!isActive}
                className={`m-0 w-full justify-center ${isActive ? 'flex' : 'hidden'}`}
              >
                <img
                  ref={(el) => {
                    imgRefs.current[pane.key] = el;
                  }}
                  id={`previewShot-${pane.key}`}
                  src={pane.img}
                  alt={pane.alt}
                  width={pane.width}
                  height={pane.height}
                  decoding="async"
                  tabIndex={0}
                  role="button"
                  aria-label={`${pane.alt} — Enter를 누르면 크게 보기`}
                  onClick={() => setLightboxKey(pane.key)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setLightboxKey(pane.key);
                    }
                  }}
                  className={`block cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                    pane.key === 'mobile'
                      ? 'h-[600px] max-h-[70vh] w-auto max-w-full object-contain'
                      : 'h-auto w-full'
                  }`}
                />
              </figure>
            );
          })}
        </div>
      </div>

      <p className="text-xs leading-relaxed text-slate-500">
        🖼 실제 {PREVIEW_CAPTURE_TAG} 실행 화면을 헤드리스 Chromium으로 캡처했습니다 (2026-12-22, 1440×900 ·
        480×800 · {RELEASE_TAG}에서 PC 대시보드 UI 변경 없음) · 화면을 클릭하면 크게 보기 · <span className="text-slate-600">{activePane.caption}</span>
      </p>

      {/* 확대 보기(라이트박스): ESC / 배경 클릭 / ✕ 닫기, ← → 로 PC↔휴대폰 전환 */}
      {lightboxPane && (
        <div
          className="fixed inset-0 z-[10000] flex flex-col items-center justify-center gap-2.5 bg-slate-950/90 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="제품 화면 크게 보기"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeLightbox();
          }}
        >
          <button
            ref={closeButtonRef}
            type="button"
            onClick={closeLightbox}
            aria-label="확대 보기 닫기"
            className="absolute right-4 top-3.5 rounded-full border border-slate-600 bg-slate-800 px-3.5 py-2 text-xs font-extrabold text-slate-100 transition-colors hover:border-emerald-400 hover:text-emerald-300 cursor-pointer"
          >
            ✕ 닫기 (ESC)
          </button>
          <img
            src={lightboxPane.img}
            alt={lightboxPane.alt}
            className="max-h-[82vh] w-auto max-w-[94vw] rounded-xl border border-slate-700 bg-slate-900 shadow-2xl"
          />
          <div className="max-w-[min(94vw,760px)] text-center text-xs leading-relaxed text-slate-200">
            {lightboxPane.caption}
          </div>
        </div>
      )}
    </section>
  );
}
