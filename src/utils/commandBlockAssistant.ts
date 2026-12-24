/**
 * commandBlockAssistant.ts — 자연어 → 마인크래프트 Java(1.20.5+ / 1.21.x) 커맨드 블록 명령어 변환 엔진
 *
 * - 순수 TypeScript · 외부 의존성 0 (브라우저·Node 어디서나 동작)
 * - 내장 규칙 엔진:
 *     상태 효과 39종(레벨/로마숫자 → amplifier = level - 1, 초/분/시간/무한, 파티클 숨김),
 *     대상(@a/@p/@r/@e/@s · Floodgate `.닉네임`), kill 반경(distance=..N), summon, give,
 *     time, weather, gamemode, difficulty, tp, title/actionbar, say, op/deop,
 *     command_block 지급, gamerule(채팅/커맨드 알림 끄기) 등
 * - 선택형 AI API(OpenAI 호환 / Gemini / Anthropic) 호출 도우미 — 미연결·오류 시 호출부에서 규칙 엔진 폴백
 * - AI 미연결 + 규칙 엔진 미인식 시 Google 검색 직링크 + 붙여넣은 텍스트에서 커맨드 안전 추출
 *   (개행·세미콜론·널바이트 인젝션 제거, 위험 명령 `stop`/`ban`/필터 없는 `kill @e` 경고)
 * - `command_block_enabled` localStorage ON/OFF 저장 키
 *
 * ⚠️ 이 파일은 "순수 유틸"이므로 aiControlStore 를 import 하지 않는다.
 *    컴포넌트(CommandBlockGeneratorCard)가 aiControlStore 상태를 AiCommandConfig 로 바꿔 넘긴다.
 */

// ---------------------------------------------------------------------------
// 상수 · 저장 키
// ---------------------------------------------------------------------------

/** 커맨드 블록 자동 생성기 ON/OFF 를 저장하는 localStorage 키 */
export const COMMAND_BLOCK_ENABLED_KEY = 'command_block_enabled';

/** localStorage 를 쓸 수 없을 때(SSR·프라이빗 모드) 기본값 */
export const DEFAULT_COMMAND_BLOCK_ENABLED = true;

export type CommandCategory =
  | 'effect'
  | 'kill'
  | 'summon'
  | 'give'
  | 'time'
  | 'weather'
  | 'gamemode'
  | 'difficulty'
  | 'tp'
  | 'title'
  | 'say'
  | 'op'
  | 'gamerule';

export type SafetyLevel = 'safe' | 'caution' | 'danger';

export interface SafetyAnalysis {
  level: SafetyLevel;
  reasons: string[];
}

export interface CommandSuggestion {
  /** 슬래시 없는 명령어 (커맨드 블록·콘솔 공용) */
  command: string;
  /** 슬래시 포함 명령어 (인게임 채팅·복사용) */
  slashCommand: string;
  category: CommandCategory;
  /** 1줄 한국어 설명 */
  explanation: string;
  warnings: string[];
}

export interface AssistResult {
  ok: boolean;
  /** 규칙 엔진이 요청을 인식했는지 */
  matched: boolean;
  query: string;
  /** 슬래시 없는 명령어 목록 */
  commands: string[];
  suggestions: CommandSuggestion[];
  /** 사용자에게 알려 줄 팁 (예: Floodgate `.` 접두사) */
  notes: string[];
  /** 위험·주의 경고 */
  warnings: string[];
  /** 미인식 시 가능한 입력 예시 */
  hints: string[];
  /** 항상 생성되는 Google 검색 직링크 */
  googleUrl: string;
  /** 매칭된 규칙 요약 (디버그·테스트용) */
  rules: string[];
}

export interface ExtractedCandidate {
  /** 슬래시 없는 정제된 명령어 */
  command: string;
  /** 슬래시 포함 명령어 */
  slashCommand: string;
  /** 원문 1-based 줄 번호 */
  line: number;
  source: 'slash' | 'keyword';
  risk: SafetyLevel;
  warnings: string[];
  /** 개행·세미콜론·널바이트 등 인젝션 문자를 잘라냈는지 */
  sanitized: boolean;
  /** 잘라낸 문자 종류 */
  removed: string[];
}

const MAX_COMMANDS = 12;
const MAX_EXTRACT_CANDIDATES = 25;
const DEFAULT_DURATION_SEC = 30;

// ---------------------------------------------------------------------------
// localStorage ON/OFF 저장 (command_block_enabled)
// ---------------------------------------------------------------------------

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // 접근 불가(프라이빗 모드 등)
  }
  return null;
}

/** `command_block_enabled` 값을 읽는다. 저장값이 없거나 오류면 기본값(true) */
export function loadCommandBlockEnabled(storage: StorageLike | null = getDefaultStorage()): boolean {
  try {
    if (!storage) return DEFAULT_COMMAND_BLOCK_ENABLED;
    const raw = storage.getItem(COMMAND_BLOCK_ENABLED_KEY);
    if (raw === null || raw === undefined) return DEFAULT_COMMAND_BLOCK_ENABLED;
    const v = String(raw).trim().toLowerCase();
    if (['false', '0', 'off', 'no', '꺼짐'].includes(v)) return false;
    if (['true', '1', 'on', 'yes', '켜짐'].includes(v)) return true;
    return DEFAULT_COMMAND_BLOCK_ENABLED;
  } catch {
    return DEFAULT_COMMAND_BLOCK_ENABLED;
  }
}

