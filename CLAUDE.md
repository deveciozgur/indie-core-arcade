# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

"Indie Core Launchpad": a one-button (`SPACE`) vertical rocket timing game for an event lobby kiosk. Players fire at 8 stage lines in turn, and each line awards a physical prize. It runs offline, fullscreen at a fixed 1920×1080, as an Electron desktop app installed with a Setup.exe (primary), or in Chrome kiosk mode via the `START_KIOSK_*` launchers (fallback). The UI text and code comments are in **Turkish**; keep new user-facing strings and comments in Turkish. `README.md` is in **English** only (no Turkish copy).

## Commands

```bash
npm install
npm run dev         # Vite dev server on :5173 (host: true, reachable on LAN)
npm run typecheck   # tsc -b (strict, noUnusedLocals/Parameters)
npm run build       # tsc -b && vite build → dist/
npm run preview     # serve dist/
npm run electron:dev    # Vite + Electron window (DevTools on)
npm run electron:preview # build, then run the production bundle in Electron (no packaging)
npm run build:win       # Setup.exe → release/IndieCore-Launchpad-Setup-<version>.exe (electron-builder NSIS)
npm run ship            # one-command release (scripts/release.mjs), see "Releasing"
```

If `node_modules/electron/dist/electron.exe` is missing (Electron downloads its binary lazily and install scripts may be blocked), run `node node_modules/electron/install.js`.

**Desktop app (Electron)**: `electron/main.cjs` (fullscreen frameless window — deliberately NOT OS kiosk mode and NOT always-on-top so staff can Alt+Tab/Win out; `focus`/`restore` re-apply fullscreen and `webContents.focus()`; key lockdown, `kiosk:quit` IPC re-checks the PIN, `--selftest=<dir>` service test) and `electron/preload.cjs` (`window.kioskApp`; typed in `src/lib/desktop.ts`). Production loads `dist/index.html` via `file://`, so Vite `base: './'` is required. All runtime libs are devDependencies on purpose (Vite bundles them; nothing from node_modules goes into the asar). localStorage lives in `%APPDATA%\Indie Core Launchpad`. The kiosk window is always placed on the primary display and snaps back there when displays are added/removed or the primary resolution changes (`snapToPrimary`, no-op when already in place). `ErrorBoundary` reloads 3 s after an uncaught render error; `ContextGuard` reloads 3 s after a WebGL context loss.

**OTA updates**: `electron-updater` (the only real runtime `dependency`) in `main.cjs`: autoDownload + autoInstallOnAppQuit, first check 3 s after launch then every 4 h, `no-cache` request headers, differential download via `.blockmap`; errors are swallowed into `update.log` and an `update-status` IPC event. The app never restarts by itself, only via `install-update-now` (Admin → Sistem `UpdateCard`, or the `autoApplyUpdate` idle-on-attract effect in `App.tsx`). Publish target: `build.publish` (GitHub `deveciozgur/indie-core-arcade`, public: this same repo holds the source and the Releases; it was merged from the former private `indie-core-launchpad` repo on 30.11.2026). `allowDowngrade` is false, so a release must always carry a higher version than what kiosks run. `ICLP_UPDATE_URL` points the feed at a generic HTTP folder (e.g. `https://github.com/deveciozgur/indie-core-arcade/releases/latest/download/`) for testing.

**Self-test**: `IndieCoreLaunchpad.exe --selftest=<dir>` (or `electron . --selftest=<dir>`) opens a hidden window and writes `selftest.json` + `selftest.png`: WebGL2/GPU, fonts, attract demo overlay, badge text, preload bridge, wrong-PIN rejection, ESC pause menu via real `sendInputEvent` keys, and a localStorage marker from the previous run (persistence). It then quits directly; with `ICLP_SELFTEST_PIN` set it quits through the PIN bridge instead, and with `ICLP_UPDATE_URL` set it also runs check → download → silent install → relaunch.

