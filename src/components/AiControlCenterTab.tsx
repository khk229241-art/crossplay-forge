/**
 * 🤖 AI 제어판 — AI가 들어가는 기능들만 한곳에서 조정하는 '복제' 탭
 *
 * 원래 탭(AdaptiveModePanel · AI 모드 변환기 · 알림/진단 설정 등)의 컨트롤은 그대로 유지되며,
 * 이 탭은 같은 공유 store(useAiControl)의 상태를 복제 표시합니다.
 *   → 한쪽에서 값을 바꾸면 다른 쪽 컨트롤에 즉시 반영(단일 상태 소스, 중복 상태 버그 0).
 *
 * 상단: 눈에 띄는 [API / 로컬 LLM 연동] 버튼 + 실시간 상태 알약
 *       (미연결 / 로컬 LLM 연결됨 (키 불필요) / API 연결됨)
 * 섹션:
 *   1) 적응형 모드 (rule / hybrid / ai_delegate)
 *   2) AI 제공자 · 로컬 LLM(Ollama/LM Studio/루프백 · API 키 불필요) · no-cap
 *   3) 토큰 예산 / 라우팅 (auto/low/medium/high/adaptive/unlimited)
 *   4) AI 오류 자동 진단 토글
 *   5) 안전 위임 허용 목록 미리보기 + 1-click 롤백 + 차단 행동
 * 상단: 1-tap `로그 파일(.log) 다운로드` — 현재 상태·최근 이벤트·설정 요약을 비밀값 자동 마스킹 후 저장
 */
import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Eye,
  FileDown,
  ListChecks,
  Play,
  Plug,
  RotateCcw,
  Route,
  ShieldCheck,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import {
  ALLOWLIST_META,
  MODE_INFO,
  connectionStatusLabel,
  effectiveBudget,
  effectiveNoCap,
  providerInfo,
  useAiControl,
  type AdaptiveMode,
  type AdaptivePlan,
  type AiControlState,
  type AiFixRunner,
} from './aiControlStore';
import {
  AiAutoDiagnoseRow,
  AiBudgetControls,
  AiConnectionPanel,
  AllowlistPreview,
  CheckRow,
  ConnectionStatusPill,
  ConnectionToggleButton,
  GuardrailsCard,
} from './AiConnectionPanel';
import { AdaptiveWarningsSection, CollapsePanel, DetailToggle } from './AdaptiveWarningsSection';
import { downloadDiagnosticLog } from '../utils/diagnosticLog';
import type { ServerConfig } from '../types/server';

export interface AiControlCenterTabProps {
  className?: string;
  onRequestPreview?: (ctx: { state: AiControlState }) => Promise<AdaptivePlan | null | undefined> | AdaptivePlan | null | undefined;
  onRequestApply?: (
    plan: AdaptivePlan,
    ctx: { state: AiControlState },
  ) => Promise<{ backupId?: string; message?: string } | null | undefined> | { backupId?: string; message?: string } | null | undefined;
  onRequestRollback?: (backupId: string | null) => Promise<void> | void;
  /** 🤖 AI로 모든 오류 자동 수정 시 서버 브리지 AI 제안 콜백(선택 · 실패 시 규칙 엔진 폴백) */
  onRequestAiFix?: AiFixRunner;
  /** 서버 빌더 설정 요약(진단 로그 첨부용 · 선택) */
  config?: ServerConfig | null;
}

const MODE_ORDER: AdaptiveMode[] = ['rule', 'hybrid', 'ai_delegate'];