/** `command_block_enabled` 값을 저장한다. 성공 여부를 돌려준다. */
export function saveCommandBlockEnabled(enabled: boolean, storage: StorageLike | null = getDefaultStorage()): boolean {
  try {
    if (!storage) return false;
    storage.setItem(COMMAND_BLOCK_ENABLED_KEY, enabled ? 'true' : 'false');
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// 텍스트 정제 · 인젝션 제거
// ---------------------------------------------------------------------------

/** 제어문자(CR/LF/NUL/탭 등)와 제로폭 문자 제거 + 공백 정리 */
export function sanitizeText(raw: string): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 명령어 한 줄에서 개행·세미콜론·널바이트를 잘라낸다 */
export function stripInjection(raw: string): { text: string; removed: string[] } {
  const removed: string[] = [];
  let out = String(raw ?? '');
  const rec = (m: string) => {
    if (!removed.includes(m)) removed.push(m);
  };
  out = out.replace(/\u0000/g, () => {
    rec('널바이트');
    return '\u0000';
  });
  out = out.replace(/\r/g, () => {
    rec('CR');
    return '\r';
  });
  out = out.replace(/\n/g, () => {
    rec('LF(개행)');
    return '\n';
  });
  out = out.replace(/;/g, () => {
    rec('세미콜론');
    return ';';
  });
  const cutAt = out.search(/[\u0000\r\n;]/);
  if (cutAt >= 0) out = out.slice(0, cutAt);
  return { text: out.trim(), removed };
}

// ---------------------------------------------------------------------------
// 데이터: 상태 효과 39종
// ---------------------------------------------------------------------------

interface EffectDef {
  id: string;
  ko: string;
  aliases: string[];
}

export const EFFECTS: EffectDef[] = [
  { id: 'speed', ko: '신속', aliases: ['신속', '속도', '빠르게', '빨라지게', 'speed'] },
  { id: 'slowness', ko: '구속', aliases: ['구속', '느려짐', '느려지게', '느리게', 'slowness'] },
  { id: 'haste', ko: '성급함', aliases: ['성급함', '채굴 속도', '채굴속도', 'haste'] },
  { id: 'mining_fatigue', ko: '채굴 피로', aliases: ['채굴 피로', '채굴피로', 'mining fatigue'] },
  { id: 'strength', ko: '힘', aliases: ['힘', '공격력', 'strength'] },
  {
    id: 'instant_health',
    ko: '즉시 회복',
    aliases: ['즉시 회복', '즉시회복', '체력 회복', '체력회복', '체력 전체 회복', '회복', '힐', '치유', 'instant health', 'heal'],
  },
  { id: 'instant_damage', ko: '즉시 피해', aliases: ['즉시 피해', '즉시피해', '즉시 데미지', 'instant damage'] },
  { id: 'jump_boost', ko: '점프 강화', aliases: ['점프 강화', '점프강화', '점프', 'jump boost'] },
  { id: 'nausea', ko: '멀미', aliases: ['멀미', '어지러움', 'nausea'] },
  { id: 'regeneration', ko: '재생', aliases: ['재생', '리제네레이션', 'regen', 'regeneration'] },
  { id: 'resistance', ko: '저항', aliases: ['저항력', '저항', 'resistance'] },
  {
    id: 'fire_resistance',
    ko: '화염 저항',
    aliases: ['화염 저항', '화염저항', '불 저항', '불저항', '화염 내성', 'fire resistance'],
  },
  {
    id: 'water_breathing',
    ko: '수중 호흡',
    aliases: ['수중 호흡', '수중호흡', '물속 호흡', '물 호흡', 'water breathing'],
  },
  { id: 'invisibility', ko: '투명화', aliases: ['투명화', '투명', '은신', 'invisibility'] },
  { id: 'blindness', ko: '실명', aliases: ['실명', '눈멂', 'blindness'] },
  { id: 'night_vision', ko: '야간 투시', aliases: ['야간 투시', '야간투시', '나이트 비전', 'night vision'] },
  { id: 'hunger', ko: '굶주림', aliases: ['굶주림', '허기', '배고픔', 'hunger'] },
  { id: 'weakness', ko: '나약함', aliases: ['나약함', '약화', 'weakness'] },
  { id: 'poison', ko: '독', aliases: ['중독', '독', 'poison'] },
  { id: 'wither', ko: '시듦', aliases: ['시듦', '위더', 'wither'] },
  { id: 'health_boost', ko: '체력 증가', aliases: ['체력 증가', '체력증가', '최대 체력', 'health boost'] },
  { id: 'absorption', ko: '흡수', aliases: ['흡수', 'absorption'] },
  { id: 'saturation', ko: '포화', aliases: ['포화', 'saturation'] },
  { id: 'glowing', ko: '발광', aliases: ['발광', '빛남', 'glowing'] },
  { id: 'levitation', ko: '공중 부양', aliases: ['공중 부양', '공중부양', '부양', 'levitation'] },
  { id: 'luck', ko: '행운', aliases: ['행운', 'luck'] },
  { id: 'unluck', ko: '불운', aliases: ['불운', 'unluck'] },
  { id: 'slow_falling', ko: '천천히 낙하', aliases: ['천천히 낙하', '천천히낙하', '낙하산', 'slow falling'] },
  { id: 'conduit_power', ko: '전달체의 힘', aliases: ['전달체의 힘', '전달체', 'conduit power'] },
  { id: 'dolphins_grace', ko: '돌고래의 우아함', aliases: ['돌고래의 우아함', '돌고래', 'dolphins grace'] },
  { id: 'bad_omen', ko: '흉조', aliases: ['흉조', 'bad omen'] },
  {
    id: 'hero_of_the_village',
    ko: '마을의 영웅',
    aliases: ['마을의 영웅', '마을의영웅', 'hero of the village'],
  },
  { id: 'darkness', ko: '어둠', aliases: ['어둠', '암흑', 'darkness'] },
  { id: 'trial_omen', ko: '시련의 징조', aliases: ['시련의 징조', 'trial omen'] },
  { id: 'raid_omen', ko: '습격의 징조', aliases: ['습격의 징조', 'raid omen'] },
  { id: 'wind_charged', ko: '바람 충전', aliases: ['바람 충전', 'wind charged'] },
  { id: 'weaving', ko: '직조', aliases: ['직조', 'weaving'] },
  { id: 'oozing', ko: '스며듦', aliases: ['스며듦', 'oozing'] },
  { id: 'infested', ko: '감염', aliases: ['감염', 'infested'] },
];

// ---------------------------------------------------------------------------
// 데이터: 엔티티 · 아이템
// ---------------------------------------------------------------------------

interface EntityDef {
  id: string;
  ko: string;
  aliases: string[];
}

export const ENTITIES: EntityDef[] = [
  { id: 'zombie_villager', ko: '좀비 주민', aliases: ['좀비 주민', '좀비주민', '주민 좀비', 'zombie villager'] },
  {
    id: 'zombified_piglin',
    ko: '좀비화 피글린',
    aliases: ['좀비화 피글린', '좀비 피글린', '좀비피글린', 'zombified piglin'],
  },
  { id: 'wither_skeleton', ko: '위더 스켈레톤', aliases: ['위더 스켈레톤', 'wither skeleton'] },
  { id: 'ender_dragon', ko: '엔더 드래곤', aliases: ['엔더 드래곤', '엔더드래곤', 'ender dragon'] },
  { id: 'wandering_trader', ko: '떠돌이 상인', aliases: ['떠돌이 상인', '방랑 상인', 'wandering trader'] },
  { id: 'elder_guardian', ko: '엘더 가디언', aliases: ['엘더 가디언', 'elder guardian'] },
  { id: 'cave_spider', ko: '동굴 거미', aliases: ['동굴 거미', 'cave spider'] },
  { id: 'iron_golem', ko: '철 골렘', aliases: ['철 골렘', '아이언 골렘', 'iron golem'] },
  { id: 'snow_golem', ko: '눈 골렘', aliases: ['눈 골렘', 'snow golem'] },
  { id: 'magma_cube', ko: '마그마 큐브', aliases: ['마그마 큐브', 'magma cube'] },
  { id: 'polar_bear', ko: '북극곰', aliases: ['북극곰', 'polar bear'] },
  { id: 'lightning_bolt', ko: '번개', aliases: ['번개', 'lightning bolt'] },
  { id: 'zombie', ko: '좀비', aliases: ['좀비', 'zombie'] },
  { id: 'skeleton', ko: '스켈레톤', aliases: ['스켈레톤', '해골', 'skeleton'] },
  { id: 'creeper', ko: '크리퍼', aliases: ['크리퍼', 'creeper'] },
  { id: 'spider', ko: '거미', aliases: ['거미', 'spider'] },
  { id: 'enderman', ko: '엔더맨', aliases: ['엔더맨', 'enderman'] },
  { id: 'villager', ko: '주민', aliases: ['주민', 'villager'] },
  { id: 'piglin', ko: '피글린', aliases: ['피글린', 'piglin'] },
  { id: 'hoglin', ko: '호글린', aliases: ['호글린', 'hoglin'] },
  { id: 'wither', ko: '위더', aliases: ['위더', 'wither'] },
  { id: 'slime', ko: '슬라임', aliases: ['슬라임', 'slime'] },
  { id: 'blaze', ko: '블레이즈', aliases: ['블레이즈', 'blaze'] },
  { id: 'ghast', ko: '가스트', aliases: ['가스트', 'ghast'] },
  { id: 'guardian', ko: '가디언', aliases: ['가디언', 'guardian'] },
  { id: 'shulker', ko: '셜커', aliases: ['셜커', 'shulker'] },
  { id: 'phantom', ko: '팬텀', aliases: ['팬텀', 'phantom'] },
  { id: 'witch', ko: '마녀', aliases: ['마녀', 'witch'] },
  { id: 'pillager', ko: '약탈자', aliases: ['약탈자', 'pillager'] },
  { id: 'ravager', ko: '라바저', aliases: ['라바저', 'ravager'] },
  { id: 'vindicator', ko: '변명자', aliases: ['변명자', 'vindicator'] },
  { id: 'evoker', ko: '소환사', aliases: ['소환사', 'evoker'] },
  { id: 'axolotl', ko: '아홀로틀', aliases: ['아홀로틀', 'axolotl'] },
  { id: 'allay', ko: '앨레이', aliases: ['앨레이', 'allay'] },
  { id: 'armadillo', ko: '아르마딜로', aliases: ['아르마딜로', 'armadillo'] },
  { id: 'breeze', ko: '브리즈', aliases: ['브리즈', 'breeze'] },
  { id: 'bogged', ko: '늪 해골', aliases: ['늪 해골', 'bogged'] },
  { id: 'frog', ko: '개구리', aliases: ['개구리', 'frog'] },
  { id: 'camel', ko: '낙타', aliases: ['낙타', 'camel'] },
  { id: 'panda', ko: '판다', aliases: ['판다', 'panda'] },
  { id: 'dolphin', ko: '돌고래', aliases: ['돌고래', 'dolphin'] },
  { id: 'squid', ko: '오징어', aliases: ['오징어', 'squid'] },
  { id: 'donkey', ko: '당나귀', aliases: ['당나귀', 'donkey'] },
  { id: 'cat', ko: '고양이', aliases: ['고양이', 'cat'] },
  { id: 'wolf', ko: '늑대', aliases: ['늑대', 'wolf'] },
  { id: 'fox', ko: '여우', aliases: ['여우', 'fox'] },
  { id: 'bee', ko: '벌', aliases: ['벌', 'bee'] },
  { id: 'horse', ko: '말', aliases: ['말', 'horse'] },
  { id: 'sheep', ko: '양', aliases: ['양', 'sheep'] },
  { id: 'chicken', ko: '닭', aliases: ['닭', 'chicken'] },
  { id: 'cow', ko: '소', aliases: ['소', 'cow'] },
  { id: 'pig', ko: '돼지', aliases: ['돼지', 'pig'] },
  { id: 'item', ko: '아이템', aliases: ['아이템', '드롭 아이템', 'item'] },
  { id: 'tnt', ko: 'TNT', aliases: ['tnt', '티엔티'] },
];

interface ItemDef {
  id: string;
  ko: string;
  aliases: string[];
}

export const ITEMS: ItemDef[] = [
  { id: 'diamond_sword', ko: '다이아몬드 검', aliases: ['다이아몬드 검', '다이아 검', 'diamond sword'] },
  { id: 'diamond_pickaxe', ko: '다이아몬드 곡괭이', aliases: ['다이아몬드 곡괭이', '다이아 곡괭이', 'diamond pickaxe'] },
  { id: 'diamond_axe', ko: '다이아몬드 도끼', aliases: ['다이아몬드 도끼', 'diamond axe'] },
  { id: 'diamond_shovel', ko: '다이아몬드 삽', aliases: ['다이아몬드 삽', 'diamond shovel'] },
  { id: 'diamond_helmet', ko: '다이아몬드 투구', aliases: ['다이아몬드 투구', '다이아몬드 헬멧', 'diamond helmet'] },
  { id: 'diamond_chestplate', ko: '다이아몬드 흉갑', aliases: ['다이아몬드 흉갑', '다이아몬드 갑옷', 'diamond chestplate'] },
  { id: 'diamond_leggings', ko: '다이아몬드 레깅스', aliases: ['다이아몬드 레깅스', '다이아몬드 바지', 'diamond leggings'] },
  { id: 'diamond_boots', ko: '다이아몬드 부츠', aliases: ['다이아몬드 부츠', '다이아몬드 신발', 'diamond boots'] },
  { id: 'netherite_sword', ko: '네더라이트 검', aliases: ['네더라이트 검', 'netherite sword'] },
  { id: 'netherite_chestplate', ko: '네더라이트 흉갑', aliases: ['네더라이트 흉갑', 'netherite chestplate'] },
  { id: 'netherite_ingot', ko: '네더라이트 주괴', aliases: ['네더라이트 주괴', '네더라이트', 'netherite ingot'] },
  { id: 'enchanted_golden_apple', ko: '마법이 부여된 황금 사과', aliases: ['마법이 부여된 황금 사과', '인챈트 황금 사과', 'enchanted golden apple'] },
  { id: 'command_block', ko: '커맨드 블록', aliases: ['커맨드 블록', '커맨드블록', 'command block', 'command_block'] },
  { id: 'diamond_block', ko: '다이아몬드 블록', aliases: ['다이아몬드 블록', 'diamond block'] },
  { id: 'emerald_block', ko: '에메랄드 블록', aliases: ['에메랄드 블록', 'emerald block'] },
  { id: 'golden_apple', ko: '황금 사과', aliases: ['황금 사과', '황금사과', '골든 애플', 'golden apple'] },
  { id: 'totem_of_undying', ko: '불사의 토템', aliases: ['불사의 토템', '토템', 'totem of undying'] },
  { id: 'experience_bottle', ko: '경험치 병', aliases: ['경험치 병', '경험치병', 'experience bottle'] },
  { id: 'cooked_beef', ko: '스테이크', aliases: ['스테이크', '익힌 소고기', 'cooked beef'] },
  { id: 'ender_pearl', ko: '엔더 진주', aliases: ['엔더 진주', '엔더 펄', 'ender pearl'] },
  { id: 'blaze_rod', ko: '블레이즈 막대', aliases: ['블레이즈 막대', 'blaze rod'] },
  { id: 'water_bucket', ko: '물 양동이', aliases: ['물 양동이', 'water bucket'] },
  { id: 'lava_bucket', ko: '용암 양동이', aliases: ['용암 양동이', 'lava bucket'] },
  { id: 'diamond', ko: '다이아몬드', aliases: ['다이아몬드', '다이아', 'diamond'] },
  { id: 'emerald', ko: '에메랄드', aliases: ['에메랄드', 'emerald'] },
  { id: 'iron_ingot', ko: '철 주괴', aliases: ['철 주괴', '철괴', '철', 'iron ingot'] },
  { id: 'gold_ingot', ko: '금 주괴', aliases: ['금 주괴', '금괴', '금', 'gold ingot'] },
  { id: 'elytra', ko: '겉날개', aliases: ['겉날개', '엘리트라', 'elytra'] },
  { id: 'chorus_fruit', ko: '후렴과', aliases: ['후렴과', 'chorus fruit'] },
  { id: 'obsidian', ko: '흑요석', aliases: ['흑요석', 'obsidian'] },
  { id: 'bread', ko: '빵', aliases: ['빵', 'bread'] },
  { id: 'apple', ko: '사과', aliases: ['사과', 'apple'] },
  { id: 'arrow', ko: '화살', aliases: ['화살', 'arrow'] },
  { id: 'bow', ko: '활', aliases: ['활', 'bow'] },
  { id: 'oak_log', ko: '참나무 원목', aliases: ['참나무 원목', '원목', 'oak log'] },
  { id: 'glass', ko: '유리', aliases: ['유리', 'glass'] },
  { id: 'torch', ko: '횃불', aliases: ['횃불', 'torch'] },
  { id: 'tnt', ko: 'TNT', aliases: ['tnt', '티엔티'] },
  { id: 'nether_star', ko: '네더의 별', aliases: ['네더의 별', 'nether star'] },
  { id: 'beacon', ko: '비콘', aliases: ['비콘', 'beacon'] },
  { id: 'anvil', ko: '모루', aliases: ['모루', 'anvil'] },
  { id: 'enchanting_table', ko: '마법 부여대', aliases: ['마법 부여대', 'enchanting table'] },
  { id: 'stick', ko: '막대기', aliases: ['막대기', 'stick'] },
  { id: 'bone', ko: '뼈', aliases: ['뼈', 'bone'] },
  { id: 'gunpowder', ko: '화약', aliases: ['화약', 'gunpowder'] },
  { id: 'leather', ko: '가죽', aliases: ['가죽', 'leather'] },
  { id: 'paper', ko: '종이', aliases: ['종이', 'paper'] },
  { id: 'book', ko: '책', aliases: ['책', 'book'] },
  { id: 'iron_block', ko: '철 블록', aliases: ['철 블록', 'iron block'] },
  { id: 'gold_block', ko: '금 블록', aliases: ['금 블록', 'gold block'] },
];

// ---------------------------------------------------------------------------
// 공통 파서
// ---------------------------------------------------------------------------

const HANGUL_RE = /[가-힣]/;
const ASCII_ALNUM_RE = /[a-z0-9_]/;

function isAsciiBoundaryOk(text: string, start: number, end: number, alias: string): boolean {
  const before = start > 0 ? text[start - 1] : '';
  const after = end < text.length ? text[end] : '';
  if (alias.length === 1 && HANGUL_RE.test(alias) && (HANGUL_RE.test(before) || HANGUL_RE.test(after))) return false;
  if (/^[a-z]/.test(alias) && (ASCII_ALNUM_RE.test(before) || ASCII_ALNUM_RE.test(after))) return false;
  return true;
}

interface AliasHit<T> {
  def: T;
  alias: string;
  index: number;
  end: number;
}

function findAliasHits<T extends { aliases: string[] }>(text: string, defs: T[]): Array<AliasHit<T>> {
  const lower = text.toLowerCase();
  const hits: Array<AliasHit<T>> = [];
  for (const def of defs) {
    for (const aliasRaw of def.aliases) {
      const alias = aliasRaw.toLowerCase();
      if (!alias) continue;
      let from = 0;
      for (;;) {
        const idx = lower.indexOf(alias, from);
        if (idx < 0) break;
        const end = idx + alias.length;
        if (isAsciiBoundaryOk(lower, idx, end, alias)) {
          hits.push({ def, alias, index: idx, end });
        }
        from = idx + 1;
      }
    }
  }
  // 긴 별칭 우선 · 겹치면 먼저 시작한 것
  hits.sort((a, b) => b.end - b.index - (a.end - a.index) || a.index - b.index);
  const chosen: Array<AliasHit<T>> = [];
  for (const h of hits) {
    if (chosen.some((c) => h.index < c.end && c.index < h.end)) continue;
    chosen.push(h);
  }
  chosen.sort((a, b) => a.index - b.index);
  // 같은 정의(효과/엔티티/아이템)는 한 번만
  const seen = new Set<T>();
  return chosen.filter((h) => {
    if (seen.has(h.def)) return false;
    seen.add(h.def);
    return true;
  });
}

const ROMAN_LEVELS: Record<string, number> = {
  i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10,
};

/** 로마숫자(I~X) → 정수. 아니면 null */
export function parseRomanNumeral(raw: string): number | null {
  const s = String(raw ?? '').trim().toLowerCase();
  return s in ROMAN_LEVELS ? ROMAN_LEVELS[s] : null;
}

/** 텍스트에서 레벨(1~255)을 찾는다. 없으면 null */
export function parseLevelFrom(text: string): number | null {
  const t = String(text ?? '');
  let m = t.match(/(?:^|[^0-9])(?:레벨|lv\.?|level)\s*([0-9]{1,3})/i);
  if (m) return clampLevel(Number(m[1]));
  m = t.match(/([0-9]{1,3})\s*(?:레벨|렙|lv\b)/i);
  if (m) return clampLevel(Number(m[1]));
  m = t.match(/(?:^|[\s(,])(x|ix|iv|viii|vii|vi|iii|ii|v|i)(?=$|[\s),.])/i);
  if (m) {
    const r = parseRomanNumeral(m[1]);
    if (r !== null) return clampLevel(r);
  }
  m = t.match(/(?:^|\s)([0-9]{1,3})(?=\s|$)/);
  if (m) return clampLevel(Number(m[1]));
  return null;
}

function clampLevel(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(255, Math.trunc(n)));
}

/** 텍스트에서 지속 시간(초)을 찾는다. '무한'이면 'infinite', 없으면 null */
export function parseDurationFrom(text: string): number | 'infinite' | null {
  const t = String(text ?? '');
  if (/(무한|무제한|영구|영원|계속\s*유지|계속되|계속\s*지속|infinite|forever)/i.test(t)) return 'infinite';
  const m = t.match(/(\d+(?:\.\d+)?)\s*(시간|초|분|hours?|hrs?|minutes?|mins?|seconds?|secs?|h|m|s)(?![a-z])/i);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2].toLowerCase();
  if (!Number.isFinite(n) || n <= 0) return null;
  if (unit === '시간' || unit.startsWith('h')) return Math.max(1, Math.round(n * 3600));
  if (unit === '분' || unit.startsWith('m')) return Math.max(1, Math.round(n * 60));
  return Math.max(1, Math.round(n));
}

