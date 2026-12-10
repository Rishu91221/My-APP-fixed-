# G-9 — SLA definition (template)

| Metric | Target | Measurement |
|--------|--------|-------------|
| API availability | 99.9% monthly | successful non-5xx excluding client errors |
| Readiness | `/readyz` success from probes | k8s metrics |
| Task dispatch latency (p95) | < 5s enqueue | metrics histogram |
| Audit durability | RPO ≤ 1 min | WAL archive lag |
| Support response (SEV-1) | 15 min | on-call ack |

Credits/remedies: define contractually with customers.
