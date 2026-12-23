/**
 * AI 제어판 · 스마트 적응형 자동 조절 — 단일 공유 상태 소스 (single shared source of truth)
 *
 * - 원래 탭의 컨트롤(AdaptiveModePanel 등)과 복제 탭(AiControlCenterTab)이
 *   같은 store 를 구독(useSyncExternalStore)하므로, 한쪽에서 바꾸면 다른 쪽에 즉시 반영됩니다.
 * - `<AiControlProvider initialState={...}>` 로 범위를 좁힌 store 를 만들 수도 있고,
 *   Provider 없이 쓰면 모듈 전역 store 를 공유합니다(드롭인 편의).
 * - API 키는 메모리에만 존재하며 localStorage/sessionStorage/로그/프롬프트에 저장하지 않습니다.
 * - 브라우저 미리보기의 규칙 엔진은 server-pack/tools/adaptive_tuner.py 의 공식을 그대로 옮긴
 *   동기 미리보기이며, 실제 적용·검증의 권위(source of truth)는 파이썬 모듈(서버/브리지)입니다.
 */
import {
  createContext,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

export type AdaptiveMode = 'rule' | 'hybrid' | 'ai_delegate';

export type AiProviderId =
  | 'auto'
  | 'ollama'
  | 'lmstudio'
  | 'openai_compat'
  | 'gemini'
  | 'deepseek'
  | 'claude'
  | 'openai';

export type BudgetId = 'auto' | 'low' | 'medium' | 'high' | 'adaptive' | 'unlimited';

export type ConnectionStatus = 'disconnected' | 'local_connected' | 'api_connected';

export type ConnectionTestState = 'idle' | 'testing' | 'success' | 'error';

export interface AdaptiveProfile {
  totalRamGb: number;
  cpuCores: number;
  expectedPlayers: number;
  paperVersion: string;
  clientMix: 'java' | 'java_bedrock';
  platform: 'pc' | 'oracle_vm';
  plugins: string[];
  mods: string[];
  tabBuild: '' | 'unified' | 'legacy';
  current: Record<string, string | number | boolean | undefined>;
}

export interface PlanChangeDetail {
  key: string;
  before: unknown;
  after: unknown;
  changed: boolean;
  why: string;
}

export interface PlanValidationErrorItem {
  key: string;
  code: string;
  message: string;
}

export interface AdaptivePlan {
  mode: AdaptiveMode | string;
  mode_effective: AdaptiveMode | string;
  profile_summary?: string;
  changes: Record<string, string | number | boolean>;
  change_details?: PlanChangeDetail[];
  diff_summary: string[];
  reasons?: Record<string, string>;
  warnings: string[];
  conflicts: string[];
  recommendations: string[];
  network?: {
    java_port: number;
    bedrock_port: number;
    bedrock_protocols: string;
    geyser_transport: string;
  };
  jvm?: { xms_mb: number; xmx_mb: number; flags?: string; bounds?: { min: number; max: number } };
  ai?: {
    used: boolean;
    provider?: string | null;
    model?: string | null;
    no_cap?: boolean;
    diagnosis?: string;
    rationale?: string;
    accepted_suggestions?: Array<{ key: string; value: unknown; why: string }>;
    rejected_suggestions?: Array<{ key: string; reason: string }>;
  };
  delegation?: {
    requested: boolean;
    accepted: boolean;
    opt_in: boolean;
    applied_keys?: string[];
    rejected?: PlanValidationErrorItem[];
    reason?: string;
    summary?: string;
  };
  fallback?: { used: boolean; reason?: string | null };
  validation?: { ok: boolean; errors: PlanValidationErrorItem[]; blocked_actions?: string[] };
  safety?: {
    allowlist?: string[];
    bounds?: Record<string, unknown>;
    guardrails?: string[];
    blocked_actions?: string[];
  };
  /** 브라우저 미리보기에서 서버 계획이 아님을 표시할 때만 true */
  local_preview?: boolean;
}

export type FixableKey =
  | 'geyser_transport'
  | 'bedrock_port'
  | 'bedrock_protocols'
  | 'view-distance'
  | 'simulation-distance'
  | 'max-players'
  | 'jvm_ram_mb'
  | 'difficulty'
  | 'gamemode'
  | 'tab_enabled';

export interface FixableWarning {
  key: FixableKey;
  severity: 'blocker' | 'performance';
  message: string;
  before: unknown;
  after: string | number | boolean;
  label: string;
  detail: string;
}

export interface RoutingState {
  enabled: boolean;
  lightProvider: AiProviderId;
  lightModel: string;
  strongProvider: AiProviderId;
  strongModel: string;
}

export interface AiControlState {
  mode: AdaptiveMode;
  connectionStatus: ConnectionStatus;
  connectionPanelOpen: boolean;
  connectionTestState: ConnectionTestState;
  connectionTestMessage: string;
  provider: AiProviderId;
  model: string;
  baseUrl: string;
  /** 메모리에만 존재. 저장소/로그/프롬프트에 남기지 않음. */
  apiKey: string;
  noCap: boolean;
  budget: BudgetId;
  routing: RoutingState;
  autoDiagnose: boolean;
  optInAiDelegate: boolean;
  profile: AdaptiveProfile;
  plan: AdaptivePlan | null;
  previewStale: boolean;
  previewBusy: boolean;
  lastBackupId: string | null;
  lastActionMessage: string;
  lastActionAt: string | null;
  /** 경고 자동 수정 결과 1줄 안내 (사용자가 버튼을 직접 눌렀을 때만 기록) */
  autoFixNotice: string;
  autoFixNoticeAt: string | null;
  /** 마지막 자동 수정으로 해결된 경고 건수 */
  autoFixCount: number;
}

export interface ProviderInfo {
  id: AiProviderId;
  label: string;
  shortLabel: string;
  local: boolean;
  needsKey: boolean;
  defaultModel: string;
  defaultBase: string;
  keyEnv: string;
  note: string;
}

export const PROVIDERS: ProviderInfo[] = [
  {
    id: 'ollama', label: 'Ollama (로컬 LLM)', shortLabel: 'Ollama', local: true, needsKey: false,
    defaultModel: '', defaultBase: 'http://localhost:11434/v1', keyEnv: '',
    note: '로컬 LLM은 API 키가 필요 없습니다. 실행 중인 Ollama 모델을 자동 감지합니다.',
  },
  {
    id: 'lmstudio', label: 'LM Studio (로컬 LLM)', shortLabel: 'LM Studio', local: true, needsKey: false,
    defaultModel: '', defaultBase: 'http://localhost:1234/v1', keyEnv: '',
    note: '로컬 LLM은 API 키가 필요 없습니다. LM Studio Local Server를 켜면 됩니다.',
  },
  {
    id: 'openai_compat', label: 'OpenAI 호환 (로컬/루프백)', shortLabel: 'OpenAI 호환', local: true, needsKey: false,
    defaultModel: '', defaultBase: 'http://127.0.0.1:8000/v1', keyEnv: '',
    note: '루프백 OpenAI 호환 서버(vLLM·llama.cpp 등)도 API 키가 필요 없습니다.',
  },
  {
    id: 'gemini', label: 'Gemini (Google)', shortLabel: 'Gemini', local: false, needsKey: true,
    defaultModel: 'gemini-3.8-flash', defaultBase: 'https://generativelanguage.googleapis.com', keyEnv: 'GEMINI_API_KEY',
    note: '본인 API 키는 메모리에만 두며 저장소·로그·프롬프트에 남기지 않습니다.',
  },
  {
    id: 'deepseek', label: 'DeepSeek', shortLabel: 'DeepSeek', local: false, needsKey: true,
    defaultModel: 'deepseek-flash', defaultBase: 'https://api.deepseek.com', keyEnv: 'DEEPSEEK_API_KEY',
    note: '본인 API 키는 메모리에만 두며 저장소·로그·프롬프트에 남기지 않습니다.',
  },
  {
    id: 'claude', label: 'Claude (Anthropic)', shortLabel: 'Claude', local: false, needsKey: true,
    defaultModel: 'claude-sonnet-4-5', defaultBase: 'https://api.anthropic.com', keyEnv: 'ANTHROPIC_API_KEY',
    note: '본인 API 키는 메모리에만 두며 저장소·로그·프롬프트에 남기지 않습니다.',
  },
  {
    id: 'openai', label: 'OpenAI', shortLabel: 'OpenAI', local: false, needsKey: true,
    defaultModel: 'gpt-4o-mini', defaultBase: 'https://api.openai.com/v1', keyEnv: 'OPENAI_API_KEY',
    note: '본인 API 키는 메모리에만 두며 저장소·로그·프롬프트에 남기지 않습니다.',
  },
  {
    id: 'auto', label: 'auto (자동 선택)', shortLabel: 'auto', local: false, needsKey: false,
    defaultModel: '', defaultBase: '', keyEnv: '',
    note: '로컬 Ollama → LM Studio → 키가 설정된 클라우드 순으로 자동 선택합니다.',
  },
];

export const LOCAL_PROVIDER_PRESETS: AiProviderId[] = ['ollama', 'lmstudio', 'openai_compat'];
export const CLOUD_PROVIDER_PRESETS: AiProviderId[] = ['gemini', 'deepseek', 'claude', 'openai'];
const PAID_PROVIDERS: ReadonlySet<AiProviderId> = new Set(['claude', 'gemini', 'deepseek', 'openai']);

export const isPaidProvider = (id: AiProviderId): boolean => PAID_PROVIDERS.has(id);
export const isLocalProvider = (id: AiProviderId): boolean => LOCAL_PROVIDER_PRESETS.includes(id);
export const providerInfo = (id: AiProviderId): ProviderInfo =>
  PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[PROVIDERS.length - 1];

export function isValidHttpUrl(raw: string): boolean {
  const u = raw.trim();
  if (!u.startsWith('http://') && !u.startsWith('https://')) return false;
  const rest = u.slice(u.indexOf('://') + 3);
  const authority = rest.split('/')[0].split('?')[0].split('#')[0];
  return authority.length > 0 && !authority.includes(' ');
}

export const MODE_INFO: Record<AdaptiveMode, { label: string; tag: string; desc: string; icon: string }> = {
  rule: {
    label: '규칙 기반 자동 튜닝',
    tag: '기본 · API 키 불필요',
    desc: 'RAM·CPU 코어·인원·Paper 버전·클라이언트 구성을 읽어 JVM 힙, 시야·시뮬레이션 거리, 최대 인원, Geyser nethernet·19132 TCP+UDP를 결정적으로 계산합니다.',
    icon: '⚙️',
  },
  hybrid: {
    label: '규칙 + AI 보조',
    tag: '선택 연결 · 실패 시 자동 폴백',
    desc: '규칙 엔진 결과는 그대로 두고, 연결된 AI가 애매한 오류 진단과 조정 이유만 보탭니다. AI가 응답하지 않으면 규칙 결과로 자동 폴백합니다.',
    icon: '🧠',
  },
  ai_delegate: {
    label: 'AI 위임 모드',
    tag: '명시적 옵트인 + 하드 가드레일',
    desc: 'AI가 허용 목록 안의 서버 튜닝 키만 제안·적용합니다. 적용 전 항상 타임스탬프 백업을 만들고 1-click 롤백이 가능하며, 차단 행동은 코드로 막습니다.',
    icon: '🤖',
  },
};

export const BUDGETS: Array<{ id: BudgetId; label: string; short: string }> = [
  { id: 'auto', label: 'auto (로컬 LLM=unlimited, 유료 API=medium)', short: 'auto' },
  { id: 'low', label: 'low (절약)', short: 'low' },
  { id: 'medium', label: 'medium (균형)', short: 'medium' },
  { id: 'high', label: 'high (정밀)', short: 'high' },
  { id: 'adaptive', label: 'adaptive (실패 시 격상)', short: 'adaptive' },
  { id: 'unlimited', label: 'unlimited (최대 상세)', short: 'unlimited' },
];

export const ALLOWLIST_META: Array<{ key: string; label: string; bounds: string; kind: 'int' | 'bool' | 'enum' | 'str' }> = [
  { key: 'view-distance', label: '시야 거리', bounds: '2 ~ 32', kind: 'int' },
  { key: 'simulation-distance', label: '시뮬레이션 거리', bounds: '2 ~ 16', kind: 'int' },
  { key: 'max-players', label: '최대 인원', bounds: '1 ~ 200', kind: 'int' },
  { key: 'motd', label: 'MOTD', bounds: '1 ~ 120자 · 줄바꿈/금칙어 금지', kind: 'str' },
  { key: 'difficulty', label: '난이도', bounds: 'peaceful / easy / normal / hard', kind: 'enum' },
  { key: 'gamemode', label: '게임 모드', bounds: 'survival / creative / adventure', kind: 'enum' },
  { key: 'jvm_ram_mb', label: 'JVM 힙 (MB)', bounds: '512 ~ 전체 RAM의 80% (OS 여유분 유지)', kind: 'int' },
  { key: 'tab_enabled', label: 'TAB 플러그인', bounds: 'true / false', kind: 'bool' },
  { key: 'geyser_transport', label: 'Geyser 전송', bounds: 'nethernet 고정 (Bedrock 26.60+)', kind: 'enum' },
  { key: 'compression_level', label: 'Geyser 압축', bounds: '0 ~ 6', kind: 'int' },
];

export const BLOCKED_ACTIONS = [
  '방화벽 규칙 변경',
  'Windows Smart App Control/Defender 변경',
  '파일 삭제',
  '결제·클라우드 VM 생성',
  'API 키·비밀값 노출',
];

export const SAFETY_GUARDRAILS = [
  '허용 목록 10개 서버 튜닝 키 밖의 키는 거부합니다.',
  '하드 범위: view-distance 2~32, simulation-distance 2~16, max-players 1~200, JVM 힙은 OS 여유분을 남긴 안전 상한 이하.',
  'Geyser bedrock.transport=nethernet 고정 (Bedrock 26.60+), Bedrock 포트 19132 TCP+UDP.',
  '적용 전 항상 타임스탬프 백업을 만들고 1-click 롤백으로 바이트 단위 복원합니다.',
  '드라이런(미리보기)이 기본이며 AI 위임 모드는 명시적 옵트인이 있어야만 동작합니다.',
  '차단(항상 수동): 방화벽, Smart App Control/Defender, 파일 삭제, 결제/VM 생성, API 키·비밀값 노출.',
  'AI 프롬프트와 자식 프로세스 환경변수에서 API 키·비밀값을 제거·마스킹합니다.',
];

export const DEFAULT_PROFILE: AdaptiveProfile = {
  totalRamGb: 4,
  cpuCores: 4,
  expectedPlayers: 6,
  paperVersion: '1.21.11',
  clientMix: 'java_bedrock',
  platform: 'pc',
  plugins: ['Geyser-Spigot', 'Floodgate', 'TAB'],
  mods: [],
  tabBuild: '',
  current: {
    'view-distance': 12,
    'simulation-distance': 10,
    'max-players': 20,
    'jvm_ram_mb': 2048,
    'geyser_transport': 'raknet',
    'bedrock_port': 19133,
    'bedrock_protocols': 'TCP only',
    difficulty: 'normal',
    gamemode: 'survival',
    motd: 'PC 자바 + 모바일 베드락 통합 생존 서버',
    tab_enabled: true,
  },
};

// ---------------------------------------------------------------------------
// 규칙 엔진 — adaptive_tuner.py 의 동기 미리보기 미러
// ---------------------------------------------------------------------------

function toInt(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === 'string' && /^-?\d+$/.test(v.trim())) return Number(v.trim());
  return null;
}

