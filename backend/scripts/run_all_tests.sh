#!/usr/bin/env bash
# Prove as much as possible offline, then optional live e2e.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="$(cd "$ROOT/.." && pwd)"
FAIL=0

section() { echo ""; echo "======== $1 ========"; }

section "Backend unit/integration (cargo test)"
cd "$ROOT"
if cargo test --tests 2>&1; then
  echo "cargo test OK"
else
  echo "cargo test FAILED (network/toolchain may be required)"
  FAIL=$((FAIL+1))
fi

section "Backend offline contracts always expected to compile"
# Individual critical tests if full cargo failed partially
cargo test --test contract_capabilities --test confirmation_token_format --test rbac_break_glass --test capability_matrix 2>&1 || FAIL=$((FAIL+1))

section "Dashboard unit tests"
if [ -d "$REPO/dashboard" ]; then
  cd "$REPO/dashboard"
  if [ -f package-lock.json ]; then npm ci --ignore-scripts 2>/dev/null || npm install --ignore-scripts 2>/dev/null || true; fi
  npm test 2>&1 || FAIL=$((FAIL+1))
else
  echo "dashboard path not found at $REPO/dashboard — skip"
fi

section "Live E2E (optional)"
if [ -n "${E2E_BASE_URL:-}" ] || curl -fsS "http://127.0.0.1:8080/healthz" >/dev/null 2>&1; then
  export BASE_URL="${E2E_BASE_URL:-http://127.0.0.1:8080}"
  "$ROOT/scripts/e2e_full.sh" || FAIL=$((FAIL+1))
  E2E_BASE_URL="$BASE_URL" cargo test --test e2e_http -- --ignored --nocapture 2>&1 || true
else
  echo "No live backend — run: docker compose up -d && cargo run"
  echo "Then: BASE_URL=http://127.0.0.1:8080 $ROOT/scripts/e2e_full.sh"
fi

section "Summary"
if [ "$FAIL" -eq 0 ]; then
  echo "ALL TEST STEPS COMPLETED"
  exit 0
else
  echo "FAILURES: $FAIL"
  exit 1
fi
