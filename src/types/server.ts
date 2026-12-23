export type WorkspaceTab = 'builder' | 'mods-plugins' | 'upgrader' | 'optimization' | 'network' | 'invite' | 'diagnostics' | 'ai-converter' | 'oracle' | 'ai-control';

export type OptimizationPreset = 'low-latency' | 'balanced' | 'power-saver' | 'low-spec';

export type ServerPlatform = 'paper' | 'purpur' | 'fabric';
export type AuthMode = 'floodgate' | 'offline';
export type NetworkMode = 'playit' | 'port-forward' | 'lan';
export type DifficultyMode = 'peaceful' | 'easy' | 'normal' | 'hard';
export type GameModeType = 'survival' | 'creative' | 'adventure';
export type CooldownDisplay = 'title' | 'actionbar' | 'false';

export interface PluginAssetInfo {
  id: string;
  name: string;
  version: string;
  build?: number;
  downloadUrl: string;
  fileName: string;
  summary?: string;
}

export interface PaperVersionOption {
  version: string;
  latestBuild: number;
  downloadUrl: string;
  fileName: string;
  recommendedJava: number;
}

export interface CatalogPayload {
  fetchedAt: string;
  source: 'live' | 'cached' | 'fallback';
  paperVersions: PaperVersionOption[];
  geyser: PluginAssetInfo;
  floodgate: PluginAssetInfo;
  viaversion: PluginAssetInfo;
  viabackwards: PluginAssetInfo;
  skinsrestorer: PluginAssetInfo;
  chunky: PluginAssetInfo;
  spark: PluginAssetInfo;
  /** TAB (NEZNAMY) — 최신 통합 빌드 (Paper 1.20.4 · 1.21.5~ · 26.x) */
  tab: PluginAssetInfo;
  /** TAB (NEZNAMY) — Paper 1.20.5~1.21.4 전용 빌드 (이 구간만 jar가 따로 배포됨) */
  tabLegacy: PluginAssetInfo;
}

export interface ServerConfig {
  serverName: string;
  motd: string;
  mcVersion: string;
  platform: ServerPlatform;
  javaPort: number;
  bedrockPort: number;
  authMode: AuthMode;
  bedrockPrefix: string;
  ramGb: number;
  maxPlayers: number;
  difficulty: DifficultyMode;
  gamemode: GameModeType;
  viewDistance: number;
  simulationDistance: number;
  allowFlight: boolean;
  showCooldown: CooldownDisplay;
  allowNetherRoof: boolean;
  includeViaVersion: boolean;
  includeViaBackwards: boolean;
  includeSkinsRestorer: boolean;
  includeChunky: boolean;
  includeSpark: boolean;
  /** TAB (NEZNAMY) 접속자 목록·핑·TPS·머리말/꼬리말 플러그인 — 기본 제공(true) */
  includeTab: boolean;
  networkMode: NetworkMode;
  acceptEula: boolean;
  includeJars: boolean;
  publicHost: string;
  optimizationPreset: OptimizationPreset;
  compressionLevel: number;
}

export type DiagnosticSeverity = 'error' | 'warning' | 'upgrade';

export interface DiagnosticIssue {
  id: string;
  severity: DiagnosticSeverity;
  file: string;
  title: string;
  description: string;
  beforeValue: string;
  afterValue: string;
  autoFixable: boolean;
}

export interface ExistingServerAnalysis {
  detectedPlugins: string[];
  detectedCore: string;
  parsedProperties: Record<string, string>;
  hasGeyser: boolean;
  hasFloodgate: boolean;
  hasViaVersion: boolean;
  issues: DiagnosticIssue[];
  upgradedConfig: Partial<ServerConfig>;
  upgradedPropertiesText: string;
  upgradedGeyserText: string;
  upgradedFloodgateText: string;
}

export interface ServerPingSideResult {
  reachable: boolean;
  latencyMs?: number;
  version?: string;
  playersOnline?: number;
  playersMax?: number;
  motd?: string;
  error?: string;
}

export interface ServerPingResponse {
  host: string;
  javaPort: number;
  bedrockPort: number;
  checkedAt: string;
  java: ServerPingSideResult;
  bedrock: ServerPingSideResult;
  summary: string;
}
