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

const FIELD_OK =
  'w-full rounded-xl border border-slate-200 bg-white p-3 font-mono text-xs leading-relaxed text-slate-900 shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-colors focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/10';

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
    <div className="space-y-6 sm:space-y-8">
      <section className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-3">
          <p className="inline-flex items-start gap-2 break-keep rounded-full border border-hairline bg-white/70 px-3 py-1.5 text-[11px] font-semibold leading-[1.5] text-emerald-700 shadow-[0_1px_0_rgba(15,23,42,0.03)] backdrop-blur-sm sm:items-center sm:py-1">
            <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500 sm:mt-0" aria-hidden="true" />
            기존 PC 서버 · 기존 Geyser 설정 자동 진단 및 크로스플레이 업그레이드
          </p>
          <h1 className="font-display text-[28px] font-bold leading-[1.14] tracking-[-0.025em] text-slate-900 sm:text-4xl lg:text-[40px]">
            이미 열어둔 마크 서버를 가져와 모바일 지원 및 업그레이드
          </h1>
          <p className="max-w-xl text-sm leading-7 text-slate-600 sm:text-[15px]">
            기존 서버 폴더나 <code className="font-mono text-slate-800">server.properties</code>, <code className="font-mono text-slate-800">Geyser config.yml</code>을 불러오면 모바일 접속을 막는 충돌 항목을 자동으로 찾아내고 최신 크로스플레이 패치로 업그레이드합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleLoadSample}
            className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border border-hairline bg-white px-4 text-[13px] font-medium text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:border-slate-300 hover:bg-slate-50 sm:text-sm"
          >
            <FileCode2 className="h-4 w-4" />
            <span>오류 서버 예시로 테스트</span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
        {/* Left: Import Panel */}
        <div className="space-y-5 lg:col-span-5">
          <div className="space-y-4 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
            <div className="border-b border-hairline pb-4">
              <h2 className="font-display text-[17px] font-semibold tracking-tight text-slate-900">
                1단계. 기존 서버 폴더 또는 설정 파일 불러오기
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                파일은 브라우저 안에서만 분석되며, 대용량 월드 맵 파일은 읽지 않고 설정 파일과 플러그인 목록(`.jar`)만 스캔합니다.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="inline-flex h-12 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-emerald-700 px-4 text-[13px] font-semibold text-white shadow-primary transition-all hover:bg-emerald-800 active:translate-y-px sm:text-sm"
              >
                <FolderUp className="h-4 w-4 shrink-0" />
                <span>서버 폴더 통째로 선택</span>
              </button>

              <button
                type="button"
                onClick={() => filesInputRef.current?.click()}
                className="inline-flex h-12 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-hairline bg-white px-4 text-[13px] font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 sm:text-sm"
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
              <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 px-3.5 py-2.5 text-xs text-slate-600">
                감지된 파일 <span className="font-mono tabular-nums font-semibold text-slate-900">{detectedFileNames.length}개</span>
                {' · '}
                {detectedFileNames.filter((n) => n.endsWith('.jar')).length}개 플러그인/코어 JAR 확인됨
              </div>
            )}

            <div className="space-y-3.5 pt-1">
              <div>
                <label htmlFor="paste-props" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  server.properties 내용 직접 붙여넣기 / 수정
                </label>
                <textarea
                  id="paste-props"
                  rows={5}
                  value={propertiesText}
                  onChange={(e) => setPropertiesText(e.target.value)}
                  placeholder="server-port=25565&#10;online-mode=true&#10;enforce-secure-profile=true"
                  className={FIELD_OK}
                />
              </div>

              <div>
                <label htmlFor="paste-geyser" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  plugins/Geyser-Spigot/config.yml (선택 — 이미 Geyser가 있는 경우)
                </label>
                <textarea
                  id="paste-geyser"
                  rows={4}
                  value={geyserText}
                  onChange={(e) => setGeyserText(e.target.value)}
                  placeholder="이미 Geyser를 설치했는데 모바일 접속이 안 된다면 config.yml 내용을 붙여넣으세요."
                  className={FIELD_OK}
                />
              </div>

              <button
                type="button"
                onClick={() => runAnalysis()}
                className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-[13px] font-semibold text-white shadow-[0_1px_2px_rgba(15,23,42,0.3),inset_0_1px_0_rgba(255,255,255,0.08)] transition-colors hover:bg-slate-800 sm:text-sm"
              >
                <Sparkles className="h-4 w-4" />
                <span>진단 및 업그레이드 분석 실행</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: Diagnostic Report & Upgraded Patch */}
        <div className="space-y-5 lg:col-span-7">
          {!analysis ? (
            <div className="space-y-3 rounded-2xl border border-dashed border-slate-300/80 bg-white/70 p-8 text-center sm:p-10">
              <p className="font-display text-lg font-semibold tracking-tight text-slate-900">
                아직 불러온 서버 설정이 없습니다
              </p>
              <p className="mx-auto max-w-md text-sm leading-relaxed text-slate-500">
                왼쪽에서 컴퓨터에 있는 마인크래프트 서버 폴더를 선택하거나, 상단의 <strong>오류 서버 예시로 테스트</strong> 버튼을 눌러 자동 업그레이드 리포트를 바로 확인해보세요.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Summary Cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-hairline bg-white p-4 shadow-card">
                  <span className="text-[11px] font-medium text-slate-500">감지된 서버 코어</span>
                  <p className="mt-2 font-display text-base font-semibold tracking-tight text-slate-900">
                    {analysis.detectedCore}
                  </p>
                </div>
                <div className="rounded-2xl border border-hairline bg-white p-4 shadow-card">
                  <span className="text-[11px] font-medium text-slate-500">발견된 호환 문제 / 개선점</span>
                  <p className="mt-2 font-mono text-base font-semibold tabular-nums text-amber-700">
                    {analysis.issues.length}건 자동 패치 가능
                  </p>
                </div>
                <div className="rounded-2xl border border-hairline bg-white p-4 shadow-card">
                  <span className="text-[11px] font-medium text-slate-500">기존 Geyser / Floodgate</span>
                  <p className="mt-2 text-sm font-medium text-slate-900">
                    {analysis.hasGeyser ? 'Geyser 감지' : 'Geyser 없음'} ·{' '}
                    {analysis.hasFloodgate ? 'Floodgate 감지' : 'Floodgate 없음'}
                  </p>
                </div>
              </div>

              {/* Issues List */}
              <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-hairline bg-white shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div>
                    <h3 className="font-display text-base font-semibold tracking-tight text-slate-900">
                      진단 리포트 및 자동 업그레이드 항목
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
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
                    className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl bg-emerald-700 px-4 text-[13px] font-semibold text-white shadow-primary transition-all hover:bg-emerald-800 active:translate-y-px sm:text-sm"
                  >
                    <span>업그레이드 패치 적용 및 ZIP 받기</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>

                {analysis.issues.length === 0 ? (
                  <div className="flex items-center gap-3 bg-emerald-50/40 p-5 text-sm text-emerald-800">
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                    <span>모든 크로스플레이 핵심 설정이 이미 최적화되어 있습니다.</span>
                  </div>
                ) : (
                  analysis.issues.map((issue) => (
                    <div key={issue.id} className="space-y-2 p-5">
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
                        <span className="font-mono text-[11px] text-slate-500">
                          {issue.severity === 'error'
                            ? '필수 수정'
                            : issue.severity === 'warning'
                            ? '안정성 패치'
                            : 'UX 업그레이드'}{' '}
                          · {issue.file}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-600">{issue.description}</p>
                      <div className="grid grid-cols-1 gap-2 pt-1 font-mono text-xs sm:grid-cols-2">
                        <div className="break-all rounded-lg border border-red-200/80 bg-red-50/60 px-3 py-2 text-red-900">
                          변경 전: {issue.beforeValue}
                        </div>
                        <div className="break-all rounded-lg border border-emerald-200/80 bg-emerald-50/60 px-3 py-2 text-emerald-900">
                          업그레이드 후: {issue.afterValue}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Patched File Preview */}
              <div className="overflow-hidden rounded-2xl border border-hairline bg-white shadow-card">
                <div className="flex flex-wrap items-center gap-1.5 border-b border-hairline bg-slate-50/70 px-4 py-2.5">
                  <span className="mr-1 text-xs font-semibold text-slate-700">패치된 설정 미리보기:</span>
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
                      className={`inline-flex h-9 cursor-pointer items-center whitespace-nowrap rounded-lg px-2.5 font-mono text-[11px] transition-colors ${
                        diffTab === t.id
                          ? 'bg-white font-medium text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)] ring-1 ring-slate-900/5'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <pre className="cf-code-scroll max-h-72 overflow-auto bg-[#0F172A] p-4 font-mono text-xs leading-relaxed text-slate-200">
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
