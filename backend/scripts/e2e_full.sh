#!/usr/bin/env bash
# End-to-end functional proof against a live backend (+ optional dashboard).
# Usage:
#   OPERATOR_EMAIL=... OPERATOR_PASSWORD=... MFA_CODE=123456 ./scripts/e2e_full.sh
set -euo pipefail

BASE_URL="${BASE_URL:-http://127.0.0.1:8080}"
EMAIL="${OPERATOR_EMAIL:-admin@platform.local}"
PASSWORD="${OPERATOR_PASSWORD:-ChangeMeStrongPassword123!}"
MFA_CODE="${MFA_CODE:-}"
DASH_URL="${DASH_URL:-http://127.0.0.1:5173}"

PASS=0
FAIL=0
skip() { echo "  SKIP: $1"; }
ok() { echo "  OK: $1"; PASS=$((PASS+1)); }
bad() { echo "  FAIL: $1"; FAIL=$((FAIL+1)); }

json_field() {
  python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null || true
}

echo "=== E2E against $BASE_URL ==="

echo "[1] Health"
if curl -fsS "$BASE_URL/healthz" | grep -Eq 'ok|healthy'; then ok healthz; else bad healthz; fi

echo "[2] Ready"
CODE=$(curl -s -o /tmp/rz.json -w "%{http_code}" "$BASE_URL/readyz" || echo 000)
if grep -q db /tmp/rz.json 2>/dev/null; then ok "readyz body ($CODE)"; else bad readyz; fi

echo "[3] Metrics"
if curl -fsS "$BASE_URL/metrics" | head -c 20 | grep -q .; then ok metrics; else bad metrics; fi

echo "[4] Auth login"
LOGIN=$(curl -sS -X POST "$BASE_URL/api/v1/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" || true)
TOKEN=$(echo "$LOGIN" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('token') or '')" 2>/dev/null || true)
CHAL=$(echo "$LOGIN" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('challenge_token') or '')" 2>/dev/null || true)

if [ -n "$CHAL" ] && [ -n "$MFA_CODE" ]; then
  echo "  MFA challenge present — verifying..."
  MFA_JSON=$(curl -sS -X POST "$BASE_URL/api/v1/auth/mfa/verify" \
    -H "Content-Type: application/json" \
    -d "{\"challenge_token\":\"$CHAL\",\"code\":\"$MFA_CODE\"}" || true)
  TOKEN=$(echo "$MFA_JSON" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('token') or '')" 2>/dev/null || true)
fi

if [ -n "$TOKEN" ]; then ok login; else bad "login (set MFA_CODE if required)"; fi
AUTH="Authorization: Bearer ${TOKEN:-invalid}"

echo "[5] auth/me"
if [ -n "$TOKEN" ] && curl -fsS "$BASE_URL/api/v1/auth/me" -H "$AUTH" | grep -q email; then ok me; else bad me; fi

echo "[6] Devices list"
if [ -n "$TOKEN" ] && curl -fsS "$BASE_URL/api/v1/devices" -H "$AUTH" >/tmp/devices.json; then ok devices_list; else bad devices_list; fi

echo "[7] Enroll device"
OP_PUB=$(python3 -c "print('ab'*32)")
ENROLL=$(curl -sS -X POST "$BASE_URL/api/v1/devices" -H "$AUTH" -H "Content-Type: application/json" \
  -d "{\"label\":\"e2e-device\",\"platform\":\"android\",\"operator_pub_hex\":\"$OP_PUB\",\"server_url\":\"$BASE_URL\"}" || true)
DEVICE_ID=$(echo "$ENROLL" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('id') or d.get('device',{}).get('id') or '')" 2>/dev/null || true)
if [ -n "$DEVICE_ID" ]; then ok "enroll $DEVICE_ID"; else bad "enroll ($ENROLL)"; fi

echo "[8] Create task (ping)"
if [ -n "$DEVICE_ID" ] && [ -n "$TOKEN" ]; then
  TASK=$(curl -sS -X POST "$BASE_URL/api/v1/tasks" -H "$AUTH" -H "Content-Type: application/json" \
    -d "{\"device_id\":\"$DEVICE_ID\",\"capability\":\"ping\",\"priority\":5,\"payload\":{}}" || true)
  TASK_ID=$(echo "$TASK" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('id') or '')" 2>/dev/null || true)
  if [ -n "$TASK_ID" ]; then ok "task $TASK_ID"; else bad "task create ($TASK)"; fi
else
  skip task
fi

echo "[9] Get task"
if [ -n "${TASK_ID:-}" ]; then
  if curl -fsS "$BASE_URL/api/v1/tasks/$TASK_ID" -H "$AUTH" | grep -q "$TASK_ID"; then ok get_task; else bad get_task; fi
else skip get_task; fi

echo "[10] Audit list + verify"
if [ -n "$TOKEN" ]; then
  curl -fsS "$BASE_URL/api/v1/audit?limit=5" -H "$AUTH" >/tmp/audit.json && ok audit_list || bad audit_list
  curl -fsS "$BASE_URL/api/v1/audit/verify" -H "$AUTH" >/tmp/av.json && ok audit_verify || bad audit_verify
else skip audit; fi

echo "[11] Deadman status"
if [ -n "$TOKEN" ]; then
  curl -fsS "$BASE_URL/api/v1/deadman/status" -H "$AUTH" >/tmp/dm.json && ok deadman || bad deadman
else skip deadman; fi

echo "[12] Loot list"
if [ -n "$TOKEN" ]; then
  curl -fsS "$BASE_URL/api/v1/loot" -H "$AUTH" >/tmp/loot.json && ok loot || bad loot
else skip loot; fi

echo "[13] Unauthorized without token"
CODE=$(curl -s -o /dev/null -w "%{http_code}" "$BASE_URL/api/v1/devices" || true)
if [ "$CODE" = "401" ] || [ "$CODE" = "403" ]; then ok unauth_guard; else bad "unauth_guard got $CODE"; fi

echo "[14] Dashboard (optional)"
if curl -fsS -o /dev/null -w "%{http_code}" "$DASH_URL" 2>/dev/null | grep -qE '200|304'; then ok dashboard; else skip "dashboard not up"; fi

echo ""
echo "=== E2E summary: PASS=$PASS FAIL=$FAIL ==="
if [ "$FAIL" -gt 0 ]; then exit 1; fi
exit 0
