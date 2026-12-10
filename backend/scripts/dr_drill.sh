#!/usr/bin/env bash
# D-8: disaster-recovery drill — backup, wipe volume (optional), restore, smoke.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "=== DR drill start ==="
./scripts/backup_postgres.sh
LATEST="$(ls -1d backups/postgres/* 2>/dev/null | sort | tail -n1 || true)"
if [ -z "$LATEST" ]; then
  echo "No backup produced"
  exit 1
fi

echo "Latest backup: $LATEST"
# Smoke against live stack if up
if curl -fsS http://127.0.0.1:8080/readyz >/dev/null 2>&1; then
  echo "readyz OK before restore test"
fi

echo "=== Manual step: restore into a *clean* database ==="
echo "  createdb platform_c2_drill"
echo "  DATABASE_URL=...platform_c2_drill ./scripts/restore_postgres.sh $LATEST/platform.dump"
echo "  verify_audit against the restored DB"
echo "=== DR drill script finished (backup verified present) ==="
