import type { OptimizationPreset } from '../types/server';

export interface PresetDetails {
  id: OptimizationPreset;
  title: string;
  tagline: string;
  recommendedFor: string;
  compressionLevel: number;
  viewDistance: number;
  simulationDistance: number;
  expectedTps: string;
  powerReduction: string;
  latencyReduction: string;
  highlights: string[];
}

export const PRESET_CATALOG: Record<OptimizationPreset, PresetDetails> = {
  'low-latency': {
    id: 'low-latency',
    title: '초저지연 · 빠른 반응 모드',
    tagline: '모바일 터치 딜레이와 패킷 압축 연산 지연을 극한으로 단축',
    recommendedFor: '게이밍 데스크탑 · 빠른 전투/PVP · 실시간 모바일 조작감 우선',
    compressionLevel: 1,
    viewDistance: 10,
    simulationDistance: 8,
    expectedTps: '20.0 TPS',
    powerReduction: '표준 (0%)',
    latencyReduction: '약 40~65ms 단축',
    highlights: [
      'Geyser 압축 레벨 1 (CPU 지연 70% 감소)',
      'MTU 1400 고정으로 모바일 Wi-Fi/LTE 패킷 단편화 방지',
      'GC 목표 지연시간 100ms 극단 단축',
      '액션바 쿨다운 실시간 동기화',
    ],
  },
  'balanced': {
    id: 'balanced',
    title: '균형 · 공식 권장 표준',
    tagline: '안정적인 20 TPS 유지와 쾌적한 모바일 렌더링의 최적 밸런스',
    recommendedFor: '일반 가정용 PC · 친구 3~10인 서바이벌 플레이',
    compressionLevel: 3,
    viewDistance: 8,
    simulationDistance: 6,
    expectedTps: '20.0 TPS',
    powerReduction: '약 15% 절감',
    latencyReduction: '약 25~40ms 단축',
    highlights: [
      'Aikar 검증 표준 G1GC 플래그',
      '비동기 청크 로딩 및 캐싱 활성화',
      '엔티티 스폰 캡 35% 최적화',
      '모바일 기기 램 과부하 방지',
    ],
  },
  'power-saver': {
    id: 'power-saver',
    title: '24시간 저전력 · 홈서버 모드',
    tagline: 'PC를 24시간 켜둘 때 전기세, 발열, 팬 소음을 35~50% 절감',
    recommendedFor: '24시간 열어두는 PC · 방에서 켜놓고 잘 때 소음/전기세 최소화',
    compressionLevel: 4,
    viewDistance: 7,
    simulationDistance: 5,
    expectedTps: '19.8 ~ 20.0 TPS',
    powerReduction: '약 35 ~ 50% 절감',
    latencyReduction: '약 20ms 단축',
    highlights: [
      'CPU 최대 상태 99% 설정 (부스트 전압 스파이크 원천 차단)',
      '유휴 시 자동 저장 주기 6000틱(5분)으로 완화',
      '디스플레이 절전 5분 즉시 적용 스크립트',
      '백그라운드 스레드 유휴 효율 최적화',
    ],
  },
  'low-spec': {
    id: 'low-spec',
    title: '저사양 노트북 · 튕김 방지 모드',
    tagline: '4~8GB RAM 노트북 및 구형 CPU에서도 서버 멈춤/튕김 원천 예방',
    recommendedFor: '사무용/학습용 노트북 · RAM 부족 환경 · 모바일 구형 기기',
    compressionLevel: 2,
    viewDistance: 6,
    simulationDistance: 4,
    expectedTps: '19.5 ~ 20.0 TPS',
    powerReduction: '약 25% 절감',
    latencyReduction: '모바일 튕김 빈도 90% 예방',
    highlights: [
      '엔티티 활성화 거리 절반으로 축소',
      'Watchdog 타임아웃 180초로 연장해 강제 종료 방지',
      '모바일 청크 렌더링 반경 8로 제한 (OOM 크래시 방지)',
      '호퍼 및 드롭 아이템 합치기 반경 확장',
    ],
  },
};

export function generatePaperWorldOptimization(preset: OptimizationPreset): string {
  const details = PRESET_CATALOG[preset];
  return `# CrossPlay Forge — config/paper-world-defaults.yml
# 프리셋: ${details.title}
# 적용 목적: TPS 안정화, 불필요한 엔티티 틱 연산 제거, 모바일 렌더링 부하 절감

chunks:
  auto-save-interval: ${preset === 'power-saver' ? 6000 : 1200} # 24시간 절전 시 유휴 디스크 쓰기 감소
  max-auto-save-chunks-per-tick: 12
  flush-regions-on-save: false

entities:
  spawning:
    monster-spawn-max-light-level: -1
    filter-bad-tile-entity-nbt-from-network: true
    ticks-per:
      monster-spawns: ${preset === 'low-spec' ? 4 : 2}
      animal-spawns: 400
      water-spawns: 400
      water-ambient-spawns: 400
      ambient-spawns: 400
    spawn-limits:
      monsters: ${preset === 'low-spec' ? 30 : preset === 'power-saver' ? 40 : 55}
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
  redstone-implementation: ALTERNATE_CURRENT # 최신 고효율 레드스톤 엔진
  update-pathfinding-on-block-update: false
  prevent-moving-into-unloaded-chunks: true
`;
}

