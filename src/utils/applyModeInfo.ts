/**
 * CrossPlay Forge — "실시간 적용 vs 서버 재시작" 메타데이터 맵 (v1)
 *
 * 사용자 질문 3: "서버 여러 기능들과 리소스 팩을 실시간으로 변동·적용 가능한지"
 * 에 솔직하게 답하기 위한 단일 출처(single source of truth)다.
 *
 *  - mode: 'realtime'  → 서버를 다시 시작하지 않고 console·in-game 명령으로 즉시 바꿀 수 있음
 *  - mode: 'restart'   → server.properties / 새 .jar / Geyser·Floodgate config / 리소스팩 교체처럼
 *                        서버를 다시 시작해야 반영됨 (일부는 /geyser reload 같은 대안이 있으나
 *                        접속 중인 모든 플레이어가 끊긴다는 주의를 함께 적는다)
 *
 * 근거(공개 문서):
 *  - Paper/바닐라 /reload: 데이터팩·함수·전리품 표·레시피 등 "데이터"만 다시 읽는다.
 *    server.properties 와 plugins/ 의 jar·config 는 다시 읽지 않는다.
 *  - Geyser /geyser reload: Geyser 설정을 다시 읽지만 "Kicks all players when used!" (GeyserMC Commands 위키).
 *    Geyser 는 Bedrock 리소스팩을 접속(로그인) 시에만 배달한다.
 *  - Floodgate 설정은 서버 재시작이 필요하다.
 *  - max-players 는 기본 제공 명령이 없다(Paper API 로는 가능하지만 명령은 별도 플러그인 예: SetMaxPlayers).
 *  - Geyser 의 compression-level 변경은 재접속/재시작 계열(리로드로 재주입되지 않음).
 *
 * 이 파일은 다른 프로젝트 모듈에 의존하지 않는다.
 */

export type ApplyMode = 'realtime' | 'restart';

export type ApplyCategory =
  | 'server-property'
  | 'geyser-config'
  | 'floodgate-config'
  | 'plugin'
  | 'resource-pack'
  | 'startup'
  | 'preset';

export interface ApplyModeEntry {
  /** ServerConfig 필드명 또는 'preset:<id>' / 'resource-pack:java' 같은 키 */
  id: string;
  /** 사용자에게 보여 주는 이름 */
  label: string;
  category: ApplyCategory;
  mode: ApplyMode;
  /** 정확한 명령어(있으면). 앞의 / 는 인게임·콘솔 모두에 쓸 수 있는 표기 */
  commands?: string[];
  /** 명령을 입력하는 곳 */
  where?: 'in-game' | 'server-console' | 'either';
  /** 왜 그런지 / 주의점 */
  detail: string;
  /** 재시작 필요 항목에 대한 실시간 대안(있으면) */
  realtimeAlternative?: string;
}

export const APPLY_MODE_LABELS: Record<ApplyMode, string> = {
  realtime: '실시간 적용 (재시작 불필요)',
  restart: '서버 재시작 필요',
};

export const CATEGORY_LABELS: Record<ApplyCategory, string> = {
  'server-property': 'server.properties',
  'geyser-config': 'Geyser 설정',
  'floodgate-config': 'Floodgate 설정',
  plugin: '플러그인 jar',
  'resource-pack': '리소스팩',
  startup: '시작 스크립트·EULA',
  preset: '기본 프리셋',
};

