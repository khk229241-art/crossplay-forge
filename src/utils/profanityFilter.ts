/**
 * 서버 이름(serverName) · 서버 소개 문구(motd) · 링크 이름(초대 주소/도메인/슬러그/별칭)
 * 비속어/은어/성적 표현/혐오/가족 지칭(패드립) 자동 차단 필터 (v2 대폭 강화)
 *
 * - 웹 앱(브라우저)과 서버(server.ts), PC 패키지(viewer.py · dashboard.html)가 같은 기준을 씁니다.
 * - 목록은 공개된 오픈소스 한국어/영어 금칙어 목록(LDNOOBW ko·en, korean-profanity-resources,
 *   korean-bad-words 등)과 널리 알려진 커뮤니티 은어·성드립·우회 표기를 참고해 정리한
 *   결정론적(규칙 기반) 사전입니다. (디시·레딧·펨코 직접 크롤링/학습 없음)
 * - 검사 전 정규화(병행 채널 — 서로 섞지 않아 정상 영문 단어 오탐을 막습니다):
 *   1) NFKC · 소문자 · 제로폭/보이지 않는 문자 제거 · 유니코드 호모글리프(키릴/그리스) 치환
 *   2) 호환 자모(ㅅㅣ발 등)를 음절(시발)로 조합
 *   3) 공백·특수문자·숫자 제거, 같은 글자 반복 축소(ㅅㅅㅂ → ㅅㅂ, fuuuck → fuck)
 *   4) 초성/자모만 입력한 우회(ㅅㅂ, ㄴㄱㅁ, ㅁㅊ, ㅅㅅ, ㅂㅈ, ㅈㅈ 등)와 한글 비속어·은어·성적 표현 검사
 *   5) 우회 표기: ㅅ1발·ㅆ1발·ㅅ|발·ㅅl발·ㅅ!발(자모에 숫자/기호/영문 섞기), 두벌식 영문 타자(tlqkf → 시발),
 *      야민정음/축약(보ㅈ, 자ㅈ, 섹ㅅ), 영문 leet(p0rn, s3x, b1tch), 점/공백으로 끊은 영문(f.u.c.k) 검사
 *   6) 한영·숫자·시각/음가 결합 우회(foldMixedObfuscation):
 *      OH/oh/0H/o1/Oㅐ/Oㅔ → 애 (OH비 → 애비, OH미 → 애미), ae → 애 (ae비 → 애비),
 *      엄m → 엄마, 어m니 → 어머니, 애b/애p → 애비, 병s → 병신, ㅂr보 → 바보, ㅁ1친 → 미친
 * - 정상 이름(예: "우리들의 크로스플레이 서버", "My Cool Server 2026", "scunthorpe", "assess",
 *   "class server", "passion", "노모드 서버", "사발면 서버", "ohio-craft", "ohm-server", "echo-world",
 *   "john-server", "1.21.1-modpack")은 통과해야 합니다.
 */

export type ProfanityCategory =
  | 'profanity'
  | 'hate'
  | 'family'
  | 'jamo'
  | 'latin'
  | 'slang'
  | 'sexual';

export interface ProfanityMatch {
  /** 감지된 목록 항목(또는 초성/자모 패턴) */
  term: string;
  category: ProfanityCategory;
}

export interface ProfanityResult {
  blocked: boolean;
  matches: ProfanityMatch[];
  /** 차단 시 사용자에게 보여 주는 안내 문구 (차단되지 않았으면 null) */
  reason: string | null;
}

export const PROFANITY_BLOCK_MESSAGE =
  '부적절한 표현(비속어·은어·혐오·가족 지칭/패드립 및 우회 결합 표현)은 서버 이름·소개 문구·링크 이름에 사용할 수 없습니다.';

/** 한글 비속어·욕설 (정규화된 문자열에서 부분 일치로 검사) */
const KOREAN_PROFANITY = [
  // 기존 목록
  '시발', '씨발', '시팔', '씨팔', '씨빨', '시빨', '슈발', '슈벌', '쉬발', '쉬벌',
  '씹', '씹할', '씹년', '씹새', '씹창', '씹덕', '좆', '좆같', '좆나', '좆만', '좆밥',
  '개좆', '개씨발', '개시발', '병신', '빙신', '븅신', '또라이', '지랄', '지랄년',
  '개새끼', '새끼', '개년', '개놈', '개같', '개소리', '미친놈', '미친년', '미친새',
  '엿먹', '엿같', '염병', '옘병', '니미럴', '니미', '뻐큐', '빡대가리', '대가리',
  '호로새끼', '후레자식', '개쌍놈', '쌍놈', '쌍년', '개또라이', '또라이년',
  '꺼져', '닥쳐', '죽어라', '귀하신', '닭쳐', '존나', '존맛', '존잘', '졸라',
  // 확장: 비속어·비하 표현
  '미친', '좃', '개좃', '개죷', '개자식', '개차반', '개쓰레기', '개등신', '개병신',
  '개지랄', '개잡년', '개걸레', '개십', '개십새', '개십세', '개시키', '개호로', '개쌍년',
  '병쉰', '병싄', '벵신', '뱅신', '붕신', '븅딱', '븅따', '빙쉰', '븅새끼',
  '도라이', '똘아이', '떠라이', '돌대가리', '돌머리', '돌아이', '머저리',
  '등신', '등쉰', '덩신', '덩쉰', '닭대가리', '닭대갈', '새대가리', '쇠대가리', '대갈통', '대갈빡',
  '뒤져라', '뒈져', '뒈져라', '뒤질래', '뒈질래', '디져라', '디질래', '자살해', '뒤지고싶',
  '닥처', '닥쵸', '닥춰', '닦처', '닦쳐', '꺼져라', '조낸', '존내', '존만', '존나게',
  '쌔끼', '쌔키', '쉐끼', '쉑끼', '쉑', '새꺄', '쌔꺄', '쉐꺄', '쌍넘', '쌍뇬',
  '호로자식', '후레아들', '지랄병', '지랄맞', '미친뇬', '미친련',
  // 시발·씨발 발음 변형
  '시벌', '시블', '시볼', '시불', '시부랄', '시부럴', '시브랄', '시펄', '시뻘', '시뽈', '시뿔',
  '씨뻘', '씨블', '씨볼', '씨불', '씨부랄', '씨부럴', '씨브랄', '씨펄', '씨뽈', '씨뿔', '씨뱅',
  '쉬팔', '쉬펄', '쉽발', '쉽팔', '쉽빨', '쉽새', '쉽창', '쉽질', '쉽알',
  '슈팔', '슈펄', '스발', '스벌', '스팔', '쓰발', '쓰벌', '쓰팔', '쒸발', '쒸벌', '쒸팔', '쒸빨',
  '싯발', '싯팔', '싀발', '싀팔',
  // v2 추가: 변형·결합 욕설
  '개새기', '개세끼', '개쉐끼', '개쌔끼', '개쉑', '개쉑기', '개새꺄', '개쉐이', '개새이',
  '쉐기', '쉑년', '쉐이년', '쉐이놈', '개새끼야', '새끼야',
  '썅놈', '썅년', '개썅', '개썅놈', '개썅년',
  '좃같', '좆까', '좆꼬', '좆물', '좆판', '좆집', '좆빨', '좆쳐',
  '씹좆', '씹구멍', '씹빨', '씹탱', '씹떡', '씹질', '씹년아',
  '지랄하', '지랄떨', '개뿔', '쥐뿔', '개뿔도', '쥐뿔도',
  '뒤져', '죽어버', '죽고싶', '자살', '쳐먹', '쳐죽', '때려죽',
  '개노답', '노답년', '개한심', '개멍청', '개바보',
];

