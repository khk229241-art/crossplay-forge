import type { CatalogPayload, ServerConfig } from '../types/server';
import { buildStartBat } from './bundleBuilder';
import { FALLBACK_CATALOG } from './defaultCatalog';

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
    // TAB (NEZNAMY) — 접속자 목록·핑·TPS·머리말/꼬리말은 기본 제공. 원치 않으면 빌더에서 체크 해제.
    includeTab: true,
    networkMode: 'playit',
    // Mojang EULA(https://aka.ms/MinecraftEULA)는 기본값으로 미리 동의하지 않는다.
    // 사용자가 빌더의 EULA 체크박스로 명시적으로 동의한 경우에만 eula=true 로 생성된다.
    acceptEula: false,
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
  # Bedrock 26.60+ 는 NetherNet 전용입니다. raknet 이면 Terracotta / InitialConnection-149 가 납니다.
  transport: nethernet
  webrtc-port: 0
  signaling:
    mode: builtin
    stun-discovery: true
    # 공유기(NAT) 뒤에서 Door / InitialConnection-83 이 나면 공인 IP 를 적으세요: ["내공인IP:${cfg.bedrockPort}"]
    advertise-addresses: []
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
  // 미리보기가 실제 다운로드되는 start-server.bat 과 똑같은 내용이 되도록
  // bundleBuilder 의 생성 함수를 그대로 사용한다 (카탈로그가 없으면 내장 표준 카탈로그).
  return buildStartBat(cfg, catalog ?? FALLBACK_CATALOG);
}

export function buildBedrockDeepLink(serverName: string, host: string, port: number): string {
  const cleanHost = host.trim() || '127.0.0.1';
  const cleanName = (serverName.trim() || 'CrossPlay Server').replace(/[|]/g, ' ');
  return `minecraft://?addExternalServer=${encodeURIComponent(cleanName)}|${cleanHost}:${port}`;
}
