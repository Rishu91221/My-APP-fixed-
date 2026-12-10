#!/usr/bin/env bash
# D-5: enable versioning + governance retention on audit bucket (MinIO / S3).
set -euo pipefail
ENDPOINT="${S3_ENDPOINT:-http://127.0.0.1:9000}"
ACCESS="${S3_ACCESS_KEY:-minioadmin}"
SECRET="${S3_SECRET_KEY:-minioadmin}"
LOOT_BUCKET="${S3_BUCKET:-platform-loot}"
AUDIT_BUCKET="${AUDIT_BUCKET:-platform-audit}"

mc alias set local "$ENDPOINT" "$ACCESS" "$SECRET"
mc mb -p "local/${LOOT_BUCKET}" || true
mc mb -p "local/${AUDIT_BUCKET}" || true
mc version enable "local/${LOOT_BUCKET}"
mc version enable "local/${AUDIT_BUCKET}"
# Object Lock requires bucket created with --with-lock on some providers; MinIO governance retention:
mc retention set --default GOVERNANCE "${AUDIT_RETENTION_DAYS:-30}d" "local/${AUDIT_BUCKET}" || true
echo "D-5 versioning enabled on ${LOOT_BUCKET} and ${AUDIT_BUCKET}"
