# C-2 Key rotation runbook

## MASTER_KEY
1. `openssl rand -base64 32` → store as MASTER_KEY_B64_NEXT in Vault / SECRET_DIR
2. Re-wrap device keys: `cargo run --bin rotate_dek -- --device-id $UUID`
3. Promote NEXT → current; keep PREV for 24h overlap
4. Audit as `key.rotate.master`

## JWT_SIGNING_KEY
1. Dual-accept old+new for one TTL
2. Promote; force re-login via denylist if needed

## DEVICE_HMAC_PEPPER
Requires coordinated re-enroll; old devices fail until re-provisioned.
