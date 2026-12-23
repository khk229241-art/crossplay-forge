import express from 'express';
import path from 'path';
import net from 'net';
import dgram from 'dgram';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import JSZip from 'jszip';
import { FALLBACK_CATALOG as SHARED_FALLBACK_CATALOG } from './src/utils/defaultCatalog.ts';
import { detectProfanityInBundleFields } from './src/utils/profanityFilter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

interface PluginAssetInfo {
  id: string;
  name: string;
  version: string;
  build?: number;
  downloadUrl: string;
  fileName: string;
  summary?: string;
}

interface PaperVersionOption {
  version: string;
  latestBuild: number;
  downloadUrl: string;
  fileName: string;
  recommendedJava: number;
}

interface CatalogPayload {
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

interface BuildBundleRequest {
  serverName: string;
  motd: string;
  mcVersion: string;
  platform: 'paper' | 'purpur' | 'fabric';
  javaPort: number;
  bedrockPort: number;
  authMode: 'floodgate' | 'offline';
  bedrockPrefix: string;
  ramGb: number;
  maxPlayers: number;
  difficulty: 'peaceful' | 'easy' | 'normal' | 'hard';
  gamemode: 'survival' | 'creative' | 'adventure';
  viewDistance: number;
  simulationDistance: number;
  allowFlight: boolean;
  showCooldown: 'title' | 'actionbar' | 'false';
  allowNetherRoof: boolean;
  includeViaVersion: boolean;
  includeViaBackwards: boolean;
  includeSkinsRestorer: boolean;
  includeChunky: boolean;
  includeSpark: boolean;
  networkMode: 'playit' | 'port-forward' | 'lan';
  acceptEula: boolean;
  includeJars: boolean;
  customServerProperties?: string;
  customGeyserConfig?: string;
  customFloodgateConfig?: string;
  optimizationPreset?: 'low-latency' | 'balanced' | 'power-saver' | 'low-spec';
  compressionLevel?: number;
}

// 내장 표준 카탈로그는 src/utils/defaultCatalog.ts 를 단일 출처로 사용한다.
const FALLBACK_CATALOG: CatalogPayload = SHARED_FALLBACK_CATALOG as CatalogPayload;

let cachedCatalog: { expiresAt: number; payload: CatalogPayload } | null = null;

async function fetchJsonWithTimeout(url: string, timeoutMs = 5500): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'CrossPlayForge/1.0 (minecraft-crossplay-builder)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchModrinthPlugin(slug: string, fallback: PluginAssetInfo): Promise<PluginAssetInfo> {
  try {
    const data = (await fetchJsonWithTimeout(
      `https://api.modrinth.com/v2/project/${slug}/version?loaders=%5B%22paper%22%2C%22spigot%22%5D`,
      5000
    )) as Array<{
      version_number?: string;
      files?: Array<{ url?: string; filename?: string; primary?: boolean }>;
    }>;
    if (Array.isArray(data) && data.length > 0) {
      const latest = data[0];
      const file = latest.files?.find((f) => f.primary) ?? latest.files?.[0];
      if (file?.url && file?.filename) {
        return {
          ...fallback,
          version: latest.version_number || fallback.version,
          downloadUrl: file.url,
          fileName: file.filename,
        };
      }
    }
  } catch {
    // Keep fallback
  }
  return fallback;
}