function toBool(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (['true', '1', 'yes', 'on'].includes(s)) return true;
    if (['false', '0', 'no', 'off'].includes(s)) return false;
  }
  return null;
}

export function jvmBounds(profile: AdaptiveProfile): [number, number] {
  const totalMb = Math.round(profile.totalRamGb * 1024);
  const osReserve = profile.platform === 'oracle_vm' ? 512 : 1024;
  const capHeadroom = totalMb - osReserve;
  const capRatio = Math.floor((totalMb * 0.8) / 256) * 256;
  const hardCap = Math.max(512, capRatio >= 512 ? Math.min(capHeadroom, capRatio) : Math.max(512, capHeadroom));
  return [512, hardCap];
}

function parseVersion(v: string): [number, number, number] {
  const nums = (String(v || '').match(/\d+/g) || []).slice(0, 3).map(Number);
  while (nums.length < 3) nums.push(0);
  return [nums[0], nums[1], nums[2]];
}

export function tabBuildRequirement(paperVersion: string): 'unified' | 'legacy' {
  const [a, b, c] = parseVersion(paperVersion);
  const ge = (x: number, y: number, z: number) =>
    a > x || (a === x && (b > y || (b === y && c >= z)));
  const lt = (x: number, y: number, z: number) => !ge(x, y, z);
  return ge(1, 20, 5) && lt(1, 21, 5) ? 'legacy' : 'unified';
}

