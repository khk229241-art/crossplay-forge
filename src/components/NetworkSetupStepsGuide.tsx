/**
 * NetworkSetupStepsGuide — 🛠️ 원클릭 네트워크 자동 설정 · 단계별 펼침 가이드 (v12.5)
 *
 * - 기본은 전부 접힘. 각 단계를 개별 버튼으로 하나씩 펼치고/접으며,
 *   `모두 펼치기` / `모두 접기` 로 한 번에 열고 닫는다.
 * - 펼침은 순수 CSS `grid-template-rows: 0fr -> 1fr` + `opacity` 전환
 *   (`prefers-reduced-motion: reduce` 에서는 전역 `0s` 규칙으로 즉시 전환).
 * - 접근성: 각 버튼 aria-expanded · aria-controls · 44px+ 터치 타겟 ·
 *   닫힌 패널은 inert + aria-hidden · 본문 대비 4.5:1+ (text-slate-600 이상).
 * - Liquid Glass v1 톤(lg-glass) 유지 · 모바일 390px / 가로 844×390 / PC 1280×900 넘침 0.
 *
 * 1단계 원클릭 자동 설정 실행     : fix_network_auto.bat / setup_network_auto.sh
 * 2단계 접속 주소 구분            : 같은 집 Wi-Fi 내부 IP:19132 vs 다른 집 친구 공인 IP:19132
 * 3단계 UPnP 꺼짐 — 공유기 수동   : 19132 TCP+UDP 둘 다 포워딩 (UDP 만 열면 InitialConnection-149)
 * 4단계 이중 공유기 / 통신사 CGNAT : Playit.gg 터널 또는 오라클 클라우드 24시간 무료 서버
 */
import { useState, type ReactNode } from 'react';
import { ChevronDown, Maximize2, Minimize2, Network } from 'lucide-react';

export interface NetworkSetupStep {
  id: number;
  badge: string;
  title: string;
  summary: string;
  body: ReactNode;
}

export interface NetworkSetupStepsGuideProps {
  /** 버튼·패널 data-testid 접두사 */
  testId?: string;
  className?: string;
}

function StepCode({ children }: { children: ReactNode }) {
  return (
    <code className="rounded bg-white/85 px-1 py-0.5 font-mono text-[11px] font-semibold text-slate-900 break-all">
      {children}
    </code>
  );
}