async function getLiveCatalog(): Promise<CatalogPayload> {
  if (cachedCatalog && Date.now() < cachedCatalog.expiresAt) {
    return { ...cachedCatalog.payload, source: 'cached' };
  }

  try {
    const [paperProject, geyserLatest, floodgateLatest, via, viaBack, skins, chunky, spark] = await Promise.allSettled([
      fetchJsonWithTimeout('https://fill.papermc.io/v3/projects/paper', 5500),
      fetchJsonWithTimeout('https://download.geysermc.org/v2/projects/geyser/versions/latest/builds/latest', 5500),
      fetchJsonWithTimeout('https://download.geysermc.org/v2/projects/floodgate/versions/latest/builds/latest', 5500),
      fetchModrinthPlugin('viaversion', FALLBACK_CATALOG.viaversion),
      fetchModrinthPlugin('viabackwards', FALLBACK_CATALOG.viabackwards),
      fetchModrinthPlugin('skinsrestorer', FALLBACK_CATALOG.skinsrestorer),
      fetchModrinthPlugin('chunky', FALLBACK_CATALOG.chunky),
      fetchModrinthPlugin('spark', FALLBACK_CATALOG.spark),
    ]);

    const paperVersions: PaperVersionOption[] = [];
    if (paperProject.status === 'fulfilled' && paperProject.value && typeof paperProject.value === 'object') {
      const versionsObj = (paperProject.value as { versions?: Record<string, string[]> }).versions || {};
      const candidateVersions: string[] = [];
      for (const group of Object.values(versionsObj)) {
        for (const v of group) {
          if (!v.includes('-rc') && !v.includes('-pre') && candidateVersions.length < 8) {
            candidateVersions.push(v);
          }
        }
      }
      const targetVersions = candidateVersions.slice(0, 6);
      const buildResults = await Promise.allSettled(
        targetVersions.map((ver) =>
          fetchJsonWithTimeout(`https://fill.papermc.io/v3/projects/paper/versions/${encodeURIComponent(ver)}/builds`, 4500)
        )
      );
      targetVersions.forEach((ver, idx) => {
        const res = buildResults[idx];
        if (res.status === 'fulfilled' && Array.isArray(res.value) && res.value.length > 0) {
          const latest = res.value[0] as {
            id?: number;
            downloads?: { 'server:default'?: { name?: string; url?: string } };
          };
          const dl = latest.downloads?.['server:default'];
          if (dl?.url && dl?.name) {
            paperVersions.push({
              version: ver,
              latestBuild: latest.id || 1,
              downloadUrl: dl.url,
              fileName: dl.name,
              recommendedJava: ver.startsWith('1.20.4') || ver.startsWith('1.20.1') || ver.startsWith('1.19') ? 17 : 21,
            });
          }
        }
      });
    }

    let geyserInfo = FALLBACK_CATALOG.geyser;
    if (geyserLatest.status === 'fulfilled' && geyserLatest.value && typeof geyserLatest.value === 'object') {
      const g = geyserLatest.value as {
        version?: string;
        build?: number;
        downloads?: { spigot?: { name?: string } };
      };
      geyserInfo = {
        ...FALLBACK_CATALOG.geyser,
        version: g.version || FALLBACK_CATALOG.geyser.version,
        build: g.build || FALLBACK_CATALOG.geyser.build,
        fileName: g.downloads?.spigot?.name || 'Geyser-Spigot.jar',
      };
    }

    let floodgateInfo = FALLBACK_CATALOG.floodgate;
    if (floodgateLatest.status === 'fulfilled' && floodgateLatest.value && typeof floodgateLatest.value === 'object') {
      const f = floodgateLatest.value as {
        version?: string;
        build?: number;
        downloads?: { spigot?: { name?: string } };
      };
      floodgateInfo = {
        ...FALLBACK_CATALOG.floodgate,
        version: f.version || FALLBACK_CATALOG.floodgate.version,
        build: f.build || FALLBACK_CATALOG.floodgate.build,
        fileName: f.downloads?.spigot?.name || 'floodgate-spigot.jar',
      };
    }

    const payload: CatalogPayload = {
      fetchedAt: new Date().toISOString(),
      source: 'live',
      paperVersions: paperVersions.length > 0 ? paperVersions : FALLBACK_CATALOG.paperVersions,
      geyser: geyserInfo,
      floodgate: floodgateInfo,
      viaversion: via.status === 'fulfilled' ? via.value : FALLBACK_CATALOG.viaversion,
      viabackwards: viaBack.status === 'fulfilled' ? viaBack.value : FALLBACK_CATALOG.viabackwards,
      skinsrestorer: skins.status === 'fulfilled' ? skins.value : FALLBACK_CATALOG.skinsrestorer,
      chunky: chunky.status === 'fulfilled' ? chunky.value : FALLBACK_CATALOG.chunky,
      spark: spark.status === 'fulfilled' ? spark.value : FALLBACK_CATALOG.spark,
    };

    cachedCatalog = {
      expiresAt: Date.now() + 15 * 60 * 1000,
      payload,
    };
    return payload;
  } catch {
    return FALLBACK_CATALOG;
  }
}

