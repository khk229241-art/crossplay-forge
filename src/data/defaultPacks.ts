/**
 * CrossPlay Forge — 기본 제공 프리셋(리소스팩·애드온·서버 플러그인 대안) 카탈로그 (v1)
 *
 * 초보자용으로 몇 가지를 "기본 제공"하되, 되는 것과 안 되는 것을 솔직하게 적는다.
 *  - 순수 리소스팩(텍스처·UI·라이트맵)은 Bedrock 도전과제를 끄지 않는다.
 *  - Bedrock 도전과제를 끄는 것: 비(非)마켓플레이스 행동팩, 치트, 실험 기능,
 *    크리에이티브·플랫 월드, 데모/월드 템플릿 (Minecraft Help / minecraft.wiki 기준).
 *  - Geyser 로 접속한 Bedrock 유저가 Xbox 도전과제를 받으려면 Geyser 설정의
 *    `xbox-achievements-enabled: true` 가 필요하고, 이 값을 켜면 Bedrock 클라이언트의
 *    명령어 입력(/gamemode, /give 등)이 Bedrock 쪽에서 막힌다(Geyser 위키·GeyserConfig 주석).
 *  - Geyser 는 Java 리소스팩(.zip)을 Bedrock 리소스팩으로 자동 변환하지 않는다.
 *    Bedrock 용 팩은 Geyser 의 packs/ 폴더 또는 resource-pack-urls 로 따로 보내야 한다.
 *  - Create 같은 대형 Java 모드(.jar)는 Forge/Fabric 모드 로더용이라 Paper 플러그인으로
 *    그대로 올릴 수 없고, Bedrock 클라이언트에는 모드 로더가 없다 → Paper 서버 플러그인
 *    (예: Slimefun4 계열) + Geyser 로 서버 사이드에서 구현하는 것이 현실적인 대안이다.
 *
 * 이 파일은 다른 프로젝트 모듈에 의존하지 않는다(타입 전용 import 조차 없다).
 */

export type PresetCategory = 'brightness' | 'engineering' | 'ui';

export type PresetKind = 'client-resource-pack' | 'server-effect' | 'server-plugin' | 'guide';

/** 도전과제에 미치는 영향 배지 상태 */
export type AchievementStatus = 'kept' | 'conditional' | 'blocked';

export interface AchievementBadge {
  status: AchievementStatus;
  /** 예: '도전과제 유지' */
  label: string;
  /** 왜 그런지 한 줄 설명 */
  reason: string;
}

export interface PresetApplyModeBadge {
  kind: 'realtime' | 'restart';
  /** 예: '서버 재시작 필요' */
  label: string;
  /** 정확한 명령어/절차(있으면) */
  command?: string;
  detail: string;
}

export interface PresetSnippet {
  label: string;
  language: 'properties' | 'yaml' | 'command' | 'text';
  content: string;
}

export interface DefaultPackPreset {
  id: string;
  /** 사용자에게 보여 주는 이름 */
  name: string;
  category: PresetCategory;
  kind: PresetKind;
  /** 초보자에게 우선 추천할지 */
  recommended?: boolean;
  /** 한 줄 요약 */
  summary: string;
  /** 실제로 바뀌는 것 */
  whatItChanges: string;
  /** '도전과제 유지 여부' 배지 */
  achievement: AchievementBadge;
  /** '적용 방식' 배지 */
  applyMode: PresetApplyModeBadge;
  /** 솔직한 기술 해설 (Java vs Bedrock, 서버 차원 조정 가능 여부) */
  honestNote: string;
  /** 서버·Java·Bedrock 각각의 적용 안내 */
  steps: {
    server?: string[];
    java?: string[];
    bedrock?: string[];
  };
  /** 리소스팩 없이 서버 차원에서 조정하는 대안 설명 */
  serverSideAlternative?: string;
  /** 복사해 붙여넣을 수 있는 설정·명령 스니펫 */
  snippets?: PresetSnippet[];
  /** 주의할 점 */
  caveats: string[];
  links?: Array<{ label: string; url: string }>;
}

export const GEYSER_OPTIONAL_PACK_URL =
  'https://download.geysermc.org/v2/projects/geyseroptionalpack/versions/latest/builds/latest/downloads/geyseroptionalpack';

