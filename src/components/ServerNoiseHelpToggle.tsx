/**
 * ServerNoiseHelpToggle — 🔇 서버가 시끄러울 때? (팬 소음 · 로그 도배 · 알림 해결)
 *
 * - 기본 접힘 토글(DetailToggle + CollapsePanel). 필요할 때만 펼쳐 본다.
 * - 2026-12-25 정정 반영: 딱 2가지만 담는다.
 *   ① 본체 팬 소리(CPU/RAM 풀 로드) → 대시보드에서 view-distance=6~8 · simulation-distance=4~5
 *      (또는 저전력 Eco 모드)로 낮추면 조용해진다.
 *   ② 콘솔 창 빨강/노랑 글씨 도배(Can't keep up! · Geyser/NetherNet 경고)
 *      → server/logs/latest.log 끝부분 30줄 또는 캡처 1장 확인.
 *   ※ 인게임 채팅 알림(gamerule sendCommandFeedback / commandBlockOutput) 항목과 복사 버튼은 넣지 않는다.
 * - 터치 타겟 44px+ · 모바일 390px · 가로 844×390 · PC 1280×900 넘침 0
 */
import { useState } from 'react';
import { Fan, FileText, Lightbulb } from 'lucide-react';
import { CollapsePanel, DetailToggle } from './AdaptiveWarningsSection';

export interface ServerNoiseHelpToggleProps {
  /** 토글 버튼·패널의 data-testid 접두사 */
  testId?: string;
  className?: string;
}

export function ServerNoiseHelpToggle({
  testId = 'server-noise-help-toggle',
  className = '',
}: ServerNoiseHelpToggleProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className={`min-w-0 ${className}`}>
      <DetailToggle
        testId={testId}
        open={open}
        onToggle={() => setOpen((v) => !v)}
        label="🔇 서버가 시끄러울 때? (팬 소음 · 로그 도배 · 알림 해결)"
        closeLabel="접기"
      />
      <CollapsePanel id={`${testId}-panel`} open={open}>
        <div
          data-testid={`${testId}-content`}
          className="mt-2 min-w-0 space-y-2.5 rounded-xl border border-hairline bg-slate-50/80 px-3.5 py-3 text-[11.5px] leading-relaxed text-slate-700"
        >
          {/* ① 본체 팬 소리 (CPU/RAM 풀 로드) */}
          <div
            data-testid={`${testId}-fan`}
            className="min-w-0 rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-3 py-2.5"
          >
            <p className="flex items-start gap-1.5 text-[12px] font-bold text-emerald-950">
              <Fan className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <span className="min-w-0 break-words">① 본체 팬 소리 (CPU/RAM 풀 로드)</span>
            </p>
            <p className="mt-1 break-words text-emerald-950/90">
              <strong className="font-semibold">시야 거리가 높아서</strong> 그래요 → 대시보드에서{' '}
              <code className="rounded bg-white/80 px-1 font-mono text-[10.5px] font-semibold text-slate-900">
                view-distance=6~8
              </code>{' '}
              ·{' '}
              <code className="rounded bg-white/80 px-1 font-mono text-[10.5px] font-semibold text-slate-900">
                simulation-distance=4~5
              </code>{' '}
              (또는 <strong className="font-semibold">저전력 Eco 모드</strong>)로 낮추면 조용해집니다.
            </p>
          </div>

          {/* ② 콘솔 창 빨강/노랑 글씨 도배 */}
          <div
            data-testid={`${testId}-console`}
            className="min-w-0 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2.5"
          >
            <p className="flex items-start gap-1.5 text-[12px] font-bold text-amber-950">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <span className="min-w-0 break-words">② 콘솔 창에 빨강/노랑 글씨 도배</span>
            </p>
            <p className="mt-1 break-words text-amber-950/90">
              <code className="rounded bg-white/80 px-1 font-mono text-[10.5px] font-semibold text-slate-900">
                Can&apos;t keep up!
              </code>
              이나{' '}
              <code className="rounded bg-white/80 px-1 font-mono text-[10.5px] font-semibold text-slate-900">
                Geyser
              </code>
              /
              <code className="rounded bg-white/80 px-1 font-mono text-[10.5px] font-semibold text-slate-900">
                NetherNet
              </code>{' '}
              경고가 계속 올라오는 경우 →{' '}
              <code className="rounded bg-white/80 px-1 font-mono text-[10.5px] font-semibold text-slate-900 break-all">
                server/logs/latest.log
              </code>{' '}
              끝부분 <strong className="font-semibold">30줄</strong>이나 <strong className="font-semibold">캡처 1장</strong>만 보내 주세요!
            </p>
          </div>

          <p
            data-testid={`${testId}-tip`}
            className="flex items-start gap-1.5 rounded-lg border border-hairline bg-white px-2.5 py-2 break-words font-medium text-slate-600"
          >
            <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
            <span className="min-w-0">
              두 가지 모두 서버를 끄지 않고 해결됩니다. 팬 소리는 시야·시뮬레이션 거리만 낮춰도 바로 줄어들어요.
            </span>
          </p>
        </div>
      </CollapsePanel>
    </div>
  );
}

export default ServerNoiseHelpToggle;
