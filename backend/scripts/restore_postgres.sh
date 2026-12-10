#!/usr/bin/env bash
# D-1 / D-2: restore from pg_dump custom format. PITR requires WAL archive + base backup (see docs).
set -euo pipefail

DUMP="${1:?usage: $0 <platform.dump>}"
: "${DATABASE_URL:=postgres://platform:platform_pass@127.0.0.1:5432/platform_c2}"

echo "Restoring $DUMP into DATABASE_URL"
pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" "$DUMP"
echo "Restore finished. Run: sqlx migrate run && cargo run --bin verify_audit"
