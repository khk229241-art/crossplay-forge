import { useEffect, useRef, useState } from 'react';
import { ExternalLink, ShieldAlert, CheckCircle2, X } from 'lucide-react';
import { TopBar } from './components/TopBar';
import { ScrollProgressBar } from './components/ScrollProgressBar';
import { ServerBuilderView } from './components/ServerBuilderView';
import { DualServerTab } from './components/DualServerTab';
import { EngineChoiceProvider } from './components/engineStore';
import { ServerUpgraderView } from './components/ServerUpgraderView';
import { NetworkGuideView } from './components/NetworkGuideView';
import { MobileInviteView } from './components/MobileInviteView';
import { LiveDiagnosticsView } from './components/LiveDiagnosticsView';
import { OptimizationGuideView } from './components/OptimizationGuideView';
import { AiModConverterView } from './components/AiModConverterView';
import { AiControlCenterTab } from './components/AiControlCenterTab';
import { AiControlProvider } from './components/aiControlStore';
import { OracleCloudView } from './components/OracleCloudView';
import {
  requestAdaptiveApply,
  requestAdaptivePreview,
  requestAdaptiveRollback,
} from './utils/adaptiveBridge';
import { DownloadFlowModal } from './components/DownloadFlowModal';
import { HelpMenuDrawer } from './components/HelpMenuDrawer';
import type { CatalogPayload, OptimizationPreset, ServerConfig, WorkspaceTab } from './types/server';
import { createDefaultConfig } from './utils/configGenerator';
import { FALLBACK_CATALOG, fetchBrowserCatalog } from './utils/defaultCatalog';
import { isValidMcVersionInput } from './utils/mcVersion';
import { buildClientBundleZip, type BundleRequestPayload } from './utils/bundleBuilder';
import { PRESET_CATALOG } from './utils/optimizationGenerator';
import { PC_ALLINONE_ZIP_URL, RELEASE_TAG, RELEASE_URL } from './utils/releaseInfo';
import {
  detectProfanityInBundleFields,
  formatProfanityMatches,
  PROFANITY_BLOCK_MESSAGE,
} from './utils/profanityFilter';

const STORAGE_KEY = 'crossplay_forge_config_v1';

/** EULA 미동의 상태에서 ZIP 다운로드를 시도했을 때 보여 주는 공통 안내 (서버 빌더 체크박스로 유도) */
const EULA_REQUIRED_NOTICE =
  'Minecraft EULA(https://aka.ms/MinecraftEULA)에 동의해야 서버 팩을 만들 수 있어요. 서버 빌더의 "Minecraft EULA 동의" 체크박스를 먼저 켜 주세요.';

function downloadBlobFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // 모바일 브라우저에서 다운로드가 시작될 시간을 준 뒤 Blob URL 정리
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function triggerReleaseZipDownload() {
  const a = document.createElement('a');
  a.href = PC_ALLINONE_ZIP_URL;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('builder');
  const [config, setConfig] = useState<ServerConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<ServerConfig>;
        // Minecraft EULA 동의는 저장해 두지 않고, 페이지를 열 때마다 체크박스로 명시적으로 새로 받는다.
        return { ...createDefaultConfig(), ...parsed, acceptEula: false };
      }
    } catch {
      // ignore storage errors
    }
    return createDefaultConfig();
  });

  // 초기 렌더부터 드롭다운이 비지 않도록 내장 표준 카탈로그로 시작한다.
  // (정적 GitHub Pages에서는 아래 fetchCatalog 가 공식 API 실시간 목록으로 갱신한다)
  const [catalog, setCatalog] = useState<CatalogPayload | null>(FALLBACK_CATALOG);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [noticeTone, setNoticeTone] = useState<'success' | 'error'>('success');
  // 화면 최상단 고정 EULA 미동의 경고 배너 — 스크롤 위치와 관계없이 뷰포트 상단에 항상 보인다.
  const [eulaAlertOpen, setEulaAlertOpen] = useState(false);
  const eulaHighlightTimer = useRef<number | null>(null);
  // 다운로드 2단계 안내 모달 — 상단 '서버 팩 다운로드' · 빌더 '빠른 설치 팩 (.zip)' 클릭 시(비속어 검사 통과 후) 열린다.
  const [downloadFlowOpen, setDownloadFlowOpen] = useState(false);
  // ☰ 전체 도움말·문제 해결 메뉴 (28개 미세 주제 + 실시간 검색)
  const [helpMenuOpen, setHelpMenuOpen] = useState(false);
  const [customOverrides, setCustomOverrides] = useState<{
    properties?: string;
    geyser?: string;
    floodgate?: string;
  }>({});

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // ignore
    }
  }, [config]);

  // Minecraft EULA 동의(autoDismiss)되는 순간 최상단 경고 배너를 즉시 닫는다.
  useEffect(() => {
    if (config.acceptEula) setEulaAlertOpen(false);
  }, [config.acceptEula]);

  const scrollToEulaConsent = () => {
    setActiveTab('builder');
    window.setTimeout(() => {
      const checkbox = document.getElementById('acceptEula') as HTMLInputElement | null;
      const block = document.querySelector('[data-testid="eula-consent-block"]') as HTMLElement | null;
      (block ?? checkbox)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      if (block) {
        // 체크박스 블록을 잠깐 강조해 어디를 눌러야 하는지 바로 보이게 한다.
        // 연속 클릭 시 이전 해제 타이머가 새 강조를 지우지 않도록 반드시 취소한다.
        if (eulaHighlightTimer.current !== null) {
          window.clearTimeout(eulaHighlightTimer.current);
          eulaHighlightTimer.current = null;
        }
        block.style.transition = 'box-shadow 250ms ease, border-color 250ms ease';
        block.style.boxShadow = '0 0 0 4px rgba(217, 119, 6, 0.9), 0 0 0 9px rgba(254, 243, 199, 0.85)';
        block.style.borderColor = '#d97706';
        eulaHighlightTimer.current = window.setTimeout(() => {
          block.style.boxShadow = '';
          block.style.borderColor = '';
          eulaHighlightTimer.current = null;
        }, 2400);
      }
      checkbox?.focus({ preventScroll: true });
    }, 100);
  };

  const applyCatalog = (data: CatalogPayload) => {
    setCatalog(data);
    setConfig((prev) => {
      // 직접 입력 버전(예: 1.21.2 · 1.7.10)은 공식 목록에 없어도 그대로 유지한다.
      // (잘못된 형식이거나 빈 값일 때만 첫 번째 버전으로 되돌린다)
      if (isValidMcVersionInput(prev.mcVersion)) return prev;
      if (data.paperVersions.length > 0) {
        return { ...prev, mcVersion: data.paperVersions[0].version };
      }
      return prev;
    });
  };

  /**
   * 카탈로그 로딩 순서
   * 1) 같은 도메인의 백엔드 `/api/catalog` (로컬 서버·PC 패키지 호환)
   * 2) GitHub Pages 정적 배포: 브라우저에서 PaperMC Fill v3 / GeyserMC / Modrinth 공식 API 직접 호출
   * 3) 그것도 실패하면 내장 표준 카탈로그
   */
  const fetchCatalog = async () => {
    setCatalogLoading(true);
    try {
      let backendCatalog: CatalogPayload | null = null;
      // GitHub Pages(*.github.io)는 정적 호스팅이라 /api/catalog 백엔드가 없다.
      // 여기서 요청하면 브라우저 콘솔에 404 오류만 남으므로 아예 건너뛰고 브라우저 직접 호출로 간다.
      const isStaticPagesHost = /\.github\.io$/i.test(window.location.hostname);
      if (!isStaticPagesHost) {
        try {
          const res = await fetch('/api/catalog', { headers: { Accept: 'application/json' } });
          const contentType = res.headers.get('content-type') || '';
          if (res.ok && contentType.includes('json')) {
            const data = (await res.json()) as CatalogPayload;
            if (Array.isArray(data.paperVersions) && data.paperVersions.length > 0) {
              backendCatalog = data;
            }
          }
        } catch {
          // 정적 호스팅: /api/catalog 백엔드 없음 → 아래 브라우저 직접 호출로 진행
        }
      }

      if (backendCatalog) {
        applyCatalog(backendCatalog);
        return;
      }

      const liveCatalog = await fetchBrowserCatalog();
      if (liveCatalog && liveCatalog.paperVersions.length > 0) {
        applyCatalog(liveCatalog);
        return;
      }

      applyCatalog(FALLBACK_CATALOG);
    } finally {
      setCatalogLoading(false);
    }
  };

  useEffect(() => {
    fetchCatalog();
  }, []);

  const showNotice = (msg: string, tone: 'success' | 'error' = 'success') => {
    setNoticeTone(tone);
    setNoticeMessage(msg);
    setTimeout(() => {
      setNoticeMessage((current) => (current === msg ? null : current));
    }, tone === 'error' ? 6500 : 4500);
  };

  const handleDownloadBundle = async (
    includeJarsOverride?: boolean,
    opts?: {
      configOverride?: ServerConfig;
      customOverridesOverride?: { properties?: string; geyser?: string; floodgate?: string };
      successNotice?: string;
    }
  ): Promise<boolean> => {
    const effectiveConfig = opts?.configOverride ?? config;
    const effectiveOverrides = opts?.customOverridesOverride ?? customOverrides;

    // Mojang EULA 명시적 동의 가드 — 체크박스에 동의하지 않으면 ZIP 을 생성하지 않는다.
    // (eula=true 를 미리 켜 둔 채 패키지를 만들지 않도록 모든 다운로드 경로의 단일 관문)
    if (!effectiveConfig.acceptEula) {
      setEulaAlertOpen(true);
      showNotice(EULA_REQUIRED_NOTICE, 'error');
      return false;
    }

    // 비속어·은어·가족 지칭/패드립 필터 (강제 차단) — 서버 이름·MOTD·링크 이름(공개 주소) 및 업그레이드 override 포함
    const profanity = detectProfanityInBundleFields({
      serverName: effectiveConfig.serverName,
      motd: effectiveConfig.motd,
      publicHost: effectiveConfig.publicHost,
      linkName: (effectiveConfig as { linkName?: string }).linkName,
      customServerProperties: effectiveOverrides.properties,
      customGeyserConfig: effectiveOverrides.geyser,
    });
    if (profanity.blocked) {
      showNotice(
        `${PROFANITY_BLOCK_MESSAGE} (감지: ${formatProfanityMatches(profanity.matches)})`,
        'error'
      );
      return false;
    }

    setIsDownloading(true);
    const includeJars = includeJarsOverride ?? effectiveConfig.includeJars;
    const slug = (effectiveConfig.serverName || 'crossplay-server').replace(/[^a-zA-Z0-9가-힣_-]/g, '-');
    const zipFileName = `${slug}-crossplay-pack.zip`;
    const payload: BundleRequestPayload = {
      ...effectiveConfig,
      includeJars,
      customServerProperties: effectiveOverrides.properties,
      customGeyserConfig: effectiveOverrides.geyser,
      customFloodgateConfig: effectiveOverrides.floodgate,
    };

    try {
      // 1) 백엔드가 있으면(로컬 서버·PC 패키지) 기존처럼 /api/build-bundle 사용
      let backendServed = false;
      try {
        const res = await fetch('/api/build-bundle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const contentType = res.headers.get('content-type') || '';
        if (res.status === 400 && contentType.includes('json')) {
          const errData = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
          if (errData?.code === 'PROFANITY_BLOCKED' || errData?.message) {
            showNotice(errData.message || PROFANITY_BLOCK_MESSAGE, 'error');
            return false;
          }
        }
        if (res.ok && !contentType.includes('text/html')) {
          const blob = await res.blob();
          if (blob.size > 0) {
            downloadBlobFile(blob, zipFileName);
            backendServed = true;
          }
        }
      } catch {
        // 정적 호스팅(GitHub Pages): /api/build-bundle 없음 → 아래 브라우저 생성/Release 다운로드로 진행
      }

      if (backendServed) {
        showNotice(
          opts?.successNotice ||
            (includeJars
              ? 'GeyserMC·Floodgate·ViaVersion JAR이 포함된 풀 패키지가 다운로드되었습니다.'
              : '서버 설정 및 자동 설치 런처(.zip)가 다운로드되었습니다. 압축을 풀고 start-server.bat을 실행하세요.')
        );
        return true;
      }

      // 2) 정적 GitHub Pages — 플러그인 JAR 포함 풀 패키지는 공개 Release ZIP 으로 직접 연결
      if (includeJars) {
        triggerReleaseZipDownload();
        showNotice(
          `플러그인 JAR 포함 풀 패키지는 GitHub Release ${RELEASE_TAG}의 PaperMC_PC_AllInOne_v12.5.zip으로 다운로드됩니다. 서버 이름·포트 등 현재 설정을 반영한 설정 팩은 '빠른 설치 팩 (.zip)'을 눌러 주세요.`
        );
        return true;
      }

      // 3) 정적 GitHub Pages — 현재 폼 설정으로 브라우저에서 실제 ZIP 생성 (JSZip)
      const blob = await buildClientBundleZip(payload, catalog ?? FALLBACK_CATALOG);
      downloadBlobFile(blob, zipFileName);
      showNotice(
        opts?.successNotice ||
          '현재 설정으로 서버 설정 및 자동 설치 런처(.zip)를 생성해 다운로드했습니다. 압축을 풀고 start-server.bat을 실행하세요.'
      );
      return true;
    } catch (err) {
      if (err instanceof Error && err.message === PROFANITY_BLOCK_MESSAGE) {
        showNotice(PROFANITY_BLOCK_MESSAGE, 'error');
      } else {
        showNotice(
          '패키지를 생성하지 못했습니다. 잠시 후 다시 시도하거나 GitHub Release에서 PC 통합 패키지(PaperMC_PC_AllInOne_v12.5.zip)를 내려받아 주세요.',
          'error'
        );
      }
      return false;
    } finally {
      setIsDownloading(false);
    }
  };

  /**
   * 상단 '서버 팩 다운로드' · 빌더 '빠른 설치 팩 (.zip)' 클릭 진입점.
   * 먼저 비속어 검사를 통과해야만 다운로드 2단계 안내 모달을 연다(비속어면 기존 빨간 오류 배너로 즉시 차단).
   */
  const handleRequestQuickDownload = () => {
    // EULA 미동의 시 모달을 열지 않고 빌더의 체크박스로 안내한다.
    if (!config.acceptEula) {
      setEulaAlertOpen(true);
      showNotice(EULA_REQUIRED_NOTICE, 'error');
      scrollToEulaConsent();
      return;
    }
    const profanity = detectProfanityInBundleFields({
      serverName: config.serverName,
      motd: config.motd,
      publicHost: config.publicHost,
      linkName: (config as { linkName?: string }).linkName,
      customServerProperties: customOverrides.properties,
      customGeyserConfig: customOverrides.geyser,
    });
    if (profanity.blocked) {
      showNotice(
        `${PROFANITY_BLOCK_MESSAGE} (감지: ${formatProfanityMatches(profanity.matches)})`,
        'error'
      );
      return;
    }
    setDownloadFlowOpen(true);
  };

  const handleApplyUpgradeToBuilder = (
    patch: Partial<ServerConfig>,
    upgradedProperties?: string,
    upgradedGeyser?: string,
    upgradedFloodgate?: string
  ) => {
    const nextConfig: ServerConfig = { ...config, ...patch };
    const nextOverrides = {
      properties: upgradedProperties,
      geyser: upgradedGeyser,
      floodgate: upgradedFloodgate,
    };
    setConfig((prev) => ({ ...prev, ...patch }));
    setCustomOverrides(nextOverrides);
    setActiveTab('builder');
    // R1: 버튼 라벨('업그레이드 패치 적용 및 ZIP 받기')대로, 업그레이드 override 가 반영된
    // ZIP 을 상태 갱신 직후 즉시 생성·다운로드한다 (state 반영을 기다리지 않도록 override 전달).
    void handleDownloadBundle(false, {
      configOverride: nextConfig,
      customOverridesOverride: nextOverrides,
      successNotice:
        '기존 서버 설정이 크로스플레이 최신 규격으로 업그레이드되어 빌더에 적용되었고, 업그레이드 패치가 반영된 ZIP 을 다운로드했습니다.',
    });
  };

  const handleApplyOptimizationPreset = (
    preset: OptimizationPreset,
    compressionLevel: number,
    viewDist: number,
    simDist: number
  ) => {
    setConfig((prev) => ({
      ...prev,
      optimizationPreset: preset,
      compressionLevel,
      viewDistance: viewDist,
      simulationDistance: simDist,
    }));
    showNotice(`'${PRESET_CATALOG[preset].title}' 최적화 설정이 서버 빌더에 적용되었습니다.`);
  };

  return (
    <AiControlProvider>
    <EngineChoiceProvider>
    <div className="relative flex min-h-screen flex-col text-slate-900">
      {/* 은은한 상단 광원 레이어 — 콘텐츠 뒤에만 깔린다 */}
      <div aria-hidden="true" className="cf-backdrop pointer-events-none fixed inset-0 -z-10" />
      <ScrollProgressBar />

      {/* 🔔 EULA 미동의 최상단 고정 경고 — 어느 스크롤 위치에서도 뷰포트 맨 위에 바로 보인다. */}
      {eulaAlertOpen && !config.acceptEula && (
        <div
          role="alert"
          aria-live="assertive"
          aria-atomic="true"
          data-testid="eula-top-alert"
          className="fixed top-2 left-1/2 z-50 w-[min(96vw,680px)] -translate-x-1/2 rounded-2xl border-2 border-red-500 bg-amber-50 px-3.5 py-3 text-amber-950 shadow-[0_18px_45px_rgba(153,27,27,0.45)] ring-2 ring-red-600/30 sm:px-5 [@media(max-height:500px)]:top-1 [@media(max-height:500px)]:rounded-xl [@media(max-height:500px)]:px-3 [@media(max-height:500px)]:py-2"
        >
          <div className="flex items-start gap-3 [@media(max-height:500px)]:gap-2">
            <ShieldAlert
              className="mt-0.5 h-6 w-6 shrink-0 text-red-600 [@media(max-height:500px)]:h-5 [@media(max-height:500px)]:w-5"
              aria-hidden="true"
            />
            <p className="min-w-0 flex-1 break-keep text-[13px] font-bold leading-relaxed text-red-950 sm:text-sm [@media(max-height:500px)]:text-[12px] [@media(max-height:500px)]:leading-snug">
              {'Minecraft EULA('}
              <a
                href="https://aka.ms/MinecraftEULA"
                target="_blank"
                rel="noopener noreferrer"
                className="inline whitespace-nowrap font-extrabold text-red-700 underline decoration-red-500 decoration-2 underline-offset-2 hover:text-red-800"
              >
                https://aka.ms/MinecraftEULA
                <ExternalLink className="ml-0.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />
              </a>
              {')에 동의해야 서버 팩을 만들 수 있어요. 서버 빌더의 "Minecraft EULA 동의" 체크박스를 먼저 켜 주세요.'}
            </p>
            <button
              type="button"
              onClick={() => setEulaAlertOpen(false)}
              aria-label="EULA 안내 닫기"
              data-testid="eula-top-alert-close"
              className="-mr-1 -mt-1 inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-red-700 transition-colors hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 [@media(max-height:500px)]:-my-1.5"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 pl-9 [@media(max-height:500px)]:mt-1 [@media(max-height:500px)]:pl-7">
            <button
              type="button"
              onClick={() => setConfig((prev) => ({ ...prev, acceptEula: true }))}
              data-testid="eula-top-alert-agree"
              className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-red-600 px-4 text-[13px] font-bold text-white shadow-sm transition-colors hover:bg-red-700 active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              EULA에 동의
            </button>
            <button
              type="button"
              onClick={scrollToEulaConsent}
              data-testid="eula-top-alert-goto"
              className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl border-2 border-red-300 bg-white px-4 text-[13px] font-bold text-red-800 transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
            >
              동의 체크로 이동
            </button>
          </div>
        </div>
      )}

      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onDownloadClick={handleRequestQuickDownload}
        onHelpClick={() => setHelpMenuOpen(true)}
        isDownloading={isDownloading}
      />

      {noticeMessage && (
        <div
          role="status"
          aria-live="polite"
          data-notice-tone={noticeTone}
          className={`border-b px-4 py-3 text-xs font-medium backdrop-blur-sm sm:px-6 ${
            noticeTone === 'error'
              ? 'border-red-200/80 bg-red-50/90 text-red-900'
              : 'border-emerald-200/80 bg-emerald-50/90 text-emerald-900'
          }`}
        >
          <div className="mx-auto flex max-w-[1320px] items-start justify-center gap-2 text-center leading-relaxed sm:items-center">
            {noticeTone === 'error' ? (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600 sm:mt-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 sm:mt-0" aria-hidden="true" />
            )}
            <span className="min-w-0 break-words">{noticeMessage}</span>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-7 sm:px-6 sm:py-10">
        {activeTab === 'builder' && (
          <ServerBuilderView
            config={config}
            customOverrides={customOverrides}
            onChange={(updater) => {
              setCustomOverrides({});
              setConfig(updater);
            }}
            catalog={catalog}
            catalogLoading={catalogLoading}
            onRefreshCatalog={fetchCatalog}
            onDownloadBundle={(includeJarsOverride?: boolean) => {
              // '빠른 설치 팩 (.zip)' 은 2단계 안내 모달로, '플러그인 JAR 포함 풀 패키지' 는 기존처럼 바로 다운로드
              if (includeJarsOverride) {
                void handleDownloadBundle(true);
              } else {
                handleRequestQuickDownload();
              }
            }}
            isDownloading={isDownloading}
            onGoToNetwork={() => setActiveTab('network')}
            onGoToOptimization={() => setActiveTab('optimization')}
            onGoToOracle={() => setActiveTab('oracle')}
          />
        )}

        {activeTab === 'mods-plugins' && (
          <DualServerTab
            config={config}
            onChange={(updater) => {
              setCustomOverrides({});
              setConfig(updater);
            }}
            catalog={catalog}
            catalogLoading={catalogLoading}
            onRefreshCatalog={fetchCatalog}
            onGoToBuilder={() => setActiveTab('builder')}
          />
        )}

        {activeTab === 'upgrader' && (
          <ServerUpgraderView onApplyUpgradeToBuilder={handleApplyUpgradeToBuilder} />
        )}

        {activeTab === 'optimization' && (
          <OptimizationGuideView
            config={config}
            onApplyPresetToConfig={handleApplyOptimizationPreset}
            onGoToBuilder={() => setActiveTab('builder')}
          />
        )}

        {activeTab === 'network' && (
          <NetworkGuideView
            config={config}
            onChange={setConfig}
            onGoToDiagnostics={() => setActiveTab('diagnostics')}
          />
        )}

        {activeTab === 'invite' && <MobileInviteView config={config} onChange={setConfig} />}

        {activeTab === 'diagnostics' && <LiveDiagnosticsView config={config} />}

        {activeTab === 'ai-converter' && <AiModConverterView />}

        {activeTab === 'ai-control' && (
          <AiControlCenterTab
            config={config}
            onRequestPreview={requestAdaptivePreview}
            onRequestApply={requestAdaptiveApply}
            onRequestRollback={requestAdaptiveRollback}
          />
        )}

        {activeTab === 'oracle' && <OracleCloudView />}
      </main>

      <footer className="border-t border-hairline bg-white/60 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1320px] flex-col gap-2.5 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            CrossPlay Forge {RELEASE_TAG} · PaperMC · GeyserMC · Floodgate · ViaVersion 통합 빌더
          </span>
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <a
              href={RELEASE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1 font-semibold text-emerald-700 transition-colors hover:text-emerald-800 hover:underline sm:min-h-0"
            >
              GitHub Release {RELEASE_TAG} 다운로드
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-slate-300" aria-hidden="true" />
              최종 동기화: {catalog?.source === 'live' ? '공식 API 실시간 연결' : catalog?.source === 'cached' ? '공식 API 캐시' : '내장 표준 카탈로그'}
            </span>
          </span>
        </div>
      </footer>

      <DownloadFlowModal
        open={downloadFlowOpen}
        onClose={() => setDownloadFlowOpen(false)}
        config={config}
        isDownloading={isDownloading}
        onDownloadCustomZip={() => handleDownloadBundle(false)}
      />

      <HelpMenuDrawer open={helpMenuOpen} onClose={() => setHelpMenuOpen(false)} />
    </div>
    </EngineChoiceProvider>
    </AiControlProvider>
  );
}