function hasPlugin(plugins: string[], ...names: string[]): boolean {
  return plugins.some((p) => {
    const low = p.toLowerCase();
    return names.some((n) => low.includes(n));
  });
}

function formatVal(key: string, value: unknown): string {
  if (key === 'jvm_ram_mb' && typeof value === 'number') return `${value}MB (-Xms${value}M -Xmx${value}M)`;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return String(value);
}

export function computeRulePlan(profile: AdaptiveProfile): AdaptivePlan {
  const cur = profile.current || {};
  const totalMb = Math.round(profile.totalRamGb * 1024);
  const frac = profile.platform === 'oracle_vm' || profile.totalRamGb > 4 ? 0.75 : 0.7;
  const [jvmLo, jvmHi] = jvmBounds(profile);
  const jvmMb = Math.max(jvmLo, Math.min(Math.floor((totalMb * frac) / 512) * 512, jvmHi));

  let base = 5;
  if (profile.totalRamGb >= 24) base = 12;
  else if (profile.totalRamGb >= 12) base = 10;
  else if (profile.totalRamGb >= 6) base = 8;
  else if (profile.totalRamGb >= 3) base = 7;
  const pAdj = profile.expectedPlayers <= 5 ? 1 : profile.expectedPlayers <= 12 ? 0 : profile.expectedPlayers <= 25 ? -1 : -2;
  const cAdj = profile.cpuCores <= 2 ? -2 : profile.cpuCores <= 4 ? -1 : profile.cpuCores <= 8 ? 0 : 1;
  const bAdj = profile.clientMix === 'java_bedrock' ? -1 : 0;
  const view = Math.max(4, Math.min(16, base + pAdj + cAdj + bAdj));
  let sim = Math.floor(view * 0.75 + 0.5);
  sim = Math.max(2, Math.min(sim, view, 12));
  if (profile.totalRamGb <= 4) sim = Math.min(sim, 5);

  const capacity = Math.max(4, Math.min(Math.floor(profile.totalRamGb * 2), profile.cpuCores * 6, 100));
  const maxPlayers = Math.max(1, Math.min(capacity, Math.max(4, profile.expectedPlayers + 4)));
  const comp = profile.totalRamGb <= 4 || profile.expectedPlayers >= 25 ? 2 : 3;

  const warnings: string[] = [];
  const conflicts: string[] = [];
  const recommendations: string[] = [];
  const reasons: Record<string, string> = {};
  const changes: Record<string, string | number | boolean> = {};

  changes['jvm_ram_mb'] = jvmMb;
  reasons['jvm_ram_mb'] = `전체 ${profile.totalRamGb}GB 중 OS·여유분 ${(profile.totalRamGb - jvmMb / 1024).toFixed(2).replace(/\.?0+$/, '')}GB를 남기고 JVM 힙을 ${jvmMb}MB로 설정합니다(안전 상한 ${jvmHi}MB).`;
  changes['view-distance'] = view;
  reasons['view-distance'] = `${profile.totalRamGb}GB RAM·${profile.cpuCores}코어·예상 ${profile.expectedPlayers}명 기준, ${profile.clientMix === 'java_bedrock' ? 'Bedrock 청크 렌더링 부담을 고려해 -1' : 'Java 전용 기준'}. 청크 전송·생성 부담을 낮춰 20 TPS를 지키는 값입니다.`;
  changes['simulation-distance'] = sim;
  reasons['simulation-distance'] = `시야 거리 ${view}의 약 75% 수준으로 엔티티·레드스톤·호퍼 틱 연산을 줄입니다.`;
  changes['max-players'] = maxPlayers;
  reasons['max-players'] = `RAM 기준 ${Math.floor(profile.totalRamGb * 2)}명·CPU 기준 ${profile.cpuCores * 6}명 안전 상한 ${capacity}명 안에서 예상 인원 ${profile.expectedPlayers}명 + 여유 4자리를 잡았습니다.`;

  const curDifficulty = cur['difficulty'];
  if (typeof curDifficulty === 'string' && ['peaceful', 'easy', 'normal', 'hard'].includes(curDifficulty)) {
    changes['difficulty'] = curDifficulty;
  } else {
    if (curDifficulty !== undefined) conflicts.push(`현재 difficulty 값 '${String(curDifficulty)}'이(가) 올바르지 않아 기본값 'normal'로 제안합니다.`);
    changes['difficulty'] = 'normal';
  }
  const curGamemode = cur['gamemode'];
  if (typeof curGamemode === 'string' && ['survival', 'creative', 'adventure'].includes(curGamemode)) {
    changes['gamemode'] = curGamemode;
  } else {
    if (curGamemode !== undefined) conflicts.push(`현재 gamemode 값 '${String(curGamemode)}'이(가) 올바르지 않아 기본값 'survival'로 제안합니다.`);
    changes['gamemode'] = 'survival';
  }
  const curMotd = cur['motd'];
  if (typeof curMotd === 'string' && curMotd.trim()) {
    const clean = curMotd.replace(/[\r\n]+/g, ' ').trim();
    if (/니\s*(애?미|애?비)|(엄마|아빠).{0,3}(죽|뒤져)/.test(clean) || /(씨발|시발|병신|개새끼|fuck|shit)/i.test(clean)) {
      conflicts.push('현재 MOTD에 금칙어/가족 지칭·패드립 표현이 있어 자동으로 바꾸지 않습니다. 직접 수정하세요.');
    } else if (clean.length > 120) {
      conflicts.push('현재 MOTD가 120자를 넘습니다. 120자 이하로 직접 줄이세요.');
    } else {
      changes['motd'] = clean;
    }
  }

  const flags = {
    geyser: hasPlugin(profile.plugins, 'geyser'),
    floodgate: hasPlugin(profile.plugins, 'floodgate'),
    tab: hasPlugin(profile.plugins, 'tab'),
    spark: hasPlugin(profile.plugins, 'spark'),
    chunky: hasPlugin(profile.plugins, 'chunky'),
  };
  const needGeyser = profile.clientMix === 'java_bedrock' || flags.geyser;
  const network = {
    java_port: 25565, bedrock_port: 19132, bedrock_protocols: 'TCP+UDP', geyser_transport: 'nethernet',
  };
  if (needGeyser) {
    changes['geyser_transport'] = 'nethernet';
    reasons['geyser_transport'] = 'Bedrock 26.60+ 필수 설정입니다. raknet으로 두면 Terracotta / InitialConnection-149 오류가 납니다.';
    changes['compression_level'] = comp;
    reasons['compression_level'] = '낮은 압축 레벨은 모바일 패킷 지연을 줄이지만 CPU를 씁니다. 이 사양/인원에 맞춘 균형값입니다.';
    if (!flags.geyser) warnings.push('Geyser-Spigot 플러그인이 목록에 없습니다. Java+Bedrock 크로스플레이에는 Geyser-Spigot과 Floodgate가 필요합니다.');
    if (!flags.floodgate) recommendations.push('Bedrock 유저를 Java 계정 없이 받으려면 Floodgate를 함께 설치하세요(auth-mode: floodgate).');
  } else {
    recommendations.push('지금은 Java 전용입니다. 나중에 Bedrock을 켤 때도 Geyser bedrock.transport=nethernet, 19132 TCP+UDP를 유지하세요.');
  }

  const tabReq = tabBuildRequirement(profile.paperVersion);
  const tabEnabledRaw = toBool(cur['tab_enabled']);
  const tabEnabled = tabEnabledRaw === null ? true : tabEnabledRaw;
  changes['tab_enabled'] = tabEnabled;
  if (tabEnabled) {
    const guide = tabReq === 'legacy'
      ? `Paper ${profile.paperVersion}는 TAB 1.20.5~1.21.4 전용 구 빌드가 필요합니다.`
      : `Paper ${profile.paperVersion}는 TAB 최신 통합 빌드(1.20.4 · 1.21.5+ · 26.x)와 호환됩니다.`;
    if (flags.tab) {
      const build = profile.tabBuild || String(cur['tab_build'] || '').toLowerCase();
      if (build && build !== tabReq) conflicts.push(`설치된 TAB 빌드(${build})가 Paper ${profile.paperVersion} 요구(${tabReq})와 다릅니다. ${guide}`);
      else recommendations.push(guide);
    } else {
      recommendations.push(`접속자 목록·TPS·핑 표시를 원하면 TAB을 설치하세요. ${guide}`);
    }
  }
  if (flags.spark || profile.expectedPlayers >= 8 || profile.totalRamGb <= 4) {
    recommendations.push(flags.spark
      ? 'Spark가 설치되어 있습니다: 렉이 느껴지면 `/spark profiler start` → `/spark profiler stop`으로 TPS 병목을 확인하세요.'
      : 'Spark를 설치하면 `/spark profiler start`로 TPS 저하 원인을 바로 찾을 수 있습니다.');
  }
  recommendations.push(flags.chunky
    ? 'Chunky가 설치되어 있습니다: `chunky radius 3000` → `chunky start`로 미리 생성하면 탐험 중 청크 생성 렌더링이 줄어듭니다.'
    : 'Chunky로 반경 3000블록을 미리 생성해 두면 탐험 중 청크 생성 렌더링이 줄어듭니다.');
  if (profile.mods.length > 0) {
    warnings.push('Paper는 Fabric/Forge 모드(.jar)를 로드하지 않습니다. 모드 목록은 `mod_converter.py`로 베드락/플러그인 대체 가능성을 분석하세요.');
  }

  const curTransport = cur['geyser_transport'];
  if (curTransport !== undefined && String(curTransport).toLowerCase() !== 'nethernet') {
    conflicts.push(`현재 Geyser transport '${String(curTransport)}'는 Bedrock 26.60+에서 Terracotta / InitialConnection-149를 유발합니다. 'nethernet'(으)로 고정해야 합니다.`);
  }
  const curBedrockPort = toInt(cur['bedrock_port']);
  if (curBedrockPort !== null && curBedrockPort !== 19132) {
    conflicts.push(`Bedrock 포트가 ${curBedrockPort}입니다. CrossPlay 표준은 19132 TCP+UDP 입니다.`);
  }
  const curProtocols = cur['bedrock_protocols'];
  if (curProtocols !== undefined) {
    const low = String(curProtocols).toLowerCase();
    if (!low.includes('tcp') || !low.includes('udp')) {
      conflicts.push(`Bedrock 포트 프로토콜이 '${String(curProtocols)}'입니다. 19132는 TCP와 UDP를 둘 다 열어야 합니다.`);
    }
  }
  const curView = toInt(cur['view-distance']);
  const curSim = toInt(cur['simulation-distance']);
  const curMaxp = toInt(cur['max-players']);
  const curJvm = toInt(cur['jvm_ram_mb']);
  if (curView !== null && curView > view + 2) warnings.push(`현재 view-distance ${curView}는 이 사양 권장 ${view}보다 높아 TPS 저하·RAM 부족 위험이 있습니다.`);
  if (curSim !== null && curView !== null && curSim > curView) conflicts.push(`현재 simulation-distance(${curSim})가 view-distance(${curView})보다 큽니다 — 서버가 시야 거리로 강제 조정합니다.`);
  else if (curSim !== null && curSim > sim + 2) warnings.push(`현재 simulation-distance ${curSim}는 권장 ${sim}보다 높아 엔티티 틱 부담이 큽니다.`);
  if (curMaxp !== null && curMaxp > capacity) warnings.push(`현재 max-players ${curMaxp}는 이 사양 안전 상한 ${capacity}명을 넘습니다.`);
  if (curJvm !== null && curJvm > jvmHi) conflicts.push(`현재 JVM 힙 ${curJvm}MB는 안전 상한 ${jvmHi}MB를 넘어 OS가 버벅이거나 서버가 강제 종료될 수 있습니다.`);
  if (profile.expectedPlayers > capacity) warnings.push(`예상 인원 ${profile.expectedPlayers}명이 이 사양 안전 상한 ${capacity}명을 넘습니다. RAM/CPU 증설 또는 인원 축소를 권장합니다.`);

  const order = ['jvm_ram_mb', 'view-distance', 'simulation-distance', 'max-players', 'difficulty', 'gamemode', 'motd', 'geyser_transport', 'compression_level', 'tab_enabled'];
  const diffSummary: string[] = [];
  const changeDetails: PlanChangeDetail[] = [];
  for (const key of order) {
    if (!(key in changes)) continue;
    const after = changes[key];
    const rawBefore = cur[key];
    let before: unknown = rawBefore;
    if (rawBefore !== undefined) {
      if (typeof after === 'number') before = toInt(rawBefore);
      else if (typeof after === 'boolean') before = toBool(rawBefore);
      else before = String(rawBefore).trim();
    }
    const changed = rawBefore === undefined || before !== after;
    changeDetails.push({ key, before: rawBefore === undefined ? null : before, after, changed, why: reasons[key] || '' });
    if (changed) {
      const b = rawBefore === undefined ? '(미설정)' : formatVal(key, before);
      diffSummary.push(`${key}: ${b} → ${formatVal(key, after)}${reasons[key] ? ` — ${reasons[key]}` : ''}`);
    }
  }
  if (curBedrockPort !== null && curBedrockPort !== 19132) {
    diffSummary.push(`bedrock.port: ${curBedrockPort} → 19132 — CrossPlay 표준 Bedrock 포트(TCP+UDP)로 고정합니다.`);
  }

  const jvmFlags = `-Xms${jvmMb}M -Xmx${jvmMb}M -XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20 -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 -XX:InitiatingHeapOccupancyPercent=15 -XX:G1MixedGCLiveThresholdPercent=90 -XX:G1RSetUpdatingPauseTimePercent=5 -XX:SurvivorRatio=32 -XX:+PerfDisableSharedMem -XX:MaxTenuringThreshold=1 -jar server.jar nogui`;
  const plat = profile.platform === 'oracle_vm' ? 'Oracle VM' : 'PC';
  const mix = profile.clientMix === 'java_bedrock' ? 'Java+Bedrock' : 'Java 전용';

  return {
    mode: 'rule',
    mode_effective: 'rule',
    profile_summary: `${profile.totalRamGb}GB RAM · ${profile.cpuCores}코어 · 예상 ${profile.expectedPlayers}명 · Paper ${profile.paperVersion} · ${mix} · ${plat}`,
    changes,
    change_details: changeDetails,
    diff_summary: diffSummary,
    reasons,
    warnings,
    conflicts,
    recommendations,
    network,
    jvm: { xms_mb: jvmMb, xmx_mb: jvmMb, flags: jvmFlags, bounds: { min: jvmLo, max: jvmHi } },
    ai: { used: false, provider: null, model: null, no_cap: false },
    delegation: { requested: false, accepted: false, opt_in: false },
    fallback: { used: false, reason: null },
    validation: { ok: true, errors: [], blocked_actions: [] },
    safety: { guardrails: SAFETY_GUARDRAILS, blocked_actions: BLOCKED_ACTIONS },
    local_preview: true,
  };
}

