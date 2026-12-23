import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Check, Copy, ExternalLink, Search, X } from 'lucide-react';
import { HELP_CATEGORIES, HELP_TOPICS, type HelpCategoryId } from '../data/helpTopics';
import { helpCategoryLabel, searchHelpTopics } from '../utils/helpSearch';
import { copyTextToClipboard } from '../utils/clipboard';
import {
  AUTO_SERVER_GUIDE_HTML_URL,
  QUICKSTART_HTML_LABEL,
  QUICKSTART_HTML_NOTE,
  QUICKSTART_HTML_URL,
  SECURITY_GUIDE_HTML_URL,
  TOPIC_GUIDE_HTML_URL,
} from '../utils/releaseInfo';

interface HelpMenuDrawerProps {
  open: boolean;
  onClose: () => void;
}

/** `백틱 코드`와 **굵게** 표기를 React 요소로 렌더링한다 */
function InlineText({ text }: { text: string }) {
  const parts = text.split('`');
  const nodes: ReactNode[] = [];
  parts.forEach((part, i) => {
    if (i % 2 === 1) {
      nodes.push(
        <code
          key={`c-${i}`}
          className="break-words rounded-md border border-hairline bg-slate-100 px-1.5 py-0.5 font-mono text-[0.86em] text-slate-800"
        >
          {part}
        </code>
      );
      return;
    }
    part.split('**').forEach((chunk, j) => {
      if (!chunk) return;
      nodes.push(
        j % 2 === 1 ? (
          <strong key={`b-${i}-${j}`} className="font-bold text-slate-900">
            {chunk}
          </strong>
        ) : (
          <span key={`t-${i}-${j}`}>{chunk}</span>
        )
      );
    });
  });
  return <>{nodes}</>;
}

/**
 * ☰ 전체 도움말·문제 해결 메뉴 (v12.3)
 *
 * - 우상단 `☰` 버튼으로 열리는 슬라이드 드로어.
 * - 상단 실시간 검색창(한글 부분검색 · 동의어 · 에러 코드 매칭) + 카테고리 칩 8개.
 * - 28개 미세 주제: 쉬운 제목 · 1줄 뜻풀이 · 원인/파일 경로 · 1→2→3 해결 순서 · 1클릭 복사 명령어.
 * - 닫기: X(44px) · ESC · 바깥 딤 클릭. 배경 스크롤 잠금 + 열 때 검색창 포커스.
 */
