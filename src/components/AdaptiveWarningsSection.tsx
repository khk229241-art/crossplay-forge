/**
 * AdaptiveWarningsSection — 빨간 차단(conflicts) · 노란 성능(warnings) 경고 자동 수정 공용 블록
 *
 * - «최적화·절전» 탭의 AdaptiveModePanel 과 «🤖 AI 제어판» AiControlCenterTab 이 같은 컴포넌트를
 *   쓰고 같은 공유 store(useAiControl)를 구독하므로, 한쪽에서 경고를 고치면 다른 쪽에 즉시 반영됩니다.
 * - 모든 수정은 **사용자가 버튼을 직접 클릭했을 때만** 실행됩니다.
 *   (마운트 · 페이지 로드 · 탭 전환 · useEffect · AI 연결 상태 변경으로 자동 실행하지 않습니다.)
 *   1) 경고 행마다 1-tap `자동 수정` — 그 키 1개만 즉시 수정
 *   2) `모든 경고 일괄 해결` — 자동 수정 가능 경고 전부
 *   3) `🤖 AI로 모든 오류 자동 수정` — AI 미연결이어도 멈추지 않고 내장 규칙 엔진으로 즉시 해결
 * - 터치 타겟 44px+ · WCAG 대비 · 390×844 에서 가로 넘침 0.
 */
import { useState, type ReactNode } from 'react';
import { AlertTriangle, BookOpen, Bot, ChevronDown, Lock, Plug, Sparkles } from 'lucide-react';
import {
  computeFixableWarnings,
  useAiControl,
  type AiFixRunner,
  type FixableWarning,
} from './aiControlStore';

export interface DetailToggleProps {
  testId: string;
  open: boolean;
  onToggle: () => void;
  /** 닫힘 상태 라벨 (기본: 자세한 설명 보기) */
  label?: string;
  /** 펼침 상태 라벨 (기본: 접기) */
  closeLabel?: string;
}

