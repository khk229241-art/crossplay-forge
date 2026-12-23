/**
 * CrossPlay Forge — 프로필 저장/불러오기 (crossplay-forge-profile/v1)
 *
 * 사용자 요청 1: "그 설정 파일 추가, 모든 플러그인 등을 파일을 생성해서 저장, 나중에 쓸 수 있게 해,
 *                저장한 설정 및 모든 플러그인 파일을 불러오기 기능"
 *
 * 설계 원칙
 *  - JSON 스키마: `crossplay-forge-profile/v1` (단일 파일, 확장자 `.crossplay-profile.json`)
 *  - 저장 대상: 서버 버전·이름·MOTD·포트·게임모드·난이도·최대 인원·시야 거리 등 서버 설정,
 *    선택한 플러그인 목록(IDs + 버전 + 포함 여부), 기본 제공 프리셋(감마·공학·UI…) 선택,
 *    AI 모드 변환기 설정(프로바이더/모델/모드/예산 등).
 *  - 저장하지 않는 것: API 키·비밀번호·토큰 같은 비밀값(화이트리스트로만 복사 + 비밀값 스캐너로 이중 확인),
 *    Minecraft EULA 동의(eula.txt), 플러그인 .jar 파일 자체.
 *    → 플러그인은 "어떤 것을 켤지(ID·버전·포함 여부)"만 저장하고, JAR 는 서버 팩을 만들 때
 *      공식 배포처에서 새로 내려받는다(용량·보안·최신 빌드 보장).
 *  - 불러오기: 엄격한 스키마 검증, 512KB 크기 제한, 안전한 기본값, 명확한 한국어 오류 메시지.
 *  - 비속어/패드립 필터: 서버 이름·MOTD 가 앱의 profanityFilter 기준을 통과해야 불러온다.
 */

import type {
  AuthMode,
  CatalogPayload,
  CooldownDisplay,
  DifficultyMode,
  GameModeType,
  OptimizationPreset,
  ServerConfig,
  ServerPlatform,
} from '../types/server';
import { detectProfanity, formatProfanityMatches } from './profanityFilter';
import { isKnownPresetId } from '../data/defaultPacks';

// ---------------------------------------------------------------------------
// 상수·타입
// ---------------------------------------------------------------------------

export const PROFILE_SCHEMA = 'crossplay-forge-profile/v1' as const;
export type ProfileSchemaId = typeof PROFILE_SCHEMA;
export const PROFILE_FILE_SUFFIX = '.crossplay-profile.json' as const;
/** 프로필 파일 최대 크기: 512KB (512 * 1024 바이트) */
export const MAX_PROFILE_BYTES = 512 * 1024;

export const NO_SECRET_NOTE =
  'API 키·비밀번호·토큰 등 민감 정보와 Minecraft EULA 동의, 플러그인 JAR 파일 자체는 프로필에 저장하지 않습니다.';

export type ProfilePluginId =
  | 'geyser'
  | 'floodgate'
  | 'viaversion'
  | 'viabackwards'
  | 'skinsrestorer'
  | 'chunky'
  | 'spark'
  | 'tab';

const PLUGIN_IDS: ProfilePluginId[] = [
  'geyser',
  'floodgate',
  'viaversion',
  'viabackwards',
  'skinsrestorer',
  'chunky',
  'spark',
  'tab',
];

const PLUGIN_LABELS: Record<ProfilePluginId, string> = {
  geyser: 'Geyser-Spigot',
  floodgate: 'Floodgate-Spigot',
  viaversion: 'ViaVersion',
  viabackwards: 'ViaBackwards',
  skinsrestorer: 'SkinsRestorer',
  chunky: 'Chunky',
  spark: 'spark',
  tab: 'TAB (NEZNAMY)',
};

export interface ProfilePluginEntry {
  id: ProfilePluginId;
  name: string;
  /** 카탈로그에서 확인한 버전(모르면 빈 문자열) */
  version: string;
  build?: number;
  /** 서버 팩을 만들 때 이 플러그인을 포함할지 */
  enabled: boolean;
}

export interface ProfileAiSettings {
  provider: string;
  model: string;
  mode: string;
  budget: string;
  routing: boolean;
  lightProvider: string;
  lightModel: string;
  strongProvider: string;
  strongModel: string;
  jarName: string;
  includeNoCap: boolean;
}

export const DEFAULT_AI_SETTINGS: ProfileAiSettings = {
  provider: 'auto',
  model: '',
  mode: 'full',
  budget: 'auto',
  routing: false,
  lightProvider: 'gemini',
  lightModel: '',
  strongProvider: 'claude',
  strongModel: '',
  jarName: '',
  includeNoCap: false,
};

const AI_PROVIDERS = ['auto', 'claude', 'gemini', 'deepseek', 'openai', 'ollama', 'lmstudio'] as const;
const AI_MODES = ['full', 'rp-mapping', 'paper-plugin', 'bedrock-addon', 'geyser-extension'] as const;
const AI_BUDGETS = ['auto', 'low', 'medium', 'high', 'adaptive', 'unlimited'] as const;

