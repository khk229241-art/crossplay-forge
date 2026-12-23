import { Download, ExternalLink, FileArchive, FileText, Package, Puzzle, Smartphone } from 'lucide-react';
import {
  AUTO_SERVER_GUIDE_HTML_URL,
  MODCONVERTER_STANDALONE_ZIP_FILE,
  MODCONVERTER_STANDALONE_ZIP_SHA256,
  MODCONVERTER_STANDALONE_ZIP_SIZE_LABEL,
  MODCONVERTER_STANDALONE_ZIP_URL,
  PC_EXTRAS_ZIP_SIZE_LABEL,
  QUICKSTART_HTML_LABEL,
  QUICKSTART_HTML_NOTE,
  QUICKSTART_HTML_URL,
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
  type ReleaseAssetKind,
} from '../utils/releaseInfo';
import { SmartAppControlNotice } from './SmartAppControlNotice';

function AssetIcon({ kind }: { kind: ReleaseAssetKind }) {
  if (kind === 'pc-zip') return <Package className="h-[18px] w-[18px]" aria-hidden="true" />;
  if (kind === 'extras-zip') return <FileArchive className="h-[18px] w-[18px]" aria-hidden="true" />;
  if (kind === 'standalone-remote') return <Smartphone className="h-[18px] w-[18px]" aria-hidden="true" />;
  if (kind === 'standalone-modconverter') return <Puzzle className="h-[18px] w-[18px]" aria-hidden="true" />;
  if (kind === 'source-zip') return <Package className="h-[18px] w-[18px]" aria-hidden="true" />;
  if (kind === 'android-apk') return <Smartphone className="h-[18px] w-[18px]" aria-hidden="true" />;
  if (kind === 'plugin-jar') return <Puzzle className="h-[18px] w-[18px]" aria-hidden="true" />;
  return <FileText className="h-[18px] w-[18px]" aria-hidden="true" />;
}

/**
 * GitHub Release v12.3 다운로드 안내
 * - ZIP · APK 실행 파일은 저장소에 커밋하지 않고 Release 자산 링크로만 배포합니다.
 * - 링크는 Release 자산의 실제(ASCII) 파일 이름을 사용합니다.
 */