/** 커뮤니티 은어·비하 슬랭 */
const KOREAN_SLANG = [
  '찐따', '찐따새끼', '찐따년', '찐따놈', '꼬라지', '꼴통', '꼴값', '꼴갑',
  '양아치', '양아치새끼', '인간쓰레기', '인간말종', '똥꼬', '싸이코', '사이코',
  '버러지', '썩을놈', '썩을년', '잡종새끼',
  // v2 확장
  '노답', '한심', '저능', '저능아', '멍청', '멍청이', '멍충', '멍충이', '멍텅구리',
  '바보', '찌질', '찌질이', '쫄보', '쫄랑이', '똘추', '똘마니', '쓰레기',
  '얼간이', '천치', '백치', '왕따', '사기꾼', '관종', '오지랖', '주둥이',
  '겁쟁이', '겁보', '꼰대', '꼰대충', '꼴좋', '꼴사나', '꼴보기', '허접', '허접새끼',
  '댕청', '댕청이', '띵신', '띵청', '빡통', '빡통년', '한심충',
];

/** 혐오·비하 표현 */
const KOREAN_HATE = [
  // 기존 목록
  '김치녀', '김치남', '한남충', '한녀충', '메갈', '워마드', '틀딱', '급식충', '맘충',
  '충청', '짱깨', '쪽바리', '양놈', '흑형', '장애인새끼', '정신병자', '페미년', '페미충',
  // 확장
  '된장녀', '김치년', '김치충', '메갈년', '메갈충', '워마녀', '틀딱충',
  '애자년', '애자놈', '애자새끼', '찐빠', '깜둥이', '검둥이', '짱개', '쪽발이', '조센징',
  '홍어년', '홍어놈', '홍어충', '전라디언', '장애년', '장애놈', '장애충', '일본놈', '일본년',
  // v2 추가
  '애자', '여혐', '남혐', '혐오', '인종차별', '성차별', '지역비하', '일베충', '일베년',
  '경상디언', '백인충', '백인년', '장애인놈', '장애인년', '장애인충', '나치', '히틀러',
  '니거', '중국놈', '중국년', '깜둥년', '깜둥놈', '검둥년', '검둥놈', '틀딱년', '맘충년',
];

/** 부모님·가족 지칭 / 패드립 (직접·우회 단어) */
const KOREAN_FAMILY = [
  // 기존 목록
  '어머니', '엄마', '애미', '애비', '엠창', '엠생', '엄창', '느금마', '느금', '느개비',
  '니엄마', '니엄', '니애미', '니애비', '노애미', '노모', '모친', '부친', '엄빠', '아빠',
  '아버지', '부모님',
  // 확장
  '느그엄마', '느그애미', '느그애비', '느그에미', '느그에비', '너거애미', '너거애비',
  '너거어마이', '너거에미', '너거에비', '뉘미랄', '뉘미럴', '니머럴', '니매럴', '니매랄',
  '니미랄', '니미롤', '애미년', '애비년', '애미새', '애비새',
  // v2 추가: 가족 지칭·결합/변형/우회 표기
  '어머님', '할머니', '할아버지', '느그', '니애', '너엄', '너애',
  '느그아버지', '느그아빠', '느그어머니', '느그엄', '느그애', '느금엄마', '느금아비',
  '어머니없', '엄마없', '애비없', '애미없', '애미뒤', '애비뒤', '엄마뒤', '어머니뒤',
  '호로', '후레', '패드립', '니엄빠', '니애비년', '니애미년', '느그부모',
  '애미충', '애비충', '엄마충', '아빠충', '어머니충', '엄빠충', '애창년', '애창놈',
];

/**
 * 패드립 조합 패턴: (누구|니|너네|너희|니네|네|쟤|걔|그놈|이놈|느그|너거|느금|너엄|너애|니애|니엄)
 * + (가족 지칭)
 */
const FAMILY_PREFIXES = [
  '누구', '니네', '너네', '너희', '느그', '너거', '느금', '너엄', '너애', '니애', '니엄',
  '니', '네', '쟤', '걔', '그놈', '이놈',
];
const FAMILY_TARGETS = [
  '어머니', '어머님', '엄마', '애미', '애비', '아비', '에미', '에비', '어미', '아버지', '아빠',
  '모친', '부친', '부모', '가족', '할매', '할배', '할머니', '할아버지', '누나', '형', '동생',
];

/** 성드립 / 음란·성적 비하 표현 */
const KOREAN_SEXUAL = [
  '섹스', '섹쓰', '섹쑤', '섹녀', '섹걸', '섹기', '섹끼', '섹보지', '섹파트너', '섹하자', '섹하장',
  '섹티쉬', '섹남', '섹마', '섹수',
  '야애니', '야설', '음란', '음란물', '음담패설', '포르노', '뽀르노', '뻐르노', '헨타이',
  '성인물', '성인방송', '성인용품', '성욕', '성폭행', '성폭력', '성관계', '성경험', '성체위',
  '강간', '윤간', '근친', '근친상간', '수간섹스', '스와핑', '난교', '매춘', '사창가', '룸섹스',
  '조건만남', '성매매', '원조교제', '몸파는', '몸파라',
  '창녀', '창부', '갈보', '잡년', '걸레년', '화냥년', '계집년', '암캐', '변태', '변녀', '변섹',
  '색녀', '색마', '색걸', '색골', '색귀', '색뀌',
  '보쥐', '뽀지', '뽀쥐', '보오지', '뽀져', '보져', '자쥐',
  '딸딸이', '딸따리', '딸치', '딸순이', '딸녀', '자위행위', '자위질', '자위기구',
  '사까시', '사까쉬', '사카시', '사카씨', '빠구리', '빠꾸리', '빠구뤼',
  '젖탱이', '젖탱', '가슴빨아', '가슴핥아', '가슴빨어', '가슴만져', '몰카', '오나홀',
  '펠라치오', '커닐링구스', '오르가즘', '로리타', '로리콘', '쇼타콘', '로리물',
  '핸드잡', '풋잡', '누드사진', '누드화보', '알몸사진',
  '개보지', '니조개', '쌍보지', '백보지', '굿보지', '보지털', '자지털',
  // v2 추가
  '야한', '야한사진', '야한영상', '애널섹스', '펠라', '커닐',
  '리벤지포르노', '불법촬영', '딥페이크', '성희롱', '성추행', '성고문',
  '성인영상', '성인사이트', '성인웹툰', '성인만화', '성인잡지',
  '야외노출', '노출증', '음란행위', '공공장소성행위', '성기노출',
  '섹스하자', '섹스영상', '섹스사진', '야동사이트', '야동사진',
];

