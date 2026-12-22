import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, ExternalLink, Smartphone, Monitor } from 'lucide-react';
import type { ServerConfig } from '../types/server';
import { buildBedrockDeepLink } from '../utils/configGenerator';
import { detectProfanity, formatProfanityMatches } from '../utils/profanityFilter';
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

  useEffect(() => {
    setBedrockInvitePort(config.bedrockPort);
  }, [config.bedrockPort]);

  useEffect(() => {
    setJavaInviteAddress(
      config.javaPort === 25565 ? config.publicHost : `${config.publicHost}:${config.javaPort}`
    );
  }, [config.publicHost, config.javaPort]);

  useEffect(() => {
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
  }, [deepLink]);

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

  const hostHasKorean = /[가-힣]/.test(config.publicHost || '');
  const hostProfanity = detectProfanity(config.publicHost);

  const handleCopy = async (key: string, text: string) => {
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
    <div className="space-y-8">
      <section className="border-b border-slate-200 pb-6">
        <p className="text-xs font-medium text-emerald-700">
          QR 스캔 자동 등록 · minecraft:// 딥링크 · 카카오톡/디스코드 공유 카드
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900">
          모바일 친구에게 원클릭 서버 초대장 보내기
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          모바일 마인크래프트는 서버 주소와 포트를 직접 타이핑하기 번거롭습니다. 아래에 서버 공인 IP나 playit.gg 도메인을 입력하면, 휴대폰 카메라로 스캔하자마자 마인크래프트가 실행되며 서버가 자동 저장되는 QR 코드와 링크를 만듭니다.
        </p>
      </section>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        <div className="space-y-6 lg:col-span-7">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <h2 className="font-display text-base font-semibold text-slate-900">
              접속 주소 입력 (친구들에게 알려줄 실제 주소)
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="publicHost" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  모바일 서버 주소 (도메인 / 공인 IP / playit 주소)
                </label>
                <input
                  id="publicHost"
                  type="text"
                  value={config.publicHost}
                  onChange={(e) => onChange((prev) => ({ ...prev, publicHost: e.target.value }))}
                  placeholder="예: 123.45.67.89 또는 myserver.ply.gg"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="inviteBedrockPort" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  모바일 외부 포트
                </label>
                <input
                  id="inviteBedrockPort"
                  type="number"
                  value={bedrockInvitePort}
                  onChange={(e) => setBedrockInvitePort(Number(e.target.value) || 19132)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="javaInviteAddress" className="block text-xs font-semibold text-slate-700 mb-1.5">
                PC 자바 에디션 접속 주소 (playit.gg 사용 시 Java 터널 주소 입력)
              </label>
              <input
                id="javaInviteAddress"
                type="text"
                value={javaInviteAddress}
                onChange={(e) => setJavaInviteAddress(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <Monitor className="h-4 w-4 text-slate-500" />
                  <span>PC 유저 입력 안내</span>
                </div>
                <p className="font-mono text-sm font-semibold text-slate-900 break-all">
                  {javaInviteAddress}
                </p>
                <p className="text-xs text-slate-500">멀티플레이 → 서버 추가 → 서버 주소에 입력</p>
              </div>

              <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 space-y-1.5">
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

            <div className="rounded-lg border border-sky-200 bg-sky-50 p-3.5 text-xs leading-relaxed text-sky-900">
              디스코드·카톡에서는 minecraft:// 링크가 바로 안 열립니다. 아래 [주소 복사]로 마크 앱 '서버 추가'에 직접 넣거나, 브라우저 주소창·QR 스캔으로 열어 주세요.
            </div>

            {hostHasKorean && (
              <div
                id="koreanDomainWarning"
                role="alert"
                className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs font-medium leading-relaxed text-amber-900"
              >
                ⚠ 한글 도메인은 마인크래프트 베드락/딥링크에서 실패할 수 있습니다. 영문 도메인, IP, 또는 Punycode(xn--...) 주소를 권장합니다.
              </div>
            )}

            {hostProfanity.blocked && (
              <div
                id="serverAddressWarning"
                role="alert"
                className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs font-medium leading-relaxed text-amber-900"
              >
                ⚠ 서버 주소에 부적절한 표현(비속어·가족 지칭/패드립 표현)이 포함되어 있습니다. 공개 접속 주소에는 사용하지 않는 것을 권장합니다.
                {hostProfanity.matches.length > 0 && (
                  <span className="ml-1 font-normal">(감지: {formatProfanityMatches(hostProfanity.matches)})</span>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                id="btnCopyServerAddress"
                onClick={() => handleCopy('address', (config.publicHost || '').trim())}
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-600 bg-white px-3.5 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 whitespace-nowrap cursor-pointer"
              >
                {copiedKey === 'address' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                <span>{copiedKey === 'address' ? '서버 주소 복사됨' : copyFailedKey === 'address' ? '복사 실패 — 직접 선택해 복사하세요' : '서버 주소 복사'}</span>
              </button>
              <button
                type="button"
                id="btnCopyServerPort"
                onClick={() => handleCopy('port', String(bedrockInvitePort))}
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-600 bg-white px-3.5 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 whitespace-nowrap cursor-pointer"
              >
                {copiedKey === 'port' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                <span>{copiedKey === 'port' ? '포트 복사됨' : copyFailedKey === 'port' ? '복사 실패 — 직접 선택해 복사하세요' : '포트 복사'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                id="btnCopyInviteShare"
                onClick={handleCopyShare}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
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
                href={deepLink}
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-600 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
              >
                <ExternalLink className="h-4 w-4" />
                <span>모바일 마크 바로 실행 링크</span>
              </a>
            </div>
          </div>
        </div>

        {/* Right: QR Code Card */}
        <div className="lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col items-center text-center space-y-4">
            <div className="space-y-1">
              <h3 className="font-display text-lg font-semibold text-slate-900">
                {config.serverName}
              </h3>
              <p className="text-xs text-slate-500">
                스마트폰 기본 카메라로 스캔하면 마인크래프트에 서버가 바로 추가됩니다
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              {qrDataUrl ? (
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

            <div className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-left font-mono text-xs text-slate-700 break-words">
              {deepLink}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
