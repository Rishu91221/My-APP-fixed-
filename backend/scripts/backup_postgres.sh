#!/usr/bin/env bash
# D-1: logical + base backup to a destination directory (S3-compatible via AWS CLI optional).
set -euo pipefail

DEST="${BACKUP_DEST:-./backups/postgres}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="${DEST}/${STAMP}"
mkdir -p "$OUT"

: "${DATABASE_URL:=postgres://platform:platform_pass@127.0.0.1:5432/platform_c2}"

echo "D-1 backup → $OUT"
pg_dump "$DATABASE_URL" --format=custom --file="${OUT}/platform.dump"
pg_dump "$DATABASE_URL" --format=plain --file="${OUT}/platform.sql"
echo "$STAMP" > "${OUT}/TIMESTAMP"
sha256sum "${OUT}/platform.dump" > "${OUT}/platform.dump.sha256"

if [ -n "${BACKUP_S3_URI:-}" ]; then
  aws s3 cp --recursive "$OUT" "${BACKUP_S3_URI%/}/${STAMP}/"
  echo "Uploaded to $BACKUP_S3_URI/$STAMP"
fi

echo "Backup complete: $OUT"
