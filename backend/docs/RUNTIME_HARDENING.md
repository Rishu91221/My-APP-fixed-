# Category C — Runtime defense-in-depth

| ID | Control | Implementation |
|----|---------|----------------|
| C-1 | Secrets | SECRET_DIR + env (`src/secrets.rs`) |
| C-2 | Key rotation | docs/KEY_ROTATION.md + rotate_dek |
| C-3 | Edge rate limits | deploy/nginx/platform.conf |
| C-4 | Body limits | nginx 2m + axum 2MiB |
| C-5 | Timeouts | TimeoutLayer 30s |
| C-6 | DB pools | db + db_read (DATABASE_READ_URL) |
| C-7 | Audit forward | AUDIT_FORWARD_URL (optional HTTP) |
| C-8 | WAF headers | nginx security headers |
| C-9 | mTLS data plane | TLS URLs for Postgres/Redis/NATS in prod |
| C-10 | Tracing | JSON logs + X-Request-Id |
| C-11 | SIEM | ship stdout JSON |
| C-12 | Alerts | deploy/prometheus/platform_alerts.yml |
| C-13 | /readyz | DB+Redis readiness |
| C-14 | Graceful shutdown | SIGTERM + CancellationToken |
| C-15 | Stream backpressure | lag drop + metrics |
| C-16 | Catch panic | CatchPanicLayer |
| C-17 | Admin audit | audit::record_event on mutations |
| C-18 | Break-glass | RBAC role break_glass |

## K8s probes
livenessProbe: /healthz
readinessProbe: /readyz