/** 서버를 다시 시작하지 않고 반영되는 항목 (명령·게임룰·이미 설치된 플러그인 리로드 등) */
const REALTIME_ENTRIES: ApplyModeEntry[] = [
  {
    id: 'difficulty',
    label: '난이도',
    category: 'server-property',
    mode: 'realtime',
    commands: ['/difficulty <peaceful|easy|normal|hard>'],
    where: 'either',
    detail:
      '실행 중인 월드의 난이도가 즉시 바뀝니다. server.properties 의 difficulty 는 다음 시작 때 기본값으로 다시 읽히므로, 영구 기본값도 바꾸려면 server.properties 도 수정해야 합니다(그 파일 수정은 재시작 필요).',
  },
  {
    id: 'gamemode',
    label: '게임 모드',
    category: 'server-property',
    mode: 'realtime',
    commands: [
      '/defaultgamemode <survival|creative|adventure>',
      '/gamemode <survival|creative|adventure> <플레이어>',
    ],
    where: 'either',
    detail:
      '/defaultgamemode 는 새로 접속하는 플레이어의 기본 모드를 즉시 바꾸고, /gamemode 는 지정한 플레이어만 바꿉니다. server.properties 의 gamemode 는 시작 시 기본값이라 재시작이 필요합니다.',
  },
  {
    id: 'effect-night-vision',
    label: '나이트 비전(조명 보조)',
    category: 'server-property',
    mode: 'realtime',
    commands: [
      '/effect give @a minecraft:night_vision infinite 0 true',
      '/effect clear @a minecraft:night_vision',
    ],
    where: 'either',
    detail:
      '리소스팩 없이 접속자 모두를 밝게 보이게 합니다. 즉시 적용되고 끄기도 즉시 됩니다. Bedrock 유저가 직접 명령을 입력하는 경우 xbox-achievements-enabled=true 면 Bedrock 명령 입력이 막히므로 콘솔에서 실행하세요.',
  },
  {
    id: 'weather',
    label: '날씨',
    category: 'server-property',
    mode: 'realtime',
    commands: [
      '/weather clear',
      '/weather rain',
      '/weather thunder',
      '/weather clear 6000',
      '/gamerule doWeatherCycle false',
    ],
    where: 'either',
    detail: '즉시 바뀝니다. 뒤의 숫자는 지속 시간(틱, 20틱=1초)입니다. 날씨 순환을 멈추려면 doWeatherCycle 게임룰을 끕니다.',
  },
  {
    id: 'time',
    label: '시간',
    category: 'server-property',
    mode: 'realtime',
    commands: [
      '/time set day',
      '/time set noon',
      '/time set night',
      '/time set midnight',
      '/time add 1000',
      '/gamerule doDaylightCycle false',
    ],
    where: 'either',
    detail: '즉시 바뀝니다. 시간을 고정하려면 doDaylightCycle 을 false 로 둡니다.',
  },
  {
    id: 'gamerule',
    label: '게임룰 (몹 생성·아이템 유지 등)',
    category: 'server-property',
    mode: 'realtime',
    commands: [
      '/gamerule keepInventory true',
      '/gamerule mobGriefing false',
      '/gamerule doMobSpawning false',
      '/gamerule naturalRegeneration true',
      '/gamerule randomTickSpeed 3',
    ],
    where: 'either',
    detail: '게임룰은 실행 중에 즉시 바뀌고 월드에 저장됩니다(재시작해도 유지).',
  },
  {
    id: 'whitelist',
    label: '화이트리스트',
    category: 'server-property',
    mode: 'realtime',
    commands: ['/whitelist on', '/whitelist off', '/whitelist add <플레이어>', '/whitelist reload'],
    where: 'either',
    detail:
      '즉시 적용됩니다. 단 server.properties 의 white-list=true 와 별개로 동작하므로, 재시작 후에도 유지하려면 server.properties 의 white-list 값도 맞춰야 합니다(그 수정은 재시작 필요).',
  },
  {
    id: 'player-admin',
    label: '플레이어 관리 (OP·추방·킥)',
    category: 'server-property',
    mode: 'realtime',
    commands: ['/op <플레이어>', '/deop <플레이어>', '/kick <플레이어>', '/ban <플레이어>', '/pardon <플레이어>', '/list'],
    where: 'either',
    detail: '즉시 적용됩니다.',
  },
  {
    id: 'world-save',
    label: '월드 저장·서버 종료',
    category: 'server-property',
    mode: 'realtime',
    commands: ['/save-all', '/stop'],
    where: 'either',
    detail:
      '/save-all 은 지금 월드를 디스크에 저장합니다(즉시). /stop 은 서버를 내립니다 — 다시 켜려면 start-server.bat 재실행이 필요합니다.',
  },
  {
    id: 'viaversion-reload',
    label: 'ViaVersion 설정 리로드 (이미 설치된 경우)',
    category: 'plugin',
    mode: 'realtime',
    commands: ['/viaversion reload'],
    where: 'either',
    detail: '이미 로드된 ViaVersion 플러그인의 설정만 다시 읽습니다. jar 추가·교체는 재시작이 필요합니다.',
  },
  {
    id: 'chunky-command',
    label: 'Chunky 청크 사전 생성 제어 (이미 설치된 경우)',
    category: 'plugin',
    mode: 'realtime',
    commands: ['/chunky start', '/chunky pause', '/chunky continue', '/chunky cancel'],
    where: 'either',
    detail: '설치된 뒤에는 명령으로 즉시 시작·일시정지·취소할 수 있습니다. jar 추가는 재시작이 필요합니다.',
  },
  {
    id: 'spark-command',
    label: 'spark 진단 실행 (이미 설치된 경우)',
    category: 'plugin',
    mode: 'realtime',
    commands: ['/spark profiler start', '/spark profiler stop', '/spark health'],
    where: 'either',
    detail: '설치된 뒤에는 명령으로 즉시 프로파일링합니다. jar 추가는 재시작이 필요합니다.',
  },
  {
    id: 'geyser-reload',
    label: 'Geyser 설정 리로드 (모든 접속 해제됨)',
    category: 'geyser-config',
    mode: 'realtime',
    commands: ['/geyser reload'],
    where: 'either',
    detail:
      'Geyser 의 config 재적용 창구지만, 실행하면 접속 중인 모든 플레이어가 끊깁니다. 그리고 Bedrock 리소스팩은 접속 시에만 배달되므로 팩 변경은 어차피 유저 재접속이 필요합니다. 안정적으로 하려면 서버 재시작이 낫습니다.',
  },
  {
    id: 'geyser-info',
    label: 'Geyser 상태 조회',
    category: 'geyser-config',
    mode: 'realtime',
    commands: ['/geyser list', '/geyser version', '/geyser dump', '/geyser reload'],
    where: 'either',
    detail: '/geyser list·version·dump 는 즉시 조회됩니다. /geyser reload 는 접속자 전원이 끊깁니다.',
  },
  {
    id: 'preset:server-night-vision',
    label: '프리셋: 서버 조명 보조 — 나이트 비전',
    category: 'preset',
    mode: 'realtime',
    commands: ['/effect give @a minecraft:night_vision infinite 0 true'],
    where: 'either',
    detail: '명령 한 줄로 켜고 끄므로 재시작이 필요 없습니다.',
  },
];

