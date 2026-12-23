/**
 * CrossPlay Browser Diagnostic Log Exporter (diagnosticLog.ts)
 *
 * 정적 GitHub Pages(.io)에서 백엔드 없이 동작하는 순수 TypeScript 도우미.
 *   - 현재 앱 버전(v12.5), 사용자 에이전트·뷰포트, AiControlState(모드·프로필·경고·
 *     미리보기 diff 요약), 최근 UI/액션 이벤트, 서버 빌더 설정 요약을 타임스탬프가 붙은
 *     평문 .log 로 묶는다.
 *   - Blob 을 만들기 전에 API 키(sk-..., AIza..., gsk_..., sk-ant-...), apiKey/api_key,
 *     PIN, 토큰, Bearer 헤더, URL 자격 증명을 전부 마스킹한다.
 *   - triggerLogDownload(content, filename) 은 표준 Blob + <a download> +
 *     URL.revokeObjectURL 로 내려받는다.
 *
 * 사용 예 (src/utils/diagnosticLog.ts 로 두고):
 *   import { downloadDiagnosticLog } from './utils/diagnosticLog';
 *   downloadDiagnosticLog({ state, config, events });
 */
import type { AiControlState } from '../components/aiControlStore';
import type { ServerConfig } from '../types/server';

/** 앱 버전 표기 — releaseInfo.ts 의 RELEASE_TAG 와 같은 값. */
export const APP_VERSION = 'v12.5';
export const REDACTED = '[REDACTED]';
export const DIAGNOSTIC_FILENAME_PREFIX = 'crossplay-diagnostic';
export const MAX_EVENTS = 100;
const REVOKE_DELAY_MS = 4000;

export type AiControlStateLike = Partial<Omit<AiControlState, 'profile' | 'plan' | 'routing'>> & {
  profile?: Partial<NonNullable<AiControlState['profile']>> & {
    current?: Record<string, string | number | boolean | undefined>;
  };
  plan?: Partial<NonNullable<AiControlState['plan']>> & {
    diff_summary?: string[];
    warnings?: string[];
    conflicts?: string[];
    recommendations?: string[];
    changes?: Record<string, unknown>;
    local_preview?: boolean;
  } | null;
  routing?: Partial<NonNullable<AiControlState['routing']>>;
};

export type ServerConfigLike = Partial<ServerConfig>;

export interface DiagnosticEventLike {
  /** ISO 문자열 또는 epoch(ms) */
  at?: string | number;
  kind?: string;
  message?: string;
  detail?: string;
}

export interface DiagnosticEnvironmentLike {
  userAgent?: string;
  viewport?: string;
  language?: string;
  url?: string;
  platform?: string;
}

export interface DiagnosticLogInput {
  version?: string;
  now?: Date;
  state?: AiControlStateLike | null;
  config?: ServerConfigLike | null;
  events?: DiagnosticEventLike[];
  environment?: DiagnosticEnvironmentLike;
  extra?: Record<string, string | number | boolean | null | undefined>;
}

// ---------------------------------------------------------------------------
// 비밀값 마스킹 (Blob 생성 전 필수)
// ---------------------------------------------------------------------------

