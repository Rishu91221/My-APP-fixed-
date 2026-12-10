#!/usr/bin/env bash
# Category B-9: sign a container image with cosign (keyless OIDC in CI, or key pair locally).
set -euo pipefail
IMAGE="${1:?usage: $0 <image@digest-or-tag>}"

if ! command -v cosign >/dev/null 2>&1; then
  echo "Install cosign: https://docs.sigstore.dev/cosign/installation/"
  exit 1
fi

if [ -n "${COSIGN_KEY:-}" ]; then
  cosign sign --key "$COSIGN_KEY" "$IMAGE"
else
  # Keyless (Fulcio) — works on GitHub Actions with id-token: write
  COSIGN_YES=true cosign sign --yes "$IMAGE"
fi
echo "Signed $IMAGE"