/** 서버를 다시 시작해야 반영되는 항목 (server.properties · 새 jar · Geyser/Floodgate config · 리소스팩 교체) */
const RESTART_ENTRIES: ApplyModeEntry[] = [
  {
    id: 'serverName',
    label: '서버 이름',
    category: 'geyser-config',
    mode: 'restart',
    commands: ['/geyser reload'],
    where: 'either',
    detail:
      '모바일 서버 목록에 보이는 이름은 Geyser config 의 server-name·motd1 에 들어갑니다. 서버 재시작(또는 /geyser reload — 전원 접속 해제) 후 반영됩니다.',
  },
  {
    id: 'motd',
    label: '서버 소개 문구 (MOTD)',
    category: 'server-property',
    mode: 'restart',
    detail:
      'Java 목록에 보이는 MOTD 는 server.properties 의 motd= 에서 읽으므로 재시작이 필요합니다. Geyser 쪽 motd1/motd2 는 /geyser reload 로도 반영되지만 전원 접속이 끊깁니다.',
  },
  {
    id: 'mcVersion',
    label: '마인크래프트 서버 버전 (Paper 코어)',
    category: 'startup',
    mode: 'restart',
    detail: 'Paper 코어 jar(server.jar)를 교체하는 작업이라 서버 재시작이 필요합니다.',
  },
  {
    id: 'platform',
    label: '서버 플랫폼 (Paper/Purpur/Fabric)',
    category: 'startup',
    mode: 'restart',
    detail: '코어 jar 교체이므로 재시작이 필요합니다.',
  },
  {
    id: 'javaPort',
    label: 'PC 포트 (TCP)',
    category: 'server-property',
    mode: 'restart',
    detail: 'server.properties 의 server-port 는 시작할 때만 읽습니다. 재시작 후 접속 주소·포트 포워딩도 새 포트에 맞춰야 합니다.',
  },
  {
    id: 'bedrockPort',
    label: '모바일 포트 (TCP+UDP · NetherNet)',
    category: 'geyser-config',
    mode: 'restart',
    detail: 'Geyser 의 bedrock.port 는 NetherNet 시그널링(TCP)과 게임 통신(UDP)을 함께 여는 값이라 서버 재시작이 필요합니다. firewall.bat 로 TCP·UDP 를 다시 허용하세요.',
  },
  {
    id: 'authMode',
    label: '인증 모드 (Floodgate / 오프라인)',
    category: 'server-property',
    mode: 'restart',
    detail:
      'server.properties 의 online-mode 와 Geyser 의 remote.auth-type 이 함께 바뀌는 값이라 재시작이 필요합니다. 인증 방식을 실행 중에 바꾸면 이미 접속한 유저의 세션 검증도 어긋납니다.',
  },
  {
    id: 'bedrockPrefix',
    label: '모바일 닉네임 접두사',
    category: 'floodgate-config',
    mode: 'restart',
    detail: 'Floodgate config 의 username-prefix 는 서버 재시작이 필요합니다(Floodgate 에는 리로드 명령이 없습니다).',
  },
  {
    id: 'ramGb',
    label: '할당 RAM 메모리',
    category: 'startup',
    mode: 'restart',
    detail: '시작 스크립트의 JVM -Xmx 값입니다. 서버를 껐다가 다시 켜야 적용됩니다.',
  },
  {
    id: 'maxPlayers',
    label: '최대 동시 접속',
    category: 'server-property',
    mode: 'restart',
    detail: 'server.properties 의 max-players 는 재시작 후 반영됩니다.',
    realtimeAlternative:
      '기본 제공 명령은 없습니다. 제3자 플러그인 SetMaxPlayers(Paper 1.20+, /setmaxplayers <수>)를 설치하면 실시간 변경이 가능하지만, 이 패키지에 자동 포함되지 않습니다.',
  },
  {
    id: 'viewDistance',
    label: '시야 거리 (view-distance)',
    category: 'server-property',
    mode: 'restart',
    detail: 'server.properties 의 view-distance 는 재시작 후 반영됩니다. 기본 제공 명령은 없습니다.',
  },
  {
    id: 'simulationDistance',
    label: '시뮬레이션 거리 (simulation-distance)',
    category: 'server-property',
    mode: 'restart',
    detail: 'server.properties 의 simulation-distance 는 재시작 후 반영됩니다. 기본 제공 명령은 없습니다.',
  },
  {
    id: 'allowFlight',
    label: '비행 허용 (allow-flight)',
    category: 'server-property',
    mode: 'restart',
    detail: 'server.properties 의 allow-flight 는 재시작 후 반영됩니다(모바일 와이파이 지연 시 비행 오탐 퇴장 방지).',
  },
  {
    id: 'showCooldown',
    label: '모바일 공격 쿨다운 표시',
    category: 'geyser-config',
    mode: 'restart',
    detail: 'Geyser config 의 show-cooldown / cooldown-type 은 서버 재시작(또는 /geyser reload — 전원 접속 해제) 후 반영됩니다.',
  },
  {
    id: 'allowNetherRoof',
    label: '네더 천장 위 건축 허용',
    category: 'geyser-config',
    mode: 'restart',
    detail: 'Geyser config 의 above-bedrock-nether-building 은 서버 재시작(또는 /geyser reload) 후 반영됩니다.',
  },
  {
    id: 'compressionLevel',
    label: 'Geyser 압축 단계 (compression-level)',
    category: 'geyser-config',
    mode: 'restart',
    detail: 'Geyser 연결 협상 단계에서 쓰이는 값이라 재시작이 필요합니다(/geyser reload 로 재주입되지 않음).',
  },
  {
    id: 'acceptEula',
    label: 'Minecraft EULA 동의 (eula.txt)',
    category: 'startup',
    mode: 'restart',
    detail: 'eula.txt 는 서버 시작할 때만 읽습니다. 바꾼 뒤 서버를 다시 시작해야 합니다.',
  },
  {
    id: 'includeViaVersion',
    label: '플러그인: ViaVersion (+ ViaBackwards)',
    category: 'plugin',
    mode: 'restart',
    detail: '새 .jar 를 plugins/ 에 넣으면 서버 재시작 후 로드됩니다. 이미 로드된 뒤의 설정 변경은 /viaversion reload 로 실시간 가능.',
  },
  {
    id: 'includeViaBackwards',
    label: '플러그인: ViaBackwards',
    category: 'plugin',
    mode: 'restart',
    detail: '새 .jar 추가·교체는 서버 재시작이 필요합니다.',
  },
  {
    id: 'includeSkinsRestorer',
    label: '플러그인: SkinsRestorer',
    category: 'plugin',
    mode: 'restart',
    detail: '새 .jar 추가·교체는 서버 재시작이 필요합니다.',
  },
  {
    id: 'includeChunky',
    label: '플러그인: Chunky',
    category: 'plugin',
    mode: 'restart',
    detail: '새 .jar 추가·교체는 서버 재시작이 필요합니다. 설치 후 /chunky start 같은 명령은 실시간.',
  },
  {
    id: 'includeSpark',
    label: '플러그인: spark',
    category: 'plugin',
    mode: 'restart',
    detail: '새 .jar 추가·교체는 서버 재시작이 필요합니다. 설치 후 /spark profiler start 는 실시간.',
  },
  {
    id: 'includeTab',
    label: '플러그인: TAB (NEZNAMY) — 기본 제공',
    category: 'plugin',
    mode: 'restart',
    detail:
      '접속자 목록·핑·TPS·머리말/꼬리말·역할 색상 플러그인. 새 .jar(plugins/TAB.jar)를 넣으면 서버 재시작 후 Java·Bedrock 모두 적용됩니다. 내부 설정은 /tab reload 로 실시간 가능.',
  },
  {
    id: 'resource-pack:java',
    label: 'Java 리소스팩 서버 배포 (resource-pack=)',
    category: 'resource-pack',
    mode: 'restart',
    detail:
      'server.properties 의 resource-pack= / resource-pack-sha1= / require-resource-pack= 는 재시작 후 접속하는 플레이어에게 내려집니다. 클라이언트에 직접 설치하는 것은 서버 재시작과 무관합니다.',
    realtimeAlternative:
      '서버가 실행 중인 플레이어에게 팩을 밀어 넣는 기본 제공 명령은 없습니다(Java Edition 은 접속 시 또는 플러그인을 통해서만 배포). 리소스팩 없는 조명 보조는 /effect 나이트비전으로 실시간 가능.',
  },
  {
    id: 'resource-pack:bedrock',
    label: 'Bedrock 리소스팩 (Geyser packs/ · resource-pack-urls)',
    category: 'resource-pack',
    mode: 'restart',
    commands: ['/geyser reload'],
    where: 'either',
    detail:
      'Geyser 는 Bedrock 리소스팩을 접속(로그인) 시에만 배달하고, Java 리소스팩을 자동 변환하지 않습니다. packs/ 폴더나 resource-pack-urls 를 바꾼 뒤 재시작(또는 /geyser reload — 전원 접속 해제)하고 유저가 재접속해야 적용됩니다.',
  },
  {
    id: 'preset:fullbright-gamma',
    label: '프리셋: Fullbright · 감마(밝기) 리소스팩',
    category: 'preset',
    mode: 'restart',
    commands: ['/geyser reload'],
    where: 'either',
    detail: '팩 파일을 packs/ 에 추가하거나 server.properties 의 resource-pack 을 바꾸면 재시작(또는 /geyser reload — 전원 접속 해제) 후 재접속 시 적용됩니다.',
    realtimeAlternative: '/effect give @a minecraft:night_vision infinite 0 true',
  },
  {
    id: 'preset:engineering-automation',
    label: '프리셋: 공학 · 자동화 Paper 플러그인 대안',
    category: 'preset',
    mode: 'restart',
    detail: 'Paper 플러그인 .jar 를 plugins/ 에 넣는 작업이라 서버 재시작이 필요합니다.',
  },
  {
    id: 'preset:ui-optimization-base',
    label: '프리셋: UI · 최적화 기본 추천 팩',
    category: 'preset',
    mode: 'restart',
    commands: ['/geyser reload'],
    where: 'either',
    detail: 'GeyserOptionalPack 등록·view-distance 변경·Chunky/spark jar 추가는 재시작 후 반영됩니다. 설치 후 /chunky start, /spark profiler start 는 실시간.',
  },
];

