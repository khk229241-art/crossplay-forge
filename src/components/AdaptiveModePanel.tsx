/**
 * AdaptiveModePanel — 3단계 스마트 적응형 자동 조절 패널 (원래 탭용 · CrossPlay Forge UI 스타일)
 *
 * - 상태는 모두 `useAiControl()` 공유 store 에 바인딩됩니다.
 *   → `🤖 AI 제어판`(AiControlCenterTab)의 복제된 컨트롤과 같은 상태를 즉시 공유합니다.
 * - 드라이런 미리보기(기본) → 한국어 diff 요약(무엇을·왜) → 적용(백업 자동) → 1-click 롤백.
 * - AI 위임 모드는 명시적 옵트인 체크 전까지 미리보기/적용이 비활성화됩니다.
 * - 외부 서버 브리지와 연동할 때는 onRequestPreview / onRequestApply / onRequestRollback 콜백을 넘기세요.
 *   (콜백이 없으면 브라우저의 동기 규칙 미리보기와 시뮬레이션 백업 ID를 사용합니다.)
 */
import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronRight,
  Eye,
  Gauge,
  Lock,
  MemoryStick,
  Play,
  RotateCcw,
  Server,
  ShieldCheck,
  Sparkles,
  Wifi,
} from 'lucide-react';
import {
  MODE_INFO,
  connectionStatusLabel,
  effectiveNoCap,
  providerInfo,
  useAiControl,
  type AdaptiveMode,
  type AdaptivePlan,
  type AdaptiveProfile,
  type AiControlState,
} from './aiControlStore';
import {
  AiAutoDiagnoseRow,
  AiBudgetControls,
  AiConnectionPanel,
  CheckRow,
  ConnectionStatusPill,
  ConnectionToggleButton,
  GuardrailsCard,
} from './AiConnectionPanel';
import { AdaptiveWarningsSection, CollapsePanel, DetailToggle } from './AdaptiveWarningsSection';
import type { AiFixRunner } from './aiControlStore';

export interface AdaptiveModePanelProps {
  className?: string;
  /** 서버(파이썬 adaptive_tuner.py 브리지)에 미리보기를 요청하고 계획을 돌려받는 콜백 */
  onRequestPreview?: (ctx: { state: AiControlState }) => Promise<AdaptivePlan | null | undefined> | AdaptivePlan | null | undefined;
  /** 서버에 적용을 요청하는 콜백. 반환된 backupId 로 1-click 롤백을 연결합니다. */
  onRequestApply?: (
    plan: AdaptivePlan,
    ctx: { state: AiControlState },
  ) => Promise<{ backupId?: string; message?: string } | null | undefined> | { backupId?: string; message?: string } | null | undefined;
  onRequestRollback?: (backupId: string | null) => Promise<void> | void;
  /** 🤖 AI로 모든 오류 자동 수정 시 서버 브리지 AI 제안 콜백(선택 · 실패 시 규칙 엔진 폴백) */
  onRequestAiFix?: AiFixRunner;
  /** true 면 상단 히어로 타이틀을 숨겨 다른 탭 안에 끼워 넣기 좋게 합니다. */
  embedded?: boolean;
}

const RAM_OPTIONS = [2, 4, 8, 12, 16, 32];
const CPU_OPTIONS = [2, 4, 6, 8, 16];
const PLUGIN_OPTIONS: Array<{ id: string; label: string; match: string }> = [
  { id: 'geyser', label: 'Geyser-Spigot', match: 'Geyser' },
  { id: 'floodgate', label: 'Floodgate', match: 'Floodgate' },
  { id: 'tab', label: 'TAB', match: 'TAB' },
  { id: 'spark', label: 'Spark', match: 'Spark' },
  { id: 'chunky', label: 'Chunky', match: 'Chunky' },
];

function hasPlugin(profile: AdaptiveProfile, match: string): boolean {
  return profile.plugins.some((p) => p.toLowerCase().includes(match.toLowerCase()));
}