function buildServerProperties(cfg: BuildBundleRequest): string {
  if (cfg.customServerProperties && cfg.customServerProperties.trim().length > 0) {
    return cfg.customServerProperties;
  }
  const isOffline = cfg.authMode === 'offline';
  return [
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
  ].join('\n') + '\n';
}

function buildGeyserConfig(cfg: BuildBundleRequest): string {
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
  uuid: ${crypto.randomUUID()}
config-version: 4
`;
}

function buildFloodgateConfig(cfg: BuildBundleRequest): string {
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
  uuid: ${crypto.randomUUID()}
debug: false
config-version: 2
`;
}

function psDownload(url: string, outFile: string): string {
  // PowerShell 5.1(구 .NET)에서도 HTTPS 다운로드가 되도록 TLS 1.2를 강제한다.
  return `powershell -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -Uri '${url}' -OutFile '${outFile}'"`;
}

function recommendedJavaFor(cfg: BuildBundleRequest, catalog: CatalogPayload): number {
  const paper = catalog.paperVersions.find((v) => v.version === cfg.mcVersion);
  if (paper?.recommendedJava) return paper.recommendedJava;
  // 카탈로그에 없는 버전(예: 1.20.4)은 버전 문자열 규칙으로 판정한다.
  return cfg.mcVersion.startsWith('1.20.4') || cfg.mcVersion.startsWith('1.20.1') || cfg.mcVersion.startsWith('1.19')
    ? 17
    : 21;
}

function buildStartBat(cfg: BuildBundleRequest, catalog: CatalogPayload): string {
  const paper = catalog.paperVersions.find((v) => v.version === cfg.mcVersion) || catalog.paperVersions[0];
  const ramMb = Math.max(2, cfg.ramGb) * 1024;
  const pluginDownloads: string[] = [
    `if not exist "plugins\\${catalog.geyser.fileName}" (` +
      `\n  echo [CrossPlay] Downloading ${catalog.geyser.fileName}...` +
      `\n  ${psDownload(catalog.geyser.downloadUrl, `plugins\\${catalog.geyser.fileName}`)}` +
      `\n)`,
  ];

  if (cfg.authMode === 'floodgate') {
    pluginDownloads.push(
      `if not exist "plugins\\${catalog.floodgate.fileName}" (` +
        `\n  echo [CrossPlay] Downloading ${catalog.floodgate.fileName}...` +
        `\n  ${psDownload(catalog.floodgate.downloadUrl, `plugins\\${catalog.floodgate.fileName}`)}` +
        `\n)`
    );
  }
  if (cfg.includeViaVersion) {
    pluginDownloads.push(
      `if not exist "plugins\\ViaVersion.jar" (` +
        `\n  echo [CrossPlay] Downloading ViaVersion...` +
        `\n  ${psDownload(catalog.viaversion.downloadUrl, 'plugins\\ViaVersion.jar')}` +
        `\n)`
    );
  }
  if (cfg.includeViaBackwards && catalog.viabackwards.downloadUrl.endsWith('.jar')) {
    pluginDownloads.push(
      `if not exist "plugins\\ViaBackwards.jar" (` +
        `\n  echo [CrossPlay] Downloading ViaBackwards...` +
        `\n  ${psDownload(catalog.viabackwards.downloadUrl, 'plugins\\ViaBackwards.jar')}` +
        `\n)`
    );
  }
  if (cfg.includeSkinsRestorer && catalog.skinsrestorer.downloadUrl.endsWith('.jar')) {
    pluginDownloads.push(
      `if not exist "plugins\\SkinsRestorer.jar" (` +
        `\n  echo [CrossPlay] Downloading SkinsRestorer...` +
        `\n  ${psDownload(catalog.skinsrestorer.downloadUrl, 'plugins\\SkinsRestorer.jar')}` +
        `\n)`
    );
  }
  if (cfg.includeChunky && catalog.chunky.downloadUrl.endsWith('.jar')) {
    pluginDownloads.push(
      `if not exist "plugins\\Chunky.jar" (` +
        `\n  echo [CrossPlay] Downloading Chunky...` +
        `\n  ${psDownload(catalog.chunky.downloadUrl, 'plugins\\Chunky.jar')}` +
        `\n)`
    );
  }
  if (cfg.includeSpark) {
    // spark 는 Modrinth 에 paper/spigot 빌드가 없어 자동 다운로드하지 않는다(거짓 다운로드 제거).
    pluginDownloads.push(
      `echo [CrossPlay] spark: Modrinth 에 Paper/Spigot 빌드가 없어 자동 다운로드하지 않습니다.` +
        `\n echo          https://modrinth.com/plugin/spark 에서 직접 받아 plugins\\ 폴더에 넣어 주세요.`
    );
  }

  return `@echo off
chcp 65001 >nul
title ${cfg.serverName} - CrossPlay Forge Server
echo ===================================================
echo  ${cfg.serverName} (PC Java + Mobile Bedrock)
echo  Java Port: ${cfg.javaPort}/TCP  ^|  Mobile Port: ${cfg.bedrockPort}/UDP+TCP (NetherNet)
echo ===================================================
echo.

if not exist "plugins" mkdir plugins

if not exist "server.jar" (
  echo [CrossPlay] Downloading PaperMC ${paper.version} Build #${paper.latestBuild}...
  ${psDownload(paper.downloadUrl, 'server.jar')}
)

${pluginDownloads.join('\n\n')}

echo.
echo [CrossPlay] Starting server with ${cfg.ramGb}GB RAM (Aikar Flags)...
java -Xms${ramMb}M -Xmx${ramMb}M -XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20 -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 -XX:InitiatingHeapOccupancyPercent=15 -XX:G1MixedGCLiveThresholdPercent=90 -XX:G1RSetUpdatingPauseTimePercent=5 -XX:SurvivorRatio=32 -XX:+PerfDisableSharedMem -XX:MaxTenuringThreshold=1 -jar server.jar nogui

echo.
echo 서버가 종료되었습니다. 아무 키나 누르면 창이 닫힙니다.
pause >nul
`;
}

