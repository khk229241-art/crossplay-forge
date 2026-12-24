/**
 * ModPrecheckSummaryNote — 🧪 모드 변환기 v2 "변환 전 사전 판별" 요약 안내 (기본 접힘)
 *
 * 변환(특히 AI 호출) 전에 모드 `.jar` 안을 먼저 훑어 3단계로 나눈다.
 *   UNSUPPORTED_SKIP    — 3D(.obj/.gltf/.bbmodel/GeckoLib) · 셰이더(.fsh/.vsh/.glsl/Iris/Sodium) · 네이티브(.dll/.so) → 즉시 건너뜀 (시간·AI 토큰 0)
 *   PARTIAL_BEST_EFFORT — Java 클래스·Mixin 이 있는 무거운 모드 → 자산만 부분 변환, 코드는 수동
 *   SUPPORTED           — 텍스처·언어·사운드·레시피 등 순수 리소스/데이터 → 전체 변환
 * 그리고 무거운 모드는 5단계 청크 파이프라인(scan → classify → chunk → process(checkpoint/resume) → merge_verify)으로 처리한다.
 */
import { useState } from 'react';
import { CheckCircle2, Layers, ShieldX, SplitSquareHorizontal, XCircle } from 'lucide-react';
import { CollapsePanel, DetailToggle } from './AdaptiveWarningsSection';
import {
  MOD_PRECHECK_PIPELINE,
  MOD_PRECHECK_TIERS,
  summarizeModPrecheck,
  type ModPrecheckEntry,
  type ModPrecheckTier,
} from '../utils/modPrecheck';

export interface ModPrecheckSummaryNoteProps {
  /** 토글·패널 data-testid 접두사 */
  testId?: string;
  className?: string;
  /** 선택: 샘플 파일 목록을 넘기면 실제 판별 요약 1줄을 함께 보여 준다 */
  sampleEntries?: ModPrecheckEntry[];
}

const TIER_ORDER: ModPrecheckTier[] = ['UNSUPPORTED_SKIP', 'PARTIAL_BEST_EFFORT', 'SUPPORTED'];

const TIER_EXAMPLES: Record<ModPrecheckTier, string[]> = {
  UNSUPPORTED_SKIP: [
    '3D: .obj · .gltf · .glb · .bbmodel · GeckoLib(.geo.json)',
    '셰이더: .fsh · .vsh · .glsl · Iris · Sodium',
    '네이티브: .dll · .so · .dylib · .exe',
  ],
  PARTIAL_BEST_EFFORT: [
    'Java .class · Mixin(.mixins.json) 이 포함된 무거운 모드',
    '텍스처·언어·레시피는 추출하고 코드 기능은 수동 재구현으로 남김',
  ],
  SUPPORTED: [
    '텍스처 · 언어 · 사운드 · 레시피 · pack.mcmeta 등 순수 리소스/데이터',
    '변환 전 분류에서 바로 전체 변환 대상으로 올라감',
  ],
};

const TIER_STYLE: Record<ModPrecheckTier, { box: string; badge: string; icon: typeof CheckCircle2 }> = {
  UNSUPPORTED_SKIP: {
    box: 'border-red-200/80 bg-red-50/60',
    badge: 'border-red-300/70 bg-white text-red-800',
    icon: XCircle,
  },
  PARTIAL_BEST_EFFORT: {
    box: 'border-amber-200/80 bg-amber-50/60',
    badge: 'border-amber-300/70 bg-white text-amber-800',
    icon: SplitSquareHorizontal,
  },
  SUPPORTED: {
    box: 'border-emerald-200/80 bg-emerald-50/60',
    badge: 'border-emerald-300/70 bg-white text-emerald-800',
    icon: CheckCircle2,
  },
};

