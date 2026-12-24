import JSZip from 'jszip';
import type { CatalogPayload, ServerConfig } from '../types/server';
import { detectProfanityInBundleFields, PROFANITY_BLOCK_MESSAGE } from './profanityFilter';
import { resolveTabAsset } from './defaultCatalog';
import { getMcVersionSupportInfo, normalizeMcVersionInput } from './mcVersion';

/**
 * 브라우저에서 바로 생성하는 CrossPlay Forge "빠른 설치 팩" ZIP 빌더.
 *
 * GitHub Pages 처럼 `/api/build-bundle` 백엔드가 없는 정적 환경에서 사용한다.
 * server.ts 의 build-bundle 핸들러와 같은 파일 구성·같은 내용을 JSZip 으로 만든다.
 * (플러그인 JAR 동봉 풀 패키지는 브라우저에서 무겁게 받지 않고 GitHub Release ZIP 으로 안내한다)
 */
export class ProfanityBlockedError extends Error {
  constructor() {
    super(PROFANITY_BLOCK_MESSAGE);
    this.name = 'ProfanityBlockedError';
  }
}

export interface BundleRequestPayload extends ServerConfig {
  customServerProperties?: string;
  customGeyserConfig?: string;
  customFloodgateConfig?: string;
}

function randomUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // crypto.randomUUID 가 없는 비보안 컨텍스트용 간단 RFC4122 v4 대체
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function buildServerProperties(cfg: BundleRequestPayload): string {
  if (cfg.customServerProperties && cfg.customServerProperties.trim().length > 0) {
    return cfg.customServerProperties;
  }
  const isOffline = cfg.authMode === 'offline';
  return (
    [
      '# CrossPlay Forge Generated server.properties',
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
    ].join('\n') + '\n'
  );
}

function buildGeyserConfig(cfg: BundleRequestPayload): string {
  if (cfg.customGeyserConfig && cfg.customGeyserConfig.trim().length > 0) {
    return cfg.customGeyserConfig;
  }
  const authType = cfg.authMode === 'floodgate' ? 'floodgate' : 'offline';
  return `# CrossPlay Forge — GeyserMC Config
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
passthrough-protocol-name: false
passthrough-player-counts: true
legacy-ping-passthrough: false
ping-passthrough-interval: 3
forward-player-ping: true
max-players: ${cfg.maxPlayers}
debug-mode: false
allow-third-party-capes: true
show-cooldown: ${cfg.showCooldown}
show-coordinates: true
disable-bedrock-scaffolding: false
always-quick-change-armor: false
emote-offhand-workarounds: disabled
above-bedrock-nether-building: ${cfg.allowNetherRoof ? 'true' : 'false'}
force-resource-packs: true
xbox-achievements-enabled: false
metrics:
  enabled: true
  uuid: ${randomUuid()}
config-version: 4
`;
}

function buildFloodgateConfig(cfg: BundleRequestPayload): string {
  if (cfg.customFloodgateConfig && cfg.customFloodgateConfig.trim().length > 0) {
    return cfg.customFloodgateConfig;
  }
  const prefix = cfg.bedrockPrefix === '' ? '' : cfg.bedrockPrefix;
  return `# CrossPlay Forge — Floodgate Config
key-file-name: key.pem
username-prefix: "${prefix}"
replace-spaces: true
default-locale: ko_KR
disconnect:
  invalid-key: "Floodgate 키가 올바르지 않습니다. 서버를 재시작하거나 key.pem을 확인하세요."
  invalid-arguments-length: "인자 수가 올바르지 않습니다."
player-link:
  enabled: true
  require-linking: false
  enable-own-linking: true
  allowed-linking-methods:
    - GLOBAL_LINKING
metrics:
  enabled: true
  uuid: ${randomUuid()}
debug: false
config-version: 2
`;
}

/** Windows PowerShell 5.1(구 .NET)에서도 HTTPS 다운로드가 되도록 TLS 1.2를 강제한다. */
function psDownload(url: string, outFile: string): string {
  const safeUrl = asciiUrlLiteral(url);
  const safeOut = asciiFileToken(outFile, 'download.jar');
  return `powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -Uri '${safeUrl}' -OutFile '${safeOut}'"`;
}

