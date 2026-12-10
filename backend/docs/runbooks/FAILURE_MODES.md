# G-1 — Runbook per failure mode

## Postgres unavailable
**Symptoms:** `/readyz` → 503 `db:false`; handlers return 503.
**Actions:**
1. Check compose/k8s pod, disk, connections: `pg_isready`, `SELECT count(*) FROM pg_stat_activity`
2. If data directory corruption → restore from last backup (`scripts/restore_postgres.sh`) + WAL if available
3. Fail traffic away (LB) until `/readyz` is 200
**Escalation:** DBA / platform on-call within 15m if RTO at risk

## Redis unavailable
**Symptoms:** rate limits / JWT revoke / session features fail; may still serve if code paths degrade.
**Actions:**
1. Restart Redis; confirm AOF load
2. Treat Redis as rebuildable — JWT denylist resets (force re-login if needed)
3. Rate-limit fails open or closed depending on handler — prefer fail closed on login

## NATS unavailable
**Symptoms:** live frames stop; poll path still works.
**Actions:**
1. Restart NATS JetStream; check `-sd` volume
2. Clients reconnect automatically
3. No durable task state in NATS — Postgres remains SoR

## S3 / MinIO unavailable
**Symptoms:** loot upload/download 5xx.
**Actions:**
1. Check MinIO health; disk; credentials
2. Uploads fail; task results in DB still present
3. Restore bucket from versioning if accidental delete

## Master key lost
**Symptoms:** cannot unwrap device keys / decrypt loot.
**Actions:** Follow `docs/MASTER_KEY_ESCROW.md`. Without escrow → permanent ciphertext loss.

## Deadman triggered
**Symptoms:** metrics/alerts; devices may wipe.
**Actions:**
1. Confirm authenticity (not false positive from missed heartbeats)
2. Recover shares per offline procedure; disarm after investigation
3. Postmortem mandatory

## Audit chain break (`verify_audit` false)
**Symptoms:** alert `AuditChainBroken`; `/api/v1/audit/verify` valid=false.
**Actions:**
1. Stop writes if possible; snapshot DB
2. Identify `broken_at_seq`; check for manual SQL or disk corruption
3. Do **not** rewrite history; document gap; restore from pre-break backup if compromise confirmed