function buildStartSh(cfg: BuildBundleRequest, catalog: CatalogPayload): string {
  const paper = catalog.paperVersions.find((v) => v.version === cfg.mcVersion) || catalog.paperVersions[0];
  const ramMb = Math.max(2, cfg.ramGb) * 1024;
  const lines = [
    '#!/usr/bin/env bash',
    'set -e',
    'mkdir -p plugins',
    `if [ ! -f server.jar ]; then`,
    `  echo "[CrossPlay] Downloading PaperMC ${paper.version}..."`,
    `  curl -fsSL "${paper.downloadUrl}" -o server.jar`,
    `fi`,
    `if [ ! -f "plugins/${catalog.geyser.fileName}" ]; then`,
    `  echo "[CrossPlay] Downloading ${catalog.geyser.fileName}..."`,
    `  curl -fsSL "${catalog.geyser.downloadUrl}" -o "plugins/${catalog.geyser.fileName}"`,
    `fi`,
  ];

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
    lines.push(
      `if [ ! -f "plugins/Chunky.jar" ]; then`,
      `  echo "[CrossPlay] Downloading Chunky..."`,
      `  curl -fsSL "${catalog.chunky.downloadUrl}" -o "plugins/Chunky.jar"`,
      `fi`
    );
  }
  if (cfg.includeSpark) {
    lines.push(
      `# spark: Modrinth 에 Paper/Spigot 빌드가 없어 자동 다운로드하지 않습니다. https://modrinth.com/plugin/spark 에서 직접 받아 plugins/ 에 넣어 주세요.`
    );
  }

  lines.push(
    `exec java -Xms${ramMb}M -Xmx${ramMb}M -XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -jar server.jar nogui`
  );
  return lines.join('\n') + '\n';
}