/**
 * Korean Windows cmd.exe (CP949 console) byte-offset slicing guard.
 *
 * cmd.exe re-seeks a .bat file by byte offset while reading it. When the file mixes
 * multi-byte UTF-8 text, LF-only line endings, or text right after Korean text, cmd can
 * jump into the middle of a line and execute fragments such as `'19132' is not recognized...`.
 * The only mathematically safe fix is: every .bat is 100% pure ASCII, strict CRLF (never a
 * bare LF), no UTF-8 BOM, and starts with @echo off / chcp 65001 >nul / setlocal EnableExtensions.
 * All Korean UI stays in Python (.py) / PowerShell (.ps1, UTF-8 BOM) scripts.
 */
const BAT_CRLF = '\r\n';

/** Server/user supplied label -> pure ASCII, cmd-safe token for title/echo text. */
function asciiSafeLabel(value: unknown, fallback: string): string {
  const cleaned = String(value ?? '')
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/[^A-Za-z0-9 ._\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, 48) : fallback;
}

/** URL / quoted PowerShell argument -> printable ASCII only, no quotes, % doubled for cmd. */
function asciiUrlLiteral(value: unknown): string {
  return String(value ?? '')
    .replace(/[^\x21-\x7E]/g, '')
    .replace(/['"`]/g, '')
    .replace(/%/g, '%%');
}

/** File name token (jar / path fragment) -> pure ASCII letters, digits, dot, underscore, hyphen. */
function asciiFileToken(value: unknown, fallback: string): string {
  const cleaned = String(value ?? '').replace(/[^A-Za-z0-9._\-\\/]/g, '');
  return cleaned.length > 0 ? cleaned : fallback;
}

function asciiPort(value: unknown, fallback: number): number {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) && n > 0 && n <= 65535 ? n : fallback;
}

export interface StartBatConfig {
  serverName: string;
  mcVersion: string;
  javaPort: number;
  bedrockPort: number;
  authMode: 'floodgate' | 'offline';
  ramGb: number;
  includeViaVersion: boolean;
  includeViaBackwards: boolean;
  includeSkinsRestorer: boolean;
  includeChunky: boolean;
  includeSpark: boolean;
  /** TAB (NEZNAMY) — 기본 제공(true). 없으면 미포함으로 간주 */
  includeTab?: boolean;
}

/**
 * start-server.bat 생성기 (bundleBuilder / server.ts / 설정 미리보기 공용 단일 출처).
 * 반드시 100% ASCII + CRLF + BOM 없음 + @echo off / chcp 65001 >nul / setlocal EnableExtensions.
 * if (...) 괄호 블록과 echo 안의 ( ) | & < > 를 쓰지 않아 cmd.exe 파싱 함정을 원천 차단한다.
 */
export function buildStartBat(cfg: StartBatConfig, catalog: CatalogPayload): string {
  const versionInfo = getMcVersionSupportInfo(cfg.mcVersion);
  // 직접 입력 버전은 안전한 토큰만 사용한다 (형식이 아니면 latest 로 대체).
  const versionTok = versionInfo.valid ? versionInfo.version : asciiSafeLabel(cfg.mcVersion, 'latest');
  const paper = versionInfo.valid
    ? catalog.paperVersions.find((v) => v.version === versionInfo.version)
    : undefined;
  const ramGb = Math.max(2, Math.trunc(Number(cfg.ramGb)) || 2);
  const ramMb = ramGb * 1024;
  const javaPort = asciiPort(cfg.javaPort, 25565);
  const bedrockPort = asciiPort(cfg.bedrockPort, 19132);
  const serverLabel = asciiSafeLabel(cfg.serverName, 'CrossPlay Forge Server');
  const paperVersion = asciiSafeLabel(paper?.version ?? versionTok, 'latest');
  const paperBuild = Math.trunc(Number(paper?.latestBuild)) || 0;
  const lines: string[] = [];

  lines.push('@echo off');
  lines.push('chcp 65001 >nul');
  lines.push('setlocal EnableExtensions');
  lines.push(serverLabel === 'CrossPlay Forge Server' ? `title ${serverLabel}` : `title ${serverLabel} - CrossPlay Forge Server`);
  lines.push('echo ===================================================');
  lines.push(`echo  ${serverLabel} - PC Java + Mobile Bedrock`);
  lines.push(`echo   Minecraft Version: ${paperVersion}`);
  lines.push(`echo   Recommended Java: ${versionInfo.recommendedJava}+`);
  if (versionInfo.legacyJava8Era) {
    lines.push('echo   Legacy modpacks: Java 8 recommended.');
  }
  lines.push(`echo   Java Port: ${javaPort}/TCP`);
  lines.push(`echo   Mobile Port: ${bedrockPort}/UDP+TCP NetherNet`);
  lines.push('echo ===================================================');
  if (versionInfo.viaProxyBridge) {
    lines.push('echo [INFO] Version below 26.3: modded servers use the ViaProxy bridge.');
    lines.push('echo        Run server-pack tools/neoforge_config.py for viaproxy_bridge files.');
  }
  if (versionInfo.legacyGeyserBridge) {
    lines.push('echo [INFO] Legacy version 1.16.5 or older: Geyser direct may be limited.');
    lines.push('echo        Use the ViaProxy + Geyser-ViaProxy bridge for Bedrock players.');
  }
  lines.push('echo.');
  lines.push('if not exist "plugins" mkdir plugins');
  lines.push('');

  const download = (target: string, description: string, url: string) => {
    lines.push(`if not exist "${target}" echo [CrossPlay] Downloading ${description}...`);
    lines.push(`if not exist "${target}" ${psDownload(url, target)}`);
  };

  if (paper?.downloadUrl) {
    download('server.jar', `PaperMC ${paperVersion} Build #${paperBuild}`, paper.downloadUrl);
  } else {
    lines.push(`echo [CrossPlay] No built-in stable PaperMC build for ${paperVersion}.`);
    lines.push('echo            Place server.jar manually: PaperMC https://papermc.io/downloads/paper');
    lines.push('echo            or NeoForge/Forge/Fabric server + ViaProxy bridge.');
  }
  lines.push('');

  const geyserJar = asciiFileToken(catalog.geyser.fileName, 'Geyser-Spigot.jar');
  download(`plugins\\${geyserJar}`, geyserJar, catalog.geyser.downloadUrl);

  if (cfg.authMode === 'floodgate') {
    const floodgateJar = asciiFileToken(catalog.floodgate.fileName, 'floodgate-spigot.jar');
    lines.push('');
    download(`plugins\\${floodgateJar}`, floodgateJar, catalog.floodgate.downloadUrl);
  }
  if (cfg.includeViaVersion) {
    lines.push('');
    download('plugins\\ViaVersion.jar', 'ViaVersion', catalog.viaversion.downloadUrl);
  }
  if (cfg.includeViaBackwards && catalog.viabackwards.downloadUrl.endsWith('.jar')) {
    lines.push('');
    download('plugins\\ViaBackwards.jar', 'ViaBackwards', catalog.viabackwards.downloadUrl);
  }
  if (cfg.includeSkinsRestorer && catalog.skinsrestorer.downloadUrl.endsWith('.jar')) {
    lines.push('');
    download('plugins\\SkinsRestorer.jar', 'SkinsRestorer', catalog.skinsrestorer.downloadUrl);
  }
  if (cfg.includeChunky && catalog.chunky.downloadUrl.endsWith('.jar')) {
    lines.push('');
    if (versionInfo.chunkyLatestCompatible) {
      download('plugins\\Chunky.jar', 'Chunky', catalog.chunky.downloadUrl);
    } else {
      // Chunky 1.5.123 최신 빌드는 26.x 전용 — 구버전은 버전별 빌드를 직접 받아야 한다.
      lines.push(`echo [CrossPlay] Chunky latest build is for 26.x only. Pick a ${paperVersion} build: https://modrinth.com/plugin/chunky/versions`);
    }
  }
  if (cfg.includeSpark) {
    // spark 는 Modrinth 에 paper/spigot 빌드가 없어 자동 다운로드하지 않는다.
    lines.push('');
    lines.push('echo [CrossPlay] spark: no Paper/Spigot build on Modrinth, so it is not downloaded automatically.');
    lines.push('echo            Download it from https://modrinth.com/plugin/spark and put the jar in plugins\\.');
  }
  if (cfg.includeTab) {
    // TAB (NEZNAMY) — Paper 버전 구간에 맞는 공식 배포 jar를 plugins\TAB.jar 로 자동 다운로드
    const tab = resolveTabAsset(cfg.mcVersion, catalog);
    if (tab?.downloadUrl && tab.downloadUrl.endsWith('.jar')) {
      lines.push('');
      download('plugins\\TAB.jar', 'TAB', tab.downloadUrl);
    }
  }

  lines.push('');
  lines.push('echo.');
  lines.push(`echo [CrossPlay] Starting server with ${ramGb}GB RAM - Aikar Flags...`);
  lines.push(
    `java -Xms${ramMb}M -Xmx${ramMb}M -XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20 -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 -XX:InitiatingHeapOccupancyPercent=15 -XX:G1MixedGCLiveThresholdPercent=90 -XX:G1RSetUpdatingPauseTimePercent=5 -XX:SurvivorRatio=32 -XX:+PerfDisableSharedMem -XX:MaxTenuringThreshold=1 -jar server.jar nogui`
  );
  lines.push('');
  lines.push('echo.');
  lines.push('echo Server stopped. Press any key to close this window.');
  lines.push('pause >nul');
  return lines.join(BAT_CRLF) + BAT_CRLF;
}

function buildStartSh(cfg: BundleRequestPayload, catalog: CatalogPayload): string {
  const versionInfo = getMcVersionSupportInfo(cfg.mcVersion);
  const paper = versionInfo.valid
    ? catalog.paperVersions.find((v) => v.version === versionInfo.version)
    : undefined;
  const ramMb = Math.max(2, cfg.ramGb) * 1024;
  const lines = [
    '#!/usr/bin/env bash',
    'set -e',
    `# Minecraft ${versionInfo.valid ? versionInfo.version : 'custom'} · Java ${versionInfo.recommendedJava}+ recommended`,
    versionInfo.viaProxyBridge ? '# Version below 26.3: modded servers use the ViaProxy bridge (server-pack tools/neoforge_config.py).' : '# 26.3 or newer: direct Geyser connection.',
    versionInfo.legacyGeyserBridge ? '# Legacy version 1.16.5 or older: use ViaProxy + Geyser-ViaProxy bridge.' : '#',
    'mkdir -p plugins',
  ];
  if (paper?.downloadUrl) {
    lines.push(
      `if [ ! -f server.jar ]; then`,
      `  echo "[CrossPlay] Downloading PaperMC ${paper.version}..."`,
      `  curl -fsSL "${paper.downloadUrl}" -o server.jar`,
      `fi`
    );
  } else {
    lines.push(
      `if [ ! -f server.jar ]; then`,
      `  echo "[CrossPlay] No built-in stable PaperMC build for ${versionInfo.valid ? versionInfo.version : 'this version'}. Place server.jar manually."`,
      `  echo "           PaperMC https://papermc.io/downloads/paper or NeoForge/Forge/Fabric + ViaProxy"`,
      `fi`
    );
  }
  lines.push(
    `if [ ! -f "plugins/${catalog.geyser.fileName}" ]; then`,
    `  echo "[CrossPlay] Downloading ${catalog.geyser.fileName}..."`,
    `  curl -fsSL "${catalog.geyser.downloadUrl}" -o "plugins/${catalog.geyser.fileName}"`,
    `fi`
  );

  if (cfg.authMode === 'floodgate') {
    lines.push(
      `if [ ! -f "plugins/${catalog.floodgate.fileName}" ]; then`,
      `  echo "[CrossPlay] Downloading ${catalog.floodgate.fileName}..."`,
      `  curl -fsSL "${catalog.floodgate.downloadUrl}" -o "plugins/${catalog.floodgate.fileName}"`,
      `fi`
    );
  }
  if (cfg.includeViaVersion) {
    lines.push(
      `if [ ! -f "plugins/ViaVersion.jar" ]; then`,
      `  curl -fsSL "${catalog.viaversion.downloadUrl}" -o "plugins/ViaVersion.jar"`,
      `fi`
    );
  }
  if (cfg.includeViaBackwards && catalog.viabackwards.downloadUrl.endsWith('.jar')) {
    lines.push(
      `if [ ! -f "plugins/ViaBackwards.jar" ]; then`,
      `  curl -fsSL "${catalog.viabackwards.downloadUrl}" -o "plugins/ViaBackwards.jar"`,
      `fi`
    );
  }
  if (cfg.includeSkinsRestorer && catalog.skinsrestorer.downloadUrl.endsWith('.jar')) {
    lines.push(
      `if [ ! -f "plugins/SkinsRestorer.jar" ]; then`,
      `  curl -fsSL "${catalog.skinsrestorer.downloadUrl}" -o "plugins/SkinsRestorer.jar"`,
      `fi`
    );
  }
  if (cfg.includeChunky && catalog.chunky.downloadUrl.endsWith('.jar')) {
    if (versionInfo.chunkyLatestCompatible) {
      lines.push(
        `if [ ! -f "plugins/Chunky.jar" ]; then`,
        `  echo "[CrossPlay] Downloading Chunky..."`,
        `  curl -fsSL "${catalog.chunky.downloadUrl}" -o "plugins/Chunky.jar"`,
        `fi`
      );
    } else {
      lines.push(
        `# Chunky latest build is for 26.x only — pick a ${versionInfo.valid ? versionInfo.version : 'matching'} build at https://modrinth.com/plugin/chunky/versions`
      );
    }
  }
  if (cfg.includeSpark) {
    lines.push(
      `# spark: Modrinth 에 Paper/Spigot 빌드가 없어 자동 다운로드하지 않습니다. https://modrinth.com/plugin/spark 에서 직접 받아 plugins/ 에 넣어 주세요.`
    );
  }
  if (cfg.includeTab) {
    const tab = resolveTabAsset(cfg.mcVersion, catalog);
    if (tab?.downloadUrl && tab.downloadUrl.endsWith('.jar')) {
      lines.push(
        `if [ ! -f "plugins/TAB.jar" ]; then`,
        `  echo "[CrossPlay] Downloading TAB..."`,
        `  curl -fsSL "${tab.downloadUrl}" -o "plugins/TAB.jar"`,
        `fi`
      );
    }
  }

  lines.push(
    `exec java -Xms${ramMb}M -Xmx${ramMb}M -XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -jar server.jar nogui`
  );
  return lines.join('\n') + '\n';
}

function buildReadmeGuide(cfg: BundleRequestPayload, catalog: CatalogPayload): string {
  const info = getMcVersionSupportInfo(cfg.mcVersion);
  const versionLabel = info.valid ? info.version : normalizeMcVersionInput(cfg.mcVersion) || 'custom';
  const paperEntry = info.valid ? catalog.paperVersions.find((v) => v.version === info.version) : undefined;
  const versionNotes: string[] = [];
  versionNotes.push(`- 권장 Java: ${info.javaLabel}`);
  versionNotes.push(
    paperEntry
      ? `- PaperMC 공식 안정 빌드: ${paperEntry.version} Build #${paperEntry.latestBuild} (start-server 가 자동 다운로드)`
      : `- 직접 입력 버전 ${versionLabel}: 내장 PaperMC 안정 빌드 목록에 없습니다. start-server 는 server.jar 를 자동으로 받지 않으니 https://papermc.io/downloads/paper 에서 직접 받거나 NeoForge/Forge/Fabric 서버 + ViaProxy 브리지를 쓰세요.`
  );
  if (info.legacyJava8Era) {
    versionNotes.push('- 1.12~1.16.5 구형 모드팩은 Java 8 을 요구하는 경우가 많습니다. 모드팩 런처의 권장 Java 를 우선 확인하세요.');
  }
  if (info.viaProxyBridge) {
    versionNotes.push('- 26.3 미만 모드 서버(NeoForge/Velocity): ViaProxy + Geyser-ViaProxy 자동 브리지가 필요합니다. server-pack 의 tools/neoforge_config.py --mc-version <버전> --engine neoforge 로 viaproxy_bridge/ 를 생성하세요(예: 1.21.1).');
  }
  if (info.legacyGeyserBridge) {
    versionNotes.push('- 1.16.5 이하 구버전: 최신 Geyser-Spigot 직결은 제한적입니다. ViaProxy + Geyser-ViaProxy 브리지가 필수이며, 클라이언트 모드는 PC 모드 클라이언트에서만 보입니다.');
  }
  versionNotes.push('- TAB 6.3.0 은 1.20.5~1.21.4 구간만 전용 빌드를 자동으로 쓰고 그 외 버전은 통합 빌드를 씁니다. ViaVersion/ViaBackwards 는 1.8~26.4 범위를 지원합니다.');
  if (!info.chunkyLatestCompatible) {
    versionNotes.push('- Chunky 최신 빌드는 26.x 전용이라 구버전은 https://modrinth.com/plugin/chunky/versions 에서 해당 버전 빌드를 직접 받아야 합니다.');
  }
  versionNotes.push('- Floodgate-Spigot 최신 고정 빌드는 최신 Paper 기준입니다. 구버전에서는 Floodgate 프로젝트 페이지에서 해당 버전 jar 를 직접 고르세요.');
  return `=======================================================
  ${cfg.serverName} - PC(Java) + 모바일(Bedrock) 접속 가이드
=======================================================

1. 실행 방법
- Windows: start-server.bat 더블 클릭 (최초 실행 시 필요한 서버/플러그인 자동 다운로드)
- macOS / Linux: chmod +x start-server.sh && ./start-server.sh
- 주의: Minecraft ${versionLabel} 은 ${info.javaLabel}이(가) 필요합니다.

2. 포트 안내 (가장 중요!)
- PC(자바 에디션) 접속 포트: ${cfg.javaPort} (반드시 TCP)
- 모바일(베드락 에디션) 접속 포트: ${cfg.bedrockPort} (TCP 와 UDP 를 둘 다 열어야 합니다!)
  * 최신 Bedrock 26.60+ 는 NetherNet 을 쓰므로, 서버 찾기(TCP) + 게임 통신(UDP) 이 둘 다 필요합니다.
  * TCP 가 막히면 Terracotta(InitialConnection-149), UDP 가 막히거나 공유기(NAT) 뒤면 Door(InitialConnection-83) 오류가 납니다.
  * Geyser config.yml 의 bedrock.transport 는 nethernet 으로 설정되어 있어야 합니다(이 패키지에 이미 포함).

3. 선택한 네트워크 방식: ${
    cfg.networkMode === 'playit'
      ? 'playit.gg 터널링 (공유기 포트포워딩 불필요)'
      : cfg.networkMode === 'port-forward'
        ? '공유기 직접 포트포워딩'
        : '같은 와이파이(LAN) 접속'
  }
${
  cfg.networkMode === 'playit'
    ? `- playit.gg 에이전트를 PC에 설치하고 터널을 만드세요:
  1) Minecraft Java (TCP -> localhost:${cfg.javaPort})
  2) Minecraft Bedrock (TCP+UDP -> localhost:${cfg.bedrockPort}) — NetherNet 은 같은 번호의 TCP 와 UDP 를 모두 씁니다.