export interface ParsedTarget {
  target: string;
  nickname: string | null;
  dotPrefixed: boolean;
}

const TARGET_KEYWORD_SKIP = new Set(
  [
    '모두', '전체', '전원', '다들', '전부', '근처', '가까운', '가장', '플레이어', '나', '저', '자신', '본인', '서버',
    ...ENTITIES.flatMap((e) => e.aliases.filter((a) => /[가-힣]/.test(a))),
    ...EFFECTS.flatMap((e) => e.aliases.filter((a) => /[가-힣]/.test(a))),
  ].map((s) => s.toLowerCase()),
);

/**
 * 대상 선택자 파싱.
 * 우선순위: 명시적 @x[...] → 명시적 `.이름`/`.닉네임` → 키워드(모두/나에게/가까운/무작위/모든 엔티티) → 닉네임+에게/한테 → 기본값
 */
export function parseTarget(text: string, defaultTarget = '@a'): ParsedTarget {
  const t = String(text ?? '');
  const selector = t.match(/@([apres])(\[[^\]]*\])?/i);
  if (selector) {
    const target = `@${selector[1].toLowerCase()}${selector[2] ?? ''}`;
    return { target, nickname: null, dotPrefixed: false };
  }

  const dotName = t.match(/(?:^|[\s(,])(\.(?:닉네임|[A-Za-z_][A-Za-z0-9_]{0,15}))(?![A-Za-z0-9_])/);
  if (dotName) {
    return { target: dotName[1], nickname: dotName[1].slice(1), dotPrefixed: true };
  }

  // 나머지에 `.닉네임` 플레이스홀더가 들어 있으면 그대로 사용
  if (/\.닉네임/.test(t)) return { target: '.닉네임', nickname: '닉네임', dotPrefixed: true };

  const explicitNoDot = /(자바|java|\bpc\b|PC|컴퓨터)/.test(t);
  const explicitDot = /(베드락|bedrock|모바일|폰|floodgate|플러드게이트)/i.test(t);

  if (/(모든\s*엔티티|모든\s*몹|엔티티\s*전부|엔티티에게)/.test(t)) return { target: '@e', nickname: null, dotPrefixed: false };
  if (/(나에게|나한테|나만|자신에게|본인에게|제게|저에게|저한테)/.test(t)) return { target: '@s', nickname: null, dotPrefixed: false };
  if (/(가까운|가장\s*가까운|근처\s*(의)?\s*플레이어|근처|주변\s*플레이어)/.test(t)) return { target: '@p', nickname: null, dotPrefixed: false };
  if (/(무작위|랜덤|아무나|랜덤\s*플레이어|random)/i.test(t)) return { target: '@r', nickname: null, dotPrefixed: false };
  if (/(모두|전체|전원|다들|모든\s*플레이어|전부)(에게|한테|한테만|에게만)?/.test(t)) return { target: '@a', nickname: null, dotPrefixed: false };

  const nick = t.match(/([A-Za-z_가-힣][A-Za-z0-9_가-힣]{1,15})\s*(?:님)?\s*(?:에게만|한테만|에게로|한테로|에게|한테)/);
  if (nick) {
    const token = nick[1];
    const lower = token.toLowerCase();
    const startsWithHangul = HANGUL_RE.test(token[0]);
    // "신속에게" 처럼 효과/엔티티/키워드 단어에 조사가 붙은 것은 닉네임이 아니다
    if (!TARGET_KEYWORD_SKIP.has(lower) && !(startsWithHangul && TARGET_KEYWORD_SKIP.has(token))) {
      const dot = explicitNoDot && !explicitDot ? false : true;
      const nickname = token.replace(/^\.+/, '');
      return { target: dot ? `.${nickname}` : nickname, nickname, dotPrefixed: dot };
    }
  }

  return { target: defaultTarget, nickname: null, dotPrefixed: false };
}

