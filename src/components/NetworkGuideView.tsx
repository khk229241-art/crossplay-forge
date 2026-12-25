import { useState } from 'react';
import { Check, Copy, Globe, Router, Wifi } from 'lucide-react';
import type { NetworkMode, ServerConfig } from '../types/server';
import { copyTextToClipboard } from '../utils/clipboard';
import { NetworkSetupStepsGuide } from './NetworkSetupStepsGuide';

interface NetworkGuideViewProps {
  config: ServerConfig;
  onChange: (updater: (prev: ServerConfig) => ServerConfig) => void;
  onGoToDiagnostics: () => void;
}

export function NetworkGuideView({ config, onChange, onGoToDiagnostics }: NetworkGuideViewProps) {
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const windowsFirewallPs = `New-NetFirewallRule -DisplayName "Minecraft Java TCP" -Direction Inbound -Protocol TCP -LocalPort ${config.javaPort} -Action Allow; New-NetFirewallRule -DisplayName "Minecraft Bedrock UDP" -Direction Inbound -Protocol UDP -LocalPort ${config.bedrockPort} -Action Allow; New-NetFirewallRule -DisplayName "Minecraft Bedrock TCP (NetherNet)" -Direction Inbound -Protocol TCP -LocalPort ${config.bedrockPort} -Action Allow`;

  const copyCommand = async () => {
    const ok = await copyTextToClipboard(windowsFirewallPs);
    if (ok) {
      setCopyFailed(false);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } else {
      setCopiedCmd(false);
      setCopyFailed(true);
      setTimeout(() => setCopyFailed(false), 2600);
    }
  };

  const modes: Array<{
    id: NetworkMode;
    title: string;
    subtitle: string;
    icon: typeof Globe;
  }> = [
    {
      id: 'playit',
      title: '공유기 설정 없이 열기 (playit.gg)',
      subtitle: '포트포워딩·통신사 모뎀 제한이 막혀 있어도 무료 터널로 PC+모바일 모두 개방',
      icon: Globe,
    },
    {
      id: 'port-forward',
      title: '공유기 직접 포트포워딩',
      subtitle: '가장 낮은 지연시간(핑). 공유기에서 TCP와 UDP 포트를 직접 개방',
      icon: Router,
    },
    {
      id: 'lan',
      title: '같은 와이파이(집 · LAN)',
      subtitle: '가족·친구와 같은 공유기에 연결된 경우 외부 개방 없이 내부 IP로 즉시 접속',
      icon: Wifi,
    },
  ];

  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-2">
          <p className="inline-flex items-start gap-2 break-keep rounded-full border border-hairline bg-white/70 px-3 py-1.5 text-[11px] font-semibold leading-[1.5] text-emerald-700 shadow-[0_1px_0_rgba(15,23,42,0.03)] backdrop-blur-sm sm:items-center sm:py-1">
            <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500 sm:mt-0" aria-hidden="true" />
            TCP {config.javaPort} (PC) · UDP+TCP {config.bedrockPort} (모바일 NetherNet) 네트워크 개방 가이드
          </p>
          <h1 className="font-display text-[28px] font-bold leading-[1.14] tracking-[-0.035em] text-slate-900 sm:text-4xl lg:text-[40px]">
            외부에서 모바일 친구가 내 컴퓨터로 들어오게 연결하기
          </h1>
          <p className="max-w-xl text-sm leading-7 text-slate-600 sm:text-[15px]">
            PC 자바 서버는 <strong>TCP</strong>를 쓰고, 모바일 마크(베드락 26.60+)는 <strong>NetherNet</strong>을 써서 <strong>같은 포트의 TCP(서버 찾기)와 UDP(게임 통신)를 둘 다</strong> 사용합니다. 환경에 맞는 연결 방식을 선택하세요.
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToDiagnostics}
          className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-xl border border-hairline bg-white px-4 text-[13px] font-medium text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:border-slate-300 hover:bg-slate-50 sm:text-sm"
        >
          포트 열림 실시간 테스트하기
        </button>
      </section>

      {/* 🛠️ 원클릭 네트워크 자동 설정 — 단계별 펼침 가이드 (기본 접힘) */}
      <NetworkSetupStepsGuide testId="network-steps-guide" />

      {/* Mode Selector */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {modes.map((mode) => {
          const Icon = mode.icon;
          const active = config.networkMode === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => onChange((prev) => ({ ...prev, networkMode: mode.id }))}
              aria-pressed={active}
              className={`rounded-2xl border p-5 text-left transition-all cursor-pointer ${
                active
                  ? 'border-emerald-500/70 bg-emerald-50/50 shadow-[0_0_0_3px_rgba(5,150,105,0.08)]'
                  : 'border-hairline bg-white shadow-card hover:border-slate-300 hover:bg-slate-50/40'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`grid h-9 w-9 place-items-center rounded-xl border transition-colors ${active ? 'border-emerald-200 bg-white text-emerald-700' : 'border-hairline bg-slate-50 text-slate-500'}`}><Icon className="h-[18px] w-[18px]" /></span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${active ? 'bg-emerald-600 text-white' : 'border border-hairline bg-white text-slate-500'}`}>
                  {active ? '선택됨' : '선택하기'}
                </span>
              </div>
              <h2 className="mt-4 font-display text-[15px] font-semibold tracking-tight text-slate-900">
                {mode.title}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{mode.subtitle}</p>
            </button>
          );
        })}
      </div>

      {/* Port Matrix Table */}
      <div className="overflow-hidden rounded-2xl border border-hairline bg-white shadow-card">
        <div className="border-b border-hairline px-5 py-4 sm:px-6">
          <h3 className="font-display text-[17px] font-semibold tracking-tight text-slate-900">
            플랫폼별 필수 포트 및 프로토콜 규격
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="border-b border-hairline bg-slate-50/70 text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-6 py-3 font-semibold">접속 기기</th>
                <th className="px-6 py-3 font-semibold">포트 번호</th>
                <th className="px-6 py-3 font-semibold">프로토콜</th>
                <th className="px-6 py-3 font-semibold">담당 엔진</th>
                <th className="px-6 py-3 font-semibold">자주 발생하는 실수</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="hover:bg-slate-50/60">
                <td className="px-6 py-3.5 font-medium text-slate-900">PC (Java Edition)</td>
                <td className="px-6 py-3.5 font-mono tabular-nums text-slate-900">{config.javaPort}</td>
                <td className="px-6 py-3.5 font-mono text-slate-700">TCP</td>
                <td className="px-6 py-3.5 text-slate-600">PaperMC 코어</td>
                <td className="px-6 py-3.5 text-xs text-slate-500">
                  Java 21 미설치 또는 Windows 방화벽 차단
                </td>
              </tr>
              <tr className="hover:bg-slate-50/60">
                <td className="px-6 py-3.5 font-medium text-emerald-800">모바일 (Android / iOS / 콘솔)</td>
                <td className="px-6 py-3.5 font-mono tabular-nums font-semibold text-emerald-700">
                  {config.bedrockPort}
                </td>
                <td className="px-6 py-3.5 font-mono font-semibold text-emerald-700">UDP + TCP</td>
                <td className="px-6 py-3.5 text-slate-600">GeyserMC(NetherNet) + Floodgate</td>
                <td className="px-6 py-3.5 text-xs text-slate-500">
                  포트포워딩에서 UDP만 열고 TCP {config.bedrockPort}를 빼먹거나 transport가 raknet이면 Terracotta(InitialConnection-149)
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Mode-specific Detailed Walkthrough */}
      {config.networkMode === 'playit' && (
        <div className="space-y-4 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
          <h3 className="font-display text-lg font-semibold tracking-tight text-slate-900">
            playit.gg로 공유기 설정 없이 3분 만에 서버 열기
          </h3>
          <ol className="space-y-3 text-sm text-slate-700 list-decimal pl-5 leading-relaxed">
            <li>
              서버 컴퓨터에 <strong>playit.gg</strong> 데스크톱 프로그램(또는 Paper 플러그인 버전)을 실행해 계정을 연결합니다.
            </li>
            <li>
              playit 대시보드에서 <strong>Add Tunnel</strong>을 눌러 터널을 <strong>2개</strong> 생성합니다:
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 font-mono text-xs">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  터널 1 (PC용): Minecraft Java · 로컬 포트 <span className="font-semibold">{config.javaPort}</span> (TCP)
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
                  터널 2 (모바일용): Minecraft Bedrock · 로컬 포트 <span className="font-semibold">{config.bedrockPort}</span> (TCP+UDP · NetherNet)
                </div>
              </div>
            </li>
            <li>
              발급된 모바일용 주소(예: <code className="font-mono text-slate-900">example.gl.at.ply.gg</code>)와 할당된 포트를 <strong>모바일 초대</strong> 탭에 입력하면 친구들이 클릭 한 번으로 바로 들어올 수 있는 초대 카드와 QR 코드가 만들어집니다.
            </li>
          </ol>
        </div>
      )}

      {config.networkMode === 'port-forward' && (
        <div className="space-y-4 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
          <h3 className="font-display text-lg font-semibold tracking-tight text-slate-900">
            공유기 포트포워딩 및 Windows 방화벽 원클릭 허용
          </h3>
          <ol className="space-y-2.5 text-sm text-slate-700 list-decimal pl-5 leading-relaxed">
            <li>
              공유기 관리자 페이지(iptime <code className="font-mono">192.168.0.1</code> 등)에서 포트포워드 규칙을 추가해 외부/내부 포트 <code className="font-mono">{config.javaPort} (TCP)</code>와 <code className="font-mono">{config.bedrockPort} (UDP 와 TCP 둘 다)</code>를 모두 이 PC로 지정하세요.
            </li>
            <li>
              Windows 방화벽이 모바일 UDP·TCP 패킷을 막지 않도록 아래 PowerShell 명령어를 관리자 권한으로 한 번만 실행하세요.
            </li>
          </ol>

          <div className="overflow-hidden rounded-xl border border-white/[0.06] bg-[#0F172A] p-4 shadow-terminal">
            <div className="flex items-center justify-between gap-4 mb-2">
              <span className="flex items-center gap-2 text-[11px] font-medium text-slate-500"><i className="block h-2 w-2 rounded-full bg-[#28c840]" aria-hidden="true" />Windows PowerShell (관리자 권한 실행)</span>
              <button
                type="button"
                onClick={copyCommand}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/10"
              >
                {copiedCmd ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedCmd ? '복사됨' : copyFailed ? '복사 실패 — 직접 선택해 복사하세요' : '명령어 복사'}</span>
              </button>
            </div>
            <pre className="cf-code-scroll overflow-x-auto font-mono text-xs leading-relaxed text-emerald-300">
              <code>{windowsFirewallPs}</code>
            </pre>
          </div>
        </div>
      )}

      {config.networkMode === 'lan' && (
        <div className="space-y-3 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
          <h3 className="font-display text-lg font-semibold tracking-tight text-slate-900">
            같은 와이파이(LAN)에서 모바일로 바로 접속하기
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            PC와 스마트폰이 같은 공유기에 연결되어 있다면 포트포워딩이 필요 없습니다. Windows 명령 프롬프트(<code className="font-mono">cmd</code>)에서 <code className="font-mono">ipconfig</code>를 입력해 확인한 IPv4 주소(예: <code className="font-mono">192.168.0.15</code>)를 모바일 마크 서버 주소에 입력하고 포트는 <code className="font-mono">{config.bedrockPort}</code> 그대로 두세요. 모바일 마크 친구 탭의 LAN 게임 목록에도 자동으로 표시됩니다.
          </p>
        </div>
      )}
    </div>
  );
}
