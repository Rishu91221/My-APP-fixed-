#!/usr/bin/env bash
# Production Postgres continuous backup helper (WAL-G).
# Requires: wal-g binary, AWS/S3 credentials, PGDATA
set -euo pipefail
: "${WALG_S3_PREFIX:?set WALG_S3_PREFIX=s3://bucket/path}"
: "${PGDATA:=/var/lib/postgresql/data}"

echo "WAL-G backup to $WALG_S3_PREFIX"
wal-g backup-push "$PGDATA"
wal-g backup-list
