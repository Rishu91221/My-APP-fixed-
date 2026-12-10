# World-class checklist — implementation status

| Item | Status | Location |
|------|--------|----------|
| Blocking CI contracts | Done | `.github/workflows/ci.yml` |
| Nightly E2E | Done | `.github/workflows/nightly-e2e.yml` |
| Play Integrity hook + remote verify | Done | `src/auth/play_integrity.rs` |
| mTLS guidance | Done | `docs/security/MTLS.md` |
| Threat model | Done | `docs/security/THREAT_MODEL.md` |
| WAL-G backup script | Done | `scripts/walg_backup.sh` |
| Canary rollout manifest | Done | `deploy/k8s/canary.yaml` |
| SLO / burn alerts | Done | `deploy/slo/slo_rules.yml` |
| Status page stub | Done | `deploy/status/index.html` |
| Operator onboarding | Done | `scripts/onboard_operator.sh` |
| Audit immutable export | Done | `GET /api/v1/audit/export` + dashboard |
| Deletion certificate | Done | erase response |
| Stream reconnect | Existing | `ReconnectingStreamClient` |
| DR drill | Existing | `scripts/dr_drill.sh` |

## Operator still configures
- Google Play Integrity project + API key
- Real TLS cert pins on Android / nginx
- Multi-AZ managed Postgres
- Status page hosting / Statuspage.io account
