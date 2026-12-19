import type { CatalogPayload, ServerConfig } from '../types/server';

export function createDefaultConfig(): ServerConfig {
  return {
    serverName: '우리들의 크로스플레이 서버',
    motd: 'PC 자바 + 모바일 베드락 통합 생존 서버',
    mcVersion: '1.21.11',
    platform: 'paper',
    javaPort: 25565,
    bedrockPort: 19132,
    authMode: 'floodgate',
    bedrockPrefix: '.',
    ramGb: 4,
    maxPlayers: 20,
    difficulty: 'normal',
    gamemode: 'survival',
    viewDistance: 10,
    simulationDistance: 8,
    allowFlight: true,
    showCooldown: 'actionbar',
    allowNetherRoof: true,
    includeViaVersion: true,
    includeViaBackwards: true,
    includeSkinsRestorer: true,
    includeChunky: false,
    includeSpark: false,
    networkMode: 'playit',
    acceptEula: true,
    includeJars: false,
    publicHost: 'play.example-server.gg',
    optimizationPreset: 'balanced',
    compressionLevel: 2,
  };
}

export function generateServerPropertiesPreview(cfg: ServerConfig): string {
  const isOffline = cfg.authMode === 'offline';
  return [
    '# CrossPlay Forge — server.properties',
    `motd=${cfg.motd.replace(/\n/g, ' ')}`,
    `server-port=${cfg.javaPort}`,
    `online-mode=${isOffline ? 'false' : 'true'}`,
    `enforce-secure-profile=false`,
    `allow-flight=${cfg.allowFlight ? 'true' : 'false'}`,
    `max-players=${cfg.maxPlayers}`,
    `difficulty=${cfg.difficulty}`,
    `gamemode=${cfg.gamemode}`,
    `view-distance=${cfg.viewDistance}`,
    `simulation-distance=${cfg.simulationDistance}`,
    'enable-command-block=true',
    'spawn-protection=0',
    'pvp=true',
    'white-list=false',
    'enforce-whitelist=false',
    'sync-chunk-writes=true',
    'prevent-proxy-connections=false',
  ].join('\n');
}

export function generateGeyserYamlPreview(cfg: ServerConfig): string {
  const authType = cfg.authMode === 'floodgate' ? 'floodgate' : 'offline';
  return `# CrossPlay Forge — plugins/Geyser-Spigot/config.yml
bedrock:
  address: 0.0.0.0
  port: ${cfg.bedrockPort}
  clone-remote-port: false
  motd1: "${cfg.serverName.replace(/"/g, '\\"')}"
  motd2: "${cfg.motd.replace(/"/g, '\\"')}"
  server-name: "${cfg.serverName.replace(/"/g, '\\"')}"
  compression-level: ${cfg.compressionLevel ?? 2}
  enable-proxy-protocol: false

advanced:
  mtu: 1400
  use-direct-byte-buffers: true
  cache-chunks: true

remote:
  address: auto
  port: ${cfg.javaPort}
  auth-type: ${authType}
  allow-password-authentication: true
  use-proxy-protocol: false
  forward-hostname: false

floodgate-key-file: key.pem
command-suggestions: true
passthrough-motd: true
passthrough-player-counts: true
forward-player-ping: true
max-players: ${cfg.maxPlayers}
allow-third-party-capes: true
show-cooldown: ${cfg.showCooldown}
show-coordinates: true
above-bedrock-nether-building: ${cfg.allowNetherRoof ? 'true' : 'false'}
force-resource-packs: true
xbox-achievements-enabled: false
config-version: 4`;
}

export function generateFloodgateYamlPreview(cfg: ServerConfig): string {
  return `# CrossPlay Forge — plugins/floodgate/config.yml
key-file-name: key.pem
username-prefix: "${cfg.bedrockPrefix}"
replace-spaces: true
default-locale: ko_KR
player-link:
  enabled: true
  require-linking: false
  enable-own-linking: true
  allowed-linking-methods:
    - GLOBAL_LINKING
debug: false
config-version: 2`;
}

export function generateStartBatPreview(cfg: ServerConfig, catalog: CatalogPayload | null): string {
  const paper = catalog?.paperVersions.find((v) => v.version === cfg.mcVersion) || catalog?.paperVersions[0];
  const ramMb = Math.max(2, cfg.ramGb) * 1024;
  const paperName = paper ? `PaperMC ${paper.version} (#${paper.latestBuild})` : `PaperMC ${cfg.mcVersion}`;
  return `@echo off
chcp 65001 >nul
title ${cfg.serverName} - CrossPlay Forge
if not exist "plugins" mkdir plugins
:: Auto-downloads ${paperName}, GeyserMC${cfg.authMode === 'floodgate' ? ', Floodgate' : ''}${cfg.includeViaVersion ? ', ViaVersion' : ''}
java -Xms${ramMb}M -Xmx${ramMb}M -XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -jar server.jar nogui
pause`;
}

export function buildBedrockDeepLink(serverName: string, host: string, port: number): string {
  const cleanHost = host.trim() || '127.0.0.1';
  const cleanName = (serverName.trim() || 'CrossPlay Server').replace(/[|]/g, ' ');
  return `minecraft://?addExternalServer=${encodeURIComponent(cleanName)}|${cleanHost}:${port}`;
}
