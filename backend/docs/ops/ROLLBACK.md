# G-6 — Rollback procedure

## Application image
```bash
# Kubernetes example
kubectl set image deploy/platform-backend backend=ghcr.io/org/platform-backend:<previous-tag>
# or Helm rollback
helm rollback platform 1
```

## Database migrations
- Prefer forward fixes
- If revert required: write explicit down SQL; never drop audit columns that break hash chain
- Snapshot before destructive migration

## Dashboard
- Redeploy previous static image / CDN folder
- Hard-refresh note for operators

## Drain
- SIGTERM → `SHUTDOWN_DRAIN_SECONDS` (default 5–30)
- Wait for `/readyz` on new pods before deleting old