export interface ProfileServerSettings {
  mcVersion: string;
  serverName: string;
  motd: string;
  platform: ServerPlatform;
  javaPort: number;
  bedrockPort: number;
  gamemode: GameModeType;
  difficulty: DifficultyMode;
  maxPlayers: number;
  viewDistance: number;
  simulationDistance: number;
  authMode: AuthMode;
  bedrockPrefix: string;
  ramGb: number;
  allowFlight: boolean;
  showCooldown: CooldownDisplay;
  allowNetherRoof: boolean;
  compressionLevel: number;
  optimizationPreset: OptimizationPreset;
}

export interface CrossplayProfileV1 {
  schema: ProfileSchemaId;
  exportedAt: string;
  generator: {
    app: 'CrossPlay Forge';
    formatVersion: 1;
    note: string;
  };
  server: ProfileServerSettings;
  plugins: ProfilePluginEntry[];
  /** 선택한 기본 프리셋 ID (src/data/defaultPacks.ts) */
  presets: string[];
  /** AI 모드 변환기 설정 — 비밀값(API 키 등)은 절대 포함하지 않는다 */
  aiConverter: ProfileAiSettings;
}

export interface ProfileExportOptions {
  catalog?: CatalogPayload | null;
  presetIds?: string[];
  /** AI 변환기 설정. 여분 필드(apiKey 등)는 화이트리스트 밖이면 조용히 버린다. */
  aiSettings?: Partial<ProfileAiSettings> & Record<string, unknown>;
  now?: Date;
  /** 다운로드 구현 재정의(테스트·환경 대응) — 기본값은 브라우저 <a download> */
  download?: (blob: Blob, fileName: string) => void;
}

export interface ProfileExportResult {
  profile: CrossplayProfileV1;
  json: string;
  fileName: string;
  bytes: number;
}

export type ProfileImportErrorCode =
  | 'READ_FAILED'
  | 'FILE_TOO_LARGE'
  | 'INVALID_JSON'
  | 'NOT_A_PROFILE'
  | 'UNSUPPORTED_VERSION'
  | 'MISSING_FIELDS'
  | 'INVALID_FIELD'
  | 'PROFANITY_BLOCKED';

export interface ProfileImportOptions {
  /** 현재 앱의 카탈로그(버전 호환 경고용) */
  catalog?: CatalogPayload | null;
  /** 현재 서버 설정(안전 병합 참고용) */
  currentConfig?: ServerConfig;
}

export interface ProfileImportOk {
  ok: true;
  profile: CrossplayProfileV1;
  /** 현재 ServerConfig 에 안전하게 병합할 패치(허용된 키만) */
  configPatch: Partial<ServerConfig>;
  presetIds: string[];
  aiConverter: ProfileAiSettings;
  warnings: string[];
  notice: string;
}

export interface ProfileImportFail {
  ok: false;
  code: ProfileImportErrorCode;
  error: string;
}

export type ProfileImportResult = ProfileImportOk | ProfileImportFail;

export interface ProfileFileLike {
  size?: number;
  name?: string;
  text: () => Promise<string>;
}

// ---------------------------------------------------------------------------
// 작은 유틸
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** 제어문자·제로폭 문자 제거 + 공백 정리 + 길이 제한 */
function cleanText(value: unknown, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function pickEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function fail(code: ProfileImportErrorCode, error: string): ProfileImportFail {
  return { ok: false, code, error };
}

// ---------------------------------------------------------------------------
// 비밀값(API 키 등) 차단 — 내보내기 화이트리스트 + 스캐너
// ---------------------------------------------------------------------------

/** JSON "키 이름" 중 비밀값으로 볼 이름 (예: apiKey, ANTHROPIC_API_KEY, password, token …) */
export const SECRET_KEY_PATTERN =
  /(api[-_]?key|apikey|secret|token|password|passwd|pwd|credential|authorization|auth[-_]?header|bearer|private[-_]?key|access[-_]?key|session[-_]?id|cookie)/i;

/** 문자열 "값" 중 비밀값으로 볼 형태 (잘 알려진 키 접두사) */
export const SECRET_VALUE_PATTERNS: RegExp[] = [
  /sk-ant-[A-Za-z0-9_-]{8,}/,
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{16,}/,
  /\bAIza[0-9A-Za-z_-]{16,}/,
  /\bghp_[A-Za-z0-9]{16,}/,
  /\bgithub_pat_[A-Za-z0-9_]{16,}/,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}/,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{6,}/,
];

export interface SecretScanResult {
  clean: boolean;
  findings: string[];
}

