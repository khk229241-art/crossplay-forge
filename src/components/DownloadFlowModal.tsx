import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileArchive,
  Loader2,
  Package,
  Terminal,
  X,
} from 'lucide-react';
import type { ServerConfig } from '../types/server';
import { CollapsePanel, DetailToggle } from './AdaptiveWarningsSection';
import { DownloadSettingsSummary } from './DownloadSettingsSummary';
import {
  LINUX_ALLINONE_ZIP_URL,
  PC_ALLINONE_ZIP_URL,
  PC_EXTRAS_ZIP_FILE,
  PC_EXTRAS_ZIP_ROLE,
  PC_EXTRAS_ZIP_SHA256,
  PC_EXTRAS_ZIP_SIZE_LABEL,
  PC_EXTRAS_ZIP_URL,
  RELEASE_TAG,
  RELEASE_URL,
} from '../utils/releaseInfo';

interface DownloadFlowModalProps {
  /** 모달 열림 여부 — 열릴 때마다 1단계부터 시작 */
  open: boolean;
  onClose: () => void;
  config: ServerConfig;
  isDownloading: boolean;
  /**
   * 1단계 '맞춤 설정 ZIP 다운로드' 실행 — 현재 폼 설정 그대로 ZIP 생성·다운로드.
   * 다운로드가 시작되면 true 를 돌려주고, 모달은 2단계(부가 기능 ZIP)로 전환한다.
   */
  onDownloadCustomZip: () => Promise<boolean>;
}

type FlowStep = 1 | 2;

/**
 * 다운로드 2단계 안내 모달 (v12.5)
 *
 * 1단계 — '맞춤 설정 ZIP 안내' : 지금 선택한 버전·서버 이름·MOTD·포트·플러그인 옵션이 그대로 반영된
 *   기본 서버 설정 + 자동 다운로더 ZIP 을 만든다는 안내와 현재 선택 요약 배지.
 *   맨 위 ① '기본 풀 패키지 바로 다운로드 · Windows용'(PaperMC_PC_AllInOne_v12.5.zip 직링크 · 폼 설정 미반영) →
 *   그 아래 '🐧 Linux용 풀 패키지 바로 다운로드'(PaperMC_Linux_AllInOne_v12.5.zip 직링크) →
 *   그 아래 주 버튼(맞춤 설정 ZIP 다운로드).
 * 2단계 — '부가 기능 추가 다운로드' : 다운로드를 시작하면 자동 전환. 방금 받은 ZIP 은 기본 서버 실행용이고,
 *   대시보드 · 모바일 리모컨 앱(APK) · 모드 변환기 플러그인(JAR) · 오라클 연동 · 상세 설명서는
 *   CrossPlay_Extras_v12.5.zip 으로 추가로 받는다는 안내 + 직링크 버튼.
 *
 * 닫기: 우상단 X(44px) · ESC · 바깥 딤 클릭. 디자인 톤은 v12.5 매트 에메랄드 리디자인과 동일.
 */
