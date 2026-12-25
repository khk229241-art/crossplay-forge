/**
 * CommandBlockGeneratorCard — 🧱 커맨드 블록 자동 생성기 (ON/OFF 선택형)
 *
 * - ON/OFF 토글: 끄면 한 줄로 접히고 `켜기` 버튼만 남는다. 상태는 localStorage `command_block_enabled` 에 저장.
 * - 위: 생성된 커맨드 편집/복사 칸 + `복사(커맨드 블록용)`(/ 포함) + `커맨드 블록 지급`
 * - 아래: 원하는 효과·기능 입력칸 + `자동 변환 · 위에 채우기` + 빠른 예시 칩 6개
 * - 🤖 AI로 생성·다듬기: aiControlStore 연결 상태가 있으면 AI API(OpenAI 호환/Gemini/Anthropic)로 요청,
 *   미연결·오류 시 내장 규칙 엔진 자동 폴백 + 1줄 사유 표시
 * - Google 검색 폴백: AI 미연결 + 규칙 엔진 미인식 시 `Google에서 찾기` 새 탭 직링크 +
 *   `검색 결과 텍스트에서 커맨드 추출` 붙여넣기 칸(인젝션 제거 · 위험 명령 경고)
 * - 기본 접힘 `자세한 설명 보기` (3줄 요약: 실행 방식 · Floodgate `.닉네임` · Google 검색 폴백)
 * - 모바일 390px · 가로 844×390 · PC 1280×900 넘침 0 · 터치 타겟 44px+
 */
import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Box,
  Copy,
  ExternalLink,
  Info,
  Loader2,
  Search,
  ShieldAlert,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { copyTextToClipboard } from '../utils/clipboard';
import { CollapsePanel, DetailToggle } from './AdaptiveWarningsSection';
import { useAiControl, providerInfo, type AiControlState } from './aiControlStore';
import {
  analyzeCommandSafety,
  buildGoogleSearchUrl,
  extractCommandsFromText,
  loadCommandBlockEnabled,
  naturalLanguageToCommands,
  requestAiCommandDraft,
  saveCommandBlockEnabled,
  type AiCommandConfig,
  type AiCommandResult,
  type AssistResult,
  type ExtractedCandidate,
} from '../utils/commandBlockAssistant';

export interface CommandBlockGeneratorCardProps {
  className?: string;
  /** 테스트·미리보기용 저장소 주입. undefined → localStorage, null → 저장 안 함 */
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** 테스트·미리보기용 AI 러너 주입(기본: requestAiCommandDraft) */
  aiRunner?: (cfg: AiCommandConfig, query: string) => Promise<AiCommandResult>;
}

const QUICK_CHIPS = ['신속 2 30초', '회복·재생', '반경 10블록 좀비 제거', '밤→낮', '맑음', '커맨드 블록'] as const;

const EXPLAIN_LINES: Array<{ title: string; body: string }> = [
  {
    title: '실행 방식',
    body: '명령어는 서버 콘솔(슬래시 생략) 또는 인게임 채팅·커맨드 블록(슬래시 포함)에 붙여넣어 실행합니다. 커맨드 블록은 크리에이티브 모드에서만 설치·작동합니다.',
  },
  {
    title: 'Floodgate .닉네임',
    body: '모바일(베드락) 플레이어는 닉네임 앞에 "."이 붙습니다(예: .Steve → give .Steve minecraft:diamond 1). PC(Java) 플레이어는 점 없이 닉네임만 쓰세요.',
  },
  {
    title: 'Google 검색 폴백',
    body: 'AI 미연결 + 내장 규칙 엔진이 모르는 표현이면 Google에서 찾아보세요. 검색 결과 글을 복사해 붙여넣으면 안전한 Java 명령어만 추려 줍니다(개행·세미콜론·널바이트 제거, stop·ban·필터 없는 kill @e 경고).',
  },
];

/** aiControlStore 상태 → AI 호출 설정 */
export function buildAiConfigFromState(state: AiControlState): AiCommandConfig {
  let provider = state.provider;
  if (provider === 'auto') provider = state.routing.enabled ? state.routing.lightProvider : 'ollama';
  const info = providerInfo(provider);
  const baseUrl = (state.baseUrl || '').trim() || info.defaultBase;
  const model = (state.model || '').trim() || info.defaultModel;
  const kind: AiCommandConfig['kind'] = provider === 'gemini' ? 'gemini' : provider === 'claude' ? 'anthropic' : 'openai_compat';
  return {
    kind,
    baseUrl,
    model,
    apiKey: state.apiKey,
    connected: state.connectionStatus !== 'disconnected',
    label: info.shortLabel || info.label,
  };
}

