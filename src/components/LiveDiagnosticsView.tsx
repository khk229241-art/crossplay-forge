import { useState } from 'react';
import { Activity, CheckCircle2, XCircle } from 'lucide-react';
import type { ServerConfig, ServerPingResponse } from '../types/server';

interface LiveDiagnosticsViewProps {
  config: ServerConfig;
}

/** GitHub Pages(정적 배포)에는 /api/ping-server 백엔드가 없다 — 404 일 때 보여 줄 안내 */
export const STATIC_PING_UNAVAILABLE_MESSAGE =
  '정적 웹페이지에서는 실시간 포트 점검 서버를 쓸 수 없습니다. PC 통합 패키지 v12.3의 방화벽·상태 점검을 이용해 주세요.';

export function LiveDiagnosticsView({ config }: LiveDiagnosticsViewProps) {
  const [host, setHost] = useState(
    config.publicHost && config.publicHost !== 'play.example-server.gg' ? config.publicHost : ''
  );
  const [javaPort, setJavaPort] = useState(config.javaPort);
  const [bedrockPort, setBedrockPort] = useState(config.bedrockPort);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ServerPingResponse | null>(null);

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!host.trim()) {
      setError('테스트할 서버의 도메인 또는 공인 IP를 입력하세요.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ping-server', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host: host.trim(), javaPort, bedrockPort }),
      });
      const contentType = res.headers.get('content-type') || '';
      // 정적 호스팅(GitHub Pages)은 404 HTML 페이지를 돌려준다 → 혼란스러운 파싱 오류 대신 정직하게 안내
      if (res.status === 404 || res.status === 405 || res.status === 501 || !contentType.includes('application/json')) {
        setError(STATIC_PING_UNAVAILABLE_MESSAGE);
        setResult(null);
        return;
      }
      const data = (await res.json()) as ServerPingResponse & { error?: string };
      if (!res.ok) {
        setError(data.error || '진단 요청에 실패했습니다.');
        setResult(null);
      } else {
        setResult(data);
      }
    } catch {
      setError('서버 진단 API 호출 중 네트워크 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      <section className="space-y-3">
        <p className="inline-flex items-start gap-2 break-keep rounded-full border border-hairline bg-white/70 px-3 py-1.5 text-[11px] font-semibold leading-[1.5] text-emerald-700 shadow-[0_1px_0_rgba(15,23,42,0.03)] backdrop-blur-sm sm:items-center sm:py-1">
          <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500 sm:mt-0" aria-hidden="true" />
          실시간 Java TCP 핸드셰이크 · Bedrock UDP(NetherNet) 핑 검사
        </p>
        <h1 className="font-display text-[28px] font-bold leading-[1.14] tracking-[-0.035em] text-slate-900 sm:text-4xl lg:text-[40px]">
          PC · 모바일 서버 접속 가능 여부 실시간 진단
        </h1>
        <p className="max-w-xl text-sm leading-7 text-slate-600 sm:text-[15px]">
          내 컴퓨터에서 서버를 연 뒤 외부에서 모바일 친구가 실제로 들어올 수 있는지 검사합니다. PC 자바 포트(TCP)와 모바일 베드락 포트를 동시에 핑 테스트하여 어느 쪽이 막혔는지 정확히 알려줍니다. (Bedrock 26.60+ NetherNet 은 같은 포트의 TCP·UDP 를 둘 다 씁니다)
        </p>
      </section>

      <form
        onSubmit={handleCheck}
        className="grid grid-cols-1 gap-4 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:grid-cols-12 sm:items-end sm:p-6"
      >
        <div className="sm:col-span-5">
          <label htmlFor="diag-host" className="mb-1.5 block text-xs font-semibold text-slate-700">
            테스트할 서버 주소 (공인 IP · DDNS · playit.gg 도메인)
          </label>
          <input
            id="diag-host"
            type="text"
            value={host}
            onChange={(e) => setHost(e.target.value)}
            placeholder="예: mc.hypixel.net 또는 내서버.ply.gg"
            className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm text-slate-900 shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-colors focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/10"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="diag-java" className="mb-1.5 block text-xs font-semibold text-slate-700">
            PC 포트 (TCP)
          </label>
          <input
            id="diag-java"
            type="number"
            value={javaPort}
            onChange={(e) => setJavaPort(Number(e.target.value) || 25565)}
            className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm tabular-nums text-slate-900 shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-colors focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/10"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="diag-bedrock" className="mb-1.5 block text-xs font-semibold text-slate-700">
            모바일 포트 (TCP+UDP)
          </label>
          <input
            id="diag-bedrock"
            type="number"
            value={bedrockPort}
            onChange={(e) => setBedrockPort(Number(e.target.value) || 19132)}
            className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm tabular-nums text-slate-900 shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-colors focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/10"
          />
        </div>

        <div className="sm:col-span-3">
          <button
            type="submit"
            disabled={loading}
            className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-emerald-700 px-4 text-[13px] font-semibold text-white shadow-primary transition-all hover:bg-emerald-800 active:translate-y-px disabled:opacity-60 sm:text-sm"
          >
            <Activity className="h-4 w-4" />
            <span>{loading ? '연결 확인 중...' : '양방향 접속 테스트'}</span>
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-2xl border border-red-200/80 bg-red-50/80 px-5 py-4 text-sm leading-relaxed text-red-900">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-hairline bg-white p-5 shadow-card">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">종합 진단 결과 · {result.host}</p>
            <p className="mt-1.5 text-base font-semibold text-slate-900">{result.summary}</p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 sm:gap-5">
            {/* Java TCP Result */}
            <div className="space-y-4 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs text-slate-500">PC 자바 에디션 (TCP {result.javaPort})</span>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    {result.java.reachable ? '접속 가능' : '응답 없음'}
                  </h2>
                </div>
                {result.java.reachable ? (
                  <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                ) : (
                  <XCircle className="h-6 w-6 text-red-600" />
                )}
              </div>

              {result.java.reachable ? (
                <dl className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-xs">
                  <div>
                    <dt className="text-slate-500">응답 지연(Latency)</dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                      {result.java.latencyMs ?? '—'} ms
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">접속 인원</dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                      {result.java.playersOnline ?? 0} / {result.java.playersMax ?? 0}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-slate-500">서버 버전 · MOTD</dt>
                    <dd className="mt-0.5 font-mono text-xs text-slate-700 break-words">
                      {result.java.version || 'Unknown'} — {result.java.motd || '(없음)'}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="border-t border-slate-100 pt-3 text-xs text-red-700">
                  {result.java.error}
                </p>
              )}
            </div>

            {/* Bedrock UDP Result */}
            <div className="space-y-4 rounded-2xl border border-hairline bg-white p-5 shadow-card sm:p-6">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs text-slate-500">모바일 베드락 에디션 (UDP+TCP {result.bedrockPort})</span>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    {result.bedrock.reachable ? '모바일 접속 가능' : '모바일 Bedrock 응답 없음'}
                  </h2>
                </div>
                {result.bedrock.reachable ? (
                  <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                ) : (
                  <XCircle className="h-6 w-6 text-red-600" />
                )}
              </div>

              {result.bedrock.reachable ? (
                <dl className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-xs">
                  <div>
                    <dt className="text-slate-500">UDP 응답 지연</dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                      {result.bedrock.latencyMs ?? '—'} ms
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">접속 인원</dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                      {result.bedrock.playersOnline ?? 0} / {result.bedrock.playersMax ?? 0}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-slate-500">베드락 프로토콜 버전 · MOTD</dt>
                    <dd className="mt-0.5 font-mono text-xs text-slate-700 break-words">
                      {result.bedrock.version || 'Geyser Bedrock'} — {result.bedrock.motd || '(없음)'}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="border-t border-slate-100 pt-3 text-xs text-red-700">
                  {result.bedrock.error}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
