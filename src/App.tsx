import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { TopBar } from './components/TopBar';
import { ScrollProgressBar } from './components/ScrollProgressBar';
import { ServerBuilderView } from './components/ServerBuilderView';
import { ServerUpgraderView } from './components/ServerUpgraderView';
import { NetworkGuideView } from './components/NetworkGuideView';
import { MobileInviteView } from './components/MobileInviteView';
import { LiveDiagnosticsView } from './components/LiveDiagnosticsView';
import { OptimizationGuideView } from './components/OptimizationGuideView';
import type { CatalogPayload, OptimizationPreset, ServerConfig, WorkspaceTab } from './types/server';
import { createDefaultConfig } from './utils/configGenerator';
import { PRESET_CATALOG } from './utils/optimizationGenerator';
import { RELEASE_TAG, RELEASE_URL } from './utils/releaseInfo';

const STORAGE_KEY = 'crossplay_forge_config_v1';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('builder');
  const [config, setConfig] = useState<ServerConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        return { ...createDefaultConfig(), ...JSON.parse(saved) };
      }
    } catch {
      // ignore storage errors
    }
    return createDefaultConfig();
  });

  const [catalog, setCatalog] = useState<CatalogPayload | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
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

  const fetchCatalog = async () => {
    setCatalogLoading(true);
    try {
      const res = await fetch('/api/catalog');
      if (res.ok) {
        const data = (await res.json()) as CatalogPayload;
        setCatalog(data);
        setConfig((prev) => {
          const exists = data.paperVersions.some((v) => v.version === prev.mcVersion);
          if (!exists && data.paperVersions.length > 0) {
            return { ...prev, mcVersion: data.paperVersions[0].version };
          }
          return prev;
        });
      }
    } catch {
      // keep existing catalog state
    } finally {
      setCatalogLoading(false);
    }
  };

  useEffect(() => {
    fetchCatalog();
  }, []);

  const showNotice = (msg: string) => {
    setNoticeMessage(msg);
    setTimeout(() => {
      setNoticeMessage((current) => (current === msg ? null : current));
    }, 4500);
  };

  const handleDownloadBundle = async (includeJarsOverride?: boolean) => {
    setIsDownloading(true);
    try {
      const payload = {
        ...config,
        includeJars: includeJarsOverride ?? config.includeJars,
        customServerProperties: customOverrides.properties,
        customGeyserConfig: customOverrides.geyser,
        customFloodgateConfig: customOverrides.floodgate,
      };
      const res = await fetch('/api/build-bundle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        showNotice('패키지 생성 중 오류가 발생했습니다. 설정을 확인해주세요.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const slug = (config.serverName || 'crossplay-server').replace(/[^a-zA-Z0-9가-힣_-]/g, '-');
      a.download = `${slug}-crossplay-pack.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      showNotice(
        payload.includeJars
          ? 'GeyserMC·Floodgate·ViaVersion JAR이 포함된 풀 패키지가 다운로드되었습니다.'
          : '서버 설정 및 자동 설치 런처(.zip)가 다운로드되었습니다. 압축을 풀고 start-server.bat을 실행하세요.'
      );
    } catch {
      showNotice('네트워크 오류로 패키지를 내려받지 못했습니다.');
    } finally {
      setIsDownloading(false);
    }
  };

  const handleApplyUpgradeToBuilder = (
    patch: Partial<ServerConfig>,
    upgradedProperties?: string,
    upgradedGeyser?: string,
    upgradedFloodgate?: string
  ) => {
    setConfig((prev) => ({ ...prev, ...patch }));
    setCustomOverrides({
      properties: upgradedProperties,
      geyser: upgradedGeyser,
      floodgate: upgradedFloodgate,
    });
    setActiveTab('builder');
    showNotice('기존 서버 설정이 크로스플레이 최신 규격으로 업그레이드되어 빌더에 적용되었습니다.');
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
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <ScrollProgressBar />
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onDownloadClick={() => handleDownloadBundle(false)}
        isDownloading={isDownloading}
      />

      {noticeMessage && (
        <div className="border-b border-emerald-200 bg-emerald-50 px-6 py-2.5 text-center text-xs font-medium text-emerald-900">
          {noticeMessage}
        </div>
      )}

      <main className="mx-auto w-full max-w-[1320px] flex-1 px-6 py-8">
        {activeTab === 'builder' && (
          <ServerBuilderView
            config={config}
            onChange={(updater) => {
              setCustomOverrides({});
              setConfig(updater);
            }}
            catalog={catalog}
            catalogLoading={catalogLoading}
            onRefreshCatalog={fetchCatalog}
            onDownloadBundle={handleDownloadBundle}
            isDownloading={isDownloading}
            onGoToNetwork={() => setActiveTab('network')}
            onGoToOptimization={() => setActiveTab('optimization')}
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
      </main>

      <footer className="border-t border-slate-200 bg-white py-5 px-6">
        <div className="mx-auto flex max-w-[1320px] flex-col gap-2 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>CrossPlay Forge {RELEASE_TAG} · PaperMC · GeyserMC · Floodgate · ViaVersion 통합 빌더</span>
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <a
              href={RELEASE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
            >
              GitHub Release {RELEASE_TAG} 다운로드
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <span>
              최종 동기화: {catalog?.source === 'live' ? '공식 API 실시간 연결' : catalog?.source === 'cached' ? '공식 API 캐시' : '내장 표준 카탈로그'}
            </span>
          </span>
        </div>
      </footer>
    </div>
  );
}
