/**
 * AI 연결 · 예산 라우팅 · 자동 진단 · 허용 목록 공용 UI 블록
 *
 * AdaptiveModePanel(원래 탭)과 AiControlCenterTab(🤖 AI 제어판 복제 탭)이
 * 같은 컴포넌트를 같은 공유 store(useAiControl)에 바인딩해 사용합니다.
 * → 한쪽에서 바꾸면 다른 쪽에 즉시 반영(단일 상태 소스, 중복 상태 없음).
 */
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  HardDrive,
  KeyRound,
  Loader2,
  Plug,
  Route,
  ShieldCheck,
  Sparkles,
  Unplug,
} from 'lucide-react';
import {
  ALLOWLIST_META,
  BLOCKED_ACTIONS,
  BUDGETS,
  CLOUD_PROVIDER_PRESETS,
  LOCAL_PROVIDER_PRESETS,
  PROVIDERS,
  SAFETY_GUARDRAILS,
  connectionStatusLabel,
  effectiveBudget,
  effectiveNoCap,
  isPaidProvider,
  jvmBounds,
  nocapBlockedByPaid,
  providerInfo,
  type AiControlActions,
  type AiControlState,
  type AiProviderId,
  type BudgetId,
} from './aiControlStore';

export interface SharedControlProps {
  state: AiControlState;
  actions: AiControlActions;
  idPrefix: string;
}

/** 실시간 연결 상태 알약: 미연결 / 로컬 LLM 연결됨 (키 불필요) / API 연결됨 */
export function ConnectionStatusPill({
  state,
  testId = 'connection-status-pill',
}: {
  state: AiControlState;
  testId?: string;
}) {
  const status = state.connectionStatus;
  const tone =
    status === 'disconnected'
      ? 'border-slate-300 bg-slate-50 text-slate-700'
      : 'border-emerald-300 bg-emerald-50 text-emerald-800';
  const dot = status === 'disconnected' ? 'bg-slate-400' : 'bg-emerald-500';
  return (
    <span
      data-testid={testId}
      data-status={status}
      role="status"
      aria-live="polite"
      className={`inline-flex min-h-[28px] max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold ${tone}`}
    >
      <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
      <span className="min-w-0 break-keep">{connectionStatusLabel(status)}</span>
    </span>
  );
}

/** 체크박스 행 — 터치 타겟 44px+ */
export function CheckRow({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  testId,
  tone = 'emerald',
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  testId?: string;
  tone?: 'emerald' | 'amber';
}) {
  const accent = tone === 'amber' ? 'accent-amber-600' : 'accent-emerald-700';
  return (
    <label
      data-touch-target="true"
      data-testid={testId}
      className={`flex min-h-[44px] items-start gap-2.5 rounded-lg border border-hairline bg-white px-3 py-2 text-left ${
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-slate-50/70'
      }`}
    >
      <input
        type="checkbox"
        className={`mt-1 h-5 w-5 shrink-0 ${accent}`}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="min-w-0">
        <span className="block break-keep text-[12.5px] font-bold text-slate-900">{label}</span>
        {description ? (
          <span className="mt-0.5 block break-words text-[11px] leading-relaxed text-slate-600">{description}</span>
        ) : null}
      </span>
    </label>
  );
}