/** 점진적 공개 토글 — 닫힘 `자세한 설명 보기` / 펼침 `접기` · 터치 타겟 44px+ */
export function DetailToggle({ testId, open, onToggle, label = '자세한 설명 보기', closeLabel = '접기' }: DetailToggleProps) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-expanded={open}
      aria-controls={`${testId}-panel`}
      onClick={onToggle}
      className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50/80 px-3.5 text-[12px] font-bold text-emerald-900 transition-colors hover:bg-emerald-100 active:translate-y-px sm:w-auto"
    >
      <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
      {open ? closeLabel : label}
      <ChevronDown
        className={`h-4 w-4 shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        aria-hidden="true"
      />
    </button>
  );
}

/** 부드러운 펼침/접기 컨테이너 (grid-rows 전환 · 닫힘 상태에서는 inert) */
export function CollapsePanel({
  id,
  open,
  children,
}: {
  id: string;
  open: boolean;
  children: ReactNode;
}) {
  return (
    <div
      id={id}
      data-state={open ? 'open' : 'closed'}
      aria-hidden={!open}
      inert={!open}
      className={`grid transition-all duration-300 ease-out ${
        open ? 'visible grid-rows-[1fr] opacity-100' : 'invisible pointer-events-none grid-rows-[0fr] opacity-0'
      }`}
    >
      <div className="min-h-0 min-w-0 overflow-hidden">
        <div className="pt-0.5">{children}</div>
      </div>
    </div>
  );
}

export interface AdaptiveWarningsSectionProps {
  /** data-testid 접두사: 'preview' (최적화 탭) · 'cc' (AI 제어판) */
  idPrefix: string;
  /** 서버 브리지 AI 자동 수정 콜백(선택). 없거나 실패하면 규칙 엔진으로 폴백합니다. */
  onRequestAiFix?: AiFixRunner;
}

function warningTestId(idPrefix: string, index: number, kind: 'conflict' | 'warning', fixKey?: string) {
  return `${idPrefix}-${kind}-row-${fixKey ?? index}`;
}

function FixableRow({
  idPrefix,
  line,
  index,
  kind,
  fix,
}: {
  idPrefix: string;
  line: string;
  index: number;
  kind: 'conflict' | 'warning';
  fix: FixableWarning | undefined;
}) {
  const { actions } = useAiControl();
  const isConflict = kind === 'conflict';
  return (
    <li
      data-testid={warningTestId(idPrefix, index, kind, fix?.key)}
      data-fix-key={fix?.key ?? ''}
      className={`flex flex-wrap items-start gap-x-2 gap-y-1.5 rounded-lg px-2 py-1.5 text-[11.5px] leading-relaxed ${
        isConflict ? 'bg-red-50/80 text-red-950' : 'bg-amber-50/80 text-amber-950'
      }`}
    >
      {isConflict ? (
        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-700" aria-hidden="true" />
      ) : (
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
      )}
      <span className="min-w-0 flex-1 basis-[180px] break-words">
        <span className="block">{line}</span>
        {fix ? (
          <span className="mt-0.5 block break-words font-mono text-[10.5px] text-slate-600">
            권장: {fix.before === undefined ? '(미설정)' : String(fix.before)} → {String(fix.after)} ({fix.key})
          </span>
        ) : null}
      </span>
      {fix ? (
        <button
          type="button"
          data-testid={`${idPrefix}-fix-${fix.key}`}
          onClick={() => actions.fixWarning(fix.key)}
          title={`${fix.label}만 권장값(${String(fix.after)})으로 즉시 수정`}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-lg border border-emerald-400 bg-white px-3 text-[11.5px] font-bold text-emerald-800 transition-colors hover:bg-emerald-50 active:translate-y-px"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          자동 수정
        </button>
      ) : null}
    </li>
  );
}

export function AdaptiveWarningsSection({ idPrefix, onRequestAiFix }: AdaptiveWarningsSectionProps) {
  const { state, actions } = useAiControl();
  const [aiBusy, setAiBusy] = useState(false);

  const plan = state.plan;
  const conflicts = plan?.conflicts ?? [];
  const warnings = plan?.warnings ?? [];
  const fixable = plan ? computeFixableWarnings(state.profile, plan) : [];
  const hasRows = conflicts.length > 0 || warnings.length > 0;
  const notice = state.autoFixNotice;

  // 표시할 경고도 없고 안내도 없으면 아무것도 그리지 않는다.
  if (!plan || (!hasRows && !notice)) return null;

  const showConnect = notice.startsWith('AI 미연결') || notice.startsWith('AI 연결 실패');

  const handleAiFix = async () => {
    if (aiBusy) return;
    setAiBusy(true);
    try {
      await actions.aiFixAllWarnings(onRequestAiFix);
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div data-testid={`${idPrefix}-autofix-section`} className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <h3 className="inline-flex min-w-0 items-center gap-1.5 text-[11.5px] font-bold text-slate-900">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
          경고 자동 수정
          <span
            data-testid={`${idPrefix}-autofix-count`}
            className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800"
          >
            자동 수정 가능 {fixable.length}건 · 경고 {conflicts.length + warnings.length}건
          </span>
        </h3>
        <div className="grid w-full grid-cols-1 gap-1.5 min-[420px]:w-auto min-[420px]:grid-cols-2 sm:flex sm:flex-wrap">
          <button
            type="button"
            data-testid={`${idPrefix}-btn-fix-all`}
            disabled={fixable.length === 0}
            onClick={() => actions.fixAllWarnings()}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-[11.5px] font-bold text-white shadow-primary transition-colors hover:bg-emerald-800 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            모든 경고 일괄 해결
          </button>
          <button
            type="button"
            data-testid={`${idPrefix}-btn-ai-fix-all`}
            disabled={aiBusy}
            onClick={() => {
              void handleAiFix();
            }}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 text-[11.5px] font-bold text-emerald-800 transition-colors hover:bg-emerald-50 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55"
          >
            <Bot className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {aiBusy ? 'AI 자동 수정 중…' : '🤖 AI로 모든 오류 자동 수정'}
          </button>
        </div>
      </div>

      {notice ? (
        <div
          data-testid={`${idPrefix}-autofix-notice`}
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[11.5px] font-semibold leading-relaxed text-emerald-900"
        >
          <span className="min-w-0 flex-1 basis-[200px] break-words">{notice}</span>
          {showConnect ? (
            <button
              type="button"
              data-testid={`${idPrefix}-autofix-open-connection`}
              onClick={() => actions.setConnectionPanelOpen(true)}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 text-[11px] font-bold text-emerald-800 transition-colors hover:bg-emerald-50"
            >
              <Plug className="h-3.5 w-3.5" aria-hidden="true" />
              AI 연결하기 (선택)
            </button>
          ) : null}
        </div>
      ) : null}

      {conflicts.length > 0 ? (
        <ul
          data-testid={`${idPrefix}-preview-conflicts`}
          className="space-y-1.5 rounded-lg border border-red-200 bg-red-50/60 p-2"
        >
          {conflicts.map((line, i) => (
            <FixableRow
              key={line}
              idPrefix={idPrefix}
              line={line}
              index={i}
              kind="conflict"
              fix={fixable.find((f) => f.message === line)}
            />
          ))}
        </ul>
      ) : null}

      {warnings.length > 0 ? (
        <ul
          data-testid={`${idPrefix}-preview-warnings`}
          className="space-y-1.5 rounded-lg border border-amber-300/80 bg-amber-50/70 p-2"
        >
          {warnings.map((line, i) => (
            <FixableRow
              key={line}
              idPrefix={idPrefix}
              line={line}
              index={i}
              kind="warning"
              fix={fixable.find((f) => f.message === line)}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export default AdaptiveWarningsSection;
