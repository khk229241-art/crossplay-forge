import { useState, type ReactNode } from 'react';
import {
  ChevronDown,
  ClipboardList,
  Download,
  ExternalLink,
  FileArchive,
  FileText,
  Package,
  Puzzle,
  Smartphone,
  Terminal,
} from 'lucide-react';
import {
  AUTO_SERVER_GUIDE_HTML_URL,
  CROSSPLAYPACK_ASSETS,
  CROSSPLAYPACK_FEATURES,
  CROSSPLAYPACK_JAR_FILE,
  CROSSPLAYPACK_MCPACK_FILE,
  LINUX_ALLINONE_ZIP_FILE,
  LINUX_ALLINONE_ZIP_ROLE,
  LINUX_ALLINONE_ZIP_SHA256,
  LINUX_ALLINONE_ZIP_SIZE_LABEL,
  LINUX_ALLINONE_ZIP_URL,
  MODCONVERTER_STANDALONE_ZIP_FILE,
  MODCONVERTER_STANDALONE_ZIP_SHA256,
  MODCONVERTER_STANDALONE_ZIP_SIZE_LABEL,
  MODCONVERTER_STANDALONE_ZIP_URL,
  PC_ALLINONE_ZIP_FILE,
  PC_ALLINONE_ZIP_SHA256,
  PC_ALLINONE_ZIP_SIZE_LABEL,
  PC_ALLINONE_ZIP_URL,
  PC_EXTRAS_ZIP_SIZE_LABEL,
  QUICKSTART_HTML_LABEL,
  QUICKSTART_HTML_NOTE,
  QUICKSTART_HTML_URL,
  RELEASE_ASSET_COUNT,
  RELEASE_ASSETS,
  RELEASE_AUX_ASSETS,
  RELEASE_HIGHLIGHTS,
  RELEASE_PORTS,
  RELEASE_TAG,
  RELEASE_URL,
  REMOTE_STANDALONE_ZIP_FILE,
  REMOTE_STANDALONE_ZIP_SHA256,
  REMOTE_STANDALONE_ZIP_SIZE_LABEL,
  REMOTE_STANDALONE_ZIP_URL,
  SECURITY_GUIDE_HTML_URL,
  TOPIC_GUIDE_HTML_URL,
  parseReleaseHighlight,
  splitHighlightInline,
  type ReleaseAssetInfo,
  type ReleaseAssetKind,
  type ReleaseHighlightEntry,
} from '../utils/releaseInfo';
import { CollapsePanel, DetailToggle } from './AdaptiveWarningsSection';
import { SmartAppControlNotice } from './SmartAppControlNotice';

function AssetIcon({ kind }: { kind: ReleaseAssetKind }) {
  if (kind === 'pc-zip') return <Package className="h-[18px] w-[18px]" aria-hidden="true" />;
  if (kind === 'linux-zip') return <Terminal className="h-[18px] w-[18px]" aria-hidden="true" />;
  if (kind === 'extras-zip') return <FileArchive className="h-[18px] w-[18px]" aria-hidden="true" />;
  if (kind === 'standalone-remote') return <Smartphone className="h-[18px] w-[18px]" aria-hidden="true" />;
  if (kind === 'standalone-modconverter') return <Puzzle className="h-[18px] w-[18px]" aria-hidden="true" />;
  if (kind === 'source-zip') return <Package className="h-[18px] w-[18px]" aria-hidden="true" />;
  if (kind === 'android-apk') return <Smartphone className="h-[18px] w-[18px]" aria-hidden="true" />;
  if (kind === 'plugin-jar') return <Puzzle className="h-[18px] w-[18px]" aria-hidden="true" />;
  if (kind === 'bedrock-mcpack') return <Package className="h-[18px] w-[18px]" aria-hidden="true" />;
  return <FileText className="h-[18px] w-[18px]" aria-hidden="true" />;
}

/**
 * 릴리스 자산 한 줄 — 파일명 · 크기 · 다운로드 버튼은 항상 보이고,
 * 자세한 설명(내용 구성)과 SHA-256 검증값은 기본 접힘(`자세한 설명 보기` / `접기`).
 */