export const DEFAULT_PACK_PRESETS: DefaultPackPreset[] = [
  {
    id: 'fullbright-gamma',
    name: 'Fullbright · 감마(밝기) — 클라이언트 리소스팩',
    category: 'brightness',
    kind: 'client-resource-pack',
    recommended: true,
    summary:
      '동굴·밤에도 어두운 구역이 밝게 보이도록 클라이언트의 밝기 표현(라이트맵 텍스처)만 바꾸는 리소스팩입니다.',
    whatItChanges:
      '게임의 빛 계산(조명 수치)과 몹 생성 조건은 서버·게임 규칙 그대로이고, 클라이언트가 그리는 어두움만 밝게 바꿉니다. 핸드·블록의 발광 자체가 바뀌지는 않습니다.',
    achievement: {
      status: 'kept',
      label: '도전과제 유지',
      reason:
        '순수 리소스팩(텍스처·UI·라이트맵)은 Bedrock 도전과제를 끄지 않습니다. 도전과제가 꺼지는 건 비마켓플레이스 행동팩·치트·실험 기능·크리에이티브/플랫 월드 등입니다. (Geyser 접속 Bedrock 유저가 Xbox 도전과제를 받으려면 Geyser 설정의 xbox-achievements-enabled 를 true 로 켜야 합니다.)',
    },
    applyMode: {
      kind: 'restart',
      label: '서버 재시작 필요',
      command: '/geyser reload (모든 접속 해제됨) 또는 서버 재시작',
      detail:
        '팩을 추가·교체한 뒤에는 Bedrock 유저가 서버에 새로 접속(재접속)할 때 받습니다. 이미 접속 중인 유저에게는 즉시 배달되지 않습니다.',
    },
    honestNote:
      'Java 클라이언트는 options.txt 의 gamma(밝기) 슬라이더를 직접 올리거나 Fullbright 계열 리소스팩(라이트맵)을 설치할 수 있습니다. 서버가 Java 유저에게 자동 배포하려면 server.properties 의 resource-pack= / resource-pack-sha1= / require-resource-pack=true 를 쓰고 재시작해야 합니다. 반면 Geyser 는 Java 리소스팩(.zip)을 Bedrock 용으로 자동 변환하지 않습니다. 모바일(Bedrock) 유저가 보려면 Bedrock 용 밝기 팩(.mcpack 또는 .zip)을 따로 구해 Geyser 의 packs/ 폴더에 넣거나 resource-pack-urls 에 직접 다운로드 URL을 등록해야 합니다. 리소스팩 없이 서버 차원에서 밝게 만드는 대안은 아래 "서버 조명 보조 — 나이트 비전" 프리셋입니다.',
    steps: {
      server: [
        '1) Bedrock 용 밝기 팩(.mcpack 또는 .zip)을 plugins/Geyser-Spigot/packs/ 폴더에 넣습니다.',
        '2) 서버를 재시작합니다. (또는 /geyser reload — 접속 중인 모든 플레이어가 끊깁니다.)',
        '3) Java 유저에게도 같은 밝기 팩을 배포하려면 server.properties 의 resource-pack= 에 직접 다운로드 URL, resource-pack-sha1= 에 SHA-1 해시를 적고 require-resource-pack=true 로 둔 뒤 재시작합니다.',
      ],
      java: [
        '서버가 배포한 팩이 접속 시 자동으로 내려받아집니다.',
        '유저가 원하면 거절할 수 있게 두려면 require-resource-pack=false 로 두세요.',
      ],
      bedrock: [
        '서버에 새로 접속할 때 팩을 내려받습니다. 이미 접속 중이면 나갔다가 다시 들어와야 합니다.',
      ],
    },
    serverSideAlternative:
      '리소스팩 없이 서버 차원에서 밝게 보이게 하려면: /effect give @a minecraft:night_vision infinite 0 true (실시간 적용, 재시작 불필요). 단 모두에게 적용되며, 빛이 0인 동굴이 완전한 낮처럼 되는 감마 팩과는 시야가 조금 다릅니다.',
    snippets: [
      {
        label: 'Java 자동 배포용 server.properties 예시',
        language: 'properties',
        content: [
          '# Bedrock 용 팩은 Geyser 의 packs/ 폴더 또는 resource-pack-urls 에 따로 등록해야 합니다.',
          'resource-pack=https://<직접 다운로드 URL>/fullbright.zip',
          'resource-pack-sha1=<SHA-1 해시>',
          'require-resource-pack=false',
        ].join('\n'),
      },
      {
        label: 'Bedrock 팩 위치',
        language: 'text',
        content: 'plugins/Geyser-Spigot/packs/<밝기팩>.mcpack  (또는 .zip)',
      },
    ],
    caveats: [
      'Geyser 의 enable-integrated-pack(기본 켜짐)이 true 면 강제 리소스팩(force-resource-packs)이 함께 켜집니다. 강제 상태에서 팩 다운로드를 거절하는 모바일 유저는 접속하지 못할 수 있습니다.',
      'Geyser 의 xbox-achievements-enabled 를 true 로 켜면 Bedrock 유저는 /gamemode·/give 같은 명령어를 입력할 수 없게 됩니다(도전과제 잠금 해제를 위해 Bedrock 이 요구).',
      '이 프리셋은 팩 파일 자체를 자동으로 포함하지 않습니다. 팩 파일은 직접 준비해 위 위치에 넣어 주세요.',
    ],
    links: [{ label: 'Geyser 리소스팩 문서', url: 'https://geysermc.org/wiki/geyser/packs/' }],
  },
  {
    id: 'server-night-vision',
    name: '서버 조명 보조 — 나이트 비전 효과 (리소스팩 없음)',
    category: 'brightness',
    kind: 'server-effect',
    summary:
      '서버가 접속자 모두에게 나이트 비전 상태 효과를 주는 방식입니다. 클라이언트 리소스팩이 필요 없고 실시간으로 켜고 끌 수 있습니다.',
    whatItChanges:
      '서버 명령(/effect)으로 플레이어에게 상태 효과를 겁니다. 클라이언트 파일·리소스팩은 전혀 바뀌지 않습니다.',
    achievement: {
      status: 'kept',
      label: '도전과제 유지',
      reason:
        '서버 명령과 상태 효과는 Bedrock 도전과제를 끄는 조건(행동팩·치트·실험 기능 등)이 아닙니다. 단 xbox-achievements-enabled=true 인 서버에서는 Bedrock 유저가 명령어를 직접 입력할 수 없으므로, 운영자(콘솔·OP Java 계정)가 실행하세요.',
    },
    applyMode: {
      kind: 'realtime',
      label: '실시간 적용 (재시작 불필요)',
      command: '/effect give @a minecraft:night_vision infinite 0 true',
      detail: '콘솔 또는 OP 계정에서 즉시 실행됩니다. 끌 때는 /effect clear @a minecraft:night_vision.',
    },
    honestNote:
      '감마 팩은 클라이언트를 바꾸는 방법이고, 이 프리셋은 서버가 모두에게 나이트 비전을 주는 방법입니다. 모바일(Bedrock) 유저도 Geyser 를 통해 같은 효과를 받습니다. 감마 팩처럼 "불 없이도 낮처럼" 만드는 것은 아니지만, 어두운 곳·물속 시야가 부드럽게 밝아지고 리소스팩이 필요 없습니다.',
    steps: {
      server: [
        '켜기: /effect give @a minecraft:night_vision infinite 0 true',
        '끄기: /effect clear @a minecraft:night_vision',
        '특정 유저만: @a 대신 플레이어 이름을 적습니다.',
      ],
    },
    snippets: [
      {
        label: '콘솔·OP 명령어',
        language: 'command',
        content: '/effect give @a minecraft:night_vision infinite 0 true',
      },
    ],
    caveats: [
      '모든 접속자에게 적용됩니다 — 어두운 분위기를 일부러 원하면 대상(@a)을 바꾸세요.',
      'Bedrock 유저가 직접 명령어를 입력하는 환경에서는 xbox-achievements-enabled=true 일 때 Bedrock 명령 입력이 막힙니다. 서버 콘솔에서 실행하세요.',
    ],
  },
  {
    id: 'engineering-automation',
    name: '공학 · 자동화 — Paper 서버 플러그인 대안 (Create 모드 아님)',
    category: 'engineering',
    kind: 'server-plugin',
    recommended: true,
    summary:
      'Create 같은 대형 Java 모드를 억지로 변환하는 대신, 기계·자동화 기능을 Paper 서버 플러그인으로 얹어 PC와 모바일이 함께 쓰는 프리셋입니다.',
    whatItChanges:
      '서버에 Paper 플러그인 .jar(예: Slimefun4 및 기계·자동화 애드온)를 추가합니다. 클라이언트 모드 로더 없이도 Geyser 를 통해 Bedrock 유저가 같은 서버에서 아이템·기계를 씁니다.',
    achievement: {
      status: 'kept',
      label: '도전과제 유지',
      reason:
        '서버 쪽 Paper 플러그인 + Geyser 방식은 클라이언트에 행동팩·치트를 설치하지 않으므로 Bedrock 도전과제 잠금 조건을 만들지 않습니다. (Xbox 도전과제 잠금 해제를 켜려면 Geyser 의 xbox-achievements-enabled=true, 이 경우 Bedrock 명령 입력은 막힙니다.)',
    },
    applyMode: {
      kind: 'restart',
      label: '서버 재시작 필요',
      command: 'plugins/ 폴더에 .jar 추가 후 서버 재시작',
      detail:
        '새 플러그인 jar 는 서버를 다시 시작해야 로드됩니다. 일부 플러그인은 자체 리로드 명령이 있지만 새 jar 추가는 재시작이 필요합니다.',
    },
    honestNote:
      'Create 같은 대형 Java 모드(.jar)는 Forge/Fabric 모드 로더 위에서 도는 클라이언트+서버 모드입니다. Paper(플러그인) 서버는 모드 로더가 아니라서 그 .jar 를 그대로 올릴 수 없고, 모바일 Bedrock 클라이언트에는 모드 로더 자체가 없어 모드의 화면·아이템을 그대로 띄울 수 없습니다. 현실적인 길은 두 가지입니다. (1) 기계·자동화 기능을 Paper 서버 플러그인으로 구현 — Slimefun4 와 기계·자동화 애드온 같은 서버 사이드 플러그인은 Geyser 를 통해 Bedrock 유저도 사용할 수 있습니다(아이템 텍스처는 리소스팩으로 보완, 일부 기능은 Bedrock 에서 제약). (2) 이 앱에 포함된 변환 경로(ModConverterPlugin · AI 모드 변환기 탭)로 Java 모드를 Paper 브리지 플러그인 + Geyser Extension + Bedrock 애드온 초안으로 변환해 보기 — 자동 변환은 부분 지원이라 결과를 직접 검증해야 합니다. 어느 쪽이든 서버에서 도는 플러그인은 Bedrock 도전과제를 끄지 않습니다.',
    steps: {
      server: [
        '1) Paper 플러그인 .jar(예: Slimefun4 및 원하는 기계 애드온)를 plugins/ 폴더에 넣습니다.',
        '2) 서버를 재시작합니다.',
        '3) Geyser 가 함께 떠 있으면 Bedrock 유저도 같은 서버에서 아이템을 받습니다. 텍스처가 안 보이면 Geyser 의 packs/ 폴더에 Bedrock 용 리소스팩을 추가합니다.',
        '4) 플러그인마다 지원 마인크래프트 버전이 다르므로 내려받기 전에 현재 서버 버전 지원 여부를 확인하세요.',
      ],
      java: ['서버 플러그인이라 Java 클라이언트에 별도 설치가 필요 없습니다.'],
      bedrock: ['Geyser 를 통해 접속하면 추가 설치 없이 서버 아이템을 받습니다.'],
    },
    serverSideAlternative:
      '이미 이 앱에 포함된 변환 경로: 서버 통합 패키지의 ModConverterPlugin-1.0.0.jar 를 plugins/ 에 넣고 재시작한 뒤, /modconvert ai-rebuild <파일명.jar> [provider] [model] [budget] [mode] 로 바꿔 보는 초안을 만들 수 있습니다. PC 에서는 AI 모드 변환기 탭의 안내 명령을 쓰세요.',
    snippets: [
      {
        label: '변환 플러그인 명령 예시 (ModConverterPlugin)',
        language: 'command',
        content: '/modconvert ai-rebuild my-mod.jar auto - auto full',
      },
      {
        label: '플러그인 파일 위치',
        language: 'text',
        content: 'plugins/ModConverterPlugin-1.0.0.jar\nplugins/<기계·자동화 플러그인>.jar\nplugins/Geyser-Spigot.jar',
      },
    ],
    caveats: [
      'Slimefun4 등 제3자 플러그인은 이 패키지에 자동 포함되지 않습니다 — 공식 배포처에서 직접 내려받아 plugins/ 에 넣어야 합니다.',
      'Java 모드를 자동 변환하는 도구(이 앱의 AI 변환기 포함)는 초안을 만들 뿐, 모든 기능이 100% 똑같이 동작한다고 보장하지 않습니다.',
      'Bedrock 월드에 비마켓플레이스 행동팩을 직접 설치하면 그 월드의 도전과제가 꺼집니다 — 서버 플러그인 + Geyser 방식은 이 문제가 없습니다.',
    ],
    links: [
      { label: 'Slimefun4 (GitHub)', url: 'https://github.com/Slimefun/Slimefun4' },
      { label: 'Geyser 리소스팩 문서', url: 'https://geysermc.org/wiki/geyser/packs/' },
    ],
  },
  {
    id: 'ui-optimization-base',
    name: 'UI · 최적화 기본 추천 팩 (GeyserOptionalPack + 기본 성능 설정)',
    category: 'ui',
    kind: 'client-resource-pack',
    recommended: true,
    summary:
      'GeyserMC 공식 선택 팩(GeyserOptionalPack)으로 모바일 표시를 다듬고, 서버는 시야 거리·Chunky·spark 같은 기본 최적화로 가볍게 시작하는 프리셋입니다.',
    whatItChanges:
      'GeyserOptionalPack: Bedrock 쪽 표시용 리소스팩(쿨다운 표시 보조, 커스텀 아이템/블록 텍스처 보조 등). 서버 설정: view-distance / simulation-distance, 청크 사전 생성(Chunky), 병목 진단(spark).',
    achievement: {
      status: 'kept',
      label: '도전과제 유지',
      reason:
        'GeyserOptionalPack 은 Bedrock 리소스팩이며, 시야 거리·서버 플러그인 설정은 클라이언트 도전과제를 끄지 않습니다.',
    },
    applyMode: {
      kind: 'restart',
      label: '서버 재시작 필요',
      command: 'packs/ 팩 추가·view-distance 변경 후 재시작',
      detail:
        '시야 거리(server.properties)와 새 플러그인 jar(Chunky·spark)는 재시작이 필요합니다. 반면 날씨·시간·게임룰·난이도 같은 운영 명령은 실시간으로 바뀝니다.',
    },
    honestNote:
      'GeyserOptionalPack 은 GeyserMC 가 공식 배포하는 Bedrock 리소스팩입니다. Geyser 설정의 resource-pack-urls 에 공식 URL을 넣거나 packs/ 폴더에 넣으면 Geyser 가 접속 시 자동으로 내려줍니다. Geyser 는 기본적으로 enable-integrated-pack 이 켜져 있어 강제 리소스팩(force-resource-packs)이 함께 켜집니다. 팩은 접속(로그인) 시에만 배달되므로, 재시작 뒤 새로 접속하는 Bedrock 유저부터 적용됩니다.',
    steps: {
      server: [
        '1) Geyser 설정에 GeyserOptionalPack 을 등록하거나 packs/ 폴더에 넣습니다. (아래 스니펫 참고)',
        '2) view-distance / simulation-distance 를 낮추면 모바일 랙이 줄어듭니다 — server.properties 저장 후 재시작.',
        '3) Chunky·spark 를 포함했다면 첫 실행에서 /chunky start 로 청크 사전 생성을 시작합니다.',
      ],
      bedrock: ['서버에 새로 접속할 때 팩을 자동으로 내려받습니다.'],
    },
    snippets: [
      {
        label: 'Geyser 설정 예시 (resource-pack-urls)',
        language: 'yaml',
        content: [
          'gameplay:',
          '  # Bedrock 접속 시 GeyserMC 공식 선택 팩을 자동 전송',
          'advanced:',
          '  resource-pack-urls:',
          `    - "${GEYSER_OPTIONAL_PACK_URL}"`,
        ].join('\n'),
      },
      {
        label: '최적화 명령어 (설치 후 실시간)',
        language: 'command',
        content: ['/chunky start', '/spark profiler start'].join('\n'),
      },
    ],
    caveats: [
      'GeyserOptionalPack 은 Bedrock 용 팩입니다. Java 유저에게도 같은 화면을 주려면 Java 용 리소스팩을 따로 배포해야 합니다.',
      '강제 리소스팩(force-resource-packs / enable-integrated-pack)이 켜져 있으면 팩 다운로드를 거부하는 모바일 유저는 접속할 수 없습니다.',
      '이 프리셋은 팩 파일·플러그인 jar 자체를 번들에 자동 주입하지 않습니다. 위 스니펫과 설정을 적용해 주세요.',
    ],
    links: [
      { label: 'Geyser 리소스팩 문서', url: 'https://geysermc.org/wiki/geyser/packs/' },
      { label: 'GeyserOptionalPack 공식 다운로드', url: GEYSER_OPTIONAL_PACK_URL },
    ],
  },
];

