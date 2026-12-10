# G-2 — On-call rotation & escalation

## Rotation (fill with real roster)
| Week | Primary | Secondary |
|------|---------|-----------|
| Template | TBD | TBD |

## Escalation policy
1. **0–15 min:** Primary acknowledges alert (PagerDuty/Opsgenie)
2. **15–30 min:** Secondary joins if not acknowledged
3. **30–60 min:** Engineering lead + security for data/audit/deadman incidents
4. **Customer-impacting >1h:** Notify stakeholders per G-3

## Required access
- Prod kube/context or SSH bastion
- Vault / `SECRET_DIR` break-glass (dual control)
- Status page publisher
- Backup bucket read