/** API / 로컬 LLM 연동 빠른 연결 패널 (로컬 프리셋 · 클라우드 프리셋 · 연결 테스트/해제) */
export function AiConnectionPanel({ state, actions, idPrefix }: SharedControlProps) {
  if (!state.connectionPanelOpen) return null;
  const info = providerInfo(state.provider);
  const paidBlocked = nocapBlockedByPaid(state);
  const testing = state.connectionTestState === 'testing';
  const connected = state.connectionStatus !== 'disconnected';

  const testId = (suffix: string) => `${idPrefix}-${suffix}`;

  return (
    <section
      data-testid={testId('connection-panel')}
      aria-labelledby={`${idPrefix}-connection-panel-title`}
      className="min-w-0 rounded-xl border border-emerald-200/80 bg-emerald-50/35 p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3
          id={`${idPrefix}-connection-panel-title`}
          className="inline-flex min-w-0 items-center gap-1.5 text-[12.5px] font-bold text-slate-900"
        >
          <Plug className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          API / 로컬 LLM 연동
        </h3>
        <div className="flex flex-wrap items-center gap-1.5">
          <ConnectionStatusPill state={state} testId={testId('connection-panel-status')} />
          <button
            type="button"
            onClick={() => actions.setConnectionPanelOpen(false)}
            className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-hairline bg-white px-3 text-[11.5px] font-bold text-slate-700 hover:bg-slate-50"
            aria-label="연결 패널 닫기"
          >
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            접기
          </button>
        </div>
      </div>

      {/* 로컬 LLM 프리셋 */}
      <div className="mt-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <HardDrive className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          <span className="text-[11.5px] font-bold text-slate-800">로컬 LLM 프리셋</span>
          <span className="rounded-full border border-emerald-300 bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-800">
            API 키 불필요
          </span>
        </div>
        <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {LOCAL_PROVIDER_PRESETS.map((id) => {
            const p = providerInfo(id);
            const selected = state.provider === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={testId(`preset-${id}`)}
                aria-pressed={selected}
                onClick={() => actions.selectProviderPreset(id)}
                className={`flex min-h-[56px] min-w-0 flex-col items-start justify-center rounded-lg border px-3 py-2 text-left transition-colors ${
                  selected
                    ? 'border-emerald-400 bg-white ring-1 ring-emerald-300'
                    : 'border-hairline bg-white/80 hover:bg-white'
                }`}
              >
                <span className="break-words text-[12px] font-bold text-slate-900">{p.shortLabel}</span>
                <span className="break-all font-mono text-[10px] text-slate-500">{p.defaultBase}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 클라우드 API 프리셋 */}
      <div className="mt-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Cloud className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          <span className="text-[11.5px] font-bold text-slate-800">클라우드 API 프리셋</span>
          <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900">
            본인 API 키 · 저장 안 함
          </span>
        </div>
        <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CLOUD_PROVIDER_PRESETS.map((id) => {
            const p = providerInfo(id);
            const selected = state.provider === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={testId(`preset-${id}`)}
                aria-pressed={selected}
                onClick={() => actions.selectProviderPreset(id)}
                className={`flex min-h-[56px] min-w-0 flex-col items-start justify-center rounded-lg border px-2.5 py-2 text-left transition-colors ${
                  selected
                    ? 'border-emerald-400 bg-white ring-1 ring-emerald-300'
                    : 'border-hairline bg-white/80 hover:bg-white'
                }`}
              >
                <span className="break-words text-[12px] font-bold text-slate-900">{p.shortLabel}</span>
                <span className="break-all font-mono text-[10px] text-slate-500">{p.keyEnv}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 선택된 제공자 상세 */}
      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="min-w-0">
          <label htmlFor={testId('provider-select')} className="block text-[11px] font-semibold text-slate-600">
            제공자
          </label>
          <select
            id={testId('provider-select')}
            data-testid={testId('provider-select')}
            className="cf-select mt-1 min-h-[44px] w-full min-w-0 rounded-lg border border-hairline bg-white px-2.5 text-[12.5px] font-semibold text-slate-900"
            value={state.provider}
            onChange={(e) => actions.setProvider(e.target.value as AiProviderId)}
          >
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0">
          <label htmlFor={testId('model-input')} className="block text-[11px] font-semibold text-slate-600">
            모델 {state.provider !== 'auto' && info.local ? '(로컬은 자동 감지 가능)' : ''}
          </label>
          <input
            id={testId('model-input')}
            data-testid={testId('model-input')}
            type="text"
            autoComplete="off"
            spellCheck={false}
            className="mt-1 min-h-[44px] w-full min-w-0 rounded-lg border border-hairline bg-white px-2.5 font-mono text-[12px] text-slate-900"
            placeholder={info.defaultModel || (info.local ? '예: qwen2.5-coder:7b' : '모델 이름')}
            value={state.model}
            onChange={(e) => actions.setModel(e.target.value)}
          />
        </div>
        <div className="min-w-0 sm:col-span-2">
          <label htmlFor={testId('base-input')} className="block text-[11px] font-semibold text-slate-600">
            API 주소 {info.local ? '(로컬 루프백 — 키 불필요)' : ''}
          </label>
          <input
            id={testId('base-input')}
            data-testid={testId('base-input')}
            type="text"
            autoComplete="off"
            spellCheck={false}
            className="mt-1 min-h-[44px] w-full min-w-0 rounded-lg border border-hairline bg-white px-2.5 font-mono text-[12px] text-slate-900"
            placeholder={info.defaultBase || 'http://localhost:11434/v1'}
            value={state.baseUrl}
            onChange={(e) => actions.setBaseUrl(e.target.value)}
          />
        </div>
        {info.needsKey ? (
          <div className="min-w-0 sm:col-span-2">
            <label htmlFor={testId('api-key-input')} className="block text-[11px] font-semibold text-slate-600">
              API 키 ({info.keyEnv}) — 메모리에만 보관
            </label>
            <input
              id={testId('api-key-input')}
              data-testid={testId('api-key-input')}
              type="password"
              autoComplete="off"
              spellCheck={false}
              className="mt-1 min-h-[44px] w-full min-w-0 rounded-lg border border-hairline bg-white px-2.5 font-mono text-[12px] text-slate-900"
              placeholder="여기에만 입력 — 저장소·로그·프롬프트에 남지 않음"
              value={state.apiKey}
              onChange={(e) => actions.setApiKey(e.target.value)}
            />
          </div>
        ) : null}
      </div>

      <div className="mt-2.5 grid grid-cols-1 gap-2">
        <CheckRow
          testId={testId('nocap-toggle')}
          checked={effectiveNoCap(state)}
          disabled={paidBlocked}
          onChange={actions.setNoCap}
          label="no-cap — 출력 토큰 상한 생략 (Ollama·LM Studio·루프백 권장)"
          description={
            paidBlocked
              ? '유료 API 제공자가 선택되어 no-cap을 끕니다(출력 토큰 상한을 풀면 요금이 커질 수 있음).'
              : '로컬 LLM은 기본 no-cap: OpenAI 호환 요청에서 max_tokens를 생략하고, Ollama 네이티브는 num_predict=-1을 씁니다. 실제 한계는 모델 컨텍스트/VRAM입니다.'
          }
        />
      </div>

      <p className="mt-2 break-words rounded-lg bg-white/80 px-2.5 py-2 text-[11px] leading-relaxed text-slate-600">
        {info.note} 키는 <strong className="font-bold text-slate-800">메모리에만</strong> 두며 브라우저 저장소에
        저장하지 않고, 로그·AI 프롬프트·코드/저장소에 남기지 않습니다.
      </p>

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid={testId('btn-test')}
          disabled={testing}
          onClick={() => {
            void actions.testConnection();
          }}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-[12.5px] font-bold text-white shadow-primary transition-colors hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60 sm:flex-none"
        >
          {testing ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Plug className="h-4 w-4" aria-hidden="true" />
          )}
          {testing ? '확인 중…' : '연결 테스트'}
        </button>
        <button
          type="button"
          data-testid={testId('btn-disconnect')}
          onClick={actions.disconnectAi}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-hairline bg-white px-3.5 text-[12.5px] font-bold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 sm:flex-none"
        >
          <Unplug className="h-4 w-4" aria-hidden="true" />
          연결 해제
        </button>
      </div>

      {state.connectionTestMessage ? (
        <div
          data-testid={testId('connection-test-message')}
          role="status"
          aria-live="polite"
          className={`mt-2 flex items-start gap-2 rounded-lg border px-2.5 py-2 text-[11.5px] leading-relaxed ${
            state.connectionTestState === 'error'
              ? 'border-amber-300 bg-amber-50 text-amber-950'
              : state.connectionTestState === 'success'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-hairline bg-white text-slate-700'
          }`}
        >
          {state.connectionTestState === 'error' ? (
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
          )}
          <span className="min-w-0 break-words">{state.connectionTestMessage}</span>
        </div>
      ) : null}

      {connected ? (
        <p className="mt-2 break-words text-[11px] text-emerald-900">
          현재 연결: <strong className="font-bold">{connectionStatusLabel(state.connectionStatus)}</strong> ·{' '}
          {info.label}
          {state.model ? ` · ${state.model}` : ''}
        </p>
      ) : null}
    </section>
  );
}

/** 토큰 예산 · 경량/고급 라우팅 컨트롤 (AdaptiveModePanel + AI 제어판 공용) */
export function AiBudgetControls({ state, actions, idPrefix }: SharedControlProps) {
  const info = providerInfo(state.provider);
  const eff = effectiveBudget(state);
  const testId = (s: string) => `${idPrefix}-${s}`;
  return (
    <div className="min-w-0 space-y-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="min-w-0">
          <label htmlFor={testId('budget-select')} className="block text-[11px] font-semibold text-slate-600">
            토큰 예산 모드
          </label>
          <select
            id={testId('budget-select')}
            data-testid={testId('budget-select')}
            className="cf-select mt-1 min-h-[44px] w-full min-w-0 rounded-lg border border-hairline bg-white px-2.5 text-[12.5px] font-semibold text-slate-900"
            value={state.budget}
            onChange={(e) => actions.setBudget(e.target.value as BudgetId)}
          >
            {BUDGETS.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex min-h-[44px] min-w-0 flex-col justify-center rounded-lg border border-hairline bg-slate-50/70 px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-700">
          <span className="font-bold text-slate-900">실효 예산: {eff}</span>
          <span className="break-words">
            {state.budget === 'auto'
              ? '로컬 LLM이면 unlimited(no-cap), 유료 API면 medium으로 자동 선택합니다.'
              : 'low → high → adaptive → unlimited 순으로 상세도가 올라갑니다.'}
          </span>
        </div>
      </div>

      <CheckRow
        testId={testId('routing-toggle')}
        checked={state.routing.enabled}
        onChange={actions.setRoutingEnabled}
        label="경량/고급 모델 라우팅 (light · strong)"
        description="간단한 작업은 light 모델, 복합 오류 진단은 strong 모델로 나눠 보냅니다."
      />

      {state.routing.enabled ? (
        <div className="grid grid-cols-1 gap-2 rounded-lg border border-hairline bg-slate-50/60 p-2.5 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor={testId('light-provider')} className="block text-[11px] font-semibold text-slate-600">
              light 제공자
            </label>
            <select
              id={testId('light-provider')}
              data-testid={testId('light-provider')}
              className="cf-select mt-1 min-h-[44px] w-full min-w-0 rounded-lg border border-hairline bg-white px-2.5 text-[12px] font-semibold text-slate-900"
              value={state.routing.lightProvider}
              onChange={(e) => actions.setRouting({ lightProvider: e.target.value as AiProviderId })}
            >
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              autoComplete="off"
              spellCheck={false}
              aria-label="light 모델"
              data-testid={testId('light-model')}
              className="mt-1.5 min-h-[44px] w-full min-w-0 rounded-lg border border-hairline bg-white px-2.5 font-mono text-[11.5px] text-slate-900"
              placeholder={providerInfo(state.routing.lightProvider).defaultModel || 'light 모델'}
              value={state.routing.lightModel}
              onChange={(e) => actions.setRouting({ lightModel: e.target.value })}
            />
          </div>
          <div className="min-w-0">
            <label htmlFor={testId('strong-provider')} className="block text-[11px] font-semibold text-slate-600">
              strong 제공자
            </label>
            <select
              id={testId('strong-provider')}
              data-testid={testId('strong-provider')}
              className="cf-select mt-1 min-h-[44px] w-full min-w-0 rounded-lg border border-hairline bg-white px-2.5 text-[12px] font-semibold text-slate-900"
              value={state.routing.strongProvider}
              onChange={(e) => actions.setRouting({ strongProvider: e.target.value as AiProviderId })}
            >
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              autoComplete="off"
              spellCheck={false}
              aria-label="strong 모델"
              data-testid={testId('strong-model')}
              className="mt-1.5 min-h-[44px] w-full min-w-0 rounded-lg border border-hairline bg-white px-2.5 font-mono text-[11.5px] text-slate-900"
              placeholder={providerInfo(state.routing.strongProvider).defaultModel || 'strong 모델'}
              value={state.routing.strongModel}
              onChange={(e) => actions.setRouting({ strongModel: e.target.value })}
            />
          </div>
          {state.routing.enabled &&
          (isPaidProvider(state.routing.lightProvider) || isPaidProvider(state.routing.strongProvider)) ? (
            <p className="break-words text-[11px] text-amber-900 sm:col-span-2">
              라우팅에 유료 제공자가 포함되어 no-cap을 끕니다(요금 폭주 방지).
            </p>
          ) : null}
        </div>
      ) : null}

      <p className="break-words text-[11px] text-slate-500">
        현재 제공자: <strong className="font-semibold text-slate-700">{info.label}</strong>
        {info.local ? ' · 로컬 LLM은 API 키가 필요 없습니다.' : info.needsKey ? ` · ${info.keyEnv} 키 필요` : ''}
      </p>
    </div>
  );
}

/** AI 오류 자동 진단 토글 */
export function AiAutoDiagnoseRow({ state, actions, idPrefix }: SharedControlProps) {
  return (
    <CheckRow
      testId={`${idPrefix}-auto-diagnose`}
      checked={state.autoDiagnose}
      onChange={actions.setAutoDiagnose}
      label="AI 오류 자동 진단"
      description="서버가 꺼져 있거나 로그에 ERROR/Exception/OutOfMemory가 감지되면 연결된 AI로 원인과 해결 단계를 자동 진단합니다. 연결이 없으면 규칙 기반 안내만 보여 줍니다."
    />
  );
}

/** 안전 위임 허용 목록 미리보기 + 차단 행동 */
export function AllowlistPreview({
  state,
  testId = 'allowlist-preview',
}: {
  state: AiControlState;
  testId?: string;
}) {
  const [jvmLo, jvmHi] = jvmBounds(state.profile);
  return (
    <div data-testid={testId} className="min-w-0 space-y-2.5">
      <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {ALLOWLIST_META.map((item) => {
          const bounds = item.key === 'jvm_ram_mb' ? `${jvmLo} ~ ${jvmHi}MB (현재 프로필 기준)` : item.bounds;
          const value = state.plan?.changes?.[item.key];
          return (
            <li
              key={item.key}
              className="flex min-w-0 flex-col rounded-lg border border-hairline bg-white px-2.5 py-1.5"
            >
              <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                <code className="break-all font-mono text-[11px] font-bold text-emerald-800">{item.key}</code>
                <span className="break-keep text-[10.5px] font-semibold text-slate-500">{item.label}</span>
              </span>
              <span className="mt-0.5 break-words text-[10.5px] leading-relaxed text-slate-600">{bounds}</span>
              {value !== undefined ? (
                <span className="mt-0.5 break-all font-mono text-[10.5px] text-slate-900">
                  제안값: {typeof value === 'boolean' ? (value ? 'true' : 'false') : String(value)}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      <div className="rounded-lg border border-red-200 bg-red-50/60 px-2.5 py-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-red-900">
          <Ban className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          항상 차단 — 수동으로만 가능
        </div>
        <ul className="mt-1 flex flex-wrap gap-1.5">
          {BLOCKED_ACTIONS.map((label) => (
            <li
              key={label}
              className="rounded-md border border-red-200 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-red-800"
            >
              {label}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** 가드레일 요약 카드 (두 탭 공용) */
export function GuardrailsCard({ testId = 'guardrails' }: { testId?: string }) {
  return (
    <section
      data-testid={testId}
      aria-labelledby={`${testId}-title`}
      className="min-w-0 rounded-xl border border-emerald-200/80 bg-emerald-50/45 p-3 sm:p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <h3
          id={`${testId}-title`}
          className="inline-flex items-center gap-1.5 text-[12.5px] font-bold tracking-tight text-slate-900"
        >
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          하드 안전 가드레일 — 코드로 강제, 우회 불가
        </h3>
        <span className="rounded-full border border-emerald-300 bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-800">
          dry-run 기본 · 백업 자동 · 1-click 롤백
        </span>
      </div>
      <ul className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {SAFETY_GUARDRAILS.map((line) => (
          <li
            key={line}
            className="flex min-w-0 items-start gap-1.5 rounded-lg border border-hairline bg-white px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-700"
          >
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
            <span className="min-w-0 break-words">{line}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** AI 연결 버튼(상태 알약 포함) — AI 제어판 상단 / AdaptiveModePanel 공용 */
export function ConnectionToggleButton({
  state,
  actions,
  idPrefix,
  prominent = false,
}: SharedControlProps & { prominent?: boolean }) {
  const open = state.connectionPanelOpen;
  return (
    <button
      type="button"
      data-testid={`${idPrefix}-connection-toggle`}
      aria-expanded={open}
      onClick={() => actions.setConnectionPanelOpen(!open)}
      className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3.5 text-[12.5px] font-bold transition-colors ${
        prominent
          ? 'border-emerald-600 bg-emerald-700 text-white shadow-primary hover:bg-emerald-800'
          : 'border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50'
      }`}
    >
      <Sparkles className="h-4 w-4" aria-hidden="true" />
      {open ? '연결 패널 접기' : 'API / 로컬 LLM 연동'}
      {!open ? <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />}
    </button>
  );
}

/** 예산·라우팅 요약 한 줄 (AI 제어판 상태 스트립용) */
export function BudgetPill({ state }: { state: AiControlState }) {
  return (
    <span className="inline-flex min-h-[28px] items-center gap-1 rounded-full border border-hairline bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700">
      <Route className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
      예산 {state.budget} → {effectiveBudget(state)}
    </span>
  );
}

/** 키 입력 상태 아이콘 (장식용) */
export function KeyStatusIcon({ hasKey }: { hasKey: boolean }) {
  return hasKey ? (
    <KeyRound className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
  ) : (
    <KeyRound className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
  );
}