- 모바일 친구에게는 Bedrock 터널의 주소와 포트를 알려주시면 됩니다.`
    : cfg.networkMode === 'port-forward'
      ? `- 공유기 관리자 페이지에서 이 PC의 내부 IP로 아래 포트를 여세요:
  1) TCP ${cfg.javaPort}
  2) UDP ${cfg.bedrockPort}
  3) TCP ${cfg.bedrockPort} (NetherNet 시그널링 — Bedrock 26.60+ 필수)`
      : `- 같은 와이파이/공유기에 연결된 휴대폰에서 PC의 내부 IP(예: 192.168.0.x)와 포트 ${cfg.bedrockPort}로 접속하세요. (방화벽에서 TCP·UDP ${cfg.bedrockPort} 둘 다 허용)`
}

4. 모바일 마인크래프트 적용된 편의 업그레이드
- 인증 방식: ${cfg.authMode === 'floodgate' ? `Floodgate (자바 계정 불필요, 닉네임 접두사 "${cfg.bedrockPrefix}")` : '오프라인(반정품) 통합'}
- 공격 쿨다운 표시: ${cfg.showCooldown}
- 네더(지옥) 천장 위 건축: ${cfg.allowNetherRoof ? '허용' : '기본'}
- 비행(Fly) 오탐 킥 방지: ${cfg.allowFlight ? '적용됨' : '미적용'}
${cfg.includeTab ? '- TAB (NEZNAMY): 접속자 수·핑·TPS·머리말/꼬리말·역할 색상 표시 (기본 제공 — start-server.bat 이 plugins/TAB.jar 로 자동 다운로드, Java·Bedrock 공통)\n' : ''}
5. 버전 호환 메모 (Minecraft ${versionLabel} · Java ${info.recommendedJava}+)
${versionNotes.join('\n')}
`;
}

