/** F-15: require WebCrypto + basic modern APIs before mounting the app. */
export function checkBrowserSupport(): { ok: true } | { ok: false; reason: string } {
  if (typeof window === 'undefined') {
    return { ok: false, reason: 'Not a browser environment' };
  }
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return {
      ok: false,
      reason:
        'This console requires Web Crypto (crypto.subtle). Use a current Chrome, Firefox, Safari, or Edge build over HTTPS or localhost.',
    };
  }
  if (typeof TextEncoder === 'undefined' || typeof TextDecoder === 'undefined') {
    return { ok: false, reason: 'TextEncoder/TextDecoder missing' };
  }
  if (typeof WebSocket === 'undefined') {
    return { ok: false, reason: 'WebSocket API missing' };
  }
  return { ok: true };
}

export function renderUnsupportedPage(reason: string): void {
  const root = document.getElementById('root');
  if (!root) return;
  root.innerHTML = `
    <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0B0F17;color:#F1F5F9;font-family:ui-monospace,monospace;padding:24px;text-align:center">
      <div style="max-width:480px">
        <h1 style="font-size:18px;margin-bottom:12px;color:#F43F5E">Unsupported browser</h1>
        <p style="font-size:13px;line-height:1.5;color:#94A3B8">${reason}</p>
        <p style="font-size:12px;margin-top:16px;color:#64748B">Required: Chrome 111+, Firefox 118+, Safari 17+, Edge 111+ with WebCrypto.</p>
      </div>
    </div>
  `;
}
