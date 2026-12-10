# Linking cover-app to Platform Agent (safe model)

## Architecture

```
com.platform.agent          (enterprise agent APK)
  MainActivity → starts ImplantService, opens CoverActivity
  CoverActivity → optional explicit Intent → com.myapp.*

com.myapp                   (cover-app APK from MY-APP-build-fixed)
  Arcade + System Monitor + Godot games
  HTTPS score/health only (docs/backend-contract.md)
```

## Why dual-APK

- Privileged agent code (root, accessibility, task queue, C2) never shares a ClassLoader
  with Godot or arcade Room databases.
- Cover networking cannot accidentally reuse agent tokens or ratchet state.
- Cover activities stay non-exported; agent launches by **explicit package + class**.

## Build

```bash
# Agent
cd android && ./gradlew :app:assembleRelease

# Cover companion
cd android/cover-app && ./gradlew :app:assembleRelease
# Install both on the device. CoverActivity detects com.myapp automatically.
```

## Do not

- Merge cover sources into `com.platform.agent` packages that import RootBridge / ImplantService.
- Point cover HttpBackend at the operator `/api/v1` base URL.
- Export arcade/monitor activities with `android:exported="true"` without app-specific permissions.