export function DownloadFlowModal({
  open,
  onClose,
  config,
  isDownloading,
  onDownloadCustomZip,
}: DownloadFlowModalProps) {
  const [step, setStep] = useState<FlowStep>(1);
  const [busy, setBusy] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  // 파일 설명은 기본 접힘 — 모달을 열 때마다 두 단계 모두 접힌 상태로 시작한다.
  const [step1DetailOpen, setStep1DetailOpen] = useState(false);
  const [step2DetailOpen, setStep2DetailOpen] = useState(false);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // 모달이 열릴 때마다 1단계로 초기화 · 배경 스크롤 잠금 · ESC/포커스 트랩 · 포커스 복원
  useEffect(() => {
    if (!open) {
      return;
    }
    setStep(1);
    setBusy(false);
    setInlineError(null);
    setStep1DetailOpen(false);
    setStep2DetailOpen(false);

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      panelRef.current?.focus();
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      // 한국어·일본어·중국어 IME 조합 중에는 Esc/Tab 이 입력기 소유다.
      // 조합 중 모달이 닫히거나 포커스 트랩이 조합을 끊지 않도록 가로채지 않는다.
      if (event.isComposing || event.keyCode === 229) {
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key === 'Tab' && panelRef.current) {
        const focusables = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (focusables.length === 0) {
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (event.shiftKey) {
          if (!active || active === first || active === panelRef.current) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown, true);
      document.body.style.overflow = prevOverflow;
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [open]);

  if (!open) {
    return null;
  }

  const slug = (config.serverName || 'crossplay-server').replace(/[^a-zA-Z0-9가-힣_-]/g, '-');
  const zipFileName = `${slug}-crossplay-pack.zip`;

  const downloading = busy || isDownloading;

  const handleDownloadCustomZip = async () => {
    if (downloading) {
      return;
    }
    setInlineError(null);
    setBusy(true);
    try {
      const ok = await onDownloadCustomZip();
      if (ok) {
        setStep(2);
      } else {
        setInlineError(
          '맞춤 설정 ZIP을 만들지 못했어요. 잠시 후 다시 시도하시거나, 닫고 아래 Release의 전체 통합 패키지를 이용해 주세요.'
        );
      }
    } catch {
      setInlineError('맞춤 설정 ZIP을 만들지 못했어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="download-flow-backdrop"
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="downloadFlowTitle"
        aria-describedby="downloadFlowDesc"
        tabIndex={-1}
        data-testid="download-flow-modal"
        data-step={step}
        className="lg-modal relative max-h-[92dvh] w-full max-w-[560px] overflow-y-auto rounded-t-3xl border border-hairline bg-white p-5 pb-6 shadow-[0_24px_60px_-24px_rgba(15,23,42,0.55)] outline-none sm:rounded-2xl sm:p-6"
      >
        {/* 우상단 X 닫기 — 44px 터치 타겟 */}
        <button
          type="button"
          onClick={onClose}
          aria-label="닫기"
          data-testid="download-flow-close"
          className="absolute right-2.5 top-2.5 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* 단계 표시 (1 → 2) */}
        <ol
          className="flex items-center gap-1.5 pr-12 text-[11px] font-semibold"
          aria-label="다운로드 단계"
        >
          <li
            aria-current={step === 1 ? 'step' : undefined}
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 ${
              step === 1
                ? 'bg-emerald-700 text-white shadow-[0_1px_2px_rgba(0,113,227,0.30)]'
                : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            <span className="font-mono tabular-nums">1</span>
            맞춤 설정 ZIP
          </li>
          <li aria-hidden="true" className="h-px w-3 bg-slate-200" />
          <li
            aria-current={step === 2 ? 'step' : undefined}
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 ${
              step === 2
                ? 'bg-emerald-700 text-white shadow-[0_1px_2px_rgba(0,113,227,0.30)]'
                : 'border border-hairline bg-slate-50 text-slate-500'
            }`}
          >
            <span className="font-mono tabular-nums">2</span>
            부가 기능 ZIP
          </li>
        </ol>

        {step === 1 && (
          <div data-testid="download-flow-step1">
            <div className="mt-4 flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-emerald-200/70 bg-emerald-50 text-emerald-700">
                <FileArchive className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-emerald-700">
                  1단계 · 맞춤 설정 ZIP 안내
                </p>
                <h2
                  id="downloadFlowTitle"
                  className="mt-0.5 font-display text-[22px] font-bold leading-tight tracking-[-0.03em] text-slate-900"
                >
                  내 설정대로 맞춤 ZIP을 만들어요!
                </h2>
              </div>
            </div>

            <p id="downloadFlowDesc" className="mt-3 break-words text-sm leading-relaxed text-slate-600">
              지금 선택한 설정 그대로의{' '}
              <strong className="font-semibold text-slate-900">기본 서버 설정 + 자동 다운로더 ZIP</strong>
              (
              <code className="break-all font-mono text-[12px] text-slate-800">{zipFileName}</code>)이 만들어집니다.
            </p>
            <div className="mt-1.5">
              <DetailToggle
                testId="download-flow-step1-detail-toggle"
                open={step1DetailOpen}
                onToggle={() => setStep1DetailOpen((v) => !v)}
              />
              <CollapsePanel id="download-flow-step1-detail-toggle-panel" open={step1DetailOpen}>
                <p className="mt-2 break-words text-sm leading-relaxed text-slate-600">
                  지금 선택한{' '}
                  <strong className="font-semibold text-slate-900">
                    버전 · 서버 이름 · MOTD · 포트 · 플러그인 옵션
                  </strong>
                  이 그대로 반영된{' '}
                  <strong className="font-semibold text-slate-900">기본 서버 설정 + 자동 다운로더 ZIP</strong>
                  (
                  <code className="break-all font-mono text-[12px] text-slate-800">{zipFileName}</code>)이
                  만들어집니다. 서버를 켜는 데 필요한 파일만 들어 있어요.
                </p>
              </CollapsePanel>
            </div>

            {/* 다운로드 직전 '현재 설정 요약' — 버전·포트·켜진 플러그인(TAB 포함)·EULA 동의 상태와
                '반영됨 / 고정 패키지 — 폼 설정 미반영' 라벨을 한눈에 보여 준다. */}
            <div className="mt-4">
              <DownloadSettingsSummary config={config} variant="modal" showDetails />
            </div>

            {/* ① 기본 풀 패키지 바로 다운로드 · Windows용 — 맞춤 설정 없이 고정 통합 패키지를 곧바로 받는 직링크.
                맞춤 설정 ZIP 버튼 바로 위에 두어, 초보자는 이 버튼만 누르면 된다. */}
            <a
              href={PC_ALLINONE_ZIP_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="download-full-package"
              className="lg-btn lg-btn-dark mt-4 flex min-h-[52px] w-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl bg-slate-900 px-4 py-2.5 text-center text-sm font-bold leading-snug text-white shadow-[0_10px_24px_-12px_rgba(15,23,42,0.65)] transition-all hover:bg-slate-800 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
            >
              <span className="inline-flex min-w-0 flex-wrap items-center justify-center gap-2">
                <Package className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="inline-flex shrink-0 items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900" data-testid="download-full-package-recommended">
                  ⭐ 가장 추천
                </span>
                <span className="min-w-0 break-words">
                  ① 기본 풀 패키지 바로 다운로드 · Windows용 (PaperMC_PC_AllInOne_v12.5.zip)
                </span>
              </span>
              <span className="text-[11px] font-medium leading-snug text-slate-300">
                고정 패키지 · 폼 설정 미반영 · 초보자 바로 실행
              </span>
            </a>

            {/* 🐧 Linux용 풀 패키지 바로 다운로드 — Windows 통합 패키지의 Linux 동반 직링크(.sh 9개). */}
            <a
              href={LINUX_ALLINONE_ZIP_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="download-linux-full-package"
              className="lg-btn lg-btn-teal mt-3 flex min-h-[52px] w-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-teal-600/70 bg-white px-4 py-2.5 text-center text-sm font-bold leading-snug text-slate-900 shadow-[0_6px_16px_-12px_rgba(15,118,110,0.55)] transition-all hover:border-teal-700 hover:bg-teal-50 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
            >
              <span className="inline-flex min-w-0 flex-wrap items-center justify-center gap-2">
                <Terminal className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                <span className="inline-flex shrink-0 items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900" data-testid="download-linux-full-package-recommended">
                  ⭐ 가장 추천
                </span>
                <span className="min-w-0 break-words">
                  🐧 Linux용 풀 패키지 바로 다운로드 (PaperMC_Linux_AllInOne_v12.5.zip)
                </span>
              </span>
              <span className="text-[11px] font-medium leading-snug text-teal-700">
                고정 패키지 · .sh 실행 스크립트 9개 · Ubuntu/Linux용
              </span>
            </a>

            <button
              type="button"
              data-testid="download-custom-zip"
              onClick={handleDownloadCustomZip}
              disabled={downloading}
              className="lg-btn lg-btn-primary mt-4 inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white shadow-primary transition-all hover:bg-emerald-800 active:translate-y-px disabled:cursor-default disabled:opacity-60"
            >
              {downloading ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{downloading ? '맞춤 ZIP 만드는 중...' : '맞춤 설정 ZIP 다운로드'}</span>
            </button>

            <p className="mt-2.5 text-center text-[11px] leading-relaxed text-slate-500">
              다운로드를 시작하면 다음 단계에서 나머지 부가 기능 ZIP을 안내해 드려요.
            </p>

            {inlineError && (
              <p
                role="alert"
                className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium leading-relaxed text-red-800"
              >
                {inlineError}
              </p>
            )}
          </div>
        )}

        {step === 2 && (
          <div data-testid="download-flow-step2">
            <div className="mt-4 flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-emerald-700">
                  2단계 · 부가 기능 추가 다운로드
                </p>
                <h2
                  id="downloadFlowTitle"
                  className="mt-0.5 font-display text-[21px] font-bold leading-tight tracking-[-0.03em] text-slate-900"
                >
                  맞춤 설정 ZIP 다운로드를 시작했어요!
                </h2>
              </div>
            </div>

            <p id="downloadFlowDesc" className="mt-3 break-words text-sm leading-relaxed text-slate-600">
              방금 받은 ZIP은 기본 서버 실행용이에요. 아래에서 부가 기능 ZIP을 추가로 받으세요.
            </p>

            <div className="mt-4 rounded-2xl border border-emerald-200/70 bg-gradient-to-b from-emerald-50/70 to-white p-4">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800">
                <Package className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                추가로 받을 부가 기능 ZIP
              </p>
              <p className="mt-1 break-all font-mono text-[13px] font-semibold text-slate-900">
                {PC_EXTRAS_ZIP_FILE}
                <span className="ml-2 font-sans text-[11px] font-medium text-slate-500">
                  {PC_EXTRAS_ZIP_SIZE_LABEL}
                </span>
              </p>
              <div className="mt-1.5">
                <DetailToggle
                  testId="download-flow-step2-detail-toggle"
                  open={step2DetailOpen}
                  onToggle={() => setStep2DetailOpen((v) => !v)}
                />
                <CollapsePanel id="download-flow-step2-detail-toggle-panel" open={step2DetailOpen}>
                  <div className="mt-2 space-y-1.5">
                    <p className="break-words text-sm leading-relaxed text-slate-600">
                      방금 받은 ZIP은 기본 서버 실행용이에요. 대시보드 · 모바일 리모컨 앱(APK) · 모드 변환기
                      플러그인(JAR) · 오라클 연동 · 상세 설명서는 아래에서 추가로 받으세요.
                    </p>
                    <p className="break-words text-xs leading-relaxed text-slate-600">{PC_EXTRAS_ZIP_ROLE}</p>
                    <p
                      className="break-all font-mono text-[10px] leading-relaxed text-slate-500"
                      title="SHA-256"
                    >
                      SHA-256 {PC_EXTRAS_ZIP_SHA256}
                    </p>
                  </div>
                </CollapsePanel>
              </div>
            </div>

            <a
              href={PC_EXTRAS_ZIP_URL}
              rel="noopener noreferrer"
              data-testid="extras-download-link"
              className="lg-btn lg-btn-primary mt-3 inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-center text-[13px] font-semibold leading-snug text-white shadow-primary transition-all hover:bg-emerald-800 active:translate-y-px sm:text-sm"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">
                나머지 부가 기능 ZIP 다운로드 ({PC_EXTRAS_ZIP_FILE})
              </span>
            </a>

            <div className="mt-3 flex flex-col-reverse items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
              <a
                href={RELEASE_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="release-package-link"
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold text-emerald-700 transition-colors hover:text-emerald-800 hover:underline"
              >
                전체 통합 패키지 보기 (Release {RELEASE_TAG})
                <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={onClose}
                data-testid="download-flow-step2-close"
                className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-hairline bg-white px-5 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
              >
                닫기
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