/** Floodgate `.` 접두사 안내가 필요한지 */
function withNicknameNote(note: string | null, parsed: ParsedTarget, notes: string[]): void {
  if (parsed.nickname && parsed.dotPrefixed) {
    notes.push(
      `모바일(베드락·Floodgate) 플레이어는 닉네임 앞에 '.'이 붙습니다 → ${parsed.target}. PC(Java) 플레이어라면 '.'을 빼고 ${parsed.nickname} 로 쓰세요.`,
    );
  }
  if (note) notes.push(note);
}

// ---------------------------------------------------------------------------
// 안전성 분석 (위험 명령 경고)
// ---------------------------------------------------------------------------

const SAFE_FIRST_TOKENS = new Set(['stop', 'ban', 'ban-ip', 'kick', 'op', 'deop', 'whitelist', 'kill', 'pardon']);

function analyzeSingle(command: string): SafetyAnalysis {
  const cmd = String(command ?? '').replace(/^\//, '').trim();
  const reasons: string[] = [];
  if (!cmd) return { level: 'safe', reasons };
  if (/[\u0000\r\n;]/.test(cmd)) {
    return { level: 'danger', reasons: ['제어 문자(개행·널바이트·세미콜론)가 포함되어 있습니다 — 인젝션 위험'] };
  }
  const root = (cmd.split(/\s+/)[0] || '').toLowerCase();

  // execute ... run <하위 명령> 은 하위 명령도 검사
  if (root === 'execute') {
    const runIdx = cmd.toLowerCase().lastIndexOf(' run ');
    if (runIdx >= 0) {
      const inner = analyzeSingle(cmd.slice(runIdx + 5));
      return { level: inner.level, reasons: inner.reasons.map((r) => `execute 내부: ${r}`) };
    }
    return { level: 'safe', reasons };
  }

  if (root === 'stop') return { level: 'danger', reasons: ['stop — 서버가 즉시 종료되어 접속 중인 모든 플레이어가 끊깁니다'] };
  if (root === 'ban' || root === 'ban-ip') return { level: 'danger', reasons: ['플레이어를 차단(ban)합니다 — 되돌리기 번거로움'] };
  if (root === 'kick') return { level: 'caution', reasons: ['플레이어를 접속 중에서 내보냅니다(kick)'] };
  if (root === 'op') return { level: 'caution', reasons: ['관리자(OP) 권한을 부여합니다 — 신뢰하는 플레이어에게만'] };
  if (root === 'deop') return { level: 'caution', reasons: ['관리자(OP) 권한을 회수합니다'] };
  if (root === 'whitelist' && /\boff\b/i.test(cmd)) return { level: 'caution', reasons: ['화이트리스트를 끕니다 — 누구나 접속할 수 있게 됩니다'] };

  if (root === 'kill') {
    const sel = (cmd.split(/\s+/)[1] || '').toLowerCase();
    const hasFilter = sel.includes('[');
    const filterBody = hasFilter ? sel.slice(sel.indexOf('[') + 1, sel.lastIndexOf(']')) : '';
    const typeMatch = filterBody.match(/(?:^|,)\s*type\s*=\s*([^,\]]+)/);
    const typeVal = typeMatch ? typeMatch[1].trim().toLowerCase() : null;
    const hasDistance = /(?:^|,)\s*distance\s*=/.test(filterBody);
    if (sel.startsWith('@a')) return { level: 'danger', reasons: ['kill @a — 모든 플레이어가 즉시 사망합니다'] };
    if (sel.startsWith('@p') || sel.startsWith('@r') || sel.startsWith('@s')) {
      return { level: 'caution', reasons: ['kill — 플레이어가 사망할 수 있습니다'] };
    }
    if (sel.startsWith('@e')) {
      if (!hasFilter || !typeVal) {
        if (!hasFilter) return { level: 'danger', reasons: ['필터 없는 kill @e — 플레이어를 포함한 모든 엔티티가 죽습니다'] };
        return {
          level: 'danger',
          reasons: [hasDistance
            ? 'kill @e[distance=…] — 거리 필터만 있어 반경 안 플레이어도 함께 죽습니다. type=!minecraft:player 를 추가하세요'
            : '필터 없는 kill @e — 플레이어를 포함한 모든 엔티티가 죽습니다'],
        };
      }
      if (typeVal.startsWith('!')) {
        return { level: 'caution', reasons: ['플레이어 제외 전체 엔티티가 죽습니다 — 주민·길들인 동물도 포함됩니다'] };
      }
      if (typeVal === 'minecraft:player' || typeVal === 'player') {
        return { level: 'danger', reasons: ['플레이어를 대상으로 하는 kill — 플레이어가 즉시 사망합니다'] };
      }
      return { level: 'safe', reasons: [] };
    }
    return { level: 'caution', reasons: ['대상이 불분명한 kill 명령입니다'] };
  }

  if (root === 'summon' && /tnt/.test(cmd)) return { level: 'caution', reasons: ['TNT 소환 — 주변 블록이 파괴될 수 있습니다'] };
  if (root === 'fill' && /\b(air|0)\b/i.test(cmd) && /destroy|replace\s*$/i.test(cmd)) {
    return { level: 'caution', reasons: ['fill — 넓은 영역을 지웁니다'] };
  }
  if (SAFE_FIRST_TOKENS.has(root)) return { level: 'caution', reasons: [] };
  return { level: 'safe', reasons };
}

/** 명령어 여러 줄(개행 구분) 안전성 분석 — 가장 높은 위험 단계 반환 */
export function analyzeCommandSafety(commandOrCommands: string | string[]): SafetyAnalysis {
  const list = Array.isArray(commandOrCommands)
    ? commandOrCommands
    : String(commandOrCommands ?? '').split(/\r?\n/);
  let level: SafetyLevel = 'safe';
  const reasons: string[] = [];
  const rank: Record<SafetyLevel, number> = { safe: 0, caution: 1, danger: 2 };
  for (const raw of list) {
    const cmd = String(raw ?? '').trim();
    if (!cmd) continue;
    const a = analyzeSingle(cmd);
    if (rank[a.level] > rank[level]) level = a.level;
    for (const r of a.reasons) if (!reasons.includes(r)) reasons.push(r);
  }
  return { level, reasons };
}

// ---------------------------------------------------------------------------
// Google 검색 직링크
// ---------------------------------------------------------------------------

/** `https://www.google.com/search?q=minecraft+java+command+...` 직링크 생성 */
export function buildGoogleSearchUrl(query: string): string {
  const cleaned = sanitizeText(query).slice(0, 180);
  const q = `minecraft java command ${cleaned}`.trim();
  const encoded = encodeURIComponent(q).replace(/%20/g, '+');
  return `https://www.google.com/search?q=${encoded}`;
}

// ---------------------------------------------------------------------------
// 규칙 엔진
// ---------------------------------------------------------------------------

const HINTS = [
  '예: 신속 2 30초 · 회복·재생 · 반경 10블록 좀비 제거 · 밤→낮 · 맑음 · 커맨드 블록',
  '지원: 상태 효과 39종, kill 반경, summon, give, time, weather, gamemode, difficulty, tp, title/actionbar, say, op/deop, 채팅/커맨드 알림 끄기',
];

function toSlash(cmd: string): string {
  return cmd.startsWith('/') ? cmd : `/${cmd}`;
}

function pushSuggestion(
  out: CommandSuggestion[],
  warnings: string[],
  category: CommandCategory,
  command: string,
  explanation: string,
): void {
  const safe = analyzeCommandSafety(command);
  const combined = [...safe.reasons];
  for (const w of combined) if (!warnings.includes(w)) warnings.push(w);
  out.push({
    command,
    slashCommand: toSlash(command),
    category,
    explanation,
    warnings: combined,
  });
}

function parseHideParticles(windowText: string): boolean {
  return /(파티클\s*(숨김|숨기|숨겨|없이|없게|안\s*보|제거|끄|off|비표시)|파티클\s*off|hide\s*particles)/i.test(windowText);
}

function parseEffectClear(text: string, target: ParsedTarget): string | null {
  if (!/(효과|이펙트|버프|effect)/i.test(text)) return null;
  if (!/(제거|지워|지우|없애|없에|해제|꺼|끄|클리어|clear|풀어)/i.test(text)) return null;
  const effects = findAliasHits(text, EFFECTS);
  if (effects.length > 0) {
    return `effect clear ${target.target} minecraft:${effects[0].def.id}`;
  }
  return `effect clear ${target.target}`;
}

function buildEffectCommands(text: string, target: ParsedTarget, notes: string[], warnings: string[], out: CommandSuggestion[]): void {
  const clearCmd = parseEffectClear(text, target);
  if (clearCmd) {
    pushSuggestion(
      out, warnings, 'effect', clearCmd,
      clearCmd.includes('minecraft:')
        ? `대상에게서 지정한 상태 효과를 제거합니다.`
        : `대상의 모든 상태 효과를 제거합니다.`,
    );
    return;
  }
  const hits = findAliasHits(text, EFFECTS);
  if (hits.length === 0) return;
  const globalDuration = parseDurationFrom(text);
  hits.forEach((hit, i) => {
    const nextIndex = i + 1 < hits.length ? hits[i + 1].index : text.length;
    const windowText = text.slice(hit.index, nextIndex);
    const localDuration = parseDurationFrom(windowText);
    const duration = localDuration ?? globalDuration ?? DEFAULT_DURATION_SEC;
    const level = parseLevelFrom(windowText.replace(hit.alias, ' ')) ?? 1;
    const hide = parseHideParticles(windowText) || parseHideParticles(text);
    const amplifier = level - 1;
    const durText = duration === 'infinite' ? 'infinite' : String(duration);
    const cmd = `effect give ${target.target} minecraft:${hit.def.id} ${durText} ${amplifier}${hide ? ' true' : ''}`;
    const durLabel = duration === 'infinite' ? '무한' : `${duration}초`;
    pushSuggestion(
      out, warnings, 'effect', cmd,
      `${hit.def.ko}(minecraft:${hit.def.id}) 레벨 ${level}(${level - 1} amplifier) · ${durLabel}${hide ? ' · 파티클 숨김' : ''}${target.target === '@a' ? ' · 모든 플레이어' : ` · 대상 ${target.target}`}`,
    );
  });
  if (hits.length > 1 && hits.some((h) => parseDurationFrom(text.slice(h.index, (hits[hits.indexOf(h) + 1]?.index ?? text.length))) !== null)) {
    notes.push('효과마다 뒤에 적은 초/분/시간이 그 효과에 적용됩니다.');
  }
}

