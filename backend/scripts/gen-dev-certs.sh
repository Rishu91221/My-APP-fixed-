#!/usr/bin/env bash
set -euo pipefail

CERT_DIR="${1:-./certs}"
mkdir -p "$CERT_DIR"

openssl req -x509 -newkey rsa:4096 -sha256 -days 365 -nodes \
  -keyout "$CERT_DIR/dev-key.pem" \
  -out "$CERT_DIR/dev-cert.pem" \
  -subj "/CN=localhost/O=PlatformDev"

echo "Generated development TLS cert & key in $CERT_DIR"
echo "Sample 32-byte hex master key: $(openssl rand -hex 32)"
echo "Sample 32-byte hex X3DH PSK:  $(openssl rand -hex 32)"
