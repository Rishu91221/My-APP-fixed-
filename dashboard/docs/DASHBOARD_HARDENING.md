# Category F — Dashboard hardening

| ID | Control | Status |
|----|---------|--------|
| F-1 | Strict CSP | `index.html` meta + `nginx.conf` |
| F-2 | X-Frame-Options / frame-ancestors | DENY / `frame-ancestors 'none'` |
| F-3 | HSTS | nginx (TLS terminator) |
| F-4 | Referrer-Policy | no-referrer |
| F-5 | Permissions-Policy | camera/mic/geo disabled |
| F-6 | SRI | no third-party CDN scripts (self-hosted Vite build) |
| F-7 | HttpOnly cookies | optional; default remains Bearer in memory/sessionStorage — use cookie mode only with F-9 |
| F-8 | Idle timeout | client `IDLE_TIMEOUT_MS` + SessionWatchdog; server JWT TTL |
| F-9 | CSRF | N/A for Bearer; enable with cookie mode |
| F-10 | Type-to-confirm | DELETE on revoke, DESTRUCT on destructive tasks |
| F-11 | Client audit | `clientAudit()` buffer + CustomEvent |
| F-12 | Playwright destructive tests | `tests/e2e/destructive.spec.ts` |
| F-13 | a11y | semantic labels on confirms; run Lighthouse separately in CI |
| F-14 | Browser matrix | Playwright chromium/firefox/webkit projects |
| F-15 | crypto.subtle gate | `browserSupport.ts` unsupported page |

## Verify
```bash
npm run build
docker build -t operator-dashboard .
npx playwright test --project=chromium
```