function findRadius(text: string): number | null {
  let m = text.match(/반경\s*(\d+(?:\.\d+)?)\s*(블록|칸|m|미터|blocks?)?/i);
  if (m) return Math.max(1, Math.round(Number(m[1])));
  m = text.match(/(\d+(?:\.\d+)?)\s*(블록|칸|m|미터)\s*(안|이내|내|반경|범위)/i);
  if (m) return Math.max(1, Math.round(Number(m[1])));
  m = text.match(/거리\s*(\d+(?:\.\d+)?)/i);
  if (m) return Math.max(1, Math.round(Number(m[1])));
  return null;
}

function buildKillCommand(text: string, notes: string[], warnings: string[], out: CommandSuggestion[]): void {
  if (!/(죽이|죽여|제거|삭제|없애|없에|없어지|킬|kill|지워|지우|청소|소탕|사라지게|제거해)/i.test(text)) return;
  const radius = findRadius(text);
  const entities = findAliasHits(text, ENTITIES);
  const isEntityWord = /(엔티티|몹|적|동물|플레이어)/.test(text);
  if (!radius && entities.length === 0 && !isEntityWord) return;

  let selector: string;
  let label: string;
  const playerTarget = /(플레이어|유저)/.test(text) && entities.length === 0;
  const explicit = text.match(/@[aepr]\[[^\]]*\]/i);

  if (explicit) {
    selector = explicit[0];
    if (radius && !/distance\s*=/.test(selector)) selector = `${selector.slice(0, -1)},distance=..${radius}]`;
    label = selector;
  } else if (playerTarget) {
    selector = radius ? `@a[distance=..${radius}]` : '@a';
    label = '모든 플레이어';
  } else {
    const filters: string[] = [];
    if (entities.length > 0) {
      const ent = entities[0].def;
      if (ent.id === 'player') filters.push('type=minecraft:player');
      else filters.push(`type=minecraft:${ent.id}`);
      label = ent.ko;
    } else if (/아이템/.test(text)) {
      filters.push('type=minecraft:item');
      label = '드롭 아이템';
    } else {
      filters.push('type=!minecraft:player');
      label = '플레이어 제외 전체';
    }
    if (radius) filters.push(`distance=..${radius}`);
    selector = `@e[${filters.join(',')}]`;
  }

  const cmd = `kill ${selector}`;
  pushSuggestion(out, warnings, 'kill', cmd, `${label} 제거${radius ? ` · 반경 ${radius}블록(distance=..${radius})` : ' · 반경 미지정(월드 전체)'}`);
  if (!radius && !explicit && !/전체|모든/.test(text)) {
    notes.push('반경을 적지 않아 월드 전체의 해당 대상이 제거됩니다. "반경 10블록"을 붙이면 그 반경만 지웁니다.');
  }
}

function buildSummonCommand(text: string, target: ParsedTarget, out: CommandSuggestion[]): void {
  const trigger = /(소환|불러|불러내|생성|출현|spawn|summon)/i.test(text);
  const entities = findAliasHits(text, ENTITIES);
  if (entities.length === 0) return;
  const countMatch = text.match(/(\d+)\s*(마리|개|명)/);
  const count = countMatch ? Math.max(1, Math.min(20, Number(countMatch[1]))) : 0;
  if (!trigger && count === 0) return;
  if (entities[0].def.id === 'item') return; // 아이템은 give 로 처리
  const ent = entities[0].def;

  // 좌표: 숫자 3개 또는 ~ ~ ~
  let coords = '~ ~ ~';
  const coordMatch = text.match(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/);
  if (coordMatch) coords = `${coordMatch[1]} ${coordMatch[2]} ${coordMatch[3]}`;

  const n = Math.max(1, count);
  for (let i = 0; i < n; i += 1) {
    const cmd = `summon minecraft:${ent.id} ${coords}`;
    pushSuggestion(out, [], 'summon', cmd, `${ent.ko}(minecraft:${ent.id}) 소환${coordMatch ? ` · 좌표 ${coords}` : ' · 현재 위치(~ ~ ~)'}${n > 1 ? ` (${i + 1}/${n})` : ''}`);
  }
}

function buildGiveCommand(text: string, target: ParsedTarget, notes: string[], out: CommandSuggestion[]): void {
  if (/(gamerule|출력\s*(을|를|이|가)?\s*(끄|꺼|켜)|알림\s*(을|를|이|가)?\s*(끄|꺼|켜)|피드백\s*(을|를|이|가)?\s*(끄|꺼|켜))/.test(text)) return;
  const items = findAliasHits(text, ITEMS);
  if (items.length === 0) return;
  const item = items[0].def;
  const countMatch = text.match(/(\d+)\s*(개|칸|블록|스택|묶음)/);
  let count = 1;
  if (countMatch) {
    count = Number(countMatch[1]);
    if (countMatch[2] === '스택' || countMatch[2] === '묶음') count *= 64;
    count = Math.max(1, Math.min(6400, Math.trunc(count)));
  }
  const cmd = `give ${target.target} minecraft:${item.id} ${count}`;
  pushSuggestion(out, [], 'give', cmd, `${target.target === '@a' ? '모든 플레이어' : target.target}에게 ${item.ko}(minecraft:${item.id}) ${count}개 지급`);
  if (item.id === 'command_block') {
    notes.push('커맨드 블록은 크리에이티브 모드에서만 설치·사용할 수 있습니다.');
  }
}

function buildTimeCommands(text: string, notes: string[], out: CommandSuggestion[]): void {
  const t = text;
  // 시간 정지/재개
  if (/(시간|하루|낮밤|해|달)\s*(을|이|가)?\s*(멈|정지|고정|안\s*흐르|흐르지|안\s*돌|돌지)/.test(t) || /doDaylightCycle\s*false/i.test(t)) {
    pushSuggestion(out, [], 'time', 'gamerule doDaylightCycle false', '낮/밤이 흐르지 않게 고정합니다.');
    return;
  }
  if (/(시간|하루|낮밤)\s*(을|이|가)?\s*(다시\s*)?(흐르게|돌게|재개)/.test(t) || /doDaylightCycle\s*true/i.test(t)) {
    pushSuggestion(out, [], 'time', 'gamerule doDaylightCycle true', '낮/밤이 다시 흐르게 합니다.');
    return;
  }
  const timed = /(시간|타임|\btime\b)/i.test(t);
  if (/(밤|night)\s*(→|->|에서|을)\s*(낮|아침|day)/i.test(t) || /(밤|night)\s*(을|에서)?\s*(낮|아침)(으로|로)/i.test(t)) {
    pushSuggestion(out, [], 'time', 'time set day', '시간을 낮(1000, day)으로 바꿉니다.');
    return;
  }
  if (/\bnoons?\b|정오/i.test(t) && (timed || /(으로|로|바꿔|설정|맞춰)/.test(t))) {
    pushSuggestion(out, [], 'time', 'time set noon', '시간을 정오(6000, noon)로 바꿉니다.');
    return;
  }
  if (/\bmidnight\b|자정/i.test(t) && (timed || /(으로|로|바꿔|설정|맞춰)/.test(t))) {
    pushSuggestion(out, [], 'time', 'time set midnight', '시간을 자정(18000, midnight)로 바꿉니다.');
    return;
  }
  const toDay = /(낮|아침|morning|day)\s*(으로|로)\s*(바꿔|해|해줘|설정|돼|되|만들|전환)?/.test(t) || /(시간|타임|time).*(낮|아침|day|morning)/i.test(t);
  const toNight = /(밤|night)\s*(으로|로)\s*(바꿔|해|해줘|설정|돼|되|만들|전환)?/.test(t) || /(시간|타임|time).*(밤|night)/i.test(t);
  if (toDay && !toNight) {
    pushSuggestion(out, [], 'time', 'time set day', '시간을 낮(1000, day)으로 바꿉니다.');
    return;
  }
  if (toNight && !toDay) {
    pushSuggestion(out, [], 'time', 'time set night', '시간을 밤(13000, night)으로 바꿉니다.');
    return;
  }
  const num = t.match(/(?:시간|타임|\btime\b)\D{0,8}(\d{1,5})/i);
  if (num && /(으로|로|바꿔|설정|맞춰|set)/.test(t)) {
    const n = Math.max(0, Math.min(24000, Number(num[1])));
    pushSuggestion(out, [], 'time', `time set ${n}`, `시간을 ${n}틱으로 설정합니다.`);
    notes.push('시간 값: 낮 1000 · 정오 6000 · 밤 13000 · 자정 18000 (하루 24000틱).');
  }
}

function buildWeatherCommand(text: string, out: CommandSuggestion[]): void {
  const duration = parseDurationFrom(text);
  const dur = typeof duration === 'number' ? ` ${duration}` : '';
  if (/(천둥|번개|뇌우|thunder)/i.test(text)) {
    pushSuggestion(out, [], 'weather', `weather thunder${dur}`, `천둥·번개 날씨로 바꿉니다${dur ? ` (${duration}초)` : ''}.`);
    return;
  }
  if (/(맑음|맑게|맑아|화창|비\s*(그쳐|그치|멈춰|멈춤|그침)|weather\s*clear|clear\s*weather)/i.test(text) || /(^|[\s:：])갬(?=$|[\s.!])/.test(text)) {
    pushSuggestion(out, [], 'weather', `weather clear${dur}`, `날씨를 맑음으로 바꿉니다${dur ? ` (${duration}초)` : ''}.`);
    return;
  }
  if (/(?:^|[\s:：])비\s*(?:오|내|와|좀|를|가|로)|(?:^|[\s:：])비(?=$|[\s.!])|weather\s*rain/i.test(text)) {
    pushSuggestion(out, [], 'weather', `weather rain${dur}`, `비 날씨로 바꿉니다${dur ? ` (${duration}초)` : ''}.`);
  }
}

