/**
 * NeoForgeVelocityCard — 서버 엔진 · 듀얼 서버(Velocity 2서버) 선택 카드
 *
 * - 기본값은 PaperMC (기존 빌더 흐름 100% 그대로 — 이 카드는 다른 설정을 강제로 바꾸지 않는다).
 * - NeoForge 26.3 (모드 서버) / Velocity 2서버 (mods + plugins 동시) 선택 시
 *   한 줄 요약 · 복사 가능한 명령/선택 · ViaProxy 자동 브리지 안내를 항상 보여 주고,
 *   포트 격리 · 버전 매트릭스 · RAM/CPU 자동 조절 · AI 반복 비교(parity_score) · 클라이언트 모드 한계는
 *   AdaptiveWarningsSection 의 DetailToggle + CollapsePanel 로 기본 접힘(자세한 설명 보기/접기) 안에 둔다.
 * - 터치 타겟 44px+ · 390px 모바일 가로 넘침 0.
 */
import { useMemo, useState } from 'react';
import { Check, Copy, Cpu, Layers, Network, Server } from 'lucide-react';
import { CollapsePanel, DetailToggle } from './AdaptiveWarningsSection';
import { copyTextToClipboard } from '../utils/clipboard';
import { useEngineChoice, type ServerEngineChoice } from './engineStore';

export type { ServerEngineChoice }; 

/** NeoForge 직접(Geyser-NeoForge) 대응 기준 버전 — 이보다 낮으면 ViaProxy 자동 브리지가 필요하다. */
export const NEOFORGE_TARGET_VERSION = '26.3';

const VERSION_RE = /^[vV]?(\d+)\.(\d+)(?:\.(\d+))?/;

/** '1.21.1' · 'v1.20.4' · '26.3' → [major, minor, patch] (해석 불가면 null) */
export function parseMcVersion(raw: string): [number, number, number] | null {
  const m = VERSION_RE.exec(String(raw ?? '').trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)];
}

/** 선택한 MC 버전이 26.3 미만인가 — true 면 ViaProxy + Geyser-ViaProxy 자동 브리지 대상. */
export function isBelowNeoForgeTarget(mcVersion: string): boolean {
  const v = parseMcVersion(mcVersion);
  const target = parseMcVersion(NEOFORGE_TARGET_VERSION);
  if (!v || !target) return false;
  if (v[0] !== target[0]) return v[0] < target[0];
  if (v[1] !== target[1]) return v[1] < target[1];
  return v[2] < target[2];
}

interface EngineOption {
  id: ServerEngineChoice;
  name: string;
  sub: string;
}

const ENGINE_OPTIONS: readonly EngineOption[] = [
  { id: 'velocity', name: 'Velocity 2서버', sub: '기본 · mods + plugins 동시' },
  { id: 'paper', name: 'PaperMC', sub: '플러그인만 · plugins/' },
  { id: 'neoforge', name: 'NeoForge 26.3', sub: '모드만 · mods/' },
];

export interface NeoForgeVelocityCardProps {
  mcVersion: string;
  javaPort: number;
  bedrockPort: number;
  ramGb: number;
}

const LI_CLASS = 'flex gap-1.5 break-words';
const LI_DOT_CLASS = 'mt-[7px] h-1 w-1 shrink-0 rounded-full bg-emerald-500';

