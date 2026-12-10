# G-3 — Incident response plan

## Severity
| SEV | Definition | Response |
|-----|------------|----------|
| SEV-1 | Data breach, audit break, deadman fire, total outage | All-hands, executive notify |
| SEV-2 | Partial outage, elevated 5xx, single region | On-call + eng lead |
| SEV-3 | Degraded performance, non-critical feature | On-call next business hours |

## Roles
- **Incident Commander (IC):** declares SEV, owns timeline
- **Comms:** status page + internal updates every 30m for SEV-1/2
- **Ops:** execute runbooks
- **Security:** forages auth/audit/key incidents

## Phases
1. Detect → 2. Triage → 3. Contain → 4. Eradicate → 5. Recover → 6. Postmortem (G-4)

## Containment cheatsheet
- Revoke JWTs (logout-all / redis denylist)
- Disable operator accounts
- Pause task dispatch (feature flag / scale workers to 0)
- Rotate JWT signing key if token theft suspected
