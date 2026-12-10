# Category I — Testing beyond unit/integration

| ID | Area | Artifact |
|----|------|----------|
| I-1 | Fuzz JSON / shares | `fuzz/fuzz_targets/fuzz_canonical_json.rs` |
| I-2 | Fuzz ratchet | `fuzz/fuzz_targets/fuzz_ratchet.rs` |
| I-3 | Fuzz audit chain shapes | same + `tests/regression_audit_bugs.rs` |
| I-4 | Load testing | `loadtest/pollers.js` (k6) |
| I-5 | Chaos | `chaos/README.md` |
| I-6 | Penetration test | Engage external firm on staging annually |
| I-7 | Red-team | Scoped exercise: device compromise → pivot limits |
| I-8 | Android adversarial | Rooted device, Frida, SecurityGuard reports |
| I-9 | Audit bug regression | `tests/regression_audit_bugs.rs` |
| I-10 | Dashboard snapshots | `dashboard/tests/unit/*` + Playwright |

## Commands
```bash
# Unit / integration
cargo test

# Fuzz (nightly)
cargo install cargo-fuzz
cargo +nightly fuzz run fuzz_canonical_json -- -max_total_time=60

# Load
k6 run loadtest/pollers.js

# Dashboard
cd ../dashboard && npm test && npx playwright test --project=chromium
```

## I-6 / I-7 / I-8 (organizational)
Not automated here. Schedule:
- Annual external pen test on staging
- Red-team tabletop + limited live probe
- Android: Frida attach attempts must be detected by E-4 hooks on release builds
