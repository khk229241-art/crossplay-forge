import { useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileText,
  ListChecks,
  ShieldCheck,
  Sparkles,
  Terminal,
  WifiOff,
} from 'lucide-react';
import { copyTextToClipboard } from '../utils/clipboard';
import { ModPrecheckSummaryNote } from './ModPrecheckSummaryNote';
import {
  AUTO_SERVER_GUIDE_HTML_URL,
  COMPARE_DIAGRAM_URL,
  GUIDE_1ST_URL,
  GUIDE_BY_TOPIC_URL,
  PC_EXTRAS_ZIP_FILE,
  PC_EXTRAS_ZIP_URL,
  PLUGIN_GUIDE_URL,
  PLUGIN_JAR_FILE,
  PLUGIN_JAR_URL,
  PLUGIN_SOURCE_ZIP_URL,
  QUICKSTART_HTML_LABEL,
  QUICKSTART_HTML_NOTE,
  QUICKSTART_HTML_URL,
  RELEASE_TAG,
  RELEASE_URL,
  TOPIC_GUIDE_HTML_URL,
} from '../utils/releaseInfo';

type EnvKind = 'pc' | 'plugin';
type ProviderId = 'auto' | 'claude' | 'gemini' | 'deepseek' | 'openai' | 'ollama' | 'lmstudio';
type ModeId = 'full' | 'rp-mapping' | 'paper-plugin' | 'bedrock-addon' | 'geyser-extension';
type BudgetId = 'auto' | 'low' | 'medium' | 'high' | 'adaptive' | 'unlimited';

const PROVIDERS: Array<{ id: ProviderId; label: string; defaultModel: string; keyEnv: string; local?: boolean }> = [
  { id: 'auto', label: 'auto (자동 선택)', defaultModel: '', keyEnv: '' },
  { id: 'ollama', label: 'Ollama (로컬 LLM)', defaultModel: '', keyEnv: '', local: true },
  { id: 'lmstudio', label: 'LM Studio (로컬 LLM)', defaultModel: '', keyEnv: '', local: true },
  { id: 'claude', label: 'Claude (Anthropic)', defaultModel: 'claude-sonnet-4-5', keyEnv: 'ANTHROPIC_API_KEY' },
  { id: 'gemini', label: 'Gemini (Google)', defaultModel: 'gemini-2.5-flash', keyEnv: 'GEMINI_API_KEY' },
  { id: 'deepseek', label: 'DeepSeek', defaultModel: 'deepseek-chat', keyEnv: 'DEEPSEEK_API_KEY' },
  { id: 'openai', label: 'OpenAI', defaultModel: 'gpt-4o-mini', keyEnv: 'OPENAI_API_KEY' },
];

const MODES: Array<{ id: ModeId; label: string; chunks: string; desc: string }> = [
  { id: 'full', label: '전체 통합', chunks: 'A·B·C·D·E', desc: '리소스팩+매핑 · Bedrock JS · Paper 플러그인 · Geyser Extension 모두' },
  { id: 'rp-mapping', label: '리소스팩+매핑만', chunks: 'A·B', desc: 'rp/rp_manifest.json · geyser/geyser_custom_mappings.json' },
  { id: 'paper-plugin', label: 'Paper 플러그인 초안', chunks: 'D', desc: 'paper_bridge/plugin.yml · BridgePlugin.java' },
  { id: 'bedrock-addon', label: 'Bedrock JS 애드온', chunks: 'C', desc: 'bp/manifest.json · bp/scripts/main.js' },
  { id: 'geyser-extension', label: 'Geyser Extension', chunks: 'E', desc: 'geyser_ext/extension.yml · *BridgeExtension.java (비-바닐라 아이템 등록)' },
];

const BUDGETS: Array<{ id: BudgetId; label: string }> = [
  { id: 'auto', label: 'auto (로컬 LLM=unlimited, 유료 API=medium)' },
  { id: 'low', label: 'low (절약)' },
  { id: 'medium', label: 'medium (균형)' },
  { id: 'high', label: 'high (정밀)' },
  { id: 'adaptive', label: 'adaptive (실패 시 격상)' },
  { id: 'unlimited', label: 'unlimited (최대 상세)' },
];

const DEFAULT_MODEL_BY_PROVIDER: Record<ProviderId, string> = {
  auto: '',
  claude: 'claude-sonnet-4-5',
  gemini: 'gemini-2.5-flash',
  deepseek: 'deepseek-chat',
  openai: 'gpt-4o-mini',
  ollama: '',
  lmstudio: '',
};

