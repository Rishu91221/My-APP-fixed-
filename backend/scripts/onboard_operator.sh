#!/usr/bin/env bash
# One-command operator onboarding for staging/prod bootstrap.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

EMAIL="${1:-admin@platform.local}"
PASSWORD="${2:-ChangeMeStrongPassword123!}"
ROLE="${3:-admin}"

echo "=== Operator onboarding ==="
echo "Email: $EMAIL Role: $ROLE"

if [ ! -f .env ]; then
  echo "Creating .env from example..."
  cp .env.example .env
  # Generate keys if still zeroed
  if grep -q 'MASTER_KEY_B64=AAAA' .env 2>/dev/null; then
    MK=$(openssl rand -base64 32)
    JK=$(openssl rand -base64 32)
    XK=$(openssl rand -base64 32)
    PK=$(openssl rand -base64 32)
    sed -i "s|MASTER_KEY_B64=.*|MASTER_KEY_B64=$MK|" .env
    sed -i "s|JWT_SIGNING_KEY_B64=.*|JWT_SIGNING_KEY_B64=$JK|" .env
    sed -i "s|X3DH_PSK_B64=.*|X3DH_PSK_B64=$XK|" .env
    sed -i "s|DEVICE_HMAC_PEPPER_B64=.*|DEVICE_HMAC_PEPPER_B64=$PK|" .env
    echo "Generated cryptographic keys into .env"
  fi
fi

docker compose up -d postgres redis nats minio 2>/dev/null || true
sleep 3

echo "Minting operator via mint_operator binary (if available)..."
if cargo run --bin mint_operator -- --email "$EMAIL" --password "$PASSWORD" --role "$ROLE" 2>/dev/null; then
  echo "Operator minted."
else
  echo "mint_operator failed or needs flags — use dashboard Settings → Create operator after first admin exists."
fi

echo "Next:"
echo "  1. cargo run"
echo "  2. Open dashboard, login, complete MFA"
echo "  3. Enroll device (QR)"
echo "  4. ./scripts/e2e_full.sh"
