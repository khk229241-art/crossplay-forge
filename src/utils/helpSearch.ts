import type { HelpCategoryId, HelpTopic } from '../data/helpTopics';
import { HELP_SYNONYMS } from '../data/helpTopics';

export interface HelpSearchResult {
  topic: HelpTopic;
  score: number;
}

const CAT_LABEL: Record<string, string> = {
  all: '전체',
  setup: '설치·실행',
  ports: '포트·접속',
  security: '스마트 앱·보안',
  ai: 'AI·로컬 LLM',
  mods: '모드·Geyser',
  mobile: '모바일 앱',
  files: '파일·공유',
};

/** 공백·기호를 없애 부분검색을 쉽게 만든다 (예: enable-custom-content ↔ enablecustomcontent) */
export function normalizeHelpText(input: string): string {
  return String(input)
    .toLowerCase()
    .replace(/[\s\-_./\\:()[\]·,]+/g, '');
}

interface PreparedTopic {
  topic: HelpTopic;
  title: string;
  kw: string;
  summary: string;
  cause: string;
  body: string;
}

const PREPARED = new Map<string, PreparedTopic>();

function getPrepared(topic: HelpTopic): PreparedTopic {
  let p = PREPARED.get(topic.id);
  if (!p) {
    p = {
      topic,
      title: normalizeHelpText(topic.title),
      kw: normalizeHelpText(`${topic.keywords.join(' ')} ${CAT_LABEL[topic.cat] ?? topic.cat}`),
      summary: normalizeHelpText(topic.summary),
      cause: normalizeHelpText(topic.cause),
      body: normalizeHelpText(
        `${topic.steps.join(' ')} ${topic.commands.map((c) => `${c.label} ${c.code}`).join(' ')}`
      ),
    };
    PREPARED.set(topic.id, p);
  }
  return p;
}

function scoreItem(p: PreparedTopic, qNorm: string, tokens: string[]): { score: number; direct: boolean } {
  if (!qNorm) return { score: 1, direct: true };
  let score = 0;
  let direct = false;

  const add = (hay: string, weight: number) => {
    if (hay.includes(qNorm)) {
      score += weight;
      direct = true;
    }
  };

  add(p.title, 100);
  add(p.kw, 70);
  add(p.summary, 40);
  add(p.cause, 20);
  add(p.body, 10);

  if (tokens.length > 1) {
    for (const tk of tokens) {
      if (!tk) continue;
      if (p.title.includes(tk)) {
        score += 30;
        direct = true;
      } else if (p.kw.includes(tk)) {
        score += 20;
        direct = true;
      } else if (p.summary.includes(tk)) {
        score += 12;
        direct = true;
      } else if (p.cause.includes(tk) || p.body.includes(tk)) {
        score += 5;
        direct = true;
      }
    }
  }

  // 동의어(한글↔영문·줄임말) 확장 매칭
  const terms = tokens.length > 0 ? tokens : [qNorm];
  for (const tk of terms) {
    const syns = HELP_SYNONYMS[tk] ?? HELP_SYNONYMS[tk.replace(/[0-9]+$/, '')] ?? [];
    for (const s of syns) {
      const sn = normalizeHelpText(s);
      if (!sn) continue;
      if (p.title.includes(sn)) {
        score += 18;
        direct = true;
        break;
      }
      if (p.kw.includes(sn) || p.body.includes(sn)) {
        score += 8;
        direct = true;
        break;
      }
    }
  }

  // 유사 매칭: 직접 일치가 없을 때 2글자 조각(bigram) 60% 이상 겹치면 약한 후보로 올린다
  if (!direct && qNorm.length >= 2) {
    const hay = `${p.title} ${p.kw} ${p.summary} ${p.cause} ${p.body}`;
    let grams = 0;
    let hit = 0;
    for (let i = 0; i < qNorm.length - 1; i += 1) {
      grams += 1;
      if (hay.includes(qNorm.slice(i, i + 2))) hit += 1;
    }
    if (grams >= 2 && hit / grams >= 0.6) {
      score += Math.round((10 * hit) / grams);
    }
  }

  return { score, direct };
}

/**
 * 실시간 도움말 검색 — 일치·동의어·유사 매칭 점수순으로 정렬한다.
 * 검색어가 비어 있으면 해당 카테고리의 전체 항목을 번호순으로 돌려준다.
 */
export function searchHelpTopics(
  topics: HelpTopic[],
  query: string,
  category: HelpCategoryId = 'all'
): HelpSearchResult[] {
  const q = query.trim().toLowerCase();
  const qNorm = normalizeHelpText(q);
  const tokens = q
    .split(/\s+/)
    .filter(Boolean)
    .map(normalizeHelpText);

  let rows: Array<HelpSearchResult & { direct: boolean }> = [];
  for (const topic of topics) {
    if (category !== 'all' && topic.cat !== category) continue;
    const { score, direct } = scoreItem(getPrepared(topic), qNorm, tokens);
    if (score > 0) rows.push({ topic, score, direct });
  }

  if (qNorm) {
    // 직접 일치(제목·키워드·본문)가 하나라도 있으면 유사(bigram) 후보는 섞지 않는다.
    if (rows.some((r) => r.direct)) {
      rows = rows.filter((r) => r.direct);
    }
    rows.sort((a, b) => b.score - a.score || a.topic.num - b.topic.num);
  } else {
    rows.sort((a, b) => a.topic.num - b.topic.num);
  }
  return rows.map(({ topic, score }) => ({ topic, score }));
}

export function helpCategoryLabel(id: HelpCategoryId): string {
  return CAT_LABEL[id] ?? id;
}
