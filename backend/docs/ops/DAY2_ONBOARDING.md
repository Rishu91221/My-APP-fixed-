# G-12 — Day-2 onboarding

## First week checklist
- [ ] Read `docs/RUNTIME_HARDENING.md`, `DISASTER_RECOVERY.md`, runbooks
- [ ] Obtain: VPN, kube context, Vault path, GHCR pull, on-call tool
- [ ] Deploy staging stack via compose; run `scripts/smoke-test.sh`
- [ ] Practice: backup → restore drill (`scripts/dr_drill.sh`)
- [ ] Practice: `verify_audit`, mint operator, revoke device
- [ ] Shadow one on-call shift

## Deploy
See root README + `docker-compose.yml`. Prod: image from release-slsa workflow.

## Debug
- Logs: JSON stdout → SIEM
- Metrics: `/metrics`
- Trace: `X-Request-Id`

## Roll back
`docs/ops/ROLLBACK.md`
