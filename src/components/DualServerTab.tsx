/**
 * DualServerTab — 「🧩 모드+플러그인」 전용 탭 (기본 엔진 = Velocity 2서버)
 *
 * - `서버 빌더`의 `NeoForgeVelocityCard` 와 `engineStore` 상태(엔진 · RAM 프로필)를 공유하고,
 *   MC 버전 · 포트는 `ServerConfig`(config)를 그대로 함께 씁니다 — 중복·분기 state 없음.
 * - 기본값: Velocity 2서버(mods + plugins 둘 다 사용). `PaperMC 단독` · `NeoForge 26.3 단독` 선택 가능.
 * - 긴 설명은 `자세한 설명 보기`(기본 접힘 · DetailToggle/CollapsePanel) 안에 두고,
 *   44px+ 터치 타겟 · 390px 가로 넘침 0 을 유지합니다.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Cpu,
  Download,
  Layers,
  Monitor,
  Network,
  Server,
  Terminal,
} from 'lucide-react';
import type { CatalogPayload, ServerConfig } from '../types/server';
import { CollapsePanel, DetailToggle } from './AdaptiveWarningsSection';
import { McVersionNotesToggle } from './McVersionNotesToggle';
import { CrossplayLimitsToggle } from './CrossplayLimitsToggle';
import { copyTextToClipboard } from '../utils/clipboard';
import {
  isBelowNeoForgeTarget,
  NEOFORGE_TARGET_VERSION,
  parseMcVersion,
} from './NeoForgeVelocityCard';
import { useEngineChoice, type RamProfileChoice, type ServerEngineChoice } from './engineStore';
import {
  PAPER_ALPHA_ONLY_VERSIONS,
  PAPER_UNAVAILABLE_VERSIONS,
  getMcVersionSupportInfo,
  isValidMcVersionInput,
  normalizeMcVersionInput,
} from '../utils/mcVersion';
import {
  LINUX_ALLINONE_ZIP_FILE,
  LINUX_ALLINONE_ZIP_SIZE_LABEL,
  LINUX_ALLINONE_ZIP_URL,
  PC_ALLINONE_ZIP_FILE,
  PC_ALLINONE_ZIP_SIZE_LABEL,
  PC_ALLINONE_ZIP_URL,
} from '../utils/releaseInfo';

export interface DualServerTabProps {
  config: ServerConfig;
  onChange: (updater: (prev: ServerConfig) => ServerConfig) => void;
  catalog: CatalogPayload | null;
  catalogLoading?: boolean;
  onRefreshCatalog?: () => void;
  onGoToBuilder?: () => void;
}

interface EnginePill {
  id: ServerEngineChoice;
  name: string;
  sub: string;
}

const ENGINE_PILLS: readonly EnginePill[] = [
  { id: 'velocity', name: 'Velocity 2서버', sub: '기본 · mods + plugins 둘 다' },
  { id: 'paper', name: 'PaperMC 단독', sub: '플러그인만 · plugins/' },
  { id: 'neoforge', name: 'NeoForge 26.3 단독', sub: '모드만 · mods/' },
];

interface RamProfileOption {
  id: RamProfileChoice;
  name: string;
  sub: string;
  velocity: string;
  neoforge: string;
  paper: string;
  total: string;
  cli?: string;
}

/** PC tools/hardware_autotune.py 의 AUTO_PROFILES 와 같은 배분값 */
const RAM_PROFILES: readonly RamProfileOption[] = [
  {
    id: 'auto',
    name: '자동 감지',
    sub: 'PC가 RAM·CPU를 읽어 알아서 고름 (기본)',
    velocity: '자동',
    neoforge: '자동',
    paper: '자동',
    total: '자동',
  },
  {
    id: 'balanced_gaming',
    name: '16GB 게임 병행',
    sub: '게임을 같이 켜는 16GB PC',
    velocity: '512M',
    neoforge: '4G',
    paper: '2G',
    total: '6.5G',
    cli: 'balanced_gaming',
  },
  {
    id: 'dedicated_16g',
    name: '16GB 서버 전용',
    sub: '서버만 돌리는 16GB PC',
    velocity: '1G',
    neoforge: '6G',
    paper: '3G',
    total: '10G',
    cli: 'dedicated_16g',
  },
  {
    id: 'low',
    name: '저사양',
    sub: '8GB 이하 · 가용 RAM 4GB 미만',
    velocity: '256M',
    neoforge: '3G',
    paper: '1.5G',
    total: '4.75G',
    cli: 'low',
  },
  {
    id: 'high',
    name: '고사양',
    sub: '24GB 이상 PC',
    velocity: '1G',
    neoforge: '10G',
    paper: '4G',
    total: '15G',
    cli: 'high',
  },
];