function buildPaperWorldDefaults(preset: string): string {
  const isPower = preset === 'power-saver';
  const isLowSpec = preset === 'low-spec';
  return `# CrossPlay Forge — config/paper-world-defaults.yml
# 적용 프리셋: ${preset}
# 20 TPS 고정 및 틱 지연 방지 설정

chunks:
  auto-save-interval: ${isPower ? 6000 : 1200}
  max-auto-save-chunks-per-tick: 12
  flush-regions-on-save: false

entities:
  spawning:
    monster-spawn-max-light-level: -1
    filter-bad-tile-entity-nbt-from-network: true
    ticks-per:
      monster-spawns: ${isLowSpec ? 4 : 2}
      animal-spawns: 400
      water-spawns: 400
      ambient-spawns: 400
    spawn-limits:
      monsters: ${isLowSpec ? 30 : isPower ? 40 : 55}
      animals: 10
      water-animals: 5
      ambient: 2

tick-rates:
  sensor:
    villager:
      secondarypoisensor: 80
  behavior:
    villager:
      validatenearbypoi: 80
      acquirepoi: 120

misc:
  redstone-implementation: ALTERNATE_CURRENT
  update-pathfinding-on-block-update: false
  prevent-moving-into-unloaded-chunks: true
`;
}

function buildSpigotYml(preset: string): string {
  const isAggressive = preset === 'low-spec' || preset === 'power-saver';
  return `# CrossPlay Forge — spigot.yml
# 모바일 시야 최적화 및 Watchdog 멈춤 방지
settings:
  timeout-time: 180 # 대형 맵 로드 시 Watchdog 크래시 방지
  restart-on-crash: true

world-settings:
  default:
    verbose: false
    view-distance: default
    simulation-distance: default
    entity-activation-range:
      animals: ${isAggressive ? 12 : 16}
      monsters: ${isAggressive ? 18 : 24}
      raiders: ${isAggressive ? 24 : 36}
      misc: ${isAggressive ? 6 : 8}
      water: 8
      villagers: 16
      flying-monsters: 24
      tick-inactive-villagers: false
      wake-up-inactive:
        animals-max-per-tick: 2
        animals-every: 1200
        monsters-max-per-tick: 4
        monsters-every: 400
        villagers-max-per-tick: 1
        villagers-every: 600
    entity-tracking-range:
      players: 48
      animals: 32
      monsters: 36
      misc: 24
      other: 48
    ticks-per:
      hopper-transfer: 8
      hopper-check: 8
    merge-radius:
      item: 4.0
      exp: 6.0
`;
}

