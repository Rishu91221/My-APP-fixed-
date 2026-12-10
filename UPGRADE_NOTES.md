# Platform Upgrade — Capability Lockdown + Dashboard UX + Module Hardening

## Summary
This patch hardens the system toward production / enterprise grade:

1. **Capability contract lockdown (122 capabilities)**
   - Backend `CAPABILITY_ALLOWLIST`, Dashboard `CAPABILITY_ALLOWLIST`, and Android `ModuleRegistry` command names are fully synchronized.
   - Added missing `keep_capture` and `discard_capture` to backend + dashboard.
   - Strict contract tests fail CI on any drift:
     - `backend/tests/contract_capabilities.rs`
     - `dashboard/tests/unit/capabilities.contract.test.ts`
   - Canonical list: `docs/MASTER_CAPABILITIES.txt`

2. **Dashboard UX (no more JSON dumps)**
   - `DeviceOwnerPage.tsx` — full rewrite with structured Ownership / Compliance cards, status pills, human action log, clear empty states and Device Owner warnings.
   - `DeviceDetailPage.tsx` — `StructuredResultView` prefers key-value result cards for flat payloads; syntax-highlighted JSON only for nested data.

3. **Android thin-module hardening**
   - `RootStatusModule`, `KernelSuStatusModule`, `DeviceOwnerStatusModule`, `DoComplianceModule`, `DoHardenModule`
   - Consistent `{ ok, error? }` envelopes and try/catch so agents never return uncaught exceptions to the task pipeline.

## Apply
Copy files from this patch over the corresponding paths in your tree:

```
dashboard/src/pages/DeviceOwnerPage.tsx
dashboard/src/pages/DeviceDetailPage.tsx
dashboard/src/types/task.ts
dashboard/tests/unit/capabilities.contract.test.ts
backend/src/gateway/operator_routes.rs
backend/tests/contract_capabilities.rs
android/app/src/main/kotlin/com/platform/agent/modules/RootStatusModule.kt
android/app/src/main/kotlin/com/platform/agent/modules/KernelSuStatusModule.kt
android/app/src/main/kotlin/com/platform/agent/modules/DeviceOwnerStatusModule.kt
android/app/src/main/kotlin/com/platform/agent/modules/DoComplianceModule.kt
android/app/src/main/kotlin/com/platform/agent/modules/DoHardenModule.kt
docs/MASTER_CAPABILITIES.txt
```

Then run:
```bash
cd backend && cargo test contract_capabilities
cd ../dashboard && npm test -- capabilities.contract
```

## What is already solid (unchanged)
- DeviceOwnerHelper (717 lines) — real DO/PO management
- Task pipeline, MFA step-up, audit chain
- Media / stream decoding paths on Device Detail
- ModuleRegistry registration of all 122 modules

## Recommended next steps
- Apply same try/catch envelope pattern to remaining thin DO modules (do_lock, do_wipe, do_kiosk, …)
- Optional: generate CAPABILITY_ALLOWLIST from MASTER_CAPABILITIES.txt in CI
- Wire dual-control approvals UI for destructive capabilities


## Full package
This archive is the complete project with all capability lockdown, dashboard UX, and thin-module hardening applied.


## Tabbed Device Detail + dedicated media viewers
- Device Detail is now tabbed: Overview | Live | Results | Actions | MDM
- New ResultViewers component: Image, Audio, Location, Table, KV, UI-tree, consent warnings
- Raw JSON is never the primary operator surface

## Android module architecture decision (reference vs ours)

Reference (FasonRat): Socket.IO + giant SocketCommandRouter switch + feature Managers.
- Pros: low-latency streaming, mature camera/mic managers.
- Cons: not allowlist-contracted, no task idempotency, hard to audit/MFA, hex protocol codes.

Ours: ModuleRegistry map + ImplantModule + task claim/complete + sensitive confirmation.
- Pros: enterprise task model, capability sync with backend/dashboard, audit-friendly, testable modules.
- Decision: KEEP ours. Register every module (fixed missing DoWifiConfigModule). Dispatch already
  catches exceptions and returns {ok:false,error}. Thin modules use try/catch envelopes.

122 modules registered == 122 commandNames == backend/dashboard CAPABILITY_ALLOWLIST.


## Media / location / accessibility E2E pass
Compared reference managers (CameraManager, MicManager, GpsManager, HVnc/Inspector a11y)
with our modules. Kept our ModuleRegistry architecture (better enterprise model).

Improvements applied:
- ModulePermissions helper: explicit runtime checks for CAMERA, RECORD_AUDIO, LOCATION
- Camera capture/stream/video, mic record/stream, location one-shot/continuous: permission gates
- UiTree / UiFind / UiAction / A11yStatus / Screenshot: top-level try/catch envelopes
- Result shapes already match dashboard viewers (jpeg_b64, audio_b64, lat/lon, ui tree)
- Screen capture/stream already handle MediaProjection consent cleanly

Our implementations remain preferred over reference switch-router managers.
