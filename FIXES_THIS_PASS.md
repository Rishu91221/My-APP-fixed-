# Fixes applied in this hardening pass

1. **CoverTraffic.kt** — enterprise no-op (no decoy probes to third-party hosts).
2. **TaskQueueStore.kt** — enqueue returns success/overflow; overflow is logged; persistence failures logged.
3. **MicRecordModule.kt** — optional ChunkedUploader path with `upload_ok` / `upload_error` fields.
4. **TasksPage.tsx** — removed `window.confirm` / `window.prompt`; uses shared `TaskCreateForm` (TypeToConfirm + MFA).
5. **authStore.ts** — runtime validation of stored OperatorUser; invalid session data discarded.
6. **AUDIT_STATUS.md** — refreshed status matrix.

Intentionally **not** changed (to avoid breaking contracts or security assumptions without deeper review):
- Org-scoped authorization matrix across all routes
- Ratchet / Merkle deep changes
- HttpOnly cookie migration
- Missing large dashboard feature pages

## Pass 2 — Missing dashboard pages (crypto core untouched)

- ApprovalsPage, MdmPoliciesPage, GeofencePage, TenantsPage, EmmPage, ZeroTouchPage, ArtifactsPage
- enterpriseApi.ts client for existing backend routes
- App.tsx routes + Sidebar nav entries
- MerkleProofViewer: explicit retrieved / verified / invalid states

## Pass 3 — remaining safe fixes (no crypto)

- RootBridge allowlist + RootShellModule / KernelSuExecModule rewrite (syntax + policy)
- InputInjector revalidation
- ws_handler subscribe: unknown/revoked device rejected
- Modal focus trap; Toast assertive errors
- PlatformNotificationListener permission vs empty distinction
- validators unwrapListPayload / requireUuidField helpers