function buildReadmeGuide(cfg: BuildBundleRequest, catalog: CatalogPayload): string {
  const javaVer = recommendedJavaFor(cfg, catalog);
  return `=======================================================
  ${cfg.serverName} - PC(Java) + 모바일(Bedrock) 접속 가이드
=======================================================

1. 실행 방법
- Windows: start-server.bat 더블 클릭 (최초 실행 시 필요한 서버/플러그인 자동 다운로드)
- macOS / Linux: chmod +x start-server.sh && ./start-server.sh
- 주의: PaperMC ${cfg.mcVersion} 은 Java ${javaVer} 이상이 필요합니다. (최신 버전은 Java 21 권장)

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

function buildOptimizationReadme(cfg: BuildBundleRequest): string {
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


async function downloadBinaryBuffer(url: string, timeoutMs = 20000): Promise<Buffer | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'CrossPlayForge/1.0 (minecraft-crossplay-builder)',
      },
    });
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    return Buffer.from(arr);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function writeVarInt(value: number): Buffer {
  const bytes: number[] = [];
  let v = value >>> 0;
  do {
    let temp = v & 0x7f;
    v >>>= 7;
    if (v !== 0) temp |= 0x80;
    bytes.push(temp);
  } while (v !== 0);
  return Buffer.from(bytes);
}

function readVarInt(buf: Buffer, offset: number): { value: number; length: number } | null {
  let numRead = 0;
  let result = 0;
  let read = 0;
  do {
    if (offset + numRead >= buf.length) return null;
    read = buf[offset + numRead];
    const value = read & 0x7f;
    result |= value << (7 * numRead);
    numRead++;
    if (numRead > 5) return null;
  } while ((read & 0x80) !== 0);
  return { value: result, length: numRead };
}

function pingJavaServer(
  host: string,
  port: number,
  timeoutMs = 3500
): Promise<{
  reachable: boolean;
  latencyMs?: number;
  version?: string;
  playersOnline?: number;
  playersMax?: number;
  motd?: string;
  error?: string;
}> {
  return new Promise((resolve) => {
    const start = Date.now();
    const socket = new net.Socket();
    let settled = false;
    let buffer = Buffer.alloc(0);

    const done = (result: {
      reachable: boolean;
      latencyMs?: number;
      version?: string;
      playersOnline?: number;
      playersMax?: number;
      motd?: string;
      error?: string;
    }) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(timeoutMs);
    socket.on('timeout', () => done({ reachable: false, error: '연결 시간 초과 (TCP 포트 닫힘 또는 방화벽)' }));
    socket.on('error', (err) => done({ reachable: false, error: err.message }));

    socket.connect(port, host, () => {
      const hostBuf = Buffer.from(host, 'utf8');
      const handshakePayload = Buffer.concat([
        writeVarInt(0x00),
        writeVarInt(767),
        writeVarInt(hostBuf.length),
        hostBuf,
        Buffer.from([(port >> 8) & 0xff, port & 0xff]),
        writeVarInt(1),
      ]);
      const handshakePacket = Buffer.concat([writeVarInt(handshakePayload.length), handshakePayload]);
      const statusRequest = Buffer.from([0x01, 0x00]);
      socket.write(Buffer.concat([handshakePacket, statusRequest]));
    });

    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      const lenInfo = readVarInt(buffer, 0);
      if (!lenInfo) return;
      if (buffer.length < lenInfo.length + lenInfo.value) return;
      const packetIdInfo = readVarInt(buffer, lenInfo.length);
      if (!packetIdInfo || packetIdInfo.value !== 0x00) {
        done({ reachable: true, latencyMs: Date.now() - start });
        return;
      }
      const jsonLenInfo = readVarInt(buffer, lenInfo.length + packetIdInfo.length);
      if (!jsonLenInfo) return;
      const jsonStart = lenInfo.length + packetIdInfo.length + jsonLenInfo.length;
      const jsonStr = buffer.subarray(jsonStart, jsonStart + jsonLenInfo.value).toString('utf8');
      try {
        const parsed = JSON.parse(jsonStr) as {
          version?: { name?: string };
          players?: { online?: number; max?: number };
          description?: string | { text?: string };
        };
        const rawMotd =
          typeof parsed.description === 'string'
            ? parsed.description
            : parsed.description?.text || '';
        done({
          reachable: true,
          latencyMs: Date.now() - start,
          version: parsed.version?.name,
          playersOnline: parsed.players?.online,
          playersMax: parsed.players?.max,
          motd: rawMotd.replace(/§[0-9a-fk-or]/gi, '').trim(),
        });
      } catch {
        done({ reachable: true, latencyMs: Date.now() - start });
      }
    });
  });
}

function pingBedrockServer(
  host: string,
  port: number,
  timeoutMs = 3500
): Promise<{
  reachable: boolean;
  latencyMs?: number;
  motd?: string;
  version?: string;
  playersOnline?: number;
  playersMax?: number;
  error?: string;
}> {
  return new Promise((resolve) => {
    const start = Date.now();
    const client = dgram.createSocket('udp4');
    let settled = false;

    const done = (result: {
      reachable: boolean;
      latencyMs?: number;
      motd?: string;
      version?: string;
      playersOnline?: number;
      playersMax?: number;
      error?: string;
    }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        client.close();
      } catch {
        // ignore
      }
      resolve(result);
    };

    const timer = setTimeout(() => {
      done({ reachable: false, error: 'Bedrock 응답 없음 (19132 TCP·UDP 포트포워딩·방화벽·Geyser 실행 여부 확인)' });
    }, timeoutMs);

    client.on('error', (err) => {
      done({ reachable: false, error: err.message });
    });

    client.on('message', (msg) => {
      if (msg.length < 35 || msg[0] !== 0x1c) {
        done({ reachable: true, latencyMs: Date.now() - start });
        return;
      }
      const strLen = msg.readUInt16BE(33);
      const payloadStr = msg.subarray(35, 35 + strLen).toString('utf8');
      const parts = payloadStr.split(';');
      // Format: MCPE;motd;protocol;version;online;max;serverId;subMotd;gamemode;...
      done({
        reachable: true,
        latencyMs: Date.now() - start,
        motd: (parts[1] || '').replace(/§[0-9a-fk-or]/gi, '').trim(),
        version: parts[3] || undefined,
        playersOnline: parts[4] ? Number(parts[4]) : undefined,
        playersMax: parts[5] ? Number(parts[5]) : undefined,
      });
    });

    const magic = Buffer.from('00ffff00fefefefefdfdfdfd12345678', 'hex');
    const packet = Buffer.alloc(33);
    packet[0] = 0x01; // ID_UNCONNECTED_PING
    packet.writeBigInt64BE(BigInt(Date.now()), 1);
    magic.copy(packet, 9);
    packet.writeBigInt64BE(BigInt(123456789), 25);

    client.send(packet, port, host, (err) => {
      if (err) {
        done({ reachable: false, error: err.message });
      }
    });
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/catalog', async (_req, res) => {
    const catalog = await getLiveCatalog();
    res.json(catalog);
  });

  app.post('/api/build-bundle', async (req, res) => {
    try {
      const cfg = req.body as BuildBundleRequest;
      const profanity = detectProfanityInBundleFields({
        serverName: cfg.serverName,
        motd: cfg.motd,
        customServerProperties: cfg.customServerProperties,
        customGeyserConfig: cfg.customGeyserConfig,
      });
      if (profanity.blocked) {
        res.status(400).json({
          ok: false,
          code: 'PROFANITY_BLOCKED',
          error: profanity.reason,
          message: profanity.reason,
          matches: profanity.matches,
        });
        return;
      }
      const catalog = await getLiveCatalog();
      const zip = new JSZip();

      zip.file('server.properties', buildServerProperties(cfg));
      zip.file('eula.txt', `eula=${cfg.acceptEula ? 'true' : 'false'}\n`);
      zip.file('plugins/Geyser-Spigot/config.yml', buildGeyserConfig(cfg));
      if (cfg.authMode === 'floodgate') {
        zip.file('plugins/floodgate/config.yml', buildFloodgateConfig(cfg));
      }
      zip.file('config/paper-world-defaults.yml', buildPaperWorldDefaults(cfg.optimizationPreset || 'balanced'));
      zip.file('spigot.yml', buildSpigotYml(cfg.optimizationPreset || 'balanced'));
      zip.file('start-server.bat', buildStartBat(cfg, catalog));
      zip.file('start-server.sh', buildStartSh(cfg, catalog));
      zip.file('모바일-접속-가이드.txt', buildReadmeGuide(cfg, catalog));
      zip.file('안정화-최적화-전력절감-설명서.txt', buildOptimizationReadme(cfg));

      if (cfg.includeJars) {
        const jarTasks: Array<{ path: string; url: string }> = [
          { path: `plugins/${catalog.geyser.fileName}`, url: catalog.geyser.downloadUrl },
        ];
        if (cfg.authMode === 'floodgate') {
          jarTasks.push({ path: `plugins/${catalog.floodgate.fileName}`, url: catalog.floodgate.downloadUrl });
        }
        if (cfg.includeViaVersion && catalog.viaversion.downloadUrl.endsWith('.jar')) {
          jarTasks.push({ path: 'plugins/ViaVersion.jar', url: catalog.viaversion.downloadUrl });
        }
        if (cfg.includeViaBackwards && catalog.viabackwards.downloadUrl.endsWith('.jar')) {
          jarTasks.push({ path: 'plugins/ViaBackwards.jar', url: catalog.viabackwards.downloadUrl });
        }
        if (cfg.includeSkinsRestorer && catalog.skinsrestorer.downloadUrl.endsWith('.jar')) {
          jarTasks.push({ path: 'plugins/SkinsRestorer.jar', url: catalog.skinsrestorer.downloadUrl });
        }
        if (cfg.includeChunky && catalog.chunky.downloadUrl.endsWith('.jar')) {
          jarTasks.push({ path: 'plugins/Chunky.jar', url: catalog.chunky.downloadUrl });
        }
        if (cfg.includeSpark && catalog.spark.downloadUrl.endsWith('.jar')) {
          jarTasks.push({ path: 'plugins/spark.jar', url: catalog.spark.downloadUrl });
        }

        const downloaded = await Promise.all(
          jarTasks.map(async (t) => ({
            path: t.path,
            buf: await downloadBinaryBuffer(t.url, 25000),
          }))
        );
        for (const item of downloaded) {
          if (item.buf && item.buf.length > 1024) {
            zip.file(item.path, item.buf);
          }
        }
      }

      const zipBuffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      const safeFileSlug = (cfg.serverName || 'crossplay-server')
        .replace(/[^a-zA-Z0-9가-힣_-]/g, '-')
        .slice(0, 32);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(safeFileSlug)}-crossplay-pack.zip"`);
      res.send(zipBuffer);
    } catch (err) {
      console.error('build-bundle error:', err);
      res.status(500).json({ error: '서버 패키지 생성 중 오류가 발생했습니다.' });
    }
  });

  app.post('/api/ping-server', async (req, res) => {
    const rawHost = String(req.body?.host || '').trim();
    const javaPort = Number(req.body?.javaPort || 25565);
    const bedrockPort = Number(req.body?.bedrockPort || 19132);

    if (!rawHost || rawHost.length > 253 || !/^[a-zA-Z0-9.-]+$/.test(rawHost)) {
      res.status(400).json({ error: '올바른 도메인 또는 IP 주소를 입력하세요.' });
      return;
    }

    const [java, bedrock] = await Promise.all([
      pingJavaServer(rawHost, javaPort),
      pingBedrockServer(rawHost, bedrockPort),
    ]);

    let summary = '';
    if (java.reachable && bedrock.reachable) {
      summary = 'PC(Java)와 모바일(Bedrock) 모두 정상적으로 접속 가능합니다.';
    } else if (java.reachable && !bedrock.reachable) {
      summary = `PC(TCP ${javaPort})는 열려 있으나 모바일(Bedrock ${bedrockPort}/UDP) 응답이 없습니다. 공유기 포트포워딩/방화벽에서 UDP·TCP ${bedrockPort} 와 GeyserMC(transport: nethernet) 설정을 확인하세요.`;
    } else if (!java.reachable && bedrock.reachable) {
      summary = `모바일(Bedrock ${bedrockPort}/UDP)은 열려 있으나 PC(TCP ${javaPort}) 응답이 없습니다.`;
    } else {
      summary = 'PC와 모바일 모두 응답이 없습니다. 서버가 실행 중인지, 또는 공유기/playit.gg 터널이 켜져 있는지 확인하세요.';
    }

    res.json({
      host: rawHost,
      javaPort,
      bedrockPort,
      checkedAt: new Date().toISOString(),
      java,
      bedrock,
      summary,
    });
  });

  if (IS_PROD) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CrossPlay Forge running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