function buildGamemodeCommand(text: string, target: ParsedTarget, notes: string[], out: CommandSuggestion[]): void {
  let mode: string | null = null;
  if (/(크리에이티브|창조|creative)/i.test(text)) mode = 'creative';
  else if (/(서바이벌|생존|survival)/i.test(text)) mode = 'survival';
  else if (/(모험|adventure)/i.test(text)) mode = 'adventure';
  else if (/(관전|스펙테이터|spectator)/i.test(text)) mode = 'spectator';
  if (!mode) return;
  if (!/(게임\s*모드|gamemode|모드|으로\s*(바꿔|전환|변경|설정|해)|로\s*(바꿔|전환|변경|설정|해)|해줘|줘|전환|(?:으로|로)\s*$)/i.test(text)) return;
  const cmd = `gamemode ${mode} ${target.target}`;
  pushSuggestion(out, [], 'gamemode', cmd, `대상 ${target.target}의 게임 모드를 ${mode}(으)로 바꿉니다.`);
  if (target.target === '@a') notes.push('대상이 @a(모든 플레이어)입니다 — 특정 플레이어만 바꾸려면 "스티브에게"처럼 닉네임을 적으세요.');
}

function buildDifficultyCommand(text: string, out: CommandSuggestion[]): void {
  if (!/(난이도|difficulty)/i.test(text)) return;
  let d: string | null = null;
  if (/(평화|피스풀|peaceful)/i.test(text)) d = 'peaceful';
  else if (/(쉬움|이지|easy)/i.test(text)) d = 'easy';
  else if (/(어려움|하드|hard)/i.test(text)) d = 'hard';
  else if (/(보통|노멀|normal)/i.test(text)) d = 'normal';
  if (!d) return;
  pushSuggestion(out, [], 'difficulty', `difficulty ${d}`, `서버 난이도를 ${d}(으)로 바꿉니다.`);
}

function buildTpCommand(text: string, target: ParsedTarget, out: CommandSuggestion[]): void {
  if (!/(텔레포트|순간이동|이동시켜|이동해|\btp\b|옮겨)/i.test(text)) return;
  const coordMatch = text.match(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/);
  let targetStr = target.target;
  if (targetStr === '@a' && !/@a|모두|전체|전원|다들/.test(text) && !target.nickname) targetStr = '@s';
  if (coordMatch) {
    const cmd = `tp ${targetStr} ${coordMatch[1]} ${coordMatch[2]} ${coordMatch[3]}`;
    pushSuggestion(out, [], 'tp', cmd, `${targetStr}를 좌표 ${coordMatch[1]} ${coordMatch[2]} ${coordMatch[3]}(으)로 이동시킵니다.`);
    return;
  }
  if (target.nickname && /(에게로|한테로|에게|한테)/.test(text)) {
    pushSuggestion(out, [], 'tp', `tp @s ${target.target}`, `@s(명령 실행자)를 ${target.target}(으)로 이동시킵니다.`);
    return;
  }
  // "A를 B에게로" 패턴
  const pairs = [...text.matchAll(/([A-Za-z_][A-Za-z0-9_]{1,15})\s*(?:을|를)?\s*(?:에게로|한테로|에게|한테)/g)].map((m) => m[1]);
  if (pairs.length >= 2) {
    const a = pairs[0];
    const b = pairs[1];
    const dot = /(자바|java|\bpc\b)/i.test(text) ? '' : '.';
    pushSuggestion(out, [], 'tp', `tp ${dot}${a} ${dot}${b}`, `${dot}${a}를 ${dot}${b}(으)로 이동시킵니다.`);
  }
}

function extractQuoted(text: string): string | null {
  const m = text.match(/['"“”‘’「『]([^'"“”‘’「』」]{1,80})['"“”‘’」』]/);
  return m ? m[1].trim() : null;
}

function buildTitleCommand(text: string, target: ParsedTarget, notes: string[], out: CommandSuggestion[]): void {
  let kind: 'title' | 'subtitle' | 'actionbar' | null = null;
  if (/(액션바|행동바|actionbar)/i.test(text)) kind = 'actionbar';
  else if (/(서브\s*타이틀|부제목|subtitle)/i.test(text)) kind = 'subtitle';
  else if (/(타이틀|title|제목|큰\s*글씨)/i.test(text)) kind = 'title';
  if (!kind) return;
  let msg = extractQuoted(text);
  if (!msg) {
    const after = text.match(/(?:타이틀|부제목|서브\s*타이틀|액션바|행동바|title|subtitle|actionbar)\s*[:：]?\s*(.+)$/i);
    if (after) {
      msg = after[1]
        .replace(/(을|를)?\s*(띄워|띄우|보여|표시|출력|나오게|해줘|줘)[\s.!]*$/i, '')
        .replace(/(으로|로)\s*$/i, '')
        .replace(/(에게|한테|모두에게|전체에게)\s*/g, ' ')
        .trim();
    }
  }
  if (!msg) {
    msg = '메시지';
    notes.push('표시할 문구를 따옴표로 감싸 적으면 정확히 그 문구가 들어갑니다. 예: 타이틀 "환영합니다"');
  }
  const cleaned = sanitizeText(msg).replace(/[;/]/g, ' ').slice(0, 80);
  const json = JSON.stringify({ text: cleaned });
  const cmd = `title ${target.target} ${kind} ${json}`;
  const kindLabel = kind === 'actionbar' ? '액션바' : kind === 'subtitle' ? '부제목' : '타이틀';
  pushSuggestion(out, [], 'title', cmd, `${target.target}에게 ${kindLabel} "${cleaned}" 을(를) 표시합니다.`);
}

function buildSayCommand(text: string, out: CommandSuggestion[]): void {
  const isAnnounce = /(공지|방송|announce)/i.test(text) || /(알림|메시지)\s*(을|를)?\s*(보내|띄워|출력|전송)/i.test(text);
  const isSay = /^\s*\/?say\s+/i.test(text);
  if (!isAnnounce && !isSay) return;
  let msg = extractQuoted(text);
  if (!msg) {
    const after = text.match(/(?:공지|방송|알림|say)\s*[:：]?\s*(.+)$/i);
    if (after) msg = after[1].replace(/(을|를)?\s*(해줘|해|줘|보내|출력)[\s.!]*$/i, '').trim();
  }
  if (!msg) {
    out.push({
      command: 'say ',
      slashCommand: '/say ',
      category: 'say',
      explanation: '공지할 문구를 "공지: 문구" 형태로 적어 주세요.',
      warnings: [],
    });
    return;
  }
  const cleaned = sanitizeText(msg).replace(/;/g, ' ').slice(0, 200);
  pushSuggestion(out, [], 'say', `say ${cleaned}`, `서버 전체 채팅에 "${cleaned}" 을(를) 공지합니다.`);
}

function buildOpCommand(text: string, target: ParsedTarget, notes: string[], out: CommandSuggestion[]): void {
  const isDeop = /(deop|관리자\s*(해제|회수|빼|빼앗)|운영자\s*(해제|회수)|권한\s*(회수|해제|빼)|op\s*(해제|빼|취소))/i.test(text);
  const isOp = !isDeop && /(\bop\b|관리자|운영자|오피|권한\s*(줘|주기|부여|지급))/i.test(text);
  if (!isOp && !isDeop) return;
  if (!target.nickname) {
    // "스티브 관리자 해제" 처럼 조사 없이 이름이 붙은 경우를 보조로 찾는다.
    const leadNick = text.match(/^\s*([A-Za-z_가-힣][A-Za-z0-9_가-힣]{1,15})\s*(?:님)?\s*(?:에게|한테)?\s*(?:관리자|운영자|오피|op|권한)/i);
    if (leadNick && !TARGET_KEYWORD_SKIP.has(leadNick[1].toLowerCase())) {
      const dot = /(자바|java|\bpc\b)/i.test(text) ? '' : '.';
      const name = `${dot}${leadNick[1]}`;
      const cmdLead = isDeop ? `deop ${name}` : `op ${name}`;
      pushSuggestion(out, [], 'op', cmdLead, isDeop ? `${name}의 관리자(OP) 권한을 회수합니다.` : `${name}에게 관리자(OP) 권한을 부여합니다.`);
      return;
    }
    notes.push('닉네임을 적으면 실제 닉네임으로 바뀝니다. 예: "스티브에게 OP" → op .Steve (PC Java 는 op Steve)');
    out.push({
      command: isDeop ? 'deop .닉네임' : 'op .닉네임',
      slashCommand: isDeop ? '/deop .닉네임' : '/op .닉네임',
      category: 'op',
      explanation: isDeop ? '관리자(OP) 권한을 회수합니다 — .닉네임 자리에 실제 닉네임을 넣으세요.' : '관리자(OP) 권한을 부여합니다 — .닉네임 자리에 실제 닉네임을 넣으세요.',
      warnings: isDeop ? ['관리자(OP) 권한을 회수합니다'] : ['관리자(OP) 권한을 부여합니다 — 신뢰하는 플레이어에게만'],
    });
    return;
  }
  const cmd = isDeop ? `deop ${target.target}` : `op ${target.target}`;
  pushSuggestion(out, [], 'op', cmd, isDeop ? `${target.target}의 관리자(OP) 권한을 회수합니다.` : `${target.target}에게 관리자(OP) 권한을 부여합니다.`);
}