export const APPLY_MODE_ENTRIES: ApplyModeEntry[] = [...REALTIME_ENTRIES, ...RESTART_ENTRIES];

export const APPLY_MODE_INFO: Record<string, ApplyModeEntry> = Object.fromEntries(
  APPLY_MODE_ENTRIES.map((entry) => [entry.id, entry])
);

export const APPLY_MODE_GROUPS: { realtime: ApplyModeEntry[]; restart: ApplyModeEntry[] } = {
  realtime: REALTIME_ENTRIES,
  restart: RESTART_ENTRIES,
};

export function getApplyMode(id: string): ApplyModeEntry | undefined {
  return APPLY_MODE_INFO[id];
}

export function getApplyModeLabel(mode: ApplyMode): string {
  return APPLY_MODE_LABELS[mode];
}

/** ServerConfig 에서 패널·표에 반드시 표기해야 하는 필드 id 목록(테스트·검증용) */
export const SERVER_CONFIG_APPLY_IDS = [
  'serverName',
  'motd',
  'mcVersion',
  'platform',
  'javaPort',
  'bedrockPort',
  'authMode',
  'bedrockPrefix',
  'ramGb',
  'maxPlayers',
  'difficulty',
  'gamemode',
  'viewDistance',
  'simulationDistance',
  'allowFlight',
  'showCooldown',
  'allowNetherRoof',
  'compressionLevel',
  'acceptEula',
  'includeViaVersion',
  'includeViaBackwards',
  'includeSkinsRestorer',
  'includeChunky',
  'includeSpark',
  'includeTab',
] as const;