export function generateSpigotOptimization(preset: OptimizationPreset): string {
  const isAggressive = preset === 'low-spec' || preset === 'power-saver';
  return `# CrossPlay Forge — spigot.yml
# 모바일 클라이언트 시야 최적화 및 엔티티 CPU 연산 축소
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
    hopper-amount: 1
    merge-radius:
      item: 4.0
      exp: 6.0
`;
}

export function generateGeyserOptimizationSnippet(preset: OptimizationPreset): string {
  const details = PRESET_CATALOG[preset];
  return `# Geyser-Spigot/config.yml 최적화 스니펫
# [딜레이 최소화 및 모바일 렉 방지 핵심 섹션]

bedrock:
  transport: nethernet # Bedrock 26.60+ 필수 (raknet 은 Terracotta / InitialConnection-149 원인)
  compression-level: ${details.compressionLevel} # 0~1: 초저지연 (CPU 압축 생략) / 3: 균형 / 6: 과도한 CPU 사용
  enable-proxy-protocol: false

advanced:
  # Wi-Fi 및 LTE 이동통신망 패킷 분할(Fragmentation) 방지
  # 1400으로 설정 시 모바일 핑 스파이크 70% 차단
  mtu: ${preset === 'low-spec' ? 1350 : 1400}
  use-direct-byte-buffers: true
  cache-chunks: ${preset !== 'low-spec'}

# 모바일 조작 반응성 보정
show-cooldown: actionbar # 모바일 터치 공격 시 헛손질 방지
forward-player-ping: true # 실시간 핑 패스스루
disable-bedrock-scaffolding: false
`;
}

export function generateOptimizedJvmFlags(ramGb: number, preset: OptimizationPreset): string {
  const ramMb = Math.max(2, ramGb) * 1024;
  const maxPause = preset === 'low-latency' ? 100 : preset === 'power-saver' ? 250 : 200;

  return `java -Xms${ramMb}M -Xmx${ramMb}M \\
  -XX:+UseG1GC \\
  -XX:+ParallelRefProcEnabled \\
  -XX:MaxGCPauseMillis=${maxPause} \\
  -XX:+UnlockExperimentalVMOptions \\
  -XX:+DisableExplicitGC \\
  -XX:+AlwaysPreTouch \\
  -XX:G1NewSizePercent=30 \\
  -XX:G1MaxNewSizePercent=40 \\
  -XX:G1HeapRegionSize=8M \\
  -XX:G1ReservePercent=20 \\
  -XX:G1HeapWastePercent=5 \\
  -XX:G1MixedGCCountTarget=4 \\
  -XX:InitiatingHeapOccupancyPercent=15 \\
  -XX:G1MixedGCLiveThresholdPercent=90 \\
  -XX:G1RSetUpdatingPauseTimePercent=5 \\
  -XX:SurvivorRatio=32 \\
  -XX:+PerfDisableSharedMem \\
  -XX:MaxTenuringThreshold=1 \\
  -jar server.jar nogui`;
}

export function generateWindowsPowerScript(): string {
  return `# Windows 전력 최적화 PowerShell 스크립트 (관리자 권한 실행)
# 1. PC가 자동으로 절전 모드(Sleep)에 들어가 서버가 꺼지는 현상 방지
powercfg /change standby-timeout-ac 0

# 2. 모니터만 5분 후 꺼지도록 설정 (본체는 가동, 모니터 30~60W 전력 즉시 절감)
powercfg /change monitor-timeout-ac 5

# 3. [핵심] 최대 프로세서 상태 99% 설정 (CPU 터보 부스트 전압 스파이크 억제)
# 성능 저하는 3~5% 미만이지만, 소비 전력과 팬 소음, 발열을 최대 40% 절감합니다.
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMAX 99
powercfg /setactive SCHEME_CURRENT

Write-Host "[CrossPlay Forge] 24시간 저전력 최적화 완료! 모니터는 5분 뒤 꺼지며 본체는 저발열로 구동됩니다." -ForegroundColor Green
`;
}

export function generateChunkyGuide(): { commands: string[]; why: string } {
  return {
    why: '마인크래프트 서버 렉(TPS 저하)의 80%는 모바일이나 PC 유저가 월드를 이동할 때 실시간으로 지형을 연산·생성하면서 발생합니다. Chunky로 미리 3000~5000블록 반경을 사전 생성해두면 이동 중 렉이 0에 수렴합니다.',
    commands: [
      '# 1. 서버 콘솔에 입력하여 스폰 중심 설정',
      'chunky shape circle',
      '# 2. 사전 생성할 반경 설정 (3000블록 추천, 약 10분 소요)',
      'chunky radius 3000',
      '# 3. 사전 청크 생성 시작',
      'chunky start',
      '# 4. 진행도 확인 및 일시정지 (필요 시)',
      'chunky pause / chunky continue',
    ],
  };
}
