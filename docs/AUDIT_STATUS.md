# Audit status (Bade Bhaiya list) — updated

## Fixed in this package + this hardening pass

### Android
| Item | Status |
|------|--------|
| UiTreeDumper truncated overwrites tree | **FIXED** — `tree` + `truncated` + `captured_at_ms` separate fields |
| KeystrokeListener opt-in | **FIXED** — `captureTextEvents` defaults **false** |
| Camera/Mic/Location permission preflight | **FIXED** — `ModulePermissions` gates |
| Capability registry drift | **FIXED** — 122 synced + contract tests |
| Thin DO module exceptions | **FIXED** — try/catch envelopes |
| Screen MediaProjection consent messaging | **Already present** |
| CoverTraffic decoy traffic | **FIXED** — no-op for enterprise (no third-party probes) |
| TaskQueueStore overflow | **FIXED** — returns success/overflow, logs, no silent drop without signal |
| TaskQueueStore process-death recovery | **Already present** — claim/started/done durable state |
| MicRecord verified upload lifecycle | **IMPROVED** — optional ChunkedUploader + upload_ok / upload_error |
| CameraVideo success after finalize | **Already present** — waits for VideoRecordEvent.Finalize |

### Dashboard
| Item | Status |
|------|--------|
| Device Owner MFA for destructive cmds | **FIXED** |
| Device Owner JSON dumps | **FIXED** — structured cards |
| Device Detail raw JSON | **FIXED** — tabbed + ResultViewers |
| TasksPage window.prompt / confirm for MFA | **FIXED** — uses TaskCreateForm + TypeToConfirm + MFA input |
| TasksPage distinct loading / error / empty | **IMPROVED** — explicit isError + Retry |
| Shared DESTRUCTIVE_CAPABILITIES | **Present** |
| authStore session restore without validation | **IMPROVED** — runtime shape check, discard invalid |

### Backend
| Item | Status |
|------|--------|
| DESTRUCTIVE + MFA on task create | **Already enforced** |
| Capability allowlist | **Synced** to 122 |


### Dashboard pages (this pass)
| Item | Status |
|------|--------|
| Approvals management page | **ADDED** — list, request, approve/reject against `/api/v1/approvals` |
| MDM policy management page | **ADDED** — create, active lookup, assign, incidents |
| Geofence management page | **ADDED** — list, create, bind device |
| Tenant management page | **ADDED** — list, create |
| EMM management page | **ADDED** — config, status, enrollment plan |
| Zero-touch provisioning page | **ADDED** — config, status |
| Artifact lifecycle page | **ADDED** — unified filterable view over loot states |
| Audit proof verification UX | **IMPROVED** — Retrieved vs Verify vs Invalid states in MerkleProofViewer |
| Routes + Sidebar | **WIRED** — `/approvals`, `/mdm-policies`, `/geofences`, `/tenants`, `/emm`, `/zero-touch`, `/artifacts` |

Cryptographic core (ratchet, Merkle root recompute, DEK rotation, HttpOnly session crypto) was **not** modified per request.


### Additional safe hardening (pass 3 — crypto core still untouched)
| Item | Status |
|------|--------|
| Root/KSU command allowlist | **FIXED** — `RootBridge.isCommandAllowed`; shell metacharacters blocked; RootShell/KernelSuExec rewritten |
| InputInjector stale targets | **FIXED** — revalidate service/root + `node.refresh()` before act |
| Operator stream subscribe auth | **FIXED** — device must exist and not be revoked before subscribe |
| Modal focus trap / restore | **FIXED** — Tab cycle + restore previous focus |
| Toast ARIA live regions | **FIXED** — assertive for errors, polite otherwise |
| Notification permission vs empty | **FIXED** — explicit `permission_granted` / `empty` / hints |
| Runtime list/UUID validators | **IMPROVED** — lightweight boundary helpers |

Still **not** changed (would risk breakage or crypto):
- Full multi-tenant org filter on every SQL query without org claim in JWT
- HttpOnly cookie session migration
- Ratchet / Merkle / DEK internals

## Intentionally left for later (higher risk / larger scope)

These need dedicated design or multi-file refactors and are **not** silently claimed as done:

- Full organization scoping on every device/task/stream route (security critical, needs careful data-model review)
- Crypto ratchet transactional ACKs / replay protection overhaul
- Audit Merkle independent root recompute + chain-head advisory lock
- HttpOnly + Secure + SameSite cookie session migration + CSRF
- Root/KSU signed command allowlist (beyond current sensitive flags)
- Full missing pages: Approvals, MDM policy, Geofence, Tenant, EMM, Zero-touch
- Unified artifact lifecycle UI
- pnpm lockfile standardization
- Full OpenAPI contract generation from routes

## Guidance

Apply this tree over your previous build. Run:

```bash
cd backend && cargo test --tests
cd ../dashboard && pnpm install && pnpm test
# Android: assemble + instrumented tests as usual
```



### Pass 4 — sync + task boundaries
| Item | Status |
|------|--------|
| Capability allowlists (122) | **IN SYNC** backend ↔ dashboard ↔ MASTER |
| Destructive MFA list | **IN SYNC** (45) |
| create_task device gate | **FIXED** — exists + not revoked for all caps |
| list_tasks state filter | **FIXED** — matches dashboard filters |
| ENTERPRISE_STATUS.md | **ADDED** — honest readiness matrix |