/** 실시간으로 바로 쓸 수 있는 대표 운영 명령 모음 (패널의 '실시간 명령 치트시트') */
export interface RuntimeCommandGroup {
  id: string;
  title: string;
  description: string;
  commands: Array<{ label: string; command: string }>;
  caveat?: string;
}

export const RUNTIME_COMMAND_GROUPS: RuntimeCommandGroup[] = [
  {
    id: 'difficulty-gamemode',
    title: '난이도 · 게임모드',
    description: '실행 중인 월드에 즉시 반영됩니다.',
    commands: [
      { label: '난이도 보통', command: '/difficulty normal' },
      { label: '난이도 어려움', command: '/difficulty hard' },
      { label: '새 유저 기본 모드 = 서바이벌', command: '/defaultgamemode survival' },
      { label: '특정 유저 모드 변경', command: '/gamemode creative <플레이어>' },
    ],
  },
  {
    id: 'weather-time',
    title: '날씨 · 시간',
    description: '즉시 바뀌며, 고정하려면 게임룰을 함께 끕니다.',
    commands: [
      { label: '맑음', command: '/weather clear' },
      { label: '비', command: '/weather rain' },
      { label: '천둥', command: '/weather thunder' },
      { label: '낮', command: '/time set day' },
      { label: '밤', command: '/time set night' },
      { label: '날씨 순환 정지', command: '/gamerule doWeatherCycle false' },
      { label: '낮·밤 순환 정지', command: '/gamerule doDaylightCycle false' },
    ],
  },
  {
    id: 'gamerules',
    title: '게임룰',
    description: '실행 중에 즉시 바뀌고 월드에 저장됩니다.',
    commands: [
      { label: '죽어도 아이템 유지', command: '/gamerule keepInventory true' },
      { label: '몹의 블록 파괴 금지', command: '/gamerule mobGriefing false' },
      { label: '자연 몹 생성 끄기', command: '/gamerule doMobSpawning false' },
      { label: '체력 자연 회복', command: '/gamerule naturalRegeneration true' },
    ],
  },
  {
    id: 'players',
    title: '플레이어 · 화이트리스트',
    description: '즉시 적용됩니다.',
    commands: [
      { label: '화이트리스트 켜기', command: '/whitelist on' },
      { label: '화이트리스트 끄기', command: '/whitelist off' },
      { label: '유저 추가', command: '/whitelist add <플레이어>' },
      { label: 'OP 주기', command: '/op <플레이어>' },
      { label: '킥', command: '/kick <플레이어>' },
      { label: '접속 목록', command: '/list' },
    ],
  },
  {
    id: 'lighting',
    title: '조명 보조 (리소스팩 없이)',
    description: '서버 차원에서 모두를 밝게 보이게 합니다.',
    commands: [
      { label: '전원 나이트 비전', command: '/effect give @a minecraft:night_vision infinite 0 true' },
      { label: '나이트 비전 해제', command: '/effect clear @a minecraft:night_vision' },
    ],
    caveat:
      'Bedrock 유저가 직접 명령을 입력하는 환경에서 xbox-achievements-enabled=true 면 Bedrock 명령 입력이 막힙니다. 서버 콘솔에서 실행하세요.',
  },
  {
    id: 'plugins-geyser',
    title: '이미 설치된 플러그인 · Geyser',
    description: 'jar 가 이미 로드된 뒤에만 실시간으로 쓸 수 있습니다.',
    commands: [
      { label: 'ViaVersion 설정 리로드', command: '/viaversion reload' },
      { label: '청크 사전 생성 시작', command: '/chunky start' },
      { label: 'spark 프로파일링', command: '/spark profiler start' },
      { label: 'Geyser 설정 리로드 (전원 접속 해제)', command: '/geyser reload' },
      { label: 'Geyser 접속자 목록', command: '/geyser list' },
    ],
  },
];

/** /reload 에 대한 주의 문구 — 패널·문서에서 그대로 인용한다 */
export const RELOAD_CAVEAT = {
  title: '/reload 로는 설정 파일·플러그인이 바뀌지 않습니다',
  body: 'Paper·바닐라의 /reload 는 데이터팩·함수·전리품 표·레시피 같은 "데이터"만 다시 읽습니다. server.properties(이름·MOTD·포트·최대 인원·시야 거리·online-mode 등), plugins/ 의 새 .jar, Geyser·Floodgate 의 config.yml 변경은 /reload 로 반영되지 않습니다. Geyser 설정은 /geyser reload 라는 명령이 있지만 실행하면 접속 중인 모든 플레이어가 끊기고, Floodgate 설정은 서버 재시작이 필요합니다. 예전 Bukkit 스타일의 /reload(플러그인 전체 리로드)는 권장되지 않습니다.',
} as const;