/**
 * 짧거나 일상 단어와 겹치기 쉬운 항목은 '단어 경계(토큰 시작/끝)'에서만 차단한다.
 * 예: "정보 지원" → 합친 문자열에 '보지'가 들어가지만 단어 내부이므로 통과,
 *     "보지 서버" / "보지년" / "개보지" → 시작 또는 끝이므로 차단.
 */
const BOUNDARY_TERMS: Array<{ term: string; category: ProfanityCategory }> = [
  { term: '보지', category: 'sexual' },
  { term: '자지', category: 'sexual' },
  { term: '후장', category: 'sexual' },
  { term: '거유', category: 'sexual' },
  { term: '빈유', category: 'sexual' },
  { term: '야동', category: 'sexual' },
  { term: '색스', category: 'sexual' },
  { term: '색쓰', category: 'sexual' },
  { term: '새키', category: 'profanity' },
  { term: '새킈', category: 'profanity' },
  { term: '상년', category: 'profanity' },
  { term: '상놈', category: 'profanity' },
  { term: '니어미', category: 'family' },
  { term: '니에미', category: 'family' },
  { term: '니에비', category: 'family' },
  { term: '폐급', category: 'slang' },
  { term: '존예', category: 'slang' },
  { term: '존멋', category: 'slang' },
  { term: '존좋', category: 'slang' },
  { term: '존못', category: 'slang' },
  { term: '존웃', category: 'slang' },
  // v2 추가: 가족 지칭(정상 단어와 겹치지 않게 경계에서만)
  { term: '누나', category: 'family' },
  { term: '동생', category: 'family' },
  { term: '가족', category: 'family' },
  { term: '부모', category: 'family' },
  { term: '할매', category: 'family' },
  { term: '할배', category: 'family' },
  { term: '조부', category: 'family' },
  { term: '조모', category: 'family' },
  { term: '아비', category: 'family' },
  { term: '어미', category: 'family' },
  { term: '고아', category: 'family' },
  { term: '고모', category: 'family' },
  { term: '형제', category: 'family' },
  { term: '자매', category: 'family' },
  { term: '삼촌', category: 'family' },
  { term: '형아', category: 'family' },
  { term: '형님', category: 'family' },
  // v2 추가: 슬랭·성적(경계에서만)
  { term: '호구', category: 'slang' },
  { term: '자위', category: 'sexual' },
  { term: '야사', category: 'sexual' },
  { term: '걸레', category: 'sexual' },
];

/** 숫자가 포함된 금칙어는 숫자를 보존한 압축 채널에서 검사한다. */
const DIGIT_TERMS: Array<{ term: string; category: ProfanityCategory }> = [
  { term: '19금', category: 'sexual' },
  { term: '18금', category: 'sexual' },
];

/**
 * v2: 한두 글자라 일반 단어 내부에 우연히 들어가기 쉬운 가족 호칭·축약어는
 * '토큰 전체가 정확히 일치'할 때만 차단한다. (형식·이모티콘·칼로리·한남동·애널리스트·야스오 등 보호)
 */
const EXACT_TERMS: Array<{ term: string; category: ProfanityCategory }> = [
  { term: '형', category: 'family' },
  { term: '이모', category: 'family' },
  { term: '에미', category: 'family' },
  { term: '에비', category: 'family' },
  { term: '애창', category: 'family' },
  { term: '한남', category: 'hate' },
  { term: '한녀', category: 'hate' },
  { term: '야스', category: 'sexual' },
  { term: '애널', category: 'sexual' },
  { term: '로리', category: 'sexual' },
];

/** 정상 단어 안에 우연히 겹치는 경우를 제거할 허용 표현 (매칭 전에 삭제) */
const SAFE_WORDS = [
  '노모드', '시발점', '보지마', '보지않', '보지못', '보지도', '자지러', '자지않', '자지못', '자지마',
  '섹션', '섹터', '등신대', '애자일', '폐급수', '수간호사', '유모차',
];

/** 초성·자모만으로 입력한 우회 표기 (호환 자모가 연속으로 나온 경우) */
const JAMO_BLOCKED = [
  'ㄴㄱㅁ', 'ㄴㄱㅂ', 'ㄴㅇㅁ', 'ㄱㅅㄲ', 'ㅅㅂ', 'ㅆㅂ', 'ㅅㅍ', 'ㅆㅍ', 'ㅂㅅ', 'ㅈㄹ',
  'ㅅㄲ', 'ㅈㄴ', 'ㅈ같', 'ㄲㅈ', 'ㅇㅊ', 'ㅇㅅ', 'ㅇㅁ', 'ㅄ', 'ㅆㅅ', 'ㄴㅁ',
  'ㅁㅊ', 'ㅅㅅ', 'ㅂㅈ', 'ㅈㅈ',
  // v2 추가
  'ㅁㅊㄴ', 'ㅅㅂㄴ', 'ㅅㅂㄹ', 'ㅆㅂㄴ', 'ㅆㅂㄹ', 'ㅈㄹㅂ', 'ㅂㅅㄴ',
  'ㅂㅅㄹ', 'ㅁㅊㅅㄲ', 'ㅈㄴㅅㄲ', 'ㄱㅅㄲㅇ', 'ㅅㅂㅅㄲ', 'ㅆㅂㅅㄲ',
];

/** 음절 + 자모 약어가 섞인 우회 표기 (예: 섹ㅅ, 보ㅈ, 자ㅈ, ㅅ발) — 한글/자모를 모은 문자열에서 검사 */
const MIXED_BLOCKED: Array<{ pattern: string; category: ProfanityCategory }> = [
  { pattern: '섹ㅅ', category: 'sexual' },
  { pattern: '섹ㅆ', category: 'sexual' },
  { pattern: '보ㅈ', category: 'sexual' },
  { pattern: '자ㅈ', category: 'sexual' },
  // v2 추가: 모음 없이 자음+음절로 쓴 욕설
  { pattern: 'ㅅ발', category: 'profanity' },
  { pattern: 'ㅆ발', category: 'profanity' },
  { pattern: 'ㅅ빨', category: 'profanity' },
  { pattern: 'ㅆ빨', category: 'profanity' },
  { pattern: '씨ㅂ', category: 'profanity' },
  { pattern: '시ㅂ', category: 'profanity' },
  { pattern: '좃ㅈ', category: 'sexual' },
  { pattern: 'ㅈ같', category: 'profanity' },
];

/**
 * 영문 비속어·성적 표현·혐오 표현·한국어 로마자 표기.
 * - 단어(토큰) 단위 정확 일치를 기본으로 하고,
 *   2개 이상 토큰을 합쳐야 만들어지는 경우(예: f.u.c.k, s h i t)에만 경계를 가로지르는 부분 일치를 허용한다.
 *   이렇게 해야 scunthorpe(cunt) · assess · class(ass) · passion · grape(rape) · analysis(anal) ·
 *   cocktail(cock) 같은 정상 영문 단어를 차단하지 않는다.
 */
