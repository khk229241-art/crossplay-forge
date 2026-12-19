import { useState, useRef } from 'react';
import { AlertTriangle, CheckCircle2, FolderUp, Sparkles, ArrowRight, FileCode2 } from 'lucide-react';
import type { ExistingServerAnalysis, ServerConfig } from '../types/server';
import {
  analyzeExistingServer,
  SAMPLE_BROKEN_GEYSER_YML,
  SAMPLE_LEGACY_SERVER_PROPERTIES,
} from '../utils/serverUpgrader';

interface ServerUpgraderViewProps {
  onApplyUpgradeToBuilder: (
    patch: Partial<ServerConfig>,
    upgradedProperties?: string,
    upgradedGeyser?: string,
    upgradedFloodgate?: string
  ) => void;
}

export function ServerUpgraderView({ onApplyUpgradeToBuilder }: ServerUpgraderViewProps) {
  const [propertiesText, setPropertiesText] = useState('');
  const [geyserText, setGeyserText] = useState('');
  const [floodgateText, setFloodgateText] = useState('');
  const [detectedFileNames, setDetectedFileNames] = useState<string[]>([]);
  const [analysis, setAnalysis] = useState<ExistingServerAnalysis | null>(null);
  const [diffTab, setDiffTab] = useState<'properties' | 'geyser' | 'floodgate'>('properties');
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const filesInputRef = useRef<HTMLInputElement | null>(null);

  const runAnalysis = (
    propTxt = propertiesText,
    geyTxt = geyserText,
    floodTxt = floodgateText,
    names = detectedFileNames
  ) => {
    const res = analyzeExistingServer({
      serverPropertiesText: propTxt,
      geyserConfigText: geyTxt,
      floodgateConfigText: floodTxt,
      fileNames: names,
    });
    setAnalysis(res);
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const names: string[] = [];
    let nextProp = propertiesText;
    let nextGeyser = geyserText;
    let nextFloodgate = floodgateText;

    for (const file of Array.from(fileList)) {
      const relPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      names.push(relPath);
      const lower = relPath.toLowerCase();

      if (lower.endsWith('server.properties')) {
        nextProp = await file.text();
      } else if (lower.includes('geyser') && lower.endsWith('config.yml')) {
        nextGeyser = await file.text();
      } else if (lower.includes('floodgate') && lower.endsWith('config.yml')) {
        nextFloodgate = await file.text();
      }
    }

    setDetectedFileNames(names);
    setPropertiesText(nextProp);
    setGeyserText(nextGeyser);
    setFloodgateText(nextFloodgate);
    runAnalysis(nextProp, nextGeyser, nextFloodgate, names);
  };

  const handleLoadSample = () => {
    const sampleNames = ['paper-1.20.6-151.jar', 'server.properties', 'plugins/Geyser-Spigot.jar', 'plugins/Geyser-Spigot/config.yml'];
    setDetectedFileNames(sampleNames);
    setPropertiesText(SAMPLE_LEGACY_SERVER_PROPERTIES);
    setGeyserText(SAMPLE_BROKEN_GEYSER_YML);
    setFloodgateText('');
    runAnalysis(SAMPLE_LEGACY_SERVER_PROPERTIES, SAMPLE_BROKEN_GEYSER_YML, '', sampleNames);
  };

  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-4 border-b border-slate-200 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-medium text-emerald-700">
            기존 PC 서버 · 기존 Geyser 설정 자동 진단 및 크로스플레이 업그레이드
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            이미 열어둔 마크 서버를 가져와 모바일 지원 및 업그레이드
          </h1>
          <p className="text-sm leading-relaxed text-slate-600">
            기존 서버 폴더나 <code className="font-mono text-slate-800">server.properties</code>, <code className="font-mono text-slate-800">Geyser config.yml</code>을 불러오면 모바일 접속을 막는 충돌 항목을 자동으로 찾아내고 최신 크로스플레이 패치로 업그레이드합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleLoadSample}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileCode2 className="h-4 w-4" />
            <span>오류 서버 예시로 테스트</span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* Left: Import Panel */}
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              1단계. 기존 서버 폴더 또는 설정 파일 불러오기
            </h2>
            <p className="text-xs leading-relaxed text-slate-500">
              파일은 브라우저 안에서만 분석되며, 대용량 월드 맵 파일은 읽지 않고 설정 파일과 플러그인 목록(`.jar`)만 스캔합니다.
            </p>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-600 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap cursor-pointer"
              >
                <FolderUp className="h-4 w-4 shrink-0" />
                <span>서버 폴더 통째로 선택</span>
              </button>

              <button
                type="button"
                onClick={() => filesInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <FileCode2 className="h-4 w-4 shrink-0" />
                <span>설정 파일 개별 선택</span>
              </button>

              <input
                ref={folderInputRef}
                type="file"
                webkitdirectory=""
                multiple
                className="hidden"
                onChange={(e) => handleFilesSelected(e.target.files)}
              />
              <input
                ref={filesInputRef}
                type="file"
                multiple
                accept=".properties,.yml,.yaml,.jar"
                className="hidden"
                onChange={(e) => handleFilesSelected(e.target.files)}
              />
            </div>

            {detectedFileNames.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                감지된 파일 <span className="font-mono tabular-nums font-semibold text-slate-900">{detectedFileNames.length}개</span>
                {' · '}
                {detectedFileNames.filter((n) => n.endsWith('.jar')).length}개 플러그인/코어 JAR 확인됨
              </div>
            )}

            <div className="space-y-3 pt-2">
              <div>
                <label htmlFor="paste-props" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  server.properties 내용 직접 붙여넣기 / 수정
                </label>
                <textarea
                  id="paste-props"
                  rows={5}
                  value={propertiesText}
                  onChange={(e) => setPropertiesText(e.target.value)}
                  placeholder="server-port=25565&#10;online-mode=true&#10;enforce-secure-profile=true"
                  className="w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="paste-geyser" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  plugins/Geyser-Spigot/config.yml (선택 — 이미 Geyser가 있는 경우)
                </label>
                <textarea
                  id="paste-geyser"
                  rows={4}
                  value={geyserText}
                  onChange={(e) => setGeyserText(e.target.value)}
                  placeholder="이미 Geyser를 설치했는데 모바일 접속이 안 된다면 config.yml 내용을 붙여넣으세요."
                  className="w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => runAnalysis()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                <Sparkles className="h-4 w-4" />
                <span>진단 및 업그레이드 분석 실행</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: Diagnostic Report & Upgraded Patch */}
        <div className="space-y-6 lg:col-span-7">
          {!analysis ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-3">
              <p className="font-display text-lg font-semibold text-slate-900">
                아직 불러온 서버 설정이 없습니다
              </p>
              <p className="mx-auto max-w-md text-sm text-slate-500 leading-relaxed">
                왼쪽에서 컴퓨터에 있는 마인크래프트 서버 폴더를 선택하거나, 상단의 <strong>오류 서버 예시로 테스트</strong> 버튼을 눌러 자동 업그레이드 리포트를 바로 확인해보세요.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Summary Bar */}
              <div className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-3 sm:divide-y-0 sm:divide-x">
                <div className="p-4">
                  <span className="text-xs text-slate-500">감지된 서버 코어</span>
                  <p className="mt-1 font-display text-base font-semibold text-slate-900">
                    {analysis.detectedCore}
                  </p>
                </div>
                <div className="p-4">
                  <span className="text-xs text-slate-500">발견된 호환 문제 / 개선점</span>
                  <p className="mt-1 font-mono text-base font-semibold tabular-nums text-amber-700">
                    {analysis.issues.length}건 자동 패치 가능
                  </p>
                </div>
                <div className="p-4">
                  <span className="text-xs text-slate-500">기존 Geyser / Floodgate</span>
                  <p className="mt-1 text-sm font-medium text-slate-900">
                    {analysis.hasGeyser ? 'Geyser 감지' : 'Geyser 없음'} ·{' '}
                    {analysis.hasFloodgate ? 'Floodgate 감지' : 'Floodgate 없음'}
                  </p>
                </div>
              </div>

              {/* Issues List */}
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      진단 리포트 및 자동 업그레이드 항목
                    </h3>
                    <p className="text-xs text-slate-500">
                      모바일 유저 접속 차단 원인과 게임성 차이를 항목별로 교정합니다.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onApplyUpgradeToBuilder(
                        analysis.upgradedConfig,
                        analysis.upgradedPropertiesText,
                        analysis.upgradedGeyserText,
                        analysis.upgradedFloodgateText
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>업그레이드 패치 적용 및 ZIP 받기</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>

                {analysis.issues.length === 0 ? (
                  <div className="flex items-center gap-3 p-5 text-sm text-emerald-800 bg-emerald-50/40">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                    <span>모든 크로스플레이 핵심 설정이 이미 최적화되어 있습니다.</span>
                  </div>
                ) : (
                  analysis.issues.map((issue) => (
                    <div key={issue.id} className="p-5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <AlertTriangle
                            className={`h-4 w-4 shrink-0 ${
                              issue.severity === 'error'
                                ? 'text-red-600'
                                : issue.severity === 'warning'
                                ? 'text-amber-600'
                                : 'text-emerald-600'
                            }`}
                          />
                          <span className="text-sm font-semibold text-slate-900">{issue.title}</span>
                        </div>
                        <span className="font-mono text-xs text-slate-500">
                          {issue.severity === 'error'
                            ? '필수 수정'
                            : issue.severity === 'warning'
                            ? '안정성 패치'
                            : 'UX 업그레이드'}{' '}
                          · {issue.file}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-600">{issue.description}</p>
                      <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2 font-mono text-xs">
                        <div className="rounded-md border border-red-200 bg-red-50/50 px-3 py-1.5 text-red-900">
                          변경 전: {issue.beforeValue}
                        </div>
                        <div className="rounded-md border border-emerald-200 bg-emerald-50/50 px-3 py-1.5 text-emerald-900">
                          업그레이드 후: {issue.afterValue}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Patched File Preview */}
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                  <span className="text-xs font-semibold text-slate-700 mr-2">패치된 설정 미리보기:</span>
                  {(
                    [
                      { id: 'properties', label: 'server.properties' },
                      { id: 'geyser', label: 'Geyser config.yml' },
                      { id: 'floodgate', label: 'Floodgate config.yml' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDiffTab(t.id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                        diffTab === t.id
                          ? 'bg-white text-slate-900 border border-slate-200 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <pre className="max-h-72 overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
                  <code>
                    {diffTab === 'properties'
                      ? analysis.upgradedPropertiesText
                      : diffTab === 'geyser'
                      ? analysis.upgradedGeyserText
                      : analysis.upgradedFloodgateText}
                  </code>
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
