# Enterprise MDM — Capability & Integrity Status

This document maps the platform against enterprise MDM / tamper-evidence requirements.
It preserves the existing architecture (Rust backend, Postgres audit chain, Android DO agent, React dashboard).

## Already present (pre-existing)

| Area | Implementation |
|------|----------------|
| Hash-chained audit log | `audit_log` seq + prev_hash + entry_hash (SHA-256 over canonical fields) |
| Canonical serialization | `audit::canonical_json` (sorted keys) |
| Merkle anchors | `audit/merkle.rs`, anchor worker |
| External publish / forward | `audit/publish.rs`, `audit/forward.rs` |
| Independent verify CLI | `bin/verify_audit.rs`, `/api/v1/audit/verify` |
| MFA | TOTP + destructive step-up |
| RBAC | Admin / Operator / Auditor / BreakGlass + permission checks |
| Session / JWT claims | `auth/session.rs` |
| Device crypto | X3DH, HMAC device keys, result encryption |
| Play Integrity | `auth/play_integrity.rs` |
| Task lifecycle | queued / leased / completed / failed / cancelled + expiry worker |
| Rate limiting | gateway rate_limit |
| Deadman | Shamir + destruct path |
| Loot encryption | wrapped DEK |

## Added in this enterprise integrity pass

| Item | Location |
|------|----------|
| Versioned signed policy store | migration `017_enterprise_mdm_integrity.sql`, `mdm/policy.rs` |
| Policy assignment records | `mdm_policy_assignments` |
| Security incidents | `security_incidents` + `mdm/incidents.rs` |
| Audit immutability trigger | DB rejects UPDATE/DELETE on `audit_log` |
| Privileged audit envelope | `mdm::record_privileged` (role, correlation_id, outcome, target_device) |
| Task create accountability | enriched audit on `task.create` |
| Incident on audit break | `POST /api/v1/mdm/audit/verify-incident` |
| Policy APIs | `POST /api/v1/mdm/policies`, `GET /api/v1/mdm/policies/active` |
| Incident list | `GET /api/v1/mdm/incidents` |
| DO: OS update policy | `do_os_update_policy` |
| DO: Wi-Fi config | `do_wifi_config` |
| MDM console | `/device-owner` sections |

## Not claimed complete (program-level)

- Managed Google Play EMM/DPC integration
- Full zero-touch reseller orchestration
- Full multi-tenant product UX
- Geofencing product jobs
- Generalized VPN/SCEP certificate products
- Multi-admin dual-control approval engine
- Formal pen-test / SCA CI gates

## Principle

Operations are attributable. Privileged creates are correlatable. Audit rows are append-only at the DB layer. Integrity failures can open security incidents. Success is never implied by mere acceptance of a request.