export const DEFAULT_PACK_PRESET_MAP: Record<string, DefaultPackPreset> = Object.fromEntries(
  DEFAULT_PACK_PRESETS.map((preset) => [preset.id, preset])
);

export function getDefaultPackPreset(id: string): DefaultPackPreset | undefined {
  return DEFAULT_PACK_PRESET_MAP[id];
}

export function isKnownPresetId(id: unknown): id is string {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(DEFAULT_PACK_PRESET_MAP, id);
}

/** 프리셋 카드/패널에서 함께 보여 주는 자주 묻는 질문 (사용자 질문 2·3번에 대한 솔직한 답) */
export const PRESET_FAQ: Array<{ id: string; question: string; answer: string }> = [
  {
    id: 'bedrock-achievements',
    question: '모바일(Bedrock)은 리소스팩을 끼우면 달성 과제가 안 되나요?',
    answer:
      '순수 리소스팩(텍스처·UI·라이트맵)은 Bedrock 도전과제를 끄지 않습니다. 도전과제가 꺼지는 조건은 비마켓플레이스 행동팩, 치트, 실험 기능, 크리에이티브·플랫 월드, 데모/월드 템플릿 등입니다. 다만 Geyser 로 접속한 Bedrock 유저가 Xbox 도전과제를 받으려면 Geyser 설정의 xbox-achievements-enabled 를 true 로 켜야 하고, 그러면 Bedrock 유저는 /gamemode·/give 같은 명령어를 입력할 수 없게 됩니다. 또 Geyser 를 거치면 서버가 보내야 하는 특정 패킷 문제로 일부 도전과제는 잠금 해제가 안 될 수 있습니다(Geyser 에 알려진 제약).',
  },
  {
    id: 'where-to-apply',
    question: 'Java 에서 직접 적용·플러그인으로 적용·서버 차원 조정이 각각 되나요?',
    answer:
      'Java 는 세 가지 모두 됩니다. (1) 클라이언트에 직접 설치, (2) 서버가 server.properties 의 resource-pack= 로 자동 배포(재시작 필요, 접속 시 적용), (3) 플러그인으로 배포·관리. 리소스팩 없이 서버 차원에서 조정하는 것은 명령·게임룰(/effect 나이트비전, /gamerule, /weather, /time 등)로 실시간 가능합니다. Bedrock 은 다릅니다 — Geyser 는 Java 리소스팩을 Bedrock 용으로 자동 변환하지 않으므로, Bedrock 용 팩(.mcpack/.zip)을 Geyser 의 packs/ 폴더나 resource-pack-urls 에 따로 넣어야 하며, 팩은 접속(로그인) 시에만 배달됩니다.',
  },
  {
    id: 'realtime-limits',
    question: '서버 기능과 리소스팩을 실시간으로 바꿀 수 있나요?',
    answer:
      '되는 것: 난이도(/difficulty), 기본 게임모드(/defaultgamemode), 날씨(/weather), 시간(/time), 게임룰(/gamerule), 화이트리스트(/whitelist), 추방·OP(/ban, /op), 나이트비전 효과(/effect), /save-all 같은 운영 명령, 이미 설치된 플러그인의 자체 리로드(예: /viaversion reload), Geyser 는 /geyser reload(단, 전원 접속 해제). 안 되는 것: server.properties 값(이름·MOTD·포트·최대 인원·시야 거리·online-mode 등), 새 플러그인 jar 추가, Floodgate 설정, 리소스팩 추가·교체는 서버 재시작이 필요합니다. /reload 는 데이터팩·함수만 다시 읽고 이 설정들은 바꾸지 않습니다.',
  },
];