const ENGLISH_WORDS = [
  // 기존 목록
  'fuck', 'fucking', 'fucker', 'fucked', 'motherfucker', 'motherfuck', 'fck', 'fuk',
  'shit', 'shitty', 'bullshit', 'shithole',
  'bitch', 'bitches', 'bitching', 'sonofabitch',
  'bastard', 'bastards', 'asshole', 'assholes', 'dumbass', 'jackass',
  'dick', 'dickhead', 'cock', 'cunt', 'pussy', 'whore', 'slut', 'twat', 'wanker',
  'bollocks', 'prick',
  'nigger', 'nigga', 'niggers', 'faggot', 'fag', 'fags', 'retard', 'retarded',
  'porn', 'rape', 'nazi', 'hitler', 'kkk',
  'sexy', 'sex', 'boobs', 'penis', 'vagina',
  // 확장: 욕설·비속어
  'fucks', 'fuckers', 'fuckin', 'fukin', 'fuks', 'fuking', 'fcking', 'fcuk', 'fcuking', 'phuck', 'fux',
  'motherfuckers', 'motherfucking', 'clusterfuck', 'fuckface', 'fuckhead', 'fuckboy', 'fuckwit',
  'fucktard', 'fucktards', 'fuckstick', 'fuckoff', 'fuckyou', 'fucku', 'fuckme', 'fuckall', 'fuckery',
  'shits', 'shittier', 'shittest', 'shithead', 'shitheads', 'shitface', 'shitbag', 'shitbags',
  'shitholes', 'shitting', 'bullshitting', 'bullshitter', 'horseshit', 'dipshit', 'dipshits',
  'batshit', 'apeshit', 'pieceofshit', 'shitstain', 'shitlord',
  'bitchy', 'bitched', 'bitchass', 'bitchface', 'sonofabitches', 'bitchslap',
  'ass', 'asses', 'arse', 'arses', 'arsehole', 'arseholes', 'asshat', 'asshats', 'asswipe', 'asswipes',
  'asslick', 'asslicker', 'assfuck', 'assfucker', 'assclown', 'asscrack', 'assmunch', 'smartass',
  'dumbasses', 'jackasses', 'fatass', 'hardass', 'lardass', 'kissass',
  'dicks', 'dickheads', 'dickface', 'dickwad', 'dickweed', 'dickhole', 'dickless', 'bigdick',
  'cockhead', 'cocks', 'cocksucker', 'cocksuckers', 'cockface', 'cockbite', 'blackcock', 'bigcock',
  'dildo', 'dildos', 'schlong', 'pricks', 'prickface', 'twats', 'twatface', 'wank', 'wanks', 'wanking',
  'wankers', 'knobhead', 'bellend', 'bollock',
  'cunts', 'cuntface', 'cunthead', 'cuntlicker', 'cuntshit', 'pussies', 'pussylicker', 'pussylover',
  'pussyfucker', 'pussydestroyer', 'whorehouse', 'whores', 'whoring', 'sluts', 'slutty', 'slutting',
  'slutbag', 'twatwaffle', 'skank', 'skanks', 'skanky',
  // 확장: 성적 표현
  'sexual', 'sexually', 'sexuality', 'sexcam', 'sexting', 'sext', 'sexts', 'sexo', 'sexgod', 'sextoy',
  'sextoys', 'sexshop', 'sexvideo', 'sexvideos', 'sexporn',
  'porno', 'pornography', 'pornhub', 'pornstar', 'pornstars', 'pornographic', 'nsfw', 'xxx',
  'hentai', 'ecchi', 'yaoi', 'yiff', 'yiffy',
  'fap', 'faps', 'fapping', 'fapped', 'fapper', 'fappers',
  'cum', 'cums', 'cumming', 'cumshot', 'cumshots', 'cumslut', 'cumdump', 'cumstain', 'cumface',
  'cumdumpster', 'jizz', 'jizzes', 'jizzed', 'orgasm', 'orgasms', 'orgasmic',
  'masturbate', 'masturbates', 'masturbating', 'masturbation', 'masturbator',
  'blowjob', 'blowjobs', 'handjob', 'handjobs', 'footjob', 'rimjob', 'rimjobs', 'deepthroat',
  'threesome', 'foursome', 'gangbang', 'gangbangs', 'gangrape',
  'rapes', 'raped', 'raping', 'rapist', 'rapists', 'molest', 'molester', 'molested', 'incest',
  'pedophile', 'pedophilia', 'paedophile', 'pedophiles', 'pedo', 'pedos', 'lolicon', 'shotacon',
  'bdsm', 'bondage', 'fetish', 'fetishes', 'swinger', 'swingers', 'orgy', 'orgies', 'creampie',
  'creampies', 'bukkake', 'fellatio', 'cunnilingus', 'anilingus', 'anal', 'anus', 'semen', 'sperm',
  'horny', 'hornier', 'nude', 'nudes', 'nudity', 'doggystyle', 'milf', 'milfs', 'bbw', 'gilf', 'dilf',
  'clit', 'clits', 'clitoris', 'vulva', 'vulvas', 'labia', 'nipple', 'nipples', 'boob', 'boobies',
  'booby', 'tits', 'titties', 'titty', 'tittie', 'bigtits', 'bigboobs', 'areola', 'areolae',
  'ballsack', 'ballsacks', 'shemale', 'shemales', 'tranny', 'trannies', 'futanari', 'pegging',
  'rimming', 'sodomy', 'sodomize', 'bestiality', 'zoophilia', 'necrophilia',
  // 확장: 혐오·비하 표현
  'niggas', 'nigglet', 'nigglets', 'faggots', 'faggotry', 'fagot', 'fagots', 'retards', 'retardedly',
  'retarding', 'trannies', 'dyke', 'dykes', 'kike', 'kikes', 'spic', 'spics', 'chink', 'chinks',
  'wetback', 'wetbacks', 'beaner', 'beaners', 'coon', 'coons', 'darkie', 'darkies', 'towelhead',
  'towelheads', 'raghead', 'ragheads', 'honky', 'honkies', 'gook', 'gooks', 'paki', 'pakis', 'spaz',
  'spazz', 'spastic', 'mongoloid', 'mongoloids', 'neonazi', 'neonazis', 'nazis', 'swastika',
  'whitepower', 'whitesupremacy', 'heilhitler', 'kys',
  // 한국어 로마자·타자 우회
  'sibal', 'sipal', 'ssibal', 'ssipal', 'shibal', 'siball', 'sibalnom', 'byungsin', 'byeongsin',
  'byungshin', 'byeongshin', 'jiral', 'jirall', 'jiralnom', 'jotgat', 'jot', 'jotna', 'jonna',
  'jondda', 'gaesaekki', 'gaesekki', 'gaeseggi', 'gaesakki', 'gyesaekki', 'aemi', 'eomma', 'appa',
  'ssibalnom',
  // v2 추가: 영문 욕설·비하·성적·축약
  'fack', 'facking', 'facker', 'fackers', 'fucknut', 'fucknuts', 'fuckstain', 'fuckstains',
  'fuckholes', 'fuckwad', 'fuckwits', 'fuckup', 'fuckups', 'fuckshit', 'fuckers', 'fuckface',
  'bullcrap', 'crap', 'crappy', 'crapper', 'biatch', 'biatches',
  'damn', 'damned', 'goddamn', 'goddamned',
  'idiot', 'idiots', 'idiotic', 'idiotically', 'moron', 'morons', 'moronic',
  'stupid', 'stupider', 'stupidest', 'stupidity', 'dumb', 'dumber', 'dumbest',
  'loser', 'losers', 'dork', 'dorks', 'dorky', 'noob', 'noobs', 'noobish',
  'suck', 'sucks', 'sucked', 'sucker', 'suckers', 'suckmy', 'suckme', 'suckit',
  'scum', 'scumbag', 'scumbags',
  'wtf', 'stfu', 'gtfo', 'killyourself', 'killyourselves',
  'bimbo', 'bimbos', 'boner', 'boners', 'thot', 'thots', 'cuck', 'cucks', 'incel', 'incels',
  'paedo', 'paedos', 'loli', 'lolis', 'shota', 'shotas',
  'jerkoff', 'jackoff', 'titjob', 'titfuck', 'onlyfans',
  'kraut', 'krauts', 'wop', 'wops', 'dago', 'dagos', 'guido', 'guidos', 'whitetrash',
  // v2 추가: 한국어 로마자
  'aebi', 'nimiral', 'nimir', 'nimilal', 'neogeum', 'neogeumma', 'neogeur',
  'gaejot', 'ssibaru', 'sibaru', 'sibarnom', 'jiralnom', 'ssibalnyun', 'gaenyeon', 'appaya',
];

