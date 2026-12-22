import { useState } from 'react';
import { Check, Copy, Download, RefreshCw, ShieldCheck, Smartphone, Monitor, Zap } from 'lucide-react';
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
}

type PreviewTab = 'properties' | 'geyser' | 'floodgate' | 'launcher' | 'optimization';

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
  onGoToOptimization,
}: ServerBuilderViewProps) {
  const [previewTab, setPreviewTab] = useState<PreviewTab>('properties');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyFailedKey, setCopyFailedKey] = useState<string | null>(null);

  const selectedPaper =
    catalog?.paperVersions.find((v) => v.version === config.mcVersion) || catalog?.paperVersions[0];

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

  return (
    <div className="space-y-8">
      {/* Compact Workspace Header */}
      <section className="flex flex-col gap-4 border-b border-slate-200 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-medium text-emerald-700">
            PC 자바 서버 · 모바일 베드락 통합 엔진 · 원클릭 설치 팩
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            컴퓨터 서버에 모바일 마크까지 바로 연결하기
          </h1>
          <p className="text-sm leading-relaxed text-slate-600">
            GeyserMC와 Floodgate, ViaVersion 최신 빌드를 자동으로 결합해 PC와 스마트폰(안드로이드·iOS) 유저가 하나의 월드에서 함께 플레이할 수 있는 실행 패키지를 생성합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onRefreshCatalog}
            disabled={catalogLoading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${catalogLoading ? 'animate-spin' : ''}`} />
            <span>공식 빌드 동기화</span>
          </button>
          <button
            type="button"
            onClick={() => onDownloadBundle(true)}
            disabled={isDownloading}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-600 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>플러그인 JAR 포함 풀 패키지</span>
          </button>
        </div>
      </section>

      {/* 다운로드 2종 차이 안내 — 상단 히어로 다운로드 버튼(서버 팩 다운로드 · 플러그인 JAR 포함 풀 패키지) 바로 아래 */}
      <DownloadModeGuide placement="hero" />

      {/* v12.3 GitHub Release 다운로드 안내 (ZIP·APK는 Release 자산으로만 배포) */}
      <ReleaseDownload />

      {/* 제품 화면 미리보기 — 브라우저 창 목업 + 실제 v12.2 화면 캡처 (PC 대시보드 UI는 v12.3과 동일) */}
      <ProductPreview />

      {/* Live Official Component Summary Row (Flat hairline grid, tabular-nums, zero pills) */}
      <section className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-4">
        <div className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>코어 엔진</span>
            <span className="font-mono tabular-nums text-slate-700">
              Java {selectedPaper?.recommendedJava ?? 21}+
            </span>
          </div>
          <p className="mt-1.5 font-display text-base font-semibold text-slate-900">
            PaperMC {selectedPaper?.version ?? config.mcVersion}
          </p>
          <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500">
            Build #{selectedPaper?.latestBuild ?? '—'} · 공식 안정화
          </p>
        </div>

        <div className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>모바일 브리지</span>
            <span className="font-mono tabular-nums text-emerald-700">UDP {config.bedrockPort}</span>
          </div>
          <p className="mt-1.5 font-display text-base font-semibold text-slate-900">
            GeyserMC {catalog?.geyser.version ?? '2.12.2'}
          </p>
          <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500">
            Build #{catalog?.geyser.build ?? '—'} · 실시간 패킷 변환
          </p>
        </div>

        <div className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>모바일 계정 통합</span>
            <span className="font-mono tabular-nums text-slate-700">
              {config.authMode === 'floodgate' ? `접두사 "${config.bedrockPrefix}"` : '오프라인'}
            </span>
          </div>
          <p className="mt-1.5 font-display text-base font-semibold text-slate-900">
            {config.authMode === 'floodgate'
              ? `Floodgate ${catalog?.floodgate.version ?? '2.2.5'}`
              : 'Offline 통합 모드'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {config.authMode === 'floodgate' ? 'Xbox 로그인만으로 접속 가능' : '정품/반정품 공용 접속'}
          </p>
        </div>

        <div className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>버전 호환 · 포트</span>
            <span className="font-mono tabular-nums text-slate-700">TCP {config.javaPort}</span>
          </div>
          <p className="mt-1.5 font-display text-base font-semibold text-slate-900">
            {config.includeViaVersion ? `ViaVersion ${catalog?.viaversion.version ?? ''}` : '단일 버전 모드'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {config.includeViaVersion ? '모바일 자동 업데이트 버전 대응' : '서버 동일 버전만 접속'}
          </p>
        </div>
      </section>

      {/* Main 2-Column Builder + Live Code Inspector */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* Left Configuration Column */}
        <div className="space-y-6 lg:col-span-7">
          {/* 1. Core & Basic Identity */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  1. 서버 기본 설정 및 마인크래프트 버전
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  PC 자바 에디션과 모바일 베드락 에디션 모두에 표시되는 이름과 포트를 설정합니다.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="serverName" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  서버 이름 (모바일 서버 목록 표시)
                </label>
                <input
                  id="serverName"
                  type="text"
                  value={config.serverName}
                  onChange={(e) => onChange((prev) => ({ ...prev, serverName: e.target.value }))}
                  aria-invalid={nameProfanity.blocked}
                  aria-describedby={nameProfanity.blocked ? 'serverNameWarning' : undefined}
                  className={`w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 ${
                    nameProfanity.blocked
                      ? 'border-red-500 focus:border-red-600 focus:ring-red-600/20'
                      : 'border-slate-300 focus:border-emerald-600 focus:ring-emerald-600/20'
                  }`}
                />
                {nameProfanity.blocked && (
                  <p id="serverNameWarning" role="alert" className="mt-1.5 text-xs font-semibold leading-relaxed text-red-600">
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
                <label htmlFor="mcVersion" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  서버 마인크래프트 버전 (PaperMC)
                </label>
                <select
                  id="mcVersion"
                  value={config.mcVersion}
                  onChange={(e) => onChange((prev) => ({ ...prev, mcVersion: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                >
                  {(catalog?.paperVersions ?? []).map((pv) => (
                    <option key={pv.version} value={pv.version}>
                      Paper {pv.version} (Build #{pv.latestBuild})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="motd" className="block text-xs font-semibold text-slate-700 mb-1.5">
                서버 소개 문구 (MOTD)
              </label>
              <input
                id="motd"
                type="text"
                value={config.motd}
                onChange={(e) => onChange((prev) => ({ ...prev, motd: e.target.value }))}
                aria-invalid={motdProfanity.blocked}
                aria-describedby={motdProfanity.blocked ? 'motdWarning' : undefined}
                className={`w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 ${
                  motdProfanity.blocked
                    ? 'border-red-500 focus:border-red-600 focus:ring-red-600/20'
                    : 'border-slate-300 focus:border-emerald-600 focus:ring-emerald-600/20'
                }`}
              />
              {motdProfanity.blocked && (
                <p id="motdWarning" role="alert" className="mt-1.5 text-xs font-semibold leading-relaxed text-red-600">
                  ⚠ {PROFANITY_BLOCK_MESSAGE}
                  {motdProfanity.matches.length > 0 && (
                    <span className="ml-1 font-normal text-red-500">
                      (감지: {formatProfanityMatches(motdProfanity.matches)})
                    </span>
                  )}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <label htmlFor="javaPort" className="block text-xs font-semibold text-slate-700 mb-1.5">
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
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="bedrockPort" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  모바일 포트 (UDP)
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
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="gamemode" className="block text-xs font-semibold text-slate-700 mb-1.5">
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
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                >
                  <option value="survival">서바이벌</option>
                  <option value="creative">크리에이티브</option>
                  <option value="adventure">어드벤처</option>
                </select>
              </div>

              <div>
                <label htmlFor="difficulty" className="block text-xs font-semibold text-slate-700 mb-1.5">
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
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                >
                  <option value="peaceful">평화로움</option>
                  <option value="easy">쉬움</option>
                  <option value="normal">보통</option>
                  <option value="hard">어려움</option>
                </select>
              </div>
            </div>
          </div>

          {/* 2. Authentication & Mobile Account Mode */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                2. 모바일 유저 인증 및 닉네임 충돌 방지
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                모바일 유저가 PC 마인크래프트 정품 계정 없이도 바로 들어오게 하려면 Floodgate 모드를 사용하세요.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => onChange((prev) => ({ ...prev, authMode: 'floodgate' }))}
                className={`text-left rounded-lg border p-4 transition-colors cursor-pointer ${
                  config.authMode === 'floodgate'
                    ? 'border-emerald-600 bg-emerald-50/50'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900">Floodgate 통합 인증 (권장)</span>
                  <ShieldCheck
                    className={`h-4 w-4 ${
                      config.authMode === 'floodgate' ? 'text-emerald-600' : 'text-slate-400'
                    }`}
                  />
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  PC 유저는 정품 보안(online-mode)을 유지하고, 모바일 유저는 Xbox/MS 계정만으로 추가 로그인 없이 즉시 접속합니다.
                </p>
              </button>

              <button
                type="button"
                onClick={() => onChange((prev) => ({ ...prev, authMode: 'offline' }))}
                className={`text-left rounded-lg border p-4 transition-colors cursor-pointer ${
                  config.authMode === 'offline'
                    ? 'border-emerald-600 bg-emerald-50/50'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900">오프라인 / 반정품 공용 모드</span>
                  <Monitor
                    className={`h-4 w-4 ${
                      config.authMode === 'offline' ? 'text-emerald-600' : 'text-slate-400'
                    }`}
                  />
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  online-mode=false로 열어 비정품·반정품 테스트 유저와 모바일 유저를 모두 받습니다. (SkinsRestorer 함께 사용 권장)
                </p>
              </button>
            </div>

            {config.authMode === 'floodgate' && (
              <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
                <div>
                  <label htmlFor="bedrockPrefix" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    모바일 유저 닉네임 접두사 (충돌 방지)
                  </label>
                  <select
                    id="bedrockPrefix"
                    value={config.bedrockPrefix}
                    onChange={(e) => onChange((prev) => ({ ...prev, bedrockPrefix: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                  >
                    <option value=".">. (점 — 가장 깔끔한 표준, 예: .Steve)</option>
                    <option value="BE_">BE_ (예: BE_Steve)</option>
                    <option value="*">* (별표, 예: *Steve)</option>
                    <option value="">사용 안 함 (PC 유저와 닉네임 중복 주의)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="showCooldown" className="block text-xs font-semibold text-slate-700 mb-1.5">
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
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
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
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  3. 크로스플레이 업그레이드 모듈 및 메모리 설정
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  단순 Geyser 설치를 넘어 모바일 버전 불일치·스킨 누락·청크 랙을 해결하는 확장 플러그인을 조합합니다.
                </p>
              </div>
              <Smartphone className="h-5 w-5 text-slate-400 shrink-0" />
            </div>

            <div className="divide-y divide-slate-100 border-y border-slate-100">
              <label className="flex items-start justify-between gap-4 py-3 cursor-pointer">
                <div>
                  <div className="text-sm font-medium text-slate-900">
                    ViaVersion + ViaBackwards <span className="text-xs text-slate-500 font-normal">· 모바일 자동 업데이트 버전 차이 해결</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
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
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                />
              </label>

              <label className="flex items-start justify-between gap-4 py-3 cursor-pointer">
                <div>
                  <div className="text-sm font-medium text-slate-900">
                    SkinsRestorer <span className="text-xs text-slate-500 font-normal">· PC-모바일 간 스킨 정상 표시</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    오프라인 모드나 크로스플레이 환경에서 스킨이 기본 스티브로 보이는 문제를 방지합니다.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={config.includeSkinsRestorer}
                  onChange={(e) =>
                    onChange((prev) => ({ ...prev, includeSkinsRestorer: e.target.checked }))
                  }
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                />
              </label>

              <label className="flex items-start justify-between gap-4 py-3 cursor-pointer">
                <div>
                  <div className="text-sm font-medium text-slate-900">
                    네더 천장 위 건축 + 모바일 랙 킥 방지 <span className="text-xs text-slate-500 font-normal">· 게임성 보정</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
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
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                />
              </label>

              <label className="flex items-start justify-between gap-4 py-3 cursor-pointer">
                <div>
                  <div className="text-sm font-medium text-slate-900">
                    Chunky + spark 성능 최적화팩 <span className="text-xs text-slate-500 font-normal">· 월드 사전 생성 및 랙 분석</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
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
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-3">
              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1.5">
                  <span>할당 RAM 메모리</span>
                  <span className="font-mono tabular-nums text-emerald-700">{config.ramGb} GB</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={16}
                  step={1}
                  value={config.ramGb}
                  onChange={(e) => onChange((prev) => ({ ...prev, ramGb: Number(e.target.value) }))}
                  className="w-full accent-emerald-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1.5">
                  <span>최대 동시 접속</span>
                  <span className="font-mono tabular-nums text-slate-900">{config.maxPlayers}명</span>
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
                  className="w-full accent-emerald-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1.5">
                  <span>시야 거리 (청크)</span>
                  <span className="font-mono tabular-nums text-slate-900">{config.viewDistance}</span>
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
                  className="w-full accent-emerald-600"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Live Preview & Export Column */}
        <div className="space-y-5 lg:col-span-5 lg:sticky lg:top-24">
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 bg-slate-50">
              <div className="flex items-center gap-1 overflow-x-auto">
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
                    onClick={() => setPreviewTab(tab.id)}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      previewTab === tab.id
                        ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleCopyPreview}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedKey === previewTab ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span>복사됨</span>
                  </>
                ) : copyFailedKey === previewTab ? (
                  <>
                    <Copy className="h-3.5 w-3.5 text-red-500" />
                    <span className="text-red-600">복사 실패</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>복사</span>
                  </>
                )}
              </button>
            </div>

            <pre className="max-h-[420px] overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
              <code>{previewContent}</code>
            </pre>

            <div className="border-t border-slate-200 bg-white p-5 space-y-4">
              <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.acceptEula}
                  onChange={(e) => onChange((prev) => ({ ...prev, acceptEula: e.target.checked }))}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                />
                <span>
                  Minecraft EULA(최종 사용자 라이선스 계약)에 동의하며 <code className="font-mono text-slate-800">eula=true</code>로 패키지를 생성합니다.
                </span>
              </label>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => onDownloadBundle(false)}
                  disabled={isDownloading}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  <Download className="h-4 w-4 shrink-0" />
                  <span>빠른 설치 팩 (.zip)</span>
                </button>
                <button
                  type="button"
                  onClick={onGoToNetwork}
                  className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  포트 · 공유기 설정 보기
                </button>
              </div>
              {/* 빠른 설치 팩 버튼 바로 아래 — 다운로드 2종 차이 안내 */}
              <DownloadModeGuide placement="builder" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