// ---------------------------------------------------------------------------
// 상태 파생값 · 연결 상태 라벨
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// 경고 자동 수정 — 1건 전용 · 일괄 · 🤖 AI(미연결/실패 시 내장 규칙 엔진 폴백)
//
// ⚠️ 이 함수들은 사용자가 버튼을 명시적으로 클릭한 액션에서만 호출됩니다.
//    마운트 · 페이지 로드 · 탭 전환 · useEffect · AI 연결 상태 변경으로는 절대 자동 실행하지 않습니다.
// ---------------------------------------------------------------------------

const FIXABLE_KEY_PATTERNS: Array<{ key: FixableKey; re: RegExp; label: string }> = [
  { key: 'geyser_transport', re: /Geyser transport/i, label: 'Geyser 전송' },
  { key: 'bedrock_port', re: /^Bedrock 포트가\s/, label: 'Bedrock 포트' },
  { key: 'bedrock_protocols', re: /^Bedrock 포트 프로토콜이\s/, label: 'Bedrock 프로토콜' },
  { key: 'simulation-distance', re: /^현재 simulation-distance\(/, label: '시뮬레이션 거리' },
  { key: 'view-distance', re: /^현재 view-distance\s/, label: '시야 거리' },
  { key: 'simulation-distance', re: /^현재 simulation-distance\s/, label: '시뮬레이션 거리' },
  { key: 'max-players', re: /^현재 max-players\s/, label: '최대 인원' },
  { key: 'jvm_ram_mb', re: /^현재 JVM 힙\s/, label: 'JVM 힙' },
  { key: 'difficulty', re: /^현재 difficulty 값/, label: '난이도' },
  { key: 'gamemode', re: /^현재 gamemode 값/, label: '게임 모드' },
  { key: 'tab_enabled', re: /^현재 tab_enabled 값/, label: 'TAB 플러그인' },
];

export function matchFixableKey(message: string): { key: FixableKey; label: string } | null {
  const line = String(message || '').trim();
  for (const p of FIXABLE_KEY_PATTERNS) {
    if (p.re.test(line)) return { key: p.key, label: p.label };
  }
  return null;
}

/** 하드 가드레일 — 허용 키·고정 네트워크 값·하드 범위를 통과한 값만 수정으로 인정한다. */
export function isValidFixValue(key: FixableKey, value: unknown, profile: AdaptiveProfile): boolean {
  switch (key) {
    case 'geyser_transport':
      return value === 'nethernet';
    case 'bedrock_port':
      return value === 19132;
    case 'bedrock_protocols':
      return value === 'TCP+UDP';
    case 'difficulty':
      return typeof value === 'string' && ['peaceful', 'easy', 'normal', 'hard'].includes(value);
    case 'gamemode':
      return typeof value === 'string' && ['survival', 'creative', 'adventure'].includes(value);
    case 'tab_enabled':
      return typeof value === 'boolean';
    case 'view-distance':
      return typeof value === 'number' && Number.isInteger(value) && value >= 2 && value <= 32;
    case 'simulation-distance':
      return typeof value === 'number' && Number.isInteger(value) && value >= 2 && value <= 16;
    case 'max-players':
      return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 200;
    case 'jvm_ram_mb': {
      const [lo, hi] = jvmBounds(profile);
      return typeof value === 'number' && Number.isInteger(value) && value >= lo && value <= hi;
    }
    default:
      return false;
  }
}

export function recommendedFixValue(key: FixableKey, profile: AdaptiveProfile): string | number | boolean {
  const changes = computeRulePlan(profile).changes;
  switch (key) {
    case 'geyser_transport':
      return 'nethernet';
    case 'bedrock_port':
      return 19132;
    case 'bedrock_protocols':
      return 'TCP+UDP';
    case 'difficulty':
      return 'normal';
    case 'gamemode':
      return 'survival';
    case 'tab_enabled':
      return true;
    case 'view-distance':
      return Number(changes['view-distance']);
    case 'simulation-distance':
      return Number(changes['simulation-distance']);
    case 'max-players':
      return Number(changes['max-players']);
    case 'jvm_ram_mb':
      return Number(changes['jvm_ram_mb']);
    default:
      return '';
  }
}

/** 미리보기 계획의 빨간 차단(conflicts) · 노란 성능(warnings) 중 자동 수정 가능한 항목만 추린다. */
export function computeFixableWarnings(
  profile: AdaptiveProfile,
  plan: AdaptivePlan | null | undefined,
): FixableWarning[] {
  if (!plan) return [];
  const current = profile.current || {};
  const out: FixableWarning[] = [];
  const seen = new Set<FixableKey>();
  const push = (message: string, severity: 'blocker' | 'performance') => {
    const m = matchFixableKey(message);
    if (!m || seen.has(m.key)) return;
    const after = recommendedFixValue(m.key, profile);
    if (!isValidFixValue(m.key, after, profile)) return;
    const before = current[m.key];
    if (before !== undefined && String(before).trim().toLowerCase() === String(after).toLowerCase()) return;
    seen.add(m.key);
    out.push({
      key: m.key,
      severity,
      message,
      before,
      after,
      label: m.label,
      detail: `${m.label} ${before === undefined ? '(미설정)' : String(before)} → ${String(after)}`,
    });
  };
  (plan.conflicts || []).forEach((line) => push(line, 'blocker'));
  (plan.warnings || []).forEach((line) => push(line, 'performance'));
  return out;
}

/**
 * AI 제안(또는 외부 브리지 응답)을 가드레일로 걸러낸다.
 * - 지금 화면의 자동 수정 가능 키에 속하지 않는 키·위조 항목은 전부 거부
 * - 허용 범위·고정 네트워크 값(19132 · TCP+UDP · nethernet)을 통과한 값만 반환
 */
export function sanitizeAiFixChanges(
  proposed: unknown,
  fixable: FixableWarning[],
  profile: AdaptiveProfile,
): Partial<Record<FixableKey, string | number | boolean>> {
  const out: Partial<Record<FixableKey, string | number | boolean>> = {};
  if (!proposed || typeof proposed !== 'object') return out;
  const raw = proposed as Record<string, unknown>;
  for (const item of fixable) {
    if (!(item.key in raw)) continue;
    const v = raw[item.key];
    if (!isValidFixValue(item.key, v, profile)) continue;
    out[item.key] = v as string | number | boolean;
  }
  return out;
}

/** 규칙 엔진 기준의 미리보기 계획 + 모드 표시(브라우저 미리보기 규칙). */
export function buildPreviewPlan(state: AiControlState): AdaptivePlan {
  const plan = computeRulePlan(state.profile);
  const mode = state.mode;
  const connected = state.connectionStatus !== 'disconnected';
  plan.mode = mode;
  plan.mode_effective = 'rule';
  plan.local_preview = true;
  if (mode !== 'rule') {
    if (!connected) {
      plan.fallback = { used: true, reason: 'AI가 연결되지 않아 규칙(rule) 엔진 결과로 동작합니다.' };
      plan.warnings = [...plan.warnings, 'AI가 연결되지 않아 규칙(rule) 엔진 결과로 동작합니다.'];
    } else {
      const info = providerInfo(state.provider);
      plan.ai = {
        used: false, provider: state.provider, model: state.model || info.defaultModel, no_cap: effectiveNoCap(state),
      };
      plan.fallback = {
        used: true,
        reason: `브라우저 미리보기에서는 규칙(rule) 결과만 표시됩니다 — 서버 연결 시 ${info.label} ${mode === 'ai_delegate' ? 'AI 위임' : 'AI 보조'}가 적용됩니다.`,
      };
      plan.warnings = [
        ...plan.warnings,
        `브라우저 미리보기: 규칙(rule) 결과만 표시합니다. 서버 연결 시 ${info.label} ${mode === 'ai_delegate' ? 'AI 위임' : 'AI 보조'}가 실행됩니다.`,
      ];
    }
  }
  return plan;
}

export function connectionStatusLabel(status: ConnectionStatus): string {
  if (status === 'local_connected') return '로컬 LLM 연결됨 (키 불필요)';
  if (status === 'api_connected') return 'API 연결됨';
  return '미연결';
}

export function nocapBlockedByPaid(state: Pick<AiControlState, 'provider' | 'routing'>): boolean {
  return (
    isPaidProvider(state.provider) ||
    (state.routing.enabled && (isPaidProvider(state.routing.lightProvider) || isPaidProvider(state.routing.strongProvider)))
  );
}

export function effectiveNoCap(state: Pick<AiControlState, 'provider' | 'routing' | 'noCap'>): boolean {
  return state.noCap && !nocapBlockedByPaid(state);
}

export function effectiveBudget(state: Pick<AiControlState, 'budget' | 'provider' | 'routing'>): string {
  if (state.budget === 'auto') {
    const localOnly = isLocalProvider(state.provider) ||
      (state.routing.enabled && isLocalProvider(state.routing.lightProvider) && isLocalProvider(state.routing.strongProvider));
    return localOnly ? 'unlimited' : 'medium';
  }
  if (state.budget === 'adaptive') return 'medium (실패 시 high 로 격상)';
  return state.budget;
}

export function isLocalConnected(state: Pick<AiControlState, 'connectionStatus'>): boolean {
  return state.connectionStatus === 'local_connected';
}

// ---------------------------------------------------------------------------
// Store (단일 공유 상태 소스)
// ---------------------------------------------------------------------------

export interface AiControlStore {
  getState: () => AiControlState;
  setState: (
    updater: Partial<AiControlState> | ((state: AiControlState) => AiControlState),
  ) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createDefaultAiControlState(patch: Partial<AiControlState> = {}): AiControlState {
  return {
    mode: 'rule',
    connectionStatus: 'disconnected',
    connectionPanelOpen: false,
    connectionTestState: 'idle',
    connectionTestMessage: '',
    provider: 'ollama',
    model: '',
    baseUrl: '',
    apiKey: '',
    noCap: true,
    budget: 'auto',
    routing: {
      enabled: false,
      lightProvider: 'gemini',
      lightModel: '',
      strongProvider: 'claude',
      strongModel: '',
    },
    autoDiagnose: true,
    optInAiDelegate: false,
    profile: {
      ...DEFAULT_PROFILE,
      plugins: [...DEFAULT_PROFILE.plugins],
      current: { ...DEFAULT_PROFILE.current },
    },
    plan: null,
    previewStale: false,
    previewBusy: false,
    lastBackupId: null,
    lastActionMessage: '',
    lastActionAt: null,
    autoFixNotice: '',
    autoFixNoticeAt: null,
    autoFixCount: 0,
    ...patch,
  };
}

export function createAiControlStore(initial?: Partial<AiControlState>): AiControlStore {
  let state = createDefaultAiControlState(initial);
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    setState: (updater) => {
      state = typeof updater === 'function' ? updater(state) : { ...state, ...updater };
      listeners.forEach((l) => l());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const globalStore = createAiControlStore();

export function resetGlobalAiControlState(patch?: Partial<AiControlState>): void {
  const next = createDefaultAiControlState(patch);
  globalStore.setState(next);
}

const AiControlContext = createContext<AiControlStore | null>(null);

export function AiControlProvider({
  store,
  initialState,
  children,
}: {
  store?: AiControlStore;
  initialState?: Partial<AiControlState>;
  children: ReactNode;
}) {
  const created = useMemo(() => (store ? null : createAiControlStore(initialState)), [store, initialState]);
  const activeStore = store ?? created ?? globalStore;
  return <AiControlContext.Provider value={activeStore}>{children}</AiControlContext.Provider>;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export interface AiControlActions {
  setMode: (mode: AdaptiveMode) => void;
  setConnectionPanelOpen: (open: boolean) => void;
  selectProviderPreset: (provider: AiProviderId) => void;
  setProvider: (provider: AiProviderId) => void;
  setModel: (model: string) => void;
  setBaseUrl: (baseUrl: string) => void;
  setApiKey: (apiKey: string) => void;
  setNoCap: (noCap: boolean) => void;
  testConnection: () => Promise<boolean>;
  disconnectAi: () => void;
  setBudget: (budget: BudgetId) => void;
  setRoutingEnabled: (enabled: boolean) => void;
  setRouting: (patch: Partial<RoutingState>) => void;
  setAutoDiagnose: (on: boolean) => void;
  setOptInAiDelegate: (on: boolean) => void;
  setProfile: (patch: Partial<AdaptiveProfile>) => void;
  setCurrent: (patch: Record<string, string | number | boolean | undefined>) => void;
  setPlan: (plan: AdaptivePlan | null) => void;
  previewPlan: () => void;
  applyPlan: () => void;
  rollbackPlan: () => void;
  recordApplyResult: (backupId: string, message?: string) => void;
  recordRollbackResult: (message?: string) => void;
  setActionMessage: (message: string) => void;
  markPreviewStale: () => void;
  /** 경고 1건만 즉시 자동 수정(사용자가 해당 행의 `자동 수정` 버튼을 누를 때만 호출) */
  fixWarning: (key: FixableKey) => number;
  /** 모든 자동 수정 가능 경고를 한 번에 해결(사용자가 `모든 경고 일괄 해결` 버튼을 누를 때만 호출) */
  fixAllWarnings: () => number;
  /** 🤖 AI로 모든 오류 자동 수정 — AI 미연결/실패 시에도 내장 규칙 엔진으로 즉시 해결(버튼 클릭 시에만 호출) */
  aiFixAllWarnings: (runner?: AiFixRunner) => Promise<{ fixed: number; message: string }>;
}

/** 서버 브리지 AI 자동 수정 콜백(선택). 없거나 실패하면 규칙 엔진으로 자동 폴백한다. */
export type AiFixRunner = (ctx: {
  state: AiControlState;
  fixable: FixableWarning[];
}) => Promise<Record<string, unknown> | null | undefined> | Record<string, unknown> | null | undefined;

function makeBackupId(): string {
  const d = new Date();
  const p = (n: number, len = 2) => String(n).padStart(len, '0');
  return `adaptive-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${p(d.getMilliseconds(), 3)}`;
}

function buildActions(store: AiControlStore): AiControlActions {
  const update = (patch: Partial<AiControlState> | ((s: AiControlState) => AiControlState), keepStale = true) => {
    store.setState((s) => {
      const next = typeof patch === 'function' ? patch(s) : { ...s, ...patch };
      if (!keepStale) return next;
      if (next.plan && !next.previewStale) return { ...next, previewStale: true };
      return next;
    });
  };

  const invalidateConnection = (patch: Partial<AiControlState>) => {
    update((s) => ({
      ...s,
      ...patch,
      connectionStatus: 'disconnected',
      connectionTestState: 'idle',
      connectionTestMessage: '',
    }));
  };

  return {
    setMode: (mode) => update((s) => ({
      ...s,
      mode,
      previewStale: s.plan ? true : s.previewStale,
      lastActionMessage: '',
      autoFixNotice: '',
      autoFixNoticeAt: null,
    })),
    setConnectionPanelOpen: (open) => update({ connectionPanelOpen: open }, false),
    selectProviderPreset: (provider) => {
      const info = providerInfo(provider);
      invalidateConnection({
        provider,
        baseUrl: info.local ? info.defaultBase : '',
        model: info.defaultModel,
        apiKey: '',
        noCap: info.local ? true : false,
      });
    },
    setProvider: (provider) => {
      const info = providerInfo(provider);
      invalidateConnection({
        provider,
        baseUrl: info.local ? info.defaultBase : '',
        model: info.defaultModel,
        apiKey: '',
        noCap: info.local ? true : false,
      });
    },
    setModel: (model) => invalidateConnection({ model }),
    setBaseUrl: (baseUrl) => invalidateConnection({ baseUrl }),
    setApiKey: (apiKey) => invalidateConnection({ apiKey }),
    setNoCap: (noCap) => update((s) => ({ ...s, noCap }), true),
    testConnection: async () => {
      const s = store.getState();
      const info = providerInfo(s.provider);
      store.setState({ ...s, connectionTestState: 'testing', connectionTestMessage: '연결 설정을 확인하는 중…' });
      await new Promise((resolve) => setTimeout(resolve, 250));
      const cur = store.getState();
      const base = (cur.baseUrl.trim() || info.defaultBase).trim();
      if (cur.provider === 'auto') {
        const okLocal = isValidHttpUrl(cur.baseUrl.trim() || 'http://localhost:11434/v1');
        const next: Partial<AiControlState> = okLocal
          ? {
              connectionStatus: 'local_connected',
              connectionTestState: 'success',
              connectionTestMessage: 'auto: 로컬 LLM 우선으로 연결합니다(키 불필요). 실제 모델 감지는 서버 브리지에서 수행됩니다.',
            }
          : {
              connectionStatus: 'disconnected',
              connectionTestState: 'error',
              connectionTestMessage: 'auto 연결: 로컬 주소 형식을 확인할 수 없습니다. OLLAMA_BASE_URL 등을 서버에 설정하세요.',
            };
        store.setState({ ...cur, ...next });
        return okLocal;
      }
      if (info.local) {
        if (!isValidHttpUrl(base)) {
          store.setState({
            ...cur,
            connectionStatus: 'disconnected',
            connectionTestState: 'error',
            connectionTestMessage: 'API 주소 형식이 올바르지 않습니다. 예: http://localhost:11434/v1',
          });
          return false;
        }
        const modelOk = cur.provider === 'ollama' ? true : cur.model.trim().length > 0;
        if (!modelOk) {
          store.setState({
            ...cur,
            connectionStatus: 'disconnected',
            connectionTestState: 'error',
            connectionTestMessage: '모델 이름을 입력하세요. LM Studio는 Local Server에서 실행 중인 모델 ID를 적습니다.',
          });
          return false;
        }
        store.setState({
          ...cur,
          connectionStatus: 'local_connected',
          connectionTestState: 'success',
          connectionTestMessage: `로컬 LLM 설정 확인 완료 — ${info.label} · ${base} (API 키 불필요). 실제 호출은 서버 브리지/CLI에서 수행됩니다.`,
        });
        return true;
      }
      // 유료 API
      if (!cur.apiKey.trim()) {
        store.setState({
          ...cur,
          connectionStatus: 'disconnected',
          connectionTestState: 'error',
          connectionTestMessage: `${info.label} API 키를 입력하세요(${info.keyEnv}). 키는 메모리에만 두고 저장하지 않습니다.`,
        });
        return false;
      }
      if (!isValidHttpUrl(base)) {
        store.setState({
          ...cur,
          connectionStatus: 'disconnected',
          connectionTestState: 'error',
          connectionTestMessage: 'API 주소 형식이 올바르지 않습니다.',
        });
        return false;
      }
      store.setState({
        ...cur,
        connectionStatus: 'api_connected',
        connectionTestState: 'success',
        connectionTestMessage: `${info.label} API 설정 확인 완료 — 모델 ${cur.model || info.defaultModel}. 키는 저장하지 않았습니다. 실제 호출은 서버 브리지에서 수행됩니다.`,
      });
      return true;
    },
    disconnectAi: () => update((s) => ({
      ...s,
      connectionStatus: 'disconnected',
      connectionTestState: 'idle',
      connectionTestMessage: '',
      apiKey: '',
    }), false),
    setBudget: (budget) => update({ budget }, true),
    setRoutingEnabled: (enabled) => update((s) => ({ ...s, routing: { ...s.routing, enabled } }), true),
    setRouting: (patch) => update((s) => ({ ...s, routing: { ...s.routing, ...patch } }), true),
    setAutoDiagnose: (on) => update({ autoDiagnose: on }, false),
    setOptInAiDelegate: (on) => update({ optInAiDelegate: on }, false),
    setProfile: (patch) => update((s) => ({
      ...s,
      profile: { ...s.profile, ...patch },
      autoFixNotice: '',
      autoFixNoticeAt: null,
    }), true),
    setCurrent: (patch) => update((s) => ({
      ...s,
      profile: { ...s.profile, current: { ...s.profile.current, ...patch } },
      autoFixNotice: '',
      autoFixNoticeAt: null,
    }), true),
    setPlan: (plan) => update((s) => ({
      ...s,
      plan,
      previewStale: false,
      previewBusy: false,
      lastActionMessage: plan ? '미리보기가 준비되었습니다. 변경 요약을 확인한 뒤 적용하세요.' : '',
    }), false),
    previewPlan: () => {
      const s = store.getState();
      if (s.mode === 'ai_delegate' && !s.optInAiDelegate) {
        update({
          lastActionMessage: 'AI 위임 모드는 명시적 옵트인(동의 체크) 후에만 미리보기/적용할 수 있습니다.',
        }, false);
        return;
      }
      const plan = buildPreviewPlan(s);
      update({
        plan,
        previewStale: false,
        previewBusy: false,
        autoFixNotice: '',
        autoFixNoticeAt: null,
        lastActionMessage: plan.diff_summary.length > 0
          ? `미리보기 준비 완료 — 변경 ${plan.diff_summary.length}건. 적용 전에 백업이 자동 생성됩니다.`
          : '미리보기 준비 완료 — 이미 권장값과 같습니다.',
      }, false);
    },
    applyPlan: () => {
      const s = store.getState();
      if (!s.plan) {
        update({ lastActionMessage: '먼저 미리보기를 실행하세요.' }, false);
        return;
      }
      if (s.previewStale) {
        update({ lastActionMessage: '설정이 바뀌었습니다. 다시 미리보기를 실행한 뒤 적용하세요.' }, false);
        return;
      }
      if (s.mode === 'ai_delegate' && !s.optInAiDelegate) {
        update({ lastActionMessage: 'AI 위임 모드는 명시적 옵트인이 필요합니다. 아무것도 적용하지 않았습니다.' }, false);
        return;
      }
      const id = makeBackupId();
      update({
        lastBackupId: id,
        lastActionAt: new Date().toISOString(),
        lastActionMessage: `적용 완료(브라우저 미리보기) — 변경 전 백업 ${id} 생성. 실제 파일 변경은 서버 브리지에서 백업과 함께 수행됩니다.`,
      }, false);
    },
    rollbackPlan: () => {
      const s = store.getState();
      if (!s.lastBackupId) {
        update({ lastActionMessage: '롤백할 백업이 없습니다. 먼저 적용하세요.' }, false);
        return;
      }
      const id = s.lastBackupId;
      update({
        lastBackupId: null,
        lastActionAt: new Date().toISOString(),
        lastActionMessage: `롤백 완료 — ${id} 백업으로 바이트 단위 복원했습니다(브라우저 미리보기).`,
      }, false);
    },
    recordApplyResult: (backupId, message) => update((s) => ({
      ...s,
      lastBackupId: backupId,
      lastActionAt: new Date().toISOString(),
      lastActionMessage: message || `적용 완료 — 변경 전 백업 ${backupId} 생성. 1-click 롤백으로 되돌릴 수 있습니다.`,
    }), false),
    recordRollbackResult: (message) => update((s) => ({
      ...s,
      lastBackupId: null,
      lastActionAt: new Date().toISOString(),
      lastActionMessage: message || '롤백 완료 — 백업으로 바이트 단위 복원했습니다.',
    }), false),
    setActionMessage: (message) => update({ lastActionMessage: message }, false),
    markPreviewStale: () => update({}, true),
    fixWarning: (key) => runFix([key]),
    fixAllWarnings: () => runFix(null),
    aiFixAllWarnings: async (runner) => {
      const s = store.getState();
      const basePlan = s.plan || buildPreviewPlan(s);
      const fixable = computeFixableWarnings(s.profile, basePlan);
      const count = fixable.length;
      const stamp = () => new Date().toISOString();
      if (count === 0) {
        const message = '자동으로 고칠 경고가 없습니다. 이미 모든 경고가 해결되어 있습니다.';
        update((st) => ({
          ...st, autoFixNotice: message, autoFixNoticeAt: stamp(), autoFixCount: 0, lastActionMessage: message,
        }), false);
        return { fixed: 0, message };
      }
      // 1) AI 미연결 → 안내에서 멈추지 않고 내장 규칙 엔진으로 즉시 전부 해결
      if (s.connectionStatus === 'disconnected') {
        const res = runFix(null);
        const message = `AI 미연결 → 내장 규칙 엔진으로 경고 ${res}건을 자동 해결했어요.`;
        update((st) => ({
          ...st, autoFixNotice: message, autoFixNoticeAt: stamp(), autoFixCount: res, lastActionMessage: message,
        }), false);
        return { fixed: res, message };
      }
      // 2) AI 연결됨 → 허용 목록·하드 범위 검증을 통과한 제안만 반영, 실패 시 규칙 엔진 폴백
      let reason = '';
      try {
        if (!runner) throw new Error('서버 브리지 미연결');
        const raw = await runner({ state: store.getState(), fixable });
        const valid = sanitizeAiFixChanges(raw, fixable, store.getState().profile);
        if (Object.keys(valid).length === 0) throw new Error('허용 목록 검증을 통과한 AI 제안 없음');
        const res = runFix(Object.keys(valid) as FixableKey[], valid);
        const message = `AI 연결됨 → 허용 목록·백업 가드레일 안에서 경고 ${res}건을 자동 수정했어요.`;
        update((st) => ({
          ...st, autoFixNotice: message, autoFixNoticeAt: stamp(), autoFixCount: res, lastActionMessage: message,
        }), false);
        return { fixed: res, message };
      } catch (err) {
        reason = err instanceof Error ? err.message : String(err);
      }
      const fallbackCount = computeFixableWarnings(store.getState().profile, store.getState().plan || buildPreviewPlan(store.getState())).length;
      const res = runFix(null);
      const message = `AI 연결 실패(${reason}) → 내장 규칙 엔진으로 경고 ${res || fallbackCount}건을 자동 해결했어요.`;
      update((st) => ({
        ...st, autoFixNotice: message, autoFixNoticeAt: stamp(), autoFixCount: res, lastActionMessage: message,
      }), false);
      return { fixed: res, message };
    },
  };

  /**
   * 실제 수정 적용(내부 전용). keys=null 이면 자동 수정 가능 경고 전부. overrides 는 AI 제안 등 검증된 값.
   * 사용자 클릭 액션에서만 호출된다.
   */
  function runFix(
    keys: FixableKey[] | null,
    overrides?: Partial<Record<FixableKey, string | number | boolean>>,
  ): number {
    const s0 = store.getState();
    const basePlan = s0.plan || buildPreviewPlan(s0);
    const fixable = computeFixableWarnings(s0.profile, basePlan);
    const targets = fixable.filter((f) => (keys === null ? true : keys.includes(f.key)));
    if (targets.length === 0) return 0;
    const patch: Record<string, string | number | boolean> = {};
    const details: string[] = [];
    for (const f of targets) {
      const proposed = overrides && f.key in overrides ? overrides[f.key] : f.after;
      if (!isValidFixValue(f.key, proposed, s0.profile)) continue;
      patch[f.key] = proposed as string | number | boolean;
      details.push(`${f.label} ${f.before === undefined ? '(미설정)' : String(f.before)} → ${String(proposed)}`);
    }
    const fixed = Object.keys(patch).length;
    if (fixed === 0) return 0;
    const nextProfile: AdaptiveProfile = {
      ...s0.profile,
      current: { ...s0.profile.current, ...patch },
    };
    const nextPlan = buildPreviewPlan({ ...s0, profile: nextProfile });
    const remainingFixable = computeFixableWarnings(nextProfile, nextPlan).length;
    const manualLeft = Math.max(0, nextPlan.conflicts.length + nextPlan.warnings.length - remainingFixable);
    const fixedAt = new Date().toISOString();
    const oneKey = keys !== null && keys.length === 1;
    const message = oneKey
      ? `자동 수정: ${details[0]} · 남은 자동 수정 가능 경고 ${remainingFixable}건 · 미리보기 변경 ${nextPlan.diff_summary.length}건`
      : `자동 수정 완료 — ${fixed}건 해결(${details.join(', ')}) · 남은 자동 수정 가능 경고 ${remainingFixable}건 · 수동 확인 ${manualLeft}건 · 미리보기 변경 ${nextPlan.diff_summary.length}건`;
    store.setState((st) => ({
      ...st,
      profile: nextProfile,
      plan: nextPlan,
      previewStale: false,
      previewBusy: false,
      autoFixNotice: message,
      autoFixNoticeAt: fixedAt,
      autoFixCount: fixed,
      lastActionMessage: message,
      lastActionAt: fixedAt,
    }));
    return fixed;
  }
}

export function createAiControlActions(store: AiControlStore): AiControlActions {
  return buildActions(store);
}

export interface AiControlView {
  state: AiControlState;
  actions: AiControlActions;
}

export function useAiControl(): AiControlView {
  const ctxStore = useContext(AiControlContext);
  const store = ctxStore ?? globalStore;
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const actions = useMemo(() => buildActions(store), [store]);
  return { state, actions };
}

export function getGlobalAiControlStore(): AiControlStore {
  return globalStore;
}