**Releasing** (`npm run ship`, needs `gh auth login` in the shell that runs it): refuses unless on a clean, up-to-date `main` and the code carries the expected PIN hash; the new version is the last published tag +1 (patch, or `-- --minor` / `-- --major` / `-- x.y.z`), or `package.json`'s version if it was already bumped by hand; `-- --dry-run` only prints the plan. It then runs `build:win` (on failure the version bump is reverted and nothing is committed), verifies the three assets (Setup.exe, `.blockmap`, `latest.yml` sha512) and that `dist/admin-pin.json` has the expected hash, commits `chore(release): vX.Y.Z`, tags, pushes, runs `gh release create --latest` and waits until the public `latest.yml` shows the new version. Release notes are generated from commit subjects since the previous tag; any 4-digit number whose SHA-256 equals the PIN hash is masked as `****`. Never write the PIN in commit messages, release notes, docs or test files (build it at runtime in throwaway test code). `npm run release:win` (electron-builder publish with `GH_TOKEN`) still exists but skips all these checks.

There are no tests and no linter. `npm run typecheck` is the only check.

Chrome kiosk fallback: `START_KIOSK_WINDOWS.bat` / `START_KIOSK_MAC.command` (build → `vite preview` on 127.0.0.1:4317 → Chrome `--kiosk` with a dedicated `.kiosk-profile`, relaunch loop); `STOP_KIOSK_WINDOWS.bat` stops it.

Desktop app logs: `%APPDATA%\Indie Core Launchpad\app.log` (launch, crashes, PIN exit, quit) and `update.log`.

## Stack

React 18 + TypeScript + Vite 6, Tailwind v4 (via `@tailwindcss/vite`; theme tokens such as `neon-*` and `space-*` are defined in `src/index.css` `@theme`, and there is no tailwind config file), framer-motion for screen transitions, the 3D scene in three.js via @react-three/fiber + drei + postprocessing, and self-hosted Fredoka/Rubik fonts (@fontsource). There is no backend.

## Architecture

**Screen flow** (`src/App.tsx`): `attract → (info) → game → (initials) → result → attract`, rendered inside `ScaledStage`, which letterboxes a fixed 1920×1080 div with a CSS transform. Lay out all UI in absolute 1920×1080 pixel coordinates. The admin overlay (`PinPad` → `AdminPanel`) sits on top of any screen. While it is open, game input is disabled through `inputEnabled`.

