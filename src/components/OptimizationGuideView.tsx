import { useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Cpu,
  Download,
  Gauge,
  Layers,
  Moon,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { OptimizationPreset, ServerConfig } from '../types/server';
import { AdaptiveModePanel } from './AdaptiveModePanel';
import {
  requestAdaptiveApply,
  requestAdaptivePreview,
  requestAdaptiveRollback,
} from '../utils/adaptiveBridge';
import { copyTextToClipboard } from '../utils/clipboard';
import {
  PRESET_CATALOG,
  generateChunkyGuide,
  generateGeyserOptimizationSnippet,
  generateOptimizedJvmFlags,
  generatePaperWorldOptimization,
  generateSpigotOptimization,
  generateWindowsPowerScript,
} from '../utils/optimizationGenerator';

interface OptimizationGuideViewProps {
  config: ServerConfig;
  onApplyPresetToConfig: (preset: OptimizationPreset, compressionLevel: number, viewDist: number, simDist: number) => void;
  onGoToBuilder: () => void;
}

type GuideTab = 'latency' | 'stability' | 'power' | 'chunky';
type CodeTab = 'paper' | 'spigot' | 'geyser' | 'jvm' | 'windows-power';

export function OptimizationGuideView({
  config,
  onApplyPresetToConfig,
  onGoToBuilder,
}: OptimizationGuideViewProps) {
  const [selectedPreset, setSelectedPreset] = useState<OptimizationPreset>(
    config.optimizationPreset || 'balanced'
  );
  const [guideTab, setGuideTab] = useState<GuideTab>('latency');
  const [codeTab, setCodeTab] = useState<CodeTab>('paper');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyFailedKey, setCopyFailedKey] = useState<string | null>(null);

  const presetInfo = PRESET_CATALOG[selectedPreset];
  const chunkyGuide = generateChunkyGuide();

  const handleCopy = async (key: string, text: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopyFailedKey(null);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } else {
      setCopiedKey(null);
      setCopyFailedKey(key);
      setTimeout(() => setCopyFailedKey((cur) => (cur === key ? null : cur)), 2600);
    }
  };

  const handleApplyCurrentPreset = () => {
    onApplyPresetToConfig(
      selectedPreset,
      presetInfo.compressionLevel,
      presetInfo.viewDistance,
      presetInfo.simulationDistance
    );
    onGoToBuilder();
  };

  const currentCodeContent =
    codeTab === 'paper'
      ? generatePaperWorldOptimization(selectedPreset)
      : codeTab === 'spigot'
      ? generateSpigotOptimization(selectedPreset)
      : codeTab === 'geyser'
      ? generateGeyserOptimizationSnippet(selectedPreset)
      : codeTab === 'jvm'
      ? generateOptimizedJvmFlags(config.ramGb, selectedPreset)
      : generateWindowsPowerScript();

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header Banner */}
      <section className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-3">
          <p className="inline-flex items-start gap-2 break-keep rounded-full border border-hairline bg-white/70 px-3 py-1.5 text-[11px] font-semibold leading-[1.5] text-emerald-700 shadow-[0_1px_0_rgba(15,23,42,0.03)] backdrop-blur-sm sm:items-center sm:py-1">
            <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500 sm:mt-0" aria-hidden="true" />
            20 TPS 고정 · 모바일 터치 반응속도 극대화 · 24시간 PC 저전력 가이드
          </p>
          <h1 className="font-display text-[28px] font-bold leading-[1.14] tracking-[-0.025em] text-slate-900 sm:text-4xl lg:text-[40px]">
            서버 안정화 · 최적화 · 전력소비 절감 · 딜레이 최소화 설명서
          </h1>
          <p className="max-w-xl text-sm leading-7 text-slate-600 sm:text-[15px]">
            모바일 유저와 PC 유저가 함께 플레이할 때 발생하는 네트워크 핑 지연, 모바일 튕김 현상, 실시간 청크 연산 랙을 해결하고 24시간 서버 구동 시 전기세와 발열을 절감하는 실전 가이드입니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleApplyCurrentPreset}
            className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl bg-emerald-700 px-4 text-[13px] font-semibold text-white shadow-primary transition-all hover:bg-emerald-800 active:translate-y-px sm:text-sm"
          >
            <Sparkles className="h-4 w-4" />
            <span>선택한 프리셋 서버 빌더에 적용하기</span>
          </button>
        </div>
      </section>

      {/* Preset Selector Grid */}
      <div className="space-y-3">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display text-[17px] font-semibold tracking-tight text-slate-900">
            1. 내 컴퓨터 사양 및 환경별 최적화 프리셋 선택
          </h2>
          <span className="text-xs text-slate-500">
            선택 시 아래 설정 파일과 JVM 플래그가 실시간 연동됩니다
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {(Object.keys(PRESET_CATALOG) as OptimizationPreset[]).map((key) => {
            const p = PRESET_CATALOG[key];
            const active = selectedPreset === key;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPreset(p.id)}
                aria-pressed={active}
                className={`rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                  active
                    ? 'border-emerald-500/70 bg-emerald-50/50 shadow-[0_0_0_3px_rgba(0,113,227,0.10)]'
                    : 'border-hairline bg-white shadow-card hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-semibold ${active ? 'text-emerald-800' : 'text-slate-700'}`}>
                    {p.title}
                  </span>
                  {active && <Check className="h-4 w-4 text-emerald-600" />}
                </div>
                <p className="mt-1.5 text-xs text-slate-600 leading-snug line-clamp-2">
                  {p.tagline}
                </p>

                <div className="mt-3.5 space-y-1.5 border-t border-slate-100 pt-2.5 text-xs">
                  <div className="flex items-center justify-between text-slate-500">
                    <span>모바일 지연 단축</span>
                    <span className="font-mono tabular-nums font-semibold text-emerald-700">
                      {p.latencyReduction}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-500">
                    <span>전력 · 발열 절감</span>
                    <span className="font-mono tabular-nums font-medium text-slate-700">
                      {p.powerReduction}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-500">
                    <span>압축 레벨 / 시야</span>
                    <span className="font-mono tabular-nums text-slate-700">
                      Lv.{p.compressionLevel} · {p.viewDistance}청크
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Preset Details Banner */}
      <div className="space-y-3 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <h3 className="font-display text-base font-semibold text-slate-900">
              현재 선택: {presetInfo.title}
            </h3>
            <span className="text-xs text-slate-500">· {presetInfo.recommendedFor}</span>
          </div>
          <span className="font-mono text-xs tabular-nums text-emerald-700">
            목표 성능: {presetInfo.expectedTps} 유지
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 pt-1">
          {presetInfo.highlights.map((h, i) => (
            <div key={i} className="flex items-center gap-2 text-xs text-slate-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 shrink-0" />
              <span>{h}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Interactive 4-Part Deep Dive Manual */}
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-hairline pb-2">
          <div className="cf-no-scrollbar flex items-center gap-1.5 overflow-x-auto">
            {(
              [
                { id: 'latency', label: '1. 모바일 딜레이 최소화', icon: Zap },
                { id: 'stability', label: '2. 서버 안정화 & 크래시 방지', icon: Gauge },
                { id: 'power', label: '3. 24시간 전력소비 절감', icon: Moon },
                { id: 'chunky', label: '4. 청크 사전생성 (Chunky)', icon: Layers },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = guideTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setGuideTab(tab.id)}
                  className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-xs font-semibold transition-colors sm:min-h-9 ${
                    active
                      ? 'bg-slate-900 text-white shadow-[0_1px_2px_rgba(15,23,42,0.3)]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Guide 1: Latency & Delay Minimization */}
        {guideTab === 'latency' && (
          <div className="space-y-5 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
            <div className="space-y-1">
              <h3 className="font-display text-lg font-semibold text-slate-900">
                모바일 터치 딜레이 & 네트워크 레이턴시(핑) 최소화 가이드
              </h3>
              <p className="text-xs text-slate-500">
                스마트폰에서 블록을 부수거나 몬스터를 때릴 때 0.5초씩 밀리는 원인과 해결책입니다.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-hairline bg-slate-50/70 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Zap className="h-4 w-4 text-emerald-600" />
                  <span>1. Geyser 패킷 압축 레벨 (compression-level) 튜닝</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600">
                  기본 설정 <code className="font-mono text-slate-900">compression-level: 6</code>은 PC가 모바일로 패킷을 보낼 때 CPU 연산으로 압축하느라 <strong>약 40~70ms의 심각한 인풋 랙</strong>을 유발합니다. 이를 <code className="font-mono text-emerald-800">1</code> 또는 <code className="font-mono text-emerald-800">2</code>로 낮추면 CPU 압축 딜레이가 즉각 사라져 모바일 터치 반응이 극도로 빨라집니다.
                </p>
              </div>

              <div className="space-y-2 rounded-xl border border-hairline bg-slate-50/70 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Activity className="h-4 w-4 text-emerald-600" />
                  <span>2. MTU 1400 고정으로 패킷 쪼개짐(단편화) 방지</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600">
                  모바일 LTE/5G나 Wi-Fi는 최대 패킷 크기(MTU)가 유선 인터넷보다 작습니다. 표준 1500 크기로 보내면 패킷이 2개로 쪼개져 수신 지연과 핑 스파이크가 발생합니다. <code className="font-mono text-emerald-800">mtu: 1400</code>으로 맞추면 패킷 유실률이 80% 감소합니다.
                </p>
              </div>

              <div className="space-y-2 rounded-xl border border-hairline bg-slate-50/70 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Gauge className="h-4 w-4 text-emerald-600" />
                  <span>3. GC 목표 지연시간(MaxGCPauseMillis) 100~200ms 단축</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600">
                  자바 가비지 컬렉터(GC)가 주기적으로 메모리를 청소할 때 서버가 0.3초간 멈칫하는 현상을 방지합니다. Aikar G1GC 플래그에서 <code className="font-mono text-slate-900">-XX:MaxGCPauseMillis=100</code>을 적용해 멈춤을 체감할 수 없게 만듭니다.
                </p>
              </div>

              <div className="space-y-2 rounded-xl border border-hairline bg-slate-50/70 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Cpu className="h-4 w-4 text-emerald-600" />
                  <span>4. 액션바 쿨다운 표시 (헛손질 제거)</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600">
                  자바 1.9+ 공격 쿨다운은 모바일에 기본 표시되지 않아 연타하다가 대미지가 1밖에 안 들어가는 답답함이 생깁니다. <code className="font-mono text-emerald-800">show-cooldown: actionbar</code>를 켜면 하단 핫바 위에 게이지가 실시간으로 떠 정확한 타이밍 공격이 가능합니다.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Guide 2: Stability & Anti-Crash */}
        {guideTab === 'stability' && (
          <div className="space-y-5 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
            <div className="space-y-1">
              <h3 className="font-display text-lg font-semibold text-slate-900">
                서버 안정화 & 크래시(강제 종료/튕김) 방지 가이드
              </h3>
              <p className="text-xs text-slate-500">
                서버 멈춤, Watchdog 타임아웃 종료, 모바일 앱 메모리 부족(OOM) 튕김을 막는 설정입니다.
              </p>
            </div>

            <div className="space-y-3 text-sm text-slate-700 leading-relaxed">
              <div className="space-y-1.5 rounded-xl border border-hairline p-4">
                <h4 className="font-semibold text-slate-900">
                  1) Paper Watchdog 타임아웃 연장 (서버 자동 다운 방지)
                </h4>
                <p className="text-xs text-slate-600">
                  마인크래프트 서버는 1개 틱이 60초 이상 지연되면 워치독이 서버가 뻗었다고 판단해 강제로 프로세스를 꺼버립니다(Crash). <code className="font-mono text-slate-900">spigot.yml</code>의 <code className="font-mono text-emerald-800">timeout-time: 180</code>으로 늘려두면 대용량 맵 로드나 랙 상황에서도 서버가 꺼지지 않고 정상 복구됩니다.
                </p>
              </div>

              <div className="space-y-1.5 rounded-xl border border-hairline p-4">
                <h4 className="font-semibold text-slate-900">
                  2) 모바일 클라이언트 메모리 부족(OOM) 튕김 방지
                </h4>
                <p className="text-xs text-slate-600">
                  스마트폰은 PC보다 가용 RAM이 적습니다. 시야 거리가 12 이상이거나 엔티티가 수백 마리 밀집하면 모바일 앱 자체가 튕깁니다. <code className="font-mono text-emerald-800">view-distance: 8~10</code> 및 <code className="font-mono text-emerald-800">spawn-limits.monsters: 45</code> 이하로 제한하는 것이 최적입니다.
                </p>
              </div>

              <div className="space-y-1.5 rounded-xl border border-hairline p-4">
                <h4 className="font-semibold text-slate-900">
                  3) 비행 오탐 킥 방지 (<code className="font-mono">allow-flight: true</code>)
                </h4>
                <p className="text-xs text-slate-600">
                  모바일 유저가 계단이나 울타리 위에서 점프할 때 네트워크 랙이 발생하면 서버는 플레이어가 날고 있다고 착각해 "Flying is not enabled on this server" 메시지와 함께 강제 퇴장시킵니다. <code className="font-mono text-emerald-800">allow-flight=true</code> 설정이 필수입니다.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Guide 3: 24/7 Power Saving Optimization */}
        {guideTab === 'power' && (
          <div className="space-y-5 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
            <div className="space-y-1">
              <h3 className="font-display text-lg font-semibold text-slate-900">
                24시간 구동 PC 전력 소비 및 전기세 절감 가이드
              </h3>
              <p className="text-xs text-slate-500">
                컴퓨터를 24시간 켜둘 때 발열, 소음, 소비 전력을 최대 40% 이상 절감하는 실전 세팅입니다.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-emerald-200/70 bg-emerald-50/50 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-950">
                  <Moon className="h-4 w-4 text-emerald-700" />
                  <span>[비기] 최대 프로세서 상태 99% 설정 (전력 40% 절감)</span>
                </div>
                <p className="text-xs leading-relaxed text-emerald-900">
                  Windows 제어판 전원 옵션에서 <strong>최대 프로세서 상태를 100%에서 99%로 1%만 낮추면</strong>, 인텔/AMD CPU의 공격적인 터보 부스트 전압 스파이크가 해제됩니다. 싱글코어 성능 저하는 3% 미만이지만, <strong>CPU 전력 소모와 온도가 15~25도 내려가며 쿨링팬 소음이 완전히 사라집니다.</strong>
                </p>
              </div>

              <div className="space-y-2 rounded-xl border border-hairline bg-slate-50/70 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Zap className="h-4 w-4 text-emerald-600" />
                  <span>디스플레이 끄기 5분 + 본체 절전 모드 차단</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600">
                  모니터는 켜두는 것만으로 시간당 30~60W의 전기를 소모합니다. 5분 미사용 시 모니터만 꺼지도록 설정하고, 본체 절전 모드(Sleep)는 꺼서 서버가 인터넷 연결을 잃지 않도록 유지합니다.
                </p>
              </div>

              <div className="space-y-2 rounded-xl border border-hairline bg-slate-50/70 p-4 md:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-semibold text-slate-900">
                    Windows 전력 절감 원클릭 PowerShell 명령어
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy('power-script', generateWindowsPowerScript())}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 text-[11px] font-medium text-slate-100 transition-colors hover:bg-white/10"
                  >
                    {copiedKey === 'power-script' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedKey === 'power-script' ? '복사 완료' : copyFailedKey === 'power-script' ? '복사 실패 — 직접 선택해 복사하세요' : '명령어 복사'}</span>
                  </button>
                </div>
                <pre className="cf-code-scroll overflow-x-auto rounded-lg bg-[#0F172A] p-3 font-mono text-xs leading-relaxed text-emerald-300">
                  <code>{generateWindowsPowerScript()}</code>
                </pre>
              </div>
            </div>
          </div>
        )}

        {/* Guide 4: Chunky Pre-generation */}
        {guideTab === 'chunky' && (
          <div className="space-y-5 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
            <div className="space-y-1">
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Chunky 사전 청크 생성으로 실시간 이동 랙 0 만들기
              </h3>
              <p className="text-xs text-slate-500">
                서버 렉의 80%는 신규 지형을 이동 중에 실시간으로 생성할 때 발생합니다.
              </p>
            </div>

            <div className="rounded-xl border border-hairline bg-slate-50/70 p-4 text-xs leading-relaxed text-slate-700">
              {chunkyGuide.why}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>서버 콘솔에 순서대로 입력할 4단계 명령어:</span>
                <button
                  type="button"
                  onClick={() => handleCopy('chunky-all', chunkyGuide.commands.join('\n'))}
                  className="inline-flex items-center gap-1 text-xs text-emerald-700 hover:underline cursor-pointer"
                >
                  <Copy className="h-3 w-3" />
                  <span>전체 명령어 복사</span>
                </button>
              </div>

              <div className="divide-y divide-white/10 overflow-hidden rounded-xl border border-white/10 bg-[#0F172A] font-mono text-xs text-slate-200">
                {chunkyGuide.commands.map((cmd, idx) => (
                  <div key={idx} className="flex items-center justify-between p-3">
                    <span className={cmd.startsWith('#') ? 'text-slate-400' : 'text-emerald-400'}>
                      {cmd}
                    </span>
                    {!cmd.startsWith('#') && (
                      <button
                        type="button"
                        onClick={() => handleCopy(`chunky-${idx}`, cmd)}
                        className="text-slate-400 hover:text-white cursor-pointer"
                      >
                        {copiedKey === `chunky-${idx}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Live Generated Config Inspector */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              최적화 파일 실시간 생성기 ({presetInfo.title} 기준)
            </h2>
            <p className="text-xs text-slate-500">
              선택한 프리셋에 맞춰 자동 튜닝된 설정 파일 코드입니다. 복사하거나 서버 폴더에 넣으세요.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopy('current-code', currentCodeContent)}
              className="inline-flex h-11 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-hairline bg-white px-3.5 text-xs font-medium text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:border-slate-300 hover:bg-slate-50 sm:h-9"
            >
              {copiedKey === 'current-code' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span>복사됨</span>
                </>
              ) : copyFailedKey === 'current-code' ? (
                <>
                  <Copy className="h-3.5 w-3.5 text-red-500" />
                  <span className="text-red-600">복사 실패 — 직접 선택해 복사하세요</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>이 파일 복사</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-hairline bg-white shadow-card">
          <div className="flex items-center justify-between border-b border-hairline bg-slate-50/70 px-4 py-2.5">
            <div className="cf-no-scrollbar flex items-center gap-1 overflow-x-auto">
              {(
                [
                  { id: 'paper', label: 'paper-world-defaults.yml' },
                  { id: 'spigot', label: 'spigot.yml' },
                  { id: 'geyser', label: 'Geyser config 튜닝' },
                  { id: 'jvm', label: '최적화 start.bat' },
                  { id: 'windows-power', label: '윈도우 전력 스크립트' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCodeTab(tab.id)}
                  className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-lg px-2.5 font-mono text-[11px] transition-colors sm:min-h-8 ${
                    codeTab === tab.id
                      ? 'border border-slate-900/5 bg-white font-medium text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <pre className="cf-code-scroll max-h-80 overflow-auto bg-[#0F172A] p-4 font-mono text-xs leading-relaxed text-slate-200">
            <code>{currentCodeContent}</code>
          </pre>
        </div>
      </div>

      {/* 스마트 적응형 자동 조절 (원래 탭) — 기존 최적화 컨트롤은 그대로 두고 아래에 새 섹션으로 추가.
          같은 공유 상태(useAiControl)를 쓰므로 🤖 AI 제어판 복제 탭과 즉시 동기화됩니다. */}
      <section
        data-testid="adaptive-tuner-section"
        className="space-y-3"
        aria-labelledby="adaptive-tuner-section-title"
      >
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 space-y-1">
            <p className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              adaptive_tuner v1.0.0 · 3단계 스마트 적응형
            </p>
            <h2
              id="adaptive-tuner-section-title"
              className="font-display text-[17px] font-semibold tracking-tight text-slate-900"
            >
              스마트 적응형 자동 조절 — 규칙 · AI 보조 · AI 위임
            </h2>
            <p className="max-w-2xl break-keep text-xs leading-relaxed text-slate-600">
              RAM·CPU 코어·예상 인원·Paper 버전·클라이언트 구성으로 JVM 힙·시야 거리·최대 인원·Geyser
              nethernet 같은 값을 안전 범위 안에서 계산합니다. AI는 선택이며 켜지 않아도 모든 기능이 동작합니다.
              🤖 AI 제어판 탭과 같은 상태를 실시간 공유합니다.
            </p>
          </div>
        </div>
        <AdaptiveModePanel
          embedded
          onRequestPreview={requestAdaptivePreview}
          onRequestApply={requestAdaptiveApply}
          onRequestRollback={requestAdaptiveRollback}
        />
      </section>
    </div>
  );
}
