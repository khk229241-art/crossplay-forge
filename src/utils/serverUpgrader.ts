import { dump as dumpYaml, load as parseYaml } from 'js-yaml';
import type { DiagnosticIssue, ExistingServerAnalysis, ServerConfig } from '../types/server';
import { createDefaultConfig } from './configGenerator';

interface ImportedFilesInput {
  serverPropertiesText?: string;
  geyserConfigText?: string;
  floodgateConfigText?: string;
  fileNames?: string[];
}

export function parsePropertiesText(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    const val = line.slice(eqIndex + 1).trim();
    result[key] = val;
  }
  return result;
}

export function analyzeExistingServer(input: ImportedFilesInput): ExistingServerAnalysis {
  const defaults = createDefaultConfig();
  const props = parsePropertiesText(input.serverPropertiesText || '');
  const fileNames = input.fileNames || [];
  const lowerNames = fileNames.map((n) => n.toLowerCase());

  const hasGeyser =
    Boolean(input.geyserConfigText?.trim()) ||
    lowerNames.some((n) => n.includes('geyser') && n.endsWith('.jar'));
  const hasFloodgate =
    Boolean(input.floodgateConfigText?.trim()) ||
    lowerNames.some((n) => n.includes('floodgate') && n.endsWith('.jar'));
  const hasViaVersion = lowerNames.some((n) => n.includes('viaversion') && n.endsWith('.jar'));

  let geyserObj: Record<string, unknown> = {};
  if (input.geyserConfigText?.trim()) {
    try {
      const loaded = parseYaml(input.geyserConfigText);
      if (loaded && typeof loaded === 'object') {
        geyserObj = loaded as Record<string, unknown>;
      }
    } catch {
      // ignore invalid yaml and flag below
    }
  }

  let floodgateObj: Record<string, unknown> = {};
  if (input.floodgateConfigText?.trim()) {
    try {
      const loaded = parseYaml(input.floodgateConfigText);
      if (loaded && typeof loaded === 'object') {
        floodgateObj = loaded as Record<string, unknown>;
      }
    } catch {
      // ignore
    }
  }

  const detectedPlugins = fileNames.filter((n) => n.toLowerCase().endsWith('.jar'));
  const detectedCore = lowerNames.some((n) => n.includes('purpur'))
    ? 'Purpur'
    : lowerNames.some((n) => n.includes('paper'))
    ? 'PaperMC'
    : lowerNames.some((n) => n.includes('fabric'))
    ? 'Fabric'
    : lowerNames.some((n) => n.includes('spigot'))
    ? 'Spigot'
    : '기존 PC 서버';

  const issues: DiagnosticIssue[] = [];

  if (!hasGeyser) {
    issues.push({
      id: 'missing-geyser',
      severity: 'error',
      file: 'plugins/',
      title: 'GeyserMC 플러그인 미감지',
      description: '모바일(베드락 에디션) 유저가 PC 자바 서버에 접속하려면 Geyser-Spigot.jar가 반드시 필요합니다.',
      beforeValue: '미설치',
      afterValue: 'Geyser-Spigot 최신 빌드 자동 포함',
      autoFixable: true,
    });
  }

  const onlineMode = props['online-mode'] ?? 'true';
  const remoteObj = (geyserObj.remote as Record<string, unknown> | undefined) || {};
  const currentAuthType = String(remoteObj['auth-type'] ?? 'online');

  if (!hasFloodgate && onlineMode !== 'false') {
    issues.push({
      id: 'missing-floodgate',
      severity: 'error',
      file: 'plugins/floodgate',
      title: 'Floodgate 미설치로 모바일 유저가 Java 계정 로그인을 요구받음',
      description: 'online-mode=true 서버에서 Floodgate 없이 Geyser만 넣으면 휴대폰 유저가 PC 마인크래프트 정품 계정을 따로 로그인해야 합니다.',
      beforeValue: 'Floodgate 없음 (auth-type: online)',
      afterValue: 'Floodgate 설치 + auth-type: floodgate',
      autoFixable: true,
    });
  } else if (hasGeyser && onlineMode !== 'false' && currentAuthType !== 'floodgate') {
    issues.push({
      id: 'geyser-auth-mismatch',
      severity: 'error',
      file: 'plugins/Geyser-Spigot/config.yml',
      title: 'Geyser auth-type 설정 불일치',
      description: 'remote.auth-type이 online으로 설정되어 있어 모바일 Xbox 계정 자동 인증이 작동하지 않습니다.',
      beforeValue: `remote.auth-type: ${currentAuthType}`,
      afterValue: 'remote.auth-type: floodgate',
      autoFixable: true,
    });
  }

  if (props['enforce-secure-profile'] === 'true' || !('enforce-secure-profile' in props)) {
    issues.push({
      id: 'secure-profile',
      severity: 'error',
      file: 'server.properties',
      title: '보안 프로필 강제(enforce-secure-profile) 충돌',
      description: 'enforce-secure-profile=true 상태에서는 Floodgate로 들어온 모바일 유저가 채팅이나 접속 단계에서 서명 오류로 튕길 수 있습니다.',
      beforeValue: `enforce-secure-profile=${props['enforce-secure-profile'] ?? 'true (기본값)'}`,
      afterValue: 'enforce-secure-profile=false',
      autoFixable: true,
    });
  }

  if (props['allow-flight'] === 'false' || !('allow-flight' in props)) {
    issues.push({
      id: 'allow-flight',
      severity: 'warning',
      file: 'server.properties',
      title: '모바일 네트워크 랙 시 비행 오탐 킥 방지 필요',
      description: 'LTE/5G 또는 와이파이 지연으로 모바일 플레이어 위치 패킷이 순간 튀면 서버가 불법 비행으로 오인해 강제 퇴장시킵니다.',
      beforeValue: `allow-flight=${props['allow-flight'] ?? 'false'}`,
      afterValue: 'allow-flight=true',
      autoFixable: true,
    });
  }

  if (!hasViaVersion) {
    issues.push({
      id: 'missing-viaversion',
      severity: 'upgrade',
      file: 'plugins/',
      title: 'ViaVersion + ViaBackwards 업그레이드 권장',
      description: '모바일 마인크래프트는 스토어에서 자동 업데이트되는 경우가 많아 서버 버전과 다르면 접속이 막힙니다. ViaVersion을 추가하면 버전 차이에도 안정적으로 접속됩니다.',
      beforeValue: '미설치',
      afterValue: 'ViaVersion + ViaBackwards 자동 탑재',
      autoFixable: true,
    });
  }

  const bedrockObj = (geyserObj.bedrock as Record<string, unknown> | undefined) || {};
  const bedrockPort = Number(bedrockObj.port || 19132);
  const javaPort = Number(props['server-port'] || 25565);

  const currentTransport = bedrockObj.transport === undefined ? '' : String(bedrockObj.transport).trim().toLowerCase();
  if (currentTransport !== 'nethernet' && currentTransport !== 'both') {
    issues.push({
      id: 'nethernet-transport',
      severity: 'error',
      file: 'plugins/Geyser-Spigot/config.yml',
      title: 'Bedrock 26.60+ NetherNet 전송 방식 누락 (Terracotta 오류 원인)',
      description: `최신 모바일 마크는 NetherNet 으로만 접속합니다. bedrock.transport 가 ${currentTransport ? `'${currentTransport}'` : '없음'} 이면 Bedrock 26.60+ 에서 Terracotta / InitialConnection-149 오류가 납니다. transport: nethernet 으로 바꾸고 같은 번호의 TCP 와 UDP 를 모두 열어야 합니다.`,
      beforeValue: `transport: ${currentTransport || '미설정 (구버전 기본값)'}`,
      afterValue: 'transport: nethernet (TCP+UDP 같은 포트)',
      autoFixable: true,
    });
  }

  if (geyserObj['show-cooldown'] === undefined || geyserObj['show-cooldown'] === false) {
    issues.push({
      id: 'mobile-cooldown-hud',
      severity: 'upgrade',
      file: 'plugins/Geyser-Spigot/config.yml',
      title: '모바일 터치 전투를 위한 공격 쿨다운 표시 업그레이드',
      description: '자바 1.9+ 공격 쿨다운이 모바일 UI에 보이지 않아 전투가 불리한 문제를 actionbar/title HUD 표시로 해결합니다.',
      beforeValue: `show-cooldown: ${String(geyserObj['show-cooldown'] ?? '미설정')}`,
      afterValue: 'show-cooldown: actionbar',
      autoFixable: true,
    });
  }

  if (geyserObj['above-bedrock-nether-building'] !== true) {
    issues.push({
      id: 'nether-roof',
      severity: 'upgrade',
      file: 'plugins/Geyser-Spigot/config.yml',
      title: '네더(지옥) 천장 위 건축 호환 패치',
      description: 'PC 유저는 Y=128 이상 지옥 천장 위에 건축할 수 있으나 모바일은 기본적으로 막혀 있습니다. Geyser 호환 옵션을 활성화해 차이를 없앱니다.',
      beforeValue: `above-bedrock-nether-building: ${String(geyserObj['above-bedrock-nether-building'] ?? 'false')}`,
      afterValue: 'above-bedrock-nether-building: true',
      autoFixable: true,
    });
  }

  const authMode = onlineMode === 'false' && !hasFloodgate ? 'offline' : 'floodgate';
  const upgradedConfig: Partial<ServerConfig> = {
    motd: props['motd'] || defaults.motd,
    javaPort: Number.isFinite(javaPort) ? javaPort : 25565,
    bedrockPort: Number.isFinite(bedrockPort) ? bedrockPort : 19132,
    maxPlayers: Number(props['max-players']) || defaults.maxPlayers,
    viewDistance: Number(props['view-distance']) || defaults.viewDistance,
    simulationDistance: Number(props['simulation-distance']) || defaults.simulationDistance,
    authMode,
    allowFlight: true,
    showCooldown: 'actionbar',
    allowNetherRoof: true,
    includeViaVersion: true,
    includeViaBackwards: true,
    bedrockPrefix: String(floodgateObj['username-prefix'] ?? '.'),
  };

  // Build patched server.properties
  const patchedProps = { ...props };
  patchedProps['enforce-secure-profile'] = 'false';
  patchedProps['allow-flight'] = 'true';
  if (!patchedProps['server-port']) patchedProps['server-port'] = String(upgradedConfig.javaPort);
  if (!patchedProps['motd']) patchedProps['motd'] = defaults.motd;

  const upgradedPropertiesText =
    '# Upgraded by CrossPlay Forge\n' +
    Object.entries(patchedProps)
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');

  const bedrockExtra = bedrockObj;
  const existingSignaling =
    bedrockExtra.signaling && typeof bedrockExtra.signaling === 'object'
      ? (bedrockExtra.signaling as Record<string, unknown>)
      : {};
  const upgradedGeyserObj: Record<string, unknown> = {
    ...geyserObj,
    bedrock: {
      ...bedrockExtra,
      address: '0.0.0.0',
      port: upgradedConfig.bedrockPort,
      'clone-remote-port': false,
      transport: 'nethernet',
      'webrtc-port': bedrockExtra['webrtc-port'] ?? 0,
      signaling: {
        mode: 'builtin',
        'stun-discovery': true,
        'advertise-addresses': [],
        ...existingSignaling,
      },
    },
    remote: {
      ...(remoteObj || {}),
      address: 'auto',
      port: upgradedConfig.javaPort,
      'auth-type': authMode === 'floodgate' ? 'floodgate' : 'offline',
    },
    'floodgate-key-file': 'key.pem',
    'passthrough-motd': true,
    'passthrough-player-counts': true,
    'show-cooldown': 'actionbar',
    'above-bedrock-nether-building': true,
  };

  const upgradedFloodgateObj: Record<string, unknown> = {
    'key-file-name': 'key.pem',
    'username-prefix': upgradedConfig.bedrockPrefix || '.',
    'replace-spaces': true,
    'default-locale': 'ko_KR',
    ...floodgateObj,
  };

  return {
    detectedPlugins,
    detectedCore,
    parsedProperties: props,
    hasGeyser,
    hasFloodgate,
    hasViaVersion,
    issues,
    upgradedConfig,
    upgradedPropertiesText,
    upgradedGeyserText: dumpYaml(upgradedGeyserObj, { lineWidth: 120 }),
    upgradedFloodgateText: dumpYaml(upgradedFloodgateObj, { lineWidth: 120 }),
  };
}

export const SAMPLE_LEGACY_SERVER_PROPERTIES = `motd=Friends Survival Server
server-port=25565
online-mode=true
enforce-secure-profile=true
allow-flight=false
max-players=20
difficulty=normal
gamemode=survival
view-distance=10
simulation-distance=8
`;

export const SAMPLE_BROKEN_GEYSER_YML = `bedrock:
  address: 0.0.0.0
  port: 19132
  transport: raknet
remote:
  address: auto
  port: 25565
  auth-type: online
show-cooldown: false
above-bedrock-nether-building: false
`;
