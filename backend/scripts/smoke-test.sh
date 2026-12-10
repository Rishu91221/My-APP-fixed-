#!/usr/bin/env bash
# Lightweight smoke: proves process is up and auth works.
set -euo pipefail

BASE_URL="${BASE_URL:-http://127.0.0.1:8080}"
EMAIL="${OPERATOR_EMAIL:-admin@platform.local}"
PASSWORD="${OPERATOR_PASSWORD:-ChangeMeStrongPassword123!}"

echo "1. /healthz (liveness)..."
HZ=$(curl -fsS "${BASE_URL}/healthz")
echo "$HZ" | grep -Eq '"status"[[:space:]]*:[[:space:]]*"(ok|healthy)"'

echo "2. /readyz (readiness)..."
# May be 503 if deps down — still must return JSON
RZ_CODE=$(curl -s -o /tmp/readyz.json -w "%{http_code}" "${BASE_URL}/readyz" || true)
echo "   status=$RZ_CODE body=$(cat /tmp/readyz.json)"
grep -q "db" /tmp/readyz.json

echo "3. Login..."
LOGIN_JSON=$(curl -fsS -X POST "${BASE_URL}/api/v1/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${EMAIL}\",\"password\":\"${PASSWORD}\"}")

# MFA challenge returns challenge_token; full session returns token
TOKEN=$(echo "$LOGIN_JSON" | python3 -c "
import sys, json
d=json.load(sys.stdin)
print(d.get('token') or d.get('access_token') or '')
")
if [ -z "$TOKEN" ]; then
  echo "Login did not return a session token (MFA challenge?). Body: $LOGIN_JSON"
  echo "Set OPERATOR with MFA already verified path or complete MFA in e2e_full.sh"
  exit 1
fi

echo "4. /api/v1/auth/me..."
curl -fsS "${BASE_URL}/api/v1/auth/me" \
  -H "Authorization: Bearer ${TOKEN}" | grep -q "$EMAIL"

echo "5. List devices..."
curl -fsS "${BASE_URL}/api/v1/devices" \
  -H "Authorization: Bearer ${TOKEN}" | grep -Eq 'devices|\[\]'

echo "Smoke test passed against ${BASE_URL}"