export function AiControlCenterTab({
  className = '',
  onRequestPreview,
  onRequestApply,
  onRequestRollback,
  onRequestAiFix,
  config = null,
}: AiControlCenterTabProps) {
  const { state, actions } = useAiControl();
  const [logNotice, setLogNotice] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const [applying, setApplying] = useState(false);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const [previewHighlight, setPreviewHighlight] = useState(false);
  // 점진적 공개 — 모드/제공자/예산/허용 목록/가드레일 등 자세한 설명은 기본 접힘(토글 클릭 시에만 펼침)
  const [openDetails, setOpenDetails] = useState(false);
  const [openPlanDetails, setOpenPlanDetails] = useState(false);

  /** '드라이런 미리보기' 를 누른 직후 공유 미리보기로 부드럽게 스크롤 + 잠깐 강조 링 */
  const pulsePreviewResult = () => {
    window.setTimeout(() => {
      const el = previewRef.current;
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      setPreviewHighlight(true);
      window.setTimeout(() => setPreviewHighlight(false), 1800);
    }, 60);
  };

  const info = providerInfo(state.provider);
  const needsOptIn = state.mode === 'ai_delegate' && !state.optInAiDelegate;
  const plan = state.plan;
  const canApply = Boolean(plan) && !state.previewStale && !needsOptIn && !applying;

  const handlePreview = async () => {
    if (needsOptIn) {
      actions.setActionMessage('AI 위임 모드는 명시적 옵트인(동의 체크) 후에만 미리보기/적용할 수 있습니다.');
      return;
    }
    if (onRequestPreview) {
      setPreviewing(true);
      try {
        const res = await onRequestPreview({ state });
        if (res) {
          actions.setPlan(res);
          pulsePreviewResult();
          return;
        }
      } finally {
        setPreviewing(false);
      }
    }
    actions.previewPlan();
    pulsePreviewResult();
  };

  const handleApply = async () => {
    if (!plan || state.previewStale || needsOptIn) return;
    if (onRequestApply) {
      setApplying(true);
      try {
        const res = await onRequestApply(plan, { state });
        if (res?.backupId) {
          actions.recordApplyResult(res.backupId, res.message);
          return;
        }
      } finally {
        setApplying(false);
      }
    }
    actions.applyPlan();
  };

  const handleRollback = async () => {
    if (onRequestRollback) {
      await onRequestRollback(state.lastBackupId);
      actions.recordRollbackResult();
      return;
    }
    actions.rollbackPlan();
  };

  const syncSummary = `mode=${state.mode} · provider=${state.provider} · status=${state.connectionStatus} · noCap=${effectiveNoCap(state)} · budget=${state.budget} → ${effectiveBudget(state)} · autoDiagnose=${state.autoDiagnose} · optIn=${state.optInAiDelegate} · backup=${state.lastBackupId ?? 'none'}`;

  /** 사용자가 버튼을 직접 누를 때만 실행 — 현재 상태를 비밀값 마스킹한 .log 로 저장 */
  const handleDownloadLog = () => {
    const now = new Date();
    const events: Array<{ at?: string; kind?: string; message?: string }> = [];
    if (state.lastActionMessage) {
      events.push({ at: state.lastActionAt ?? undefined, kind: 'action', message: state.lastActionMessage });
    }
    if (state.autoFixNotice) {
      events.push({ at: state.autoFixNoticeAt ?? undefined, kind: 'autofix', message: state.autoFixNotice });
    }
    if (state.connectionTestMessage) {
      events.push({ kind: 'connection-test', message: state.connectionTestMessage });
    }
    const { filename } = downloadDiagnosticLog({ state, config, events, now });
    const notice = `${filename} 저장을 시작했어요 (비밀값 자동 마스킹).`;
    setLogNotice(notice);
    window.setTimeout(() => {
      setLogNotice((current) => (current === notice ? '' : current));
    }, 6000);
  };

  return (
    <section
      data-testid="ai-control-center-tab"
      className={`min-w-0 space-y-3.5 ${className}`}
      aria-label="AI 제어판"
    >
      {/* ── 상단 히어로 + API / 로컬 LLM 연동 버튼 + 상태 알약 ── */}
      <header className="min-w-0 rounded-2xl border border-hairline bg-white/90 p-4 shadow-card backdrop-blur-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              🤖 AI 제어판 · 복제 탭
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-hairline bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-600">
              <ListChecks className="h-3 w-3 text-emerald-700" aria-hidden="true" />
              원래 탭 컨트롤 유지 · 같은 상태 실시간 동기화
            </span>
          </div>
          <ConnectionStatusPill state={state} testId="cc-header-status-pill" />
        </div>

        <h1 className="mt-2.5 font-display text-xl font-bold tracking-[-0.025em] text-slate-900 sm:text-2xl">
          🤖 AI 제어판
        </h1>
        <p className="mt-1.5 max-w-3xl break-keep text-[12.5px] leading-relaxed text-slate-700 sm:text-[13.5px]">
          AI가 들어가는 기능만 한곳에서 조정합니다 — 원래 탭과{' '}
          <strong className="font-semibold text-slate-900">같은 상태를 실시간 공유</strong>합니다.
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <ConnectionToggleButton state={state} actions={actions} idPrefix="cc" prominent />
          <span className="break-keep rounded-lg border border-hairline bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
            현재: <strong className="font-bold text-slate-900">{info.label}</strong>
            {state.model ? ` · ${state.model}` : ''}
            {' · '}
            {info.local ? 'API 키 불필요' : info.needsKey ? `${info.keyEnv} 키 필요` : '자동 선택'}
          </span>
        </div>

        {/* 빠른 연결 패널 (버튼으로 펼침) */}
        <div className="mt-2.5">
          <AiConnectionPanel state={state} actions={actions} idPrefix="cc" />
        </div>

        {/* 1-tap 진단 로그(.log) 다운로드 — 수동 클릭 전용 · 비밀값 자동 마스킹 */}
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="cc-btn-log-download"
            onClick={handleDownloadLog}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50/70 px-3.5 text-[12.5px] font-bold text-emerald-900 transition-colors hover:bg-emerald-100"
          >
            <FileDown className="h-4 w-4" aria-hidden="true" />
            로그 파일(.log) 다운로드
          </button>
          <span className="break-keep text-[10.5px] leading-relaxed text-slate-500">
            문제 제보·AI 질문 첨부용 · API 키·PIN 자동 마스킹 · 누를 때만 저장
          </span>
        </div>
        {logNotice ? (
          <p
            data-testid="cc-log-notice"
            role="status"
            aria-live="polite"
            className="mt-1.5 break-all rounded-lg border border-emerald-200 bg-emerald-50/60 px-2.5 py-1.5 font-mono text-[10.5px] leading-relaxed text-emerald-900"
          >
            {logNotice}
          </p>
        ) : null}
      </header>

      {/* ── 자세한 설명 보기 / 접기 (기본 접힘) ───────────────── */}
      <div className="min-w-0">
        <DetailToggle testId="cc-detail-toggle" open={openDetails} onToggle={() => setOpenDetails((v) => !v)} />
        <CollapsePanel id="cc-detail-toggle-panel" open={openDetails}>
          <div className="mt-2.5 space-y-3.5">
            <p className="max-w-3xl break-keep rounded-xl border border-hairline bg-slate-50/70 px-3 py-2.5 text-[12px] leading-relaxed text-slate-700">
              AI가 들어가는 기능만 한곳에 모아 조정합니다. 여기의 컨트롤은{' '}
              <strong className="font-semibold text-slate-900">복제본</strong>이며 원래 탭의 컨트롤은 그대로 남아
              있습니다. 어느 쪽에서 바꿔도 같은 상태를 즉시 공유합니다.
            </p>
              <p
                data-testid="sync-summary"
                className="mt-2.5 break-all rounded-lg border border-hairline bg-slate-50/70 px-2.5 py-1.5 font-mono text-[10px] leading-relaxed text-slate-500"
                aria-label="공유 상태 요약"
              >
                {syncSummary}
              </p>
              {!state.connectionPanelOpen ? (
                <p className="mt-2 break-keep text-[11px] leading-relaxed text-slate-600">
                  <Plug className="mr-1 inline h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <strong className="font-bold text-slate-800">API / 로컬 LLM 연동</strong> 버튼을 누르면 Ollama · LM Studio ·
                  루프백 OpenAI 호환(API 키 불필요)과 Gemini · DeepSeek · Claude · OpenAI(본인 API 키) 연결을 이 탭 안에서
                  바로 설정하고 연결 테스트/해제할 수 있습니다.
                </p>
              ) : null}
          {/* ── 1. 적응형 모드 ─────────────────────────────────── */}
          <section className="min-w-0 rounded-xl border border-hairline bg-white p-3 shadow-card sm:p-3.5" aria-labelledby="cc-mode-title">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <h2 id="cc-mode-title" className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-slate-900">
                <Bot className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                1. 적응형 모드
              </h2>
              <span className="rounded-full border border-hairline bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                원래 «스마트 적응형 자동 조절» 탭과 동기화
              </span>
            </div>
            <div role="radiogroup" aria-label="적응형 모드 (AI 제어판)" className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {MODE_ORDER.map((id) => {
                const m = MODE_INFO[id];
                const selected = state.mode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-testid={`cc-mode-${id}`}
                    onClick={() => actions.setMode(id)}
                    className={`flex min-h-[64px] min-w-0 items-start gap-2 rounded-lg border p-2.5 text-left transition-colors ${
                      selected
                        ? 'border-emerald-400 bg-emerald-50/70 ring-1 ring-emerald-300'
                        : 'border-hairline bg-white hover:bg-slate-50/80'
                    }`}
                  >
                    <span className="text-base" aria-hidden="true">{m.icon}</span>
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-1 text-[12px] font-bold text-slate-900">
                        {m.label}
                        {selected ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" /> : null}
                      </span>
                      <span className="mt-0.5 block break-keep text-[10.5px] font-semibold text-emerald-800">{m.tag}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 break-keep text-[11px] leading-relaxed text-slate-600">{MODE_INFO[state.mode].desc}</p>
          </section>

          {/* ── 2. AI 제공자 · 로컬 LLM · no-cap ─────────────────── */}
          <section className="min-w-0 rounded-xl border border-hairline bg-white p-3 shadow-card sm:p-3.5" aria-labelledby="cc-provider-title">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <h2 id="cc-provider-title" className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-slate-900">
                <Plug className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                2. AI 제공자 · 로컬 LLM · no-cap
              </h2>
              <ConnectionStatusPill state={state} testId="cc-provider-status" />
            </div>
            <p className="mt-1.5 break-words text-[11.5px] leading-relaxed text-slate-700">
              제공자: <strong className="font-bold text-slate-900">{info.label}</strong>
              {state.model ? ` · ${state.model}` : ''} · no-cap{' '}
              <strong className="font-bold text-slate-900">{effectiveNoCap(state) ? '켜짐' : '꺼짐'}</strong>
              {info.local ? (
                <span className="ml-1 rounded-full border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                  API 키 불필요
                </span>
              ) : null}
            </p>
            <p className="mt-2 break-keep text-[11px] leading-relaxed text-slate-500">
              제공자 프리셋(로컬 3종 · 클라우드 4종) · no-cap 토글 · 연결 테스트/해제는 이 탭 맨 위의{' '}
              <strong className="font-semibold text-slate-700">API / 로컬 LLM 연동</strong> 버튼으로 펼쳐지는 빠른 연결
              패널에서 조정합니다. 패널은 이 탭 안에서만 한 번 표시됩니다.
            </p>
          </section>

          {/* ── 3. 토큰 예산 · 라우팅 ───────────────────────────── */}
          <section className="min-w-0 rounded-xl border border-hairline bg-white p-3 shadow-card sm:p-3.5" aria-labelledby="cc-budget-title">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <h2 id="cc-budget-title" className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-slate-900">
                <Route className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                3. 토큰 예산 · 라우팅
              </h2>
              <span className="rounded-full border border-hairline bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                {state.budget} → {effectiveBudget(state)}
              </span>
            </div>
            <div className="mt-2">
              <AiBudgetControls state={state} actions={actions} idPrefix="cc" />
            </div>
          </section>

          {/* ── 4. AI 오류 자동 진단 ───────────────────────────── */}
          <section className="min-w-0 rounded-xl border border-hairline bg-white p-3 shadow-card sm:p-3.5" aria-labelledby="cc-diag-title">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <h2 id="cc-diag-title" className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-slate-900">
                <Stethoscope className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                4. AI 오류 자동 진단
              </h2>
              <span
                data-testid="cc-autodiagnose-state"
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                  state.autoDiagnose
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-slate-300 bg-slate-50 text-slate-600'
                }`}
              >
                {state.autoDiagnose ? '켜짐' : '꺼짐'}
              </span>
            </div>
            <div className="mt-2">
              <AiAutoDiagnoseRow state={state} actions={actions} idPrefix="cc" />
            </div>
          </section>
            <section className="min-w-0 rounded-xl border border-hairline bg-white p-3 shadow-card sm:p-3.5">
              <h3 className="text-[12px] font-bold text-slate-900">안전 위임 허용 목록</h3>
              <div className="mt-2 space-y-2">
                <CheckRow
                  testId="cc-opt-in-delegate"
                  tone="amber"
                  checked={state.optInAiDelegate}
                  onChange={actions.setOptInAiDelegate}
                  label="AI 위임 동의 — 허용 목록 안의 값을 AI가 제안·적용하는 것에 동의합니다"
                  description="AI 위임 모드(ai_delegate)에서만 필요합니다. 체크를 해제하면 즉시 미리보기/적용이 잠깁니다."
                />
                <AllowlistPreview state={state} testId="cc-allowlist-preview" />
              </div>
            </section>

            <GuardrailsCard testId="cc-guardrails" />

            <p className="break-words px-1 text-[10.5px] leading-relaxed text-slate-500">
              이 탭은 AI가 들어가는 기능만 모아 보여 주는 복제 탭입니다 — 원래 탭의 컨트롤을 옮기거나 제거하지 않았습니다.
              현재 연결 상태: <strong className="font-semibold text-slate-700">{connectionStatusLabel(state.connectionStatus)}</strong>.
              실제 검증·적용 권위는 <code className="font-mono">adaptive_tuner.py</code> 가 가집니다.
            </p>
          </div>
        </CollapsePanel>
      </div>

      {/* ── 드라이런 미리보기 · 적용 · 1-click 롤백 (주요 동작) ── */}
      <section className="min-w-0 rounded-xl border border-hairline bg-white p-3 shadow-card sm:p-3.5" aria-labelledby="cc-delegate-title">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <h2 id="cc-delegate-title" className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-slate-900">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            드라이런 미리보기 · 적용 · 1-click 롤백
          </h2>
          <span className="rounded-full border border-hairline bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
            모드 {state.mode} · {connectionStatusLabel(state.connectionStatus)} · 허용 키 {ALLOWLIST_META.length}개
          </span>
        </div>

        <div className="mt-2 space-y-2">
          {state.mode === 'ai_delegate' ? (
            <CheckRow
              testId="cc-opt-in-delegate-visible"
              tone="amber"
              checked={state.optInAiDelegate}
              onChange={actions.setOptInAiDelegate}
              label="AI 위임 동의 — 허용 목록 안의 값을 AI가 제안·적용하는 것에 동의합니다"
              description="적용 전 타임스탬프 백업이 자동 생성되고, 1-click 롤백으로 되돌릴 수 있습니다."
            />
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="cc-btn-preview"
              disabled={previewing || needsOptIn}
              onClick={() => {
                void handlePreview();
              }}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-[12.5px] font-bold text-white shadow-primary transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-55 sm:flex-none"
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              {previewing ? '미리보기 중…' : '드라이런 미리보기'}
            </button>
            <button
              type="button"
              data-testid="cc-btn-apply"
              disabled={!canApply}
              onClick={() => {
                void handleApply();
              }}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3.5 text-[12.5px] font-bold text-emerald-800 transition-colors hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-55 sm:flex-none"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              {applying ? '적용 중…' : '적용 (백업 자동)'}
            </button>
            <button
              type="button"
              data-testid="cc-btn-rollback"
              disabled={!state.lastBackupId}
              onClick={() => {
                void handleRollback();
              }}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-hairline bg-white px-3.5 text-[12.5px] font-bold text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-55 sm:flex-none"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              1-click 롤백
            </button>
          </div>

          {needsOptIn ? (
            <p data-testid="cc-opt-in-hint" className="break-keep text-[11px] font-semibold text-amber-900">
              🔒 AI 위임 모드는 명시적 옵트인 — 위의 <strong className="font-bold">AI 위임 동의</strong> 체크 후 미리보기/적용할 수 있습니다.
            </p>
          ) : null}

          <div
            data-testid="cc-action-message"
            role="status"
            aria-live="polite"
            className={`rounded-lg border px-2.5 py-2 text-[11.5px] leading-relaxed ${
              state.lastActionMessage
                ? 'border-emerald-200 bg-emerald-50/60 text-emerald-900'
                : 'border-hairline bg-slate-50/60 text-slate-600'
            }`}
          >
            {state.lastActionMessage || '드라이런 미리보기 → 변경 요약 확인 → 적용(백업 자동) → 1-click 롤백 순서로 진행하세요.'}
            {state.lastBackupId ? (
              <span className="mt-1 block break-all font-mono text-[10.5px] text-slate-700">
                마지막 백업: {state.lastBackupId}
              </span>
            ) : null}
          </div>

          {state.plan ? (
            <div
              ref={previewRef}
              data-testid="cc-plan-summary"
              data-highlighted={previewHighlight ? 'true' : 'false'}
              className={`rounded-lg border border-hairline bg-slate-50/60 p-2.5 transition-shadow duration-300 ${
                previewHighlight ? 'ring-2 ring-emerald-400 ring-offset-2' : ''
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-[11.5px] font-bold text-slate-900">
                  공유 미리보기 — 모드 {state.plan.mode} → 실효 {state.plan.mode_effective}
                </span>
                {state.previewStale ? (
                  <span className="flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    설정 변경됨 — 다시 미리보기
                  </span>
                ) : (
                  <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    최신
                  </span>
                )}
              </div>
              <p
                data-testid="cc-change-count"
                className="mt-1.5 break-keep rounded-lg border border-emerald-200/80 bg-emerald-50/50 px-2.5 py-1.5 text-[11.5px] font-semibold text-emerald-900"
              >
                변경 {state.plan.diff_summary.length}건 · 경고 {state.plan.conflicts.length + state.plan.warnings.length}건 — 아래 경고는 1-tap으로 바로 고칠 수 있어요.
              </p>
              <div className="mt-2">
                <AdaptiveWarningsSection idPrefix="cc" onRequestAiFix={onRequestAiFix} />
              </div>
              <div className="mt-2">
                <DetailToggle
                  testId="cc-plan-detail-toggle"
                  open={openPlanDetails}
                  onToggle={() => setOpenPlanDetails((v) => !v)}
                />
                <CollapsePanel id="cc-plan-detail-toggle-panel" open={openPlanDetails}>
                  <div className="mt-2">
                    {state.plan.diff_summary.length > 0 ? (
                      <ul className="space-y-1">
                        {state.plan.diff_summary.map((line) => (
                          <li key={line} className="break-words rounded-lg border border-hairline bg-white/70 px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-700">
                            • {line}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[11px] text-slate-600">현재 값이 이미 권장값과 같습니다.</p>
                    )}
                  </div>
                </CollapsePanel>
              </div>
            </div>
          ) : null}
        </div>
      </section>
    </section>
  );
}

export default AiControlCenterTab;
