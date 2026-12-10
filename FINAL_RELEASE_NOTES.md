# MY-APP complete single-APK release

## One APK
- applicationId: `com.platform.agent`
- Home: System Monitor + Arcade + Settings
- Enrollment: Settings only (QR / wizard / permissions)
- Background: ImplantService (MDM / tasks / C2)

## Games (full graphics pack)
- `app/src/main/assets/myapp_games.pck` — Godot 4.3 export of all 6 games + main router
- Dependency: `org.godotengine:godot:4.3.0.stable`
- Project sources also under `assets/godot_project/` for rebuilds
- Rebuild pack: `android/tools/export_godot_pck.sh` (Godot 4.3)
- Fallback: NativeFallbackGameActivity if pack missing

## Stack
- Android agent + UI (Kotlin)
- Backend (Rust)
- Dashboard (TypeScript/React)
- cover-app tree kept as reference under `android/cover-app/`

## Build
```bash
cd android && ./gradlew :app:assembleRelease
cd backend && cargo build --release
cd dashboard && pnpm install && pnpm build
```
