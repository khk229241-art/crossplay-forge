import { useEffect, useState } from 'react';
import { Check, Copy, Download, Package, RefreshCw, Scale, ShieldCheck, Smartphone, Monitor, VolumeX } from 'lucide-react';
import type { CatalogPayload, ServerConfig } from '../types/server';
import {
  generateFloodgateYamlPreview,
  generateGeyserYamlPreview,
  generateServerPropertiesPreview,
  generateStartBatPreview,
} from '../utils/configGenerator';
import { PRESET_CATALOG, generatePaperWorldOptimization } from '../utils/optimizationGenerator';
import {
  detectProfanity,
  formatProfanityMatches,
  PROFANITY_BLOCK_MESSAGE,
} from '../utils/profanityFilter';
import { copyTextToClipboard } from '../utils/clipboard';
import { ReleaseDownload } from './ReleaseDownload';
import { ProductPreview } from './ProductPreview';
import { DownloadModeGuide } from './DownloadModeGuide';
import { DownloadSettingsSummary } from './DownloadSettingsSummary';
import { NeoForgeVelocityCard } from './NeoForgeVelocityCard';
import { McVersionNotesToggle } from './McVersionNotesToggle';
import { CrossplayLimitsToggle } from './CrossplayLimitsToggle';
import { ProfileAndPacksPanel } from './ProfileAndPacksPanel';
import { JavaCommandsTabCheatSheet } from './JavaCommandsTabCheatSheet';
import { CommandBlockGeneratorCard } from './CommandBlockGeneratorCard';
import { ServerNoiseHelpToggle } from './ServerNoiseHelpToggle';
import { RELEASE_DATE, RELEASE_TAG } from '../utils/releaseInfo';
import {
  SUPPORTED_VERSION_SUMMARY,
  buildSupportedVersionLabel,
} from '../utils/defaultCatalog';
import {
  PAPER_ALPHA_ONLY_VERSIONS,
  PAPER_UNAVAILABLE_VERSIONS,
  getMcVersionSupportInfo,
  isValidMcVersionInput,
  normalizeMcVersionInput,
} from '../utils/mcVersion';

/** 빠른 선택 버튼 — 친구 모드 1.21.1 포함 구버전까지 바로 고를 수 있게 */
const QUICK_VERSION_PICKS = ['1.21.1', '1.20.1', '1.16.5', '1.12.2', '1.8.8'] as const;

/**
 * 히어로 상단 지원 버전 배지 — 실제 카탈로그 버전 목록에서 동적으로 만든 문구.
 * 정적 폴백(index.html)도 SUPPORTED_VERSION_SUMMARY 와 같은 문자열을 사용한다.
 * (드롭다운 버전 목록과 배지가 항상 100% 일치)
 */
export const SUPPORTED_VERSION_LABEL = SUPPORTED_VERSION_SUMMARY;

interface ServerBuilderViewProps {
  config: ServerConfig;
  customOverrides?: { properties?: string; geyser?: string; floodgate?: string };
  onChange: (updater: (prev: ServerConfig) => ServerConfig) => void;
  catalog: CatalogPayload | null;
  catalogLoading: boolean;
  onRefreshCatalog: () => void;
  onDownloadBundle: (includeJarsOverride?: boolean) => void;
  isDownloading: boolean;
  onGoToNetwork: () => void;
  onGoToOptimization: () => void;
  onGoToOracle: () => void;
}

type PreviewTab = 'properties' | 'geyser' | 'floodgate' | 'launcher';

/** v12.5 리디자인 — 인풋·셀렉트 공통 표면 (11 = 44px 터치 타겟) */
const FIELD_BASE =
  'h-11 w-full rounded-xl border bg-white px-3.5 text-sm text-slate-900 shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-colors focus:outline-none focus:ring-4';
const FIELD_OK = 'border-slate-200 focus:border-emerald-500 focus:ring-emerald-500/10';
const FIELD_ERROR = 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-red-500/10';
const LABEL_CLASS = 'mb-1.5 block text-xs font-semibold text-slate-700';

function SectionTitle({
  step,
  title,
  description,
  icon,
}: {
  step: string;
  title: string;
  description: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-hairline pb-4">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-emerald-200/70 bg-emerald-50 font-mono text-[11px] font-semibold tabular-nums text-emerald-700"
        >
          {step}
        </span>
        <div>
          <h2 className="font-display text-[17px] font-semibold tracking-tight text-slate-900">
            {title}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">{description}</p>
        </div>
      </div>
      {icon}
    </div>
  );
}

