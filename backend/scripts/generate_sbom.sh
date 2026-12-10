#!/usr/bin/env bash
# Category B-8: generate CycloneDX / SPDX SBOM for the backend crate graph.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
OUT="${1:-sbom.cyclonedx.json}"

if command -v syft >/dev/null 2>&1; then
  syft dir:. -o cyclonedx-json > "$OUT"
  echo "Wrote $OUT via syft"
elif command -v cargo-cyclonedx >/dev/null 2>&1; then
  cargo cyclonedx -f json -o "$OUT"
  echo "Wrote $OUT via cargo-cyclonedx"
else
  echo "Install syft (https://github.com/anchore/syft) or cargo install cargo-cyclonedx"
  exit 1
fi