/** 프로필 JSON 문자열에 비밀값처럼 보이는 키/값이 들어 있는지 검사한다(이중 안전망). */
export function scanForSecrets(json: string): SecretScanResult {
  const findings: string[] = [];
  const seen = new Set<string>();
  const add = (finding: string) => {
    if (!seen.has(finding)) {
      seen.add(finding);
      findings.push(finding);
    }
  };

  for (const pattern of SECRET_VALUE_PATTERNS) {
    const match = json.match(pattern);
    if (match) add(`value:${match[0].slice(0, 6)}…`);
  }

  try {
    const walk = (node: unknown, path: string) => {
      if (Array.isArray(node)) {
        node.forEach((item, index) => walk(item, `${path}[${index}]`));
        return;
      }
      if (isRecord(node)) {
        for (const [key, value] of Object.entries(node)) {
          const nextPath = path ? `${path}.${key}` : key;
          if (SECRET_KEY_PATTERN.test(key)) add(`key:${nextPath}`);
          walk(value, nextPath);
        }
      }
    };
    walk(JSON.parse(json), '');
  } catch {
    // JSON 이 아니면 값 패턴 검사 결과만 돌려준다.
  }

  return { clean: findings.length === 0, findings };
}

function sanitizeModelName(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 80);
}

function sanitizeJarName(value: unknown): string {
  if (typeof value !== 'string') return '';
  const base = value.split(/[\\/]/).pop() ?? '';
  return base.replace(/[^0-9A-Za-z._가-힣-]/g, '-').replace(/-+/g, '-').slice(0, 120);
}

/**
 * AI 변환기 설정을 화이트리스트로만 복사한다.
 * apiKey·token·headers·endpoint 처럼 허용 목록에 없는 필드는 들어오더라도 절대 결과에 남지 않는다.
 */
export function sanitizeAiSettings(
  raw: Partial<ProfileAiSettings> & Record<string, unknown> | null | undefined
): ProfileAiSettings {
  const source = isRecord(raw) ? raw : {};
  return {
    provider: pickEnum(source.provider, AI_PROVIDERS, DEFAULT_AI_SETTINGS.provider),
    model: sanitizeModelName(source.model),
    mode: pickEnum(source.mode, AI_MODES, DEFAULT_AI_SETTINGS.mode),
    budget: pickEnum(source.budget, AI_BUDGETS, DEFAULT_AI_SETTINGS.budget),
    routing: source.routing === true,
    lightProvider: pickEnum(source.lightProvider, AI_PROVIDERS, DEFAULT_AI_SETTINGS.lightProvider),
    lightModel: sanitizeModelName(source.lightModel),
    strongProvider: pickEnum(source.strongProvider, AI_PROVIDERS, DEFAULT_AI_SETTINGS.strongProvider),
    strongModel: sanitizeModelName(source.strongModel),
    jarName: sanitizeJarName(source.jarName),
    includeNoCap: source.includeNoCap === true,
  };
}

// ---------------------------------------------------------------------------
// 내보내기
// ---------------------------------------------------------------------------

function pickServerSettings(config: ServerConfig): ProfileServerSettings {
  return {
    mcVersion: String(config.mcVersion),
    serverName: String(config.serverName ?? '').slice(0, 64),
    motd: String(config.motd ?? '').slice(0, 120),
    platform: config.platform,
    javaPort: config.javaPort,
    bedrockPort: config.bedrockPort,
    gamemode: config.gamemode,
    difficulty: config.difficulty,
    maxPlayers: config.maxPlayers,
    viewDistance: config.viewDistance,
    simulationDistance: config.simulationDistance,
    authMode: config.authMode,
    bedrockPrefix: config.bedrockPrefix,
    ramGb: config.ramGb,
    allowFlight: config.allowFlight,
    showCooldown: config.showCooldown,
    allowNetherRoof: config.allowNetherRoof,
    compressionLevel: config.compressionLevel,
    optimizationPreset: config.optimizationPreset,
  };
}

function catalogPluginInfo(
  catalog: CatalogPayload | null | undefined,
  id: ProfilePluginId
): { version: string; build?: number } {
  if (!catalog) return { version: '' };
  switch (id) {
    case 'geyser':
      return { version: catalog.geyser?.version ?? '', build: catalog.geyser?.build };
    case 'floodgate':
      return { version: catalog.floodgate?.version ?? '', build: catalog.floodgate?.build };
    case 'viaversion':
      return { version: catalog.viaversion?.version ?? '' };
    case 'viabackwards':
      return { version: catalog.viabackwards?.version ?? '' };
    case 'skinsrestorer':
      return { version: catalog.skinsrestorer?.version ?? '' };
    case 'chunky':
      return { version: catalog.chunky?.version ?? '' };
    case 'spark':
      return { version: catalog.spark?.version ?? '' };
    case 'tab':
      return { version: catalog.tab?.version ?? '' };
  }
}