export function ServerBuilderView({
  config,
  customOverrides,
  onChange,
  catalog,
  catalogLoading,
  onRefreshCatalog,
  onDownloadBundle,
  isDownloading,
  onGoToNetwork,
  onGoToOptimization: _onGoToOptimization,
  onGoToOracle,
}: ServerBuilderViewProps) {
  const [previewTab, setPreviewTab] = useState<PreviewTab>('properties');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyFailedKey, setCopyFailedKey] = useState<string | null>(null);
  // 버전 직접 입력 칸 — config.mcVersion 과 양방향 동기화(모드+플러그인 탭과도 같은 상태)
  const [customVersion, setCustomVersion] = useState(config.mcVersion);

  useEffect(() => {
    setCustomVersion((prev) =>
      normalizeMcVersionInput(prev) === config.mcVersion ? prev : config.mcVersion
    );
  }, [config.mcVersion]);

  const versionInfo = getMcVersionSupportInfo(customVersion);
  const appliedVersionInfo = getMcVersionSupportInfo(config.mcVersion);
  const customVersionInvalid = customVersion.trim().length > 0 && !versionInfo.valid;

  const handleCustomVersionChange = (raw: string) => {
    setCustomVersion(raw);
    const normalized = normalizeMcVersionInput(raw);
    // 형식이 맞는 값만 적용한다 — 셸 인젝션 문자 등은 config 에 들어가지 않는다.
    if (isValidMcVersionInput(normalized)) {
      onChange((prev) => (prev.mcVersion === normalized ? prev : { ...prev, mcVersion: normalized }));
    }
  };

  // 참조 유지: 최적화 프리셋 미리보기 유틸(향후 탭 확장용)
  void PRESET_CATALOG;
  void generatePaperWorldOptimization;

  const selectedPaper =
    catalog?.paperVersions.find((v) => v.version === config.mcVersion) || null;

  // 배지 문구는 드롭다운과 같은 버전 목록에서 파생한다(라이브 카탈로그 → 내장 목록 순).
  const dropdownVersions = (catalog?.paperVersions ?? []).map((v) => v.version).filter(Boolean);
  const supportedVersionLabel =
    dropdownVersions.length > 0
      ? buildSupportedVersionLabel(dropdownVersions)
      : SUPPORTED_VERSION_SUMMARY;

  const nameProfanity = detectProfanity(config.serverName);
  const motdProfanity = detectProfanity(config.motd);

  const overrideText =
    previewTab === 'properties'
      ? customOverrides?.properties
      : previewTab === 'geyser'
      ? customOverrides?.geyser
      : previewTab === 'floodgate'
      ? customOverrides?.floodgate
      : undefined;
  const previewContent =
    overrideText && overrideText.trim().length > 0
      ? overrideText
      : previewTab === 'properties'
      ? generateServerPropertiesPreview(config)
      : previewTab === 'geyser'
      ? generateGeyserYamlPreview(config)
      : previewTab === 'floodgate'
      ? generateFloodgateYamlPreview(config)
      : generateStartBatPreview(config, catalog);

  const handleCopyPreview = async () => {
    const ok = await copyTextToClipboard(previewContent);
    if (ok) {
      setCopyFailedKey(null);
      setCopiedKey(previewTab);
      setTimeout(() => setCopiedKey(null), 1800);
    } else {
      setCopiedKey(null);
      setCopyFailedKey(previewTab);
      setTimeout(() => setCopyFailedKey(null), 2600);
    }
  };

  const scrollToCommandsCheatSheet = () => {
    const el = document.getElementById('java-commands-tab');
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Hero — 정돈된 타이포그래피와 명확한 주·보조 버튼 위계 */}
      <section className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-3">
          <p className="inline-flex items-start gap-2 break-keep rounded-full border border-hairline bg-white/70 px-3 py-1.5 text-[11px] font-semibold leading-[1.5] text-emerald-700 shadow-[0_1px_0_rgba(15,23,42,0.03)] backdrop-blur-sm sm:items-center sm:py-1">
            <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500 sm:mt-0" aria-hidden="true" />
            PC 자바 서버 · 모바일 베드락 통합 엔진 · 원클릭 설치 팩
          </p>
          <h1 className="font-display text-[28px] font-bold leading-[1.14] tracking-[-0.035em] text-slate-900 sm:text-4xl lg:text-[40px]">
            컴퓨터 서버에 모바일 마크까지 바로 연결하기
          </h1>
          <p className="max-w-xl text-sm leading-7 text-slate-600 sm:text-[15px]">
            GeyserMC와 Floodgate, ViaVersion 최신 빌드를 자동으로 결합해 PC와 스마트폰(안드로이드·iOS) 유저가 하나의 월드에서 함께 플레이할 수 있는 실행 패키지를 생성합니다.
          </p>
          {/* 지원 MC 버전 · 최종 업데이트 배지 — 초보자가 게임 버전 범위를 첫 화면에서 바로 확인 */}
          <ul
            aria-label="지원 버전 및 최종 업데이트"
            data-testid="supported-version-badge"
            className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-semibold"
          >
            <li className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200/70 bg-emerald-50/80 px-2.5 py-1 text-emerald-800">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
              지원 버전 · {supportedVersionLabel}
            </li>
            <li className="rounded-lg border border-hairline bg-white/80 px-2.5 py-1 text-slate-600">
              최종 업데이트 {RELEASE_DATE} ({RELEASE_TAG})
            </li>
          </ul>
          {/* 빠른 이동 — 오라클 24시간(첫 화면에서 1초에 바로 보이는 강조 버튼) · Java 명령어/Tab 치트시트 */}
          <div className="flex flex-wrap items-center gap-2 pt-1" data-testid="hero-quick-jump">
            <button
              type="button"
              onClick={onGoToOracle}
              data-testid="oracle-quick-jump"
              className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-sky-200 bg-sky-50/90 px-3.5 text-[12.5px] font-semibold text-sky-800 shadow-[0_1px_2px_rgba(3,105,161,0.08)] transition-colors hover:border-sky-300 hover:bg-sky-100"
            >
              ☁️ 오라클 무료 24시간 서버
            </button>
            <button
              type="button"
              onClick={scrollToCommandsCheatSheet}
              data-testid="commands-quick-jump"
              className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-hairline bg-white px-3.5 text-[12.5px] font-semibold text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:border-slate-300 hover:bg-slate-50"
            >
              ⌨️ Java 명령어 · 모바일 Tab
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onRefreshCatalog}
            disabled={catalogLoading}
            className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border border-hairline bg-white px-4 text-[13px] font-medium text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60 sm:text-sm"
          >
            <RefreshCw className={`h-4 w-4 ${catalogLoading ? 'animate-spin' : ''}`} />
            <span>공식 빌드 동기화</span>
          </button>
          <button
            type="button"
            onClick={() => onDownloadBundle(true)}
            disabled={isDownloading}
            data-testid="hero-fixed-package-download"
            title="플러그인 JAR 포함 풀 패키지 · 고정 패키지 · 폼 설정 미반영"
            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border border-teal-200 bg-white px-4 py-1.5 text-left text-[13px] font-semibold text-teal-900 transition-colors hover:border-teal-300 hover:bg-teal-50/70 disabled:opacity-60 sm:text-sm"
          >
            <Package className="h-4 w-4 shrink-0" />
            <span className="flex flex-col items-start leading-tight">
              <span>① 기본 설치 (통합 ZIP)</span>
              <span className="text-[10px] font-medium text-teal-700/85">고정 패키지 · 폼 설정 미반영</span>
            </span>
          </button>
        </div>
      </section>

      {/* 다운로드 2종 차이 안내 — 상단 히어로 다운로드 버튼(서버 팩 다운로드 · 플러그인 JAR 포함 풀 패키지) 바로 아래 */}
      <DownloadModeGuide placement="hero" />

      {/* v12.5 GitHub Release 다운로드 안내 (ZIP·APK는 Release 자산으로만 배포) */}
      <ReleaseDownload />

      {/* 제품 화면 미리보기 — 브라우저 창 목업 + 실제 v12.2 화면 캡처 (PC 대시보드 UI는 v12.5과 동일) */}
      <ProductPreview />

      {/* Live Official Component Summary Row — 4장의 동일한 카드 */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-hairline bg-white/85 p-4 shadow-card backdrop-blur-sm sm:p-5">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>코어 엔진</span>
            <span
              data-testid="core-engine-java"
              className="rounded-md border border-hairline bg-slate-50 px-1.5 py-0.5 font-mono tabular-nums text-slate-600"
            >
              Java {appliedVersionInfo.recommendedJava}+
            </span>
          </div>
          <p className="mt-2.5 font-display text-[17px] font-semibold tracking-tight text-slate-900">
            PaperMC {selectedPaper?.version ?? config.mcVersion}
          </p>
          <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
            {selectedPaper
              ? `Build #${selectedPaper.latestBuild} · 공식 안정화`
              : '직접 입력 버전 · 수동 server.jar / ViaProxy'}
          </p>
        </div>

        <div className="rounded-2xl border border-hairline bg-white/85 p-4 shadow-card backdrop-blur-sm sm:p-5">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>모바일 브리지</span>
            <span className="rounded-md border border-emerald-200/70 bg-emerald-50 px-1.5 py-0.5 font-mono tabular-nums text-emerald-700">
              UDP+TCP {config.bedrockPort}
            </span>
          </div>
          <p className="mt-2.5 font-display text-[17px] font-semibold tracking-tight text-slate-900">
            GeyserMC {catalog?.geyser.version ?? '2.12.2'}
          </p>
          <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
            Build #{catalog?.geyser.build ?? '—'} · 실시간 패킷 변환
          </p>
        </div>

        <div className="rounded-2xl border border-hairline bg-white/85 p-4 shadow-card backdrop-blur-sm sm:p-5">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>모바일 계정 통합</span>
            <span className="rounded-md border border-hairline bg-slate-50 px-1.5 py-0.5 font-mono tabular-nums text-slate-600">
              {config.authMode === 'floodgate' ? `접두사 "${config.bedrockPrefix}"` : '오프라인'}
            </span>
          </div>
          <p className="mt-2.5 font-display text-[17px] font-semibold tracking-tight text-slate-900">
            {config.authMode === 'floodgate'
              ? `Floodgate ${catalog?.floodgate.version ?? '2.2.5'}`
              : 'Offline 통합 모드'}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {config.authMode === 'floodgate' ? 'Xbox 로그인만으로 접속 가능' : '정품/반정품 공용 접속'}
          </p>
        </div>

        <div className="rounded-2xl border border-hairline bg-white/85 p-4 shadow-card backdrop-blur-sm sm:p-5">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>버전 호환 · 포트</span>
            <span className="rounded-md border border-hairline bg-slate-50 px-1.5 py-0.5 font-mono tabular-nums text-slate-600">
              TCP {config.javaPort}
            </span>
          </div>
          <p className="mt-2.5 font-display text-[17px] font-semibold tracking-tight text-slate-900">
            {config.includeViaVersion ? `ViaVersion ${catalog?.viaversion.version ?? ''}` : '단일 버전 모드'}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {config.includeViaVersion ? '모바일 자동 업데이트 버전 대응' : '서버 동일 버전만 접속'}
          </p>
        </div>
      </section>

      {/* Main 2-Column Builder + Live Code Inspector */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
        {/* Left Configuration Column */}
        <div className="space-y-5 lg:col-span-7">
          {/* 1. Core & Basic Identity */}
          <div className="space-y-5 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
            <SectionTitle
              step="1"
              title="서버 기본 설정 및 마인크래프트 버전"
              description="PC 자바 에디션과 모바일 베드락 에디션 모두에 표시되는 이름과 포트를 설정합니다."
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="serverName" className={LABEL_CLASS}>
                  서버 이름 (모바일 서버 목록 표시)
                </label>
                <input
                  id="serverName"
                  type="text"
                  value={config.serverName}
                  onChange={(e) => onChange((prev) => ({ ...prev, serverName: e.target.value }))}
                  aria-invalid={nameProfanity.blocked}
                  aria-describedby={nameProfanity.blocked ? 'serverNameWarning' : undefined}
                  className={`${FIELD_BASE} ${nameProfanity.blocked ? FIELD_ERROR : FIELD_OK}`}
                />
                {nameProfanity.blocked && (
                  <p id="serverNameWarning" role="alert" className="mt-2 text-xs font-semibold leading-relaxed text-red-600">
                    ⚠ {PROFANITY_BLOCK_MESSAGE}
                    {nameProfanity.matches.length > 0 && (
                      <span className="ml-1 font-normal text-red-500">
                        (감지: {formatProfanityMatches(nameProfanity.matches)})
                      </span>
                    )}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="mcVersion" className={LABEL_CLASS}>
                  서버 마인크래프트 버전 (PaperMC · 전체 {dropdownVersions.length}개)
                </label>
                <select
                  id="mcVersion"
                  data-testid="mc-version-select"
                  value={config.mcVersion}
                  onChange={(e) => {
                    const next = e.target.value;
                    setCustomVersion(next);
                    onChange((prev) => ({ ...prev, mcVersion: next }));
                  }}
                  className={`${FIELD_BASE} ${FIELD_OK} cf-select font-mono`}
                >
                  {(catalog?.paperVersions ?? []).map((pv) => (
                    <option key={pv.version} value={pv.version}>
                      Paper {pv.version} (Build #{pv.latestBuild}) · Java {pv.recommendedJava}
                    </option>
                  ))}
                  {config.mcVersion && !dropdownVersions.includes(config.mcVersion) && (
                    <option value={config.mcVersion}>{config.mcVersion} (직접 입력)</option>
                  )}
                </select>
              </div>
            </div>

            {/* 모든 마크 버전 직접 입력 + 빠른 선택 — 「모드+플러그인」 탭과 같은 config.mcVersion 양방향 동기화 */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="min-w-0">
                <label htmlFor="mcVersionCustom" className={LABEL_CLASS}>
                  버전 직접 입력 (1.8.8 ~ 26.3+ 모든 Java 버전)
                </label>
                <input
                  id="mcVersionCustom"
                  data-testid="mc-version-custom-input"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                  value={customVersion}
                  onChange={(e) => handleCustomVersionChange(e.target.value)}
                  placeholder="예: 1.21.1 · 1.21.2 · 1.20.1 · 1.12.2 · 1.7.10 · 26.1.2"
                  aria-invalid={customVersionInvalid}
                  aria-describedby="mcVersionCustomHelp"
                  className={`${FIELD_BASE} ${customVersionInvalid ? FIELD_ERROR : FIELD_OK} font-mono`}
                />
                <p
                  id="mcVersionCustomHelp"
                  role={customVersionInvalid ? 'alert' : undefined}
                  className={`mt-1.5 break-keep text-[11px] leading-relaxed ${
                    customVersionInvalid ? 'font-semibold text-red-600' : 'text-slate-500'
                  }`}
                >
                  {customVersionInvalid
                    ? '⚠ 형식이 올바르지 않습니다. 숫자와 점만으로 입력하세요 (예: 1.21.1). 셸 문자는 허용되지 않습니다.'
                    : '입력 즉시 적용되며 「모드+플러그인」 탭과 같은 버전입니다. 드롭다운에 없는 버전도 됩니다.'}
                </p>
              </div>
              <div className="min-w-0">
                <span className={LABEL_CLASS}>빠른 선택 (친구 모드 1.21.1 포함)</span>
                <div className="flex flex-wrap gap-2" data-testid="mc-version-quick-picks">
                  {QUICK_VERSION_PICKS.map((v) => {
                    const active = config.mcVersion === v;
                    return (
                      <button
                        key={v}
                        type="button"
                        data-testid={`mc-version-quick-${v}`}
                        aria-pressed={active}
                        onClick={() => {
                          setCustomVersion(v);
                          onChange((prev) => (prev.mcVersion === v ? prev : { ...prev, mcVersion: v }));
                        }}
                        className={`min-h-11 cursor-pointer rounded-xl border px-3 font-mono text-[12px] font-semibold tabular-nums transition-colors active:translate-y-px ${
                          active
                            ? 'border-emerald-500/70 bg-emerald-50 text-emerald-800'
                            : 'border-hairline bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {v}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 버전별 권장 Java · PaperMC 빌드 · ViaProxy · 플러그인 호환 안내 */}
            <div
              data-testid="mc-version-compat"
              className="rounded-xl border border-emerald-200/80 bg-emerald-50/45 px-3.5 py-3 text-[11.5px] leading-relaxed text-slate-800"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  data-testid="mc-version-java"
                  className="inline-flex items-center rounded-lg border border-emerald-300/80 bg-white px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-emerald-800"
                >
                  Java {appliedVersionInfo.recommendedJava}
                </span>
                <span className="break-keep text-[11px] font-medium text-slate-600">
                  권장 {appliedVersionInfo.javaLabel}
                </span>
                <span
                  data-testid="mc-version-paper-status"
                  className="break-keep rounded-md bg-white/80 px-2 py-0.5 font-mono text-[10.5px] text-slate-600"
                >
                  {selectedPaper
                    ? `Paper ${selectedPaper.version} Build #${selectedPaper.latestBuild}`
                    : '직접 입력 — 공식 안정 빌드 없음/미확인'}
                </span>
              </div>
              <ul className="mt-2 space-y-1 break-words">
                {appliedVersionInfo.viaProxyBridge && (
                  <li data-testid="mc-version-viaproxy-note">
                    • <strong className="font-semibold">26.3 미만 모드 서버(Velocity · NeoForge)</strong> —{' '}
                    <code className="font-mono text-[10.5px]">ViaProxy + Geyser-ViaProxy</code> 자동 브리지 대상입니다.{' '}
                    <code className="font-mono text-[10.5px]">neoforge_config.py --mc-version {config.mcVersion} --engine neoforge</code>{' '}
                    로 <code className="font-mono text-[10.5px]">viaproxy_bridge/</code> 를 생성합니다.
                  </li>
                )}
                {appliedVersionInfo.legacyGeyserBridge && (
                  <li data-testid="mc-version-legacy-note">
                    • <strong className="font-semibold">1.16.5 이하 구버전</strong> — 최신 Geyser-Spigot 직결은 제한적이라{' '}
                    <code className="font-mono text-[10.5px]">ViaProxy + Geyser-ViaProxy</code> 브리지가 필요합니다.
                    구형 모드팩은 Java 8 을 권장합니다.
                  </li>
                )}
                {!selectedPaper && (
                  <li data-testid="mc-version-custom-note">
                    •{' '}
                    {PAPER_UNAVAILABLE_VERSIONS.includes(config.mcVersion)
                      ? `${config.mcVersion} 은(는) PaperMC Fill v3 에 없는 버전입니다(1.21.2 · 1.20.3).`
                      : PAPER_ALPHA_ONLY_VERSIONS.includes(config.mcVersion)
                      ? `${config.mcVersion} 은(는) PaperMC Fill v3 에 ALPHA 빌드만 있는 버전입니다.`
                      : `직접 입력 버전 ${config.mcVersion} — PaperMC 공식 안정 빌드 목록에 없습니다.`}{' '}
                    <strong className="font-semibold">NeoForge/Forge/Fabric + ViaProxy</strong> 또는 수동{' '}
                    <code className="font-mono text-[10.5px]">server.jar</code> 교체 대상입니다.
                  </li>
                )}
                {appliedVersionInfo.aboveTarget && (
                  <li data-testid="mc-version-above-target-note">
                    • 26.3 초과 버전 — Geyser-NeoForge/Geyser-Spigot 고정 핀은 26.3 기준이라 호환 여부를 수동 확인하세요.
                  </li>
                )}
                <li data-testid="mc-version-plugin-note">
                  • <strong className="font-semibold">TAB 6.3.0</strong>{' '}
                  {appliedVersionInfo.tabLegacyBuild
                    ? '— 1.20.5~1.21.4 전용 빌드를 자동으로 씁니다.'
                    : '— 통합 빌드를 씁니다(1.7.10~26.4 지원).'}{' '}
                  <strong className="font-semibold">ViaVersion/ViaBackwards 5.13</strong> — 1.8~26.4 범위 지원.
                </li>
                <li data-testid="mc-version-floodgate-note">
                  • <strong className="font-semibold">Geyser/Floodgate</strong> —{' '}
                  {appliedVersionInfo.viaProxyBridge
                    ? `구버전(${config.mcVersion})용 Floodgate jar 는 Modrinth Floodgate 버전 페이지에서 해당 버전을 직접 고르고, Bedrock 은 ViaProxy 브리지로 연결합니다.`
                    : '최신 고정 빌드(26.3 기준)를 그대로 씁니다.'}
                </li>
                {!appliedVersionInfo.chunkyLatestCompatible && (
                  <li data-testid="mc-version-chunky-note">
                    • <strong className="font-semibold">Chunky</strong> 최신 빌드(1.5.123)는 26.x 전용 — 구버전은{' '}
                    <a
                      href="https://modrinth.com/plugin/chunky/versions"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
                    >
                      Modrinth 버전 목록
                    </a>
                    에서 해당 버전 빌드를 직접 받으세요.
                  </li>
                )}
              </ul>
            </div>

            {/* 버전 참고 · 미지원/알파/Java/ViaProxy/확인 범위 안내 (기본 접힘) */}
            <McVersionNotesToggle testId="mc-version-notes-toggle" />

            <div>
              <label htmlFor="motd" className={LABEL_CLASS}>
                서버 소개 문구 (MOTD)
              </label>
              <input
                id="motd"
                type="text"
                value={config.motd}
                onChange={(e) => onChange((prev) => ({ ...prev, motd: e.target.value }))}
                aria-invalid={motdProfanity.blocked}
                aria-describedby={motdProfanity.blocked ? 'motdWarning' : undefined}
                className={`${FIELD_BASE} ${motdProfanity.blocked ? FIELD_ERROR : FIELD_OK}`}
              />
              {motdProfanity.blocked && (
                <p id="motdWarning" role="alert" className="mt-2 text-xs font-semibold leading-relaxed text-red-600">
                  ⚠ {PROFANITY_BLOCK_MESSAGE}
                  {motdProfanity.matches.length > 0 && (
                    <span className="ml-1 font-normal text-red-500">
                      (감지: {formatProfanityMatches(motdProfanity.matches)})
                    </span>
                  )}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
              <div>
                <label htmlFor="javaPort" className={LABEL_CLASS}>
                  PC 포트 (TCP)
                </label>
                <input
                  id="javaPort"
                  type="number"
                  min={1024}
                  max={65535}
                  value={config.javaPort}
                  onChange={(e) =>
                    onChange((prev) => ({ ...prev, javaPort: Number(e.target.value) || 25565 }))
                  }
                  className={`${FIELD_BASE} ${FIELD_OK} px-3 font-mono tabular-nums`}
                />
              </div>

              <div>
                <label htmlFor="bedrockPort" className={LABEL_CLASS}>
                  모바일 포트 (TCP+UDP · NetherNet)
                </label>
                <input
                  id="bedrockPort"
                  type="number"
                  min={1024}
                  max={65535}
                  value={config.bedrockPort}
                  onChange={(e) =>
                    onChange((prev) => ({ ...prev, bedrockPort: Number(e.target.value) || 19132 }))
                  }
                  className={`${FIELD_BASE} ${FIELD_OK} px-3 font-mono tabular-nums`}
                />
              </div>

              <div>
                <label htmlFor="gamemode" className={LABEL_CLASS}>
                  게임 모드
                </label>
                <select
                  id="gamemode"
                  value={config.gamemode}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      gamemode: e.target.value as ServerConfig['gamemode'],
                    }))
                  }
                  className={`${FIELD_BASE} ${FIELD_OK} cf-select`}
                >
                  <option value="survival">서바이벌</option>
                  <option value="creative">크리에이티브</option>
                  <option value="adventure">어드벤처</option>
                </select>
              </div>

              <div>
                <label htmlFor="difficulty" className={LABEL_CLASS}>
                  난이도
                </label>
                <select
                  id="difficulty"
                  value={config.difficulty}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      difficulty: e.target.value as ServerConfig['difficulty'],
                    }))
                  }
                  className={`${FIELD_BASE} ${FIELD_OK} cf-select`}
                >
                  <option value="peaceful">평화로움</option>
                  <option value="easy">쉬움</option>
                  <option value="normal">보통</option>
                  <option value="hard">어려움</option>
                </select>
              </div>
            </div>
          </div>

          {/* 서버 엔진 · 듀얼 서버 선택 — PaperMC(기본) · NeoForge 26.3 · Velocity 2서버.
              로컬 상태만 바꾸므로 기본 PaperMC 흐름·다운로드·미리보기는 그대로다. */}
          <NeoForgeVelocityCard
            mcVersion={config.mcVersion}
            javaPort={config.javaPort}
            bedrockPort={config.bedrockPort}
            ramGb={config.ramGb}
          />

          {/* 2. Authentication & Mobile Account Mode */}
          <div className="space-y-5 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
            <SectionTitle
              step="2"
              title="모바일 유저 인증 및 닉네임 충돌 방지"
              description="모바일 유저가 PC 마인크래프트 정품 계정 없이도 바로 들어오게 하려면 Floodgate 모드를 사용하세요."
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                aria-pressed={config.authMode === 'floodgate'}
                onClick={() => onChange((prev) => ({ ...prev, authMode: 'floodgate' }))}
                className={`cursor-pointer rounded-2xl border p-4 text-left transition-all ${
                  config.authMode === 'floodgate'
                    ? 'border-emerald-500/70 bg-emerald-50/50 shadow-[0_0_0_3px_rgba(5,150,105,0.08)]'
                    : 'border-hairline bg-white hover:border-slate-300 hover:bg-slate-50/40'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="text-sm font-semibold text-slate-900">Floodgate 통합 인증 (권장)</span>
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border transition-colors ${
                      config.authMode === 'floodgate'
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-300 bg-white text-transparent'
                    }`}
                  >
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  PC 유저는 정품 보안(online-mode)을 유지하고, 모바일 유저는 Xbox/MS 계정만으로 추가 로그인 없이 즉시 접속합니다.
                </p>
                <span className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  online-mode 유지
                </span>
              </button>

              <button
                type="button"
                aria-pressed={config.authMode === 'offline'}
                onClick={() => onChange((prev) => ({ ...prev, authMode: 'offline' }))}
                className={`cursor-pointer rounded-2xl border p-4 text-left transition-all ${
                  config.authMode === 'offline'
                    ? 'border-emerald-500/70 bg-emerald-50/50 shadow-[0_0_0_3px_rgba(5,150,105,0.08)]'
                    : 'border-hairline bg-white hover:border-slate-300 hover:bg-slate-50/40'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="text-sm font-semibold text-slate-900">오프라인 / 반정품 공용 모드</span>
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border transition-colors ${
                      config.authMode === 'offline'
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-300 bg-white text-transparent'
                    }`}
                  >
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  online-mode=false로 열어 비정품·반정품 테스트 유저와 모바일 유저를 모두 받습니다. (SkinsRestorer 함께 사용 권장)
                </p>
                <span className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                  <Monitor className="h-3.5 w-3.5" />
                  로컬·테스트용 개방
                </span>
              </button>
            </div>

            {config.authMode === 'floodgate' && (
              <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
                <div>
                  <label htmlFor="bedrockPrefix" className={LABEL_CLASS}>
                    모바일 유저 닉네임 접두사 (충돌 방지)
                  </label>
                  <select
                    id="bedrockPrefix"
                    value={config.bedrockPrefix}
                    onChange={(e) => onChange((prev) => ({ ...prev, bedrockPrefix: e.target.value }))}
                    className={`${FIELD_BASE} ${FIELD_OK} cf-select font-mono`}
                  >
                    <option value=".">. (점 — 가장 깔끔한 표준, 예: .Steve)</option>
                    <option value="BE_">BE_ (예: BE_Steve)</option>
                    <option value="*">* (별표, 예: *Steve)</option>
                    <option value="">사용 안 함 (PC 유저와 닉네임 중복 주의)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="showCooldown" className={LABEL_CLASS}>
                    모바일 터치 공격 쿨다운 표시
                  </label>
                  <select
                    id="showCooldown"
                    value={config.showCooldown}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        showCooldown: e.target.value as ServerConfig['showCooldown'],
                      }))
                    }
                    className={`${FIELD_BASE} ${FIELD_OK} cf-select`}
                  >
                    <option value="actionbar">액션바(하단)에 표시 (권장)</option>
                    <option value="title">화면 중앙 조준점 근처 표시</option>
                    <option value="false">표시 안 함</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* 3. Mobile Experience & Upgrade Plugins */}
          <div className="space-y-5 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
            <SectionTitle
              step="3"
              title="크로스플레이 업그레이드 모듈 및 메모리 설정"
              description="단순 Geyser 설치를 넘어 모바일 버전 불일치·스킨 누락·청크 랙을 해결하는 확장 플러그인을 조합합니다."
              icon={<Smartphone className="mt-1 h-5 w-5 shrink-0 text-slate-500" />}
            />

            <div className="divide-y divide-slate-100 border-y border-hairline">
              <label className="flex cursor-pointer items-start justify-between gap-4 py-3.5 transition-colors hover:bg-slate-50/60">
                <div>
                  <div className="text-sm font-medium text-slate-900">
                    ViaVersion + ViaBackwards <span className="text-xs text-slate-500 font-normal">· 모바일 자동 업데이트 버전 차이 해결</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    모바일 마크가 최신 패치로 자동 업데이트되어도 기존 서버에 정상 접속할 수 있도록 프로토콜을 변환합니다.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={config.includeViaVersion}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      includeViaVersion: e.target.checked,
                      includeViaBackwards: e.target.checked,
                    }))
                  }
                  className="mt-1 h-[18px] w-[18px] shrink-0 cursor-pointer rounded-md border-slate-300 accent-emerald-600 focus:ring-emerald-500"
                />
              </label>

              <label className="flex cursor-pointer items-start justify-between gap-4 py-3.5 transition-colors hover:bg-slate-50/60">
                <div>
                  <div className="text-sm font-medium text-slate-900">
                    SkinsRestorer <span className="text-xs text-slate-500 font-normal">· PC-모바일 간 스킨 정상 표시</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    오프라인 모드나 크로스플레이 환경에서 스킨이 기본 스티브로 보이는 문제를 방지합니다.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={config.includeSkinsRestorer}
                  onChange={(e) =>
                    onChange((prev) => ({ ...prev, includeSkinsRestorer: e.target.checked }))
                  }
                  className="mt-1 h-[18px] w-[18px] shrink-0 cursor-pointer rounded-md border-slate-300 accent-emerald-600 focus:ring-emerald-500"
                />
              </label>

              <label className="flex cursor-pointer items-start justify-between gap-4 py-3.5 transition-colors hover:bg-slate-50/60">
                <div>
                  <div className="text-sm font-medium text-slate-900">
                    네더 천장 위 건축 + 모바일 랙 킥 방지 <span className="text-xs text-slate-500 font-normal">· 게임성 보정</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    지옥 기반암 위 건축 허용(above-bedrock-nether-building) 및 와이파이 지연 시 비행 오탐 퇴장(allow-flight)을 방지합니다.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={config.allowNetherRoof && config.allowFlight}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      allowNetherRoof: e.target.checked,
                      allowFlight: e.target.checked,
                    }))
                  }
                  className="mt-1 h-[18px] w-[18px] shrink-0 cursor-pointer rounded-md border-slate-300 accent-emerald-600 focus:ring-emerald-500"
                />
              </label>

              <label className="flex cursor-pointer items-start justify-between gap-4 py-3.5 transition-colors hover:bg-slate-50/60">
                <div>
                  <div className="text-sm font-medium text-slate-900">
                    Chunky + spark 성능 최적화팩 <span className="text-xs text-slate-500 font-normal">· 월드 사전 생성 및 랙 분석</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    모바일 유저가 탐험할 때 CPU 급등으로 튕기는 현상을 막기 위해 청크 사전 생성 도구를 함께 포함합니다.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={config.includeChunky}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      includeChunky: e.target.checked,
                      includeSpark: e.target.checked,
                    }))
                  }
                  className="mt-1 h-[18px] w-[18px] shrink-0 cursor-pointer rounded-md border-slate-300 accent-emerald-600 focus:ring-emerald-500"
                />
              </label>

              {/* TAB (NEZNAMY) — 기본 제공(true). 체크를 끄면 start-server.bat 이 내려받지 않는다. */}
              <div className="flex items-start justify-between gap-4 py-3.5 transition-colors hover:bg-slate-50/60">
                <div className="min-w-0">
                  <label
                    htmlFor="includeTab"
                    className="flex cursor-pointer flex-wrap items-center gap-1.5 text-sm font-medium text-slate-900"
                  >
                    TAB (NEZNAMY)
                    <span className="rounded-md border border-emerald-200/70 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                      기본 제공
                    </span>
                    <span className="text-xs font-normal text-slate-500">· 접속자 목록·핑·TPS·머리말/꼬리말</span>
                  </label>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    접속자 수·핑·TPS·머리말/꼬리말·역할 색상을 표시합니다. start-server.bat이 plugins/TAB.jar로 자동
                    다운로드하고, plugins/에 넣고 서버를 재시작하면 Java·Bedrock 모두 적용됩니다. 원치 않으면 체크를 끄세요.
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                    공식 배포:{' '}
                    <a
                      href="https://modrinth.com/plugin/tab-was-taken"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center font-semibold text-emerald-700 underline underline-offset-2 hover:text-emerald-800 sm:min-h-0"
                    >
                      Modrinth
                    </a>
                    {' · '}
                    <a
                      href="https://github.com/NEZNAMY/TAB/releases"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center font-semibold text-emerald-700 underline underline-offset-2 hover:text-emerald-800 sm:min-h-0"
                    >
                      GitHub Releases
                    </a>
                  </p>
                </div>
                <input
                  id="includeTab"
                  type="checkbox"
                  checked={config.includeTab}
                  onChange={(e) => onChange((prev) => ({ ...prev, includeTab: e.target.checked }))}
                  aria-label="TAB (NEZNAMY) 플러그인 포함"
                  className="mt-1 h-[18px] w-[18px] shrink-0 cursor-pointer rounded-md border-slate-300 accent-emerald-600 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-3">
              <div>
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>할당 RAM 메모리</span>
                  <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 font-mono tabular-nums text-emerald-700">{config.ramGb} GB</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={16}
                  step={1}
                  value={config.ramGb}
                  onChange={(e) => onChange((prev) => ({ ...prev, ramGb: Number(e.target.value) }))}
                  className="h-11 w-full cursor-pointer accent-emerald-600"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>최대 동시 접속</span>
                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono tabular-nums text-slate-700">{config.maxPlayers}명</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={100}
                  step={5}
                  value={config.maxPlayers}
                  onChange={(e) =>
                    onChange((prev) => ({ ...prev, maxPlayers: Number(e.target.value) }))
                  }
                  className="h-11 w-full cursor-pointer accent-emerald-600"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>시야 거리 (청크)</span>
                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono tabular-nums text-slate-700">{config.viewDistance}</span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={16}
                  step={1}
                  value={config.viewDistance}
                  onChange={(e) =>
                    onChange((prev) => ({ ...prev, viewDistance: Number(e.target.value) }))
                  }
                  className="h-11 w-full cursor-pointer accent-emerald-600"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Live Preview & Export Column */}
        <div className="space-y-5 lg:sticky lg:top-24 lg:col-span-5">
          <div className="overflow-hidden rounded-2xl border border-hairline bg-white shadow-terminal">
            {/* macOS 풍 다크 슬레이트 터미널 */}
            <div className="bg-[#0F172A]">
              <div className="flex items-center gap-2 border-b border-white/[0.08] px-3 py-2.5 sm:gap-2.5 sm:px-4">
                <span className="flex shrink-0 items-center gap-1" aria-hidden="true">
                  <i className="block h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
                  <i className="block h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
                  <i className="block h-2.5 w-2.5 rounded-full bg-[#28c840]" />
                </span>

                <div
                  className="cf-no-scrollbar flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto"
                  aria-label="설정 파일 미리보기"
                >
                  {(
                    [
                      { id: 'properties', label: 'server.properties' },
                      { id: 'geyser', label: 'Geyser' },
                      { id: 'floodgate', label: 'Floodgate' },
                      { id: 'launcher', label: 'start.bat' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={previewTab === tab.id}
                      onClick={() => setPreviewTab(tab.id)}
                      className={`inline-flex h-11 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-lg px-2 font-mono text-[11px] transition-colors sm:h-8 ${
                        previewTab === tab.id
                          ? 'bg-white/10 font-medium text-white ring-1 ring-inset ring-white/10'
                          : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleCopyPreview}
                  aria-label="미리보기 복사"
                  className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/10 bg-white/5 px-2 text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/10 sm:h-8"
                >
                  {copiedKey === previewTab ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>복사됨</span>
                    </>
                  ) : copyFailedKey === previewTab ? (
                    <>
                      <Copy className="h-3.5 w-3.5 text-red-400" />
                      <span className="text-red-300">복사 실패</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>복사</span>
                    </>
                  )}
                </button>
              </div>

              <pre className="cf-code-scroll max-h-[420px] overflow-auto bg-[#0F172A] p-4 font-mono text-xs leading-relaxed text-slate-200">
                <code>{previewContent}</code>
              </pre>
            </div>

            <div className="space-y-4 border-t border-hairline bg-white p-5">
              {/* Mojang EULA 명시적 동의 — 기본값은 미동의(false), 동의해야만 eula=true 로 생성·다운로드된다. */}
              <div
                data-testid="eula-consent-block"
                data-eula-accepted={config.acceptEula ? 'true' : 'false'}
                className={`rounded-xl border p-3 transition-colors ${
                  config.acceptEula
                    ? 'border-emerald-200/80 bg-emerald-50/50'
                    : 'border-amber-200 bg-amber-50/60'
                }`}
              >
                <div className="flex min-h-11 items-start gap-2.5 py-1">
                  <input
                    id="acceptEula"
                    type="checkbox"
                    checked={config.acceptEula}
                    onChange={(e) => onChange((prev) => ({ ...prev, acceptEula: e.target.checked }))}
                    aria-describedby="acceptEulaHelp"
                    className="mt-0.5 h-[18px] w-[18px] shrink-0 cursor-pointer rounded-md border-slate-300 accent-emerald-600 focus:ring-emerald-500"
                  />
                  <div className="min-w-0 text-xs leading-relaxed text-slate-700">
                    <label htmlFor="acceptEula" className="cursor-pointer">
                      <strong className="font-semibold text-slate-900">
                        Minecraft EULA(최종 사용자 라이선스 계약)에 동의합니다
                      </strong>
                      <span className="text-slate-600">
                        {' '}— 동의한 경우에만 <code className="font-mono text-slate-800">eula=true</code> 로 패키지를
                        생성합니다.
                      </span>
                    </label>
                    <span className="mt-0.5 block text-[11px] text-slate-500">
                      공식 약관:{' '}
                      <a
                        href="https://aka.ms/MinecraftEULA"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
                      >
                        https://aka.ms/MinecraftEULA
                      </a>
                    </span>
                  </div>
                </div>
                <p
                  id="acceptEulaHelp"
                  role="status"
                  className={`mt-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium leading-relaxed ${
                    config.acceptEula
                      ? 'bg-emerald-100/60 text-emerald-900'
                      : 'bg-amber-100/80 text-amber-900'
                  }`}
                >
                  {config.acceptEula
                    ? 'eula.txt 에 eula=true 가 기록됩니다. 서버를 켜기 전에 위 공식 약관을 꼭 확인해 주세요.'
                    : '위 Minecraft EULA 동의에 체크해야 서버 팩(ZIP)을 만들 수 있어요. 체크 전에는 다운로드 버튼이 잠깁니다.'}
                </p>
              </div>

              {/* 다운로드 직전 '현재 설정 요약' — 버전·포트·켜진 플러그인(TAB 포함)·EULA 동의 상태와
                  '✓ 반영됨 / 고정 패키지 — 폼 설정 미반영' 라벨을 버튼 바로 위에 보여 준다. */}
              <DownloadSettingsSummary config={config} variant="builder" />

              <div className="grid grid-cols-1 gap-2.5">
                <button
                  type="button"
                  onClick={() => onDownloadBundle(false)}
                  disabled={isDownloading || !config.acceptEula}
                  data-testid="builder-custom-zip-download"
                  aria-describedby={!config.acceptEula ? 'acceptEulaHelp' : undefined}
                  title={!config.acceptEula ? 'Minecraft EULA에 먼저 동의해 주세요' : undefined}
                  className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-left text-white shadow-primary transition-all hover:bg-emerald-800 active:translate-y-px disabled:cursor-default disabled:opacity-60"
                >
                  <Download className="h-4 w-4 shrink-0" />
                  <span className="flex min-w-0 flex-col leading-tight">
                    <span className="text-[13.5px] font-semibold">② 설정 맞춤 (맞춤 ZIP)</span>
                    <span className="text-[10.5px] font-medium text-emerald-50/95">
                      ✓ 현재 폼 설정 반영됨 · 빠른 설치 팩 (.zip)
                    </span>
                  </span>
                </button>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => onDownloadBundle(true)}
                    disabled={isDownloading}
                    data-testid="builder-fixed-zip-download"
                    title="플러그인 JAR 포함 풀 패키지 · 고정 패키지 · 폼 설정 미반영"
                    className="inline-flex min-h-11 cursor-pointer items-center justify-start gap-2 rounded-xl border border-teal-200 bg-teal-50/40 px-3.5 py-2 text-left text-teal-900 transition-colors hover:border-teal-300 hover:bg-teal-50 disabled:opacity-60"
                  >
                    <Package className="h-4 w-4 shrink-0" />
                    <span className="flex min-w-0 flex-col leading-tight">
                      <span className="text-[12.5px] font-semibold">① 기본 설치 (통합 ZIP)</span>
                      <span className="text-[10px] font-medium text-teal-700/85">
                        고정 패키지 · 폼 설정 미반영
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onGoToNetwork}
                    className="inline-flex min-h-11 cursor-pointer items-center justify-center whitespace-nowrap rounded-xl border border-hairline bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
                  >
                    포트 · 공유기 설정 보기
                  </button>
                </div>
              </div>
              {/* 빠른 설치 팩 버튼 바로 아래 — 다운로드 2종 컴팩트 리마인더 (상단 히어로의 긴 안내 반복을 축소) */}
              <DownloadModeGuide placement="builder" />
            </div>
          </div>
        </div>
      </div>

      {/* ⚖️ 모드 vs 모바일(베드락): 되는 것 / 안 되는 것 — 서버 빌더 하단 참고 영역 (기본 접힘) */}
      <section className="rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-emerald-200/70 bg-emerald-50 text-emerald-700"
          >
            <Scale className="h-[18px] w-[18px]" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-[15px] font-semibold tracking-tight text-slate-900">
              모드 vs 모바일(베드락) — 되는 것 / 안 되는 것
            </h3>
            <p className="mt-0.5 break-keep text-xs leading-relaxed text-slate-500">
              PC Java 모드가 모바일 베드락에서 어디까지 되는지 솔직하게 정리했습니다.
            </p>
          </div>
        </div>
        <CrossplayLimitsToggle testId="builder-crossplay-limits-toggle" className="mt-3" />
      </section>

      {/* ⌨️ Java 명령어 & 모바일 Tab 치트시트 — 서버 빌더 하단(명령어·플러그인 안내 바로 뒤) */}
      <JavaCommandsTabCheatSheet />

      {/* 🧱 커맨드 블록 자동 생성기 — 자연어 → Java 명령어 · ON/OFF 선택형 */}
      <CommandBlockGeneratorCard />

      {/* 🔇 서버가 시끄러울 때? — 본체 팬 소리 · 콘솔 로그 도배 도움말 (기본 접힘) */}
      <section className="rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-emerald-200/70 bg-emerald-50 text-emerald-700"
          >
            <VolumeX className="h-[18px] w-[18px]" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-[15px] font-semibold tracking-tight text-slate-900">
              🔇 서버가 시끄러울 때? — 팬 소리 · 콘솔 로그 도배
            </h3>
            <p className="mt-0.5 break-keep text-xs leading-relaxed text-slate-500">
              본체 팬이 시끄럽거나 콘솔에 빨강/노랑 글씨가 도배될 때 — 딱 두 가지만 확인하면 됩니다.
            </p>
          </div>
        </div>
        <ServerNoiseHelpToggle testId="builder-server-noise-help-toggle" className="mt-3" />
      </section>

      {/* 4. 프로필 저장·불러오기 · 기본 프리셋(감마/공학/UI) · 실시간 적용 표기 */}
      <ProfileAndPacksPanel config={config} onChange={onChange} catalog={catalog} />
    </div>
  );
}