**Game engine split**: gameplay logic is an imperative class, not React; rendering is a separate 3D scene.
- `src/game/engine.ts`: `GameEngine` owns its own `requestAnimationFrame` loop, the phase machine (`countdown | approach | hit | decision | fail | summit | done`), timing/grades and the procedural engine sounds. It draws nothing. `GameScreen` creates it once on mount, publishes it on `sceneBus` (`src/game/bus.ts`) and forwards `SPACE` presses with `e.timeStamp`. Every press's deviation is reduced by `settings.inputOffsetMs` (screen latency compensation, clamped to `MAX_INPUT_OFFSET` 150 ms, ignored by the autopilot), and the auto-late fail waits that much longer; it is measured in Admin → Genel by `LatencyCalibration.tsx` (same `ease` approach curve, silent, median of 10 tries after 3 warm-ups). Events (`countdown`, `stage`, `hit`, `decision`, `fail`, `summit`, `end`) go to React callbacks and to `sceneBus`.
- `src/three/*` (`Scene3D` is mounted once, behind the HUD): every component reads `sceneBus.engine.view` and the shared mutable `frame` object (`src/three/frame.ts`) inside `useFrame`; nothing calls React `setState` per frame. Altitude-driven look: `sky.ts` (`skyInto`, `horizonInto`, `starVisibility`, `nebulaVisibility`) feeds the sky shader, `Stars`/`Nebula` in `World.tsx` and the light colors in `Lights`; all per-frame updates reuse preallocated colors/materials (no allocations, light count fixed). Hit-stop length comes from `hitStopFor(grade)` in `frame.ts` (40 ms PERFECT / 35 ms otherwise; visual only). Stages 7–8 (`stageIdx >= 6`) in approach: `CameraRig` zooms in and adds a proximity-scaled micro shake (not in the demo), and the engine passes `critical` to `audio.engineIntensity()` to drive the riser. `Effects.tsx` is the postprocessing chain (keep `multisampling={0}`: MSAA on the HalfFloat target caused full black frames/flicker). Pools in `Fx.tsx` are zero-GC instanced meshes.
- `src/game/runtime.ts` is where the prize odds are rigged. `buildRuntime()` runs at game start and turns each `StageConfig` into a `StageRuntime`. The visible target zone always uses `toleranceMs`, but the real hit window is `effTol`/`shift`:
  - out of stock, or over the daily/hourly limit, with `outOfStock: 'block'` → `effTol = -1` (the stage can't be passed)
  - a failed `winChance` roll → the window shrinks to 20% and shifts toward one edge of the visible zone ("micro-slip")

  `settleResult()` maps the `GameResult` to the prize stage, decrements stock and builds the `PlayLog`.
- Rule modes: `safe` (Mode A: a fail keeps the last passed stage's prize) and `risk` (Mode B: after each stage, `SPACE` continues and waiting `decisionMs` cashes out; a fail gives only the optional stage-1 consolation prize).

**Attract demo & champion screen**: `src/game/demo.ts` runs a silent autopilot `GameEngine` (`opts: { silent, autopilot }`) on the attract screen 3 s after entering it; events go only to `sceneBus` (no stock/logs). `demoFlight.stop()` is called synchronously in the SPACE handler and whenever the screen/admin state changes. `sceneBus.demo` drives the cinematic camera; `sceneBus.champion` (set by `ChampionScreen`) drives the gold halo, confetti rain and `firework` scene events. `ChampionScreen` replaces `ResultScreen` when `isChampionLog()` (setting `championFrom`: 0/7/8); it never auto-resets and only staff (PIN or 3 s hold) can leave it.

**Daily leaderboard** (`src/lib/leaderboard.ts`, display-only, never touches prizes/stock/timing): `GameScreen` sums `hitPoints()` per `hit` event (+`SUMMIT_BONUS`) and passes the score to `onEnd(result, score)`; `App` stores it as `PlayLog.score` and, if `qualifyingRank()` puts it in today's top 5, shows `InitialsEntry` (hidden read-only `<input>` holds focus so global keys like `M` don't fire; SPACE ignored; 10 s idle → `PILOT`) before the result. `LeaderboardCard` shows the top 5 on the attract screen. Stored under `ic-launchpad-leaderboard-v1` (`{ day, entries }`, auto-rolls over at local midnight), reset from Admin → İstatistik, included in full backups.

**Analytics & report** (`src/lib/report.ts`): no separate counters — `summarize()`, `hourly()` and `buildReportCSV()` derive everything from the logs. `AdminPanel` shows `LiveSummary` (4 cards + "Etkinlik Raporunu İndir (CSV)") above every tab and `HourlyChart` in İstatistik. The report CSV is `;`-separated with decimal commas, BOM and CRLF (Turkish Excel); the older per-log `exportCSV()` stays comma-separated.

**Persistence** (`src/lib/store.ts`): everything lives in localStorage. Settings are under `ic-launchpad-settings-v1`, logs under `ic-launchpad-logs-v1` (capped at 50k) and credits under `ic-launchpad-credits` (in App.tsx). `loadSettings()` merges stored values over `DEFAULT_SETTINGS` stage by stage, so new `StageConfig` fields get their defaults automatically. Prize availability (`isPrizeAvailable`, `resolvePrize` with fallback to a lower stage) is computed from the logs, so the limits depend on log history. Clearing the logs resets the daily/hourly counters. The game assumes `STAGE_COUNT = 8`. Full backups (Admin → Sistem) are JSON tagged `app: 'indie-core-launchpad'`; `parseFullBackup()` rejects other files and drops malformed log rows. Keep the `indie-core-launchpad` identifiers (backup `app` tag, `package.json` name, updater cache dir) even though the repo is now `indie-core-arcade`: renaming them breaks restoring older backups.

**Audio** (`src/lib/audio.ts`): all sounds are synthesized with the Web Audio API, with no asset files. It has to be unlocked by a user gesture (`audio.unlock()` on keydown/pointerdown).

**Kiosk hardening** (`src/lib/kiosk.ts`, installed from `src/main.tsx`): capture-phase key guard (refresh, devtools, print, zoom, history, Backspace/Space defaults) that only calls `preventDefault`, so app shortcuts (Ctrl+Shift+A/Q/X/T/Enter) still reach `App.tsx`; context menu, selection, drag and history lock. Electron adds its own `before-input-event` lockdown and blocks window close unless the PIN exit allowed it.

## Hidden controls

- `Ctrl+Shift+A`, or 5 clicks within 2 seconds in the top-right 120px corner → admin PIN. **RULE: the admin PIN is fixed and must never change, and its plaintext must never appear anywhere in the repo (public).** Only its SHA-256 lives in code: `export const ADMIN_PIN_SHA256` in `src/lib/defaults.ts`. Renderer checks go through `verifyAdminPin()` in `src/lib/pin.ts` (Web Crypto, pure-JS fallback when `crypto.subtle` is missing); `PinPad` never shows the digits (only ••••), verifies asynchronously and passes the entered PIN to `onSuccess(pin)`, which the exit flow forwards to `ExitKiosk` → `window.kioskApp.quit(pin)` / `POST /__kiosk/exit`, re-verified by hash in `electron/main.cjs` (`pinMatches`, hash from build-emitted `dist/admin-pin.json` or `electron/dev.mjs` in dev) and `kiosk-exit-plugin.ts`. Settings have no `pin` field (stripped on load/restore). `scripts/release.mjs` refuses to ship unless the code and `dist/admin-pin.json` carry the expected hash. Self-test exits via the PIN bridge only when `ICLP_SELFTEST_PIN` is set. 4-digit hashes are brute-forceable: this only hides the PIN from readers)
- `Ctrl+Shift+Q` (or legacy `Ctrl+Shift+X`), or Admin → Sistem → "Uygulamadan Çık (Masaüstüne Dön)" → PIN + confirm (`ExitKiosk`). Desktop: `window.kioskApp.quit(pin)` → main process re-checks the PIN and quits. Chrome kiosk: `POST /__kiosk/exit` (`kiosk-exit-plugin.ts`, loopback + JSON + PIN only) writes `.kiosk-exit` and kills `.kiosk-profile` browsers; the START_KIOSK launchers see the flag, stop relaunching and stop the server
- Champion screen: "GÖREVLİ ONAYI: YENİ OYUNCUYA GEÇ" (bottom right) → PIN or 3 s hold
- `Ctrl+Shift+Enter` → +1 play credit (used when `requireApproval` is on)
- `Esc` → pause menu (`PauseMenu`) on every screen incl. the attract demo: freezes the game/demo engine (`pause()`/`resume()` shift all time anchors), the R3F frameloop (`never`), scene events and audio (`audio.setPaused`). Items: Oyuna Dön, Ses, Ayarlar (PIN "Ayarlar İçin PIN Girin" → admin), Oyundan Çık (PIN "Oyundan Çıkmak İçin PIN Girin" → direct quit). Esc inside the admin panel closes it and returns to the menu. The menu auto-closes after 30 s idle. App's Esc handler calls `stopImmediatePropagation`, so screen-level Esc listeners never fire.
