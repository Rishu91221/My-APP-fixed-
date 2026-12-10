# End-to-end test guide

## What proves the system works

| Layer | Command | Proves |
|-------|---------|--------|
| Backend offline | `cargo test --tests` | crypto, RBAC, allowlist, audit canonical JSON, confirmation tokens |
| Contract | `cargo test --test contract_capabilities` | Android ↔ backend capability parity |
| Dashboard offline | `cd dashboard && npm test` | types, browser gate, client audit, capability contract |
| Live smoke | `./scripts/smoke-test.sh` | process up + login + me + devices |
| Live full E2E | `./scripts/e2e_full.sh` | health, ready, metrics, auth, enroll, task, audit, deadman, loot, unauth |
| Master | `./scripts/run_all_tests.sh` | all of the above when environment allows |

## Live E2E prerequisites

```bash
cd backend
docker compose up -d
# real keys in .env
cargo run &
# seed operator: cargo run --bin mint_operator -- ...
export OPERATOR_EMAIL=...
export OPERATOR_PASSWORD=...
export MFA_CODE=123456   # if MFA enabled
./scripts/e2e_full.sh
```

## CI

`.github/workflows/ci.yml` runs backend tests, dashboard tests, android unit tests.
