/**
 * 클립보드 복사 유틸리티.
 * - navigator.clipboard.writeText(...) 실패(권한 거부 · 비보안 LAN · 인앱 WebView)를
 *   예외 처리하고, 안 되면 textarea + execCommand('copy') 로 한 번 더 시도한다.
 * - 성공 여부를 boolean 으로 돌려주어 UI 가 '복사 실패' 등으로 안내할 수 있게 한다.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 아래 폴백 시도
  }
  try {
    if (typeof document === 'undefined') return false;
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '0';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