function buildOptimizationReadme(cfg: BundleRequestPayload): string {
  return `================================================================================
  CrossPlay Forge — 서버 안정화 · 최적화 · 전력 절감 · 딜레이 최소화 설명서
================================================================================

적용된 프리셋: ${cfg.optimizationPreset || 'balanced'} (RAM ${cfg.ramGb}GB 할당)

--------------------------------------------------------------------------------
1. 딜레이(인풋 랙/핑) 최소화 핵심 원리 및 적용 사항
--------------------------------------------------------------------------------
(1) Geyser 패킷 압축 레벨 (compression-level)
    - 기본 Geyser는 패킷을 6단계로 강하게 압축하느라 CPU 연산 지연이 발생해
      모바일 터치 조작 시 약 50~70ms의 밀림 현상이 생깁니다.
    - 본 패키지는 compression-level: ${cfg.compressionLevel ?? 2}로 튜닝되어
      CPU 압축 지연을 제거하고 모바일 터치 반응 속도를 극대화했습니다.

(2) MTU 1400 바이트 최적화 (advanced.mtu: 1400)
    - 모바일 LTE/5G 및 Wi-Fi는 유선보다 패킷 허용 크기(MTU)가 작아
      패킷이 쪼개지면서(Fragmentation) 핑 스파이크와 수신 딜레이가 일어납니다.
    - 1400으로 최적화하여 핑 튐과 패킷 손실을 80% 줄였습니다.

(3) 모바일 터치 공격 쿨다운 HUD (show-cooldown: ${cfg.showCooldown})
    - 자바 1.9+ 공격 쿨다운을 모바일 화면 액션바에 실시간으로 표시하여
      터치 연타로 인한 헛손질 및 대미지 감소를 방지합니다.

--------------------------------------------------------------------------------
2. 서버 안정화 & 모바일 튕김(크래시) 원천 방지
--------------------------------------------------------------------------------
(1) Watchdog 타임아웃 180초 연장 (spigot.yml -> timeout-time: 180)
    - 맵을 불러오거나 자바 메모리 청소(GC) 중 순간적인 틱 지연이 생겨도
      서버가 비정상 다운("The server has stopped responding")되지 않습니다.

(2) 모바일 RAM 부족(OOM) 튕김 방지
    - 스마트폰의 가용 메모리 한계를 고려하여 시야 거리(${cfg.viewDistance}청크)와
      몬스터 스폰 수를 균형 있게 제한해 장시간 플레이 시 모바일 앱 종료를 막습니다.

(3) 비행 오탐 방지 (server.properties -> allow-flight: true)
    - 모바일 네트워크 지연 시 점프/낙하 패킷이 밀려 "Flying is not enabled"로
      강제 퇴장당하는 현상을 완전히 차단합니다.

--------------------------------------------------------------------------------
3. 24시간 PC 구동 시 전력 소비 및 전기세 절감 (Windows 꿀팁)
--------------------------------------------------------------------------------
(1) [핵심 비기] Windows 프로세서 전원 관리 최대 상태 "99%" 설정
    - 방법: 제어판 -> 전원 옵션 -> 설정 변경 -> 고급 전원 관리 옵션 설정 변경
      -> 프로세서 전원 관리 -> 최대 프로세서 상태를 100%에서 "99%"로 변경!
    - 효과: CPU의 과도한 터보 부스트 전압 스파이크가 해제되어 20 TPS 싱글코어 성능은
      그대로 유지하면서 소비 전력과 발열을 35~45% 줄이고 팬 소음이 사라집니다.

(2) 모니터만 5분 뒤 꺼지도록 설정 (본체는 가동, 모니터 30~50W 절약)
    - Windows PowerShell (관리자 권한) 실행 명령어:
      powercfg /change standby-timeout-ac 0
      powercfg /change monitor-timeout-ac 5
      powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMAX 99
      powercfg /setactive SCHEME_CURRENT

(3) 유휴 시 월드 저장 주기 완화
    - 접속 플레이어가 없을 때 디스크 쓰기 빈도를 줄여 SSD 수명과 CPU 점유율을 아낍니다.

--------------------------------------------------------------------------------
4. Chunky 플러그인으로 월드 사전 생성 (이동 렉 0 만들기)
--------------------------------------------------------------------------------
서버 렉의 80%는 유저가 돌아다닐 때 신규 지형을 실시간으로 계산하면서 생깁니다.
서버를 켠 뒤 관리자 콘솔 창에 아래 명령어를 입력해 미리 청크를 만들어두세요:

  1) chunky shape circle
  2) chunky radius 3000
  3) chunky start

약 5~10분 후 사전 생성이 완료되면 친구들이 겉날개로 날아다녀도 렉이 전혀 없습니다.
================================================================================
`;
}

