import { useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import { copyTextToClipboard } from '../utils/clipboard';
import {
  PC_ALLINONE_ZIP_URL,
  PC_EXTRAS_ZIP_URL,
  TOPIC_GUIDE_HTML_URL,
} from '../utils/releaseInfo';
import { CollapsePanel, DetailToggle } from './AdaptiveWarningsSection';

const ORACLE_SETUP_COMMAND =
  'chmod +x ~/papermc/setup_oracle_mc.sh && bash ~/papermc/setup_oracle_mc.sh --accept-eula --open-ports --install-service';

const ORACLE_FILES: Array<{ name: string; role: string }> = [
  {
    name: 'oracle_cloud\\setup_oracle_mc.sh',
    role: 'Ubuntu VM 자동 설치 스크립트 — Java 21(+가능하면 25), PaperMC 최신 STABLE 다운로드(SHA-256), eula.txt, start.sh(Aikar 플래그), systemd 서비스, --open-ports(iptables), --dry-run 지원',
  },
  {
    name: 'oracle_cloud\\oracle_connect.bat',
    role: 'Windows 메뉴 — [1] 연결 설정 저장(공용 IP·ubuntu·키 경로) · [2] 업로드+설치 · [3] 월드 업로드 · [4] 상태 확인/SSH · [5] SSH 터널(브리지 8765)',
  },
  {
    name: 'oracle_cloud\\오라클_클라우드_24시간_가이드.txt',
    role: '쉬운 설명판 전체 가이드 — Always Free 체크리스트, OCI 방화벽, iptables, systemd, 플러그인·Geyser 설정',
  },
];

const ORACLE_STEPS: Array<{ title: string; detail: string }> = [
  {
    title: 'OCI 콘솔에서 Always Free VM 만들기 (직접)',
    detail:
      'https://cloud.oracle.com → Compute → Instances → Create instance. 이미지 Canonical Ubuntu 24.04, Shape VM.Standard.A1.Flex (Ampere ARM) 2 OCPU / 12GB, 홈 리전은 서울(South Korea Central) 권장, Public IPv4 주소 Yes, SSH 키는 "Generate a key pair for me"로 받아 안전하게 보관.',
  },
  {
    title: 'oracle_cloud\\oracle_connect.bat → [1] 연결 설정 저장',
    detail: '공용 IP, SSH 사용자명 ubuntu, 포트 22, 내려받은 개인 키 파일(.key/.pem) 경로를 입력합니다.',
  },
  {
    title: '[2] 업로드 + 설치',
    detail:
      '먼저 --dry-run으로 계획을 확인한 뒤 설치 명령을 실행합니다. 설치 스크립트는 Java·PaperMC·eula.txt·start.sh·systemd·iptables 규칙까지 자동으로 준비합니다(설치 직후 서버는 아직 시작되지 않음).',
  },
  {
    title: '[3] 월드 업로드 후 시작',
    detail:
      'PC의 server\\world와 server\\plugins(Geyser·Floodgate 등), server.properties를 VM ~/papermc/로 올립니다. PC 서버와 VM 서버를 모두 안전하게 종료한 뒤 진행하세요.',
  },
  {
    title: 'OCI 콘솔 VCN Security List Ingress Rules 열기',
    detail:
      'TCP 25565(Java), UDP 19132(Bedrock 플레이), TCP 19132(NetherNet 시그널링)를 각각 추가합니다. Source CIDR 0.0.0.0/0, Source Port ALL. SSH 22는 그대로 두고 8765는 열지 마세요.',
  },
  {
    title: '접속 확인 — Java 공인IP:25565 · Bedrock 공인IP:19132',
    detail:
      '서버는 systemd 서비스 papermc로 부팅 시 자동 시작됩니다. 상태는 sudo systemctl status papermc --no-pager 로 확인합니다.',
  },
  {
    title: '브리지 8765(휴대폰 리모컨)는 SSH 터널로만',
    detail:
      '8765 포트는 기본 닫혀 있습니다. oracle_connect.bat [5] SSH 터널을 쓰세요. --open-bridge-port 는 비권장입니다.',
  },
];

const ORACLE_PORTS: Array<{ proto: string; port: string; use: string }> = [
  { proto: 'TCP', port: '25565', use: 'Minecraft Java Edition (PC)' },
  { proto: 'UDP', port: '19132', use: 'Bedrock / Geyser 플레이 (모바일·콘솔)' },
  { proto: 'TCP', port: '19132', use: 'Bedrock / Geyser NetherNet 시그널링 (서버 찾기)' },
];

/** oracle_cloud/ 파일 한 줄 — 파일명은 항상 보이고, 역할 설명은 기본 접힘 */
function OracleFileRow({ file, index }: { file: { name: string; role: string }; index: number }) {
  const [open, setOpen] = useState(false);
  const toggleId = `oracle-file-${index}-detail-toggle`;
  return (
    <li className="py-3">
      <code className="block break-all font-mono text-[12px] font-semibold text-slate-900">{file.name}</code>
      <div className="mt-1">
        <DetailToggle testId={toggleId} open={open} onToggle={() => setOpen((v) => !v)} />
        <CollapsePanel id={`${toggleId}-panel`} open={open}>
          <p className="mt-2 break-keep rounded-lg border border-hairline bg-slate-50/70 px-3 py-2 text-xs leading-relaxed text-slate-600">
            {file.role}
          </p>
        </CollapsePanel>
      </div>
    </li>
  );
}

export function OracleCloudView() {
  const [copied, setCopied] = useState<'setup' | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);

  const handleCopySetup = async () => {
    const ok = await copyTextToClipboard(ORACLE_SETUP_COMMAND);
    if (ok) {
      setCopyFailed(false);
      setCopied('setup');
      window.setTimeout(() => setCopied((cur) => (cur === 'setup' ? null : cur)), 1800);
    } else {
      setCopied(null);
      setCopyFailed(true);
      window.setTimeout(() => setCopyFailed(false), 2600);
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8" data-testid="oracle-view">
      {/* Hero */}
      <section className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-3">
          <p className="inline-flex items-start gap-2 break-keep rounded-full border border-sky-200 bg-sky-50/80 px-3 py-1.5 text-[11px] font-semibold leading-[1.5] text-sky-800 shadow-[0_1px_0_rgba(15,23,42,0.03)] backdrop-blur-sm sm:items-center sm:py-1">
            <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500 sm:mt-0" aria-hidden="true" />
            ☁️ Always Free · PC를 꺼도 24시간 서버 · 선택 기능
          </p>
          <h1 className="font-display text-[28px] font-bold leading-[1.14] tracking-[-0.035em] text-slate-900 sm:text-4xl lg:text-[40px]">
            ☁️ 오라클 클라우드 24시간 무료 서버
          </h1>
          <p className="max-w-xl text-sm leading-7 text-slate-600 sm:text-[15px]">
            내 PC를 꺼도 서버가 계속 돌아가게 하고 싶을 때, 오라클 클라우드의{' '}
            <strong className="font-semibold text-slate-800">Always Free(평생 무료 한도)</strong> 가상 컴퓨터(VM)에
            서버를 올리는 방법입니다. <strong className="font-semibold text-slate-800">PC 기능(대시보드·모바일 브리지·진단기)은
            오라클 없이도 그대로 동작</strong>하니, 24시간 서버가 필요할 때만 보세요.
          </p>
          <ul
            aria-label="오라클 24시간 서버 요약"
            className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-semibold"
          >
            <li className="rounded-lg border border-sky-200/80 bg-sky-50/70 px-2.5 py-1 text-sky-800">
              권장 사양 · A1.Flex 2 OCPU / 12GB
            </li>
            <li className="rounded-lg border border-hairline bg-white/80 px-2.5 py-1 text-slate-600">
              이미지 · Ubuntu 24.04
            </li>
            <li className="rounded-lg border border-hairline bg-white/80 px-2.5 py-1 text-slate-600">
              포함 파일 · oracle_cloud/ 3개
            </li>
          </ul>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href={PC_ALLINONE_ZIP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-sky-700 px-4 text-[13px] font-semibold text-white shadow-[0_1px_2px_rgba(3,105,161,0.35)] transition-colors hover:bg-sky-800 sm:text-sm"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>통합 패키지 받기 (oracle_cloud 포함)</span>
          </a>
          <a
            href={`${TOPIC_GUIDE_HTML_URL}#s10`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-hairline bg-white px-4 text-[13px] font-medium text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:border-slate-300 hover:bg-slate-50 sm:text-sm"
          >
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>오라클 전체 가이드</span>
          </a>
        </div>
      </section>

      {/* 포함 파일 + 준비물 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6 lg:col-span-7">
          <h2 className="flex items-center gap-2 font-display text-[17px] font-semibold tracking-tight text-slate-900">
            <Cloud className="h-4 w-4 shrink-0 text-sky-600" aria-hidden="true" />
            oracle_cloud/ 폴더에 들어 있는 파일 3개
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            통합 패키지(<code className="font-mono">PaperMC_PC_AllInOne_v12.3.zip</code>)와 부가 기능 ZIP에 포함되어 있습니다.
            <a
              href={PC_EXTRAS_ZIP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-1 inline-flex min-h-11 items-center gap-0.5 font-semibold text-sky-700 underline decoration-sky-300 underline-offset-2 hover:text-sky-800 sm:min-h-0"
            >
              부가 기능 ZIP만 받기
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </p>
          <ul className="mt-3 divide-y divide-slate-100 border-y border-hairline">
            {ORACLE_FILES.map((f, index) => (
              <OracleFileRow key={f.name} file={f} index={index} />
            ))}
          </ul>
        </section>

        <section className="space-y-3 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6 lg:col-span-5">
          <h2 className="flex items-center gap-2 font-display text-[17px] font-semibold tracking-tight text-slate-900">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            준비물 · 꼭 먼저 확인
          </h2>
          <ul className="space-y-2 text-xs leading-relaxed text-slate-600">
            <li className="rounded-xl border border-hairline bg-slate-50/70 px-3 py-2">
              <strong className="font-semibold text-slate-800">Oracle Cloud 계정 (Always Free)</strong> — 가입 시 해외 결제가 가능한
              카드 본인인증이 필요합니다. 카드 정보는 오라클 공식 사이트(cloud.oracle.com)에만 입력하고 이 패키지에는 저장하지 않습니다.
            </li>
            <li className="rounded-xl border border-hairline bg-slate-50/70 px-3 py-2">
              <strong className="font-semibold text-slate-800">SSH 키 파일 (.key / .pem)</strong> — 남에게 공유하지 마세요.
              DMZ·키 분실 시 다시 받을 수 없으니 안전한 곳에 보관하세요.
            </li>
            <li className="rounded-xl border border-hairline bg-slate-50/70 px-3 py-2">
              <strong className="font-semibold text-slate-800">VM 생성은 직접</strong> — 카드 인증이 필요해 자동으로 만들 수 없습니다.
              아래 1단계 체크리스트대로 OCI 콘솔에서 만드세요.
            </li>
          </ul>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-[11.5px] leading-relaxed text-amber-900">
            <strong className="font-semibold">과금 주의:</strong> Always Free 한도(A1 Flex 합계 2 OCPU / 12GB, 블록 스토리지 200GB)를
            넘는 리소스를 만들면 과금될 수 있습니다. 한도 안에서만 만드세요.
          </div>
        </section>
      </div>

      {/* 7단계 순서 */}
      <section className="rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
        <h2 className="font-display text-[17px] font-semibold tracking-tight text-slate-900">
          순서 요약 — 7단계
        </h2>
        <ol className="mt-4 space-y-3">
          {ORACLE_STEPS.map((step, idx) => (
            <li key={step.title} className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border border-sky-200 bg-sky-50 font-mono text-[11px] font-semibold text-sky-800"
              >
                {idx + 1}
              </span>
              <div className="min-w-0">
                <p className="break-keep text-[13px] font-semibold text-slate-900">{step.title}</p>
                <p className="mt-0.5 break-keep text-xs leading-relaxed text-slate-600">{step.detail}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900 p-3">
          <div className="flex items-center justify-between gap-2 pb-2">
            <span className="text-[11px] font-semibold text-slate-300">
              VM 안에서 실행되는 설치 명령 (oracle_connect.bat [2]가 대신 실행)
            </span>
            <button
              type="button"
              onClick={handleCopySetup}
              aria-label="오라클 설치 명령 복사"
              data-testid="copy-oracle-setup"
              className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 text-[11px] font-semibold text-slate-200 transition-colors hover:bg-white/10"
            >
              {copied === 'setup' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span>복사됨</span>
                </>
              ) : copyFailed ? (
                <span className="text-red-300">복사 실패</span>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>복사</span>
                </>
              )}
            </button>
          </div>
          <pre className="cf-code-scroll overflow-x-auto font-mono text-[11.5px] leading-relaxed text-slate-200">
            <code>{ORACLE_SETUP_COMMAND}</code>
          </pre>
        </div>
      </section>

      {/* 포트 · 방화벽 + 보안 주의 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6 lg:col-span-7">
          <h2 className="font-display text-[17px] font-semibold tracking-tight text-slate-900">
            🚪 열어야 하는 포트 3개 — OCI VCN 방화벽 + VM iptables 두 겹
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            OCI 콘솔 <strong className="font-semibold text-slate-700">VCN → Security Lists → Add Ingress Rules</strong>에 아래 3개를
            추가하세요. VM 내부 iptables 규칙은 <code className="font-mono">setup_oracle_mc.sh --open-ports</code>가 자동으로 넣습니다.
          </p>
          <div className="mt-3 space-y-2">
            {ORACLE_PORTS.map((p) => (
              <div
                key={`${p.proto}-${p.port}`}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-hairline bg-slate-50/70 px-3 py-2.5"
              >
                <span className="rounded-md border border-emerald-200/70 bg-emerald-50 px-2 py-0.5 font-mono text-[11.5px] font-semibold text-emerald-800">
                  {p.proto} {p.port}
                </span>
                <span className="min-w-0 flex-1 break-keep text-xs text-slate-700">{p.use}</span>
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5">
              <span className="rounded-md border border-amber-300/70 bg-white px-2 py-0.5 font-mono text-[11.5px] font-semibold text-amber-800">
                TCP 8765 (브리지)
              </span>
              <span className="min-w-0 flex-1 break-keep text-xs text-amber-900">
                기본 닫힘 — 인터넷에 열지 말고 <strong className="font-semibold">SSH 터널</strong>을 쓰세요.
              </span>
            </div>
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6 lg:col-span-5">
          <h2 className="flex items-center gap-2 font-display text-[17px] font-semibold tracking-tight text-slate-900">
            <Smartphone className="h-4 w-4 shrink-0 text-sky-600" aria-hidden="true" />
            보안 · 운영 주의
          </h2>
          <ul className="space-y-2 text-xs leading-relaxed text-slate-600">
            <li className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-amber-900">
              <strong className="font-semibold">UFW를 새로 켜지 마세요.</strong> Oracle Ubuntu에서 UFW를 켜면 재부팅·부트 볼륨 문제가 생길 수
              있습니다. 스크립트는 UFW 대신 <code className="font-mono">/etc/iptables/rules.v4</code>의 REJECT 규칙 위에 ACCEPT를 넣습니다.
            </li>
            <li className="rounded-xl border border-hairline bg-slate-50/70 px-3 py-2">
              <strong className="font-semibold text-slate-800">25565/19132는 인터넷 전체에 공개됩니다.</strong> 꼭{' '}
              <code className="font-mono">white-list=true</code>, <code className="font-mono">online-mode=true</code>를 켜고{' '}
              <code className="font-mono">whitelist add .닉네임</code>으로 아는 사람만 허용하세요.
            </li>
            <li className="rounded-xl border border-hairline bg-slate-50/70 px-3 py-2">
              <strong className="font-semibold text-slate-800">Floodgate key.pem</strong>은 Bedrock 인증을 통과시키는 열쇠입니다. 절대 공유하지
              마세요.
            </li>
            <li className="rounded-xl border border-hairline bg-slate-50/70 px-3 py-2">
              <strong className="font-semibold text-slate-800">유휴 인스턴스 회수:</strong> Always Free 인스턴스가 7일 동안 CPU·네트워크·메모리
              사용률이 모두 낮으면 회수될 수 있습니다. 오라클이 보내는 경고 메일을 가끔 확인하세요.
            </li>
          </ul>
        </section>
      </div>

      {/* 정직한 한계 */}
      <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 text-xs leading-relaxed text-amber-950 sm:p-5">
        <p className="font-semibold">정직하게 — 확인하지 못한 것</p>
        <p className="mt-1 break-keep">
          오라클 가입·카드 인증·VM 생성은 본인이 직접 해야 합니다. 이 패키지의 오라클 스크립트는 문법 검사(<code className="font-mono">bash -n</code>),{' '}
          <code className="font-mono">--dry-run</code>, PaperMC 공개 API 동작, 로컬 생성물까지만 검증했고{' '}
          <strong className="font-semibold">실제 오라클 VM(ARM/AMD)·Windows 실기기에서의 ssh/scp 실행은 확인하지 못했습니다.</strong>{' '}
          전체 설명은 <a className="font-semibold underline underline-offset-2" href={`${TOPIC_GUIDE_HTML_URL}#s10`} target="_blank" rel="noopener noreferrer">주제별 정리 10번 · 오라클 24시간 서버</a>를 보세요.
        </p>
      </div>
    </div>
  );
}

export default OracleCloudView;
