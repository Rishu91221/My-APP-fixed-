# Category E — Android-side hardening

| ID | Control | Status |
|----|---------|--------|
| E-1 | Root detection | Native `platform_is_rooted` + Kotlin hints; reported in SecurityGuard |
| E-2 | Emulator detection | Native + Build fingerprint; release startup refuse |
| E-3 | APK signature pin | First-run pin or `BuildConfig.EXPECTED_CERT_SHA256` |
| E-4 | Anti-debug | Native TracerPid/Frida maps; release `exitProcess` |
| E-5 | Certificate pinning | `network_security_config.xml` domain-config (fill pin digests) |
| E-6 | R8 / ProGuard | Full mode release + crypto obfuscation rules |
| E-7 | Native crypto | Existing `platform_native` + bridge; expand for hot keys as needed |
| E-8 | Device admin / owner | `PlatformDeviceAdminReceiver` + `dpm set-device-owner` runbook |
| E-9 | Battery optimization | `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` + setup wizard |
| E-10 | OEM autostart | Xiaomi/Huawei/Oppo/Vivo/Samsung intents |
| E-11 | Accessibility guidance | Setup wizard opens accessibility settings |
| E-12 | JobScheduler + boot | Persisted job + BootReceiver / MY_PACKAGE_REPLACED |
| E-13 | Self-update | `SelfUpdate.installApk` via PackageInstaller |
| E-14 | Post-update migrations | `AgentMigrations` schema_version |
| E-15 | Remote kill | Existing `self_destruct` / `wipe` modules (confirmation_token) |

## Device owner (E-8)
```bash
adb shell dpm set-device-owner com.platform.agent/.oem.PlatformDeviceAdminReceiver
```
Only works on unprovisioned devices (factory reset or demo mode).

## Pin release cert (E-3)
```bash
apksigner verify --print-certs app-release.apk
# put SHA-256 hex into build.gradle.kts EXPECTED_CERT_SHA256 for release
```

## Pin API TLS (E-5)
Uncomment `<pin-set>` in `res/xml/network_security_config.xml` with your API cert SPKI SHA-256.