export function buildNetworkSetupSteps(testId: string): NetworkSetupStep[] {
  return [
    {
      id: 1,
      badge: '1단계',
      title: '원클릭 자동 설정 실행',
      summary: '방화벽 19132 TCP+UDP · 25565 TCP + UPnP 포트 매핑 + 이중 공유기/CGNAT 자동 진단',
      body: (
        <div data-testid={`${testId}-body-1`} className="space-y-2 text-[12px] leading-relaxed text-slate-700">
          <p>
            <strong className="font-semibold text-slate-900">Windows</strong> — 서버 폴더에서{' '}
            <StepCode>fix_network_auto.bat</StepCode> 를 더블클릭하고 UAC 창에서 <strong>예</strong>를 누르세요.
            방화벽 인바운드 규칙 <StepCode>19132 TCP</StepCode> · <StepCode>19132 UDP</StepCode> ·{' '}
            <StepCode>25565 TCP</StepCode> 를 자동으로 추가한 뒤 <StepCode>tools\net_autofix.py</StepCode> 가
            UPnP 포트 매핑과 CGNAT 판별을 실행합니다.
          </p>
          <p>
            <strong className="font-semibold text-slate-900">Linux</strong> — 서버 폴더에서{' '}
            <StepCode>./setup_network_auto.sh</StepCode> 를 실행하세요. ufw 에{' '}
            <StepCode>19132/tcp</StepCode> · <StepCode>19132/udp</StepCode> · <StepCode>25565/tcp</StepCode> 를
            허용하고 같은 진단을 그대로 실행합니다.
          </p>
          <p className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-2 font-medium text-emerald-950">
            결과 화면의 <strong>‘같은 집 Wi-Fi’</strong> 와 <strong>‘다른 집 친구’</strong> 주소를 그대로
            친구에게 알려 주세요. UPnP 매핑이 성공하면 공유기를 따로 설정할 필요가 없습니다.
          </p>
        </div>
      ),
    },
    {
      id: 2,
      badge: '2단계',
      title: '접속 주소 구분 — 같은 집 Wi-Fi vs 다른 집 친구',
      summary: '같은 공유기는 내부 IP:19132 · 다른 집(외부)은 공인 IP:19132',
      body: (
        <div data-testid={`${testId}-body-2`} className="space-y-2 text-[12px] leading-relaxed text-slate-700">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="min-w-0 rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-2.5 py-2">
              <p className="text-[11.5px] font-bold text-emerald-900">같은 집 Wi-Fi</p>
              <p className="mt-0.5 break-words text-emerald-950/90">
                <StepCode>내부 IP:19132</StepCode> — 예: <StepCode>192.168.0.15:19132</StepCode>
              </p>
            </div>
            <div className="min-w-0 rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-2">
              <p className="text-[11.5px] font-bold text-sky-900">다른 집 친구</p>
              <p className="mt-0.5 break-words text-sky-950/90">
                <StepCode>공인 IP:19132</StepCode> — 예: <StepCode>203.0.113.10:19132</StepCode>
              </p>
            </div>
          </div>
          <p>
            모바일(베드락 26.60+)은 <StepCode>19132</StepCode>, PC 자바는 <StepCode>25565</StepCode> 입니다.
            PC와 폰이 같은 공유기에 있으면 공인 IP 가 아니라 <strong>내부 IP</strong> 로 접속해야 합니다.
          </p>
        </div>
      ),
    },
    {
      id: 3,
      badge: '3단계',
      title: 'UPnP가 꺼져 있을 때 — 공유기 수동 설정',
      summary: '19132 TCP+UDP 둘 다 포워딩 — UDP 만 열면 InitialConnection-149 발생',
      body: (
        <div data-testid={`${testId}-body-3`} className="space-y-2 text-[12px] leading-relaxed text-slate-700">
          <p>
            공유기 관리자 페이지(<StepCode>192.168.0.1</StepCode> 등) → <strong>포트포워딩 / 가상 서버</strong>
            에서 아래 규칙을 추가하세요. 내부 IP 는 <StepCode>net_autofix.py</StepCode> 가 알려 주는{' '}
            <strong>로컬 IP</strong> 입니다.
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              외부 <StepCode>19132 TCP</StepCode> → 내부 IP <StepCode>19132 TCP</StepCode> (NetherNet 시그널링)
            </li>
            <li>
              외부 <StepCode>19132 UDP</StepCode> → 내부 IP <StepCode>19132 UDP</StepCode> (게임 통신)
            </li>
            <li>
              외부 <StepCode>25565 TCP</StepCode> → 내부 IP <StepCode>25565 TCP</StepCode> (PC 자바)
            </li>
          </ul>
          <p className="rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-2 font-medium text-amber-950">
            <strong>UDP 19132 만 열면</strong> 다른 집 친구 폰에서{' '}
            <StepCode>Terracotta (InitialConnection-149)</StepCode> 가 계속 뜹니다. TCP 19132 를 반드시 함께
            여세요.
          </p>
        </div>
      ),
    },
    {
      id: 4,
      badge: '4단계',
      title: '이중 공유기 / 통신사 CGNAT일 때',
      summary: 'Playit.gg 터널 또는 오라클 클라우드 24시간 무료 서버',
      body: (
        <div data-testid={`${testId}-body-4`} className="space-y-2 text-[12px] leading-relaxed text-slate-700">
          <p>
            공유기 WAN IP 가 <StepCode>100.64~127.x.x</StepCode>(CGNAT) 또는 사설 IP(이중 공유기)로 나오면
            포트포워딩만으로는 외부 접속이 어렵습니다.
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong className="font-semibold text-slate-900">Playit.gg</strong> — PC에 설치하고 터널 2개
              (Java <StepCode>TCP 25565</StepCode> · Bedrock <StepCode>19132 TCP+UDP</StepCode>)를 만든 뒤 발급된
              주소를 친구에게 알려 주세요.
            </li>
            <li>
              <strong className="font-semibold text-slate-900">오라클 클라우드</strong> — Always Free ARM 로
              24시간 무료 서버를 돌리고 보안 그룹에서 <StepCode>19132 TCP+UDP</StepCode> 와{' '}
              <StepCode>25565 TCP</StepCode> 를 여세요.
            </li>
            <li>
              또는 상위 모뎀 공유기에서 <strong>브리지/DMZ</strong> 설정으로 이중 NAT 를 해소할 수 있습니다.
            </li>
          </ul>
        </div>
      ),
    },
  ];
}

