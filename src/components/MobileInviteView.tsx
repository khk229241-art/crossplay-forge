import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, ExternalLink, Smartphone, Monitor } from 'lucide-react';
import type { ServerConfig } from '../types/server';
import { buildBedrockDeepLink } from '../utils/configGenerator';
import { detectProfanity, formatProfanityMatches, PROFANITY_BLOCK_MESSAGE } from '../utils/profanityFilter';
import { copyTextToClipboard } from '../utils/clipboard';

interface MobileInviteViewProps {
  config: ServerConfig;
  onChange: (updater: (prev: ServerConfig) => ServerConfig) => void;
}

export function MobileInviteView({ config, onChange }: MobileInviteViewProps) {
  const [bedrockInvitePort, setBedrockInvitePort] = useState(config.bedrockPort);
  const [javaInviteAddress, setJavaInviteAddress] = useState(
    config.javaPort === 25565 ? config.publicHost : `${config.publicHost}:${config.javaPort}`
  );
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyFailedKey, setCopyFailedKey] = useState<string | null>(null);

  const deepLink = buildBedrockDeepLink(config.serverName, config.publicHost, bedrockInvitePort);
  const hostHasKorean = /[가-힣]/.test(config.publicHost || '');
  const hostProfanity = detectProfanity(config.publicHost);
  const nameProfanity = detectProfanity(config.serverName);
  const inviteBlocked = nameProfanity.blocked || hostProfanity.blocked;

  useEffect(() => {
    setBedrockInvitePort(config.bedrockPort);
  }, [config.bedrockPort]);

  useEffect(() => {
    setJavaInviteAddress(
      config.javaPort === 25565 ? config.publicHost : `${config.publicHost}:${config.javaPort}`
    );
  }, [config.publicHost, config.javaPort]);

  useEffect(() => {
    if (inviteBlocked) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(deepLink, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [deepLink, inviteBlocked]);

  const shareText = [
    `[${config.serverName}] 마인크래프트 서버 초대`,
    '',
    `PC(자바 에디션) 접속 주소: ${javaInviteAddress}`,
    `모바일(안드로이드/iOS) 서버 주소: ${config.publicHost}`,
    `모바일 포트: ${bedrockInvitePort}`,
    '',
    `모바일 원클릭 서버 추가 링크:`,
    deepLink,
  ].join('\n');

  const handleCopy = async (key: string, text: string) => {
    if (inviteBlocked) return;
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopyFailedKey(null);
      setCopiedKey(key);
      if (key === 'share') {
        setCopiedInvite(true);
        setTimeout(() => setCopiedInvite(false), 1800);
      }
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } else {
      setCopiedKey(null);
      setCopyFailedKey(key);
      setTimeout(() => setCopyFailedKey((cur) => (cur === key ? null : cur)), 2600);
    }
  };

  const handleCopyShare = () => handleCopy('share', shareText);

  return (
    <div className="space-y-6 sm:space-y-8">
      <section className="space-y-3">
        <p className="inline-flex items-start gap-2 break-keep rounded-full border border-hairline bg-white/70 px-3 py-1.5 text-[11px] font-semibold leading-[1.5] text-emerald-700 shadow-[0_1px_0_rgba(15,23,42,0.03)] backdrop-blur-sm sm:items-center sm:py-1">
          <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500 sm:mt-0" aria-hidden="true" />
          QR 스캔 자동 등록 · minecraft:// 딥링크 · 카카오톡/디스코드 공유 카드
        </p>
        <h1 className="font-display text-[28px] font-bold leading-[1.14] tracking-[-0.035em] text-slate-900 sm:text-4xl lg:text-[40px]">
          모바일 친구에게 원클릭 서버 초대장 보내기
        </h1>
        <p className="max-w-xl text-sm leading-7 text-slate-600 sm:text-[15px]">
          모바일 마인크래프트는 서버 주소와 포트를 직접 타이핑하기 번거롭습니다. 아래에 서버 공인 IP나 playit.gg 도메인을 입력하면, 휴대폰 카메라로 스캔하자마자 마인크래프트가 실행되며 서버가 자동 저장되는 QR 코드와 링크를 만듭니다.
        </p>
      </section>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
        <div className="space-y-5 lg:col-span-7">
          <div className="space-y-5 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
            <h2 className="font-display text-[17px] font-semibold tracking-tight text-slate-900">
              접속 주소 입력 (친구들에게 알려줄 실제 주소)
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="publicHost" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  모바일 서버 주소 (도메인 / 공인 IP / playit 주소)
                </label>
                <input
                  id="publicHost"
                  type="text"
                  value={config.publicHost}
                  onChange={(e) => onChange((prev) => ({ ...prev, publicHost: e.target.value }))}
                  placeholder="예: 123.45.67.89 또는 myserver.ply.gg"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm text-slate-900 shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-colors focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/10"
                />
              </div>

              <div>
                <label htmlFor="inviteBedrockPort" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  모바일 외부 포트
                </label>
                <input
                  id="inviteBedrockPort"
                  type="number"
                  value={bedrockInvitePort}
                  onChange={(e) => setBedrockInvitePort(Number(e.target.value) || 19132)}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm tabular-nums text-slate-900 shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-colors focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/10"
                />
              </div>
            </div>

            <div>
              <label htmlFor="javaInviteAddress" className="mb-1.5 block text-xs font-semibold text-slate-700">
                PC 자바 에디션 접속 주소 (playit.gg 사용 시 Java 터널 주소 입력)
              </label>
              <input
                id="javaInviteAddress"
                type="text"
                value={javaInviteAddress}
                onChange={(e) => setJavaInviteAddress(e.target.value)}
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm text-slate-900 shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-colors focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/10"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
              <div className="space-y-1.5 rounded-xl border border-hairline bg-slate-50/70 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <Monitor className="h-4 w-4 text-slate-500" />
                  <span>PC 유저 입력 안내</span>
                </div>
                <p className="font-mono text-sm font-semibold text-slate-900 break-all">
                  {javaInviteAddress}
                </p>
                <p className="text-xs text-slate-500">멀티플레이 → 서버 추가 → 서버 주소에 입력</p>
              </div>

              <div className="space-y-1.5 rounded-xl border border-emerald-200/70 bg-emerald-50/50 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                  <Smartphone className="h-4 w-4 text-emerald-700" />
                  <span>모바일 유저 입력 안내</span>
                </div>
                <p className="font-mono text-sm font-semibold text-emerald-950 break-words">
                  <span className="break-words">{config.publicHost}</span> ·{' '}
                  <span className="whitespace-nowrap">포트 <span className="tabular-nums">{bedrockInvitePort}</span></span>
                </p>
                <p className="text-xs text-emerald-800">플레이 → 서버 → 서버 추가 (또는 오른쪽 QR 스캔)</p>
              </div>
            </div>

            <div className="rounded-xl border border-hairline bg-slate-50 px-3.5 py-3 text-xs leading-relaxed text-slate-600">
              디스코드·카톡에서는 minecraft:// 링크가 바로 안 열립니다. 아래 [주소 복사]로 마크 앱 '서버 추가'에 직접 넣거나, 브라우저 주소창·QR 스캔으로 열어 주세요.
            </div>

            {hostHasKorean && (
              <div
                id="koreanDomainWarning"
                role="alert"
                className="rounded-xl border border-amber-300/80 bg-amber-50 p-3.5 text-xs font-medium leading-relaxed text-amber-900"
              >
                ⚠ 한글 도메인은 마인크래프트 베드락/딥링크에서 실패할 수 있습니다. 영문 도메인, IP, 또는 Punycode(xn--...) 주소를 권장합니다.
              </div>
            )}

            {inviteBlocked && (
              <div
                id="serverAddressWarning"
                role="alert"
                className="rounded-xl border border-red-300/80 bg-red-50 p-3.5 text-xs font-medium leading-relaxed text-red-900"
              >
                ⚠ {PROFANITY_BLOCK_MESSAGE}
                {(nameProfanity.matches.length > 0 || hostProfanity.matches.length > 0) && (
                  <span className="ml-1 font-normal">
                    (감지: {formatProfanityMatches([...nameProfanity.matches, ...hostProfanity.matches])})
                  </span>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                id="btnCopyServerAddress"
                disabled={inviteBlocked}
                onClick={() => handleCopy('address', (config.publicHost || '').trim())}
                className="inline-flex h-11 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border border-emerald-200 bg-white px-4 text-[13px] font-semibold text-emerald-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:border-emerald-300 hover:bg-emerald-50/70 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
              >
                {copiedKey === 'address' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                <span>{copiedKey === 'address' ? '서버 주소 복사됨' : copyFailedKey === 'address' ? '복사 실패 — 직접 선택해 복사하세요' : '서버 주소 복사'}</span>
              </button>
              <button
                type="button"
                id="btnCopyServerPort"
                onClick={() => handleCopy('port', String(bedrockInvitePort))}
                className="inline-flex h-11 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border border-emerald-200 bg-white px-4 text-[13px] font-semibold text-emerald-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:border-emerald-300 hover:bg-emerald-50/70 sm:text-sm"
              >
                {copiedKey === 'port' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                <span>{copiedKey === 'port' ? '포트 복사됨' : copyFailedKey === 'port' ? '복사 실패 — 직접 선택해 복사하세요' : '포트 복사'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                id="btnCopyInviteShare"
                disabled={inviteBlocked}
                onClick={handleCopyShare}
                className="inline-flex h-11 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl bg-emerald-700 px-4 text-[13px] font-semibold text-white shadow-primary transition-all hover:bg-emerald-800 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
              >
                {copiedInvite ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                <span>
                  {copiedInvite
                    ? '초대 메시지 복사됨'
                    : copyFailedKey === 'share'
                    ? '복사 실패 — 문구를 직접 선택해 복사하세요'
                    : '친구 공유용 초대 문구 통째로 복사'}
                </span>
              </button>

              <a
                href={inviteBlocked ? undefined : deepLink}
                aria-disabled={inviteBlocked}
                onClick={(e) => {
                  if (inviteBlocked) e.preventDefault();
                }}
                className={`inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-xl border border-hairline bg-white px-4 text-[13px] font-medium text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:border-slate-300 hover:bg-slate-50 sm:text-sm ${
                  inviteBlocked ? 'pointer-events-none opacity-40' : ''
                }`}
              >
                <ExternalLink className="h-4 w-4" />
                <span>모바일 마크 바로 실행 링크</span>
              </a>
            </div>
          </div>
        </div>

        {/* Right: QR Code Card */}
        <div className="lg:col-span-5">
          <div className="flex flex-col items-center space-y-4 rounded-2xl border border-hairline bg-white p-5 text-center shadow-card sm:p-6">
            <div className="space-y-1">
              <h3 className="font-display text-lg font-semibold tracking-tight text-slate-900">
                {config.serverName}
              </h3>
              <p className="text-xs text-slate-500">
                스마트폰 기본 카메라로 스캔하면 마인크래프트에 서버가 바로 추가됩니다
              </p>
            </div>

            <div className="rounded-2xl border border-hairline bg-white p-4 shadow-card">
              {inviteBlocked ? (
                <div className="flex h-52 w-52 items-center justify-center px-4 text-center text-xs font-semibold text-red-500">
                  부적절한 표현이 있어 QR 초대 링크를 만들 수 없습니다
                </div>
              ) : qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="모바일 마인크래프트 서버 자동 추가 QR 코드"
                  className="h-52 w-52"
                />
              ) : (
                <div className="flex h-52 w-52 items-center justify-center text-xs text-slate-400">
                  QR 생성 중...
                </div>
              )}
            </div>

            <div className="w-full break-words rounded-xl border border-hairline bg-slate-50/70 p-3 text-left font-mono text-[11px] leading-relaxed text-slate-600">
              {inviteBlocked ? '초대 링크를 만들 수 없습니다.' : deepLink}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