function ReleaseAssetRow({ asset }: { asset: ReleaseAssetInfo }) {
  const [open, setOpen] = useState(false);
  const toggleId = `release-asset-${asset.id}-toggle`;
  return (
    <div
      data-testid={`release-asset-${asset.id}`}
      className="px-4 py-3.5 transition-colors hover:bg-slate-50/80"
    >
      <a
        href={asset.url}
        target="_blank"
        rel="noopener noreferrer"
        data-testid={`release-asset-link-${asset.id}`}
        className="group flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4"
      >
        <span className="flex min-w-0 flex-1 items-center gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 transition-colors group-hover:bg-emerald-50 group-hover:text-emerald-700">
            <AssetIcon kind={asset.kind} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="break-all font-mono text-xs font-semibold text-slate-900">
                {asset.displayName}
              </span>
              {(asset.kind === 'pc-zip' || asset.kind === 'linux-zip') && (
                <>
                  <span
                    data-testid={`release-asset-os-${asset.id}`}
                    className={`inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                      asset.kind === 'pc-zip'
                        ? 'border-sky-200 bg-sky-50 text-sky-800'
                        : 'border-amber-200 bg-amber-50 text-amber-900'
                    }`}
                  >
                    {asset.kind === 'pc-zip' ? '🪟 Windows용 (.bat)' : '🐧 Linux용 (.sh)'}
                  </span>
                  <span
                    data-testid={`release-asset-recommended-${asset.id}`}
                    className="inline-flex shrink-0 items-center rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-900"
                  >
                    ⭐ 가장 추천
                  </span>
                </>
              )}
              {asset.displayName !== asset.fileName && (
                <span className="break-all font-mono text-[11px] text-slate-500">
                  Release 파일명: {asset.fileName}
                </span>
              )}
            </span>
          </span>
        </span>
        <span className="flex shrink-0 items-center justify-between gap-4 sm:justify-end">
          <span className="font-mono text-xs tabular-nums text-slate-500">{asset.sizeLabel}</span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-emerald-700 group-hover:underline">
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            다운로드
          </span>
        </span>
      </a>
      <div className="mt-2 sm:pl-12">
        <DetailToggle testId={toggleId} open={open} onToggle={() => setOpen((v) => !v)} />
        <CollapsePanel id={`${toggleId}-panel`} open={open}>
          <div className="mt-2 space-y-1.5 rounded-lg border border-hairline bg-slate-50/80 px-3 py-2.5">
            <p className="break-words text-xs leading-relaxed text-slate-600">{asset.description}</p>
            <p className="break-all font-mono text-[10px] leading-relaxed text-slate-500" title="SHA-256">
              SHA-256 {asset.sha256}
            </p>
          </div>
        </CollapsePanel>
      </div>
    </div>
  );
}

interface StandaloneCardProps {
  testId: string;
  href: string;
  icon: ReactNode;
  title: string;
  file: string;
  sizeLabel: string;
  sha256: string;
  description: string;
  /** ⭐ 가장 추천 배지 (Windows/Linux 통합 패키지 카드) */
  recommended?: boolean;
}

/** 단독 배포 카드 — 파일명 · 크기 · 다운로드 링크는 항상 보이고, 설명·SHA-256 은 기본 접힘 */
function StandaloneCard({ testId, href, icon, title, file, sizeLabel, sha256, description, recommended = false }: StandaloneCardProps) {
  const [open, setOpen] = useState(false);
  const toggleId = `${testId}-toggle`;
  return (
    <div
      className={`min-w-0 rounded-lg border border-hairline p-3 transition-colors hover:border-emerald-300 ${
        recommended ? 'lg-glass lg-glass-accent lg-glass-hover' : 'bg-white'
      }`}
    >
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        data-testid={testId}
        className="group flex min-w-0 flex-col gap-1"
      >
        <span className="flex flex-wrap items-start justify-between gap-2">
          <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs font-bold text-emerald-800">
            {icon}
            {title}
            {recommended && (
              <span
                data-testid={`${testId}-recommended`}
                className="inline-flex shrink-0 items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900"
              >
                ⭐ 가장 추천
              </span>
            )}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700 group-hover:underline">
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            다운로드
          </span>
        </span>
        <span className="break-all font-mono text-[11px] font-semibold text-slate-900">{file}</span>
        <span className="text-[11px] tabular-nums text-slate-500">{sizeLabel}</span>
      </a>
      <div className="mt-1.5">
        <DetailToggle testId={toggleId} open={open} onToggle={() => setOpen((v) => !v)} />
        <CollapsePanel id={`${toggleId}-panel`} open={open}>
          <div className="mt-2 space-y-1.5 rounded-lg border border-hairline bg-slate-50/80 px-3 py-2.5">
            <p className="break-words text-xs leading-relaxed text-slate-600">{description}</p>
            <p className="break-all font-mono text-[10px] leading-relaxed text-slate-500" title="SHA-256">
              SHA-256 {sha256}
            </p>
          </div>
        </CollapsePanel>
      </div>
    </div>
  );
}

