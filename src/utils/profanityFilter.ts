/**
 * 서버 이름(serverName) · 서버 소개 문구(motd) 비속어/혐오/가족 지칭(패드립) 자동 차단 필터
 *
 * - 웹 앱(브라우저)과 서버(server.ts), PC 패키지(viewer.py · dashboard.html)가 같은 기준을 씁니다.
 * - 검사 전 정규화:
 *   1) NFKC · 소문자 · 제로폭/보이지 않는 문자 제거
 *   2) 호환 자모(ㅅㅣ발 등)를 음절(시발)로 조합
 *   3) 공백·특수문자·숫자 제거, 같은 글자 반복 축소(ㅅㅅㅂ → ㅅㅂ, fuuuck → fuck)
 *   4) 초성/자모만 입력한 우회(ㅅㅂ, ㄴㄱㅁ 등)와 한글 비속어, 영문 비속어를 모두 검사
 * - 정상 이름(예: "우리들의 크로스플레이 서버", "My Cool Server 2026")은 통과해야 합니다.
 */

export type ProfanityCategory = 'profanity' | 'hate' | 'family' | 'jamo' | 'latin';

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
  '부적절한 표현(비속어·가족 지칭/패드립 표현)은 서버 이름·소개 문구에 사용할 수 없습니다.';

/** 한글 비속어·욕설 (정규화된 문자열에서 부분 일치로 검사) */
const KOREAN_PROFANITY = [
  '시발', '씨발', '시팔', '씨팔', '씨빨', '시빨', '슈발', '슈벌', '쉬발', '쉬벌',
  '씹', '씹할', '씹년', '씹새', '씹창', '씹덕', '좆', '좆같', '좆나', '좆만', '좆밥',
  '개좆', '개씨발', '개시발', '병신', '빙신', '븅신', '또라이', '지랄', '지랄년',
  '개새끼', '새끼', '개년', '개놈', '개같', '개소리', '미친놈', '미친년', '미친새',
  '엿먹', '엿같', '염병', '옘병', '니미럴', '니미', '뻐큐', '빡대가리', '대가리',
  '호로새끼', '후레자식', '개쌍놈', '쌍놈', '쌍년', '개또라이', '또라이년',
  '꺼져', '닥쳐', '죽어라', '귀하신', '닭쳐', '존나', '존맛', '존잘', '졸라',
];

/** 혐오·비하 표현 */
const KOREAN_HATE = [
  '김치녀', '김치남', '한남충', '한녀충', '메갈', '워마드', '틀딱', '급식충', '맘충',
  '충청', '짱깨', '쪽바리', '양놈', '흑형', '장애인새끼', '정신병자', '페미년', '페미충',
];

/** 부모님·가족 지칭 / 패드립 (직접·우회 단어) */
const KOREAN_FAMILY = [
  '어머니', '엄마', '애미', '애비', '엠창', '엠생', '엄창', '느금마', '느금', '느개비',
  '니엄마', '니엄', '니애미', '니애비', '노애미', '노모', '모친', '부친', '엄빠', '아빠',
  '아버지', '부모님',
];

/** 패드립 조합 패턴: (누구|니|너네|너희|니네|네|쟤|걔|그놈|이놈) + (가족 지칭) */
const FAMILY_PREFIXES = [
  '누구', '니네', '너네', '너희', '니', '네', '쟤', '걔', '그놈', '이놈',
];
const FAMILY_TARGETS = [
  '어머니', '엄마', '애미', '애비', '모친', '부친', '아빠', '아버지', '부모',
];

/** 초성·자모만으로 입력한 우회 표기 (호환 자모가 연속으로 나온 경우) */
const JAMO_BLOCKED = [
  'ㄴㄱㅁ', 'ㄴㄱㅂ', 'ㄴㅇㅁ', 'ㄱㅅㄲ', 'ㅅㅂ', 'ㅆㅂ', 'ㅅㅍ', 'ㅆㅍ', 'ㅂㅅ', 'ㅈㄹ',
  'ㅅㄲ', 'ㅈㄴ', 'ㅈ같', 'ㄲㅈ', 'ㅇㅊ', 'ㅇㅅ', 'ㅇㅁ', 'ㅄ', 'ㅆㅅ', 'ㄴㅁ',
];

/** 영문 비속어 (토큰 단위 정확 일치 + 긴 단어는 부분 일치) */
const ENGLISH_WORDS = [
  'fuck', 'fucking', 'fucker', 'fucked', 'motherfucker', 'motherfuck', 'fck', 'fuk',
  'shit', 'shitty', 'bullshit', 'shithole',
  'bitch', 'bitches', 'bitching', 'sonofabitch',
  'bastard', 'bastards', 'asshole', 'assholes', 'dumbass', 'jackass',
  'dick', 'dickhead', 'cock', 'cunt', 'pussy', 'whore', 'slut', 'twat', 'wanker',
  'bollocks', 'prick',
  'nigger', 'nigga', 'niggers', 'faggot', 'fag', 'fags', 'retard', 'retarded',
  'porn', 'rape', 'nazi', 'hitler', 'kkk',
  'sexy', 'sex', 'boobs', 'penis', 'vagina',
];

