# Platform Agent — Final Bundle

## Included (this pass)

### Sync & capabilities
- Android modules, backend CAPABILITY_ALLOWLIST, dashboard CAPABILITY_ALLOWLIST aligned
- Destructive capabilities include file_upload, ksu_exec, ksu_module_install, ksu_payload_run
- Contract tests updated

### Dashboard device page
- World-class DeviceActionPanel (categorized actions + fields)
- RootReadinessCard (auto root_status probe + live job phase)
- KernelSU tab: root_status, ksu_status, modules, exec, module install URL, payload URL
- Media projection consent UX messaging

### Root / KernelSU (uses device root; does not embed kernel)
- RootBridge: KernelSU + Magisk + multi-su probe, uid=0 verify
- KernelSuBridge: fingerprint, module list, URL module install, URL payload run, live job progress
- root_shell / ksu_exec use best working su

### APK builder (dashboard)
- Build agent APK from API host Android tree
- Production signing via host env (APK_KEYSTORE, APK_KEY_ALIAS, APK_STORE_PASS)
- Download signed APK from dashboard

### Hardening
- MediaProjection consent activity + auto prompt
- MFA column rename migration mfa_secret_hex
- Play Integrity verify fix
- Optional mTLS device identity gate
- bootstrap_e2e.sh

## Run notes
- Root commands require KernelSU/Magisk already on the device; grant Superuser to the agent.
- APK release builds: set APK_KEYSTORE / APK_KEY_ALIAS / APK_STORE_PASS on API host.
- ANDROID_PROJECT_ROOT must point at android/ for dashboard APK builder.