/** 경계를 가로지르는 부분 일치 검사에 쓰는 최소 길이 */
const ENGLISH_CROSS_MIN_LEN = 3;

// 유니코드 한글 자모 조합 표
const CHOSEONG = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'.split('');
const JUNGSEONG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'.split('');
const JONGSEONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

/** 두벌식 키보드로 한글을 영문 자판에 잘못 친 경우 (예: tlqkf → 시발, djajsl → 어머니) */
const QWERTY_TO_JAMO: Record<string, string> = {
  q: 'ㅂ', w: 'ㅈ', e: 'ㄷ', r: 'ㄱ', t: 'ㅅ', y: 'ㅛ', u: 'ㅕ', i: 'ㅑ', o: 'ㅐ', p: 'ㅔ',
  a: 'ㅁ', s: 'ㄴ', d: 'ㅇ', f: 'ㄹ', g: 'ㅎ', h: 'ㅗ', j: 'ㅓ', k: 'ㅏ', l: 'ㅣ',
  z: 'ㅋ', x: 'ㅌ', c: 'ㅊ', v: 'ㅍ', b: 'ㅠ', n: 'ㅜ', m: 'ㅡ',
};

/** 키릴·그리스 등 유사 문자(호모글리프)를 라틴 소문자로 접는다 (оh비 → oh비 → 애비) */
const HOMOGLYPH_MAP: Record<string, string> = {
  // 키릴
  'а': 'a', 'в': 'b', 'е': 'e', 'ё': 'e', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o', 'р': 'p',
  'с': 'c', 'т': 't', 'у': 'y', 'х': 'x', 'ѕ': 's', 'і': 'i', 'ї': 'i', 'ј': 'j', 'ԁ': 'd',
  'ԛ': 'q', 'ԝ': 'w', 'ѡ': 'w', 'һ': 'h', 'ӏ': 'l', 'и': 'u', 'п': 'n', 'г': 'r', 'б': 'b',
  // 그리스
  'α': 'a', 'β': 'b', 'γ': 'y', 'δ': 'd', 'ε': 'e', 'ζ': 'z', 'η': 'n', 'θ': 'o', 'ι': 'i',
  'κ': 'k', 'λ': 'n', 'μ': 'm', 'ν': 'v', 'ξ': 'e', 'ο': 'o', 'π': 'p', 'ρ': 'p', 'σ': 's',
  'ς': 's', 'τ': 't', 'υ': 'u', 'φ': 'f', 'χ': 'x', 'ψ': 'y', 'ω': 'w',
};

const INVISIBLE_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u180E]/g;
const HANGUL_JAMO_RE = /[가-힣ㄱ-ㅎㅏ-ㅣ]/;
const HANGUL_JAMO_CHAR_CLASS = '[가-힣ㄱ-ㅎㅏ-ㅣ]';

/**
 * NFKC 는 호환 자모(ㅅㅂ)를 조합용 자모(U+1109, U+1107)로 바꿔 버린다.
 * 그래서 NFKC 뒤에 다시 호환 자모(ㄱ~ㅎ, ㅏ~ㅣ)로 되돌린 뒤 음절 조합·초성 검사를 한다.
 */
/** NFKC 가 호환 겹받침(ㅄ·ㄳ·ㄵ …)을 고립 자모(U+1121 등)로 바꿔 버리는 것을 되돌리는 역방향 표 */
const JONGSEONG_NFKC_BACKMAP: Record<number, string> = (() => {
  const map: Record<number, string> = {};
  for (const j of JONGSEONG) {
    if (!j || Array.from(j).length !== 1) continue;
    const nk = j.normalize('NFKC');
    const chars = Array.from(nk);
    if (chars.length === 1) map[nk.charCodeAt(0)] = j;
  }
  return map;
})();

function restoreCompatJamo(text: string): string {
  return text
    .replace(/[\u1100-\u1112]/g, (c) => CHOSEONG[c.charCodeAt(0) - 0x1100] ?? c)
    .replace(/[\u1113-\u115F]/g, (c) => JONGSEONG_NFKC_BACKMAP[c.charCodeAt(0)] ?? c)
    .replace(/[\u1161-\u1175]/g, (c) => JUNGSEONG[c.charCodeAt(0) - 0x1161] ?? c)
    .replace(/[\u11A8-\u11C2]/g, (c) => JONGSEONG[c.charCodeAt(0) - 0x11a8 + 1] ?? c);
}

function composeJamo(text: string): string {
  const chars = Array.from(text);
  const out: string[] = [];
  let i = 0;
  while (i < chars.length) {
    const c = chars[i];
    const choIdx = CHOSEONG.indexOf(c);
    const jungIdx = choIdx >= 0 && i + 1 < chars.length ? JUNGSEONG.indexOf(chars[i + 1]) : -1;
    if (choIdx >= 0 && jungIdx >= 0) {
      let jongIdx = 0;
      if (i + 2 < chars.length) {
        const cand = JONGSEONG.indexOf(chars[i + 2]);
        if (cand > 0) {
          const next = i + 3 < chars.length ? JUNGSEONG.indexOf(chars[i + 3]) : -1;
          // 뒤에 모음 자모가 오면 그 자음은 다음 음절의 초성으로 남긴다 (ㅅㅣㅂㅏㄹ → 시발)
          if (next < 0) {
            jongIdx = cand;
          }
        }
      }
      const code = 0xac00 + (choIdx * 21 + jungIdx) * 28 + jongIdx;
      out.push(String.fromCharCode(code));
      i += jongIdx > 0 ? 3 : 2;
    } else {
      out.push(c);
      i += 1;
    }
  }
  return out.join('');
}