/** 긴 영문 단어(4자 이상)는 공백 제거 문자열에서 부분 일치로도 검사한다. */
const ENGLISH_SUBSTRING_MIN_LEN = 4;

// 유니코드 한글 자모 조합 표
const CHOSEONG = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'.split('');
const JUNGSEONG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'.split('');
const JONGSEONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

const INVISIBLE_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u180E]/g;

/**
 * NFKC 는 호환 자모(ㅅㅂ)를 조합용 자모(U+1109, U+1107)로 바꿔 버린다.
 * 그래서 NFKC 뒤에 다시 호환 자모(ㄱ~ㅎ, ㅏ~ㅣ)로 되돌린 뒤 음절 조합·초성 검사를 한다.
 */
function restoreCompatJamo(text: string): string {
  return text
    .replace(/[\u1100-\u1112]/g, (c) => CHOSEONG[c.charCodeAt(0) - 0x1100] ?? c)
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

/**
 * 입력 문자열에서 비속어·혐오표현·가족 지칭(패드립)을 감지한다.
 * 차단되지 않으면 { blocked: false, matches: [], reason: null }.
 */
export function detectProfanity(input: string | null | undefined): ProfanityResult {
  const raw = (input ?? '').toString();
  if (!raw.trim()) return { blocked: false, matches: [], reason: null };

  const cleaned = composeJamo(
    restoreCompatJamo(raw.normalize('NFKC')).replace(INVISIBLE_RE, '').toLowerCase()
  );
  const matches: ProfanityMatch[] = [];
  const seen = new Set<string>();
  const add = (term: string, category: ProfanityCategory) => {
    const key = `${category}:${term}`;
    if (seen.has(key)) return;
    seen.add(key);
    matches.push({ term, category });
  };

  // 1) 호환 자모 연속(초성 우회): "ㅅㅂ", "ㄴㄱㅁ" 등 — 완성된 한글 음절은 여기 포함되지 않는다.
  const jamoRuns = cleaned.match(/[ㄱ-ㅎ]+/g) ?? [];
  for (const run of jamoRuns) {
    const collapsedRun = collapseRepeats(run);
    for (const bad of JAMO_BLOCKED) {
      if (collapsedRun.includes(bad)) add(bad, 'jamo');
    }
  }

  // 2) 한글 정규화 문자열: 공백·특수문자·숫자 제거, 반복 축소, 채움 음절 제거
  const keepHangul = (cleaned.match(/[가-힣]+/g) ?? []).join('');
  const compact = collapseRepeats(keepHangul);
  const compactNoFiller = collapseRepeats(stripFillerSyllables(compact));
  const hangulCandidates = compact === compactNoFiller ? [compact] : [compact, compactNoFiller];

  const checkKoreanList = (list: string[], category: ProfanityCategory) => {
    for (const term of list) {
      for (const cand of hangulCandidates) {
        let from = 0;
        while (true) {
          const at = cand.indexOf(term, from);
          if (at < 0) break;
          // "노모드"(no mod)처럼 정상 단어 안에 우연히 겹치는 경우는 제외
          if (term === '노모' && cand[at + term.length] === '드') {
            from = at + 1;
            continue;
          }
          add(term, category);
          break;
        }
      }
    }
  };

  checkKoreanList(KOREAN_PROFANITY, 'profanity');
  checkKoreanList(KOREAN_HATE, 'hate');
  checkKoreanList(KOREAN_FAMILY, 'family');

  // 3) 패드립 조합 패턴: (누구|니|너네|...) + (가족 지칭)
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

  // 4) 영문 비속어: leet(0→o, 1→i …) 복원 후 단어 토큰 / 공백 제거 부분 일치
  const leet = leetToLetters(cleaned);
  const latinTokens = (leet.match(/[a-z]+/g) ?? []).map((t) => collapseRepeats(t));
  const latinSet = new Set(ENGLISH_WORDS);
  for (const token of latinTokens) {
    if (latinSet.has(token)) add(token, 'latin');
  }
  const latinCompact = collapseRepeats(latinTokens.join(''));
  if (latinCompact.length >= ENGLISH_SUBSTRING_MIN_LEN) {
    for (const word of ENGLISH_WORDS) {
      if (word.length >= ENGLISH_SUBSTRING_MIN_LEN && latinCompact.includes(word)) {
        add(word, 'latin');
      }
    }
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
 * 서버 이름·MOTD + 업그레이드 custom override 텍스트(server.properties 의 motd=,
 * Geyser config.yml 의 motd1/motd2/server-name)까지 한 번에 검사한다.
 */
export function detectProfanityInBundleFields(fields: {
  serverName?: string;
  motd?: string;
  customServerProperties?: string;
  customGeyserConfig?: string;
}): ProfanityResult {
  const targets: string[] = [];
  if (fields.serverName) targets.push(fields.serverName);
  if (fields.motd) targets.push(fields.motd);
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

/** UI 표시용: 감지된 항목을 짧은 문자열로 */
export function formatProfanityMatches(matches: ProfanityMatch[]): string {
  if (matches.length === 0) return '';
  return matches
    .slice(0, 4)
    .map((m) => (m.category === 'family' ? `가족 지칭(${m.term})` : m.category === 'jamo' ? `초성 우회(${m.term})` : m.term))
    .join(', ');
}
