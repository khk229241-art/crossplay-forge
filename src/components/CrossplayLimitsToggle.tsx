/**
 * CrossplayLimitsToggle — 「모드 vs 모바일(베드락): 되는 것 / 안 되는 것」 접이식 안내 버튼
 *
 * - 기본값은 접힘(false) — 화면을 단순하게 유지하고 필요한 사용자만 펼쳐 본다.
 * - PC Java 모드와 모바일 베드락의 차이를 O(되는 것) / X(안 되는 것) 두 묶음으로
 *   솔직하게 표시하고, 가장 안정적인 선택(PaperMC 단독)을 짧게 추천한다.
 * - 터치 타겟 44px+ · aria-expanded/aria-controls · 펼침 시 `접기` 라벨.
 * - 기존 DetailToggle / CollapsePanel 스타일을 재사용한다.
 */
import { useState } from 'react';
import { CheckCircle2, Lightbulb, XCircle } from 'lucide-react';
import { CollapsePanel, DetailToggle } from './AdaptiveWarningsSection';

export interface CrossplayLimitsToggleProps {
  /** 토글 버튼·패널의 data-testid 접두사 (예: dual-crossplay-limits-toggle) */
  testId: string;
  className?: string;
}

export function CrossplayLimitsToggle({ testId, className = '' }: CrossplayLimitsToggleProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className={`min-w-0 ${className}`}>
      <DetailToggle
        testId={testId}
        open={open}
        onToggle={() => setOpen((v) => !v)}
        label="모드 vs 모바일(베드락): 되는 것 / 안 되는 것 보기"
        closeLabel="접기"
      />
      <CollapsePanel id={`${testId}-panel`} open={open}>
        <div
          data-testid={`${testId}-content`}
          className="mt-2 rounded-xl border border-hairline bg-slate-50/80 px-3.5 py-3 text-[11.5px] leading-relaxed text-slate-700"
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {/* O 되는 것 */}
            <div
              data-testid={`${testId}-ok`}
              className="min-w-0 rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-2.5 py-2"
            >
              <p className="flex items-center gap-1.5 text-[11.5px] font-bold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />O
                되는 것 — PC·모바일 동시 (접속만 하면 자동 적용)
              </p>
              <ul
                data-testid={`${testId}-ok-list`}
                className="mt-1.5 list-disc space-y-1 break-words pl-4 text-slate-700"
              >
                <li data-testid={`${testId}-ok-item-1`}>
                  <strong className="font-semibold text-slate-900">서버 플러그인</strong> — 홈/TP ·
                  경제/상점 · TAB · 권한 · 미니게임 · 스킬/퀘스트/보스
                </li>
                <li data-testid={`${testId}-ok-item-2`}>
                  <strong className="font-semibold text-slate-900">커스텀 텍스처·이름·효과</strong> —{' '}
                  <code className="font-mono text-[10.5px]">CustomModelData</code> + 베드락 리소스팩
                </li>
                <li data-testid={`${testId}-ok-item-3`}>
                  <strong className="font-semibold text-slate-900">모바일 전용 UI 메뉴</strong> —
                  Floodgate <code className="font-mono text-[10.5px]">Form</code>
                </li>
                <li data-testid={`${testId}-ok-item-4`}>
                  <strong className="font-semibold text-slate-900">순정 PaperMC + Geyser/Floodgate</strong>{' '}
                  크로스플레이
                </li>
              </ul>
            </div>

            {/* X 안 되는 것 */}
            <div
              data-testid={`${testId}-no`}
              className="min-w-0 rounded-lg border border-red-200/80 bg-red-50/60 px-2.5 py-2"
            >
              <p className="flex items-center gap-1.5 text-[11.5px] font-bold text-red-900">
                <XCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />X 안 되는
                것 — 베드락 엔진 한계
              </p>
              <ul
                data-testid={`${testId}-no-list`}
                className="mt-1.5 list-disc space-y-1 break-words pl-4 text-slate-700"
              >
                <li data-testid={`${testId}-no-item-1`}>
                  <strong className="font-semibold text-slate-900">클라이언트 전용 Java 모드</strong> —
                  새 3D 블록/엔티티 · 복잡한 애니메이션 · 셰이더 · Java 엔진 개조
                </li>
                <li data-testid={`${testId}-no-item-2`}>
                  <strong className="font-semibold text-slate-900">
                    남의 컴파일/난독화 <code className="font-mono text-[10.5px]">.jar</code>
                  </strong>{' '}
                  자동 재빌드 · 완벽 이식
                </li>
              </ul>
            </div>
          </div>

          <p
            data-testid={`${testId}-tip`}
            className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-emerald-200/80 bg-white px-2.5 py-2 font-semibold leading-relaxed text-emerald-900"
          >
            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span className="min-w-0 break-words">
              추천: 모드 없이 <strong className="font-bold">PaperMC 단독</strong>으로 열면 RAM ·
              충돌 · <code className="font-mono text-[10.5px]">ViaProxy</code> 복잡함 없이 가장
              안정적입니다!
            </span>
          </p>
        </div>
      </CollapsePanel>
    </div>
  );
}

export default CrossplayLimitsToggle;