type Tone = 'ok' | 'err' | 'info';
interface Feedback {
  tone: Tone;
  text: string;
}

function riskStyle(risk: ExtractedCandidate['risk']): string {
  if (risk === 'danger') return 'border-red-200 bg-red-50 text-red-800';
  if (risk === 'caution') return 'border-amber-200 bg-amber-50 text-amber-800';
  return 'border-emerald-200 bg-emerald-50 text-emerald-800';
}

function riskLabel(risk: ExtractedCandidate['risk']): string {
  if (risk === 'danger') return '위험';
  if (risk === 'caution') return '주의';
  return '안전';
}

export function CommandBlockGeneratorCard({ className = '', storage, aiRunner }: CommandBlockGeneratorCardProps) {
  const { state: aiState } = useAiControl();
  const [enabled, setEnabled] = useState<boolean>(() => loadCommandBlockEnabled(storage));
  const [commandText, setCommandText] = useState('');
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<AssistResult | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNote, setAiNote] = useState('');
  const [explainOpen, setExplainOpen] = useState(false);
  const [pasted, setPasted] = useState('');
  const [candidates, setCandidates] = useState<ExtractedCandidate[] | null>(null);
  const [extractRan, setExtractRan] = useState(false);

  const liveSafety = useMemo(() => analyzeCommandSafety(commandText), [commandText]);
  const unmatched = result !== null && !result.matched;
  const googleUrl = useMemo(() => buildGoogleSearchUrl(query || commandText), [query, commandText]);
  const aiCfg = useMemo(() => buildAiConfigFromState(aiState), [aiState]);

  const toggleEnabled = (next: boolean) => {
    setEnabled(next);
    saveCommandBlockEnabled(next, storage);
    if (!next) setFeedback(null);
  };

  const applyRuleResult = (text: string): AssistResult => {
    const res = naturalLanguageToCommands(text);
    setResult(res);
    if (res.matched) {
      setCommandText(res.commands.join('\n'));
      setAiNote('');
    }
    return res;
  };

  const handleAutoConvert = () => {
    const q = query.trim();
    if (!q) {
      setFeedback({ tone: 'err', text: '원하는 효과·기능을 먼저 입력하세요. 예: 신속 2 30초' });
      return;
    }
    setCandidates(null);
    setExtractRan(false);
    const res = applyRuleResult(q);
    if (res.matched) {
      setFeedback({
        tone: 'ok',
        text: `내장 규칙 엔진으로 명령어 ${res.commands.length}개를 만들어 위 칸에 채웠어요.`,
      });
    } else {
      setFeedback(null);
      setAiNote('규칙 엔진이 이해하지 못한 표현이에요 — 아래 Google 검색 폴백을 써 보세요.');
    }
  };

  const handleChip = (chip: string) => {
    setQuery(chip);
    setPasted('');
    setCandidates(null);
    setExtractRan(false);
    const res = naturalLanguageToCommands(chip);
    setResult(res);
    if (res.matched) {
      setCommandText(res.commands.join('\n'));
      setAiNote('');
      setFeedback({ tone: 'ok', text: `"${chip}" → 명령어 ${res.commands.length}개를 위 칸에 채웠어요.` });
    } else {
      setFeedback(null);
    }
  };

  const handleAi = async () => {
    const q = query.trim() || commandText.trim();
    if (!q) {
      setFeedback({ tone: 'err', text: '먼저 원하는 효과·기능을 입력하세요.' });
      return;
    }
    if (aiBusy) return;
    setAiBusy(true);
    setAiNote('');
    setCandidates(null);
    setExtractRan(false);
    const cfg = buildAiConfigFromState(aiState);
    try {
      if (!cfg.connected) {
        const res = applyRuleResult(q);
        setAiNote(
          res.matched
            ? 'AI 미연결 → 내장 규칙 엔진으로 대신 만들었어요.'
            : 'AI 미연결 + 규칙 엔진 미인식 → 아래 Google 검색 폴백을 사용하세요.',
        );
        return;
      }
      const runner = aiRunner ?? requestAiCommandDraft;
      const r = await runner(cfg, q);
      if (r.ok && r.commands.length > 0) {
        setCommandText(r.commands.join('\n'));
        setResult(null);
        setAiNote(`🤖 ${cfg.label ?? 'AI'}가 만든 초안이에요 — 실행 전에 위 칸에서 확인하세요.`);
        setFeedback({ tone: 'ok', text: 'AI가 명령어를 만들었어요.' });
      } else {
        const res = applyRuleResult(q);
        setAiNote(
          res.matched
            ? `AI 호출 실패(${r.reason || '알 수 없음'}) → 내장 규칙 엔진으로 대체했어요.`
            : `AI 호출 실패(${r.reason || '알 수 없음'}) + 규칙 엔진 미인식 → Google 검색 폴백을 사용하세요.`,
        );
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const res = applyRuleResult(q);
      setAiNote(
        res.matched
          ? `AI 호출 오류(${reason}) → 내장 규칙 엔진으로 대체했어요.`
          : `AI 호출 오류(${reason}) + 규칙 엔진 미인식 → Google 검색 폴백을 사용하세요.`,
      );
    } finally {
      setAiBusy(false);
    }
  };

  const handleCopy = async () => {
    const lines = commandText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => (l.startsWith('/') ? l : `/${l}`));
    if (lines.length === 0) {
      setFeedback({ tone: 'err', text: '복사할 커맨드가 없어요. 먼저 변환하거나 "커맨드 블록 지급"을 누르세요.' });
      return;
    }
    const ok = await copyTextToClipboard(lines.join('\n'));
    setFeedback(
      ok
        ? { tone: 'ok', text: `복사했어요 — 커맨드 블록·인게임 채팅에 붙여넣으세요 (/ 포함 · ${lines.length}줄).` }
        : { tone: 'err', text: '복사에 실패했어요. 위 칸의 명령어를 길게 눌러 직접 복사하세요.' },
    );
  };

  const handleGiveCommandBlock = async () => {
    const cmd = 'give @a minecraft:command_block 1';
    setCommandText(cmd);
    setQuery('커맨드 블록');
    setResult(null);
    setAiNote('');
    const ok = await copyTextToClipboard(`/${cmd}`);
    setFeedback({
      tone: ok ? 'ok' : 'info',
      text: ok
        ? '커맨드 블록 지급 명령어를 복사했어요 — 인게임 채팅에 붙여넣으세요. (설치·사용은 크리에이티브에서)'
        : '커맨드 블록 지급 명령어를 위 칸에 채웠어요 — 직접 복사해 쓰세요.',
    });
  };

  const handleExtract = () => {
    const list = extractCommandsFromText(pasted);
    setCandidates(list);
    setExtractRan(true);
  };

  // 단일 토글 스위치(role=switch · aria-checked 는 enabled 상태를 그대로 반영).
  // OFF(한 줄 카드)와 ON(펼친 카드) 양쪽에서 같은 정의 하나만 렌더한다.
  const enableToggle = (
    <button
      type="button"
      data-testid="cb-enable-toggle"
      role="switch"
      aria-checked={enabled}
      aria-controls={enabled ? 'cb-gen-body' : undefined}
      aria-label={enabled ? '커맨드 블록 자동 생성기 끄기' : '커맨드 블록 자동 생성기 켜기'}
      onClick={() => toggleEnabled(!enabled)}
      className={
        enabled
          ? 'lg-switch inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border border-emerald-300 bg-emerald-50 px-3.5 text-[12px] font-bold text-emerald-900 transition-colors hover:bg-emerald-100'
          : 'lg-btn lg-btn-primary inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 text-[12.5px] font-bold text-emerald-900 transition-colors hover:bg-emerald-100'
      }
    >
      {enabled ? (
        <>
          <span aria-hidden="true" className="lg-switch-track relative inline-flex h-6 w-11 items-center rounded-full bg-emerald-600">
            <span className="lg-switch-knob absolute left-0.5 h-5 w-5 rounded-full bg-white shadow-sm" />
          </span>
          <span>켜짐 · 끄기</span>
        </>
      ) : (
        '켜기'
      )}
    </button>
  );

  if (!enabled) {
    return (
      <section
        id="command-block-generator"
        data-testid="command-block-generator"
        data-enabled="false"
        aria-labelledby="cb-gen-title"
        className={`lg-glass min-w-0 rounded-2xl border border-hairline bg-white px-4 py-3 shadow-card sm:px-5 ${className}`}
      >
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <p className="flex min-w-0 items-center gap-2 text-[13px] font-semibold text-slate-800">
            <span
              aria-hidden="true"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500"
            >
              <Box className="h-4 w-4" />
            </span>
            <span id="cb-gen-title" className="min-w-0 break-keep">
              커맨드 블록 자동 생성기{' '}
              <span className="ml-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-500">
                꺼짐
              </span>
            </span>
          </p>
          {enableToggle}
        </div>
      </section>
    );
  }

  return (
    <section
      id="command-block-generator"
      data-testid="command-block-generator"
      data-enabled="true"
      aria-labelledby="cb-gen-title"
      className={`lg-glass scroll-mt-28 min-w-0 space-y-4 rounded-2xl border border-hairline bg-white p-4 shadow-card sm:p-6 ${className}`}
    >
      {/* 헤더 + ON/OFF 토글 */}
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3 border-b border-hairline pb-3.5">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-emerald-200/70 bg-emerald-50 text-emerald-700"
          >
            <Box className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 id="cb-gen-title" className="font-display text-[16px] font-semibold tracking-tight text-slate-900 sm:text-[17px]">
              🧱 커맨드 블록 자동 생성기
            </h2>
            <p className="mt-0.5 break-keep text-xs leading-relaxed text-slate-500">
              원하는 효과를 적으면 Java(1.20.5+ / 1.21.x) 명령어로 바꿔 줍니다. AI 연결이 없어도 내장 규칙 엔진으로 동작합니다.
            </p>
          </div>
        </div>
        {enableToggle}
      </div>

      {/* 1) 위: 생성된 커맨드 편집/복사 칸 */}
      <div id="cb-gen-body" className="min-w-0 rounded-xl border border-hairline bg-slate-50/80 p-3 sm:p-3.5">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <label htmlFor="cb-command-editor" className="min-w-0 text-[12px] font-semibold text-slate-800">
            생성된 커맨드 <span className="font-normal text-slate-500">(직접 편집 가능 · 한 줄에 하나)</span>
          </label>
        </div>
        <textarea
          id="cb-command-editor"
          data-testid="cb-command-editor"
          rows={3}
          value={commandText}
          onChange={(e) => setCommandText(e.target.value)}
          placeholder="예) effect give @a minecraft:speed 30 1"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          className="mt-1.5 block min-h-[84px] w-full min-w-0 resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-[12.5px] leading-relaxed text-slate-900 break-all shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-colors placeholder:font-sans placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/10"
        />
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="cb-copy"
            onClick={() => void handleCopy()}
            className="lg-btn lg-btn-primary inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-[12.5px] font-bold text-white shadow-primary transition-colors hover:bg-emerald-800 active:translate-y-px"
          >
            <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
            복사(커맨드 블록용)
          </button>
          <button
            type="button"
            data-testid="cb-give-block"
            onClick={() => void handleGiveCommandBlock()}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-hairline bg-white px-3.5 text-[12.5px] font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
          >
            <Box className="h-4 w-4 shrink-0" aria-hidden="true" />
            커맨드 블록 지급
          </button>
        </div>

        {/* 실시간 안전 경고 (직접 편집해도 즉시 반영) */}
        {commandText.trim() !== '' && liveSafety.level !== 'safe' ? (
          <div
            data-testid="cb-safety-warning"
            data-risk={liveSafety.level}
            role="status"
            className={`mt-2.5 rounded-lg border px-3 py-2 text-[11.5px] leading-relaxed ${
              liveSafety.level === 'danger'
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            <p className="flex items-start gap-1.5 font-semibold">
              {liveSafety.level === 'danger' ? (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span className="min-w-0 break-words">
                {liveSafety.level === 'danger' ? '위험한 명령이에요 — 실행 전 꼭 확인하세요' : '주의가 필요한 명령이에요'}
              </span>
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 break-words">
              {liveSafety.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* 규칙 엔진 안내 (Floodgate 팁 등) */}
        {result && result.notes.length > 0 ? (
          <ul data-testid="cb-notes" className="mt-2.5 space-y-1 text-[11.5px] leading-relaxed text-slate-600">
            {result.notes.map((n) => (
              <li key={n} className="flex items-start gap-1.5 break-words">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                <span className="min-w-0">{n}</span>
              </li>
            ))}
          </ul>
        ) : null}

        {feedback ? (
          <p
            data-testid="cb-feedback"
            data-tone={feedback.tone}
            role="status"
            className={`mt-2 break-words text-[11.5px] font-semibold ${
              feedback.tone === 'err' ? 'text-red-700' : feedback.tone === 'ok' ? 'text-emerald-700' : 'text-slate-600'
            }`}
          >
            {feedback.text}
          </p>
        ) : null}
      </div>

      {/* 2) 아래: 원하는 효과·기능 입력칸 + 자동 변환 + 빠른 예시 칩 */}
      <div className="min-w-0">
        <label htmlFor="cb-query-input" className="block text-[12px] font-semibold text-slate-800">
          원하는 효과 · 기능
        </label>
        <div className="mt-1.5 flex min-w-0 flex-col gap-2 sm:flex-row">
          <input
            id="cb-query-input"
            data-testid="cb-query-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAutoConvert();
              }
            }}
            placeholder="예: 신속 2 30초"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className="h-11 w-full min-w-0 shrink-0 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-colors placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/10 sm:flex-1 sm:shrink"
          />
          <button
            type="button"
            data-testid="cb-auto-convert"
            onClick={handleAutoConvert}
            className="lg-btn lg-btn-primary inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-[12.5px] font-bold text-white shadow-primary transition-colors hover:bg-emerald-800 active:translate-y-px"
          >
            <Wand2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            자동 변환 · 위에 채우기
          </button>
        </div>

        {/* 빠른 예시 칩 6개 */}
        <div data-testid="cb-quick-chips" className="mt-2.5 flex flex-wrap gap-1.5">
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              data-testid={`cb-chip-${chip}`}
              onClick={() => handleChip(chip)}
              className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full border border-emerald-200 bg-emerald-50/70 px-3 text-[12px] font-semibold text-emerald-900 transition-colors hover:border-emerald-300 hover:bg-emerald-100"
            >
              {chip}
            </button>
          ))}
        </div>

        {/* AI 생성 버튼 + 연결 상태 */}
        <div className="mt-2.5 flex min-w-0 flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="cb-ai-generate"
            onClick={() => void handleAi()}
            disabled={aiBusy}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 text-[12.5px] font-bold text-indigo-900 transition-colors hover:border-indigo-300 hover:bg-indigo-100 disabled:cursor-wait disabled:opacity-70"
          >
            {aiBusy ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            {aiBusy ? 'AI가 만드는 중…' : '🤖 AI로 생성·다듬기'}
          </button>
          <span
            data-testid="cb-ai-status"
            className={`inline-flex min-w-0 items-center gap-1.5 text-[11px] font-medium ${
              aiCfg.connected ? 'text-indigo-700' : 'text-slate-500'
            }`}
          >
            <Bot className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">
              {aiCfg.connected
                ? `AI 연결됨 · ${aiCfg.label ?? 'AI'}${aiCfg.model ? ` · ${aiCfg.model}` : ''} (실패 시 규칙 엔진 자동 폴백)`
                : 'AI 미연결 — 규칙 엔진 + Google 검색 폴백으로 동작'}
            </span>
          </span>
        </div>

        {aiNote ? (
          <p
            data-testid="cb-ai-note"
            role="status"
            className="mt-2 break-words rounded-lg border border-indigo-200/70 bg-indigo-50/60 px-3 py-2 text-[11.5px] font-semibold leading-relaxed text-indigo-900"
          >
            {aiNote}
          </p>
        ) : null}
      </div>

      {/* 3) Google 검색 폴백 + 붙여넣은 텍스트에서 커맨드 추출 */}
      {unmatched ? (
        <div
          data-testid="cb-google-fallback"
          className="min-w-0 space-y-2.5 rounded-xl border border-sky-200 bg-sky-50/60 p-3.5"
        >
          <p className="text-[13px] font-semibold text-sky-950">
            🔎 내장 규칙 엔진이 인식하지 못했어요 — Google에서 찾아보세요
          </p>
          {result && result.hints.length > 0 ? (
            <ul data-testid="cb-hints" className="list-disc space-y-0.5 pl-5 text-[11.5px] leading-relaxed text-sky-950/85">
              {result.hints.map((h) => (
                <li key={h} className="break-words">{h}</li>
              ))}
            </ul>
          ) : null}
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <a
              data-testid="cb-google-link"
              href={googleUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-sky-300 bg-white px-3.5 text-[12.5px] font-bold text-sky-900 transition-colors hover:bg-sky-100"
            >
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              Google에서 찾기
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>
            <span className="hidden min-w-0 flex-1 break-all font-mono text-[10.5px] leading-relaxed text-sky-900/70 sm:block">
              {googleUrl}
            </span>
          </div>

          {/* 검색 결과 텍스트에서 커맨드 추출 */}
          <div className="min-w-0 rounded-lg border border-sky-200/80 bg-white p-3">
            <label htmlFor="cb-extract-input" className="block text-[12px] font-semibold text-slate-800">
              검색 결과 텍스트에서 커맨드 추출
            </label>
            <p className="mt-0.5 break-keep text-[11px] leading-relaxed text-slate-500">
              Google 검색 결과·위키 글을 통째로 복사해 붙여넣으면 Java 명령어만 추려 줍니다. 개행·세미콜론·널바이트는 잘라내고, 위험한 명령은 경고를 붙입니다.
            </p>
            <textarea
              id="cb-extract-input"
              data-testid="cb-extract-input"
              rows={3}
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder={'예)\n/effect give @a speed 30 1\n/gamerule commandBlockOutput false'}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="mt-1.5 block min-h-[84px] w-full min-w-0 resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-[12.5px] leading-relaxed text-slate-900 break-all shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-colors placeholder:font-sans placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/10"
            />
            <button
              type="button"
              data-testid="cb-extract-run"
              onClick={handleExtract}
              className="mt-2 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3.5 text-[12.5px] font-bold text-sky-900 transition-colors hover:bg-sky-100 sm:w-auto"
            >
              <Wand2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              커맨드 추출
            </button>

            {extractRan ? (
              candidates && candidates.length > 0 ? (
                <ul data-testid="cb-extract-results" className="mt-2.5 space-y-2">
                  {candidates.map((c, idx) => (
                    <li
                      key={`${c.line}-${c.command}-${idx}`}
                      data-testid={`cb-extract-item-${idx}`}
                      data-risk={c.risk}
                      className={`min-w-0 rounded-lg border p-2.5 ${riskStyle(c.risk)}`}
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[10.5px] font-bold">
                        <span className="rounded-md border border-white bg-white/70 px-1.5 py-0.5">{riskLabel(c.risk)}</span>
                        <span className="font-medium opacity-80">{c.line}번째 줄 · {c.source === 'slash' ? '/ 포함' : '키워드'}</span>
                        {c.sanitized ? (
                          <span className="rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-amber-900">
                            인젝션 제거({c.removed.join(', ')})
                          </span>
                        ) : null}
                      </div>
                      <code className="mt-1 block break-all font-mono text-[12px] font-semibold text-slate-900">
                        {c.command}
                      </code>
                      {c.warnings.length > 0 ? (
                        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[11px] leading-relaxed break-words">
                          {c.warnings.map((w) => (
                            <li key={w}>{w}</li>
                          ))}
                        </ul>
                      ) : null}
                      <button
                        type="button"
                        data-testid={`cb-extract-fill-${idx}`}
                        onClick={() => {
                          setCommandText(c.command);
                          setFeedback({
                            tone: c.risk === 'danger' ? 'err' : 'ok',
                            text:
                              c.risk === 'danger'
                                ? '위험 경고가 있는 명령어를 위 칸에 채웠어요 — 실행하지 말고 꼭 확인하세요.'
                                : '추출한 명령어를 위 칸에 채웠어요.',
                          });
                        }}
                        className="mt-2 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-[12px] font-bold text-slate-800 transition-colors hover:bg-slate-50 sm:w-auto"
                      >
                        위에 채우기
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p data-testid="cb-extract-empty" className="mt-2 break-words text-[11.5px] leading-relaxed text-slate-600">
                  추출된 커맨드가 없어요. <code className="font-mono">/effect give @a speed 30 1</code> 처럼 명령어로 시작하는 줄이나 백틱(`)으로 감싼 명령어를 붙여넣어 보세요.
                </p>
              )
            ) : null}
          </div>
        </div>
      ) : null}

      {/* 4) 기본 접힘 자세한 설명 (3줄 요약) */}
      <div className="min-w-0">
        <DetailToggle
          testId="cb-explain-toggle"
          open={explainOpen}
          onToggle={() => setExplainOpen((v) => !v)}
          label="자세한 설명 보기"
        />
        <CollapsePanel id="cb-explain-toggle-panel" open={explainOpen}>
          <ul
            data-testid="cb-explain-content"
            className="mt-2 space-y-1.5 rounded-xl border border-hairline bg-slate-50/80 px-3.5 py-3 text-[11.5px] leading-relaxed text-slate-700"
          >
            {EXPLAIN_LINES.map((line) => (
              <li key={line.title} className="break-words">
                <strong className="font-semibold text-slate-900">{line.title}</strong> — {line.body}
              </li>
            ))}
          </ul>
        </CollapsePanel>
      </div>
    </section>
  );
}

export default CommandBlockGeneratorCard;
