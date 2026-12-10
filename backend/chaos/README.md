# I-5 Chaos testing

## Staging only
1. Kill Postgres mid-task: `docker kill platform-postgres` → confirm `/readyz` fails, no silent corruption
2. Kill Redis mid-login: rate-limit/session behaviour documented
3. Partition NATS: streams pause; poll continues
4. Restart backend under load: graceful drain (`SHUTDOWN_DRAIN_SECONDS`)

## Tooling options
- Chaos Mesh / Litmus on Kubernetes
- `docker pause` / `kill` in compose
- Toxiproxy for latency injection

Record results in ops log after each drill.
