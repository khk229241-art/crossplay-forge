import { useState, type ReactNode } from 'react';
import { CheckCircle2, ShieldCheck, TriangleAlert } from 'lucide-react';
import type { ServerConfig } from '../types/server';
import { CollapsePanel, DetailToggle } from './AdaptiveWarningsSection';

/** DownloadFlowModal · ServerBuilderView 가 함께 쓰는 '켜진 플러그인' 목록 계산 */
export function getEnabledPluginList(config: ServerConfig): string[] {
  const plugins: string[] = [];
  if (config.includeViaVersion) plugins.push('ViaVersion');
  if (config.includeSkinsRestorer) plugins.push('SkinsRestorer');
  if (config.includeChunky) plugins.push('Chunky+spark');
  if (config.includeTab) plugins.push('TAB');
  return plugins;
}

interface DownloadSettingsSummaryProps {
  config: ServerConfig;
  /** builder: 빌더 다운로드 버튼 바로 위 | modal: 다운로드 모달 1단계 */
  variant: 'builder' | 'modal';
  /** 모달처럼 서버 이름·MOTD·인증까지 함께 보여 줄지 */
  showDetails?: boolean;
}

/**
 * 다운로드 직전 '현재 설정 요약' 박스 (v12.3 Top 5 피드백 #4)
 *
 * - PaperMC 버전 · Java/Bedrock 포트 · 켜진 플러그인(기본 제공 TAB 포함) · EULA 동의 상태를 한눈에.
 * - 어느 버튼이 이 폼 설정을 반영하는지 명시한다:
 *   · ② 설정 맞춤 (맞춤 ZIP) = ✓ 현재 폼 설정 반영됨
 *   · ① 기본 설치 (통합 ZIP) = 고정 패키지 — 폼 설정 미반영
 */
export function DownloadSettingsSummary({
  config,
  variant,
  showDetails = false,
}: DownloadSettingsSummaryProps) {
  const enabledPlugins = getEnabledPluginList(config);
  const eulaAccepted = config.acceptEula;
  // 어떤 버튼이 폼 설정을 반영하는지에 대한 자세한 설명은 기본 접힘으로 둔다.
  const [detailOpen, setDetailOpen] = useState(false);

  const rows: Array<{ label: string; value: ReactNode; mono?: boolean }> = [
    { label: 'PaperMC 버전', value: `Paper ${config.mcVersion}`, mono: true },
    { label: 'Java 포트', value: `${config.javaPort} TCP`, mono: true },
    { label: 'Bedrock 포트', value: `${config.bedrockPort} TCP+UDP`, mono: true },
    {
      label: '켜진 플러그인',
      value:
        enabledPlugins.length > 0 ? (
          <span className="flex flex-wrap gap-1">
            {enabledPlugins.map((plugin) => (
              <span
                key={plugin}
                className={`inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                  plugin === 'TAB'
                    ? 'border-sky-300/80 bg-sky-50 text-sky-800'
                    : 'border-slate-200 bg-slate-50 text-slate-700'
                }`}
              >
                {plugin}
              </span>
            ))}
          </span>
        ) : (
          <span className="text-slate-500">없음 (기본 구성)</span>
        ),
    },
    {
      label: 'EULA 동의',
      value: eulaAccepted ? (
        <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          동의됨 (eula=true)
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
          <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          미동의 — EULA 체크 필요
        </span>
      ),
    },
  ];

  if (showDetails) {
    rows.push(
      { label: '서버 이름', value: config.serverName.trim() || '(기본값)' },
      { label: 'MOTD', value: config.motd.trim() || '(기본값)' },
      {
        label: '인증',
        value: config.authMode === 'floodgate' ? 'Floodgate 통합 인증' : '오프라인 공용 모드',
      }
    );
  }

  return (
    <section
      data-testid={`settings-summary-${variant}`}
      data-eula-accepted={eulaAccepted ? 'true' : 'false'}
      aria-labelledby={`settingsSummaryTitle-${variant}`}
      className="rounded-xl border border-emerald-200/80 bg-emerald-50/45 p-3 sm:p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <h3
          id={`settingsSummaryTitle-${variant}`}
          className="inline-flex items-center gap-1.5 text-xs font-bold tracking-tight text-slate-900"
        >
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
          현재 설정 요약
        </h3>
        <span className="rounded-full border border-emerald-300 bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-800">
          ✓ 현재 폼 설정 반영됨
        </span>
      </div>

      <dl className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {rows.map((row) => (
          <div
            key={row.label}
            className={`flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-lg border border-hairline bg-white px-2.5 py-1.5 ${
              row.label === '켜진 플러그인' || (showDetails && (row.label === 'MOTD' || row.label === '서버 이름'))
                ? 'sm:col-span-2'
                : ''
            }`}
          >
            <dt className="shrink-0 text-[10.5px] font-medium text-slate-500">{row.label}</dt>
            <dd
              className={`min-w-0 break-words text-[11.5px] font-semibold text-slate-900 ${
                row.mono ? 'font-mono tabular-nums' : ''
              }`}
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-2">
        <DetailToggle
          testId={`settings-summary-${variant}-detail-toggle`}
          open={detailOpen}
          onToggle={() => setDetailOpen((v) => !v)}
        />
        <CollapsePanel id={`settings-summary-${variant}-detail-toggle-panel`} open={detailOpen}>
          <div className="mt-2 space-y-0.5 rounded-lg bg-white/70 px-2.5 py-1.5 text-[10.5px] leading-relaxed">
            <p className="break-keep text-emerald-900">
              <strong className="font-bold">② 설정 맞춤 (맞춤 ZIP)</strong> 버튼 = 이 폼 설정 그대로{' '}
              <span className="rounded bg-emerald-100 px-1 font-bold text-emerald-800">✓ 반영됨</span>
            </p>
            <p className="break-keep text-slate-600">
              <strong className="font-semibold text-slate-800">① 기본 설치 (통합 ZIP)</strong> ={' '}
              <span className="rounded bg-slate-100 px-1 font-semibold text-slate-700">
                고정 패키지 — 폼 설정 미반영
              </span>
            </p>
          </div>
        </CollapsePanel>
      </div>
    </section>
  );
}