export function NetworkSetupStepsGuide({
  testId = 'net-steps-guide',
  className = '',
}: NetworkSetupStepsGuideProps) {
  const steps = buildNetworkSetupSteps(testId);
  const [openIds, setOpenIds] = useState<number[]>([]);
  const allOpen = openIds.length === steps.length;

  const isOpen = (id: number) => openIds.includes(id);
  const toggle = (id: number) =>
    setOpenIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <section
      data-testid={testId}
      aria-labelledby={`${testId}-title`}
      className={`lg-glass min-w-0 rounded-2xl border border-hairline bg-white p-4 shadow-card sm:p-6 ${className}`}
    >
      <div className="flex min-w-0 flex-col gap-3 border-b border-hairline pb-3.5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-emerald-200/70 bg-emerald-50 text-emerald-700"
          >
            <Network className="h-[18px] w-[18px]" />
          </span>
          <div className="min-w-0">
            <h2
              id={`${testId}-title`}
              className="font-display text-[16px] font-semibold tracking-tight text-slate-900 sm:text-[17px]"
            >
              🛠️ 원클릭 네트워크 자동 설정 — 단계별 가이드
            </h2>
            <p className="mt-0.5 break-keep text-xs leading-relaxed text-slate-500">
              같은 집 Wi-Fi 는 되는데 다른 집 친구 폰에서 InitialConnection-149 가 뜰 때 — 4단계를 하나씩
              펼쳐 보세요. 기본은 접힘 상태입니다.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid={`${testId}-expand-all`}
            onClick={() => setOpenIds(steps.map((s) => s.id))}
            aria-pressed={allOpen}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50/80 px-3 text-[12px] font-bold text-emerald-900 transition-colors hover:bg-emerald-100 active:translate-y-px"
          >
            <Maximize2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            모두 펼치기
          </button>
          <button
            type="button"
            data-testid={`${testId}-collapse-all`}
            onClick={() => setOpenIds([])}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-hairline bg-white px-3 text-[12px] font-bold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 active:translate-y-px"
          >
            <Minimize2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            모두 접기
          </button>
        </div>
      </div>

      <ol className="mt-3 space-y-2.5">
        {steps.map((step) => {
          const opened = isOpen(step.id);
          const buttonId = `${testId}-toggle-${step.id}`;
          const panelId = `${testId}-panel-${step.id}`;
          return (
            <li key={step.id} className="min-w-0 rounded-xl border border-hairline bg-slate-50/70">
              <button
                type="button"
                id={buttonId}
                data-testid={buttonId}
                aria-expanded={opened}
                aria-controls={panelId}
                onClick={() => toggle(step.id)}
                className="flex min-h-11 w-full cursor-pointer items-start justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-emerald-50/60"
              >
                <span className="flex min-w-0 items-start gap-2">
                  <span className="mt-0.5 inline-flex shrink-0 items-center rounded-md border border-emerald-300/70 bg-emerald-700 px-1.5 py-0.5 text-[10.5px] font-bold text-white">
                    {step.badge}
                  </span>
                  <span className="min-w-0">
                    <span className="block break-word text-[13px] font-semibold text-slate-900">
                      {step.title}
                    </span>
                    <span className="mt-0.5 block break-word text-[11.5px] leading-relaxed text-slate-500">
                      {step.summary}
                    </span>
                  </span>
                </span>
                <ChevronDown
                  className={`mt-1 h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 ${opened ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
              <div
                id={panelId}
                data-testid={panelId}
                data-state={opened ? 'open' : 'closed'}
                aria-hidden={!opened}
                inert={!opened}
                className={`net-step-panel ${opened ? 'net-step-panel--open' : 'net-step-panel--closed'}`}
              >
                <div className="min-h-0 min-w-0 overflow-hidden">
                  <div className="px-3 pb-3 pt-0.5">{step.body}</div>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export default NetworkSetupStepsGuide;