/** 변경점 원문의 인라인 마크다운(`코드` → <code> · **굵게** → <strong>) 렌더링 */
function InlineHighlightText({ text }: { text: string }) {
  return (
    <>
      {splitHighlightInline(text).map((part, index) => {
        if (part.kind === 'code') {
          return (
            <code
              key={index}
              className="break-all rounded-md border border-slate-200 bg-slate-100 px-1 py-0.5 font-mono text-[0.92em] text-slate-700"
            >
              {part.value}
            </code>
          );
        }
        if (part.kind === 'bold') {
          return (
            <strong key={index} className="font-semibold text-slate-800">
              {part.value}
            </strong>
          );
        }
        return <span key={index}>{part.value}</span>;
      })}
    </>
  );
}

/** 변경점 한 건 — 짧은 제목 + 접이식 상세(기본 접힘 · 44px+ 터치 타겟) */
function ReleaseHighlightItem({ entry, index }: { entry: ReleaseHighlightEntry; index: number }) {
  const [open, setOpen] = useState(false);
  const toggleId = `release-highlight-${index}-toggle`;
  if (!entry.details) {
    return (
      <li
        data-testid={`release-highlight-${index}`}
        className="rounded-lg border border-hairline bg-white px-3 py-2.5 text-xs leading-snug text-slate-800"
      >
        <InlineHighlightText text={entry.title} />
      </li>
    );
  }
  return (
    <li
      data-testid={`release-highlight-${index}`}
      className="overflow-hidden rounded-lg border border-hairline bg-white"
    >
      <button
        type="button"
        data-testid={toggleId}
        aria-expanded={open}
        aria-controls={`${toggleId}-panel`}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-[44px] w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-emerald-50/50 active:translate-y-px"
      >
        <span
          className="mt-[7px] h-1.5 w-1.5 shrink-0 rotate-45 rounded-[2px] bg-emerald-500"
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1">
          <span className="block break-words text-xs font-bold leading-snug text-slate-800">
            <InlineHighlightText text={entry.title} />
          </span>
          <span className="mt-1 inline-block text-[11px] font-semibold text-emerald-700">
            {open ? '상세 접기' : '상세 보기'}
          </span>
        </span>
        <ChevronDown
          className={`mt-0.5 h-4 w-4 shrink-0 text-emerald-700 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      <CollapsePanel id={`${toggleId}-panel`} open={open}>
        <div
          data-testid={`release-highlight-details-${index}`}
          className="border-t border-hairline bg-slate-50/70 px-3 py-2.5 text-[11.5px] leading-relaxed text-slate-600"
        >
          <p className="break-words">
            <InlineHighlightText text={entry.details} />
          </p>
        </div>
      </CollapsePanel>
    </li>
  );
}

const RELEASE_HIGHLIGHT_ENTRIES = RELEASE_HIGHLIGHTS.map(parseReleaseHighlight);

/** ⚔️ CrossPlayPack v1.0.0 선택 배포 카드 제목 (자산 id → 카드 제목) */
const CROSSPLAYPACK_CARD_TITLES: Record<string, string> = {
  'cpp-plugin-jar': '플러그인 JAR (Paper 1.21.1 · Java 21)',
  'cpp-bedrock-mcpack': '베드락 리소스팩 (.mcpack)',
  'cpp-source-zip': '개발자용 소스 ZIP',
  'cpp-readme': '설치 · 터치 호환 설명서',
};

/**
 * GitHub Release v12.5 다운로드 안내
 * - ZIP · APK 실행 파일은 저장소에 커밋하지 않고 Release 자산 링크로만 배포합니다.
 * - 링크는 Release 자산의 실제(ASCII) 파일 이름을 사용합니다.
 * - 파일 설명·SHA-256 등 자세한 설명은 `자세한 설명 보기` 토글 뒤에 기본 접힘으로 둡니다.
 */
export function ReleaseDownload() {
  const [introOpen, setIntroOpen] = useState(false);
  const [standaloneOpen, setStandaloneOpen] = useState(false);
  const [cppOpen, setCppOpen] = useState(false);
  const [remoteRoleOpen, setRemoteRoleOpen] = useState(false);
  const [highlightsOpen, setHighlightsOpen] = useState(false);

  return (
    <section
      className="lg-glass space-y-5 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6"
      aria-labelledby="releaseDownloadTitle"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-3xl space-y-1.5">
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            GitHub Release {RELEASE_TAG} · 최신 공개 배포
          </p>
          <h2
            id="releaseDownloadTitle"
            className="font-display text-2xl font-bold tracking-[-0.025em] text-slate-900"
          >
            PaperMC Crossplay {RELEASE_TAG} 바로 내려받기
          </h2>
          <p className="break-words text-sm leading-relaxed text-slate-600">
            뭘 받아야 할지 헷갈리면 딱 2개만 — 컴퓨터는{' '}
            <strong className="font-semibold text-slate-900">PaperMC_PC_AllInOne_v12.5.zip</strong>(🪟 Windows용 · .bat), Linux 는{' '}
            <strong className="font-semibold text-slate-900">PaperMC_Linux_AllInOne_v12.5.zip</strong>(🐧 Linux용 · .sh), 휴대폰은{' '}
            <strong className="font-semibold text-slate-900">PaperMC_Remote_v12.5.2.apk</strong> 입니다.
          </p>
          <div>
            <DetailToggle
              testId="release-intro-toggle"
              open={introOpen}
              onToggle={() => setIntroOpen((v) => !v)}
            />
            <CollapsePanel id="release-intro-toggle-panel" open={introOpen}>
              <p className="mt-2 break-words text-sm leading-relaxed text-slate-600">
                뭘 받아야 할지 헷갈리면 딱 2개만 — 컴퓨터는 PaperMC_PC_AllInOne_v12.5.zip, 휴대폰은
                PaperMC_Remote_v12.5.2.apk 입니다. 웹 앱에서 '맞춤 설정 ZIP'만 받은 경우에는 대시보드 · 모바일
                리모컨 앱(APK) · 모드 변환기 플러그인(JAR) · 오라클 연동 · 상세 설명서만 모은
                CrossPlay_Extras_v12.5.zip({PC_EXTRAS_ZIP_SIZE_LABEL})을 추가로 받으세요. 서버에 단독으로 넣을 모드 변환
                플러그인이 필요하면 ModConverterPlugin-1.0.0.jar(201 KB)를 받아 plugins/ 폴더에
                넣으세요. 리모컨만 · 모드 변환기만 따로 필요하면 아래 단독 배포 2종을 받으세요(통합 패키지에는 둘 다
                포함). 나머지 설명서·브리지는 선택이며, ZIP · APK · JAR 실행 파일은 저장소에 커밋하지 않고
                GitHub Release {RELEASE_TAG} 자산으로만 배포합니다.
              </p>
            </CollapsePanel>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <a
            href={RELEASE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="lg-btn lg-btn-dark inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-slate-900 px-4 text-[13px] font-semibold text-white shadow-[0_1px_2px_rgba(15,23,42,0.3),inset_0_1px_0_rgba(255,255,255,0.08)] transition-colors hover:bg-slate-800 sm:text-sm"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            Release 페이지 열기
          </a>
          <a
            href={QUICKSTART_HTML_URL}
            target="_blank"
            rel="noopener noreferrer"
            id="quickStartLink"
            data-testid="release-quickstart-link"
            title={`${QUICKSTART_HTML_LABEL} · ${QUICKSTART_HTML_NOTE}`}
            className="lg-btn lg-btn-light inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-hairline bg-white px-4 text-[13px] font-semibold text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:border-slate-300 hover:bg-slate-50 sm:text-sm"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            {QUICKSTART_HTML_LABEL} 열기
          </a>
        </div>
      </div>

      {/* Apple App Store식 요약 스트립 — 버전 · 지원 OS · 라이선스 · 자산 수를 한 줄로 (tabular-nums) */}
      <ul
        data-testid="release-summary-strip"
        aria-label={`Release ${RELEASE_TAG} 요약`}
        className="inline-flex max-w-full flex-wrap items-center gap-x-1 gap-y-1 rounded-full border border-hairline bg-white/80 px-2 py-1.5 text-[11px] font-semibold tabular-nums text-slate-600 shadow-[0_1px_0_rgba(15,23,42,0.03)]"
      >
        <li className="whitespace-nowrap break-keep font-mono font-bold text-emerald-800">{RELEASE_TAG}</li>
        <li className="whitespace-nowrap break-keep">Windows · Linux · Android</li>
        <li className="whitespace-nowrap break-keep">무료 오픈소스</li>
        <li className="whitespace-nowrap break-keep">{RELEASE_ASSET_COUNT}개 자산</li>
      </ul>

      {/* 🪟 Windows용 (.bat) / 🐧 Linux용 (.sh) — OS별 통합 패키지 분리 카드 (상세 설명·SHA-256 은 기본 접힘) */}
      <div
        className="rounded-xl border border-hairline bg-slate-50/60 p-3 sm:p-4"
        data-testid="release-os-cards"
      >
        <p className="break-words text-xs font-semibold text-slate-700">
          🖥️ OS별 통합 패키지 —{' '}
          <span className="font-normal text-slate-500">
            Windows 는 같은 이름의 <code className="font-mono">.bat</code> 실행 · Linux 는 <code className="font-mono">.sh</code> 실행 (둘 다 같은 기능)
          </span>
        </p>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <StandaloneCard
            testId="release-os-windows"
            href={PC_ALLINONE_ZIP_URL}
            icon={<Package className="h-4 w-4 shrink-0" aria-hidden="true" />}
            title="🪟 Windows용 (.bat)"
            file={PC_ALLINONE_ZIP_FILE}
            sizeLabel={PC_ALLINONE_ZIP_SIZE_LABEL}
            sha256={PC_ALLINONE_ZIP_SHA256}
            recommended
            description="Windows PC 통합 패키지 (87개 파일) — 0_여기만_누르세요_서버시작.bat 하나만 더블클릭 · 1순위 설명서.txt · 세부 설명.txt · bat_실행방법.txt · 주제별 정리.html · NeoForge 26.3/ViaProxy/Velocity 키트 전부 포함."
          />
          <StandaloneCard
            testId="release-os-linux"
            href={LINUX_ALLINONE_ZIP_URL}
            icon={<Terminal className="h-4 w-4 shrink-0" aria-hidden="true" />}
            title="🐧 Linux용 (.sh)"
            file={LINUX_ALLINONE_ZIP_FILE}
            sizeLabel={LINUX_ALLINONE_ZIP_SIZE_LABEL}
            sha256={LINUX_ALLINONE_ZIP_SHA256}
            recommended
            description={LINUX_ALLINONE_ZIP_ROLE}
          />
        </div>
      </div>

      {/* HTML 설명서 바로 열기 (.io 웹 화면) — GitHub 코드 화면이 아닌 렌더링 페이지 */}
      <div className="flex flex-col gap-2 rounded-xl border border-hairline bg-slate-50/60 p-3 sm:flex-row sm:items-center sm:justify-between">
        <span className="text-xs font-semibold text-slate-700">
          📖 HTML 설명서를 웹 화면으로 바로 열기 <span className="font-normal text-slate-500">(GitHub에서 코드로 보일 때 대신 누르세요)</span>
        </span>
        <span className="flex flex-wrap gap-1.5">
          <a
            href={TOPIC_GUIDE_HTML_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="release-guide-topic"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-emerald-600/50 bg-white px-3 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-50 sm:min-h-9"
          >
            주제별 정리 (웹 화면)
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
          <a
            href={AUTO_SERVER_GUIDE_HTML_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="release-guide-auto"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-hairline bg-white px-3 text-xs font-bold text-slate-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 sm:min-h-9"
          >
            자동 서버 가이드 (웹 화면)
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
          <a
            href={SECURITY_GUIDE_HTML_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="release-guide-security"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-hairline bg-white px-3 text-xs font-bold text-slate-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 sm:min-h-9"
          >
            보안·바로가기 가이드 (웹 화면)
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </span>
      </div>

      {/* 단독 배포 2종 — 원하는 기능만 따로 받을 때 (뭘 받아야 하는지 한눈에 구분) */}
      <div
        className="rounded-xl border border-hairline bg-slate-50/60 p-3 sm:p-4"
        data-testid="release-standalone-block"
      >
        <p className="break-words text-xs font-semibold text-slate-700">
          📦 단독 배포 2종 —{' '}
          <span className="font-normal text-slate-500">리모컨만 / 모드 변환기만 따로 받고 싶을 때만</span>
        </p>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <StandaloneCard
            testId="release-standalone-remote"
            href={REMOTE_STANDALONE_ZIP_URL}
            icon={<Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />}
            title="리모컨 단독"
            file={REMOTE_STANDALONE_ZIP_FILE}
            sizeLabel={REMOTE_STANDALONE_ZIP_SIZE_LABEL}
            sha256={REMOTE_STANDALONE_ZIP_SHA256}
            description="휴대폰 리모컨만 필요할 때 — 앱 v12.5 APK + Rust/Python/블루투스 브리지 + 웹 화면 + 설치·사용법(13개 파일). 서버 본체·모드 변환기·대시보드 없음."
          />
          <StandaloneCard
            testId="release-standalone-modconverter"
            href={MODCONVERTER_STANDALONE_ZIP_URL}
            icon={<Puzzle className="h-4 w-4 shrink-0" aria-hidden="true" />}
            title="모드 변환기 단독"
            file={MODCONVERTER_STANDALONE_ZIP_FILE}
            sizeLabel={MODCONVERTER_STANDALONE_ZIP_SIZE_LABEL}
            sha256={MODCONVERTER_STANDALONE_ZIP_SHA256}
            description="서버 플러그인만 필요할 때 — ModConverterPlugin-1.0.0.jar + 소스 ZIP + 단독판 설치·사용법(3개 파일). plugins/ 폴더에 JAR만 넣으면 파이썬 없이 /modconvert 사용. 리모컨·서버 도구 없음."
          />
        </div>
        <div className="mt-2">
          <DetailToggle
            testId="release-standalone-toggle"
            open={standaloneOpen}
            onToggle={() => setStandaloneOpen((v) => !v)}
          />
          <CollapsePanel id="release-standalone-toggle-panel" open={standaloneOpen}>
            <div className="mt-2 space-y-1 rounded-lg border border-hairline bg-white px-3 py-2.5 text-[11px] leading-relaxed text-slate-600">
              <p className="break-words">
                리모컨만 / 모드 변환기만 따로 받고 싶을 때만 받으세요. 통합 패키지(PaperMC_PC_AllInOne_v12.5.zip)에는
                둘 다 들어 있어 이미 받았다면 필요 없습니다.
              </p>
              <p className="break-words">
                리모컨과 모드 변환기는 서로 독립적이라 원하는 것만 단독으로 받아 쓸 수 있습니다.
              </p>
            </div>
          </CollapsePanel>
        </div>
      </div>

      {/* ⚔️ 선택(옵셔널) CrossPlayPack v1.0.0 — 모드 없이 PC + 모바일 공통 기능 6종 (통합 패키지에 없음 · 원할 때만) */}
      <div
        className="rounded-xl border border-hairline bg-slate-50/60 p-3 sm:p-4"
        data-testid="release-crossplaypack-block"
      >
        <p className="flex flex-wrap items-center gap-1.5 break-words text-xs font-semibold text-slate-700">
          <span>⚔️ 선택(옵셔널) — CrossPlayPack v1.0.0</span>
          <span
            data-testid="release-cpp-optional-badge"
            className="inline-flex shrink-0 items-center rounded-md border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-bold text-violet-800"
          >
            선택 · 옵셔널 · 통합 패키지 미포함
          </span>
        </p>
        <p className="mt-1 break-words text-[11px] leading-relaxed text-slate-500">
          모드 없이 PC(Java) + 모바일(Bedrock) 양쪽에 같은 기능 6종을 더하는 단독 Paper 1.21.1 플러그인 세트입니다.
          통합 패키지를 받았다면 필요할 때만 추가로 받으세요.
        </p>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {CROSSPLAYPACK_ASSETS.map((asset) => (
            <StandaloneCard
              key={asset.id}
              testId={`release-${asset.id}`}
              href={asset.url}
              icon={<AssetIcon kind={asset.kind} />}
              title={CROSSPLAYPACK_CARD_TITLES[asset.id] ?? asset.displayName}
              file={asset.fileName}
              sizeLabel={asset.sizeLabel}
              sha256={asset.sha256}
              description={asset.description}
            />
          ))}
        </div>
        <div className="mt-2">
          <DetailToggle
            testId="release-cpp-detail-toggle"
            open={cppOpen}
            onToggle={() => setCppOpen((v) => !v)}
            label="CrossPlayPack v1.0.0 기능 6종 ON/OFF · 모바일 터치 호환 안내 보기"
            closeLabel="CrossPlayPack v1.0.0 안내 접기"
          />
          <CollapsePanel id="release-cpp-detail-toggle-panel" open={cppOpen}>
            <div
              data-testid="release-cpp-detail-content"
              className="mt-2 space-y-2 rounded-lg border border-hairline bg-white px-3 py-2.5 text-[11.5px] leading-relaxed text-slate-600"
            >
              <p className="break-words font-semibold text-slate-700">
                기능 6종 — 전부 선택식 ON/OFF(기본 전부 ON) · OP가 게임 안에서{' '}
                <code className="font-mono text-[11px] text-slate-800">/cpp toggle &lt;기능&gt; on|off</code>{' '}
                로 즉시 변경 ·{' '}
                <code className="font-mono text-[11px] text-slate-800">/cpp features</code> 로 현재 ON/OFF 확인 ·{' '}
                <code className="font-mono text-[11px] text-slate-800">config.yml</code> 의{' '}
                <code className="font-mono text-[11px] text-slate-800">features:</code> 에서도 편집
              </p>
              <ul className="space-y-1">
                {CROSSPLAYPACK_FEATURES.map((feature) => (
                  <li
                    key={feature.key}
                    data-testid={`release-cpp-feature-${feature.key}`}
                    className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 rounded-md border border-slate-200 bg-slate-50/70 px-2 py-1"
                  >
                    <code className="font-mono text-[11px] font-semibold text-slate-800">{feature.key}</code>
                    <span
                      className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                        feature.defaultOn
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-slate-100 text-slate-600'
                      }`}
                    >
                      {feature.defaultOn ? '기본 ON' : '기본 OFF'}
                    </span>
                    <span className="min-w-0 break-words">{feature.label}</span>
                  </li>
                ))}
              </ul>
              <p data-testid="release-cpp-mobile-touch" className="break-words">
                <strong>모바일(베드락 터치) 호환</strong> — Shift·우클릭·F키·Q키·숫자키·더블클릭·드래그가 필요 없습니다.
                상점 <code className="font-mono text-[11px] text-slate-800">/shop</code> 은 상단{' '}
                <code className="font-mono text-[11px] text-slate-800">[구매]</code>/{' '}
                <code className="font-mono text-[11px] text-slate-800">[판매]</code> 탭 버튼을 1탭해 모드 전환한 뒤 상품을
                1탭(단일 탭 상점 · Shift+클릭·우클릭 구분 없음) · 스킬은 길게 누르기/사용과 함께 터치 폴백{' '}
                <code className="font-mono text-[11px] text-slate-800">/cpp use</code> ·{' '}
                <code className="font-mono text-[11px] text-slate-800">/menu</code> 의 「손에 든 무기 스킬 발동」 버튼 ·{' '}
                <code className="font-mono text-[11px] text-slate-800">/tpa</code> 를 인자 없이 치면 「친구에게 이동(TPA)」
                선택 화면(온라인 플레이어 1탭) · Floodgate 접두사{' '}
                <code className="font-mono text-[11px] text-slate-800">.닉네임</code> 은 접두사 없이도 매칭(대소문자 무시,
                부분 일치 안 함) · 쿨다운·안내는 ActionBar+소리/파티클.
              </p>
              <p data-testid="release-cpp-geyser-mapping" className="break-words">
                <strong>Geyser 커스텀 아이템 매핑(선택)</strong> — Bedrock에서 커스텀 텍스처로 보이려면 Geyser의
                custom item 매핑(Java <code className="font-mono text-[11px] text-slate-800">CustomModelData</code>{' '}
                12001~12003 ↔ Bedrock item identifier)을 Geyser 버전에 맞게 추가로 설정해야 합니다. 매핑이 없어도
                기본 외형으로 기능은 그대로 동작합니다.{' '}
                <code className="font-mono text-[11px] text-slate-800">.mcpack</code> 은{' '}
                <code className="font-mono text-[11px] text-slate-800">plugins/Geyser-Spigot/packs/</code> 에 복사 후
                서버 재시작(또는 <code className="font-mono text-[11px] text-slate-800">/geyser reload</code>).
              </p>
              <p
                data-testid="release-cpp-unverified"
                className="break-words rounded-md border border-amber-200 bg-amber-50/70 px-2 py-1.5 text-amber-950"
              >
                <strong>실게임 미확인</strong> — 실제 PC·모바일 클라이언트 접속 인게임 플레이(아이템 지급·타격·상점 탭·GUI·
                퀘스트·보스) · Floodgate SimpleForm 실제 표시/콜백 · Geyser packs 텍스처 로딩 · BossBar의 Bedrock 표시는
                이 환경에서 검증하지 못했습니다. 확인한 범위: Paper 1.21.1(build 133) 콘솔 기동 테스트 · 단위 테스트
                168/168 · Paper API 1.21.1 컴파일 · .mcpack 무결성 검증. 설치:{' '}
                <code className="font-mono text-[11px] text-slate-800">{CROSSPLAYPACK_JAR_FILE}</code> →{' '}
                <code className="font-mono text-[11px] text-slate-800">plugins/</code> 폴더에 넣고 재시작(Java 21) ·{' '}
                <code className="font-mono text-[11px] text-slate-800">{CROSSPLAYPACK_MCPACK_FILE}</code> 는 위 안내대로
                처리.
              </p>
            </div>
          </CollapsePanel>
        </div>
      </div>

      {/* 리모컨 앱 역할 1줄 명확화 — 핵심 경고 한 줄만 보이고 자세한 설명은 기본 접힘 */}
      <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 px-4 py-3 text-xs leading-relaxed text-emerald-950 sm:text-sm">
        <p className="break-words">
          <strong>PaperMC_Remote_v12.5.2.apk</strong>는 <strong>게임 접속 앱이 아닙니다.</strong>
        </p>
        <div className="mt-1.5">
          <DetailToggle
            testId="release-remote-role-toggle"
            open={remoteRoleOpen}
            onToggle={() => setRemoteRoleOpen((v) => !v)}
          />
          <CollapsePanel id="release-remote-role-toggle-panel" open={remoteRoleOpen}>
            <p className="mt-2 break-words">
              <strong>PaperMC_Remote_v12.5.2.apk</strong>는 <strong>게임 접속 앱이 아닙니다.</strong> 마인크래프트는
              공식 앱으로 접속하고, 이 APK는{' '}
              <strong>폰에서 PC 서버 상태·접속자·백업을 원격으로 보고 관리하는 선택용 앱</strong>입니다.
            </p>
          </CollapsePanel>
        </div>
      </div>

      {/* Windows 11 스마트 앱 컨트롤(Smart App Control) 강조 안내 — GUI + CMD */}
      <SmartAppControlNotice />

      <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-hairline bg-white">
        {RELEASE_ASSETS.map((asset) => (
          <ReleaseAssetRow key={asset.id} asset={asset} />
        ))}
      </div>

      <details className="overflow-hidden rounded-xl border border-hairline bg-slate-50/50">
        <summary className="cursor-pointer select-none px-4 py-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100/70">
          Rust 리모컨 브리지 3종 · Actions 자동 생성 서버팩 ZIP 보기 (선택 {RELEASE_AUX_ASSETS.length}개)
        </summary>
        <div className="divide-y divide-slate-100 border-t border-hairline bg-white">
          {RELEASE_AUX_ASSETS.map((asset) => (
            <ReleaseAssetRow key={asset.id} asset={asset} />
          ))}
        </div>
      </details>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div
          className="min-w-0 rounded-xl border border-hairline bg-slate-50/60 p-3 sm:p-4 lg:col-span-7"
          data-testid="release-highlights"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <ClipboardList className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              📋 {RELEASE_TAG} 변경점
            </p>
            <span
              data-testid="release-highlights-count"
              className="rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10.5px] font-bold text-emerald-800"
            >
              {RELEASE_HIGHLIGHTS.length}건의 변경 사항
            </span>
          </div>
          <p className="mt-1 break-words text-[11px] leading-relaxed text-slate-500">
            최신 항목부터 표시합니다. 전체 목록을 펼친 뒤 항목마다 상세를 따로 열어 볼 수 있습니다.
          </p>
          <button
            type="button"
            data-testid="release-highlights-toggle"
            aria-expanded={highlightsOpen}
            aria-controls="release-highlights-panel"
            onClick={() => setHighlightsOpen((v) => !v)}
            className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50/80 px-3.5 text-[12.5px] font-bold text-emerald-900 transition-colors hover:bg-emerald-100 active:translate-y-px"
          >
            <ClipboardList className="h-4 w-4 shrink-0" aria-hidden="true" />
            {highlightsOpen
              ? '변경점 접기'
              : `📋 ${RELEASE_TAG} 변경점 전체 보기 (${RELEASE_HIGHLIGHTS.length}건)`}
            <ChevronDown
              className={`h-4 w-4 shrink-0 transition-transform duration-200 ${highlightsOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
          <CollapsePanel id="release-highlights-panel" open={highlightsOpen}>
            <ul data-testid="release-highlights-list" className="mt-2.5 space-y-1.5">
              {RELEASE_HIGHLIGHT_ENTRIES.map((entry, index) => (
                <ReleaseHighlightItem key={index} entry={entry} index={index} />
              ))}
            </ul>
          </CollapsePanel>
        </div>

        <div className="rounded-xl border border-hairline bg-slate-50/60 p-4 lg:col-span-5">
          <p className="text-xs font-semibold text-slate-700">
            포트 안내 — 서로 달라 동시에 켜도 충돌하지 않습니다
          </p>
          <dl className="mt-3 grid grid-cols-1 gap-2 text-xs">
            {RELEASE_PORTS.map((item) => (
              <div key={item.port} className="flex items-center justify-between gap-3">
                <dt className="min-w-0 break-keep text-slate-600">
                  <span className="font-mono font-semibold tabular-nums text-slate-900">
                    {item.port}
                  </span>{' '}
                  {item.label}
                </dt>
                <dd className="shrink-0 rounded-md border border-hairline bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500">
                  {item.proto}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
