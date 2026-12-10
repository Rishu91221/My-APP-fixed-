# Enterprise readiness status

This tree is hardened for enterprise **operator workflows** with synchronized capability contracts and safer task/device boundaries.

## Synchronized contracts

| Layer | Capabilities | Destructive (MFA) |
|-------|--------------|-------------------|
| `docs/MASTER_CAPABILITIES.txt` | 122 | — |
| Backend `CAPABILITY_ALLOWLIST` | 122 | 45 |
| Dashboard `CAPABILITY_ALLOWLIST` | 122 | 45 (aligned) |
| Contract tests | backend + dashboard | present |

## Working end-to-end paths

1. Operator login + MFA for destructive tasks
2. Device enroll → task create (device must exist, not revoked) → agent execute → result queue
3. Approvals / MDM policy / geofence / tenant / EMM / zero-touch **UI** wired to existing `/api/v1` routes
4. Artifacts lifecycle view over loot store
5. Audit viewer with explicit verify action (not silent looks-verified)
6. Stream subscribe rejects unknown/revoked devices

## Hardened this release

- Task create: unknown/revoked device rejected for **all** capabilities
- Task list: `state` + `device_id` filters match dashboard
- Root/KSU: allowlisted commands only
- CoverTraffic: enterprise no-op
- sqlx `macros` + `migrate` features enabled

## Not claimed as flawless

These need dedicated multi-sprint work and/or production soak:

- JWT `org_id` claim + every query forced through membership (partial helpers exist for MDM)
- HttpOnly cookie sessions + CSRF
- Crypto ratchet / Merkle root redesign
- Signed cryptographic root command catalog beyond string allowlist
- Full E2E lab with physical devices, zero-touch partner APIs, and load tests

Run: `cargo test --tests`, `pnpm test`, Android instrumented suite, then `backend/scripts/e2e_full.sh` against a real stack.