function CopyButton({ text, testId }: { text: string; testId?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const onCopy = async () => {
    const ok = await copyTextToClipboard(text);
    setState(ok ? 'copied' : 'failed');
    window.setTimeout(() => setState('idle'), 2000);
  };
  return (
    <button
      type="button"
      onClick={onCopy}
      data-testid={testId}
      aria-label="명령어 복사"
      className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 shadow-[0_1px_0_rgba(15,23,42,0.04)] transition-colors hover:bg-emerald-50 active:translate-y-px"
    >
      {state === 'copied' ? (
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {state === 'copied' ? '복사됨' : state === 'failed' ? '복사 실패' : '복사'}
    </button>
  );
}

function CodeBlock({ text, label, testId, copyTestId }: { text: string; label?: string; testId?: string; copyTestId?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-hairline bg-terminal p-3 shadow-terminal">
      {label && (
        <div className="mb-1.5 font-mono text-[11px] uppercase tracking-wider text-emerald-300/80">{label}</div>
      )}
      <div className="flex items-start gap-2">
        <pre
          data-testid={testId}
          className="cf-code-scroll min-w-0 flex-1 overflow-x-auto whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-slate-100 sm:text-[13px]"
        >
          {text}
        </pre>
        <CopyButton text={text} testId={copyTestId} />
      </div>
    </div>
  );
}

const PAID_PROVIDERS: ReadonlySet<ProviderId> = new Set(['claude', 'gemini', 'deepseek', 'openai']);
const isPaidProvider = (id: ProviderId) => PAID_PROVIDERS.has(id);

/**
 * 모델 이름 정리 — bash · PowerShell · cmd 어느 셸에 붙여넣어도 안전하도록
 * 셸 메타문자(" ' ` $ % ! \ ; | & < > ( ) { } 등)와 제어문자를 제거한다.
 * 모델 ID 에 실제로 쓰는 문자(영문·숫자 · . _ : / @ + - · 공백)만 남긴다.
 * (큰따옴표 안에서도 PowerShell 은 $(...) 를 실행하고 cmd 는 %VAR% 를 확장하므로,
 *  백슬래시 이스케이프(bash 전용)로는 Windows 셸을 막을 수 없어 화이트리스트로 정리한다.)
 */
const SHELL_UNSAFE_MODEL_CHARS_RE = /[^A-Za-z0-9._:/@+\- ]/g;
function sanitizeModelName(raw: string): { value: string; changed: boolean } {
  const normalized = raw.trim().replace(/\s+/g, ' ');
  const value = normalized.replace(SHELL_UNSAFE_MODEL_CHARS_RE, '').replace(/\s+/g, ' ').trim();
  return { value, changed: value !== normalized };
}

/** sanitizeModelName 을 거친 값 전용 — 공백이 있을 때만 큰따옴표로 감싼다(따옴표·$·백틱·% 등은 이미 제거됨). */
function quoteModelArg(safe: string): string {
  return /\s/.test(safe) ? `"${safe}"` : safe;
}

function escapePsDoubleQuoted(raw: string): string {
  return raw.replace(/`/g, '``').replace(/\$/g, '`$').replace(/"/g, '`"');
}

function CheckItem({ children }: { children: ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-[13px] leading-relaxed text-slate-700">
      <span className="mt-0.5 inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
      <span className="min-w-0 break-words">{children}</span>
    </li>
  );
}

export function AiModConverterView() {
  const [env, setEnv] = useState<EnvKind>('pc');
  const [mode, setMode] = useState<ModeId>('full');
  const [provider, setProvider] = useState<ProviderId>('auto');
  const [model, setModel] = useState('');
  const [budget, setBudget] = useState<BudgetId>('auto');
  const [routing, setRouting] = useState(false);
  const [lightProvider, setLightProvider] = useState<ProviderId>('gemini');
  const [lightModel, setLightModel] = useState('');
  const [strongProvider, setStrongProvider] = useState<ProviderId>('claude');
  const [strongModel, setStrongModel] = useState('');
  const [jarName, setJarName] = useState('my-mod-1.0.0.jar');
  const [includeNoCap, setIncludeNoCap] = useState(false);
  const genRef = useRef<HTMLElement | null>(null);

  const applyRetryPreset = (b: BudgetId) => {
    setBudget(b);
    setRouting(true);
    setStrongProvider('claude');
    setStrongModel('');
    window.setTimeout(() => {
      genRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 0);
  };

  const providerInfo = PROVIDERS.find((p) => p.id === provider) ?? PROVIDERS[0];
  const modeInfo = MODES.find((m) => m.id === mode) ?? MODES[0];

  // no-cap 플래그(--ai-max-tokens 0 · --ai-max-retries 0)는 유료 API 에서도 상한을 풀어 요금이 커질 수 있다.
  // → 유료 provider 가 하나라도 명시 선택되면 토글을 비활성화하고 명령어에서도 뺀다(로컬 LLM 전용).
  const nocapHasPaidRole =
    isPaidProvider(provider) ||
    (routing && (isPaidProvider(lightProvider) || isPaidProvider(strongProvider)));
  const nocapActive = includeNoCap && !nocapHasPaidRole;
  const modelSanitizedNote =
    (provider !== 'auto' && model.trim() !== '' && sanitizeModelName(model).changed) ||
    (routing && lightProvider !== 'auto' && lightModel.trim() !== '' && sanitizeModelName(lightModel).changed) ||
    (routing && strongProvider !== 'auto' && strongModel.trim() !== '' && sanitizeModelName(strongModel).changed);

  const pcCommand = useMemo(() => {
    const parts = ['python', 'mod_converter.py', '--ai-rebuild', '--no-prompt'];
    if (provider !== 'auto') {
      parts.push('--ai-provider', provider);
      const m = sanitizeModelName(model.trim() || providerInfo.defaultModel).value;
      if (m) parts.push('--ai-model', quoteModelArg(m));
    }
    parts.push('--ai-budget', budget, '--ai-output-mode', mode);
    if (includeNoCap && !nocapHasPaidRole) {
      parts.push('--ai-prompt-limit', '0', '--ai-max-retries', '0', '--ai-max-tokens', '0');
    }
    if (routing) {
      if (lightProvider !== 'auto') {
        parts.push('--ai-light-provider', lightProvider);
        const lm = sanitizeModelName(lightModel.trim() || DEFAULT_MODEL_BY_PROVIDER[lightProvider]).value;
        if (lm) parts.push('--ai-light-model', quoteModelArg(lm));
      }
      if (strongProvider !== 'auto') {
        parts.push('--ai-strong-provider', strongProvider);
        const sm = sanitizeModelName(strongModel.trim() || DEFAULT_MODEL_BY_PROVIDER[strongProvider]).value;
        if (sm) parts.push('--ai-strong-model', quoteModelArg(sm));
      }
    }
    return parts.join(' ');
  }, [provider, providerInfo.defaultModel, model, budget, mode, includeNoCap, nocapHasPaidRole, routing, lightProvider, lightModel, strongProvider, strongModel]);

  const pluginCommand = useMemo(() => {
    const safeJar = (jarName.trim() || 'my-mod-1.0.0.jar').replace(/\s+/g, '_');
    const m = sanitizeModelName(model).value.replace(/\s+/g, '_') || '-';
    return `/mc ai-rebuild ${safeJar} ${provider} ${m} ${budget} ${mode}`;
  }, [jarName, provider, model, budget, mode]);

  const routingEnvLines = useMemo(() => {
    if (!routing) return '';
    const lines: string[] = [];
    if (lightProvider !== 'auto') {
      lines.push(`$env:AI_LIGHT_PROVIDER="${lightProvider}"`);
      const lm = sanitizeModelName(lightModel.trim() || DEFAULT_MODEL_BY_PROVIDER[lightProvider]).value;
      if (lm) lines.push(`$env:AI_LIGHT_MODEL="${escapePsDoubleQuoted(lm)}"`);
    }
    if (strongProvider !== 'auto') {
      lines.push(`$env:AI_STRONG_PROVIDER="${strongProvider}"`);
      const sm = sanitizeModelName(strongModel.trim() || DEFAULT_MODEL_BY_PROVIDER[strongProvider]).value;
      if (sm) lines.push(`$env:AI_STRONG_MODEL="${escapePsDoubleQuoted(sm)}"`);
    }
    return lines.join('\n');
  }, [routing, lightProvider, lightModel, strongProvider, strongModel]);

  const providerNote =
    provider === 'auto'
      ? '생략 시 실행 중인 로컬 Ollama → LM Studio → 키가 설정된 클라우드 순으로 자동 선택합니다.'
      : providerInfo.local
        ? `${providerInfo.label} 은 API 키가 필요 없습니다. 실행 중인 모델을 자동 감지합니다.`
        : `${providerInfo.label} 은 환경 변수 ${providerInfo.keyEnv} 에서만 키를 읽습니다(config 파일·로그·리포트에 저장하지 않음).`;

  return (
    <div className="min-w-0 space-y-5" data-testid="ai-mod-converter-view">
      {/* ── 히어로 ─────────────────────────────────────────── */}
      <section className="rounded-2xl border border-hairline bg-white/90 p-5 shadow-card backdrop-blur-sm sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            mod_converter v12.5 · ModConverterPlugin 1.0.0
          </span>
          <span className="rounded-full border border-hairline bg-white px-2.5 py-0.5 font-mono text-[11px] text-slate-500">
            {RELEASE_TAG}
          </span>
        </div>
        <h1 className="mt-3 font-display text-2xl font-bold tracking-[-0.025em] text-slate-900 sm:text-[28px]">
          AI 모드 변환기
        </h1>
        <p className="mt-2 max-w-3xl break-words text-sm leading-relaxed text-slate-700 sm:text-[15px]">
          Java 모드(<code className="font-mono text-[12px]">.jar</code>)를 분석해 Bedrock 초안 — 리소스팩 보완
          메타, Geyser v2 매핑, Bedrock <code className="font-mono text-[12px]">@minecraft/server</code> 스크립트,
          Paper 브리지 플러그인, <strong className="font-semibold text-slate-900">Geyser Extension 스캐폴드</strong>
          — 을 만드는 <strong className="font-semibold text-slate-900">5단계 AI 파이프라인</strong> 도구입니다.
        </p>

        <div
          role="note"
          data-testid="ai-converter-honest-notice"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-300/80 bg-amber-50/80 px-3.5 py-3 text-[13px] leading-relaxed text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <div className="min-w-0 break-words">
            <strong className="font-bold">정직한 안내 — 이 페이지는 명령어를 만들어 주는 정적 도우미입니다.</strong>{' '}
            공개 GitHub Pages 사이트에서는 API 키 보안·내 PC의{' '}
            <code className="break-all font-mono text-[12px]">localhost:11434</code> Ollama 직접 호출이 불가능합니다.
            실제 실행은 아래에서 내려받은 <code className="font-mono text-[12px]">.bat</code> /{' '}
            <code className="font-mono text-[12px]">mod_converter.py</code> 또는 서버의{' '}
            <code className="break-all font-mono text-[12px]">{PLUGIN_JAR_FILE}</code> 에서 하세요.
          </div>
        </div>
      </section>

      {/* ── 🧪 모드 변환기 v2 — 변환 전 사전 판별 (기본 접힘) ───────── */}
      <ModPrecheckSummaryNote testId="ai-converter-precheck-note" />

      {/* ── 필수 vs 선택 설치 체크리스트 ───────────────────── */}
      <section
        aria-labelledby="aiConverterChecklistTitle"
        data-testid="ai-converter-install-checklist"
        className="rounded-2xl border border-hairline bg-white/90 p-5 shadow-card backdrop-blur-sm sm:p-6"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-emerald-700 text-white">
            <ListChecks className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 id="aiConverterChecklistTitle" className="font-display text-lg font-bold tracking-tight text-slate-900">
            필수 vs 선택 — 설치 체크리스트
          </h2>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-2">
          <div className="min-w-0 rounded-xl border border-emerald-300/70 bg-emerald-50/50 p-4">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              필수 (기본 크로스플레이)
            </div>
            <ul className="mt-2.5 space-y-2">
              <CheckItem>
                <strong className="font-semibold text-slate-900">Java 17+</strong> (
                <code className="font-mono text-[12px]">Paper 1.21.4+</code> 이면{' '}
                <strong className="font-semibold text-slate-900">Java 21+</strong>)
              </CheckItem>
              <CheckItem>
                <strong className="font-semibold text-slate-900">Geyser-Spigot + Floodgate</strong> — 실행 스크립트가 자동
                다운로드
              </CheckItem>
              <CheckItem>
                <code className="break-all font-mono text-[12px]">plugins/Geyser-Spigot/config.yml</code> 에서{' '}
                <code className="font-mono text-[12px]">enable-custom-content: true</code> 켜기
              </CheckItem>
            </ul>
          </div>
          <div className="min-w-0 rounded-xl border border-hairline bg-slate-50/70 p-4">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              선택 (쓸 때만 설치)
            </div>
            <ul className="mt-2.5 space-y-2">
              <CheckItem>
                <strong className="font-semibold text-slate-900">{PLUGIN_JAR_FILE}</strong> — 서버 안에서 분석·변환
                (파이썬 불필요, <code className="font-mono text-[12px]">plugins/</code> 에 넣기)
              </CheckItem>
              <CheckItem>
                <strong className="font-semibold text-slate-900">Python 3.9+</strong> — PC에서{' '}
                <code className="font-mono text-[12px]">mod_converter.py</code> 실행
              </CheckItem>
              <CheckItem>
                <strong className="font-semibold text-slate-900">BedrockBundler</strong> —{' '}
                <code className="font-mono text-[12px]">Nexo</code>/<code className="font-mono text-[12px]">ItemsAdder</code>{' '}
                사용 시 (<code className="font-mono text-[12px]">Java 21+</code> ·{' '}
                <code className="font-mono text-[12px]">Paper 1.21.4+</code>)
              </CheckItem>
              <CheckItem>
                <strong className="font-semibold text-slate-900">Ollama / LM Studio</strong> 또는 AI API 키 — 5단계 AI
                재구현 시
              </CheckItem>
              <CheckItem>
                <strong className="font-semibold text-slate-900">Node.js</strong> — Bedrock JS 자동 구문 검사(없어도 정적
                검사로 동작)
              </CheckItem>
            </ul>
          </div>
        </div>

        {/* 로컬 LLM 안내 2줄 */}
        <div
          data-testid="ai-converter-local-llm-note"
          className="mt-3.5 space-y-1 rounded-xl border border-teal-200/70 bg-teal-50/50 px-3.5 py-3 text-[12.5px] leading-relaxed text-slate-700"
        >
          <p className="flex items-start gap-2 break-words">
            <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
            <span>
              <strong className="font-semibold text-slate-900">로컬 LLM(Ollama / LM Studio)은 API 키 없이 내 PC 내부</strong>(
              <code className="font-mono text-[11.5px]">localhost:11434</code> /{' '}
              <code className="font-mono text-[11.5px]">localhost:1234</code>)에서 직접 계산하므로 요금 대신{' '}
              <strong className="font-semibold text-slate-900">내 PC RAM/VRAM</strong>을 사용합니다.
            </span>
          </p>
          <p className="flex items-start gap-2 break-words" data-testid="ai-converter-scope-note">
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
            <span>
              <strong className="font-semibold text-slate-900">연동 범위</strong>: PC용{' '}
              <code className="font-mono text-[11.5px]">mod_converter.py</code>/<code className="font-mono text-[11.5px]">.bat</code>{' '}
              및 같은 PC의 <code className="font-mono text-[11.5px]">ModConverterPlugin</code>에서는 바로 자동 연동(실행 중인
              모델 자동 감지)되지만, 공개 <code className="font-mono text-[11.5px]">.io</code> 웹사이트나 폰의{' '}
              <code className="break-all font-mono text-[11.5px]">PaperMC_Remote_v12.5.2.apk</code>에서는 내 PC{' '}
              <code className="font-mono text-[11.5px]">localhost</code>에 직접 접근할 수 없습니다.
            </span>
          </p>
        </div>
      </section>

      {/* ── 명령어 생성기 ─────────────────────────────────── */}
      <section
        ref={genRef}
        aria-labelledby="aiConverterGenTitle"
        data-testid="ai-converter-generator"
        className="rounded-2xl border border-hairline bg-white/90 p-5 shadow-card backdrop-blur-sm sm:p-6"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-slate-900 text-emerald-300">
            <Terminal className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 id="aiConverterGenTitle" className="font-display text-lg font-bold tracking-tight text-slate-900">
            대화형 명령어 생성기 — 고르면 바로 복사
          </h2>
        </div>

        <div className="mt-4 space-y-4">
          {/* 실행 환경 */}
          <div>
            <div className="text-xs font-bold text-slate-700">1) 실행 환경</div>
            <div className="mt-1.5 flex flex-wrap gap-2" role="group" aria-label="실행 환경 선택">
              {([
                ['pc', 'PC — mod_converter.py / .bat'],
                ['plugin', '서버 플러그인 — /mc ai-rebuild'],
              ] as Array<[EnvKind, string]>).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  data-testid={`ai-env-${id}`}
                  aria-pressed={env === id}
                  onClick={() => setEnv(id)}
                  className={`inline-flex min-h-11 cursor-pointer items-center rounded-full px-3.5 text-[13px] transition-colors ${
                    env === id
                      ? 'bg-emerald-700 font-semibold text-white shadow-[0_1px_2px_rgba(0,113,227,0.30)]'
                      : 'border border-hairline bg-white font-medium text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* 출력 모드 */}
          <div>
            <div className="text-xs font-bold text-slate-700">2) 출력 모드 (무엇을 만들까요?)</div>
            <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3" role="group" aria-label="출력 모드 선택">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  data-testid={`ai-mode-${m.id}`}
                  aria-pressed={mode === m.id}
                  onClick={() => setMode(m.id)}
                  className={`min-w-0 cursor-pointer rounded-xl border px-3 py-2.5 text-left transition-colors ${
                    mode === m.id
                      ? 'border-emerald-600 bg-emerald-50 shadow-[0_0_0_1px_rgba(0,113,227,0.22)]'
                      : 'border-hairline bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className={`text-[13px] font-bold ${mode === m.id ? 'text-emerald-900' : 'text-slate-800'}`}>
                      {m.label}
                    </span>
                    <span className="rounded-full border border-hairline bg-white px-1.5 py-px font-mono text-[10px] text-slate-500">
                      {m.chunks}
                    </span>
                  </div>
                  <div className="mt-1 break-words text-[11.5px] leading-snug text-slate-500">{m.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* 프로바이더 / 모델 / 예산 */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block min-w-0">
              <span className="text-xs font-bold text-slate-700">3) AI 프로바이더</span>
              <select
                data-testid="ai-provider-select"
                value={provider}
                onChange={(e) => setProvider(e.target.value as ProviderId)}
                className="cf-select mt-1.5 min-h-11 w-full cursor-pointer rounded-xl border border-hairline bg-white px-3 text-[13px] font-medium text-slate-800"
              >
                {PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block min-w-0">
              <span className="text-xs font-bold text-slate-700">모델 (비우면 자동/기본값)</span>
              <input
                data-testid="ai-model-input"
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={providerInfo.defaultModel || '자동 감지'}
                className="mt-1.5 min-h-11 w-full rounded-xl border border-hairline bg-white px-3 font-mono text-[13px] text-slate-800 placeholder:text-slate-500"
              />
            </label>
            <label className="block min-w-0">
              <span className="text-xs font-bold text-slate-700">4) 토큰 예산 모드</span>
              <select
                data-testid="ai-budget-select"
                value={budget}
                onChange={(e) => setBudget(e.target.value as BudgetId)}
                className="cf-select mt-1.5 min-h-11 w-full cursor-pointer rounded-xl border border-hairline bg-white px-3 text-[13px] font-medium text-slate-800"
              >
                {BUDGETS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="break-words text-[12px] leading-relaxed text-slate-500">{providerNote}</p>
          <p className="break-words text-[12px] leading-relaxed text-slate-500">
            로컬 LLM(ollama · lmstudio · 로컬 OpenAI 호환) + 예산 <code className="font-mono text-[11px]">auto</code>(자동 unlimited)면{' '}
            <b>no-cap</b>으로 동작합니다 — 출력 토큰 상한(<code className="font-mono text-[11px]">max_tokens</code>) 생략 · 프롬프트 12,000자 절단 없음 · 타임아웃 1800초.
            실제 한계는 모델 컨텍스트 창/VRAM이며, 넘기면 <code className="font-mono text-[11px]">CONTEXT_LIMIT_EXCEEDED</code>로 안내합니다.
            무제한 재시도는 <code className="font-mono text-[11px]">--ai-max-retries 0</code>(같은 오류 3회 연속이면{' '}
            <code className="font-mono text-[11px]">STALLED_IDENTICAL_ERROR</code> 안전 중단) · 프롬프트 <code className="font-mono text-[11px]">--ai-prompt-limit 0</code> · 상한 생략 <code className="font-mono text-[11px]">--ai-max-tokens 0</code>.
          </p>
          {env === 'pc' && (
            <div className="min-w-0 space-y-1.5">
              <label
                className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 ${
                  nocapHasPaidRole
                    ? 'border-hairline bg-slate-50/70'
                    : 'cursor-pointer border-emerald-200/80 bg-emerald-50/50'
                }`}
              >
                <input
                  data-testid="ai-nocap-toggle"
                  type="checkbox"
                  checked={nocapActive}
                  disabled={nocapHasPaidRole}
                  onChange={(e) => setIncludeNoCap(e.target.checked)}
                  className="mt-0.5 h-4 w-4 cursor-pointer accent-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                />
                <span className="min-w-0 text-[12px] leading-relaxed text-slate-700">
                  <strong className={`font-semibold ${nocapHasPaidRole ? 'text-slate-600' : 'text-emerald-900'}`}>
                    로컬 LLM no-cap 옵션 자동 포함
                  </strong>{' '}
                  — <code className="font-mono text-[11px]">--ai-prompt-limit 0 --ai-max-retries 0 --ai-max-tokens 0</code> 을 PC
                  명령어에 바로 붙입니다{nocapHasPaidRole ? ' (유료 API 선택 중이라 지금은 빠짐)' : ''}.
                </span>
              </label>
              {nocapHasPaidRole && (
                <p
                  data-testid="ai-nocap-paid-note"
                  className="break-words rounded-lg border border-amber-300/80 bg-amber-50/70 px-3 py-2 text-[12px] leading-relaxed text-amber-950"
                >
                  유료 API(Claude · Gemini · DeepSeek · OpenAI)가 선택되어 있어 no-cap 옵션을 넣지 않아요 — 출력 상한 생략 ·
                  무제한 재시도는 요금이 커질 수 있어 로컬 LLM(Ollama · LM Studio) 전용입니다.
                </p>
              )}
              {!nocapHasPaidRole && provider === 'auto' && nocapActive && (
                <p
                  data-testid="ai-nocap-auto-note"
                  className="break-words rounded-lg border border-amber-300/80 bg-amber-50/70 px-3 py-2 text-[12px] leading-relaxed text-amber-950"
                >
                  프로바이더가 <code className="font-mono text-[11px]">auto</code>면 실행 환경에 따라 유료 API가 자동 선택될 수 있고,
                  그때도 이 옵션이 그대로 적용됩니다. 로컬 LLM no-cap 이 목표라면 3) AI 프로바이더에서{' '}
                  <b>Ollama</b> 또는 <b>LM Studio</b>를 직접 선택하세요.
                </p>
              )}
            </div>
          )}

          {env === 'plugin' && (
            <label className="block min-w-0">
              <span className="text-xs font-bold text-slate-700">
                변환할 모드 파일명 (<code className="font-mono text-[11px]">plugins/ModConverter/input/</code> 안의 .jar)
              </span>
              <input
                data-testid="ai-jar-input"
                type="text"
                value={jarName}
                onChange={(e) => setJarName(e.target.value)}
                className="mt-1.5 min-h-11 w-full rounded-xl border border-hairline bg-white px-3 font-mono text-[13px] text-slate-800"
              />
            </label>
          )}

          {/* 복합 라우팅 토글 */}
          <div className="rounded-xl border border-hairline bg-slate-50/70 p-3.5">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                data-testid="ai-routing-toggle"
                type="checkbox"
                checked={routing}
                onChange={(e) => setRouting(e.target.checked)}
                className="mt-0.5 h-4 w-4 cursor-pointer accent-emerald-700"
              />
              <span className="min-w-0">
                <span className="text-[13px] font-bold text-slate-800">5) 복합 라우팅 (light / strong — 선택)</span>
                <span className="mt-0.5 block break-words text-[12px] leading-relaxed text-slate-500">
                  가벼운 단계(Gate0 · RP 메타 · Geyser JSON)는 <b>light</b>, 어려운 단계(Bedrock JS · Paper Java · 모든
                  재수정)는 <b>strong</b> 모델로 나눠 호출합니다. 끄면 단일 프로바이더로 폴백합니다.
                </span>
              </span>
            </label>
            {routing && (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0 space-y-1.5">
                  <span className="text-[11.5px] font-bold text-slate-600">light (가벼운 단계)</span>
                  <select
                    data-testid="ai-light-provider"
                    value={lightProvider}
                    onChange={(e) => setLightProvider(e.target.value as ProviderId)}
                    className="cf-select min-h-11 w-full cursor-pointer rounded-xl border border-hairline bg-white px-3 text-[13px] text-slate-800"
                  >
                    {PROVIDERS.filter((p) => p.id !== 'auto').map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={lightModel}
                    onChange={(e) => setLightModel(e.target.value)}
                    placeholder={DEFAULT_MODEL_BY_PROVIDER[lightProvider] || '자동 감지'}
                    className="min-h-11 w-full rounded-xl border border-hairline bg-white px-3 font-mono text-[12.5px] text-slate-800 placeholder:text-slate-500"
                  />
                </div>
                <div className="min-w-0 space-y-1.5">
                  <span className="text-[11.5px] font-bold text-slate-600">strong (어려운 단계)</span>
                  <select
                    data-testid="ai-strong-provider"
                    value={strongProvider}
                    onChange={(e) => setStrongProvider(e.target.value as ProviderId)}
                    className="cf-select min-h-11 w-full cursor-pointer rounded-xl border border-hairline bg-white px-3 text-[13px] text-slate-800"
                  >
                    {PROVIDERS.filter((p) => p.id !== 'auto').map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={strongModel}
                    onChange={(e) => setStrongModel(e.target.value)}
                    placeholder={DEFAULT_MODEL_BY_PROVIDER[strongProvider] || '자동 감지'}
                    className="min-h-11 w-full rounded-xl border border-hairline bg-white px-3 font-mono text-[12.5px] text-slate-800 placeholder:text-slate-500"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 생성 결과 */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
              <span className="font-bold text-slate-800">생성된 명령어</span>
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                {modeInfo.label} ({modeInfo.chunks})
              </span>
            </div>
            {modelSanitizedNote && (
              <p
                data-testid="ai-model-sanitized-note"
                className="break-words rounded-lg border border-amber-300/80 bg-amber-50/70 px-3 py-2 text-[12px] leading-relaxed text-amber-950"
              >
                모델 이름에 셸에서 위험한 특수문자(따옴표 · <code className="font-mono text-[11px]">$</code> · 백틱 ·{' '}
                <code className="font-mono text-[11px]">;</code> · <code className="font-mono text-[11px]">&amp;</code> ·{' '}
                <code className="font-mono text-[11px]">|</code> · <code className="font-mono text-[11px]">%</code> ·{' '}
                <code className="font-mono text-[11px]">\</code> 등)가 있어 제거한 뒤 명령어에 넣었습니다. 허용 문자: 영문 · 숫자 ·{' '}
                <code className="font-mono text-[11px]">. _ : / @ + -</code> · 공백
              </p>
            )}
            {env === 'pc' ? (
              <>
                <CodeBlock
                  text={pcCommand}
                  label="PC · server-pack 폴더에서 실행 (모드 .jar 는 java_mods/ 에 넣기)"
                  testId="ai-generated-command"
                  copyTestId="ai-copy-command"
                />
                <p className="break-words text-[12px] leading-relaxed text-slate-500">
                  실행 전: <code className="font-mono text-[11.5px]">server-pack\java_mods\</code> 폴더에 변환할 모드{' '}
                  <code className="font-mono text-[11.5px]">.jar</code> 를 넣으세요. 결과는{' '}
                  <code className="break-all font-mono text-[11.5px]">server-pack\bedrock_addons_out\&lt;모드ID&gt;\ai_rebuild_draft\</code>{' '}
                  에 생깁니다.
                </p>
              </>
            ) : (
              <>
                <CodeBlock
                  text={pluginCommand}
                  label="서버 콘솔 · 게임 채팅에서 실행 (모델 자동은 -)"
                  testId="ai-generated-command"
                  copyTestId="ai-copy-command"
                />
                <p className="break-words text-[12px] leading-relaxed text-slate-500">
                  모드 파일은 <code className="break-all font-mono text-[11.5px]">plugins/ModConverter/input/</code> 폴더에 넣은 뒤
                  위 명령을 실행하세요. 모델 자리에 <code className="font-mono text-[11.5px]">-</code> 를 쓰면 자동
                  감지/기본 모델을 사용합니다.
                </p>
                {routing && routingEnvLines && (
                  <CodeBlock
                    text={routingEnvLines}
                    label="플러그인 복합 라우팅 — 서버를 켜기 전에 환경 변수로 설정 (또는 config.yml ai.light-* / ai.strong-*)"
                    testId="ai-generated-routing-env"
                    copyTestId="ai-copy-routing-env"
                  />
                )}
              </>
            )}
          </div>
        </div>
      </section>

      {/* ── 왕초보 적용 4단계 ─────────────────────────────── */}
      <section
        aria-labelledby="aiConverterStepsTitle"
        data-testid="ai-converter-steps"
        className="rounded-2xl border border-hairline bg-white/90 p-5 shadow-card backdrop-blur-sm sm:p-6"
      >
        <h2 id="aiConverterStepsTitle" className="font-display text-lg font-bold tracking-tight text-slate-900">
          왕초보 적용 4단계 — 이 순서대로만 하세요
        </h2>
        <ol className="mt-4 space-y-3.5">
          <li className="min-w-0 rounded-xl border border-hairline bg-slate-50/60 p-3.5">
            <div className="text-[13px] font-bold text-slate-900">1단계 · 서버 준비물 확인</div>
            <p className="mt-1 break-words text-[13px] leading-relaxed text-slate-700">
              Java 17+(Paper 1.21.4+ 면 Java 21+) · <code className="font-mono text-[12px]">plugins/</code> 에{' '}
              <code className="font-mono text-[12px]">Geyser-Spigot</code> ·{' '}
              <code className="font-mono text-[12px]">Floodgate</code> 가 있는지 확인합니다. 실행 스크립트가 자동으로
              내려받아 주기도 합니다.
            </p>
          </li>
          <li className="min-w-0 rounded-xl border border-hairline bg-slate-50/60 p-3.5">
            <div className="text-[13px] font-bold text-slate-900">2단계 · Geyser 설정에서 커스텀 콘텐츠 켜기</div>
            <p className="mt-1 break-words text-[13px] leading-relaxed text-slate-700">
              메모장으로 <code className="break-all font-mono text-[12px]">plugins/Geyser-Spigot/config.yml</code> 을 열어{' '}
              <code className="font-mono text-[12px]">enable-custom-content</code> 를 찾아 <b>true</b> 로 바꾸고 저장합니다.
            </p>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <CodeBlock
                text={'# 바꾸기 전 (기본값)\nenable-custom-content: false'}
                label="바꾸기 전"
                testId="ai-before-custom-content"
                copyTestId="ai-copy-before-custom-content"
              />
              <CodeBlock
                text={'# 바꾼 뒤\nenable-custom-content: true'}
                label="바꾼 후 (복사해서 붙여넣기)"
                testId="ai-after-custom-content"
                copyTestId="ai-copy-after-custom-content"
              />
            </div>
          </li>
          <li className="min-w-0 rounded-xl border border-hairline bg-slate-50/60 p-3.5">
            <div className="text-[13px] font-bold text-slate-900">3단계 · 모드 변환 실행</div>
            <p className="mt-1 break-words text-[13px] leading-relaxed text-slate-700">
              맨 위 명령어 생성기에서 만든 명령을 PC(<code className="font-mono text-[12px]">mod_converter.py</code> 또는{' '}
              <code className="font-mono text-[12px]">.bat</code>) 또는 서버 플러그인(
              <code className="font-mono text-[12px]">/mc ai-rebuild</code>)에서 실행합니다. 결과는{' '}
              <code className="break-all font-mono text-[12px]">output/&lt;모드ID&gt;/ai_rebuild_draft/files/</code> 에
              초안으로 생성됩니다.
            </p>
            <p className="mt-1 break-words text-[12px] leading-relaxed text-slate-500">
              <b>Geyser Extension</b> 모드를 골랐다면 <code className="break-all font-mono text-[11.5px]">files/geyser_ext/</code>{' '}
              의 <code className="font-mono text-[11.5px]">extension.yml</code> 과 Java 클래스를 Geyser API 의존성
              (<code className="font-mono text-[11.5px]">org.geysermc.geyser:api</code>)으로 컴파일한 뒤{' '}
              <code className="break-all font-mono text-[11.5px]">plugins/Geyser-Spigot/extensions/</code> 에 넣고 서버를
              재시작하세요.
            </p>
          </li>
          <li className="min-w-0 rounded-xl border border-hairline bg-slate-50/60 p-3.5">
            <div className="text-[13px] font-bold text-slate-900">4단계 · 검토 후 서버에 적용</div>
            <p className="mt-1 break-words text-[13px] leading-relaxed text-slate-700">
              결과물은 <b>초안</b>입니다. <code className="font-mono text-[12px]">pipeline_report.json</code> ·{' '}
              <code className="font-mono text-[12px]">파이프라인_검증리포트.txt</code> 를 꼭 읽고,{' '}
              <code className="font-mono text-[12px]">rp/</code>·<code className="font-mono text-[12px]">geyser/</code>·{' '}
              <code className="font-mono text-[12px]">bp/</code>·<code className="font-mono text-[12px]">paper_bridge/</code>{' '}
              초안을 직접 검토·빌드한 뒤 서버에 넣고 재접속해 확인하세요. <b>컴파일·동작·원본 모드 100% 동일성은
              보장되지 않습니다.</b>
            </p>
          </li>
        </ol>
      </section>

      {/* ── 비교 예시 도식 ────────────────────────────────── */}
      <section
        aria-labelledby="aiConverterDiagramTitle"
        data-testid="ai-converter-diagram"
        className="min-w-0 rounded-2xl border border-hairline bg-white/90 p-4 shadow-card backdrop-blur-sm sm:p-5"
      >
        <h2 id="aiConverterDiagramTitle" className="font-display text-base font-bold tracking-tight text-slate-900">
          Java(PC) vs Bedrock(모바일) — 이해용 구조 비교 예시 도식
        </h2>
        <figure className="mt-3 min-w-0">
          <img
            src={COMPARE_DIAGRAM_URL}
            alt="Java(PC)와 Bedrock(모바일)이 같은 Paper 서버에서 같은 커스텀 아이템을 보는 원리 — Papar plugins, Geyser custom_mappings/&extensions, Geyser packs 순서 비교 예시 도식 (실제 게임 캡처 아님)"
            data-testid="ai-compare-diagram-img"
            loading="lazy"
            className="block h-auto w-full max-w-full rounded-xl border border-hairline bg-white"
          />
          <figcaption className="mt-2 break-words text-[12px] leading-relaxed text-slate-500">
            ※ 이해용 구조 비교 예시 도식 (실제 게임 캡처 아님) — ① <b>Paper plugins/</b>(기능·데이터) → ②{' '}
            <b>Geyser custom_mappings/ &amp; extensions/</b>(통역) → ③ <b>Geyser packs/</b>(모바일 그림책 .mcpack) 순서로
            적용하면 모바일 친구도 PC 친구와 똑같은 커스텀 칼을 봅니다.
          </figcaption>
        </figure>
      </section>

      {/* ── 웹에서 가능 vs 설치해야만 가능 ─────────────── */}
      <section
        aria-labelledby="aiConverterScopeTitle"
        data-testid="ai-converter-capability-table"
        className="rounded-2xl border border-hairline bg-white/90 p-5 shadow-card backdrop-blur-sm sm:p-6"
      >
        <h2 id="aiConverterScopeTitle" className="font-display text-lg font-bold tracking-tight text-slate-900">
          웹(.io)에서 되는 것 vs 설치해야만 되는 것
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-2">
          <div className="min-w-0 rounded-xl border border-emerald-300/70 bg-emerald-50/50 p-4">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              웹(<code className="font-mono text-[11px]">.io</code>)에서 가능
            </div>
            <ul className="mt-2.5 space-y-2">
              <CheckItem>명령어 생성 · 복사 (이 탭의 대화형 생성기)</CheckItem>
              <CheckItem>설명서 열람 (주제별 정리 · QuickStart · 1순위 설명서)</CheckItem>
              <CheckItem>설정 맞춤형 기본 서버 ZIP 생성 (서버 빌더 탭)</CheckItem>
              <CheckItem>Release ZIP / JAR / APK 다운로드 링크 제공</CheckItem>
            </ul>
          </div>
          <div className="min-w-0 rounded-xl border border-amber-300/70 bg-amber-50/40 p-4">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              설치해야만 가능 (PC / 서버)
            </div>
            <ul className="mt-2.5 space-y-2">
              <CheckItem>
                실제 API 키(<code className="font-mono text-[11.5px]">Claude</code> ·{' '}
                <code className="font-mono text-[11.5px]">Gemini</code> ·{' '}
                <code className="font-mono text-[11.5px]">DeepSeek</code> ·{' '}
                <code className="font-mono text-[11.5px]">OpenAI</code>) 안전 호출 — 환경 변수 전용
              </CheckItem>
              <CheckItem>
                내 PC <code className="font-mono text-[11.5px]">localhost</code> <code className="font-mono text-[11.5px]">Ollama</code> /{' '}
                <code className="font-mono text-[11.5px]">LM Studio</code> 연동 (실행 중인 모델 자동 감지)
              </CheckItem>
              <CheckItem>대용량 .jar 바이트코드 심층 분석 · 5단계 변환 (analysis_blueprint.json + 청크 A~E)</CheckItem>
              <CheckItem>
                실제 <code className="font-mono text-[11.5px]">JDK 17 javac</code> 컴파일 빌드 (
                <code className="font-mono text-[11.5px]">sandbox_builder.py</code> — 로컬 샌드박스 빌더, 향후 추가 예정)
              </CheckItem>
              <CheckItem>Paper 서버 런타임 테스트</CheckItem>
            </ul>
          </div>
        </div>
      </section>

      {/* ── 무거운 모드 사전 판별 ──────────────────────────── */}
      <section
        aria-labelledby="aiConverterHeavyTitle"
        data-testid="ai-converter-heavy-mod"
        className="rounded-2xl border border-hairline bg-white/90 p-5 shadow-card backdrop-blur-sm sm:p-6"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-amber-500 text-white">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 id="aiConverterHeavyTitle" className="font-display text-lg font-bold tracking-tight text-slate-900">
            무거운 모드 사전 판별 — Mixin · 3D 모델/애니메이션 · 렌더링 · 엔진 개조
          </h2>
        </div>
        <p className="mt-2 break-words text-[13px] leading-relaxed text-slate-700">
          이런 모드는 Bedrock으로 그대로 옮기기 어렵습니다. <b className="text-slate-900">Stage 1 설계도 분석</b>이
          먼저 Mixin 클래스 수 · 무거운 Java 코드 카테고리(렌더링 · 3D 애니메이션 · 엔진/마크 내부 개조 등) · 아이콘/레시피
          변환률을 측정해 <code className="font-mono text-[12px]">parity_score</code>(0~100%)를 계산합니다.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
            <div className="text-[12.5px] font-bold text-emerald-900">≥ 90% — PASS</div>
            <div className="mt-0.5 text-[11.5px] leading-relaxed text-slate-600">기준선 이상 — 그래도 초안이므로 직접 검토·빌드·테스트</div>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
            <div className="text-[12.5px] font-bold text-amber-900">&lt; 90% — BELOW_THRESHOLD</div>
            <div className="mt-0.5 text-[11.5px] leading-relaxed text-slate-600">가장 약한 단계를 짚어 재시도 권장(예산 모드 상향·강한 모델)</div>
          </div>
          <div className="rounded-xl border border-red-200 bg-red-50/60 p-3">
            <div className="text-[12.5px] font-bold text-red-900">상한선 도달 · 복구 불가 — UNCONVERTIBLE_STOP</div>
            <div className="mt-0.5 text-[11.5px] leading-relaxed text-slate-600">
              "도저히 자동 변환이 어려운 모드입니다" + 선택 안내 <b>[다시 시도 / 수동 전환 / 포기]</b>
            </div>
          </div>
        </div>
        <p className="mt-2.5 break-words text-[12.5px] leading-relaxed text-slate-500">
          Mixin 클래스 6개 이상 · 무거운 카테고리 4개 이상 등은 자동으로 UNCONVERTIBLE_STOP 판정됩니다. 리포트의{' '}
          <code className="font-mono text-[11.5px]">parity_score.components</code> ·{' '}
          <code className="font-mono text-[11.5px]">penalties</code> 에 근거가 그대로 기록됩니다.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-700">다시 시도용 명령 바로 만들기:</span>
          <button
            type="button"
            data-testid="ai-retry-high"
            onClick={() => applyRetryPreset('high')}
            className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-amber-300 bg-amber-50 px-3.5 text-[12.5px] font-semibold text-amber-900 transition-colors hover:bg-amber-100"
          >
            예산 high + 복합 라우팅(strong=Claude)
          </button>
          <button
            type="button"
            data-testid="ai-retry-unlimited"
            onClick={() => applyRetryPreset('unlimited')}
            className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-amber-300 bg-amber-50 px-3.5 text-[12.5px] font-semibold text-amber-900 transition-colors hover:bg-amber-100"
          >
            예산 unlimited + 복합 라우팅(strong=Claude)
          </button>
        </div>
        <p className="mt-2 break-words text-[12px] leading-relaxed text-slate-500">
          버튼을 누르면 위 명령어 생성기의 예산·복합 라우팅 설정이 바뀌고 생성기로 이동합니다. 수동 전환은{' '}
          <code className="font-mono text-[11.5px]">파이프라인_검증리포트.txt</code> 의 '수동 확인 필요 파일'을 직접 구현하세요.
        </p>
      </section>

      {/* ── Stage 1 분석이 필요한 이유 + 결과물 공유 ──────── */}
      <section
        aria-labelledby="aiConverterWhyTitle"
        data-testid="ai-converter-why-stage1"
        className="rounded-2xl border border-hairline bg-white/90 p-5 shadow-card backdrop-blur-sm sm:p-6"
      >
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="min-w-0">
            <h2 id="aiConverterWhyTitle" className="font-display text-base font-bold tracking-tight text-slate-900">
              분석 기능(Stage 1)이 꼭 필요한 이유
            </h2>
            <ol className="mt-3 space-y-2.5">
              <li className="flex items-start gap-2 text-[13px] leading-relaxed text-slate-700">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md bg-emerald-700 text-[11px] font-bold text-white">1</span>
                <span className="min-w-0 break-words">
                  <b className="text-slate-900">무료·정확하게 먼저 분리</b> — AI 없이 뽑을 수 있는 자산(텍스처·이름·조합법)을
                  먼저 정확하게 분리합니다.
                </span>
              </li>
              <li className="flex items-start gap-2 text-[13px] leading-relaxed text-slate-700">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md bg-emerald-700 text-[11px] font-bold text-white">2</span>
                <span className="min-w-0 break-words">
                  <b className="text-slate-900">토큰 폭탄·오류 방지</b> —{' '}
                  <code className="font-mono text-[12px]">analysis_blueprint.json</code> 설계도로 정리해, AI에는 정말
                  필요한 부분만 전달합니다.
                </span>
              </li>
              <li className="flex items-start gap-2 text-[13px] leading-relaxed text-slate-700">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md bg-emerald-700 text-[11px] font-bold text-white">3</span>
                <span className="min-w-0 break-words">
                  <b className="text-slate-900">변환 불가 모드 사전 판별</b> — Mixin 과다 등 자동 변환이 어려운 모드를
                  미리 골라냅니다(parity_score 90% 기준선).
                </span>
              </li>
            </ol>
          </div>
          <div className="min-w-0 rounded-xl border border-hairline bg-slate-50/70 p-4">
            <h3 className="font-display text-base font-bold tracking-tight text-slate-900">결과물 파일 공유 방법</h3>
            <p className="mt-2 break-words text-[13px] leading-relaxed text-slate-700">
              한 PC에서 분석·변환한 <code className="break-all font-mono text-[12px]">output/&lt;모드ID&gt;/</code> 폴더
              전체를 <code className="font-mono text-[12px]">.zip</code> 으로 묶어 친구 PC/서버에 보내면, 받는 친구는{' '}
              <b className="text-slate-900">AI API 키나 Ollama 없이도 다시 분석하지 않고</b> 바로 적용할 수 있습니다.
            </p>
            <p className="mt-2 break-words text-[12.5px] leading-relaxed text-amber-900">
              ⚠️ 단, <b>저작권 있는 모드 원본 <code className="font-mono text-[11.5px]">.jar</code>와 개인 API 키는 절대
              포함하지 마세요.</b> 초안 폴더·리포트만 압축하세요.
            </p>
          </div>
        </div>
      </section>

      {/* ── BedrockBundler (선택) ──────────────────────────── */}
      <section
        aria-labelledby="aiConverterBundlerTitle"
        data-testid="ai-converter-bedrockbundler"
        className="rounded-2xl border border-hairline bg-white/90 p-5 shadow-card backdrop-blur-sm sm:p-6"
      >
        <h2 id="aiConverterBundlerTitle" className="font-display text-base font-bold tracking-tight text-slate-900">
          BedrockBundler 자동 연동 (선택) — Nexo / ItemsAdder 를 쓰는 서버라면
        </h2>
        <p className="mt-2 break-words text-[13px] leading-relaxed text-slate-700">
          Nexo·ItemsAdder 는 Java 리소스팩으로만 커스텀 아이템을 그리기 때문에, Bedrock 친구에게는 종이나 네모로 보입니다.{' '}
          <b className="text-slate-900">BedrockBundler</b> 는 그 팩을 서버 안에서 Bedrock 리소스팩(.mcpack)과 Geyser 커스텀
          아이템·블록 정의로 자체 변환합니다(외부 업로드 없음, 베타 — 서버 백업 후 시도).
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5 text-[11.5px] font-semibold">
          {['Java 21+', 'Paper 1.21.4+ (또는 Purpur/Leaf/Folia)', 'Geyser 2.11.0+', 'Nexo 1.29+ / ItemsAdder 4.0.x'].map((tag) => (
            <span key={tag} className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-teal-900">
              {tag}
            </span>
          ))}
        </div>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[13px] leading-relaxed text-slate-700 marker:font-bold marker:text-emerald-700">
          <li>
            <code className="font-mono text-[12px]">plugins/</code> 폴더에 <code className="font-mono text-[12px]">BedrockBundler.jar</code>{' '}
            를 Nexo/ItemsAdder·Geyser-Spigot 과 나란히 넣습니다.
          </li>
          <li>
            <code className="break-all font-mono text-[12px]">plugins/Geyser-Spigot/config.yml</code> 에{' '}
            <code className="font-mono text-[12px]">enable-custom-content: true</code> 가 켜져 있는지 확인합니다.
          </li>
          <li>
            서버를 시작하면 BedrockBundler 가 확장을{' '}
            <code className="break-all font-mono text-[12px]">plugins/Geyser-Spigot/extensions/</code> 에 자동 설치합니다.
          </li>
          <li>
            <code className="font-mono text-[12px]">/iazip</code>(ItemsAdder) 또는 Nexo 팩 생성(<code className="font-mono text-[12px]">/nexo reload</code>) 뒤 서버를{' '}
            <b>한 번 더 재시작</b>합니다(Geyser 는 시작할 때만 커스텀 콘텐츠를 읽음). 명령어{' '}
            <code className="font-mono text-[12px]">/bedrockbundler</code>(<code className="font-mono text-[12px]">/bb</code>).
          </li>
        </ol>
      </section>

      {/* ── 다운로드 ──────────────────────────────────────── */}
      <section
        aria-labelledby="aiConverterDlTitle"
        data-testid="ai-converter-downloads"
        className="rounded-2xl border border-hairline bg-white/90 p-5 shadow-card backdrop-blur-sm sm:p-6"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-emerald-700 text-white">
            <Download className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 id="aiConverterDlTitle" className="font-display text-lg font-bold tracking-tight text-slate-900">
            설명서 · 실행 파일 다운로드
          </h2>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          <a
            href={PLUGIN_JAR_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="ai-dl-plugin-jar"
            className="group flex min-w-0 items-center gap-2.5 rounded-xl border border-emerald-300/70 bg-emerald-50/50 px-3.5 py-3 transition-colors hover:bg-emerald-50"
          >
            <FileText className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block break-all font-mono text-[12.5px] font-bold text-emerald-900">{PLUGIN_JAR_FILE}</span>
              <span className="block text-[11.5px] text-slate-500">서버 플러그인 (plugins/ 에 넣기)</span>
            </span>
            <ExternalLink className="ml-auto h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
          </a>
          <a
            href={PC_EXTRAS_ZIP_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="ai-dl-extras-zip"
            className="group flex min-w-0 items-center gap-2.5 rounded-xl border border-hairline bg-white px-3.5 py-3 transition-colors hover:bg-slate-50"
          >
            <Download className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block break-all font-mono text-[12.5px] font-bold text-slate-800">{PC_EXTRAS_ZIP_FILE}</span>
              <span className="block text-[11.5px] text-slate-500">부가 기능 ZIP (변환기·플러그인·APK·설명서)</span>
            </span>
            <ExternalLink className="ml-auto h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
          </a>
          <a
            href={GUIDE_BY_TOPIC_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="ai-dl-topic-html"
            className="group flex min-w-0 items-center gap-2.5 rounded-xl border border-hairline bg-white px-3.5 py-3 transition-colors hover:bg-slate-50"
          >
            <FileText className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block break-all text-[12.5px] font-bold text-slate-800">주제별 정리.html</span>
              <span className="block text-[11.5px] text-slate-500">브라우저용 왕초보 상세 설명서</span>
            </span>
            <ExternalLink className="ml-auto h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
          </a>
          <a
            href={TOPIC_GUIDE_HTML_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="ai-dl-topic-html-web"
            className="group flex min-w-0 items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 px-3.5 py-3 transition-colors hover:bg-emerald-50"
          >
            <FileText className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block break-all text-[12.5px] font-bold text-emerald-900">주제별 정리 — 웹 화면 바로 열기</span>
              <span className="block text-[11.5px] text-emerald-800/70">GitHub Pages(.io)에서 코드가 아닌 화면으로 열립니다</span>
            </span>
            <ExternalLink className="ml-auto h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
          </a>
          <a
            href={AUTO_SERVER_GUIDE_HTML_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="ai-dl-auto-guide-web"
            className="group flex min-w-0 items-center gap-2.5 rounded-xl border border-hairline bg-white px-3.5 py-3 transition-colors hover:bg-slate-50"
          >
            <FileText className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block break-all text-[12.5px] font-bold text-slate-800">자동 서버 가이드 — 웹 화면 바로 열기</span>
              <span className="block text-[11.5px] text-slate-500">PaperMC_AutoServer_Guide.html · ☰ 메뉴 포함</span>
            </span>
            <ExternalLink className="ml-auto h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
          </a>
          <a
            href={QUICKSTART_HTML_URL}
            data-testid="ai-dl-quickstart"
            title={`${QUICKSTART_HTML_LABEL} · ${QUICKSTART_HTML_NOTE}`}
            className="group flex min-w-0 items-center gap-2.5 rounded-xl border border-hairline bg-white px-3.5 py-3 transition-colors hover:bg-slate-50"
          >
            <FileText className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-[12.5px] font-bold text-slate-800">{QUICKSTART_HTML_LABEL}</span>
              <span className="block text-[11.5px] text-slate-500">({QUICKSTART_HTML_NOTE} · 같은 사이트)</span>
            </span>
            <ExternalLink className="ml-auto h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
          </a>
          <a
            href={GUIDE_1ST_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="ai-dl-guide-1st"
            className="group flex min-w-0 items-center gap-2.5 rounded-xl border border-hairline bg-white px-3.5 py-3 transition-colors hover:bg-slate-50"
          >
            <FileText className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-[12.5px] font-bold text-slate-800">1순위 설명서.txt</span>
              <span className="block text-[11.5px] text-slate-500">맨 먼저 읽는 총괄 길잡이</span>
            </span>
            <ExternalLink className="ml-auto h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
          </a>
          <a
            href={PLUGIN_GUIDE_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="ai-dl-plugin-guide"
            className="group flex min-w-0 items-center gap-2.5 rounded-xl border border-hairline bg-white px-3.5 py-3 transition-colors hover:bg-slate-50"
          >
            <FileText className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-[12.5px] font-bold text-slate-800">ModConverterPlugin_설치및사용법.txt</span>
              <span className="block text-[11.5px] text-slate-500">플러그인 설치 · 명령어 · AI 옵션 안내</span>
            </span>
            <ExternalLink className="ml-auto h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
          </a>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12.5px]">
          <a
            href={PLUGIN_SOURCE_ZIP_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="ai-dl-plugin-source"
            className="inline-flex min-h-11 items-center gap-1 font-semibold text-emerald-700 hover:underline sm:min-h-0"
          >
            플러그인 소스 ZIP (직접 빌드용)
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
          <a
            href={RELEASE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1 font-semibold text-slate-700 hover:underline sm:min-h-0"
          >
            GitHub Release {RELEASE_TAG} 전체 자산
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
        <p className="mt-3 break-words text-[12px] leading-relaxed text-slate-500">
          공식 참고 문서:{' '}
          <a
            className="font-medium text-emerald-700 underline-offset-2 hover:underline"
            href="https://geysermc.org/wiki/geyser/custom-items/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Geyser Custom Items
          </a>{' '}
          ·{' '}
          <a
            className="font-medium text-emerald-700 underline-offset-2 hover:underline"
            href="https://geysermc.org/wiki/geyser/extensions/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Geyser Extensions
          </a>{' '}
          ·{' '}
          <a
            className="font-medium text-emerald-700 underline-offset-2 hover:underline"
            href="https://modrinth.com/plugin/bedrockbundler"
            target="_blank"
            rel="noopener noreferrer"
          >
            BedrockBundler
          </a>
        </p>
      </section>
    </div>
  );
}