/** 현재 ServerConfig + 카탈로그로 "선택한 플러그인 목록"을 만든다. */
export function buildPluginEntries(
  config: ServerConfig,
  catalog: CatalogPayload | null | undefined
): ProfilePluginEntry[] {
  const enabledById: Record<ProfilePluginId, boolean> = {
    geyser: true,
    floodgate: config.authMode === 'floodgate',
    viaversion: config.includeViaVersion,
    viabackwards: config.includeViaVersion && config.includeViaBackwards,
    skinsrestorer: config.includeSkinsRestorer,
    chunky: config.includeChunky,
    spark: config.includeSpark,
    tab: config.includeTab,
  };
  return PLUGIN_IDS.map((id) => {
    const info = catalogPluginInfo(catalog, id);
    const entry: ProfilePluginEntry = {
      id,
      name: PLUGIN_LABELS[id],
      version: info.version,
      enabled: enabledById[id],
    };
    if (typeof info.build === 'number') entry.build = info.build;
    return entry;
  });
}

function normalizePresetIds(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  for (const item of input) {
    if (isKnownPresetId(item) && !out.includes(item)) out.push(item);
    if (out.length >= 16) break;
  }
  return out;
}

export function makeProfileFileName(serverName: string, now: Date = new Date()): string {
  const base = (serverName || '')
    .normalize('NFC')
    .replace(/[^0-9A-Za-z가-힣_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const stamp = now
    .toISOString()
    .slice(0, 10)
    .replace(/-/g, '');
  return `${base || 'crossplay-server'}-${stamp}${PROFILE_FILE_SUFFIX}`;
}

export function buildProfile(config: ServerConfig, opts: ProfileExportOptions = {}): CrossplayProfileV1 {
  const now = opts.now instanceof Date && !Number.isNaN(opts.now.getTime()) ? opts.now : new Date();
  return {
    schema: PROFILE_SCHEMA,
    exportedAt: now.toISOString(),
    generator: { app: 'CrossPlay Forge', formatVersion: 1, note: NO_SECRET_NOTE },
    server: pickServerSettings(config),
    plugins: buildPluginEntries(config, opts.catalog),
    presets: normalizePresetIds(opts.presetIds),
    aiConverter: sanitizeAiSettings(opts.aiSettings),
  };
}

export function serializeProfile(profile: CrossplayProfileV1): string {
  return `${JSON.stringify(profile, null, 2)}\n`;
}

/** 브라우저에서 JSON 파일 다운로드를 시작한다(App.tsx 의 downloadBlobFile 과 같은 방식). */
export function downloadProfileBlob(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * 현재 설정을 `.crossplay-profile.json` 파일로 내려받는다.
 * @returns 만들어진 프로필·JSON 문자열·파일 이름(테스트·화면 표시용)
 */
export function exportProfileToJson(config: ServerConfig, opts: ProfileExportOptions = {}): ProfileExportResult {
  const profile = buildProfile(config, opts);
  const json = serializeProfile(profile);
  const fileName = makeProfileFileName(profile.server.serverName, opts.now);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const download = opts.download ?? downloadProfileBlob;
  download(blob, fileName);
  return { profile, json, fileName, bytes: new TextEncoder().encode(json).length };
}

// ---------------------------------------------------------------------------
// 불러오기 — 엄격 검증 + 안전 기본값
// ---------------------------------------------------------------------------

const REQUIRED_SERVER_FIELDS: Array<{ key: keyof ProfileServerSettings; label: string }> = [
  { key: 'serverName', label: '서버 이름(serverName)' },
  { key: 'motd', label: '소개 문구(motd)' },
  { key: 'mcVersion', label: '마인크래프트 버전(mcVersion)' },
  { key: 'javaPort', label: 'PC 포트(javaPort)' },
  { key: 'bedrockPort', label: '모바일 포트(bedrockPort)' },
  { key: 'gamemode', label: '게임 모드(gamemode)' },
  { key: 'difficulty', label: '난이도(difficulty)' },
  { key: 'maxPlayers', label: '최대 동시 접속(maxPlayers)' },
  { key: 'viewDistance', label: '시야 거리(viewDistance)' },
];

const GAMEMODES: readonly GameModeType[] = ['survival', 'creative', 'adventure'];
const DIFFICULTIES: readonly DifficultyMode[] = ['peaceful', 'easy', 'normal', 'hard'];
const PLATFORMS: readonly ServerPlatform[] = ['paper', 'purpur', 'fabric'];
const AUTH_MODES: readonly AuthMode[] = ['floodgate', 'offline'];
const COOLDOWNS: readonly CooldownDisplay[] = ['title', 'actionbar', 'false'];
const OPTIMIZATION_PRESETS: readonly OptimizationPreset[] = ['low-latency', 'balanced', 'power-saver', 'low-spec'];
const BEDROCK_PREFIXES = ['.', 'BE_', '*', ''];

const MC_VERSION_RE = /^\d{1,3}\.\d{1,3}(?:\.\d{1,3})?$/;

function defaultSimulationDistance(viewDistance: number): number {
  return Math.max(3, Math.min(32, Math.min(viewDistance, 8)));
}

export function importProfileFromText(text: string, opts: ProfileImportOptions = {}): ProfileImportResult {
  if (typeof text !== 'string' || text.trim().length === 0) {
    return fail('INVALID_JSON', '프로필 파일이 비어 있습니다. 이 앱에서 내보낸 .crossplay-profile.json 파일을 선택해 주세요.');
  }

  const byteLength = new TextEncoder().encode(text).length;
  if (byteLength > MAX_PROFILE_BYTES) {
    return fail(
      'FILE_TOO_LARGE',
      `프로필 파일이 너무 큽니다 (${formatBytes(byteLength)}, 최대 512KB). 이 앱에서 내보낸 .crossplay-profile.json 파일인지 확인해 주세요.`
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return fail(
      'INVALID_JSON',
      '프로필 파일을 JSON 으로 읽을 수 없습니다. 파일이 손상되었거나 .crossplay-profile.json 형식이 아닙니다.'
    );
  }

  if (!isRecord(parsed)) {
    return fail('NOT_A_PROFILE', '이 파일은 CrossPlay Forge 프로필이 아닙니다. 최상위가 JSON 객체여야 합니다.');
  }

  const rawSchema = parsed.schema;
  if (typeof rawSchema !== 'string' || !/^crossplay-forge-profile\/v\d+$/.test(rawSchema)) {
    return fail(
      'NOT_A_PROFILE',
      '이 파일은 CrossPlay Forge 프로필(.crossplay-profile.json)이 아닙니다. 파일에 "schema": "crossplay-forge-profile/v1" 항목이 있어야 합니다.'
    );
  }
  if (rawSchema !== PROFILE_SCHEMA) {
    const versionNumber = Number(rawSchema.split('/v')[1]);
    if (versionNumber > 1) {
      return fail(
        'UNSUPPORTED_VERSION',
        `이 프로필은 더 최신 형식(${rawSchema})으로 만들어졌습니다. 최신 버전의 앱에서 다시 불러와 주세요.`
      );
    }
    return fail(
      'UNSUPPORTED_VERSION',
      `지원하지 않는 프로필 버전(${rawSchema})입니다. 이 앱은 ${PROFILE_SCHEMA} 형식만 불러올 수 있습니다.`
    );
  }

  const rawServer = parsed.server;
  if (!isRecord(rawServer)) {
    return fail('MISSING_FIELDS', '프로필에 서버 설정(server) 항목이 없습니다. 파일이 손상되었거나 다른 형식입니다.');
  }

  // 1) 필수 항목 존재 여부
  const missing = REQUIRED_SERVER_FIELDS.filter(({ key }) => rawServer[key] === undefined || rawServer[key] === null);
  if (missing.length > 0) {
    return fail(
      'MISSING_FIELDS',
      `프로필에 필요한 항목이 빠져 있습니다: ${missing.map((m) => m.label).join(', ')}`
    );
  }

  const warnings: string[] = [];
  const clampWarn = (label: string, received: unknown, applied: number | string) => {
    warnings.push(`${label} 값(${String(received)})이 허용 범위를 벗어나 ${applied}(으)로 조정했습니다.`);
  };

  // 2) 필수 항목 타입·값 검증
  const serverName = cleanText(rawServer.serverName, 64);
  if (serverName === null) {
    return fail('INVALID_FIELD', '서버 이름(serverName)은 문자열이어야 합니다.');
  }
  if (serverName.length === 0) {
    return fail('INVALID_FIELD', '서버 이름(serverName)이 비어 있습니다. 1자 이상 입력해 주세요.');
  }

  const motd = cleanText(rawServer.motd, 120);
  if (motd === null) {
    return fail('INVALID_FIELD', '소개 문구(motd)는 문자열이어야 합니다.');
  }

  if (typeof rawServer.mcVersion !== 'string' || !MC_VERSION_RE.test(rawServer.mcVersion.trim())) {
    return fail(
      'INVALID_FIELD',
      `마인크래프트 버전(mcVersion) 형식이 올바르지 않습니다. (받은 값: ${String(rawServer.mcVersion).slice(0, 30)}) — 예: "1.21.11"`
    );
  }
  const mcVersion = rawServer.mcVersion.trim();

  if (!isIntInRange(rawServer.javaPort, 1024, 65535)) {
    return fail(
      'INVALID_FIELD',
      `PC 포트(javaPort)는 1024~65535 사이의 정수여야 합니다. (받은 값: ${String(rawServer.javaPort).slice(0, 30)})`
    );
  }
  if (!isIntInRange(rawServer.bedrockPort, 1024, 65535)) {
    return fail(
      'INVALID_FIELD',
      `모바일 포트(bedrockPort)는 1024~65535 사이의 정수여야 합니다. (받은 값: ${String(rawServer.bedrockPort).slice(0, 30)})`
    );
  }
  if (rawServer.javaPort === rawServer.bedrockPort) {
    return fail('INVALID_FIELD', 'PC 포트(javaPort)와 모바일 포트(bedrockPort)가 같습니다. 서로 다른 포트를 사용해야 합니다.');
  }

  if (typeof rawServer.gamemode !== 'string' || !(GAMEMODES as readonly string[]).includes(rawServer.gamemode)) {
    return fail(
      'INVALID_FIELD',
      `게임 모드(gamemode)는 survival·creative·adventure 중 하나여야 합니다. (받은 값: ${String(rawServer.gamemode).slice(0, 30)})`
    );
  }
  const gamemode = rawServer.gamemode as GameModeType;

  if (typeof rawServer.difficulty !== 'string' || !(DIFFICULTIES as readonly string[]).includes(rawServer.difficulty)) {
    return fail(
      'INVALID_FIELD',
      `난이도(difficulty)는 peaceful·easy·normal·hard 중 하나여야 합니다. (받은 값: ${String(rawServer.difficulty).slice(0, 30)})`
    );
  }
  const difficulty = rawServer.difficulty as DifficultyMode;

  if (!isIntInRange(rawServer.maxPlayers, 1, 500)) {
    return fail(
      'INVALID_FIELD',
      `최대 동시 접속(maxPlayers)은 1~500 사이의 정수여야 합니다. (받은 값: ${String(rawServer.maxPlayers).slice(0, 30)})`
    );
  }
  const maxPlayers = rawServer.maxPlayers;

  if (!isIntInRange(rawServer.viewDistance, 3, 32)) {
    return fail(
      'INVALID_FIELD',
      `시야 거리(viewDistance)는 3~32 사이의 정수여야 합니다. (받은 값: ${String(rawServer.viewDistance).slice(0, 30)})`
    );
  }
  const viewDistance = rawServer.viewDistance;

  // 3) 선택 항목 — 안전 기본값 + 범위 보정
  const platform = pickEnum(rawServer.platform, PLATFORMS, 'paper');
  if (rawServer.platform !== undefined && rawServer.platform !== platform) {
    warnings.push(`지원하지 않는 서버 플랫폼(${String(rawServer.platform).slice(0, 20)})은 paper 로 대체했습니다.`);
  }

  const authMode = pickEnum(rawServer.authMode, AUTH_MODES, 'floodgate');
  if (rawServer.authMode !== undefined && rawServer.authMode !== authMode) {
    warnings.push(`알 수 없는 인증 모드(${String(rawServer.authMode).slice(0, 20)})는 floodgate 로 대체했습니다.`);
  }

  let bedrockPrefix = '.';
  if (rawServer.bedrockPrefix !== undefined) {
    if (typeof rawServer.bedrockPrefix === 'string' && rawServer.bedrockPrefix.length <= 8) {
      if (BEDROCK_PREFIXES.includes(rawServer.bedrockPrefix)) {
        bedrockPrefix = rawServer.bedrockPrefix;
      } else {
        warnings.push(`닉네임 접두사(${JSON.stringify(rawServer.bedrockPrefix.slice(0, 12))})는 앱 선택지에 없어 "."로 대체했습니다.`);
      }
    } else {
      warnings.push('닉네임 접두사 값이 올바르지 않아 "."로 대체했습니다.');
    }
  }

  let ramGb = 4;
  if (rawServer.ramGb !== undefined) {
    if (typeof rawServer.ramGb === 'number' && Number.isFinite(rawServer.ramGb)) {
      const rounded = Math.round(rawServer.ramGb);
      ramGb = Math.max(2, Math.min(16, rounded));
      if (ramGb !== rawServer.ramGb) clampWarn('할당 RAM(ramGb)', rawServer.ramGb, `${ramGb}GB`);
    } else {
      warnings.push('할당 RAM(ramGb) 값이 올바르지 않아 4GB 로 대체했습니다.');
    }
  }

  let simulationDistance = defaultSimulationDistance(viewDistance);
  if (rawServer.simulationDistance !== undefined) {
    if (isIntInRange(rawServer.simulationDistance, 3, 32)) {
      simulationDistance = rawServer.simulationDistance;
    } else {
      warnings.push(`시뮬레이션 거리(simulationDistance)가 범위를 벗어나 ${simulationDistance}(으)로 대체했습니다.`);
    }
  }

  let compressionLevel = 2;
  if (rawServer.compressionLevel !== undefined) {
    if (isIntInRange(rawServer.compressionLevel, 0, 9)) {
      compressionLevel = rawServer.compressionLevel;
    } else {
      warnings.push('Geyser 압축 단계(compressionLevel)가 0~9 범위를 벗어나 2 로 대체했습니다.');
    }
  }

  const allowFlight = rawServer.allowFlight === undefined ? true : rawServer.allowFlight === true;
  const allowNetherRoof = rawServer.allowNetherRoof === undefined ? true : rawServer.allowNetherRoof === true;
  const showCooldown = pickEnum(rawServer.showCooldown, COOLDOWNS, 'actionbar');
  const optimizationPreset = pickEnum(rawServer.optimizationPreset, OPTIMIZATION_PRESETS, 'balanced');

  // 4) 비속어·패드립 차단 (앱의 서버 이름/MOTD 필터와 같은 기준)
  const nameProfanity = detectProfanity(serverName);
  if (nameProfanity.blocked) {
    return fail(
      'PROFANITY_BLOCKED',
      `프로필의 서버 이름에 부적절한 표현이 있어 불러올 수 없습니다. (감지: ${formatProfanityMatches(nameProfanity.matches)})`
    );
  }
  const motdProfanity = detectProfanity(motd);
  if (motdProfanity.blocked) {
    return fail(
      'PROFANITY_BLOCKED',
      `프로필의 소개 문구(MOTD)에 부적절한 표현이 있어 불러올 수 없습니다. (감지: ${formatProfanityMatches(motdProfanity.matches)})`
    );
  }

  const server: ProfileServerSettings = {
    mcVersion,
    serverName,
    motd,
    platform,
    javaPort: rawServer.javaPort,
    bedrockPort: rawServer.bedrockPort,
    gamemode,
    difficulty,
    maxPlayers,
    viewDistance,
    simulationDistance,
    authMode,
    bedrockPrefix,
    ramGb,
    allowFlight,
    showCooldown,
    allowNetherRoof,
    compressionLevel,
    optimizationPreset,
  };

  // 5) 플러그인 목록 정규화
  const plugins: ProfilePluginEntry[] = [];
  const pluginById: Partial<Record<ProfilePluginId, ProfilePluginEntry>> = {};
  if (Array.isArray(parsed.plugins)) {
    let unknownPluginCount = 0;
    for (const item of parsed.plugins) {
      if (!isRecord(item) || typeof item.id !== 'string') {
        unknownPluginCount += 1;
        continue;
      }
      const id = item.id as ProfilePluginId;
      if (!PLUGIN_IDS.includes(id) || pluginById[id]) {
        if (!PLUGIN_IDS.includes(id)) unknownPluginCount += 1;
        continue;
      }
      const version = cleanText(item.version, 40) ?? '';
      const entry: ProfilePluginEntry = {
        id,
        name: PLUGIN_LABELS[id],
        version,
        enabled: item.enabled === undefined ? id === 'geyser' : item.enabled === true,
      };
      if (isIntInRange(item.build, 0, 1_000_000)) entry.build = item.build;
      pluginById[id] = entry;
      plugins.push(entry);
    }
    if (unknownPluginCount > 0) {
      warnings.push(`알 수 없는 플러그인 항목 ${unknownPluginCount}개는 무시했습니다.`);
    }
  }

  // 6) 프리셋 선택 정규화
  const presetIds: string[] = [];
  if (Array.isArray(parsed.presets)) {
    let unknownPresetCount = 0;
    for (const item of parsed.presets) {
      if (isKnownPresetId(item)) {
        if (!presetIds.includes(item)) presetIds.push(item);
      } else {
        unknownPresetCount += 1;
      }
    }
    if (unknownPresetCount > 0) {
      warnings.push(`이 버전에 없는 프리셋 ${unknownPresetCount}개는 건너뛰었습니다.`);
    }
    if (presetIds.length > 16) {
      presetIds.length = 16;
      warnings.push('프리셋이 너무 많아 앞의 16개만 불러왔습니다.');
    }
  } else if (parsed.presets !== undefined) {
    warnings.push('프리셋 목록(presets) 형식이 올바르지 않아 선택 없음으로 처리했습니다.');
  }

  // 7) AI 변환기 설정 — 화이트리스트로만 복사(비밀값 제거)
  const aiConverter = sanitizeAiSettings(isRecord(parsed.aiConverter) ? parsed.aiConverter : undefined);

  // 8) 현재 카탈로그와의 호환 점검 + ServerConfig 패치 만들기
  const configPatch: Partial<ServerConfig> = {
    platform: server.platform,
    serverName: server.serverName,
    motd: server.motd,
    javaPort: server.javaPort,
    bedrockPort: server.bedrockPort,
    gamemode: server.gamemode,
    difficulty: server.difficulty,
    maxPlayers: server.maxPlayers,
    viewDistance: server.viewDistance,
    simulationDistance: server.simulationDistance,
    authMode: server.authMode,
    bedrockPrefix: server.bedrockPrefix,
    ramGb: server.ramGb,
    allowFlight: server.allowFlight,
    showCooldown: server.showCooldown,
    allowNetherRoof: server.allowNetherRoof,
    compressionLevel: server.compressionLevel,
    optimizationPreset: server.optimizationPreset,
  };

  const catalogVersions = opts.catalog?.paperVersions;
  if (catalogVersions && catalogVersions.length > 0) {
    const exists = catalogVersions.some((v) => v.version === server.mcVersion);
    if (exists) {
      configPatch.mcVersion = server.mcVersion;
    } else {
      warnings.push(
        `프로필의 마인크래프트 버전(${server.mcVersion})은 현재 공식 목록에 없어 현재 선택을 유지합니다.`
      );
    }
  } else {
    configPatch.mcVersion = server.mcVersion;
  }

  if (Array.isArray(parsed.plugins)) {
    const isEnabled = (id: ProfilePluginId) => pluginById[id]?.enabled === true;
    const includeViaVersion = isEnabled('viaversion');
    configPatch.includeViaVersion = includeViaVersion;
    configPatch.includeViaBackwards = includeViaVersion && isEnabled('viabackwards');
    configPatch.includeSkinsRestorer = isEnabled('skinsrestorer');
    configPatch.includeChunky = isEnabled('chunky');
    configPatch.includeSpark = isEnabled('spark');
    // TAB 은 기본 제공(true). 이 항목이 없는 예전 프로필은 기본값(true)을 유지한다.
    configPatch.includeTab = pluginById.tab ? isEnabled('tab') : true;

    if (server.authMode === 'floodgate' && pluginById.floodgate && !pluginById.floodgate.enabled) {
      warnings.push(
        '인증 모드는 Floodgate 인데 플러그인 목록의 Floodgate 가 꺼져 있습니다. 인증 모드를 기준으로 불러옵니다.'
      );
    }
    if (includeViaVersion && pluginById.viabackwards && !pluginById.viabackwards.enabled) {
      warnings.push('ViaBackwards 는 꺼져 있어 구버전 클라이언트 호환이 제한될 수 있습니다.');
    }

    if (opts.catalog) {
      const mismatches: string[] = [];
      for (const entry of plugins) {
        if (!entry.enabled || !entry.version) continue;
        const current = catalogPluginInfo(opts.catalog, entry.id).version;
        if (current && current !== entry.version) {
          mismatches.push(`${entry.name} ${entry.version} → 현재 ${current}`);
        }
      }
      if (mismatches.length > 0) {
        warnings.push(
          `플러그인 버전이 현재 공식 목록과 달라 서버 팩을 만들 때는 최신 빌드를 사용합니다: ${mismatches.join(', ')}`
        );
      }
    }
  } else {
    warnings.push('플러그인 목록이 없어 현재 서버의 플러그인 선택을 그대로 유지합니다.');
  }

  const profile: CrossplayProfileV1 = {
    schema: PROFILE_SCHEMA,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    generator: { app: 'CrossPlay Forge', formatVersion: 1, note: NO_SECRET_NOTE },
    server,
    plugins,
    presets: presetIds,
    aiConverter,
  };

  // 최종 안전망: 정규화된 프로필 JSON 에 비밀값이 남지 않았는지 한 번 더 확인한다.
  const scan = scanForSecrets(JSON.stringify(profile));
  if (!scan.clean) {
    return fail(
      'INVALID_FIELD',
      `프로필에 저장하면 안 되는 민감 정보가 포함되어 불러오지 않았습니다. (감지: ${scan.findings.slice(0, 3).join(', ')})`
    );
  }

  const enabledPluginCount = plugins.filter((p) => p.enabled).length;
  const notice =
    `프로필 '${server.serverName}' (${PROFILE_SCHEMA}) 불러오기 완료 — ` +
    `플러그인 ${enabledPluginCount}개 포함 · 프리셋 ${presetIds.length}개 · ` +
    'API 키·비밀번호는 저장·복원하지 않습니다.';

  return {
    ok: true,
    profile,
    configPatch,
    presetIds,
    aiConverter,
    warnings,
    notice,
  };
}

export async function importProfileFromFile(
  file: ProfileFileLike | null | undefined,
  opts: ProfileImportOptions = {}
): Promise<ProfileImportResult> {
  if (!file || typeof file.text !== 'function') {
    return fail('READ_FAILED', '프로필 파일을 읽을 수 없습니다. 파일을 다시 선택해 주세요.');
  }
  if (typeof file.size === 'number' && file.size > MAX_PROFILE_BYTES) {
    return fail(
      'FILE_TOO_LARGE',
      `프로필 파일이 너무 큽니다 (${formatBytes(file.size)}, 최대 512KB). 이 앱에서 내보낸 .crossplay-profile.json 파일인지 확인해 주세요.`
    );
  }
  let text: string;
  try {
    text = await file.text();
  } catch {
    return fail('READ_FAILED', '프로필 파일을 읽지 못했습니다. 파일이 삭제되었거나 권한이 없는지 확인해 주세요.');
  }
  return importProfileFromText(text, opts);
}

/**
 * 불러온 프로필을 현재 ServerConfig 에 안전하게 병합한다.
 * - EULA 동의(acceptEula)와 JAR 포함 여부(includeJars)는 프로필로 이전하지 않고 현재 값을 유지한다.
 * - 현재 값에 없던 키가 패치에 섞여 있어도 알려진 ServerConfig 키만 복사된다(configPatch 는 import 단계에서 이미 허용 키만 담는다).
 */
export function applyProfileToConfig(prev: ServerConfig, imported: ProfileImportOk): ServerConfig {
  return {
    ...prev,
    ...imported.configPatch,
  };
}