const LI_CLASS = 'flex gap-1.5 break-words';
const LI_DOT_CLASS = 'mt-[7px] h-1 w-1 shrink-0 rounded-full bg-emerald-500';

export function DualServerTab({
  config,
  onChange,
  catalog,
  catalogLoading = false,
  onRefreshCatalog,
  onGoToBuilder,
}: DualServerTabProps) {
  const { engine, setEngine, ramProfile, setRamProfile } = useEngineChoice();
  const [detailOpen, setDetailOpen] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const versions = useMemo(() => {
    const fromCatalog = (catalog?.paperVersions ?? []).map((v) => v.version).filter(Boolean);
    if (fromCatalog.includes(config.mcVersion)) return fromCatalog;
    return [config.mcVersion, ...fromCatalog.filter((v) => v !== config.mcVersion)];
  }, [catalog, config.mcVersion]);

  const profile = RAM_PROFILES.find((p) => p.id === ramProfile) ?? RAM_PROFILES[0];
  const belowTarget = isBelowNeoForgeTarget(config.mcVersion);
  const parsedVersion = parseMcVersion(config.mcVersion);
  const showViaProxy = engine !== 'paper' && belowTarget;
  const isVelocity = engine === 'velocity';

  // 버전 직접 입력 — config.mcVersion 을 그대로 공유하므로 서버 빌더와 양방향 동기화된다.
  const [customVersion, setCustomVersion] = useState(config.mcVersion);
  useEffect(() => {
    setCustomVersion((prev) =>
      normalizeMcVersionInput(prev) === config.mcVersion ? prev : config.mcVersion
    );
  }, [config.mcVersion]);
  const customVersionInfo = getMcVersionSupportInfo(customVersion);
  const customVersionInvalid = customVersion.trim().length > 0 && !customVersionInfo.valid;
  const versionInfo = getMcVersionSupportInfo(config.mcVersion);
  const paperInCatalog = (catalog?.paperVersions ?? []).some(
    (v) => v.version === config.mcVersion
  );
  const handleCustomVersionChange = (raw: string) => {
    setCustomVersion(raw);
    const normalized = normalizeMcVersionInput(raw);
    if (isValidMcVersionInput(normalized)) {
      onChange((prev) => (prev.mcVersion === normalized ? prev : { ...prev, mcVersion: normalized }));
    }
  };

  const commandSummary = useMemo(() => {
    if (engine === 'paper') {
      return `PaperMC 단독 · plugins/ · Java ${config.javaPort}/TCP · Bedrock ${config.bedrockPort}/TCP+UDP`;
    }
    if (engine === 'neoforge') {
      const bridge = belowTarget
        ? ' · ViaProxy 자동 브리지 (viaproxy_bridge/ → 127.0.0.1:25568)'
        : ' · Geyser-NeoForge 직접 연결 (브리지 없음)';
      return `NeoForge ${NEOFORGE_TARGET_VERSION} 단독 · mods/ · Java ${config.javaPort}/TCP · Bedrock ${config.bedrockPort}/TCP+UDP${bridge}`;
    }
    const cli = profile.id === 'auto' ? 'auto' : profile.cli;
    return `start_velocity_all.bat --profile ${cli} · Velocity 25565/TCP · Geyser-Velocity 19132/TCP+UDP · Paper lobby 127.0.0.1:25566 · NeoForge mods 127.0.0.1:25567 · /server mods <-> /server lobby`;
  }, [engine, config.javaPort, config.bedrockPort, belowTarget, profile]);

  const selectEngine = (next: ServerEngineChoice) => {
    setEngine(next);
  };

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(commandSummary);
    setCopyState(ok ? 'copied' : 'failed');
    window.setTimeout(() => setCopyState('idle'), 1800);
  };

  return (
    <section
      data-testid="dual-server-tab"
      data-engine={engine}
      aria-labelledby="dualServerTitle"
      className="space-y-5"
    >
      {/* 히어로 */}
      <div className="rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span
              aria-hidden="true"
              className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-emerald-200/70 bg-emerald-50 text-emerald-700"
            >
              <Layers className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0">
              <h1
                id="dualServerTitle"
                className="font-display text-[19px] font-bold tracking-tight text-slate-900 sm:text-[21px]"
              >
                모드+플러그인
              </h1>
              <p className="mt-1 break-keep text-xs leading-relaxed text-slate-600 sm:text-[13px]">
                모드(NeoForge)와 플러그인(Paper)을 한 주소로 묶는 전용 탭입니다. 기본값은{' '}
                <strong className="font-semibold text-emerald-800">Velocity 2서버</strong> — 모드와
                플러그인을 둘 다 쓸 수 있어요.
              </p>
            </div>
          </div>
          <span
            data-testid="dual-engine-badge"
            className="shrink-0 self-start rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800"
          >
            {ENGINE_PILLS.find((p) => p.id === engine)?.name ?? 'Velocity 2서버'}
          </span>
        </div>

        {/* ① 엔진 선택 */}
        <div className="mt-5 space-y-2">
          <h2 className="text-[12px] font-bold text-slate-800">① 서버 엔진 (서버 빌더와 같은 상태 공유)</h2>
          <div
            role="group"
            aria-label="서버 엔진 선택"
            data-testid="dual-engine-group"
            className="grid grid-cols-1 gap-2 sm:grid-cols-3"
          >
            {ENGINE_PILLS.map((opt) => {
              const selected = engine === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`dual-engine-${opt.id}`}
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
                    <span className="mt-0.5 block break-keep text-[11px] font-medium leading-snug text-slate-600">
                      {opt.sub}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ② RAM 프로필 */}
        <div className="mt-5 space-y-2">
          <h2 className="text-[12px] font-bold text-slate-800">
            ② RAM 프로필 {isVelocity ? '— 3서버 배분' : '— 서버 메모리 참고'}
          </h2>
          <div
            role="group"
            aria-label="RAM 프로필 빠른 선택"
            data-testid="dual-ram-group"
            className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5"
          >
            {RAM_PROFILES.map((p) => {
              const selected = ramProfile === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  data-testid={`dual-ram-${p.id}`}
                  aria-pressed={selected}
                  onClick={() => setRamProfile(p.id)}
                  className={`flex min-h-[56px] w-full cursor-pointer flex-col items-start justify-center gap-0.5 rounded-xl border px-3 py-2 text-left transition-all active:translate-y-px ${
                    selected
                      ? 'border-emerald-500/70 bg-emerald-50/60 shadow-[0_0_0_3px_rgba(5,150,105,0.08)]'
                      : 'border-hairline bg-white hover:border-slate-300 hover:bg-slate-50/50'
                  }`}
                >
                  <span className="flex w-full items-center justify-between gap-1.5">
                    <span className="text-[12.5px] font-semibold leading-snug text-slate-900">
                      {p.name}
                    </span>
                    {selected && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" strokeWidth={3} aria-hidden="true" />
                    )}
                  </span>
                  <span className="break-keep text-[10.5px] font-medium leading-snug text-slate-600">
                    {p.sub}
                  </span>
                </button>
              );
            })}
          </div>
          <div
            data-testid="dual-ram-summary"
            className="rounded-xl border border-emerald-200/80 bg-emerald-50/45 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-slate-800"
          >
            {ramProfile === 'auto' ? (
              <p className="break-words">
                <strong className="font-semibold text-emerald-900">자동 감지</strong> — PC에서{' '}
                <code className="font-mono text-[11px]">start_velocity_all.bat</code> 을 실행하면 총 RAM ·
                가용 RAM · CPU 코어를 읽어 Low / 16GB Gaming / 16GB Dedicated / High 중에서 알아서 고릅니다.
                수동 안전 모드 토글은 없습니다.
              </p>
            ) : (
              <p className="break-words">
                <strong className="font-semibold text-emerald-900">{profile.name}</strong> — Velocity{' '}
                <span className="font-mono text-[11px]">{profile.velocity}</span> · NeoForge{' '}
                <span className="font-mono text-[11px]">{profile.neoforge}</span> · Paper{' '}
                <span className="font-mono text-[11px]">{profile.paper}</span> (합계{' '}
                <span className="font-mono text-[11px]">{profile.total}</span>). PC에서{' '}
                <code className="font-mono text-[11px]">start_velocity_all.bat --profile {profile.cli}</code>{' '}
                로 같은 값을 적용합니다.
              </p>
            )}
          </div>
        </div>

        {/* ③ MC 버전 + ViaProxy 자동 브리지 상태 */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor="dual-mc-version" className="mb-1.5 block text-xs font-semibold text-slate-700">
              ③ 마인크래프트 버전 (서버 빌더와 동기화)
            </label>
            <select
              id="dual-mc-version"
              data-testid="dual-mc-version"
              value={config.mcVersion}
              onChange={(e) => {
                const next = e.target.value;
                setCustomVersion(next);
                onChange((prev) => ({ ...prev, mcVersion: next }));
              }}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-colors focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/10"
            >
              {versions.map((v) => (
                <option key={v} value={v}>
                  {v}
                  {(catalog?.paperVersions ?? []).some((pv) => pv.version === v) ? '' : ' (직접 입력)'}
                </option>
              ))}
            </select>
            <label
              htmlFor="dual-mc-version-custom"
              className="mb-1.5 mt-3 block text-xs font-semibold text-slate-700"
            >
              버전 직접 입력 (1.8.8 ~ 26.3+ 모든 Java 버전)
            </label>
            <input
              id="dual-mc-version-custom"
              data-testid="dual-mc-version-custom"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              spellCheck={false}
              value={customVersion}
              onChange={(e) => handleCustomVersionChange(e.target.value)}
              placeholder="예: 1.21.1 · 1.21.2 · 1.20.1 · 1.12.2 · 26.1.2"
              aria-invalid={customVersionInvalid}
              aria-describedby="dual-mc-custom-help"
              className={`h-11 w-full rounded-xl border px-3.5 font-mono text-sm text-slate-900 shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-colors focus:outline-none focus:ring-4 ${
                customVersionInvalid
                  ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-red-500/10'
                  : 'border-slate-200 focus:border-emerald-500 focus:ring-emerald-500/10'
              }`}
            />
            <p
              id="dual-mc-custom-help"
              role={customVersionInvalid ? 'alert' : undefined}
              className={`mt-1.5 break-keep text-[11px] leading-relaxed ${
                customVersionInvalid ? 'font-semibold text-red-600' : 'text-slate-500'
              }`}
            >
              {customVersionInvalid
                ? '⚠ 형식이 올바르지 않습니다. 숫자와 점만으로 입력하세요 (예: 1.21.1).'
                : '입력 즉시 적용되며 서버 빌더와 같은 버전입니다.'}
            </p>
            {catalogLoading && (
              <p className="mt-1 text-[11px] text-slate-500">공식 버전 목록을 불러오는 중…</p>
            )}
            {onRefreshCatalog && (
              <button
                type="button"
                onClick={onRefreshCatalog}
                className="mt-1.5 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-hairline bg-white px-3 text-[11.5px] font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 active:translate-y-px"
              >
                버전 목록 새로고침
              </button>
            )}
          </div>
          <div
            data-testid="dual-viaproxy-status"
            role="status"
            aria-live="polite"
            className={`flex min-w-0 items-start gap-2 rounded-xl border px-3.5 py-3 text-xs leading-relaxed ${
              showViaProxy
                ? 'border-amber-300/80 bg-amber-50/80 text-amber-950'
                : 'border-emerald-200/80 bg-emerald-50/45 text-slate-800'
            }`}
          >
            <Network
              className={`mt-0.5 h-4 w-4 shrink-0 ${showViaProxy ? 'text-amber-700' : 'text-emerald-700'}`}
              aria-hidden="true"
            />
            <div className="min-w-0 break-words">
              {engine === 'paper' ? (
                paperInCatalog ? (
                  <p>
                    <strong className="font-semibold">PaperMC 단독</strong> — 선택한 버전{' '}
                    <span className="font-mono text-[11px]">{config.mcVersion}</span> 은 PaperMC 가 그대로
                    직접 지원합니다. ViaProxy 브리지가 필요 없습니다.
                  </p>
                ) : (
                  <p>
                    <strong className="font-semibold">PaperMC 단독 · 직접 입력 버전</strong> —{' '}
                    <span className="font-mono text-[11px]">{config.mcVersion}</span>
                    {PAPER_UNAVAILABLE_VERSIONS.includes(config.mcVersion)
                      ? ' 은(는) PaperMC Fill v3 에 없는 버전입니다.'
                      : PAPER_ALPHA_ONLY_VERSIONS.includes(config.mcVersion)
                      ? ' 은(는) PaperMC Fill v3 에 ALPHA 빌드만 있습니다.'
                      : ' 은(는) 공식 안정 빌드 목록에 없습니다.'}{' '}
                    <code className="font-mono text-[11px]">server.jar</code> 를 직접 준비하거나
                    NeoForge/Forge/Fabric + ViaProxy 브리지를 쓰세요.
                  </p>
                )
              ) : showViaProxy ? (
                <p>
                  <strong className="font-semibold">ViaProxy 자동 브리지</strong> — 선택한 버전{' '}
                  <span className="font-mono text-[11px]">{config.mcVersion}</span> 은{' '}
                  {NEOFORGE_TARGET_VERSION}보다 낮아 Geyser-NeoForge 가 직접 붙지 않습니다.{' '}
                  <code className="font-mono text-[11px]">viaproxy_bridge/</code> (
                  <code className="font-mono text-[11px]">viaproxy.yml</code> ·{' '}
                  <code className="font-mono text-[11px]">start_viaproxy.bat</code> · Geyser-ViaProxy ·
                  서버 연결 <span className="font-mono text-[11px]">127.0.0.1:25568</span>) 를 자동으로 함께
                  생성합니다.
                  {versionInfo.legacyGeyserBridge && (
                    <span className="mt-1 block text-[11px] font-semibold text-amber-800">
                      1.16.5 이하 구버전 — Geyser 직결 제한으로 ViaProxy 브리지가 필수입니다.
                    </span>
                  )}
                </p>
              ) : (
                <p>
                  <strong className="font-semibold">
                    {NEOFORGE_TARGET_VERSION} 이상 — ViaProxy 불필요
                  </strong>{' '}
                  — 선택한 버전{' '}
                  <span className="font-mono text-[11px]">{config.mcVersion}</span>
                  {parsedVersion ? ` (${parsedVersion.join('.')})` : ''} 은 Geyser-NeoForge 가 직접 붙습니다.
                  <code className="ml-1 font-mono text-[11px]">transport: nethernet</code> ·{' '}
                  <span className="font-mono text-[11px]">19132/TCP+UDP</span>
                </p>
              )}
              <p
                data-testid="dual-java-note"
                className="mt-1.5 break-keep text-[11px] font-semibold text-slate-700"
              >
                권장 Java: <span className="font-mono tabular-nums">Java {versionInfo.recommendedJava}</span> ·{' '}
                {versionInfo.javaLabel}
                {engine === 'paper' && !paperInCatalog
                  ? ' · 직접 입력 버전은 수동 server.jar 교체 대상'
                  : ''}
              </p>
            </div>
          </div>
        </div>

        {/* 버전 참고 · 미지원/알파/Java/ViaProxy/확인 범위 안내 (기본 접힘) */}
        <McVersionNotesToggle testId="dual-mc-version-notes-toggle" className="mt-3" />

        {/* 모드 vs 모바일(베드락) · 되는 것/안 되는 것 안내 (기본 접힘) */}
        <CrossplayLimitsToggle testId="dual-crossplay-limits-toggle" className="mt-3" />
      </div>

      {/* ④ 포트 · 명령어 */}
      <div className="rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
        <div className="flex items-start gap-3 border-b border-hairline pb-3">
          <span
            aria-hidden="true"
            className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-emerald-200/70 bg-emerald-50 text-emerald-700"
          >
            <Server className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-[16px] font-semibold tracking-tight text-slate-900">
              ④ 포트 · 명령어
            </h2>
            <p className="mt-0.5 break-keep text-xs leading-relaxed text-slate-500">
              밖으로 여는 포트는 {isVelocity ? 'Velocity 25565/TCP 와 Geyser-Velocity 19132/TCP+UDP 뿐' : '서버 포트 2개뿐'}입니다.
            </p>
          </div>
        </div>

        <div
          data-testid="dual-ports-card"
          className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2"
        >
          {isVelocity ? (
            <>
              <PortRow port="25565" proto="TCP" label="Java 접속 (Velocity 프론트)" open />
              <PortRow port="19132" proto="TCP+UDP" label="Bedrock 접속 (Geyser-Velocity · nethernet)" open />
              <PortRow port="25566" proto="127.0.0.1" label="Paper lobby 백엔드 (로컬 전용)" />
              <PortRow port="25567" proto="127.0.0.1" label="NeoForge mods 백엔드 (로컬 전용)" />
            </>
          ) : engine === 'neoforge' ? (
            <>
              <PortRow port={String(config.javaPort)} proto="TCP" label="Java 접속 (NeoForge)" open />
              <PortRow port={String(config.bedrockPort)} proto="TCP+UDP" label="Bedrock 접속 (Geyser-NeoForge · nethernet)" open />
              {showViaProxy && (
                <PortRow port="25568" proto="127.0.0.1" label="ViaProxy 브리지 (로컬 전용)" />
              )}
            </>
          ) : (
            <>
              <PortRow port={String(config.javaPort)} proto="TCP" label="Java 접속 (PaperMC)" open />
              <PortRow port={String(config.bedrockPort)} proto="TCP+UDP" label="Bedrock 접속 (Geyser)" open />
            </>
          )}
        </div>

        {isVelocity && (
          <div
            data-testid="dual-server-commands"
            className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-hairline bg-slate-50/70 px-3.5 py-3 text-xs text-slate-800"
          >
            <Terminal className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            <span className="break-words">
              게임 안에서{' '}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold">/server mods</code>{' '}
              ↔{' '}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold">/server lobby</code>{' '}
              로 두 서버를 오갑니다.
            </span>
          </div>
        )}

        <div className="mt-3 rounded-xl border border-hairline bg-slate-50/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold text-slate-600">복사해 둘 선택 요약</h3>
            <button
              type="button"
              onClick={() => {
                void handleCopy();
              }}
              data-testid="dual-copy-command"
              aria-label="선택 요약 복사"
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
            data-testid="dual-choice-code"
            className="mt-1.5 block whitespace-pre-wrap break-words rounded-lg bg-white px-2.5 py-2 font-mono text-[11px] leading-relaxed text-slate-800"
          >
            {commandSummary}
          </code>
        </div>
      </div>

      {/* ⑤ 빠른 다운로드 */}
      <div className="rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
        <div className="flex items-start gap-3 border-b border-hairline pb-3">
          <span
            aria-hidden="true"
            className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-emerald-200/70 bg-emerald-50 text-emerald-700"
          >
            <Download className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-[16px] font-semibold tracking-tight text-slate-900">
              ⑤ 빠른 다운로드
            </h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 break-keep text-xs leading-relaxed text-slate-500">
              <span
                data-testid="dual-download-recommended"
                className="inline-flex shrink-0 items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900"
              >
                ⭐ 가장 추천
              </span>
              <span className="min-w-0">통합 패키지 하나면 NeoForge 26.3 · ViaProxy · Velocity 2서버 키트가 전부 들어 있습니다.</span>
            </p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <a
            href={PC_ALLINONE_ZIP_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="dual-download-windows"
            className="flex min-h-[56px] w-full items-center gap-3 rounded-xl border border-emerald-300 bg-emerald-50/60 px-3.5 py-2.5 text-left transition-colors hover:bg-emerald-50 active:translate-y-px"
          >
            <Monitor className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="break-words text-[13px] font-semibold leading-snug text-slate-900">
                  Windows용 · {PC_ALLINONE_ZIP_FILE}
                </span>
              </span>
              <span className="mt-0.5 block text-[11px] font-medium text-slate-600">
                ⭐ 가장 추천 · .bat · {PC_ALLINONE_ZIP_SIZE_LABEL} · Release 다운로드
              </span>
            </span>
          </a>
          <a
            href={LINUX_ALLINONE_ZIP_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="dual-download-linux"
            className="flex min-h-[56px] w-full items-center gap-3 rounded-xl border border-sky-300 bg-sky-50/60 px-3.5 py-2.5 text-left transition-colors hover:bg-sky-50 active:translate-y-px"
          >
            <Server className="h-5 w-5 shrink-0 text-sky-700" aria-hidden="true" />
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="break-words text-[13px] font-semibold leading-snug text-slate-900">
                  Linux용 · {LINUX_ALLINONE_ZIP_FILE}
                </span>
              </span>
              <span className="mt-0.5 block text-[11px] font-medium text-slate-600">
                ⭐ 가장 추천 · .sh · {LINUX_ALLINONE_ZIP_SIZE_LABEL} · Release 다운로드
              </span>
            </span>
          </a>
        </div>
        {onGoToBuilder && (
          <button
            type="button"
            onClick={onGoToBuilder}
            data-testid="dual-goto-builder"
            className="mt-3 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-hairline bg-white px-3.5 text-[12px] font-bold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 active:translate-y-px sm:w-auto"
          >
            서버 빌더에서 세부 설정하기
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* 상세 — 자세한 설명 보기 (기본 접힘) */}
      <div className="rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="inline-flex min-w-0 items-center gap-1.5 text-[12.5px] font-bold text-slate-900">
            <Cpu className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            포트 격리 · 버전 매트릭스 · AI 반복 비교 · RAM 배분표
          </h3>
          <DetailToggle
            testId="dual-detail-toggle"
            open={detailOpen}
            onToggle={() => setDetailOpen((v) => !v)}
          />
        </div>
        <CollapsePanel id="dual-detail-toggle-panel" open={detailOpen}>
          <ul className="mt-2 space-y-1.5 rounded-xl border border-hairline bg-slate-50/80 px-3 py-2.5 text-[11.5px] leading-relaxed text-slate-700">
            <li className={LI_CLASS}>
              <span className={LI_DOT_CLASS} aria-hidden="true" />
              <span>
                <strong className="font-semibold text-slate-900">Velocity 2서버 구조</strong> — 프론트
                Velocity(25565/TCP · Geyser-Velocity 19132/TCP+UDP) 뒤에 Paper lobby(127.0.0.1:25566 ·
                plugins/) 와 NeoForge mods(127.0.0.1:25567 · mods/) 가 붙습니다. 백엔드 25566/25567 은
                루프백 전용이라 바깥에 노출되지 않습니다.
              </span>
            </li>
            <li className={LI_CLASS}>
              <span className={LI_DOT_CLASS} aria-hidden="true" />
              <span>
                <strong className="font-semibold text-slate-900">버전 매트릭스</strong> —{' '}
                {NEOFORGE_TARGET_VERSION} = Geyser-NeoForge 직접 연결(브리지 없음) /{' '}
                {NEOFORGE_TARGET_VERSION} 미만(예: 1.21.1 · 1.20.4 · 1.20.1) = ViaProxy 3.5.1 +
                Geyser-ViaProxy 자동 추가(<code className="font-mono text-[10.5px]">viaproxy_bridge/</code> ·
                Geyser-ViaProxy 가 <code className="font-mono text-[10.5px]">127.0.0.1:25568</code> 로 연결).
              </span>
            </li>
            <li className={LI_CLASS}>
              <span className={LI_DOT_CLASS} aria-hidden="true" />
              <span>
                <strong className="font-semibold text-slate-900">RAM 배분표</strong> — 저사양 256M+3G+1.5G
                (4.75G) · 16GB 게임 병행 512M+4G+2G (6.5G) · 16GB 서버 전용 1G+6G+3G (10G) · 고사양
                1G+10G+4G (15G).{' '}
                <code className="font-mono text-[10.5px]">start_velocity_all.bat</code> 이 PC 사양을 읽어
                자동 선택하며, 위 ② 빠른 선택으로 직접 고정할 수도 있습니다.
              </span>
            </li>
            <li className={LI_CLASS}>
              <span className={LI_DOT_CLASS} aria-hidden="true" />
              <span>
                <strong className="font-semibold text-slate-900">AI 반복 비교(parity_score)</strong> —{' '}
                <code className="font-mono text-[10.5px]">parity_loop_neoforge.py</code> 가 모드 .jar 를{' '}
                <strong className="font-semibold">portable</strong> 과{' '}
                <strong className="font-semibold">manual_required</strong> 로 나눠 점수(0–100%)를 계산하고
                목표(기본 90%)까지 라운드를 돕니다. 결과는{' '}
                <code className="font-mono text-[10.5px]">PARITY_DIFF_REPORT.md</code>.
              </span>
            </li>
            <li className={LI_CLASS}>
              <span className={LI_DOT_CLASS} aria-hidden="true" />
              <span>
                <strong className="font-semibold text-slate-900">클라이언트 모드 한계</strong> — 클라이언트
                3D 렌더링 · 셰이더 · 커스텀 GUI · 코어믹스는 자동 변환하지 않고{' '}
                <code className="font-mono text-[10.5px]">manual_required</code> 로 표시합니다. 모드 서버는
                PC 모드 클라이언트가 필요합니다.
              </span>
            </li>
            <li className={LI_CLASS}>
              <span className={LI_DOT_CLASS} aria-hidden="true" />
              <span>
                <strong className="font-semibold text-slate-900">EULA · 비밀값</strong> —{' '}
                <code className="font-mono text-[10.5px]">eula.txt</code> 는{' '}
                <code className="font-mono text-[10.5px]">eula=false</code> 로 생성되어 자동 동의하지
                않습니다. <code className="font-mono text-[10.5px]">forwarding.secret</code> 은 첫 실행 때
                무작위로 생성됩니다.
              </span>
            </li>
            <li className={LI_CLASS}>
              <span className={LI_DOT_CLASS} aria-hidden="true" />
              <span>
                <strong className="font-semibold text-slate-900">수동 준비물</strong> — Velocity 4.4.1 ·
                Geyser-Velocity · Floodgate-Velocity · Paper 26.3 · NeoForge 26.3 · 양쪽{' '}
                <code className="font-mono text-[10.5px]">eula.txt</code> · Java 25+ · NeoForge modern
                forwarding.
              </span>
            </li>
          </ul>
        </CollapsePanel>
      </div>
    </section>
  );
}

function PortRow({
  port,
  proto,
  label,
  open = false,
}: {
  port: string;
  proto: string;
  label: string;
  open?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-xl border border-hairline bg-slate-50/70 px-3 py-2.5">
      <span
        className={`shrink-0 rounded-lg border px-2 py-1 font-mono text-[11px] font-bold tabular-nums ${
          open
            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
            : 'border-slate-200 bg-white text-slate-600'
        }`}
      >
        {port}
      </span>
      <span className="min-w-0">
        <span className="block text-[11px] font-bold text-slate-800">{proto}</span>
        <span className="block break-words text-[10.5px] leading-snug text-slate-600">{label}</span>
      </span>
    </div>
  );
}

export default DualServerTab;