export function ModPrecheckSummaryNote({
  testId = 'mod-precheck-note',
  className = '',
  sampleEntries,
}: ModPrecheckSummaryNoteProps) {
  const [open, setOpen] = useState(false);
  const summary = sampleEntries && sampleEntries.length > 0 ? summarizeModPrecheck(sampleEntries) : null;

  return (
    <section
      data-testid={testId}
      aria-labelledby={`${testId}-title`}
      className={`min-w-0 rounded-2xl border border-hairline bg-white p-4 shadow-card sm:p-6 ${className}`}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-violet-200/70 bg-violet-50 text-violet-700"
        >
          <Layers className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0">
          <h3 id={`${testId}-title`} className="font-display text-[15px] font-semibold tracking-tight text-slate-900">
            🧪 모드 변환기 v2 — 변환 전 사전 판별
          </h3>
          <p className="mt-0.5 break-keep text-xs leading-relaxed text-slate-500">
            변환하기 전에 3D · 셰이더 · 네이티브 파일을 먼저 걸러 시간과 AI 토큰을 아낍니다. 되는 것만 3단계로 나눠 처리합니다.
          </p>
        </div>
      </div>

      <DetailToggle
        testId={`${testId}-toggle`}
        open={open}
        onToggle={() => setOpen((v) => !v)}
        label="사전 판별 안내 보기 (3단계 · 5단계 파이프라인)"
        closeLabel="접기"
      />
      <CollapsePanel id={`${testId}-toggle-panel`} open={open}>
        <div data-testid={`${testId}-content`} className="mt-2 min-w-0 space-y-3">
          {/* 3단계 */}
          <ul className="grid grid-cols-1 gap-2.5 lg:grid-cols-3">
            {TIER_ORDER.map((tier) => {
              const meta = MOD_PRECHECK_TIERS[tier];
              const style = TIER_STYLE[tier];
              const Icon = style.icon;
              return (
                <li
                  key={tier}
                  data-testid={`${testId}-tier-${tier}`}
                  className={`min-w-0 rounded-xl border p-3 ${style.box}`}
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <code className={`rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] font-bold ${style.badge}`}>
                      {meta.label}
                    </code>
                    <span className="text-[12px] font-bold text-slate-900">{meta.ko}</span>
                  </div>
                  <p className="mt-1 text-[11px] font-semibold text-slate-600">{meta.tag}</p>
                  <p className="mt-1 break-words text-[11.5px] leading-relaxed text-slate-700">{meta.detail}</p>
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] leading-relaxed text-slate-700">
                    {TIER_EXAMPLES[tier].map((ex) => (
                      <li key={ex} className="break-words">{ex}</li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>

          {/* 샘플 요약 (선택) */}
          {summary ? (
            <div
              data-testid={`${testId}-summary`}
              className="rounded-xl border border-violet-200/80 bg-violet-50/70 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-violet-950"
            >
              <p className="flex items-start gap-1.5 font-semibold">
                <ShieldX className="mt-0.5 h-4 w-4 shrink-0 text-violet-700" aria-hidden="true" />
                <span className="min-w-0 break-words">
                  전체 판정 <code className="font-mono text-[11px]">{summary.tier}</code> — {summary.line}
                </span>
              </p>
            </div>
          ) : null}

          {/* 5단계 파이프라인 */}
          <div className="min-w-0 rounded-xl border border-hairline bg-slate-50/80 px-3.5 py-3">
            <p className="text-[12px] font-bold text-slate-900">무거운 모드 — 5단계 청크 파이프라인 (중단돼도 이어하기)</p>
            <ol className="mt-1.5 space-y-1 text-[11.5px] leading-relaxed text-slate-700">
              {MOD_PRECHECK_PIPELINE.map((step) => (
                <li key={step.step} className="flex min-w-0 items-start gap-2 break-words">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md border border-slate-200 bg-white font-mono text-[10.5px] font-bold text-slate-700">
                    {step.step}
                  </span>
                  <span className="min-w-0">
                    <code className="font-mono text-[11px] font-bold text-slate-900">{step.title}</code> — {step.detail}
                  </span>
                </li>
              ))}
            </ol>
          </div>

          <p className="break-words text-[11px] leading-relaxed text-slate-500">
            핵심: 3D·셰이더·네이티브는 <strong className="font-semibold text-slate-700">아예 변환을 시도하지 않아</strong> 시간과 AI 토큰을 0으로 쓰고, 결과에는 건너뛴 사유를 정직하게 적어 줍니다.
          </p>
        </div>
      </CollapsePanel>
    </section>
  );
}

export default ModPrecheckSummaryNote;