function collapseRepeats(text: string): string {
  let prev = '';
  let out = '';
  for (const ch of text) {
    if (ch !== prev) out += ch;
    prev = ch;
  }
  return out;
}

/** 'ㅇ' 초성 + 앞 음절과 같은 모음인 채움 음절(시이 → 시)을 제거 */
function stripFillerSyllables(text: string): string {
  const out: string[] = [];
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const idx = code - 0xac00;
      const cho = Math.floor(idx / 588);
      const jung = Math.floor((idx % 588) / 28);
      if (cho === 11 && out.length > 0) {
        const prevCode = out[out.length - 1].charCodeAt(0);
        if (prevCode >= 0xac00 && prevCode <= 0xd7a3) {
          const prevJung = Math.floor(((prevCode - 0xac00) % 588) / 28);
          if (prevJung === jung) continue;
        }
      }
    }
    out.push(ch);
  }
  return out.join('');
}

function leetToLetters(text: string): string {
  return text
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/8/g, 'b')
    .replace(/9/g, 'g')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/!/g, 'i')
    .replace(/€/g, 'e');
}

/** 보조 leet 복원: 1을 l 로도 읽는다 (s1ut → slut) */
function leetAltSimple(text: string): string {
  return text
    .replace(/0/g, 'o')
    .replace(/1/g, 'l')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/8/g, 'b')
    .replace(/9/g, 'g')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/!/g, 'i')
    .replace(/€/g, 'e');
}

/** 호모글리프(키릴/그리스 유사 문자)를 라틴 문자로 접는다 */
export function foldHomoglyphs(text: string): string {
  let out = '';
  for (const ch of text) out += HOMOGLYPH_MAP[ch] ?? ch;
  return out;
}

/**
 * 한영·숫자·시각/음가 결합 우회를 한글 음가로 접는다.
 * - OH / oh / 0H / 0h / o1 / oㅣ / oㅐ / oㅔ → 애  (OH비 → 애비, OH미 → 애미)
 * - ae → 애 (ae비 → 애비, ae미 → 애미)
 * - 엄m → 엄마, 어m니 → 어머니, 애b/애p → 애비, 병s → 병신
 * 이 채널은 한글 목록 검사에만 쓰므로 "ohio"·"ohm"·"echo"·"john" 같은 정상 영문은
 * 한글 음가('애')만 생기고 금칙어와 일치하지 않아 오탐이 없다.
 */
export function foldMixedObfuscation(text: string): string {
  let out = text.toLowerCase();
  out = out.replace(/[o0][h1ㅣㅐㅔ]/g, '애');
  out = out.replace(/ae/g, '애');
  out = out.replace(/엄m/g, '엄마');
  out = out.replace(/어m/g, '어머');
  out = out.replace(/애[bp]/g, '애비');
  out = out.replace(/병s/g, '병신');
  return out;
}

/** 허용 표현을 지운 뒤의 후보를 만든다 (노모드·시발점·보지마·자지러 등) */
function stripSafeWords(text: string): string {
  let out = text;
  for (const safe of SAFE_WORDS) {
    if (out.includes(safe)) out = out.split(safe).join('');
  }
  return out;
}