function buildGameruleCommands(text: string, out: CommandSuggestion[]): void {
  const off = /(끄|꺼|중지|멈춰|비활성|off|안\s*보|안\s*나오|없애|숨김|숨겨)/i.test(text);
  const on = /(켜|켜줘|다시|활성|on)/i.test(text) && !off;
  const mentionsChatAlert = /(채팅\s*알림|채팅\s*창\s*알림|명령어?\s*알림)/i.test(text);
  const mentionsCmdAlert = /(커맨드\s*알림|커맨드\s*블록\s*알림|명령어?\s*알림|명령어?\s*피드백)/i.test(text);
  const mentionsBlockOutput = /(커맨드\s*블록\s*출력|commandBlockOutput|커맨드\s*출력)/i.test(text);
  const mentionsFeedback = /(sendCommandFeedback|명령어?\s*피드백|커맨드\s*피드백|채팅\s*피드백)/i.test(text);
  const genericAlert = /(알림|출력|피드백|메시지)\s*(을|를|이|가)?\s*(모두\s*)?(끄|꺼|중지|비활성|off|안\s*보|없애)/i.test(text) && !mentionsChatAlert && !mentionsCmdAlert && !mentionsBlockOutput && !mentionsFeedback;

  const value = off ? 'false' : on ? 'true' : null;
  const targets = new Set<'commandBlockOutput' | 'sendCommandFeedback'>();
  if (mentionsBlockOutput) targets.add('commandBlockOutput');
  if (mentionsFeedback) targets.add('sendCommandFeedback');
  if (mentionsChatAlert) targets.add('commandBlockOutput');
  if (mentionsCmdAlert) targets.add('sendCommandFeedback');
  if (genericAlert) {
    targets.add('commandBlockOutput');
    targets.add('sendCommandFeedback');
  }
  if (!value || targets.size === 0) return;
  if (targets.has('commandBlockOutput')) {
    pushSuggestion(
      out, [], 'gamerule', `gamerule commandBlockOutput ${value}`,
      value === 'false'
        ? '커맨드 블록이 실행될 때마다 채팅에 뜨는 출력 알림을 끕니다.'
        : '커맨드 블록 출력 알림을 다시 켭니다.',
    );
  }
  if (targets.has('sendCommandFeedback')) {
    pushSuggestion(
      out, [], 'gamerule', `gamerule sendCommandFeedback ${value}`,
      value === 'false'
        ? '명령어 실행 결과가 채팅에 뜨는 피드백을 끕니다.'
        : '명령어 실행 피드백을 다시 켭니다.',
    );
  }
}

/**
 * 자연어(한국어/영어) → 마인크래프트 Java(1.20.5+ / 1.21.x) 명령어 변환.
 * 인식하지 못하면 matched=false + hints + googleUrl 을 돌려준다.
 */
