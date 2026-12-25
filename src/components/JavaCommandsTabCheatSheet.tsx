import { useState } from 'react';
import { Check, Copy, ExternalLink, Keyboard, Terminal } from 'lucide-react';
import { copyTextToClipboard } from '../utils/clipboard';

interface CheatSheetCommand {
  id: string;
  label: string;
  command: string;
}

type CommandTarget = 'console' | 'chat';

/** 플레이어 닉네임이 들어가는 명령어 (동적 치환 대상) */
const PLAYER_COMMANDS: Array<{ id: string; label: string; build: (name: string) => string }> = [
  { id: 'op', label: '관리자(OP) 권한 주기', build: (name) => `op ${name}` },
  { id: 'whitelist', label: '화이트리스트에 추가', build: (name) => `whitelist add ${name}` },
  { id: 'gamemode', label: '크리에이티브 모드로 전환', build: (name) => `gamemode creative ${name}` },
  { id: 'tp', label: '좌표로 이동시키기', build: (name) => `tp ${name} 0 100 0` },
];

/** 닉네임과 무관한 고정 명령어 */
const STATIC_COMMANDS: CheatSheetCommand[] = [
  { id: 'save-all', label: '월드 저장', command: 'save-all' },
  { id: 'list', label: '접속자 목록 보기', command: 'list' },
  { id: 'tps', label: 'TPS 확인 (Paper)', command: 'tps' },
];

/**
 * ⌨️ Java 명령어 & 모바일 Tab 치트시트 (v12.5)
 *
 * - 서버 본체는 PaperMC(Java) → PC·모바일·콘솔 모두 Java 문법.
 * - Floodgate 를 쓰면 모바일 닉네임에 `.` 접두사가 붙는다 → `op .닉네임`.
 * - 닉네임 입력칸 + 모바일 `.` 접두사 토글 + 콘솔(`/` 생략)/인게임 채팅(`/` 포함) 토글로
 *   모든 플레이어 대상 명령어(op · whitelist add · gamemode creative · tp)와 복사 버튼을
 *   실행 가능한 정확한 명령어로 즉시 바꿔 준다.
 * - 입력칸에 `.Steve` 처럼 점을 붙여도 중복 `.` 없이 한 번만 붙는다.
 * - 입력이 비면 `.닉네임` (접두사 OFF 면 `닉네임`) 예시로 자연스럽게 되돌아간다.
 * - Tab 키의 두 가지 의미(자동완성 vs 접속자 목록)를 PC/모바일로 나눠 안내.
 * - TAB (NEZNAMY) 플러그인은 기본 제공(자동 다운로드) 안내 + 공식 링크.
 */
