# Single APK model

One applicationId: `com.platform.agent`

## User flow

1. Launcher → **MainActivity** → starts **ImplantService** → **HomeActivity**
2. Home: **System Monitor**, **Arcade**, **Settings**
3. Settings (only place for enrollment):
   - Scan enrollment QR
   - Setup wizard
   - Permission setup
4. After enrollment, agent/MDM tasks run in the background while the user uses games/monitor.

## Packages

| Package | Role |
|---------|------|
| `com.platform.agent` | Service, modules, C2, Settings, Home |
| `com.platform.agent.ui.*` | Arcade + System Monitor (in-process) |

No second APK. Cover dual-APK launcher is retired.