export function AdaptiveModePanel({
  className = '',
  onRequestPreview,
  onRequestApply,
  onRequestRollback,
  onRequestAiFix,
  embedded = false,
}: AdaptiveModePanelProps) {
  const { state, actions } = useAiControl();
  const [previewing, setPreviewing] = useState(false);
  const [applying, setApplying] = useState(false);
  const previewRef = useRef<HTMLElement | null>(null);
  const [previewHighlight, setPreviewHighlight] = useState(false);
  // 점진적 공개 — 자세한 설명/가드레일/예산 설정은 기본 접힘(사용자가 토글을 누를 때만 펼침)
  const [openDetails, setOpenDetails] = useState(false);
  const [openPlanDetails, setOpenPlanDetails] = useState(false);

  /** '미리보기 (드라이런)' 를 누른 직후 계획 미리보기로 부드럽게 스크롤 + 잠깐 강조 링 */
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
  const mode = state.mode;
  const modeInfo = MODE_INFO[mode];
  const needsOptIn = mode === 'ai_delegate' && !state.optInAiDelegate;
  const plan = state.plan;
  const canApply = Boolean(plan) && !state.previewStale && !needsOptIn && !applying;
  const profile = state.profile;

  const profileSummary = useMemo(() => {
    const mix = profile.clientMix === 'java_bedrock' ? 'Java+Bedrock' : 'Java 전용';
    const plat = profile.platform === 'oracle_vm' ? 'Oracle VM' : 'PC';
    return `${profile.totalRamGb}GB RAM · ${profile.cpuCores}코어 · 예상 ${profile.expectedPlayers}명 · Paper ${profile.paperVersion} · ${mix} · ${plat}`;
  }, [profile]);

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

  const togglePlugin = (match: string) => {
    const exists = hasPlugin(profile, match);
    const next = exists
      ? profile.plugins.filter((p) => !p.toLowerCase().includes(match.toLowerCase()))
      : [...profile.plugins, match];
    actions.setProfile({ plugins: next });
  };

  return (
    <section
      data-testid="adaptive-mode-panel"
      className={`min-w-0 space-y-3.5 ${className}`}
      aria-label="스마트 적응형 자동 조절"
    >
      {/* ── 히어로 ─────────────────────────────────────────── */}
      {!embedded ? (
        <header className="min-w-0 rounded-2xl border border-hairline bg-white/90 p-4 shadow-card backdrop-blur-sm sm:p-5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              adaptive_tuner v1.0.0 · 3단계 스마트 적응형
            </span>
            <ConnectionStatusPill state={state} testId="adaptive-header-status" />
          </div>
          <h1 className="mt-2.5 font-display text-xl font-bold tracking-[-0.025em] text-slate-900 sm:text-2xl">
            스마트 적응형 자동 조절
          </h1>
          <p className="mt-1.5 break-keep text-[12.5px] leading-relaxed text-slate-700 sm:text-[13.5px]">
            RAM·CPU·인원·Paper 버전으로 JVM 힙·시야 거리·Geyser{' '}
            <code className="font-mono text-[11.5px]">nethernet</code>·19132 TCP+UDP를 안전하게 계산합니다. AI는{' '}
            <strong className="font-semibold text-slate-900">선택</strong>입니다.
          </p>
        </header>
      ) : null}

      {/* ── 1. 모드 선택 ───────────────────────────────────── */}
      <div
        data-testid="mode-selector"
        role="radiogroup"
        aria-label="적응형 모드 선택 — 규칙 / 규칙+AI 보조 / AI 위임"
        className="grid grid-cols-1 gap-2 sm:grid-cols-3"
      >
        {(Object.keys(MODE_INFO) as AdaptiveMode[]).map((id) => {
          const m = MODE_INFO[id];
          const selected = mode === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={selected}
              data-testid={`mode-${id}`}
              onClick={() => actions.setMode(id)}
              className={`flex min-h-[76px] min-w-0 items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                selected
                  ? 'border-emerald-400 bg-emerald-50/70 ring-1 ring-emerald-300'
                  : 'border-hairline bg-white hover:bg-slate-50/80'
              }`}
            >
              <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white text-base shadow-sm ring-1 ring-hairline" aria-hidden="true">
                {m.icon}
              </span>
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className={`text-[12.5px] font-bold ${selected ? 'text-emerald-900' : 'text-slate-900'}`}>
                    {m.label}
                  </span>
                  {selected ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                  )}
                </span>
                <span className="mt-0.5 block break-keep text-[10.5px] font-semibold text-emerald-800">
                  {m.tag}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* ── 2. AI 연결 상태 (간단히) ─────────────────────────── */}
      <section className="min-w-0 rounded-xl border border-hairline bg-white p-3 shadow-card sm:p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <Wifi className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
            <h2 className="text-[12.5px] font-bold text-slate-900">AI 연결 (선택)</h2>
            <ConnectionStatusPill state={state} testId="adaptive-ai-status" />
          </div>
          <ConnectionToggleButton state={state} actions={actions} idPrefix="adaptive" />
        </div>
        <p className="mt-1.5 break-words text-[11.5px] leading-relaxed text-slate-600">
          {state.connectionStatus === 'local_connected'
            ? `로컬 LLM 연결됨 — ${info.label}${state.model ? ` · ${state.model}` : ''} · API 키 불필요`
            : state.connectionStatus === 'api_connected'
              ? `${info.label} API 연결됨${state.model ? ` · ${state.model}` : ''} · 키는 메모리에만 보관`
              : 'AI 미연결 — 규칙(rule) 엔진만으로도 모든 기능이 동작합니다.'}
        </p>
        <div className="mt-2">
          <AiConnectionPanel state={state} actions={actions} idPrefix="adaptive" />
        </div>

        {mode === 'ai_delegate' ? (
          <div
            data-testid="delegate-opt-in-box"
            className="mt-2.5 rounded-xl border border-amber-300/80 bg-amber-50/70 p-2.5"
          >
            <div className="flex items-start gap-2 text-[11.5px] leading-relaxed text-amber-950">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
              <span className="min-w-0 break-keep">
                <strong className="font-bold">AI 위임 모드 · 명시적 옵트인 필요</strong> — 허용 목록 안의 튜닝 키만
                제안·적용하며 방화벽·Defender·삭제·결제/VM·비밀값은 코드로 차단됩니다.
              </span>
            </div>
            <div className="mt-2">
              <CheckRow
                testId="opt-in-delegate"
                tone="amber"
                checked={state.optInAiDelegate}
                onChange={actions.setOptInAiDelegate}
                label="AI 위임 동의 — 허용 목록 안의 값을 AI가 제안·적용하는 것에 동의합니다"
                description="적용 전 타임스탬프 백업이 자동 생성되고, 1-click 롤백으로 되돌릴 수 있습니다."
              />
            </div>
          </div>
        ) : null}
      </section>

      {/* ── 자세한 설명 보기 / 접기 (기본 접힘) ───────────────── */}
      <div className="min-w-0">
        <DetailToggle
          testId="adaptive-detail-toggle"
          open={openDetails}
          onToggle={() => setOpenDetails((v) => !v)}
        />
        <CollapsePanel id="adaptive-detail-toggle-panel" open={openDetails}>
          <div className="mt-2.5 space-y-3">
            <div
              data-testid="mode-description"
              className="flex items-start gap-2 rounded-xl border border-hairline bg-slate-50/70 px-3 py-2.5 text-[12px] leading-relaxed text-slate-700"
            >
              {mode === 'rule' ? (
                <Gauge className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              ) : mode === 'hybrid' ? (
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              ) : (
                <Bot className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              )}
              <div className="min-w-0 break-keep">
                <strong className="font-bold text-slate-900">{modeInfo.label}</strong> — {modeInfo.desc}
              </div>
            </div>

            <section className="min-w-0 rounded-xl border border-hairline bg-white p-3 shadow-card sm:p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <h3 className="text-[11.5px] font-bold text-slate-800">토큰 예산 · 라우팅 · 자동 진단</h3>
                <span className="rounded-full border border-hairline bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                  🤖 AI 제어판과 같은 상태 공유
                </span>
              </div>
              <div className="mt-2 space-y-2">
                <AiBudgetControls state={state} actions={actions} idPrefix="adaptive" />
                <AiAutoDiagnoseRow state={state} actions={actions} idPrefix="adaptive" />
              </div>
            </section>

            <GuardrailsCard testId="guardrails" />

            <p className="break-words px-1 text-[10.5px] leading-relaxed text-slate-500">
              규칙 엔진 공식·하드 범위·허용 목록은 <code className="font-mono">server-pack/tools/adaptive_tuner.py</code> 가
              최종 권위입니다. 이 화면의 브라우저 미리보기는 즉시 확인용이며, 실제 파일 변경은 서버 브리지가 백업과 함께
              수행합니다. {connectionStatusLabel(state.connectionStatus)} 상태 · {info.label}
            </p>
          </div>
        </CollapsePanel>
      </div>

      {/* ── 3. 서버 환경 (규칙 엔진 입력) ─────────────────────── */}
      <section className="min-w-0 rounded-xl border border-hairline bg-white p-3 shadow-card sm:p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <h2 className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-slate-900">
            <Server className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            서버 환경 (규칙 엔진 입력)
          </h2>
          <span className="break-keep rounded-full border border-hairline bg-slate-50 px-2 py-0.5 font-mono text-[10px] text-slate-600">
            {profileSummary}
          </span>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <div className="min-w-0">
            <label htmlFor="adaptive-ram" className="block text-[11px] font-semibold text-slate-600">
              전체 RAM
            </label>
            <select
              id="adaptive-ram"
              data-testid="profile-ram"
              className="cf-select mt-1 min-h-[44px] w-full min-w-0 rounded-lg border border-hairline bg-white px-2.5 text-[12.5px] font-semibold text-slate-900"
              value={profile.totalRamGb}
              onChange={(e) => actions.setProfile({ totalRamGb: Number(e.target.value) })}
            >
              {RAM_OPTIONS.map((gb) => (
                <option key={gb} value={gb}>
                  {gb} GB
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="adaptive-cores" className="block text-[11px] font-semibold text-slate-600">
              CPU 코어
            </label>
            <select
              id="adaptive-cores"
              data-testid="profile-cores"
              className="cf-select mt-1 min-h-[44px] w-full min-w-0 rounded-lg border border-hairline bg-white px-2.5 text-[12.5px] font-semibold text-slate-900"
              value={profile.cpuCores}
              onChange={(e) => actions.setProfile({ cpuCores: Number(e.target.value) })}
            >
              {CPU_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n} 코어
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="adaptive-players" className="block text-[11px] font-semibold text-slate-600">
              예상 동시 접속 인원
            </label>
            <input
              id="adaptive-players"
              data-testid="profile-players"
              type="number"
              min={0}
              max={500}
              inputMode="numeric"
              className="mt-1 min-h-[44px] w-full min-w-0 rounded-lg border border-hairline bg-white px-2.5 text-[12.5px] font-semibold tabular-nums text-slate-900"
              value={profile.expectedPlayers}
              onChange={(e) => actions.setProfile({ expectedPlayers: Math.max(0, Number(e.target.value) || 0) })}
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="adaptive-paper" className="block text-[11px] font-semibold text-slate-600">
              Paper 버전
            </label>
            <input
              id="adaptive-paper"
              data-testid="profile-paper"
              type="text"
              autoComplete="off"
              spellCheck={false}
              className="mt-1 min-h-[44px] w-full min-w-0 rounded-lg border border-hairline bg-white px-2.5 font-mono text-[12px] text-slate-900"
              value={profile.paperVersion}
              onChange={(e) => actions.setProfile({ paperVersion: e.target.value })}
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="adaptive-mix" className="block text-[11px] font-semibold text-slate-600">
              클라이언트 구성
            </label>
            <select
              id="adaptive-mix"
              data-testid="profile-client-mix"
              className="cf-select mt-1 min-h-[44px] w-full min-w-0 rounded-lg border border-hairline bg-white px-2.5 text-[12px] font-semibold text-slate-900"
              value={profile.clientMix}
              onChange={(e) => actions.setProfile({ clientMix: e.target.value as AdaptiveProfile['clientMix'] })}
            >
              <option value="java_bedrock">Java + Bedrock</option>
              <option value="java">Java 전용</option>
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="adaptive-platform" className="block text-[11px] font-semibold text-slate-600">
              실행 환경
            </label>
            <select
              id="adaptive-platform"
              data-testid="profile-platform"
              className="cf-select mt-1 min-h-[44px] w-full min-w-0 rounded-lg border border-hairline bg-white px-2.5 text-[12px] font-semibold text-slate-900"
              value={profile.platform}
              onChange={(e) => actions.setProfile({ platform: e.target.value as AdaptiveProfile['platform'] })}
            >
              <option value="pc">내 PC (Windows)</option>
              <option value="oracle_vm">Oracle VM (Linux)</option>
            </select>
          </div>
        </div>

        <div className="mt-2.5">
          <div className="text-[11px] font-semibold text-slate-600">플러그인 구성</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {PLUGIN_OPTIONS.map((p) => {
              const active = hasPlugin(profile, p.match);
              return (
                <button
                  key={p.id}
                  type="button"
                  data-testid={`plugin-${p.id}`}
                  aria-pressed={active}
                  onClick={() => togglePlugin(p.match)}
                  className={`inline-flex min-h-[44px] items-center gap-1 rounded-lg border px-3 text-[11.5px] font-bold transition-colors ${
                    active
                      ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
                      : 'border-hairline bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {active ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── 4. 미리보기 · 적용 · 롤백 ─────────────────────────── */}
      <section className="min-w-0 rounded-xl border border-hairline bg-white p-3 shadow-card sm:p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="btn-preview"
            disabled={previewing || needsOptIn}
            onClick={() => {
              void handlePreview();
            }}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-[12.5px] font-bold text-white shadow-primary transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-55 sm:flex-none"
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            {previewing ? '미리보기 중…' : '미리보기 (드라이런)'}
          </button>
          <button
            type="button"
            data-testid="btn-apply"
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
            data-testid="btn-rollback"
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
          <p data-testid="opt-in-hint" className="mt-2 break-keep text-[11px] font-semibold text-amber-900">
            🔒 AI 위임 모드는 명시적 옵트인 — 위의 <strong className="font-bold">AI 위임 동의</strong> 체크 후 미리보기/적용할 수 있습니다.
          </p>
        ) : null}
        {state.previewStale && state.plan ? (
          <p data-testid="stale-hint" className="mt-2 break-keep text-[11px] font-semibold text-amber-900">
            설정이 바뀌었습니다 — 다시 미리보기를 실행한 뒤 적용하세요.
          </p>
        ) : null}

        <div
          data-testid="action-message"
          role="status"
          aria-live="polite"
          className={`mt-2 rounded-lg border px-2.5 py-2 text-[11.5px] leading-relaxed ${
            state.lastActionMessage
              ? 'border-emerald-200 bg-emerald-50/60 text-emerald-900'
              : 'border-hairline bg-slate-50/60 text-slate-600'
          }`}
        >
          {state.lastActionMessage || '미리보기는 드라이런입니다 — 파일을 바꾸지 않고 무엇을·왜 바꾸는지 먼저 확인합니다.'}
          {state.lastBackupId ? (
            <span className="mt-1 block break-all font-mono text-[10.5px] text-slate-700">
              마지막 백업: {state.lastBackupId}
            </span>
          ) : null}
        </div>
      </section>

      {/* ── 5. 계획 미리보기 ─────────────────────────────────── */}
      {plan ? (
        <section
          ref={previewRef}
          data-testid="preview-result"
          data-highlighted={previewHighlight ? 'true' : 'false'}
          className={`min-w-0 space-y-2.5 rounded-xl border border-hairline bg-white p-3 shadow-card transition-shadow duration-300 sm:p-3.5 ${
            previewHighlight ? 'ring-2 ring-emerald-400 ring-offset-2' : ''
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <h2 className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-slate-900">
              <Eye className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              계획 미리보기
            </h2>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                모드 {plan.mode} → 실효 {plan.mode_effective}
              </span>
              {plan.local_preview ? (
                <span className="rounded-full border border-hairline bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                  브라우저 규칙 미리보기 · 서버가 최종 검증
                </span>
              ) : null}
            </div>
          </div>

          {plan.profile_summary ? (
            <p className="break-keep rounded-lg bg-slate-50/70 px-2.5 py-1.5 font-mono text-[10.5px] text-slate-600">
              {plan.profile_summary}
            </p>
          ) : null}

          {plan.fallback?.used ? (
            <p
              data-testid="preview-fallback"
              className="flex items-start gap-2 rounded-lg border border-amber-300/80 bg-amber-50/80 px-2.5 py-2 text-[11.5px] leading-relaxed text-amber-950"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
              <span className="min-w-0 break-words">
                <strong className="font-bold">규칙 모드 폴백:</strong> {plan.fallback.reason}
              </span>
            </p>
          ) : null}

          <p
            data-testid="preview-change-count"
            className="break-keep rounded-lg border border-emerald-200/80 bg-emerald-50/50 px-2.5 py-2 text-[11.5px] font-semibold text-emerald-900"
          >
            변경 {plan.diff_summary.length}건 · 경고 {plan.conflicts.length + plan.warnings.length}건 — 아래 경고는
            1-tap으로 바로 고칠 수 있어요.
          </p>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div
              data-testid="preview-network"
              className="min-w-0 rounded-lg border border-emerald-200/80 bg-emerald-50/40 px-2.5 py-2"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-900">
                <Wifi className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                네트워크 고정값
              </div>
              <p className="mt-1 break-words font-mono text-[11px] leading-relaxed text-slate-800">
                Java {plan.network?.java_port ?? 25565} TCP · Bedrock {plan.network?.bedrock_port ?? 19132}{' '}
                {plan.network?.bedrock_protocols ?? 'TCP+UDP'}
                <br />
                Geyser transport: {plan.network?.geyser_transport ?? 'nethernet'}
              </p>
            </div>
            <div
              data-testid="preview-jvm"
              className="min-w-0 rounded-lg border border-hairline bg-terminal px-2.5 py-2 text-slate-100"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
                <MemoryStick className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                JVM 힙 (OS 여유분 유지)
              </div>
              <p className="mt-1 break-all font-mono text-[11px] leading-relaxed">
                -Xms{plan.jvm?.xms_mb}M -Xmx{plan.jvm?.xmx_mb}M
                {plan.jvm?.bounds ? ` · 안전 상한 ${plan.jvm.bounds.max}MB` : ''}
              </p>
            </div>
          </div>

          <AdaptiveWarningsSection idPrefix="preview" onRequestAiFix={onRequestAiFix} />

          <div className="min-w-0">
            <DetailToggle
              testId="preview-detail-toggle"
              open={openPlanDetails}
              onToggle={() => setOpenPlanDetails((v) => !v)}
            />
            <CollapsePanel id="preview-detail-toggle-panel" open={openPlanDetails}>
              <div className="mt-2.5 space-y-2.5">
              <div>
                <h3 className="text-[11.5px] font-bold text-slate-800">변경 요약 — 무엇을·왜</h3>
                <ul data-testid="preview-diff" className="mt-1.5 space-y-1.5">
                  {plan.diff_summary.length > 0 ? (
                    plan.diff_summary.map((line) => (
                      <li
                        key={line}
                        className="break-words rounded-lg border border-hairline bg-slate-50/60 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-slate-800"
                      >
                        {line}
                      </li>
                    ))
                  ) : (
                    <li className="rounded-lg border border-hairline bg-slate-50/60 px-2.5 py-1.5 text-[11.5px] text-slate-600">
                      현재 값이 이미 권장값과 같습니다 — 변경할 항목이 없습니다.
                    </li>
                  )}
                </ul>
              </div>

          {plan.recommendations.length > 0 ? (
            <ul data-testid="preview-recommendations" className="space-y-1 rounded-lg border border-hairline bg-slate-50/60 p-2.5">
              {plan.recommendations.map((line) => (
                <li key={line} className="flex items-start gap-1.5 break-words text-[11.5px] leading-relaxed text-slate-700">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                  <span className="min-w-0">{line}</span>
                </li>
              ))}
            </ul>
          ) : null}
              </div>
            </CollapsePanel>
          </div>

          {plan.ai?.used ? (
            <div data-testid="preview-ai" className="rounded-lg border border-emerald-200/80 bg-emerald-50/40 px-2.5 py-2 text-[11.5px] leading-relaxed text-slate-800">
              <div className="font-bold text-emerald-900">
                AI {plan.mode_effective === 'ai_delegate' ? '위임' : '보조'} · {plan.ai.provider}
                {plan.ai.model ? ` · ${plan.ai.model}` : ''} · no-cap {plan.ai.no_cap ? 'on' : 'off'}
              </div>
              {plan.ai.diagnosis ? <p className="mt-1 break-words">진단: {plan.ai.diagnosis}</p> : null}
              {plan.ai.rationale ? <p className="mt-1 break-words">이유: {plan.ai.rationale}</p> : null}
              {plan.delegation?.accepted && plan.delegation.applied_keys?.length ? (
                <p className="mt-1 break-all font-mono text-[10.5px] text-emerald-900">
                  적용 키: {plan.delegation.applied_keys.join(', ')}
                </p>
              ) : null}
              {plan.ai.rejected_suggestions && plan.ai.rejected_suggestions.length > 0 ? (
                <p className="mt-1 break-words text-amber-900">
                  거부된 AI 제안 {plan.ai.rejected_suggestions.length}건:{' '}
                  {plan.ai.rejected_suggestions.map((r) => r.key).join(', ')}
                </p>
              ) : null}
            </div>
          ) : null}

          {plan.validation && !plan.validation.ok ? (
            <ul data-testid="preview-validation-errors" className="space-y-1 rounded-lg border border-red-200 bg-red-50/70 p-2.5">
              {(plan.validation.errors || []).map((err) => (
                <li key={`${err.key}-${err.code}-${err.message}`} className="break-words text-[11px] text-red-900">
                  <code className="font-mono font-bold">{err.key}</code> [{err.code}] {err.message}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

    </section>
  );
}

export default AdaptiveModePanel;
