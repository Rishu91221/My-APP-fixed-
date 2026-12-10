#!/usr/bin/env bash
# Spin up the local dependency stack, run migrations, start API, onboard operator, run e2e_full.
# Usage: from backend/  ./scripts/bootstrap_e2e.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "==> Starting docker dependencies (postgres, redis, nats, minio)"
docker compose up -d postgres redis nats minio

echo "==> Waiting for healthchecks"
for i in $(seq 1 60); do
  if docker compose exec -T postgres pg_isready -U platform -d platform_c2 >/dev/null 2>&1 \
     && docker compose exec -T redis redis-cli ping 2>/dev/null | grep -q PONG; then
    break
  fi
  sleep 1
done

if [ ! -f .env ]; then
  echo "==> Seeding .env from .env.example with random keys"
  cp .env.example .env
  # Generate real 32-byte keys if placeholders are present
  if command -v openssl >/dev/null 2>&1; then
    gen() { openssl rand -base64 32 | tr -d '\n'; }
    sed -i.bak \
      -e "s|^MASTER_KEY_B64=.*|MASTER_KEY_B64=$(gen)|" \
      -e "s|^JWT_SIGNING_KEY_B64=.*|JWT_SIGNING_KEY_B64=$(gen)|" \
      -e "s|^X3DH_PSK_B64=.*|X3DH_PSK_B64=$(gen)|" \
      -e "s|^DEVICE_HMAC_PEPPER_B64=.*|DEVICE_HMAC_PEPPER_B64=$(gen)|" \
      .env
    rm -f .env.bak
  fi
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

export DATABASE_URL="${DATABASE_URL:-postgres://platform:platform_pass@127.0.0.1:5432/platform_c2}"
export REDIS_URL="${REDIS_URL:-redis://127.0.0.1:6379/}"
export NATS_URL="${NATS_URL:-nats://127.0.0.1:4222}"
export BIND_ADDR="${BIND_ADDR:-0.0.0.0:8080}"
export BASE_URL="${BASE_URL:-http://127.0.0.1:8080}"

echo "==> Building backend"
cargo build --release --bin platform-backend

echo "==> Starting API in background"
pkill -f 'target/release/platform-backend' 2>/dev/null || true
./target/release/platform-backend > /tmp/platform-backend.log 2>&1 &
API_PID=$!
trap 'kill $API_PID 2>/dev/null || true' EXIT

echo "==> Waiting for /healthz"
for i in $(seq 1 60); do
  if curl -fsS "$BASE_URL/healthz" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
curl -fsS "$BASE_URL/healthz" >/dev/null

EMAIL="${OPERATOR_EMAIL:-admin@platform.local}"
PASSWORD="${OPERATOR_PASSWORD:-ChangeMeStrongPassword123!}"

if [ -x ./scripts/onboard_operator.sh ]; then
  echo "==> Onboarding operator $EMAIL (idempotent)"
  ./scripts/onboard_operator.sh "$EMAIL" "$PASSWORD" || true
fi

echo "==> Running e2e_full.sh"
OPERATOR_EMAIL="$EMAIL" OPERATOR_PASSWORD="$PASSWORD" BASE_URL="$BASE_URL" ./scripts/e2e_full.sh

echo "==> Bootstrap E2E complete"
