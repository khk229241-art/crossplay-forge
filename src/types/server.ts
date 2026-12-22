export type WorkspaceTab = 'builder' | 'upgrader' | 'optimization' | 'network' | 'invite' | 'diagnostics' | 'ai-converter';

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