export function naturalLanguageToCommands(rawInput: string): AssistResult {
  const query = sanitizeText(rawInput);
  const googleUrl = buildGoogleSearchUrl(query);
  const out: CommandSuggestion[] = [];
  const notes: string[] = [];
  const warnings: string[] = [];
  const rules: string[] = [];

  if (!query) {
    return {
      ok: false, matched: false, query, commands: [], suggestions: [], notes, warnings,
      hints: HINTS, googleUrl, rules,
    };
  }

  const before = out.length;
  const text = query;
  const defaultTarget = /(텔레포트|순간이동|이동시켜|\btp\b|옮겨)/i.test(text) ? '@s' : '@a';
  const target = parseTarget(text, defaultTarget);

  // 카테고리별 감지 (고정 순서)
  if (parseEffectClear(text, target) || findAliasHits(text, EFFECTS).length > 0) {
    const b = out.length;
    buildEffectCommands(text, target, notes, warnings, out);
    if (out.length > b) rules.push('effect');
  }
  {
    const b = out.length;
    buildKillCommand(text, notes, warnings, out);
    if (out.length > b) rules.push('kill');
  }
  {
    const b = out.length;
    buildSummonCommand(text, target, out);
    if (out.length > b) rules.push('summon');
  }
  {
    const b = out.length;
    buildGiveCommand(text, target, notes, out);
    if (out.length > b) rules.push('give');
  }
  {
    const b = out.length;
    buildTimeCommands(text, notes, out);
    if (out.length > b) rules.push('time');
  }
  {
    const b = out.length;
    buildWeatherCommand(text, out);
    if (out.length > b) rules.push('weather');
  }
  {
    const b = out.length;
    buildGamemodeCommand(text, target, notes, out);
    if (out.length > b) rules.push('gamemode');
  }
  {
    const b = out.length;
    buildDifficultyCommand(text, out);
    if (out.length > b) rules.push('difficulty');
  }
  {
    const b = out.length;
    buildTpCommand(text, target, out);
    if (out.length > b) rules.push('tp');
  }
  {
    const b = out.length;
    buildTitleCommand(text, target, notes, out);
    if (out.length > b) rules.push('title');
  }
  {
    const b = out.length;
    buildSayCommand(text, out);
    if (out.length > b) rules.push('say');
  }
  {
    const b = out.length;
    buildOpCommand(text, target, notes, out);
    if (out.length > b) rules.push('op');
  }
  {
    const b = out.length;
    buildGameruleCommands(text, out);
    if (out.length > b) rules.push('gamerule');
  }

  // 중복 명령어 제거
  const seen = new Set<string>();
  const deduped = out.filter((s) => {
    const key = s.command.trim();
    if (s.category !== 'summon' && seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const limited = deduped.filter((s) => s.command.trim().length > 0 && !/^say\s*$/.test(s.command)).slice(0, MAX_COMMANDS);

  const matched = limited.length > 0;
  if (matched) {
    if (target.nickname && target.dotPrefixed) {
      withNicknameNote(null, target, notes);
    }
    // 위험 경고가 있으면 최상단으로
    const danger = limited.flatMap((s) => s.warnings);
    for (const w of danger) if (!warnings.includes(w)) warnings.push(w);
  }

  return {
    ok: matched,
    matched,
    query,
    commands: limited.map((s) => s.command),
    suggestions: limited,
    notes: matched ? dedupeStrings(notes) : [],
    warnings: matched ? dedupeStrings(warnings) : [],
    hints: matched ? [] : HINTS,
    googleUrl,
    rules: matched ? rules : [],
  };
}

function dedupeStrings(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of list) {
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 붙여넣은 검색 결과 텍스트에서 커맨드 추출 (+ 인젝션 제거 · 위험 경고)
// ---------------------------------------------------------------------------

const KNOWN_ROOTS = new Set([
  'effect', 'give', 'kill', 'summon', 'time', 'weather', 'gamemode', 'difficulty', 'tp', 'teleport',
  'title', 'say', 'tellraw', 'msg', 'tell', 'w', 'op', 'deop', 'stop', 'ban', 'ban-ip', 'pardon', 'kick',
  'gamerule', 'execute', 'fill', 'setblock', 'scoreboard', 'tag', 'team', 'whitelist', 'clear', 'enchant',
  'item', 'xp', 'experience', 'playsound', 'particle', 'bossbar', 'list', 'reload', 'save-all', 'save-on',
  'save-off', 'tps', 'spawnpoint', 'setworldspawn', 'locate', 'function', 'schedule', 'data',
]);

const NO_ARG_ROOTS = new Set(['stop', 'list', 'reload', 'save-all', 'save-on', 'save-off', 'tps']);

function isValidCommandShape(root: string, args: string): boolean {
  const a = args.trim();
  if (!a) return NO_ARG_ROOTS.has(root);
  switch (root) {
    case 'effect':
      return /^(give|clear)\b/i.test(a);
    case 'time':
      return /^(set|add|query)\b/i.test(a);
    case 'weather':
      return /^(clear|rain|thunder)\b/i.test(a);
    case 'gamemode':
      return /^(survival|creative|adventure|spectator|0|1|2|3)(\s|$)/i.test(a);
    case 'difficulty':
      return /^(peaceful|easy|normal|hard|0|1|2|3)(\s|$)/i.test(a);
    case 'give':
    case 'kill':
    case 'tp':
    case 'teleport':
    case 'title':
    case 'execute':
    case 'clear':
    case 'enchant':
    case 'xp':
    case 'experience':
    case 'playsound':
    case 'particle':
    case 'bossbar':
    case 'spawnpoint':
      return a.startsWith('@') || /^(give|run)\b/i.test(a) || root === 'execute';
    case 'summon':
      return /^[a-z0-9_.:-]+/i.test(a);
    case 'gamerule':
      return /^[a-z][a-z0-9_]*(\s+\S+)?$/i.test(a);
    case 'fill':
    case 'setblock':
      return /^[~\-0-9^]/.test(a);
    case 'op':
    case 'deop':
    case 'ban':
    case 'ban-ip':
    case 'pardon':
    case 'kick':
    case 'whitelist':
    case 'tag':
    case 'team':
    case 'item':
    case 'scoreboard':
    case 'schedule':
    case 'function':
      return /\S/.test(a);
    case 'say':
    case 'tellraw':
    case 'msg':
    case 'tell':
    case 'w':
    case 'data':
    case 'locate':
      return /\S/.test(a);
    default:
      return /\S/.test(a);
  }
}

/**
 * 붙여넣은 텍스트(Google 검색 결과·위키·블로그 복사본)에서 실행 가능한 Java 명령어 후보를 추출한다.
 * - 개행/CR/세미콜론/널바이트에서 명령어를 자른다(인젝션 제거 + `sanitized`·`removed` 기록).
 * - `stop`·`ban`·필터 없는 `kill @e` 등 위험 명령은 `risk: 'danger'` + 경고 문구를 붙인다.
 */
export function extractCommandsFromText(raw: string): ExtractedCandidate[] {
  const text = String(raw ?? '');
  const lines = text.split(/\r\n|\r|\n/);
  const out: ExtractedCandidate[] = [];
  const seen = new Set<string>();

  const tryAdd = (lineNo: number, rootRaw: string, restRaw: string, source: 'slash' | 'keyword', removedFromLine: string[], sanitizedLine: boolean, inlineProse = false): boolean => {
    const root = rootRaw.toLowerCase();
    if (!KNOWN_ROOTS.has(root)) return false;
    let rest = restRaw;
    // 닫는 백틱은 항상 자른다. 따옴표는 명령어가 따옴표로 감싸진 경우만 자른다(JSON `{"text":...}` 보존).
    const tick = rest.indexOf('`');
    if (tick >= 0) rest = rest.slice(0, tick);
    else if (/^["']/.test(rest.trim())) {
      const q = rest.trim()[0];
      const body = rest.trim().slice(1);
      const close = body.indexOf(q);
      rest = close >= 0 ? body.slice(0, close) : body;
    }
    // 줄 중간 산문 안의 `/명령어 ... 를 입력합니다` 같은 꼬리 한국어 설명은 자른다.
    if (inlineProse && !['say', 'tellraw', 'msg', 'tell', 'w', 'title'].includes(root)) {
      const hangul = rest.search(/[가-힣]/);
      if (hangul >= 0) rest = rest.slice(0, hangul);
    }
    rest = rest.replace(/[\s.。,]+$/g, '').trim();
    if (/^[:：]/.test(rest)) rest = rest.slice(1).trim();
    if (!isValidCommandShape(root, rest)) return false;
    const command = rest ? `${root} ${rest}` : root;
    if (seen.has(command)) return false;
    seen.add(command);
    const safety = analyzeCommandSafety(command);
    const warnings = [...safety.reasons];
    if (/<[^>]+>|\.\.\.|…/.test(rest)) {
      warnings.push('< > 자리표시자나 … 부분은 실제 값으로 바꾼 뒤 사용하세요.');
    }
    // 개행/세미콜론/널바이트가 원래 줄에서 잘렸는지 재확인
    const cutIdx = restRaw.search(/[\u0000\r\n;]/);
    const removed = dedupeStrings([...removedFromLine]);
    if (cutIdx >= 0) {
      if (restRaw.slice(0, cutIdx).includes('\u0000') && !removed.includes('널바이트')) removed.push('널바이트');
    }
    out.push({
      command,
      slashCommand: toSlash(command),
      line: lineNo,
      source,
      risk: safety.level,
      warnings: dedupeStrings(warnings),
      sanitized: sanitizedLine || cutIdx >= 0,
      removed,
    });
    return true;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const rawLine = lines[i];
    const { text: cutLine, removed } = stripInjection(rawLine);
    if (!cutLine) continue;
    const sanitizedLine = removed.length > 0;

    // 1) 줄 앞 불릿/번호 제거
    const head = cutLine.replace(/^[\s>*\-•\d.)\]]+/, '');
    const headTrim = head.replace(/^[`'"]+/, '');

    // 2) 백틱으로 감싼 명령어 우선
    const tickRe = /`\/?\s*([a-z][a-z0-9-]*)([^`]*)`/gi;
    let m: RegExpExecArray | null;
    let foundInBacktick = false;
    while ((m = tickRe.exec(cutLine)) !== null) {
      tryAdd(lineNo, m[1], m[2], cutLine[m.index + 1] === '/' ? 'slash' : 'keyword', removed, sanitizedLine);
      foundInBacktick = true;
    }

    // 3) 줄 시작(불릿 제거 후) 명령어
    const lead = headTrim.match(/^(\/)?\s*([a-z][a-z0-9-]*)([\s\S]*)$/i);
    if (lead) {
      const added = tryAdd(lineNo, lead[2], lead[3], lead[1] ? 'slash' : 'keyword', removed, sanitizedLine);
      if (added) continue;
    }

    // 4) 줄 중간의 `/명령어` (슬래시가 있는 경우만 — 산문 오탐 방지)
    if (!foundInBacktick) {
      const slashRe = /(?:^|\s)\/([a-z][a-z0-9-]*)([\s\S]*)$/i;
      const sm = cutLine.match(slashRe);
      if (sm) tryAdd(lineNo, sm[1], sm[2], 'slash', removed, sanitizedLine, true);
    }

    if (out.length >= MAX_EXTRACT_CANDIDATES) break;
  }

  return out.slice(0, MAX_EXTRACT_CANDIDATES);
}

// ---------------------------------------------------------------------------
// 선택형 AI API 호출 (OpenAI 호환 / Gemini / Anthropic) — 실패 시 호출부에서 규칙 엔진 폴백
// ---------------------------------------------------------------------------

export interface AiCommandConfig {
  kind: 'openai_compat' | 'gemini' | 'anthropic';
  baseUrl: string;
  model: string;
  apiKey?: string;
  connected: boolean;
  label?: string;
}

export interface AiCommandResult {
  ok: boolean;
  commands: string[];
  reason: string;
}

export const DEFAULT_AI_TIMEOUT_MS = 12000;

export const AI_COMMAND_SYSTEM_PROMPT = [
  '너는 마인크래프트 Java Edition 1.20.5+ / 1.21.x 명령어 전문가다.',
  '사용자의 한국어/영어 요청을 서버에서 실행할 수 있는 Java 명령어 1~3줄로만 답하라.',
  '규칙: 슬래시(/)·코드펜스·번호·설명 문장을 붙이지 마라. 한 줄에 명령어 하나만.',
  '대상은 @a(모든 플레이어), @p(가까운 플레이어), @s(자신), @e[type=...,distance=..N] 형식을 쓴다.',
  'Floodgate 모바일(베드락) 유저 닉네임은 앞에 점(.)이 붙는다(예: .Steve).',
  '상태 효과 amplifier 는 0부터 시작한다(레벨 2 → amplifier 1).',
  '위험한 명령(stop, ban, 필터 없는 kill @e, kill @a)은 만들지 마라.',
].join(' ');

export function buildAiCommandMessages(query: string): Array<{ role: 'system' | 'user'; content: string }> {
  return [
    { role: 'system', content: AI_COMMAND_SYSTEM_PROMPT },
    { role: 'user', content: sanitizeText(query).slice(0, 400) },
  ];
}

/** 오류 문구에서 API 키를 마스킹한다 */
export function maskSecret(text: string, secret?: string): string {
  let out = String(text ?? '');
  if (secret && secret.length >= 4) {
    out = out.split(secret).join('***');
  }
  out = out.replace(/(sk-[A-Za-z0-9_-]{6,}|AIza[0-9A-Za-z_-]{10,})/g, '***');
  return out.slice(0, 160);
}

function buildAiRequest(cfg: AiCommandConfig, query: string): { url: string; headers: Record<string, string>; body: unknown } {
  const base = cfg.baseUrl.trim().replace(/\/+$/, '');
  const msgs = buildAiCommandMessages(query);
  const system = msgs[0].content;
  const user = msgs[1].content;
  if (cfg.kind === 'gemini') {
    const root = /\/v1beta(\/|$)/.test(base) ? base.replace(/\/v1beta\/?$/, '') : base;
    const model = cfg.model.trim() || 'gemini-2.0-flash';
    return {
      url: `${root}/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      headers: { 'Content-Type': 'application/json', ...(cfg.apiKey ? { 'x-goog-api-key': cfg.apiKey } : {}) },
      body: {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 256 },
      },
    };
  }
  if (cfg.kind === 'anthropic') {
    const url = /\/v1\/messages$/.test(base) ? base : `${base}/v1/messages`;
    return {
      url,
      headers: {
        'Content-Type': 'application/json',
        'anthropic-version': '2023-06-01',
        ...(cfg.apiKey ? { 'x-api-key': cfg.apiKey } : {}),
      },
      body: { model: cfg.model.trim() || 'claude-sonnet-4-5', max_tokens: 256, system, messages: [{ role: 'user', content: user }] },
    };
  }
  const url = /\/chat\/completions$/.test(base) ? base : `${base}/chat/completions`;
  return {
    url,
    headers: {
      'Content-Type': 'application/json',
      ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
    },
    body: { model: cfg.model.trim() || 'llama3.1', temperature: 0, max_tokens: 256, messages: msgs },
  };
}

function extractAiText(kind: AiCommandConfig['kind'], data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const d = data as Record<string, any>;
  try {
    if (kind === 'gemini') {
      const parts = d?.candidates?.[0]?.content?.parts;
      if (Array.isArray(parts)) return parts.map((p: any) => String(p?.text ?? '')).join('\n');
      return '';
    }
    if (kind === 'anthropic') {
      if (Array.isArray(d?.content)) return d.content.map((c: any) => String(c?.text ?? '')).join('\n');
      return '';
    }
    const content = d?.choices?.[0]?.message?.content;
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) return content.map((c: any) => String(c?.text ?? '')).join('\n');
    return '';
  } catch {
    return '';
  }
}

/**
 * 선택형 AI API 로 커맨드 초안을 요청한다. 절대 throw 하지 않고 `{ok:false, reason}` 을 돌려준다.
 * - apiKey 는 요청 헤더에만 쓰고 reason/로그에 남기지 않는다(maskSecret).
 * - 돌아온 텍스트는 extractCommandsFromText 로 정제해 위험(danger) 명령은 버린다.
 */
export async function requestAiCommandDraft(
  cfg: AiCommandConfig,
  query: string,
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<AiCommandResult> {
  const q = sanitizeText(query);
  if (!q) return { ok: false, commands: [], reason: '요청이 비어 있어요' };
  if (!cfg.connected) return { ok: false, commands: [], reason: 'AI 미연결' };
  const base = cfg.baseUrl.trim();
  if (!/^https?:\/\//i.test(base) || /\s/.test(base)) {
    return { ok: false, commands: [], reason: 'AI API 주소 형식이 올바르지 않아요' };
  }
  const fetchImpl = opts.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) return { ok: false, commands: [], reason: '이 환경에서는 fetch 를 쓸 수 없어요' };

  const timeoutMs = opts.timeoutMs ?? DEFAULT_AI_TIMEOUT_MS;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const { url, headers, body } = buildAiRequest(cfg, q);
    const res = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller?.signal,
    });
    if (!res.ok) {
      return { ok: false, commands: [], reason: maskSecret(`AI 응답 오류 (HTTP ${res.status})`, cfg.apiKey) };
    }
    let data: unknown;
    try {
      data = await res.json();
    } catch {
      return { ok: false, commands: [], reason: 'AI 응답을 해석하지 못했어요 (JSON 아님)' };
    }
    const text = extractAiText(cfg.kind, data);
    if (!text.trim()) return { ok: false, commands: [], reason: 'AI 응답에 명령어가 없어요' };
    const candidates = extractCommandsFromText(text);
    const safe = candidates.filter((c) => c.risk !== 'danger').map((c) => c.command);
    if (safe.length === 0) {
      if (candidates.length > 0) return { ok: false, commands: [], reason: 'AI 가 위험한 명령만 제시해 사용하지 않았어요' };
      return { ok: false, commands: [], reason: 'AI 응답에서 유효한 커맨드를 찾지 못했어요' };
    }
    return { ok: true, commands: safe.slice(0, 3), reason: '' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const reason = /abort/i.test(msg) || (err instanceof Error && err.name === 'AbortError')
      ? 'AI 응답 시간 초과'
      : maskSecret(msg || '네트워크 오류', cfg.apiKey);
    return { ok: false, commands: [], reason };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
