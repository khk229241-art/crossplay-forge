/**
 * adaptive_tuner.py 서버 브리지(`server-pack/mobile_bridge.py` 의 `/api/adaptive/*`) 호출 래퍼.
 *
 * - 정적 GitHub Pages(*.github.io)에는 백엔드가 없으므로 어떤 요청도 보내지 않고 null 을 돌려줍니다.
 *   (그 경우 AdaptiveModePanel / AiControlCenterTab 은 즉시 브라우저 규칙 미러로 미리보기를 계산합니다)
 * - 다른 호스트에서도 백엔드가 없거나 실패하면 예외를 던지지 않고 null 을 돌려줘
 *   같은 로컬 규칙 미러로 자연스럽게 폴백합니다.
 * - `api_key` 는 요청 본문에만 쓰며 저장·로그·응답에 남기지 않습니다.
 */
import type { AdaptivePlan, AiControlState } from '../components/aiControlStore';

export function isAdaptiveBackendHost(): boolean {
  if (typeof window === 'undefined') return false;
  return !/\.github\.io$/i.test(window.location.hostname);
}

async function postAdaptiveJson<T>(path: string, body: unknown): Promise<T | null> {
  if (!isAdaptiveBackendHost()) return null;
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('json')) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** POST /api/adaptive/preview → propose_plan(...) 결과(plan). 실패 시 null → 로컬 규칙 미러 사용 */
export async function requestAdaptivePreview({ state }: { state: AiControlState }): Promise<AdaptivePlan | null> {
  const plan = await postAdaptiveJson<AdaptivePlan>('/api/adaptive/preview', {
    mode: state.mode,
    profile: state.profile,
    opt_in_ai_delegate: state.optInAiDelegate,
    no_cap: state.noCap,
    budget: state.budget,
    auto_diagnose: state.autoDiagnose,
    errors: [],
    ai: {
      provider: state.provider,
      model: state.model,
      base_url: state.baseUrl,
      no_cap: state.noCap,
      api_key: state.apiKey || undefined,
    },
  });
  return plan;
}

/** POST /api/adaptive/apply → apply_plan(plan, SERVER_DIR, dry_run=False, ...) 결과 */
export async function requestAdaptiveApply(
  plan: AdaptivePlan,
  { state }: { state: AiControlState },
): Promise<{ backupId?: string; message?: string } | null> {
  const res = await postAdaptiveJson<{ ok?: boolean; backup_id?: string | null; message?: string }>(
    '/api/adaptive/apply',
    {
      plan,
      opt_in_ai_delegate: state.optInAiDelegate,
    },
  );
  if (!res || res.ok === false) return null;
  return { backupId: res.backup_id || undefined, message: res.message };
}

/** POST /api/adaptive/rollback → rollback(SERVER_DIR, backup_id) */
export async function requestAdaptiveRollback(backupId: string | null): Promise<void> {
  await postAdaptiveJson('/api/adaptive/rollback', backupId ? { backup_id: backupId } : {});
}
