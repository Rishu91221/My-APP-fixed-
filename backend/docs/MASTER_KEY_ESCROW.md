# D-10 Master key escrow / recovery

## Why
`MASTER_KEY` wraps device HMAC keys, X3DH PSKs, and loot DEKs. Losing it without escrow is permanent data loss.

## Procedure (high level)
1. **Generate** offline on an air-gapped machine: `openssl rand -base64 32`
2. **Split** using Shamir (e.g. threshold 3-of-5) *or* store in dual-control KMS
3. **Distribute** shares to separate officers / geographic locations
4. **Test recovery** annually annually on a throwaway dataset
5. **Rotate** per `docs/KEY_ROTATION.md` without abandoning escrow of the previous key until re-wrap completes

## Recovery
1. Reassemble key under dual control
2. Place into `SECRET_DIR/MASTER_KEY_B64` or Vault path
3. Restart backend; run `verify_audit` and a sample loot decrypt in staging first

## Never
- Commit master key to git
- Store all shares with the production server disk
- Email shares in cleartext