export function ReleaseDownload() {
  return (
    <section
      className="space-y-5 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6"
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
          <p className="text-sm leading-relaxed text-slate-600">
            뭘 받아야 할지 헷갈리면 딱 2개만 — 컴퓨터는 PaperMC_PC_AllInOne_v12.3.zip, 휴대폰은
            PaperMC_Remote_v12.3.apk 입니다. 웹 앱에서 '맞춤 설정 ZIP'만 받은 경우에는 대시보드 · 모바일
            리모컨 앱(APK) · 모드 변환기 플러그인(JAR) · 오라클 연동 · 상세 설명서만 모은
            CrossPlay_Extras_v12.3.zip({PC_EXTRAS_ZIP_SIZE_LABEL})을 추가로 받으세요. 서버에 단독으로 넣을 모드 변환
            플러그인이 필요하면 ModConverterPlugin-1.0.0.jar(201 KB)를 받아 plugins/ 폴더에
            넣으세요. 리모컨만 · 모드 변환기만 따로 필요하면 아래 단독 배포 2종을 받으세요(통합 패키지에는 둘 다
            포함). 나머지 설명서·브리지는 선택이며, ZIP · APK · JAR 실행 파일은 저장소에 커밋하지 않고
            GitHub Release {RELEASE_TAG} 자산으로만 배포합니다.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <a
            href={RELEASE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-slate-900 px-4 text-[13px] font-semibold text-white shadow-[0_1px_2px_rgba(15,23,42,0.3),inset_0_1px_0_rgba(255,255,255,0.08)] transition-colors hover:bg-slate-800 sm:text-sm"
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
            className="inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-hairline bg-white px-4 text-[13px] font-semibold text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:border-slate-300 hover:bg-slate-50 sm:text-sm"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            {QUICKSTART_HTML_LABEL} 열기
          </a>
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
        <p className="text-xs font-semibold text-slate-700">
          📦 단독 배포 2종 —{' '}
          <span className="font-normal text-slate-500">
            리모컨만 / 모드 변환기만 따로 받고 싶을 때만 받으세요. 통합 패키지(PaperMC_PC_AllInOne_v12.3.zip)에는
            둘 다 들어 있어 이미 받았다면 필요 없습니다.
          </span>
        </p>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <a
            href={REMOTE_STANDALONE_ZIP_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="release-standalone-remote"
            className="group flex min-w-0 flex-col gap-1 rounded-lg border border-hairline bg-white p-3 transition-colors hover:border-emerald-300 hover:bg-emerald-50/60"
          >
            <span className="flex items-start justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
                리모컨 단독
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700 group-hover:underline">
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                다운로드
              </span>
            </span>
            <span className="break-all font-mono text-[11px] font-semibold text-slate-900">
              {REMOTE_STANDALONE_ZIP_FILE}
            </span>
            <span className="text-xs leading-relaxed text-slate-600">
              휴대폰 리모컨만 필요할 때 — 앱 v1.2.0 APK + Rust/Python/블루투스 브리지 + 웹 화면 + 설치·사용법(13개 파일).{' '}
              서버 본체·모드 변환기·대시보드 없음.
            </span>
            <span className="text-[11px] tabular-nums text-slate-500">{REMOTE_STANDALONE_ZIP_SIZE_LABEL}</span>
            <span className="break-all font-mono text-[10px] leading-relaxed text-slate-400" title="SHA-256">
              SHA-256 {REMOTE_STANDALONE_ZIP_SHA256}
            </span>
          </a>
          <a
            href={MODCONVERTER_STANDALONE_ZIP_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="release-standalone-modconverter"
            className="group flex min-w-0 flex-col gap-1 rounded-lg border border-hairline bg-white p-3 transition-colors hover:border-emerald-300 hover:bg-emerald-50/60"
          >
            <span className="flex items-start justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                <Puzzle className="h-4 w-4 shrink-0" aria-hidden="true" />
                모드 변환기 단독
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700 group-hover:underline">
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                다운로드
              </span>
            </span>
            <span className="break-all font-mono text-[11px] font-semibold text-slate-900">
              {MODCONVERTER_STANDALONE_ZIP_FILE}
            </span>
            <span className="text-xs leading-relaxed text-slate-600">
              서버 플러그인만 필요할 때 — ModConverterPlugin-1.0.0.jar + 소스 ZIP + 단독판 설치·사용법(3개 파일).{' '}
              plugins/ 폴더에 JAR만 넣으면 파이썬 없이 /modconvert 사용. 리모컨·서버 도구 없음.
            </span>
            <span className="text-[11px] tabular-nums text-slate-500">{MODCONVERTER_STANDALONE_ZIP_SIZE_LABEL}</span>
            <span className="break-all font-mono text-[10px] leading-relaxed text-slate-400" title="SHA-256">
              SHA-256 {MODCONVERTER_STANDALONE_ZIP_SHA256}
            </span>
          </a>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
          리모컨과 모드 변환기는 서로 독립적이라 원하는 것만 단독으로 받아 쓸 수 있습니다.
        </p>
      </div>

      {/* 리모컨 앱 역할 1줄 명확화 */}
      <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 px-4 py-3 text-xs leading-relaxed text-emerald-950 sm:text-sm">
        <strong>PaperMC_Remote_v12.3.apk</strong>는 <strong>게임 접속 앱이 아닙니다.</strong> 마인크래프트는
        공식 앱으로 접속하고, 이 APK는 <strong>폰에서 PC 서버 상태·접속자·백업을 원격으로 보고 관리하는 선택용
        앱</strong>입니다.
      </div>

      {/* Windows 11 스마트 앱 컨트롤(Smart App Control) 강조 안내 — GUI + CMD */}
      <SmartAppControlNotice />

      <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-hairline bg-white">
        {RELEASE_ASSETS.map((asset) => (
          <a
            key={asset.id}
            href={asset.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex flex-col gap-2 px-4 py-3.5 transition-colors hover:bg-slate-50/80 sm:flex-row sm:items-center sm:gap-4"
          >
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 transition-colors group-hover:bg-emerald-50 group-hover:text-emerald-700">
              <AssetIcon kind={asset.kind} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="break-all font-mono text-xs font-semibold text-slate-900">
                  {asset.displayName}
                </span>
                {asset.displayName !== asset.fileName && (
                  <span className="break-all font-mono text-[11px] text-slate-400">
                    Release 파일명: {asset.fileName}
                  </span>
                )}
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-slate-600">
                {asset.description}
              </span>
              <span
                className="mt-0.5 block break-all font-mono text-[10px] leading-relaxed text-slate-400"
                title="SHA-256"
              >
                SHA-256 {asset.sha256}
              </span>
            </span>
            <span className="flex shrink-0 items-center justify-between gap-4 sm:justify-end">
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {asset.sizeLabel}
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 group-hover:underline">
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                다운로드
              </span>
            </span>
          </a>
        ))}
      </div>

      <details className="overflow-hidden rounded-xl border border-hairline bg-slate-50/50">
        <summary className="cursor-pointer select-none px-4 py-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100/70">
          Rust 리모컨 브리지 3종 · Actions 자동 생성 서버팩 ZIP 보기 (선택 {RELEASE_AUX_ASSETS.length}개)
        </summary>
        <div className="divide-y divide-slate-100 border-t border-hairline bg-white">
          {RELEASE_AUX_ASSETS.map((asset) => (
            <a
              key={asset.id}
              href={asset.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col gap-2 px-4 py-3 transition-colors hover:bg-slate-50/80 sm:flex-row sm:items-center sm:gap-4"
            >
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition-colors group-hover:bg-emerald-50 group-hover:text-emerald-700">
                <AssetIcon kind={asset.kind} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-all font-mono text-xs font-semibold text-slate-900">
                  {asset.displayName}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-slate-600">
                  {asset.description}
                </span>
                <span
                  className="mt-0.5 block break-all font-mono text-[10px] leading-relaxed text-slate-400"
                  title="SHA-256"
                >
                  SHA-256 {asset.sha256}
                </span>
              </span>
              <span className="flex shrink-0 items-center justify-between gap-4 sm:justify-end">
                <span className="font-mono text-xs tabular-nums text-slate-500">
                  {asset.sizeLabel}
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 group-hover:underline">
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  다운로드
                </span>
              </span>
            </a>
          ))}
        </div>
      </details>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <ul className="space-y-2 text-xs leading-relaxed text-slate-600 lg:col-span-7">
          {RELEASE_HIGHLIGHTS.map((highlight) => (
            <li key={highlight} className="flex gap-2.5">
              <span
                className="mt-[7px] h-1.5 w-1.5 shrink-0 rotate-45 rounded-[2px] bg-emerald-500"
                aria-hidden="true"
              />
              <span className="min-w-0 break-words">{highlight}</span>
            </li>
          ))}
        </ul>

        <div className="rounded-xl border border-hairline bg-slate-50/60 p-4 lg:col-span-5">
          <p className="text-xs font-semibold text-slate-700">
            포트 안내 — 서로 달라 동시에 켜도 충돌하지 않습니다
          </p>
          <dl className="mt-3 grid grid-cols-1 gap-2 text-xs">
            {RELEASE_PORTS.map((item) => (
              <div key={item.port} className="flex items-center justify-between gap-3">
                <dt className="min-w-0 truncate text-slate-600">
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