export function JavaCommandsTabCheatSheet() {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [nickname, setNickname] = useState('');
  const [bedrockPrefix, setBedrockPrefix] = useState(true);
  const [commandTarget, setCommandTarget] = useState<CommandTarget>('console');

  // 입력칸에 `.Steve` 처럼 점을 붙여도 앞쪽 점은 모두 떼고, 접두사 토글에 따라 한 번만 붙인다.
  const trimmedNickname = nickname.trim();
  const nicknameBody = trimmedNickname.replace(/^\.+/, '');
  const playerName =
    nicknameBody.length > 0
      ? `${bedrockPrefix ? '.' : ''}${nicknameBody}`
      : bedrockPrefix
        ? '.닉네임'
        : '닉네임';

  const slashPrefix = commandTarget === 'chat' ? '/' : '';
  const commands: CheatSheetCommand[] = [
    ...PLAYER_COMMANDS.map((item) => ({
      id: item.id,
      label: item.label,
      command: `${slashPrefix}${item.build(playerName)}`,
    })),
    ...STATIC_COMMANDS.map((item) => ({
      ...item,
      command: `${slashPrefix}${item.command}`,
    })),
  ];

  const resetCopyFeedback = () => {
    setCopiedKey(null);
    setFailedKey(null);
  };

  const handleCopy = async (id: string, text: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setFailedKey(null);
      setCopiedKey(id);
      window.setTimeout(() => setCopiedKey((cur) => (cur === id ? null : cur)), 1800);
    } else {
      setCopiedKey(null);
      setFailedKey(id);
      window.setTimeout(() => setFailedKey((cur) => (cur === id ? null : cur)), 2600);
    }
  };

  return (
    <section
      id="java-commands-tab"
      data-testid="java-commands-tab"
      aria-labelledby="java-commands-tab-title"
      className="scroll-mt-28 space-y-5 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6"
    >
      <div className="flex items-start gap-3 border-b border-hairline pb-4">
        <span
          aria-hidden="true"
          className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-emerald-200/70 bg-emerald-50 text-emerald-700"
        >
          <Keyboard className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h2
            id="java-commands-tab-title"
            className="font-display text-[17px] font-semibold tracking-tight text-slate-900"
          >
            ⌨️ Java 명령어 &amp; 모바일 Tab 치트시트
          </h2>
          <p className="mt-1 break-keep text-xs leading-relaxed text-slate-500">
            서버 본체가 PaperMC(Java)이므로 PC·모바일·콘솔 모두 <strong className="font-semibold text-slate-700">Java 문법</strong>을 씁니다.
            자주 쓰는 명령은 복사 버튼으로 바로 옮겨 쓰세요.
          </p>
        </div>
      </div>

      {/* 1) 명령어 기준 + Floodgate .닉네임 주의 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/60 p-3.5">
          <p className="text-[13px] font-semibold text-emerald-900">📌 명령어 기준 — 모두 Java 문법</p>
          <p className="mt-1 break-keep text-xs leading-relaxed text-emerald-900/80">
            PC(Java)든 모바일(Bedrock)이든 서버 콘솔이든 명령어는 하나입니다. 모바일 앱 채팅에 입력해도
            Geyser가 Java 명령어로 전달합니다.
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
          <p className="text-[13px] font-semibold text-amber-900">⚠ Floodgate 닉네임은 앞에 <code className="font-mono">.</code> 이 붙습니다</p>
          <p className="mt-1 break-keep text-xs leading-relaxed text-amber-900/85">
            모바일 유저 닉네임은 보통 <code className="rounded bg-white/70 px-1 font-mono text-[11px]">.닉네임</code> 형태입니다.
            <strong className="font-semibold"> 콘솔</strong>은 <code className="rounded bg-white/70 px-1 font-mono text-[11px]">/</code> 없이{' '}
            <code className="rounded bg-white/70 px-1 font-mono text-[11px]">op .닉네임</code>,{' '}
            <strong className="font-semibold">인게임 채팅</strong>은{' '}
            <code className="rounded bg-white/70 px-1 font-mono text-[11px]">/op .닉네임</code>처럼 앞에 <code className="font-mono">/</code>를 붙입니다.
          </p>
        </div>
      </div>

      {/* 2) 닉네임 입력 + . 접두사 + 콘솔/채팅 토글 (Top 5 피드백 #5) */}
      <div
        data-testid="commands-customizer"
        className="rounded-xl border border-hairline bg-slate-50/80 p-3.5"
      >
        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
          <div className="min-w-0">
            <label
              htmlFor="commands-nickname"
              className="mb-1.5 block text-[11.5px] font-semibold text-slate-700"
            >
              플레이어 닉네임
            </label>
            <input
              id="commands-nickname"
              data-testid="commands-nickname-input"
              type="text"
              value={nickname}
              onChange={(e) => {
                resetCopyFeedback();
                setNickname(e.target.value);
              }}
              placeholder="닉네임 (예: Steve)"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm text-slate-900 shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-colors placeholder:font-sans placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/10"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[11.5px] font-semibold text-slate-700">명령어 형식</span>
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="명령어 입력 위치"
                className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1"
              >
                <button
                  type="button"
                  data-testid="commands-target-console"
                  aria-pressed={commandTarget === 'console'}
                  onClick={() => {
                    resetCopyFeedback();
                    setCommandTarget('console');
                  }}
                  className={`inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg px-2.5 text-[11.5px] font-semibold transition-colors sm:flex-none ${
                    commandTarget === 'console'
                      ? 'bg-emerald-700 text-white shadow-[0_1px_2px_rgba(0,113,227,0.30)]'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  콘솔 (/ 생략)
                </button>
                <button
                  type="button"
                  data-testid="commands-target-chat"
                  aria-pressed={commandTarget === 'chat'}
                  onClick={() => {
                    resetCopyFeedback();
                    setCommandTarget('chat');
                  }}
                  className={`inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg px-2.5 text-[11.5px] font-semibold transition-colors sm:flex-none ${
                    commandTarget === 'chat'
                      ? 'bg-emerald-700 text-white shadow-[0_1px_2px_rgba(0,113,227,0.30)]'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  인게임 채팅 (/ 포함)
                </button>
              </div>

              <button
                type="button"
                data-testid="commands-bedrock-prefix-toggle"
                role="switch"
                aria-checked={bedrockPrefix}
                onClick={() => {
                  resetCopyFeedback();
                  setBedrockPrefix((prev) => !prev);
                }}
                className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-[11.5px] font-semibold transition-colors ${
                  bedrockPrefix
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-2 w-2 rounded-full ${bedrockPrefix ? 'bg-emerald-500' : 'bg-slate-300'}`}
                />
                모바일 . 접두사 {bedrockPrefix ? '켜짐' : '꺼짐'}
              </button>
            </div>
          </div>
        </div>
        <p className="mt-2 break-keep text-[11px] leading-relaxed text-slate-500">
          닉네임을 비우면 <code className="rounded bg-white px-1 font-mono text-[10.5px]">{bedrockPrefix ? '.닉네임' : '닉네임'}</code> 예시로
          보여 드립니다. 입력칸에 <code className="rounded bg-white px-1 font-mono text-[10.5px]">.Steve</code>처럼 점을 붙여도
          중복 <code className="font-mono">.</code> 없이 한 번만 붙습니다.
        </p>
      </div>

      {/* 3) 자주 쓰는 명령어 복사 버튼 — 닉네임·형식 토글에 따라 즉시 갱신 */}
      <div>
        <h3 className="text-[13px] font-semibold text-slate-900">자주 쓰는 명령어 — 1클릭 복사</h3>
        <p
          data-testid="commands-format-hint"
          className="mt-0.5 break-keep text-[11.5px] leading-relaxed text-slate-500"
        >
          지금은{' '}
          <strong className="font-semibold text-slate-700">
            {commandTarget === 'console' ? '콘솔 기준(슬래시 생략)' : '인게임 채팅 기준(맨 앞 / 포함)'}
          </strong>
          이며, 현재 닉네임 <code className="rounded bg-slate-100 px-1 font-mono text-[11px] text-slate-800">{playerName}</code> 으로 복사할 수 있습니다.
        </p>
        <ul className="mt-2.5 grid grid-cols-1 gap-2 lg:grid-cols-2">
          {commands.map((item) => (
            <li
              key={item.id}
              className="flex min-w-0 items-center gap-2 rounded-xl border border-hairline bg-slate-50/70 py-1.5 pl-3 pr-1.5"
            >
              <span className="min-w-0 flex-1">
                <span className="block break-keep text-[11.5px] leading-snug text-slate-500">{item.label}</span>
                <code className="block break-all font-mono text-[12.5px] font-semibold text-slate-900">
                  {item.command}
                </code>
              </span>
              <button
                type="button"
                onClick={() => handleCopy(item.id, item.command)}
                aria-label={`${item.command} 복사`}
                data-testid={`copy-command-${item.id}`}
                className={`inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg border px-2.5 text-[11.5px] font-semibold transition-colors ${
                  copiedKey === item.id
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : failedKey === item.id
                      ? 'border-red-300 bg-red-50 text-red-700'
                      : 'border-hairline bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                {copiedKey === item.id ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>복사됨</span>
                  </>
                ) : failedKey === item.id ? (
                  <span>복사 실패</span>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>복사</span>
                  </>
                )}
              </button>
            </li>
          ))}
        </ul>
      </div>

      {/* 4) Tab 기능 2가지 */}
      <div>
        <h3 className="text-[13px] font-semibold text-slate-900">Tab 기능 2가지 — 자동완성 vs 접속자 목록</h3>
        <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-hairline bg-white p-3.5">
            <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-900">
              <Terminal className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              자동완성 (명령어·닉네임)
            </p>
            <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-slate-600">
              <li>
                <strong className="font-semibold text-slate-800">PC</strong> — 채팅창에서 <kbd className="rounded-md border border-hairline bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-800">Tab</kbd> 키
              </li>
              <li>
                <strong className="font-semibold text-slate-800">모바일</strong> — <code className="font-mono">/</code> 입력 후 키보드 위 후보를 터치
              </li>
            </ul>
            <p className="mt-2 rounded-lg border border-amber-200/70 bg-amber-50/70 px-2 py-1.5 text-[11px] leading-relaxed text-amber-900">
              베드락 UI 한계로 긴 인자(닉네임·좌표) 자동완성은 중간에 끊길 수 있습니다. 긴 명령은 위 복사 버튼을 쓰세요.
            </p>
          </div>
          <div className="rounded-xl border border-hairline bg-white p-3.5">
            <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-900">
              <Keyboard className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              접속자 목록 (플레이어 리스트)
            </p>
            <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-slate-600">
              <li>
                <strong className="font-semibold text-slate-800">PC</strong> — <kbd className="rounded-md border border-hairline bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-800">Tab</kbd> 키를 <strong className="font-semibold text-slate-800">꾹 누르기</strong>
              </li>
              <li>
                <strong className="font-semibold text-slate-800">모바일</strong> — 일시정지(메뉴) 화면 <strong className="font-semibold text-slate-800">우측</strong>에서 표시
              </li>
            </ul>
            <p className="mt-2 rounded-lg border border-hairline bg-slate-50 px-2 py-1.5 text-[11px] leading-relaxed text-slate-600">
              같은 <kbd className="rounded-md border border-hairline bg-white px-1 font-mono text-[10px]">Tab</kbd> 키라도 <strong className="font-semibold text-slate-800">입력 중</strong>이면 자동완성, <strong className="font-semibold text-slate-800">길게 누르기</strong>면 접속자 목록입니다.
            </p>
          </div>
        </div>
      </div>

      {/* 5) TAB (NEZNAMY) 플러그인 — 기본 제공 */}
      <div className="rounded-xl border border-sky-200/80 bg-sky-50/60 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[13px] font-semibold text-sky-950">🧩 TAB 플러그인 (NEZNAMY) — 기본 제공</p>
          <span className="rounded-md border border-sky-300/70 bg-white px-1.5 py-0.5 text-[10.5px] font-semibold text-sky-800">
            빌더 3단계에서 켜짐 · 체크 해제 가능
          </span>
        </div>
        <p className="mt-1.5 break-keep text-xs leading-relaxed text-sky-950/85">
          접속자 수·핑·TPS·머리말/꼬리말·역할 색상을 표시하는 선택 플러그인입니다. 이 빌더에서는{' '}
          <strong className="font-semibold">기본 제공(체크 켜짐)</strong>이라 <code className="rounded bg-white/80 px-1 font-mono text-[11px]">start-server.bat</code>이{' '}
          <code className="rounded bg-white/80 px-1 font-mono text-[11px]">plugins/TAB.jar</code>로 자동 다운로드합니다.{' '}
          <strong className="font-semibold">plugins/ 폴더에 넣고 서버를 재시작하면 Java·Bedrock 유저 모두에게 적용</strong>됩니다.
          원치 않으면 위 3단계의 TAB 체크를 끄면 됩니다.
        </p>
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] font-semibold">
          <a
            href="https://modrinth.com/plugin/tab-was-taken"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1 text-sky-800 underline decoration-sky-300 underline-offset-2 hover:text-sky-900 sm:min-h-0"
          >
            공식 배포 · Modrinth (tab-was-taken)
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
          <a
            href="https://github.com/NEZNAMY/TAB/releases"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1 text-sky-800 underline decoration-sky-300 underline-offset-2 hover:text-sky-900 sm:min-h-0"
          >
            GitHub Releases (NEZNAMY/TAB)
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </p>
      </div>
    </section>
  );
}
