# MY-APP

An Android app with two parts:

- **Arcade:** a game hub with a player profile, XP and levels, coins, daily missions, a daily login reward, achievements, a coin shop for skins, and leaderboards (this device, plus global when a backend is configured). Six games are playable, built in Godot 4.3.
- **System Monitor:** live CPU, memory, battery, storage, network, thermal, and device readings, with diagnostics, 7-day history, and optional health reporting.

## Status: game and server tested, Android not compiled

Everything here is written as source code. Nothing has been compiled or run: the build environment had no Android SDK, Kotlin compiler, or Godot. The reference server has not been started. Expect some compile errors and gameplay issues on the first build. The first steps below are the checks to run.

## Project layout

```
app/                         Android app (Kotlin, Room, WorkManager, Godot host)
  src/main/java/com/myapp/
    arcade/                  Hub screens, repository, progression rules, game registry
      bridge/                Godot plugin (MyAppBridge): getConfig / reportResult
    systemmonitor/           Sampling, diagnostics, screen, health summary + worker
    backend/                 Backend interfaces (BackendSeams), HTTPS client (HttpBackend),
                             background score upload (ScoreUploadWorker)
    data/                    Room databases (both at schema version 1)
  src/test/                  JVM unit tests (progression, diagnostics, health summary)
game/                        Godot 4.3 project
  scripts/main_router.gd     Entry scene: reads gameId, loads that game's scene
  scripts/core/              bridge_config.gd (host calls), sound.gd (generated sound effects)
  scripts/gameplay/          rush (runner_main), reaction (reflex_main), car_racing_main,
                             puzzle_main, memory_main, chess_main
docs/backend-contract.md     The server API the app expects, with validation rules
server/                      Reference backend implementing the contract (Node 20+, no dependencies)
  src/rules.js               Score and health validation (pure functions)
  src/server.js              HTTP endpoints
  src/store.js               In-memory store (replace with a database)
  test/                      Rule tests and end-to-end endpoint tests
```

## Build and run

### Android app

1. Open the project in Android Studio (Ladybug or newer) and let Gradle sync.
2. Run the JVM tests: `./gradlew :app:testDebugUnitTest`.
3. Export the Godot project for Android (Godot 4.3, matching export templates). Put the exported library where the Godot Android plugin for 4.3 expects it.
4. Run on a device. Open the Arcade, play each game, then open the System Monitor.

Things that most often need a small fix on the first build:
- The `GodotActivity.getHostPlugins` signature must match `org.godotengine:godot:4.3.0.stable`.
- The Godot version in the app must match the export templates.
- The Godot scripts have not been run. Test each game in the Godot editor with the keyboard (arrow keys, Enter, Escape) before trying touch.

### Reference server

```
cd server
npm test                     # rule and endpoint tests
DEV_TOKENS="tok-alice:u1:Alice" npm start
```

`DEV_TOKENS` is for development only. Do not deploy it. In production, replace `verifyToken` in `src/index.js` with a check against your real auth session, and replace `MemoryStore` with your database.

## Backend wiring (required for leaderboards and health reports)

Both features are off until configured. Nothing is sent without it.

1. Implement the contract in `docs/backend-contract.md` in your existing backend. The reference server in `server/` shows every rule.
2. At app start (for example in your `Application` class), call:
   ```kotlin
   BackendSeams.configure(baseUrl = "https://api.example.com") { currentAccessToken() }
   ```
   `configure` requires an `https://` URL. `currentAccessToken()` must return the signed-in user's token, or null when signed out.
3. Score sharing runs only when the user turns on "Share scores to backend" in Arcade. Runs are queued and sent in the background, and retried if they fail.
4. Health reporting runs only when the user turns on "Share a health summary" in System Monitor, in Diagnostics.

## Design decisions

- **Scores** are saved on the device first, then queued for the server with WorkManager. The queue waits for a connection, retries with exponential backoff, and stops retrying when the server refuses the data. The server's rate limit (one score per 10 seconds) is handled by the retry. Turning sharing off also stops queued scores from being sent.
- **Health summaries** run in the background through a WorkManager job every 6 hours, on a network connection. The screen does not need to be open. The payload contains only the overall grade, device model, Android API level, and warning names (for example `CPU:CRITICAL`). Raw readings and messages never leave the device. The job is cancelled when the user turns sharing off.
- **Live monitoring** samples only while the System Monitor screen is visible, and stops when it is hidden. A snapshot is saved once a minute and kept for 7 days. Alerts are saved only when a new warning appears.
- **Battery cycle count** is read from the kernel's power-supply node when the device exposes it. Many devices do not, and the screen then shows "not available". Time-to-full is read from the public API while charging. Android does not expose discharge time, so the screen says that estimate is unavailable rather than guessing.
- **App-level network and memory** are this app's own traffic and memory only. Android does not give other apps' figures without special permission, and the app does not request it.
- **Monitor layout:** one screen with seven tabs (Overview, Performance, Battery, Storage, Network, Device, Diagnostics). Each tab is its own scrolling panel.
- **Games share one host protocol.** Every game gets its config from `BridgeConfig.load()` and sends the same result keys through `BridgeConfig.result()`. The entry scene picks the game from `gameId`, so one Godot build serves all six.
- **Art and audio** are generated in code. There are no image or audio files to license or replace. Games use colored shapes, emissive materials, fog and glow, particle bursts, sound effects, and a looping melody in Rush.
- **Database schema is version 1** in both databases. Nothing has shipped, so there is nothing to migrate from. Add migrations starting with the first release.

## Games

| Game | How it plays |
|---|---|
| MY-APP Rush | Endless three-lane runner. Jump, slide, shield and magnet power-ups. |
| Reaction | Five rounds. Tap when the screen turns green. Early taps add a penalty. |
| Car Racing | Three-lane highway. Dodge traffic, collect coins. Score matches Rush. |
| Puzzle | 2048-style: slide and merge tiles on a 4×4 grid until no move is left. |
| Memory | Find all eight pairs. Fewer attempts and less time score higher. |
| Chess | You play White against the computer. Full rules, including castling and en passant. |

To add a game: add its scene and script under `game/`, add its id to `main_router.gd`, and add a descriptor in `GameRegistry.kt`. Then set its result to use `BridgeConfig.result()`, and add its bounds to `server/src/rules.js` and `docs/backend-contract.md`.

## Known limits of the new games

- **Chess:** the computer searches up to three moves ahead within a 1.5 s budget, so on slow phones it may search less deep. Phone speed is not yet measured.
- **Puzzle:** the score is verified by replaying the moves on the server (see the contract).
- **Car Racing:** no power-ups. Speed rises steadily.
- **Memory and Reaction:** no settings for difficulty.
- **Shared sound code:** Rush has its own sound code. The other games use `sound.gd`. Merging them is a cleanup, not a fix.

## Not built, or built only as a reference

- **Production server.** `server/` is a reference that follows the contract, with tests. It keeps data in memory and uses development tokens, so it must be replaced with your database and real authentication.
- **Cross-device sync of local progress.** Profile, achievements, missions, and shop purchases are stored on the device only.
- **Local leaderboard for games other than Rush.** The "This device" section shows Rush only. Other games appear in play history.
- **Professional art and music.** The current art and sound are generated in code.
- **Per-section monitor screens.** Tabs are used instead.
- **Battery discharge time.** Android does not expose it.
- **Production server and auth.** The reference server refuses to run with `NODE_ENV=production`. Your real backend must implement auth and storage.
- **Android build.** Not compiled here (no Android SDK).