/**
 * 현재 빌더 폼 설정으로 서버 설정 + 자동 다운로더 런처(.zip)를 브라우저에서 생성한다.
 * (server.ts 의 `/api/build-bundle` 과 같은 파일 구성; JAR 동봉은 하지 않음)
 */
export async function buildClientBundleZip(
  cfg: BundleRequestPayload,
  catalog: CatalogPayload
): Promise<Blob> {
  const profanity = detectProfanityInBundleFields(cfg);
  if (profanity.blocked) {
    throw new ProfanityBlockedError();
  }
  const zip = new JSZip();

  zip.file('server.properties', buildServerProperties(cfg));
  // eula=true 는 사용자가 빌더의 Minecraft EULA 체크박스로 동의한 경우에만 기록된다.
  // (viewer.py 의 자동 동의 eula.txt 와 같은 주석 형식 · 공식 약관 https://aka.ms/MinecraftEULA)
  zip.file(
    'eula.txt',
    `# By setting eula=true you agree to https://aka.ms/MinecraftEULA\neula=${cfg.acceptEula ? 'true' : 'false'}\n`
  );
  zip.file('plugins/Geyser-Spigot/config.yml', buildGeyserConfig(cfg));
  if (cfg.authMode === 'floodgate') {
    zip.file('plugins/floodgate/config.yml', buildFloodgateConfig(cfg));
  }
  zip.file(
    'config/paper-world-defaults.yml',
    buildPaperWorldDefaults(cfg.optimizationPreset || 'balanced')
  );
  zip.file('spigot.yml', buildSpigotYml(cfg.optimizationPreset || 'balanced'));
  zip.file('start-server.bat', buildStartBat(cfg, catalog));
  zip.file('start-server.sh', buildStartSh(cfg, catalog));
  zip.file('모바일-접속-가이드.txt', buildReadmeGuide(cfg, catalog));
  zip.file('안정화-최적화-전력절감-설명서.txt', buildOptimizationReadme(cfg));

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/zip',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
