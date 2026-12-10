# Category D — Data durability and disaster recovery

## D-7 RTO / RPO targets (defaults — adjust per contract)

| Failure domain | RPO (max data loss) | RTO (max downtime) | Mechanism |
|----------------|---------------------|--------------------|-----------|
| Postgres primary disk | ≤ 1 minute | ≤ 30 minutes | WAL archive + restore / failover replica |
| Redis | ≤ few seconds of session state | ≤ 5 minutes | AOF everysec + RDB; rebuild from Postgres as source of truth |
| NATS JetStream | ≤ configured ack window | ≤ 10 minutes | File store `-sd`; clients reconnect |
| S3 / MinIO loot | 0 (versioned) | ≤ 15 minutes | Versioning + Object Lock on audit bucket |
| Single AZ / region | ≤ 5 minutes | ≤ 2 hours | D-6 multi-region (when enabled) |
| Master key loss | **total loss of encrypted data** | N/A without escrow | D-10 escrow |

Postgres is the system of record for devices, tasks, audit, operators. Redis/NATS are accelerators.

## D-1 / D-2 Postgres backup & PITR

**Compose / small deploy**
```bash
./scripts/backup_postgres.sh
# optional: BACKUP_S3_URI=s3://ops-backups/platform ./scripts/backup_postgres.sh
./scripts/restore_postgres.sh backups/postgres/<stamp>/platform.dump
```

**Production (recommended)**
- Continuous archiving with **WAL-G** or **pgBackRest** to an Object-Lock-enabled bucket
- Daily base backup + WAL push
- PITR: restore base backup, recover to timestamp using archived WAL
- Test restore monthly (D-8)

`deploy/postgres/postgresql.conf` sets `wal_level=replica`, `archive_mode=on`, local `archive_command` for staging.

## D-3 Redis
Compose: AOF `everysec` + multi-point RDB `save`.  
Production: managed Redis with AOF + replica; treat as disposable cache if needed.

## D-4 NATS JetStream
Compose: `-js -sd /data/jetstream`.  
Production: 3-node cluster with replicated streams for `frames.>`.

## D-5 S3 versioning + Object Lock
```bash
./scripts/setup_minio_versioning.sh
# or rely on docker-compose minio-init service
```
- `platform-loot`: versioning on  
- `platform-audit`: versioning + governance retention (default 30d in MinIO; raise for compliance)

## D-6 Cross-region (production checklist)
- [ ] S3 CRR loot + audit buckets to secondary region  
- [ ] Postgres logical replication or vendor HA (RDS Multi-AZ / Cloud SQL)  
- [ ] DNS / traffic shift runbook  

## D-8 DR drill
```bash
./scripts/dr_drill.sh
# Then restore into a clean DB and run verify_audit + smoke-test.sh
```
Cadence: **quarterly** minimum; record results in ops log.

## D-9 Deadman shares offline
- Export shares once via API; write to **paper** or **air-gapped encrypted USB**
- Never store shares on the same disk/HSM as `MASTER_KEY`
- Split geographically among holders (threshold from arm request)

## D-10 Master key escrow
1. Generate master key offline: `openssl rand -base64 32`
2. Shamir-split *or* dual-control envelope in enterprise KMS / Vault  
3. Sealed recovery instructions in legal escrow (see `docs/MASTER_KEY_ESCROW.md`)  
4. Without recovery material, **encrypted loot and device keys are unrecoverable**

## D-11 Retention policy
Table `data_retention_policy` (defaults: loot 90d, task results 30d, audit ~10y).  
Worker `retention::run_retention_worker` soft-erases loot and clears old task results hourly.

## D-12 Erasure without breaking audit
- **Never** `DELETE FROM audit_log`
- `POST /api/v1/devices/:id/erase` — redacts label, revokes device, marks loot erased, writes `erasure_requests` + audit event `device.erase`
- Historical audit entries remain; new entry records the erasure

## Smoke after restore
```bash
curl -fsS localhost:8080/readyz
cargo run --bin verify_audit
./scripts/smoke-test.sh
```