const TOKEN_PATTERNS: RegExp[] = [
  /\bsk-ant-[A-Za-z0-9_-]{8,}/gi,
  /\bsk-(?:proj-|live-|test-|svcacct-)?[A-Za-z0-9_-]{8,}/gi,
  /\bgsk_[A-Za-z0-9_-]{8,}/gi,
  /\bAIza[0-9A-Za-z_-]{10,}/g,
  /\bxai-[A-Za-z0-9_-]{8,}/gi,
  /\bgh[pousr]_[A-Za-z0-9]{10,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{10,}/g,
  /\bhf_[A-Za-z0-9]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g,
];

const AUTH_SCHEME_RE = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{4,}/gi;
const AUTHORIZATION_HEADER_RE = /\b(Authorization\s*[:=]\s*)[^\r\n]+/gi;
const URL_USERINFO_RE = /\b([a-z][a-z0-9+.-]*:\/\/)([^/\s:@]+):([^/\s@]+)@/gi;
const BARE_USERINFO_RE = /(?<![A-Za-z0-9])([A-Za-z0-9._-]+):([^/\s@:]+)@(?=[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
const QUERY_SECRET_RE =
  /([?&](?:key|api[_-]?key|apikey|token|access[_-]?token|refresh[_-]?token|secret|auth|password|pin|signature|sig)=)[^&#\s]*/gi;

const SECRET_KEY_NAMES = [
  'x-api-key',
  'x-goog-api-key',
  'api[_-]?key',
  'apikey',
  'secret[_-]?key',
  'client[_-]?secret',
  'private[_-]?key',
  'access[_-]?token',
  'refresh[_-]?token',
  'id[_-]?token',
  'auth[_-]?token',
  'session[_-]?token',
  'secret',
  'token',
  'password',
  'passwd',
  'pwd',
  'passcode',
  'pin[_-]?code',
  'pin',
  'otp',
  'session[_-]?id',
  'sessionid',
  'credential',
  'credentials',
].join('|');

const ASSIGN_SECRET_RE = new RegExp(
  String.raw`((?:["'])?(?<![A-Za-z0-9])(?:` +
    SECRET_KEY_NAMES +
    String.raw`)\b(?:["'])?\s*[:=]\s*)(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^\s,;{}'"\]]+))`,
  'gi',
);

// 이미 마스킹된 [REDACTED] 를 다른 규칙이 다시 건드리지 않도록 잠시 숨기는 표식
const PROTECT_START = '\uE000';
const PROTECT_END = '\uE001';

const KOREAN_SECRET_RE =
  /((?:API\s*키|비밀번호|비밀\s*번호|비밀\s*키|인증\s*키|액세스\s*토큰|토큰|핀\s*번호)\s*[:：=]\s*)(["']?)([^\s,;]+)\2/gi;

const PIN_WORD_RE = /\b(pin|passcode|otp)\b\s*(?:is\s+|[:=]\s*|\s+)(\d{4,10})\b/gi;

/**
 * 문자열 안의 모든 비밀값(API 키·PIN·토큰·Bearer 헤더 등)을 [REDACTED] 로 바꾼다.
 * 이미 [REDACTED] 로 바뀐 값은 그대로 둔다(멱등).
 */
export function maskSecrets(input: string): string {
  let text = String(input ?? '');
  if (!text) return text;

  // 이미 [REDACTED] 인 부분은 임시 표식으로 숨겨 멱등성을 보장한다.
  text = text.replace(/\[REDACTED\]/g, `${PROTECT_START}REDACTED${PROTECT_END}`);

  // 1) Authorization 헤더 전체 (Bearer 뒤 토큰 포함)
  text = text.replace(AUTHORIZATION_HEADER_RE, (_m: string, prefix: string) => `${prefix}${REDACTED}`);
  // 2) Bearer / Basic 스킴 토큰
  text = text.replace(AUTH_SCHEME_RE, (_m: string, scheme: string) => `${scheme} ${REDACTED}`);
  // 3) URL 자격 증명 (https://user:pass@host · user:pass@host)
  text = text.replace(URL_USERINFO_RE, (_m: string, scheme: string, user: string) => `${scheme}${user}:${REDACTED}@`);
  text = text.replace(BARE_USERINFO_RE, (_m: string, user: string) => `${user}:${REDACTED}@`);
  // 4) 쿼리 문자열의 key/token/secret/pin 등
  text = text.replace(QUERY_SECRET_RE, (_m: string, prefix: string) => `${prefix}${REDACTED}`);
  // 5) key: value / key=value 형태 (JSON 따옴표 · ENV_VAR_API_KEY= 포함)
  text = text.replace(
    ASSIGN_SECRET_RE,
    (_m: string, prefix: string, dq?: string, sq?: string, bare?: string) => {
      const value = dq ?? sq ?? bare ?? '';
      if (value.includes(PROTECT_START)) return _m;
      if (dq !== undefined) return `${prefix}"${REDACTED}"`;
      if (sq !== undefined) return `${prefix}'${REDACTED}'`;
      return `${prefix}${REDACTED}`;
    },
  );
  // 6) 한국어 라벨 (API 키: ..., 비밀번호=...)
  text = text.replace(KOREAN_SECRET_RE, (_m: string, prefix: string, quote?: string) =>
    `${prefix}${quote ?? ''}${REDACTED}${quote ?? ''}`,
  );
  // 7) PIN 1234 형태
  text = text.replace(PIN_WORD_RE, (_m: string, word: string) => `${word} ${REDACTED}`);
  // 8) 알려진 키 접두 패턴 (남은 것 전부)
  for (const pattern of TOKEN_PATTERNS) {
    text = text.replace(pattern, REDACTED);
  }
  return text.replace(new RegExp(`${PROTECT_START}REDACTED${PROTECT_END}`, 'g'), REDACTED);
}

// ---------------------------------------------------------------------------
// 포맷 도우미
// ---------------------------------------------------------------------------

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** 로컬 시각 기준 YYYYMMDD_HHMMSS */
export function formatLocalStamp(date: Date): string {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return (
    `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}` +
    `_${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`
  );
}

export function formatLocalDateTime(date: Date): string {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return (
    `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ` +
    `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
  );
}

export function makeDiagnosticFilename(now: Date = new Date()): string {
  return `${DIAGNOSTIC_FILENAME_PREFIX}-${formatLocalStamp(now)}.log`;
}

function inline(value: unknown): string {
  if (value === null || value === undefined) return '(none)';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number' || typeof value === 'string') {
    return String(value).replace(/[\r\n]+/g, ' ').trim();
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function boolStr(value: unknown): string {
  return value === true ? 'true' : value === false ? 'false' : 'false';
}

function listInline(items: unknown): string {
  if (!Array.isArray(items) || items.length === 0) return '(none)';
  return items.map((it) => inline(it)).join(', ');
}

function appendList(lines: string[], title: string, items: string[] | undefined): void {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) {
    lines.push(`${title}: (none)`);
    return;
  }
  lines.push(`${title} (${list.length}):`);
  for (const item of list) lines.push(`  - ${inline(item)}`);
}

// ---------------------------------------------------------------------------
// 로그 본문 생성
// ---------------------------------------------------------------------------

interface ResolvedEnvironment {
  userAgent: string;
  viewport: string;
  language: string;
  platform: string;
  url: string;
}

function resolveEnvironment(override?: DiagnosticEnvironmentLike): ResolvedEnvironment {
  const hasNavigator = typeof navigator !== 'undefined';
  const w = typeof window !== 'undefined' ? window : undefined;
  const navPlatform =
    hasNavigator && typeof (navigator as Navigator & { platform?: string }).platform === 'string'
      ? String((navigator as Navigator & { platform?: string }).platform)
      : '';
  const viewport =
    w && typeof w.innerWidth === 'number' && typeof w.innerHeight === 'number'
      ? `${w.innerWidth}x${w.innerHeight} @ dpr ${typeof w.devicePixelRatio === 'number' ? w.devicePixelRatio : 1}`
      : 'unknown';
  return {
    userAgent: override?.userAgent ?? (hasNavigator && navigator.userAgent ? navigator.userAgent : 'unknown'),
    viewport: override?.viewport ?? viewport,
    language: override?.language ?? (hasNavigator && navigator.language ? navigator.language : 'unknown'),
    platform: override?.platform ?? navPlatform,
    url: override?.url ?? (w && w.location ? w.location.href : ''),
  };
}

function appendAiState(lines: string[], state: AiControlStateLike | null | undefined): void {
  lines.push('');
  lines.push('[AI Control State]');
  if (!state) {
    lines.push('(no state provided)');
    return;
  }
  lines.push(`mode: ${inline(state.mode ?? '(unknown)')}`);
  lines.push(`connectionStatus: ${inline(state.connectionStatus ?? '(unknown)')}`);
  lines.push(`connectionTestState: ${inline(state.connectionTestState ?? 'idle')}`);
  if (state.connectionTestMessage) lines.push(`connectionTestMessage: ${inline(state.connectionTestMessage)}`);
  lines.push(`provider: ${inline(state.provider ?? '(unknown)')}`);
  lines.push(`model: ${inline(state.model || '(default)')}`);
  lines.push(`baseUrl: ${inline(state.baseUrl || '(default)')}`);
  // apiKey 원문은 절대 쓰지 않는다 — 설정 여부만 남긴다.
  lines.push(`apiKey: ${REDACTED} (set: ${state.apiKey ? 'yes' : 'no'})`);
  lines.push(`noCap: ${boolStr(state.noCap)}`);
  lines.push(`budget: ${inline(state.budget ?? '(unknown)')}`);
  lines.push(`autoDiagnose: ${boolStr(state.autoDiagnose)}`);
  lines.push(`optInAiDelegate: ${boolStr(state.optInAiDelegate)}`);
  lines.push(`previewStale: ${boolStr(state.previewStale)}`);
  lines.push(`previewBusy: ${boolStr(state.previewBusy)}`);
  lines.push(`lastBackupId: ${inline(state.lastBackupId ?? '(none)')}`);
  lines.push(`lastActionAt: ${inline(state.lastActionAt ?? '(none)')}`);
  if (state.lastActionMessage) lines.push(`lastActionMessage: ${inline(state.lastActionMessage)}`);
  lines.push(`autoFixCount: ${typeof state.autoFixCount === 'number' ? state.autoFixCount : 0}`);
  if (state.autoFixNotice) lines.push(`autoFixNotice: ${inline(state.autoFixNotice)}`);
  if (state.autoFixNoticeAt) lines.push(`autoFixNoticeAt: ${inline(state.autoFixNoticeAt)}`);

  const routing = state.routing;
  if (routing) {
    lines.push(
      `routing: enabled=${boolStr(routing.enabled)} ` +
        `light=${inline(routing.lightProvider ?? '-')}:${inline(routing.lightModel || '(default)')} ` +
        `strong=${inline(routing.strongProvider ?? '-')}:${inline(routing.strongModel || '(default)')}`,
    );
  }

  const profile = state.profile;
  if (profile) {
    lines.push(
      `profile: RAM=${inline(profile.totalRamGb ?? '?')}GB ` +
        `cores=${inline(profile.cpuCores ?? '?')} ` +
        `expectedPlayers=${inline(profile.expectedPlayers ?? '?')} ` +
        `paper=${inline(profile.paperVersion ?? '?')} ` +
        `clientMix=${inline(profile.clientMix ?? '?')} ` +
        `platform=${inline(profile.platform ?? '?')}`,
    );
    lines.push(`profile.plugins: ${listInline(profile.plugins)}`);
    lines.push(`profile.mods: ${listInline(profile.mods)}`);
    if (profile.tabBuild) lines.push(`profile.tabBuild: ${inline(profile.tabBuild)}`);
    const current = profile.current ?? {};
    const keys = Object.keys(current);
    lines.push(`profile.current (${keys.length}):`);
    for (const key of keys) lines.push(`  ${key} = ${inline(current[key])}`);
  }

  const plan = state.plan;
  lines.push(`plan: ${plan ? 'present' : '(none)'}`);
  if (plan) {
    lines.push(
      `plan.mode: ${inline(plan.mode ?? '-')} (effective: ${inline(plan.mode_effective ?? '-')}) ` +
        `localPreview=${boolStr(plan.local_preview)}`,
    );
    if (plan.profile_summary) lines.push(`plan.profile_summary: ${inline(plan.profile_summary)}`);
    if (plan.ai) {
      lines.push(
        `plan.ai: used=${boolStr(plan.ai.used)} provider=${inline(plan.ai.provider ?? '-')} ` +
          `model=${inline(plan.ai.model ?? '-')} noCap=${boolStr(plan.ai.no_cap)}`,
      );
      if (plan.ai.diagnosis) lines.push(`plan.ai.diagnosis: ${inline(plan.ai.diagnosis)}`);
      if (plan.ai.rationale) lines.push(`plan.ai.rationale: ${inline(plan.ai.rationale)}`);
    }
    if (plan.fallback) {
      lines.push(
        `plan.fallback: used=${boolStr(plan.fallback.used)}` +
          (plan.fallback.reason ? ` reason=${inline(plan.fallback.reason)}` : ''),
      );
    }
    if (plan.delegation) {
      lines.push(
        `plan.delegation: requested=${boolStr(plan.delegation.requested)} ` +
          `accepted=${boolStr(plan.delegation.accepted)} optIn=${boolStr(plan.delegation.opt_in)} ` +
          `applied=[${listInline(plan.delegation.applied_keys)}]`,
      );
      if (plan.delegation.reason) lines.push(`plan.delegation.reason: ${inline(plan.delegation.reason)}`);
    }
    if (plan.validation) {
      const errors = Array.isArray(plan.validation.errors) ? plan.validation.errors : [];
      lines.push(`plan.validation: ok=${boolStr(plan.validation.ok)} errors=${errors.length}`);
      for (const err of errors) {
        lines.push(`  - ${inline(err.key)} ${inline(err.code)}: ${inline(err.message)}`);
      }
      if (Array.isArray(plan.validation.blocked_actions) && plan.validation.blocked_actions.length > 0) {
        lines.push(`plan.validation.blocked_actions: ${listInline(plan.validation.blocked_actions)}`);
      }
    }
    if (plan.changes && typeof plan.changes === 'object') {
      const entries = Object.entries(plan.changes);
      lines.push(`plan.changes (${entries.length}):`);
      for (const [k, v] of entries) lines.push(`  ${k} = ${inline(v)}`);
    }
    appendList(lines, 'plan.warnings', plan.warnings);
    appendList(lines, 'plan.conflicts', plan.conflicts);
    appendList(lines, 'plan.recommendations', plan.recommendations);
    appendList(lines, 'plan.preview diff summary', plan.diff_summary);
  }
}

function appendConfig(lines: string[], config: ServerConfigLike | null | undefined): void {
  lines.push('');
  lines.push('[Server Builder Config]');
  if (!config) {
    lines.push('(no config provided)');
    return;
  }
  lines.push(`serverName: ${inline(config.serverName ?? '(unset)')}`);
  lines.push(`motd: ${inline(config.motd ?? '(unset)')}`);
  lines.push(`mcVersion: ${inline(config.mcVersion ?? '-')}  platform: ${inline(config.platform ?? '-')}  authMode: ${inline(config.authMode ?? '-')}`);
  lines.push(`javaPort: ${inline(config.javaPort ?? '-')}  bedrockPort: ${inline(config.bedrockPort ?? '-')}  bedrockPrefix: ${inline(config.bedrockPrefix ?? '-')}`);
  lines.push(`networkMode: ${inline(config.networkMode ?? '-')}  publicHost: ${inline(config.publicHost || '(none)')}`);
  lines.push(
    `ramGb: ${inline(config.ramGb ?? '-')}  maxPlayers: ${inline(config.maxPlayers ?? '-')}  ` +
      `difficulty: ${inline(config.difficulty ?? '-')}  gamemode: ${inline(config.gamemode ?? '-')}`,
  );
  lines.push(
    `viewDistance: ${inline(config.viewDistance ?? '-')}  simulationDistance: ${inline(config.simulationDistance ?? '-')}  ` +
      `optimizationPreset: ${inline(config.optimizationPreset ?? '-')}  compressionLevel: ${inline(config.compressionLevel ?? '-')}`,
  );
  lines.push(
    `flags: allowFlight=${boolStr(config.allowFlight)} showCooldown=${inline(config.showCooldown ?? '-')} ` +
      `allowNetherRoof=${boolStr(config.allowNetherRoof)} acceptEula=${boolStr(config.acceptEula)} includeJars=${boolStr(config.includeJars)}`,
  );
  lines.push(
    `plugins: viaVersion=${boolStr(config.includeViaVersion)} viaBackwards=${boolStr(config.includeViaBackwards)} ` +
      `skinsRestorer=${boolStr(config.includeSkinsRestorer)} chunky=${boolStr(config.includeChunky)} ` +
      `spark=${boolStr(config.includeSpark)} tab=${boolStr(config.includeTab)}`,
  );
}

function appendEvents(lines: string[], events: DiagnosticEventLike[] | undefined): void {
  lines.push('');
  const list = Array.isArray(events) ? events : [];
  lines.push(`[Recent UI / Action Events] (${Math.min(list.length, MAX_EVENTS)} of ${list.length})`);
  if (list.length === 0) {
    lines.push('(none)');
    return;
  }
  const recent = list.slice(-MAX_EVENTS);
  recent.forEach((ev, index) => {
    const at = ev.at === undefined ? '' : `[${inline(ev.at)}] `;
    const kind = ev.kind ? `${inline(ev.kind)}: ` : '';
    const detail = ev.detail ? ` | ${inline(ev.detail)}` : '';
    lines.push(`${index + 1}. ${at}${kind}${inline(ev.message ?? '')}${detail}`);
  });
}

/**
 * 진단 로그 본문(평문 문자열)을 만든다. 결과 전체에 maskSecrets 를 한 번 더 적용한다.
 */
export function buildDiagnosticLog(input: DiagnosticLogInput = {}): string {
  const now = input.now instanceof Date && !Number.isNaN(input.now.getTime()) ? input.now : new Date();
  const version = input.version || APP_VERSION;
  const env = resolveEnvironment(input.environment);

  const lines: string[] = [];
  lines.push('============================================================');
  lines.push(' CrossPlay Diagnostic Log');
  lines.push('============================================================');
  lines.push(`App Version: ${inline(version)}`);
  lines.push(`Generated At: ${now.toISOString()} (local ${formatLocalDateTime(now)})`);
  lines.push(`User Agent: ${inline(env.userAgent)}`);
  lines.push(`Viewport: ${inline(env.viewport)}`);
  lines.push(`Language: ${inline(env.language)}`);
  if (env.platform) lines.push(`Platform: ${inline(env.platform)}`);
  if (env.url) lines.push(`Page: ${inline(env.url)}`);

  appendAiState(lines, input.state);
  appendConfig(lines, input.config);
  appendEvents(lines, input.events);

  if (input.extra && Object.keys(input.extra).length > 0) {
    lines.push('');
    lines.push('[Extra]');
    for (const [key, value] of Object.entries(input.extra)) {
      lines.push(`${key}: ${inline(value)}`);
    }
  }

  lines.push('');
  lines.push('[End of Log]');
  return `${maskSecrets(lines.join('\n'))}\n`;
}

// ---------------------------------------------------------------------------
// 다운로드 (Blob + <a download> + URL.revokeObjectURL)
// ---------------------------------------------------------------------------

export function sanitizeLogFilename(filename: string): string {
  let name = String(filename ?? '')
    .trim()
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^[._]+/, '');
  if (!name) name = `${DIAGNOSTIC_FILENAME_PREFIX}.log`;
  if (!name.toLowerCase().endsWith('.log')) name += '.log';
  return name;
}

function scheduleRevoke(url: string): void {
  if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') return;
  const setTimer =
    typeof window !== 'undefined' && typeof window.setTimeout === 'function'
      ? window.setTimeout.bind(window)
      : setTimeout;
  setTimer(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}

/**
 * 표준 Blob + <a download> 로 .log 파일을 내려받고, 잠시 뒤 ObjectURL 을 해제한다.
 */
export function triggerLogDownload(content: string, filename: string, doc?: Document): void {
  const targetDoc = doc ?? document;
  const safeName = sanitizeLogFilename(filename);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  let anchor: HTMLAnchorElement | null = null;
  try {
    anchor = targetDoc.createElement('a');
    anchor.href = url;
    anchor.download = safeName;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    targetDoc.body.appendChild(anchor);
    anchor.click();
  } finally {
    if (anchor && anchor.parentNode) anchor.parentNode.removeChild(anchor);
    scheduleRevoke(url);
  }
}

/**
 * 로그를 만들고 곧바로 다운로드한다. 만든 파일 이름과 내용을 돌려준다.
 */
export function downloadDiagnosticLog(
  input: DiagnosticLogInput = {},
  doc?: Document,
): { filename: string; content: string } {
  const now = input.now instanceof Date && !Number.isNaN(input.now.getTime()) ? input.now : new Date();
  const content = buildDiagnosticLog({ ...input, now });
  const filename = makeDiagnosticFilename(now);
  triggerLogDownload(content, filename, doc);
  return { filename, content };
}
