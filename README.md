# My-APP — FINAL production-grade bundle

Full stack after Categories A–G + I, gap fixes, world-class CI/ops artifacts.

## Layout
- `backend/` — Rust API, migrations, tests, scripts, deploy, docs
- `dashboard/` — React operator console
- `android/` — Kotlin agent
- `docs/` — ops / security (also under backend/docs)
- `.github/workflows/` — ci, nightly-e2e, release-slsa

## Quick start
```bash
cd backend
./scripts/onboard_operator.sh admin@you.com 'StrongPass123!'
cargo run
cd ../dashboard && npm ci && npm run dev
```

## Prove
```bash
cd backend
cargo test --tests
./scripts/e2e_full.sh
./scripts/run_all_tests.sh
```

See `backend/docs/WORLD_CLASS_CHECKLIST.md` and `docs/OPS_INDEX.md`.
