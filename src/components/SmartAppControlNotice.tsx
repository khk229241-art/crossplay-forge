import { useState } from 'react';
import { AlertTriangle, Check, Copy, ShieldAlert } from 'lucide-react';
import { copyTextToClipboard } from '../utils/clipboard';
import { CollapsePanel, DetailToggle } from './AdaptiveWarningsSection';

export const SMART_APP_CONTROL_CMD =
  'reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\CI\\Policy" /v VerifiedAndReputablePolicyState /t REG_DWORD /d 0 /f && CiTool.exe -r';

/**
 * Windows 11 스마트 앱 컨트롤(Smart App Control) 차단 안내 — 강조 박스
 * - 유료 코드 서명 인증서(서명키/라이선스)가 없는 개인 배포용 .exe/.bat 파일은
 *   바이러스가 아니어도 "신뢰할 수 없는 앱"으로 차단될 수 있다.
 * - 제목·한 줄 요약만 기본으로 보이고, 자세한 설명(왜 뜨나요?·끄는 법 GUI/CMD·주의사항)은
 *   `자세한 설명 보기` 토글 뒤에 기본 접힘으로 둔다.
 */
export function SmartAppControlNotice() {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);

  const handleCopyCmd = async () => {
    const ok = await copyTextToClipboard(SMART_APP_CONTROL_CMD);
    if (ok) {
      setCopyFailed(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } else {
      setCopied(false);
      setCopyFailed(true);
      setTimeout(() => setCopyFailed(false), 2600);
    }
  };

  return (
    <section
      id="smartAppControlNotice"
      aria-labelledby="smartAppControlTitle"
      data-testid="smart-app-control-notice"
      className="space-y-4 rounded-2xl border border-amber-300/80 bg-gradient-to-b from-amber-50 to-amber-50/40 p-5 shadow-[0_1px_2px_rgba(180,83,9,0.06)] ring-1 ring-amber-500/10 sm:p-6"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-sm shadow-amber-900/20">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id="smartAppControlTitle" className="break-words font-display text-base font-bold text-amber-950">
            ⚠️ Windows 11 스마트 앱 컨트롤(Smart App Control) 차단 안내 — 꼭 읽어 주세요!
          </h3>
          <p className="mt-1 break-words text-xs leading-relaxed text-amber-950 sm:text-sm">
            개인 배포용 <code className="font-mono">.exe</code>/<code className="font-mono">.bat</code> 파일은
            코드 서명이 없어 Windows 11 스마트 앱 컨트롤이 차단할 수 있어요. 해결 방법은 아래에서 펼쳐 보세요.
          </p>
          <div className="mt-2">
            <DetailToggle
              testId="smart-app-control-detail-toggle"
              open={detailOpen}
              onToggle={() => setDetailOpen((v) => !v)}
            />
            <CollapsePanel id="smart-app-control-detail-toggle-panel" open={detailOpen}>
              <div className="mt-3 space-y-4">
                <p className="break-words text-xs leading-relaxed text-amber-950 sm:text-sm">
                  <strong>왜 뜨나요?</strong> 유료 <strong>코드 서명 인증서(서명키/라이선스)</strong>가 적용되지 않은
                  개인 배포용 <code className="font-mono">.exe</code>/<code className="font-mono">.bat</code> 파일이라,
                  Windows 11의 <strong>스마트 앱 컨트롤(Smart App Control)</strong>이 &quot;신뢰할 수 없는 앱&quot;으로
                  차단할 수 있습니다. (바이러스가 아니더라도 서명이 없으면 차단됩니다.)
                </p>

                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  <div className="rounded-xl border border-amber-200/80 bg-white/90 p-4">
                    <p className="flex items-center gap-2 text-sm font-bold text-slate-900"><span className="font-mono text-[11px] font-semibold text-amber-700">01</span>방법 1 — 설정에서 직접 끄기 (GUI)</p>
                    <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-slate-700 sm:text-sm">
                      <li>
                        <strong>시작</strong> 메뉴 → <strong>Windows 보안</strong> 실행
                      </li>
                      <li>
                        <strong>앱 및 브라우저 컨트롤</strong> 선택
                      </li>
                      <li>
                        <strong>스마트 앱 컨트롤 설정</strong> → <strong>끄기(Off)</strong> 선택 → UAC 창에서{' '}
                        <strong>예</strong>
                      </li>
                    </ol>
                  </div>

                  <div className="rounded-xl border border-amber-200/80 bg-white/90 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="flex items-center gap-2 text-sm font-bold text-slate-900"><span className="font-mono text-[11px] font-semibold text-amber-700">02</span>방법 2 — CMD(관리자 권한)로 끄기</p>
                      <button
                        type="button"
                        onClick={handleCopyCmd}
                        className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 shadow-[0_1px_0_rgba(15,23,42,0.03)] transition-colors hover:bg-slate-50 sm:h-8"
                      >
                        {copied ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-600" />
                            <span>복사됨</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>{copyFailed ? '복사 실패' : '명령어 복사'}</span>
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="cf-code-scroll mt-2.5 overflow-x-auto rounded-lg bg-[#0F172A] p-3 font-mono text-[11px] leading-relaxed text-amber-100">
                      <code>{SMART_APP_CONTROL_CMD}</code>
                    </pre>
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
                      *(Enter 또는 재부팅으로 즉시 반영. 다시 켤 때는 <code className="font-mono">/d 0</code> 대신{' '}
                      <code className="font-mono">/d 1</code> 실행)*
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-red-200/80 bg-red-50/80 p-4">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-red-900 sm:text-sm">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    꼭 확인하세요 (주의사항)
                  </p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[11px] leading-relaxed text-red-900 sm:text-xs">
                    <li>
                      <strong>Windows 11 2026년 4월 업데이트(KB5083769, 24H2/25H2) 및 26H2 이상</strong>은 초기화 없이
                      설정에서 다시 <strong>켬</strong>으로 돌릴 수 있습니다. 그 이전 구버전 Windows 11에서는 한 번 끄면{' '}
                      <strong>초기화 전까지 다시 켜기 어려울 수 있습니다.</strong>
                    </li>
                    <li>
                      스마트 앱 컨트롤을 꺼도 <strong>Microsoft Defender 기본 실시간 보호는 유지</strong>되지만, 출처를
                      알 수 없는 다른 파일은 주의해서 실행하세요. (단일 파일만 막힌 경우 파일{' '}
                      <strong>우클릭 → 속성 → 차단 해제</strong> 또는 <strong>추가 정보 → 실행</strong>을 먼저 시도해
                      보세요.)
                    </li>
                  </ul>
                </div>
              </div>
            </CollapsePanel>
          </div>
        </div>
      </div>
    </section>
  );
}