export function NeoForgeVelocityCard({
  mcVersion,
  javaPort,
  bedrockPort,
  ramGb,
}: NeoForgeVelocityCardProps) {
  // 엔진 선택은 `모드+플러그인` 탭(DualServerTab)과 같은 공유 상태(engineStore)를 씁니다.
  const { engine, setEngine } = useEngineChoice();
  const [detailOpen, setDetailOpen] = useState(false);
  const [limitsOpen, setLimitsOpen] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const belowTarget = isBelowNeoForgeTarget(mcVersion);
  const ramMb = Math.max(512, Math.round(ramGb * 1024));
  const showViaProxy = engine !== 'paper' && belowTarget;

  const choiceCommand = useMemo(() => {
    if (engine === 'paper') {
      return `python neoforge_config.py --mc-version ${mcVersion} --engine paper --ram-mb ${ramMb} --out ./neoforge_kit`;
    }
    if (engine === 'neoforge') {
      return `python neoforge_config.py --mc-version ${mcVersion} --engine neoforge --ram-mb ${ramMb} --out ./neoforge_kit`;
    }
    return `Velocity 2서버 · NeoForge 127.0.0.1:25567 + Paper 127.0.0.1:25566 · Velocity 25565/TCP · Geyser 19132/TCP+UDP · /server mods ↔ /server lobby · ./velocity_dual_server/`;
  }, [engine, mcVersion, ramMb]);

  const selectEngine = (next: ServerEngineChoice) => {
    setEngine(next);
    // 엔진을 바꾸면 상세 설명은 다시 기본 접힘으로 돌아간다.
    setDetailOpen(false);
    setLimitsOpen(false);
    setCopyState('idle');
  };

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(choiceCommand);
    setCopyState(ok ? 'copied' : 'failed');
    window.setTimeout(() => setCopyState('idle'), 1800);
  };

  return (
    <section
      data-testid="engine-selector-card"
      data-engine={engine}
      aria-labelledby="engineSelectorTitle"
      className="space-y-4 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6"
    >
      {/* 카드 헤더 — 선택 사항 · 기본 PaperMC */}
      <div className="flex flex-col gap-2 border-b border-hairline pb-4 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-emerald-200/70 bg-emerald-50 text-emerald-700"
          >
            <Layers className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2
              id="engineSelectorTitle"
              className="font-display text-[17px] font-semibold tracking-tight text-slate-900"
            >
              서버 엔진 · 듀얼 서버 선택
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              기본은 Velocity 2서버(mods + plugins 둘 다) — 플러그인만 쓰거나 모드만 쓰려면 아래에서
              바꾸세요. 선택은 「모드+플러그인」 탭과 같은 상태입니다.
            </p>
          </div>
        </div>
        <span className="shrink-0 self-start rounded-full border border-hairline bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-600 sm:mt-0.5">
          기본 Velocity 2서버
        </span>
      </div>

      {/* 엔진 선택 토글 필 — 터치 타겟 44px+ · 390px 에서는 1열 스택 */}
      <div
        role="group"
        aria-label="서버 엔진 선택"
        data-testid="engine-choice-group"
        className="grid grid-cols-1 gap-2 sm:grid-cols-3"
      >
        {ENGINE_OPTIONS.map((opt) => {
          const selected = engine === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              data-testid={`engine-choice-${opt.id}`}
              aria-pressed={selected}
              onClick={() => selectEngine(opt.id)}
              className={`flex min-h-[56px] w-full cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all active:translate-y-px ${
                selected
                  ? 'border-emerald-500/70 bg-emerald-50/60 shadow-[0_0_0_3px_rgba(5,150,105,0.08)]'
                  : 'border-hairline bg-white hover:border-slate-300 hover:bg-slate-50/50'
              }`}
            >
              <span
                aria-hidden="true"
                className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border transition-colors ${
                  selected
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-slate-300 bg-white text-transparent'
                }`}
              >
                <Check className="h-3 w-3" strokeWidth={3} />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold leading-snug text-slate-900">
                  {opt.name}
                </span>
                <span className="mt-0.5 block text-[11px] font-medium leading-snug text-slate-600">
                  {opt.sub}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* 항상 보이는 1줄 요약 */}
      <div
        data-testid="engine-selector-summary"
        role="status"
        aria-live="polite"
        className="rounded-xl border border-emerald-200/80 bg-emerald-50/45 px-3.5 py-3 text-xs leading-relaxed text-slate-800"
      >
        {engine === 'paper' && (
          <p className="break-words">
            <strong className="font-semibold text-emerald-900">PaperMC 단독 엔진</strong> — 지금 설정한
            버전({mcVersion})·포트(TCP {javaPort} · UDP+TCP {bedrockPort})·플러그인 옵션 그대로 서버
            팩(ZIP)이 만들어집니다. 추가로 준비할 것은 없습니다.
          </p>
        )}
        {engine === 'neoforge' && (
          <p className="break-words">
            <strong className="font-semibold text-emerald-900">NeoForge {mcVersion} 모드 서버</strong> —{' '}
            {belowTarget
              ? '26.3 미만이라 ViaProxy 자동 브리지로 Bedrock 을 연결합니다. '
              : ''}
            <code className="font-mono text-[11px]">mods/</code> 에{' '}
            <code className="font-mono text-[11px]">Geyser-NeoForge</code> +{' '}
            <code className="font-mono text-[11px]">Floodgate-NeoForge</code> ·{' '}
            <code className="font-mono text-[11px]">nethernet</code> ·{' '}
            <span className="font-mono text-[11px]">19132/TCP+UDP</span>
          </p>
        )}
        {engine === 'velocity' && (
          <div className="space-y-1.5">
            <p className="break-words">
              <strong className="font-semibold text-emerald-900">Velocity 2서버</strong> — NeoForge{' '}
              <span className="font-mono text-[11px]">127.0.0.1:25567</span> + Paper{' '}
              <span className="font-mono text-[11px]">127.0.0.1:25566</span> 뒤에{' '}
              <code className="font-mono text-[11px]">Velocity + Geyser-Velocity</code> (
              <span className="font-mono text-[11px]">25565/TCP</span> ·{' '}
              <span className="font-mono text-[11px]">19132/TCP+UDP</span>) ·{' '}
              <code className="font-mono text-[11px]">/server mods</code> ↔{' '}
              <code className="font-mono text-[11px]">/server lobby</code>
            </p>
            <p className="break-words text-[11px] text-slate-600">
              RAM/CPU 자동 감지 — Low / 16GB Gaming / 16GB Dedicated / High 중에서 알아서 고릅니다.
              수동 안전 모드 토글 없음.
            </p>
          </div>
        )}
      </div>

      {/* 선택한 버전이 26.3 미만이면 ViaProxy + Geyser-ViaProxy 자동 브리지 안내 */}
      {showViaProxy && (
        <div
          data-testid="engine-viaproxy-notice"
          role="status"
          className="flex items-start gap-2 rounded-xl border border-amber-300/80 bg-amber-50/80 px-3.5 py-3 text-xs leading-relaxed text-amber-950"
        >
          <Network className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <p className="min-w-0 break-words">
            <strong className="font-semibold">ViaProxy + Geyser-ViaProxy 자동 브리지</strong> — 선택한 버전{' '}
            <span className="font-mono text-[11px]">{mcVersion}</span> 은 26.3보다 낮아 Geyser-NeoForge
            가 직접 붙지 않습니다.{' '}
            <code className="font-mono text-[11px]">viaproxy_bridge/</code> (
            <code className="font-mono text-[11px]">viaproxy.yml</code> ·{' '}
            <code className="font-mono text-[11px]">start_viaproxy.bat</code> · Geyser-ViaProxy · 서버 연결{' '}
            <span className="font-mono text-[11px]">127.0.0.1:25568</span>) 를 자동으로 함께 생성합니다.
          </p>
        </div>
      )}

      {/* 계속 보이는 복사 가능한 명령 / 선택 요약 */}
      <div className="rounded-xl border border-hairline bg-slate-50/70 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[11px] font-semibold text-slate-600">
            {engine === 'velocity' ? '복사해 둘 선택 요약' : '복사해 둘 실행 명령 (Windows)'}
          </h3>
          <button
            type="button"
            onClick={() => {
              void handleCopy();
            }}
            data-testid="engine-copy-choice"
            aria-label="엔진 선택 명령 복사"
            className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-hairline bg-white px-3 text-[11.5px] font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 active:translate-y-px"
          >
            {copyState === 'copied' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                <span className="text-emerald-700">복사됨</span>
              </>
            ) : copyState === 'failed' ? (
              <>
                <Copy className="h-3.5 w-3.5 text-red-500" aria-hidden="true" />
                <span className="text-red-600">복사 실패</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>복사</span>
              </>
            )}
          </button>
        </div>
        <code
          data-testid="engine-choice-code"
          className="mt-1.5 block whitespace-pre-wrap break-words rounded-lg bg-white px-2.5 py-2 font-mono text-[11px] leading-relaxed text-slate-800"
        >
          {choiceCommand}
        </code>
      </div>

      {/* 항상 보이는 다운로드/미리보기 안내 (Windows 먼저) */}
      <div
        data-testid="engine-download-note"
        className="rounded-xl border border-sky-200/80 bg-sky-50/60 px-3.5 py-3 text-[11.5px] leading-relaxed text-sky-950"
      >
        <p className="break-words">
          <strong className="font-semibold">🪟 Windows 먼저 · 다운로드/미리보기</strong> —{' '}
          <code className="font-mono text-[11px]">neoforge_config.py</code> 가{' '}
          <code className="font-mono text-[11px]">start_neoforge.bat</code>
          {showViaProxy
            ? ' 과 viaproxy_bridge/start_viaproxy.bat 을 함께'
            : ' 을'}{' '}
          만들고, 듀얼 서버 묶음은{' '}
          <code className="font-mono text-[11px]">velocity_dual_server/</code>, AI 반복 비교는{' '}
          <code className="font-mono text-[11px]">parity_loop_neoforge.py</code> 입니다.
          {engine === 'paper' ? ' PaperMC 단독 엔진은 지금의 ZIP 다운로드·미리보기를 그대로 씁니다.' : ''}
        </p>
      </div>

      {/* 상세 1 — 포트 격리 · 버전 매트릭스 · 메모리 자동 조절 (기본 접힘) */}
      <div className="space-y-2">
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="inline-flex min-w-0 items-center gap-1.5 text-[11.5px] font-bold text-slate-900">
            <Server className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            포트 격리 · 버전 매트릭스 · 메모리 자동 조절
          </h3>
          <DetailToggle
            testId="engine-detail-toggle"
            open={detailOpen}
            onToggle={() => setDetailOpen((v) => !v)}
          />
        </div>
        <CollapsePanel id="engine-detail-toggle-panel" open={detailOpen}>
          <ul className="mt-2 space-y-1.5 rounded-xl border border-hairline bg-slate-50/80 px-3 py-2.5 text-[11.5px] leading-relaxed text-slate-700">
            {engine === 'paper' && (
              <>
                <li className={LI_CLASS}>
                  <span className={LI_DOT_CLASS} aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-slate-900">기존 PaperMC 흐름 그대로</strong> —
                    버전 {mcVersion} · Java TCP {javaPort} · Bedrock UDP+TCP {bedrockPort} · 플러그인
                    옵션 · EULA 동의가 지금 그대로 ZIP에 반영됩니다.
                  </span>
                </li>
                <li className={LI_CLASS}>
                  <span className={LI_DOT_CLASS} aria-hidden="true" />
                  <span>
                    엔진을 바꿔도 오른쪽 미리보기 탭과 ② 설정 맞춤(ZIP) · ① 기본 설치(통합 ZIP) · EULA
                    가드 동작은 변하지 않습니다.
                  </span>
                </li>
                <li className={LI_CLASS}>
                  <span className={LI_DOT_CLASS} aria-hidden="true" />
                  <span>
                    NeoForge 26.3 · Velocity 2서버는 모드 서버 또는 mods + plugins 동시 운영이 필요할
                    때만 고르면 됩니다.
                  </span>
                </li>
              </>
            )}
            {engine === 'neoforge' && (
              <>
                <li className={LI_CLASS}>
                  <span className={LI_DOT_CLASS} aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-slate-900">mods/ 구성</strong> —
                    Geyser-NeoForge 2.12.2(build 1351) · Floodgate-Neoforge 2.2.7-b69. 서버 사이드
                    모드와만 동작합니다.
                  </span>
                </li>
                <li className={LI_CLASS}>
                  <span className={LI_DOT_CLASS} aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-slate-900">전송/포트</strong> — transport{' '}
                    <code className="font-mono text-[10.5px]">nethernet</code> · Bedrock{' '}
                    <code className="font-mono text-[10.5px]">19132/TCP+UDP</code> · Java{' '}
                    <code className="font-mono text-[10.5px]">25565/TCP</code>. Geyser 설정은{' '}
                    <code className="font-mono text-[10.5px]">config/Geyser-NeoForge/config.yml</code>,
                    Floodgate 는 <code className="font-mono text-[10.5px]">config/floodgate/config.yml</code>{' '}
                    에 생성됩니다.
                  </span>
                </li>
                <li className={LI_CLASS}>
                  <span className={LI_DOT_CLASS} aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-slate-900">버전 매트릭스</strong> — 26.3 =
                    NeoForge 직접 연결(브리지 없음) / 26.3 미만(예: 26.2 · 1.21.1 · 1.20.4 · 1.20.1) =
                    ViaProxy 3.5.1 + Geyser-ViaProxy 자동 추가(
                    <code className="font-mono text-[10.5px]">viaproxy_bridge/</code>, Geyser-ViaProxy 가{' '}
                    <code className="font-mono text-[10.5px]">127.0.0.1:25568</code> 로 연결).
                  </span>
                </li>
                <li className={LI_CLASS}>
                  <span className={LI_DOT_CLASS} aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-slate-900">핀 고정</strong> —{' '}
                    <code className="font-mono text-[10.5px]">mods/MODS_PINS.txt</code> ·{' '}
                    <code className="font-mono text-[10.5px]">mods_pins.json</code> 에 다운로드 URL 과
                    SHA-256 이 고정됩니다.
                  </span>
                </li>
                <li className={LI_CLASS}>
                  <span className={LI_DOT_CLASS} aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-slate-900">EULA</strong> — eula.txt 는{' '}
                    <code className="font-mono text-[10.5px]">eula=false</code> 로 생성됩니다. 자동
                    동의하지 않으니 서버를 켜기 전에 직접 확인하세요.
                  </span>
                </li>
              </>
            )}
            {engine === 'velocity' && (
              <>
                <li className={LI_CLASS}>
                  <span className={LI_DOT_CLASS} aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-slate-900">포트 격리</strong> — 외부에 열리는
                    포트는 Velocity <code className="font-mono text-[10.5px]">25565/TCP</code> 와
                    Geyser-Velocity <code className="font-mono text-[10.5px]">19132/TCP+UDP</code> 뿐입니다.
                    NeoForge <code className="font-mono text-[10.5px]">127.0.0.1:25567</code> · Paper{' '}
                    <code className="font-mono text-[10.5px]">127.0.0.1:25566</code> 은 로컬 전용이라
                    바깥에 노출되지 않습니다.
                  </span>
                </li>
                <li className={LI_CLASS}>
                  <span className={LI_DOT_CLASS} aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-slate-900">서버 이동</strong> — 게임 안에서{' '}
                    <code className="font-mono text-[10.5px]">/server mods</code> ↔{' '}
                    <code className="font-mono text-[10.5px]">/server lobby</code> 로 두 서버를 오갑니다.
                  </span>
                </li>
                <li className={LI_CLASS}>
                  <span className={LI_DOT_CLASS} aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-slate-900">RAM/CPU 자동 감지</strong> — Low / 16GB
                    Gaming / 16GB Dedicated / High 중에서 자동으로 골라 배분합니다. 수동 안전 모드
                    (safe-mode) 토글이 필요 없습니다.
                  </span>
                </li>
                <li className={LI_CLASS}>
                  <span className={LI_DOT_CLASS} aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-slate-900">mods + plugins 동시</strong> —
                    NeoForge 쪽은 <code className="font-mono text-[10.5px]">mods/</code>(Geyser-NeoForge ·
                    Floodgate-NeoForge), Paper 쪽은{' '}
                    <code className="font-mono text-[10.5px]">plugins/</code> 로 나뉘고, 앞단 Velocity 에
                    Geyser-Velocity 가 붙습니다.
                  </span>
                </li>
                <li className={LI_CLASS}>
                  <span className={LI_DOT_CLASS} aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-slate-900">버전 매트릭스</strong> — 26.3 =
                    NeoForge 직접 / 26.3 미만(예: 1.21.1 · 1.20.4 · 1.20.1) = ViaProxy + Geyser-ViaProxy
                    자동 추가.
                  </span>
                </li>
                <li className={LI_CLASS}>
                  <span className={LI_DOT_CLASS} aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-slate-900">EULA</strong> — eula.txt 는{' '}
                    <code className="font-mono text-[10.5px]">eula=false</code> 로 생성 — 자동 동의하지
                    않습니다.
                  </span>
                </li>
              </>
            )}
          </ul>
        </CollapsePanel>
      </div>

      {/* 상세 2 — AI 반복 비교(parity_score) · 클라이언트 모드 한계 (기본 접힘) */}
      <div className="space-y-2">
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="inline-flex min-w-0 items-center gap-1.5 text-[11.5px] font-bold text-slate-900">
            <Cpu className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            AI 반복 비교(parity_score) · 클라이언트 모드 한계
          </h3>
          <DetailToggle
            testId="engine-limits-toggle"
            open={limitsOpen}
            onToggle={() => setLimitsOpen((v) => !v)}
          />
        </div>
        <CollapsePanel id="engine-limits-toggle-panel" open={limitsOpen}>
          <ul className="mt-2 space-y-1.5 rounded-xl border border-hairline bg-slate-50/80 px-3 py-2.5 text-[11.5px] leading-relaxed text-slate-700">
            <li className={LI_CLASS}>
              <span className={LI_DOT_CLASS} aria-hidden="true" />
              <span>
                <strong className="font-semibold text-slate-900">AI 반복 비교 루프</strong> —{' '}
                <code className="font-mono text-[10.5px]">parity_loop_neoforge.py</code> 가 모드 .jar 를
                먼저 <strong className="font-semibold">portable</strong>(명령어 · 레시피 · 이벤트 · 설정 ·
                단순 아이템/블록)과 <strong className="font-semibold">manual_required</strong> 로 정직하게
                나눕니다. 초안 → 비교 → 보완 → 재점수 라운드를 돌며{' '}
                <code className="font-mono text-[10.5px]">parity_score</code>(0–100%)가 목표(기본 90%)에
                도달하면 멈추고, 최대 라운드 또는 3회 연속 진전 없음(
                <code className="font-mono text-[10.5px]">STALLED_NO_PROGRESS</code>)이면 안전하게
                종료합니다. 결과는 <code className="font-mono text-[10.5px]">PARITY_DIFF_REPORT.md</code>{' '}
                로 남습니다.
              </span>
            </li>
            <li className={LI_CLASS}>
              <span className={LI_DOT_CLASS} aria-hidden="true" />
              <span>
                <strong className="font-semibold text-slate-900">클라이언트 모드 한계</strong> — 클라이언트
                3D 렌더링 · 셰이더 · 커스텀 GUI · 코어믹스는 자동 변환하지 않고{' '}
                <code className="font-mono text-[10.5px]">manual_required</code> 로 표시합니다(가짜 변환
                없음). 클라이언트 전용 모드는 PC 모드 클라이언트에서만 보이고, 모바일 베드락은 Geyser 가
                변환할 수 있는 범위까지만 접속됩니다.
              </span>
            </li>
            <li className={LI_CLASS}>
              <span className={LI_DOT_CLASS} aria-hidden="true" />
              <span>
                <strong className="font-semibold text-slate-900">모드 서버는 PC 모드 클라이언트 필요</strong>{' '}
                — NeoForge 모드를 함께 쓰려면 PC 유저도 같은 모드가 설치된 클라이언트가 필요합니다.
              </span>
            </li>
            <li className={LI_CLASS}>
              <span className={LI_DOT_CLASS} aria-hidden="true" />
              <span>
                <strong className="font-semibold text-slate-900">AI 연결</strong> — AI 제공자를 설정하지
                않아도 내장 규칙/모의 러너로 루프를 검증할 수 있습니다.
              </span>
            </li>
          </ul>
        </CollapsePanel>
      </div>
    </section>
  );
}

export default NeoForgeVelocityCard;