export function HelpMenuDrawer({ open, onClose }: HelpMenuDrawerProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<HelpCategoryId>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyOk, setCopyOk] = useState(true);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const results = useMemo(
    () => searchHelpTopics(HELP_TOPICS, query, category),
    [query, category]
  );

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setCategory('all');
    setOpenId(null);
    setCopiedKey(null);

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      searchRef.current?.focus();
    }, 40);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const panel = panelRef.current;
      if (!panel) return;
      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  const handleCopy = async (key: string, code: string) => {
    const ok = await copyTextToClipboard(code);
    setCopiedKey(key);
    setCopyOk(ok);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 1800);
  };

  const trimmed = query.trim();

  return (
    <div
      className="fixed inset-0 z-[70] flex justify-end"
      data-testid="help-menu-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-slate-900/45 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="전체 도움말·문제 해결 메뉴"
        data-testid="help-menu-drawer"
        className="relative flex h-full w-full max-w-[460px] min-w-0 flex-col border-l border-hairline bg-white shadow-[0_24px_60px_-20px_rgba(15,23,42,0.55)]"
      >
        {/* 헤더 */}
        <div className="flex shrink-0 items-center gap-2.5 border-b border-hairline px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-[15px] font-bold tracking-[-0.02em] text-slate-900">
              ☰ 전체 도움말 · 문제 해결
            </h2>
            <p className="text-[11px] text-slate-500">
              28개 미세 주제를 실시간으로 검색하세요
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="도움말 메뉴 닫기"
            data-testid="help-menu-close"
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-hairline bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
          >
            <X className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
        </div>

        {/* 검색 + 카테고리 칩 */}
        <div className="flex shrink-0 flex-col gap-2 px-4 pb-2 pt-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="검색: enable-custom-content · 포트 · ollama · Java"
              aria-label="도움말 주제 검색"
              data-testid="help-search-input"
              autoComplete="off"
              className="h-11 w-full rounded-xl border border-hairline bg-slate-50 pl-9 pr-9 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  searchRef.current?.focus();
                }}
                aria-label="검색어 지우기"
                className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <div
            className="cf-no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4"
            role="tablist"
            aria-label="주제 카테고리"
          >
            {HELP_CATEGORIES.map((c) => {
              const active = category === c.id;
              const count =
                c.id === 'all'
                  ? HELP_TOPICS.length
                  : HELP_TOPICS.filter((t) => t.cat === c.id).length;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`help-chip-${c.id}`}
                  onClick={() => {
                    setCategory(c.id);
                    setOpenId(null);
                  }}
                  className={`inline-flex h-10 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border px-3 text-[12px] font-semibold transition-colors ${
                    active
                      ? 'border-emerald-700 bg-emerald-700 text-white'
                      : 'border-hairline bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {c.label}
                  <span
                    className={`text-[10px] tabular-nums ${
                      active ? 'text-emerald-100' : 'text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <p
          className="shrink-0 px-4 pb-2 text-[11.5px] text-slate-500"
          data-testid="help-result-count"
          aria-live="polite"
        >
          {trimmed
            ? `'${trimmed}' 검색 결과 ${results.length}개 (전체 ${HELP_TOPICS.length}개)`
            : `전체 ${results.length}개 주제 · 검색어를 입력하거나 카테고리를 눌러 좁히세요`}
        </p>

        {/* 결과 목록 */}
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 pb-4">
          {results.length === 0 && (
            <div className="rounded-xl border border-dashed border-hairline px-4 py-8 text-center text-[12.5px] leading-relaxed text-slate-500">
              일치하는 주제가 없습니다.
              <br />
              다른 단어로 검색해 보세요 (예: 포트, java, geyser, ollama, 백업, enable-custom-content).
            </div>
          )}
          {results.map(({ topic }) => {
            const isOpen = openId === topic.id;
            return (
              <article
                key={topic.id}
                data-testid={`help-item-${topic.id}`}
                className={`shrink-0 overflow-hidden rounded-xl border transition-colors ${
                  isOpen ? 'border-emerald-400 bg-emerald-50/30' : 'border-hairline bg-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setOpenId(isOpen ? null : topic.id)}
                  aria-expanded={isOpen}
                  data-testid={`help-item-${topic.id}-toggle`}
                  className="flex w-full cursor-pointer items-start gap-2.5 px-3 py-3 text-left transition-colors hover:bg-slate-50"
                >
                  <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-emerald-500/60 bg-emerald-50 text-[11px] font-extrabold text-emerald-700">
                    {topic.num}
                  </span>
                  <span className="min-w-0 flex-1 break-words text-[13.5px] font-bold leading-snug text-slate-900">
                    <InlineText text={topic.title} />
                  </span>
                  <span className="mt-0.5 hidden shrink-0 rounded-full border border-hairline bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-500 sm:inline">
                    {helpCategoryLabel(topic.cat)}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`mt-1 shrink-0 text-[11px] text-slate-400 transition-transform ${
                      isOpen ? 'rotate-180 text-emerald-600' : ''
                    }`}
                  >
                    ▾
                  </span>
                </button>

                {isOpen && (
                  <div className="border-t border-dashed border-hairline px-3.5 pb-4 pt-3 text-[12.5px] leading-relaxed text-slate-700">
                    <p className="rounded-r-lg border-l-[3px] border-emerald-500 bg-emerald-50/70 px-3 py-2 text-[12.5px] font-semibold text-slate-900">
                      <InlineText text={topic.summary} />
                    </p>

                    <p className="mt-3 text-[11px] font-extrabold tracking-wide text-emerald-700">
                      원인 · 파일 경로
                    </p>
                    <p className="mt-1 break-words">
                      <InlineText text={topic.cause} />
                    </p>

                    <p className="mt-3 text-[11px] font-extrabold tracking-wide text-emerald-700">
                      해결 순서 (1 → 2 → 3)
                    </p>
                    <ol className="mt-1 list-decimal space-y-1.5 pl-5">
                      {topic.steps.map((step, i) => (
                        <li key={i} className="break-words text-[12.5px]">
                          <InlineText text={step} />
                        </li>
                      ))}
                    </ol>

                    {topic.commands.length > 0 && (
                      <>
                        <p className="mt-3 text-[11px] font-extrabold tracking-wide text-emerald-700">
                          복사할 명령어
                        </p>
                        <div className="mt-1.5 space-y-2">
                          {topic.commands.map((cmd, i) => {
                            const key = `${topic.id}-${i}`;
                            const copied = copiedKey === key;
                            return (
                              <div key={key}>
                                <p className="mb-1 break-words text-[11px] text-slate-500">
                                  <InlineText text={cmd.label} />
                                </p>
                                <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start">
                                  <pre className="cf-code-scroll min-w-0 flex-1 overflow-x-auto whitespace-pre-wrap break-all rounded-lg border border-slate-800 bg-[#0f172a] px-2.5 py-2 font-mono text-[11px] leading-relaxed text-emerald-100">
                                    <code>{cmd.code}</code>
                                  </pre>
                                  <button
                                    type="button"
                                    onClick={() => void handleCopy(key, cmd.code)}
                                    data-testid={`help-copy-${topic.id}-${i}`}
                                    aria-label={`${cmd.label} 복사`}
                                    className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg border border-emerald-600/60 bg-white px-2.5 text-[11.5px] font-bold text-emerald-700 transition-colors hover:bg-emerald-50"
                                  >
                                    {copied ? (
                                      copyOk ? (
                                        <>
                                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                          복사됨
                                        </>
                                      ) : (
                                        '복사 실패'
                                      )
                                    ) : (
                                      <>
                                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                        복사
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>

        {/* 설명서 바로 열기 (.io 웹 화면) */}
        <div className="shrink-0 border-t border-hairline bg-slate-50/80 px-3.5 py-2.5">
          <p className="text-[11px] font-semibold text-slate-500">
            HTML 설명서를 웹 화면으로 바로 열기 (코드 화면 아님)
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <a
              href={TOPIC_GUIDE_HTML_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="help-guide-topic"
              className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-hairline bg-white px-2.5 text-[11.5px] font-bold text-emerald-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50"
            >
              주제별 정리
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
            <a
              href={AUTO_SERVER_GUIDE_HTML_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="help-guide-auto"
              className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-hairline bg-white px-2.5 text-[11.5px] font-bold text-emerald-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50"
            >
              자동 서버 가이드
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
            <a
              href={QUICKSTART_HTML_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="help-guide-quickstart"
              title={`${QUICKSTART_HTML_LABEL} · ${QUICKSTART_HTML_NOTE}`}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-hairline bg-white px-2.5 text-[11.5px] font-bold text-slate-600 transition-colors hover:border-emerald-300 hover:bg-emerald-50"
            >
              {QUICKSTART_HTML_LABEL}
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
            <a
              href={SECURITY_GUIDE_HTML_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="help-guide-security"
              className="inline-flex min-h-9 flex-1 basis-[46%] items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-hairline bg-white px-2.5 text-[11.5px] font-bold text-emerald-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50"
            >
              보안·바로가기
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