/** 두벌식 영문 타자를 한글 음절로 복원 (tlqkf → 시발). 영문 자판 '단어'별로 변환해 도메인의 다음 단어와 섞이지 않게 한다. */
function qwertyToHangul(text: string): string {
  const runs = text.match(/[a-z]+/g) ?? [];
  const out: string[] = [];
  for (const run of runs) {
    let mapped = '';
    for (const ch of run) {
      const jamo = QWERTY_TO_JAMO[ch];
      if (jamo) mapped += jamo;
    }
    out.push(composeJamo(mapped));
  }
  return out.join(' ');
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 공백·기호가 사이에 끼어도 허용 표현을 지운다 (보지 마세요 → 세요, 노 모 드 → 서버) */
function looseStripSafeWords(text: string): string {
  let out = text;
  for (const safe of SAFE_WORDS) {
    const pattern = Array.from(safe).map(escapeRegExp).join('[^가-힣ㄱ-ㅎㅏ-ㅣ]*');
    out = out.replace(new RegExp(pattern, 'g'), '');
  }
  return out;
}

/** 경계 제한 항목 검사용 토큰. 한 글자씩 띄어 쓴 우회(보 지)는 두 글자를 합쳐 본다. */
function boundaryTokensFrom(cleaned: string): string[] {
  const rawTokens = looseStripSafeWords(cleaned).match(/[가-힣]+/g) ?? [];
  const tokens: string[] = [];
  let i = 0;
  while (i < rawTokens.length) {
    if (rawTokens[i].length === 1) {
      let j = i;
      while (j < rawTokens.length && rawTokens[j].length === 1) j += 1;
      if (j - i >= 2) {
        // 한 글자씩 띄어 쓴 우회(보 지, 내 보 지) — 붙여 쓴 조합을 모두 토큰으로 본다
        for (let a = i; a < j; a += 1) {
          for (let b = a + 2; b <= j; b += 1) tokens.push(rawTokens.slice(a, b).join(''));
        }
        i = j;
        continue;
      }
    }
    tokens.push(rawTokens[i]);
    i += 1;
  }
  return tokens;
}

function uniqueStrings(items: string[]): string[] {
  return Array.from(new Set(items));
}

function koreanCandidatesFrom(cleaned: string): string[] {
  const hangul = (cleaned.match(/[가-힣]+/g) ?? []).join('');
  if (!hangul) return [];
  const compact = collapseRepeats(hangul);
  const noFiller = collapseRepeats(stripFillerSyllables(compact));
  // 원문(반복 축소 전)도 남긴다: '딸딸이'·'성매매'처럼 반복이 원래 단어의 일부인 경우를 잡기 위해
  const raw = hangul;
  const rawNoFiller = stripFillerSyllables(raw);
  return uniqueStrings([raw, compact, noFiller, rawNoFiller].map(stripSafeWords).filter((s) => s.length > 0));
}

/**
 * 입력 문자열에서 비속어·은어·성적 표현·혐오표현·가족 지칭(패드립)을 감지한다.
 * 차단되지 않으면 { blocked: false, matches: [], reason: null }.
 */
export function detectProfanity(input: string | null | undefined): ProfanityResult {
  const raw = (input ?? '').toString();
  if (!raw.trim()) return { blocked: false, matches: [], reason: null };

  // 0) NFKC · 제로폭 제거 · 소문자 · 호모글리프 접기 → 호환 자모 복원 → 음절 조합
  const normalized = foldHomoglyphs(raw.normalize('NFKC').replace(INVISIBLE_RE, '').toLowerCase());
  const cleaned = composeJamo(restoreCompatJamo(normalized));
  // 우회 표기용: ^/人 → ㅅ, |/1/!/l/i(한글 사이) → ㅣ, r(한글 사이) → ㅏ
  // (ㅅ|발, ㅆ1발, ㅅ1발, ㅅl발, ㅅ!발, ㅂr보 같은 우회)
  const cleanedEvasion = composeJamo(
    cleaned
      .replace(/\^/g, 'ㅅ')
      .replace(/人/g, 'ㅅ')
      .replace(/\|/g, 'ㅣ')
      .replace(/1/g, 'ㅣ')
      .replace(/!/g, 'ㅣ')
      .replace(new RegExp(`(?<=${HANGUL_JAMO_CHAR_CLASS})[li](?=${HANGUL_JAMO_CHAR_CLASS})`, 'g'), 'ㅣ')
      .replace(new RegExp(`(?<=${HANGUL_JAMO_CHAR_CLASS})r(?=${HANGUL_JAMO_CHAR_CLASS})`, 'g'), 'ㅏ')
  );
  // 자모·음절 사이 공백/기호를 모두 붙여 다시 조합 (ㅅ ㅣ ㅂ ㅏ ㄹ → 시발, 어 머 니 → 어머니)
  const cleanedTight = composeJamo(cleanedEvasion.replace(/[^가-힣ㄱ-ㅎㅏ-ㅣ]/g, ''));
  // 한영·숫자 결합 우회 채널 (OH비 → 애비, ae미 → 애미, 엄M → 엄마, 애B → 애비)
  const mixedCompactSource = cleanedEvasion.replace(/[^가-힣ㄱ-ㅎㅏ-ㅣa-z0-9]/g, '');
  const mixedFolded = foldMixedObfuscation(cleanedEvasion);
  const mixedCompactFolded = foldMixedObfuscation(mixedCompactSource);
  // 두벌식 영문 타자 우회 (tlqkf → 시발, djajsl → 어머니) — 음절 검사에만 사용
  const qwertyHangul = qwertyToHangul(cleaned);

  const matches: ProfanityMatch[] = [];
  const seen = new Set<string>();
  const add = (term: string, category: ProfanityCategory) => {
    const key = `${category}:${term}`;
    if (seen.has(key)) return;
    seen.add(key);
    matches.push({ term, category });
  };

  // 1) 호환 자모 연속(초성 우회): "ㅅㅂ", "ㄴㄱㅁ", "ㅁㅊ", "ㅅㅅ" 등 — 완성된 한글 음절은 여기 포함되지 않는다.
  for (const source of uniqueStrings([cleaned, cleanedEvasion, cleanedTight, mixedCompactFolded])) {
    const jamoRuns = source.match(/[ㄱ-ㅎ]+/g) ?? [];
    for (const run of jamoRuns) {
      const collapsedRun = collapseRepeats(run);
      for (const bad of JAMO_BLOCKED) {
        // ㅅㅅ·ㅈㅈ 처럼 같은 자모가 반복되는 패턴은 반복 축소 전 문자열에서도 확인한다.
        if (run.includes(bad) || collapsedRun.includes(bad)) add(bad, 'jamo');
      }
    }
  }

  // 2) 한글 정규화 후보 문자열: 원문/우회/공백제거/한영결합/두벌식
  const hangulCandidates = uniqueStrings([
    ...koreanCandidatesFrom(cleaned),
    ...koreanCandidatesFrom(cleanedEvasion),
    ...koreanCandidatesFrom(cleanedTight),
    ...koreanCandidatesFrom(mixedFolded),
    ...koreanCandidatesFrom(mixedCompactFolded),
  ]);

  const checkKoreanList = (list: string[], category: ProfanityCategory, candidates: string[]) => {
    for (const term of list) {
      for (const cand of candidates) {
        if (cand.includes(term)) {
          add(term, category);
          break;
        }
      }
    }
  };

  checkKoreanList(KOREAN_PROFANITY, 'profanity', hangulCandidates);
  checkKoreanList(KOREAN_SLANG, 'slang', hangulCandidates);
  checkKoreanList(KOREAN_HATE, 'hate', hangulCandidates);
  checkKoreanList(KOREAN_FAMILY, 'family', hangulCandidates);
  checkKoreanList(KOREAN_SEXUAL, 'sexual', hangulCandidates);

  // 2-a) 숫자를 보존한 압축 채널 (19금 · 19 금 같은 표기)
  if (DIGIT_TERMS.length > 0) {
    const compactSources = uniqueStrings([
      cleaned.replace(/[^가-힣ㄱ-ㅎㅏ-ㅣa-z0-9]/g, ''),
      mixedCompactSource,
      mixedCompactFolded,
    ]);
    for (const { term, category } of DIGIT_TERMS) {
      if (compactSources.some((s) => s.includes(term))) add(term, category);
    }
  }

  // 2-b) 두벌식 영문 타자 우회 후보 (음절 목록만 검사 — 자모 패턴은 영문 약어 오탐 방지를 위해 제외)
  const qwertyCandidates = uniqueStrings([
    ...koreanCandidatesFrom(qwertyHangul),
    ...koreanCandidatesFrom(foldMixedObfuscation(qwertyHangul)),
  ]);
  if (qwertyCandidates.length > 0) {
    checkKoreanList(KOREAN_PROFANITY, 'profanity', qwertyCandidates);
    checkKoreanList(KOREAN_SLANG, 'slang', qwertyCandidates);
    checkKoreanList(KOREAN_HATE, 'hate', qwertyCandidates);
    checkKoreanList(KOREAN_FAMILY, 'family', qwertyCandidates);
    checkKoreanList(KOREAN_SEXUAL, 'sexual', qwertyCandidates);
  }

  // 2-c) 경계 제한 항목 (보지·자지·후장·야동·누나·가족·형제 등): 한글 토큰의 시작 또는 끝에서만 차단
  const hasHangul = HANGUL_JAMO_RE.test(cleaned);
  const boundaryTokens = uniqueStrings([
    ...boundaryTokensFrom(cleaned),
    ...boundaryTokensFrom(cleanedEvasion),
    ...boundaryTokensFrom(cleanedTight),
    ...boundaryTokensFrom(mixedCompactFolded),
    ...(hasHangul ? [] : boundaryTokensFrom(qwertyHangul)),
  ]);
  for (const token of boundaryTokens) {
    if (!token) continue;
    for (const { term, category } of BOUNDARY_TERMS) {
      if (token.startsWith(term) || token.endsWith(term)) add(term, category);
    }
    // 2-c-2) 정확 일치 전용 항목 (형·이모·에미·에비·애창·한남·한녀·야스·애널)
    for (const { term, category } of EXACT_TERMS) {
      if (token === term) add(term, category);
    }
  }

  // 2-d) 음절 + 자모 약어 혼합 우회 (섹ㅅ, 보ㅈ, 자ㅈ, ㅅ발, ㅆ발)
  for (const source of uniqueStrings([cleanedEvasion, cleanedTight, qwertyHangul, mixedFolded, mixedCompactFolded])) {
    const mixed = collapseRepeats(source.replace(/[^가-힣ㄱ-ㅎㅏ-ㅣ]/g, ''));
    for (const { pattern, category } of MIXED_BLOCKED) {
      if (mixed.includes(pattern)) add(pattern, category);
    }
  }

  // 3) 패드립 조합 패턴: (누구|니|너네|느그|...) + (가족 지칭)
  for (const cand of hangulCandidates) {
    for (const prefix of FAMILY_PREFIXES) {
      let from = 0;
      while (true) {
        const at = cand.indexOf(prefix, from);
        if (at < 0) break;
        const rest = cand.slice(at + prefix.length, at + prefix.length + 8);
        const target = FAMILY_TARGETS.find((t) => rest.includes(t));
        if (target) {
          add(`${prefix}+${target}`, 'family');
          break;
        }
        from = at + 1;
      }
    }
  }

  // 4) 영문 비속어: leet(0→o, 1→i/l …) 복원 후
  //    (a) 단어 토큰 정확 일치(원문·반복 축소 모두),
  //    (b) 2개 이상 토큰을 합쳤을 때만 경계를 가로지르는 부분 일치
  const leet = leetToLetters(cleaned);
  const leetAlt = leetAltSimple(cleaned);
  const wordSet = new Set(ENGLISH_WORDS);

  const tokenizeLatin = (text: string): string[] =>
    (text.match(/[a-z]+/g) ?? []).filter((t) => t.length > 0);

  for (const source of [cleaned, leet, leetAlt]) {
    for (const token of tokenizeLatin(source)) {
      if (wordSet.has(token)) add(token, 'latin');
      // fuuuck → fuck, puuussy → pussy 같은 반복 우회는 반복 축소형으로도 검사
      const collapsed = collapseRepeats(token);
      if (wordSet.has(collapsed)) add(collapsed, 'latin');
    }
  }

  /**
   * 토큰 경계를 기억하며 합친 문자열에서, 경계를 가로지르는 금칙어만 찾는다.
   * 시작 또는 끝이 토큰 경계에 맞닿아 있어야 한다. (clas|server 에서 'ass' 같은 오탐 방지)
   */
  const checkCrossToken = (tokens: string[]) => {
    if (tokens.length < 2) return;
    let compact = '';
    const boundaries: number[] = []; // 각 토큰이 시작하는 위치 (첫 토큰은 0)
    for (const token of tokens) {
      boundaries.push(compact.length);
      compact += token;
    }
    const boundarySet = new Set(boundaries);
    boundarySet.add(compact.length);
    for (const word of ENGLISH_WORDS) {
      if (word.length < ENGLISH_CROSS_MIN_LEN) continue;
      let from = 0;
      while (true) {
        const at = compact.indexOf(word, from);
        if (at < 0) break;
        const end = at + word.length;
        const crossesBoundary = boundaries.some((b) => b > at && b < end);
        const aligned = boundarySet.has(at) || boundarySet.has(end);
        if (crossesBoundary && aligned) add(word, 'latin');
        from = at + 1;
      }
    }
  };
  for (const source of [cleaned, leet, leetAlt]) {
    const rawTokens = tokenizeLatin(source);
    checkCrossToken(rawTokens);
    const collapsedTokens = rawTokens.map(collapseRepeats);
    if (collapsedTokens.some((t, i) => t !== rawTokens[i])) checkCrossToken(collapsedTokens);
  }

  return {
    blocked: matches.length > 0,
    matches,
    reason: matches.length > 0 ? PROFANITY_BLOCK_MESSAGE : null,
  };
}

export function isProfane(input: string | null | undefined): boolean {
  return detectProfanity(input).blocked;
}

/**
 * 서버 이름·MOTD·링크 이름(공개 주소/슬러그/별칭) + 업그레이드 custom override 텍스트
 * (server.properties 의 motd=, Geyser config.yml 의 motd1/motd2/server-name)까지 한 번에 검사한다.
 */
export function detectProfanityInBundleFields(fields: {
  serverName?: string;
  motd?: string;
  /** 모바일 초대/접속 주소(도메인·playit 주소·IP) */
  publicHost?: string;
  /** 링크 이름·서브도메인·슬러그·서버 별칭 등 공개 이름 필드 */
  linkName?: string;
  serverAlias?: string;
  subdomain?: string;
  slug?: string;
  inviteName?: string;
  profileName?: string;
  customServerProperties?: string;
  customGeyserConfig?: string;
}): ProfanityResult {
  const targets: string[] = [];
  if (fields.serverName) targets.push(fields.serverName);
  if (fields.motd) targets.push(fields.motd);
  if (fields.publicHost) targets.push(fields.publicHost);
  if (fields.linkName) targets.push(fields.linkName);
  if (fields.serverAlias) targets.push(fields.serverAlias);
  if (fields.subdomain) targets.push(fields.subdomain);
  if (fields.slug) targets.push(fields.slug);
  if (fields.inviteName) targets.push(fields.inviteName);
  if (fields.profileName) targets.push(fields.profileName);
  if (fields.customServerProperties) {
    const m = fields.customServerProperties.match(/^\s*motd\s*=\s*(.*)$/m);
    if (m) targets.push(m[1]);
  }
  if (fields.customGeyserConfig) {
    for (const key of ['motd1', 'motd2', 'server-name']) {
      const re = new RegExp(`^\\s*${key}\\s*:\\s*["']?(.*?)["']?\\s*$`, 'm');
      const m = fields.customGeyserConfig.match(re);
      if (m) targets.push(m[1]);
    }
  }
  const allMatches: ProfanityMatch[] = [];
  const seen = new Set<string>();
  for (const t of targets) {
    const r = detectProfanity(t);
    for (const match of r.matches) {
      const key = `${match.category}:${match.term}`;
      if (!seen.has(key)) {
        seen.add(key);
        allMatches.push(match);
      }
    }
  }
  return {
    blocked: allMatches.length > 0,
    matches: allMatches,
    reason: allMatches.length > 0 ? PROFANITY_BLOCK_MESSAGE : null,
  };
}

const CATEGORY_LABELS: Partial<Record<ProfanityCategory, string>> = {
  family: '가족 지칭',
  jamo: '초성/우회',
  slang: '커뮤니티 은어',
  sexual: '성적 표현',
  hate: '혐오 표현',
};

/** UI 표시용: 감지된 항목을 짧은 문자열로 */
export function formatProfanityMatches(matches: ProfanityMatch[]): string {
  if (matches.length === 0) return '';
  return matches
    .slice(0, 4)
    .map((m) => {
      const label = CATEGORY_LABELS[m.category];
      return label ? `${label}(${m.term})` : m.term;
    })
    .join(', ');
}

/** 사전 동기화·테스트용 전체 목록 (viewer.py · dashboard.html 과 1:1 유지) */
export const PROFANITY_DICTIONARIES = {
  KOREAN_PROFANITY,
  KOREAN_SLANG,
  KOREAN_HATE,
  KOREAN_FAMILY,
  KOREAN_SEXUAL,
  FAMILY_PREFIXES,
  FAMILY_TARGETS,
  KOREAN_TOTAL: [
    ...KOREAN_PROFANITY,
    ...KOREAN_SLANG,
    ...KOREAN_HATE,
    ...KOREAN_FAMILY,
    ...KOREAN_SEXUAL,
  ],
  BOUNDARY_TERMS,
  EXACT_TERMS,
  SAFE_WORDS,
  JAMO_BLOCKED,
  MIXED_BLOCKED,
  DIGIT_TERMS,
  ENGLISH_WORDS,
};
