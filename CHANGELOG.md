# Changelog

Every published version is listed on GitHub Releases (`deveciozgur/indie-core-arcade`) and reaches the kiosks through OTA updates. Version numbers are assigned by `npm run ship`. The admin PIN is never written in this file.

## [Unreleased]

## [1.1.30] - 2026-12-19
### Fixed
- Pressing SPACE while the start-up screen is showing no longer starts a game hidden behind it.
- When the stage 8 prize is sold out, the rocket stays in the centre of the summit scene instead of circling an empty spot.
- The start-up screen never lasts longer than about 4 seconds (it took up to 5.5 seconds on the first launch after an update).
- The aurora behind the summit no longer shows a hard vertical edge while the camera turns.

### Security
- Updated `semver` (used by the updater and the build tools) to 7.8.6, which fixes a moderate denial-of-service issue (GHSA-rfgr-cjwv-66j6).

## [1.1.29] - 2026-12-18
### Added
- The rocket evolves with the combo: from x3 the flame and trail turn cyan, from x5 violet with a glowing outline and an energy ring, and at x8 gold with two rings. The flame and trail also grow longer, and everything falls back when the streak ends. Visual only; timing and prize odds are unchanged.

## [1.1.28] - 2026-12-18
### Changed
- Clearer hits: the speed lines are thinner, stay at the edges and take the colour of the hit quality (gold, green, orange), and the shock ring no longer covers the rocket.
- Stronger summit scene: the main prize is larger and evenly lit in front of a dark halo with golden rays, and the rocket circles it instead of flying off the screen. "ZİRVE!" ("SUMMIT!") no longer overlaps the last hit text.
- Stages 1–3 are easier to read: deeper blue sky, orange rings and a clearly visible target zone.

## [1.1.27] - 2026-12-18
### Changed
- At least 60 fps on every screen: high-refresh screens now use the largest whole divisor of the refresh rate that stays at or above 60 fps (165 Hz: 82.5 fps instead of 55; 144 Hz: 72; 120 and 240 Hz: 60). The automatic graphics fallback now steps in below 60 fps (about 56 on 60 Hz screens) instead of 52.
- A short start-up screen ("Fırlatma rampası hazırlanıyor…" / "Preparing the launch pad…", about 2.5 s) prepares the in-game effects, so the first game after an update stutters less.

### Fixed
- Hitches of 70–130 ms when the result or champion screen opened: the spinning prize model reuses the 3D context prepared at start-up instead of creating a new one, and the confetti is added in small steps.
- The refresh rate could be underestimated while the GPU was busy, and a second frame divider briefly dropped the 3D scene to about 40 fps after start-up or a screen change.

## [1.1.26] - 2026-12-13
### Fixed
- Frequent short hitches (30–70 ms) on high-refresh screens when the GPU is busy: the frame limiter added in 1.1.25 used timers to skip refreshes, and late timers often missed the target refresh. It now follows the display refresh only, and after a long frame it continues at the next refresh instead of waiting a full cycle.
- Correction to the 1.1.25 notes: repeated measurements did not confirm the reported ~40% lower CPU use; total CPU use is about the same as in 1.1.24. The fix for the mid-flight shader freezes is unaffected.

## [1.1.25] - 2026-12-12
### Changed
- Lower CPU and GPU load on high-refresh screens: every animation loop on the page (HUD animations, prize tower, game loop, 3D scene) now runs at the same ~60 fps divisor of the screen's refresh rate, instead of only the 3D scene. Measured on a 165 Hz laptop, the app's total CPU use dropped by about 40% and the browser's main and GPU threads do less than half the work. 60 Hz screens are unchanged; button timing is not affected.

### Fixed
- Freezes of 60–130 ms when something appeared for the first time during a flight (hit effects, high-altitude sky, victory scene): the start-up shader warm-up compiled programs for the wrong render target, so they were never used and the real ones were compiled mid-flight. The warm-up now matches how the scene is actually drawn.

## [1.1.24] - 2026-12-12
### Changed
- Smoother game on high-refresh screens: the 3D scene is drawn at a steady ~60 fps that evenly divides the screen's refresh rate (e.g. every 3rd refresh at 165 Hz) instead of on every refresh. On a 165 Hz laptop this removed the 100–300 ms stutters and left the CPU mostly idle; 60 Hz screens are unchanged. Button timing is not affected.
- The prize tower's altitude marker no longer forces a page layout on every frame, and moves at the same speed on any refresh rate.

## [1.1.23] - 2026-12-11
### Added
- Desktop app: a hidden Windows scheduled task (watchdog) reopens the game within a minute if it is not running, while "start with Windows" is on. It does not reopen it after a PIN exit or during an update install, and uninstalling removes it.
- Desktop app: every game is also appended to `plays.jsonl` in the data folder; if the stored logs are damaged, missing games are restored from it on the next start.
- Desktop app: if a pop-up steals focus and nobody uses the computer for 45 s, the game brings itself back to the front.
- Admin clock warning: a "Bilgisayar Saati Doğru" (the computer clock is right) button for when the records, not the Windows clock, are wrong.
- Releasing: staged rollout with `npm run ship -- --prerelease` and `-- --promote`; the ship script also checks the PIN scan and that `node_modules` matches the lock file.
- Chrome kiosk launchers restart the local server if it stops.

### Changed
- Updates are no longer installed while Windows shuts down or signs out, only from the admin panel, idle on the attract screen, or on a PIN exit. If an install can't start, the app stays open and downloads it again; a newer version published after one was downloaded replaces it.
- A game is settled with the rules (safe/risk mode, consolation prizes) it started with, even if staff change them mid-game; stock and limits still come from the current settings.
- With Turbo set to staff-only, the stamps a player enters no longer grant Turbo.
- Player codes are always unique.
- Restoring a backup is all-or-nothing and keeps the backup's branding; a failed restore leaves the current data untouched.
- Every "today" figure (limits, leaderboard, side panel, admin stats) follows the game's ledger clock.
- The economy tab shows stages closed by a daily/hourly limit ("LİMİT DOLU") and not only sold-out ones.
- Mode B: a press after the decision time never continues, and the automatic cash-out waits 50 ms for a press made in time.
- The 3D scene draws the game state of the same frame (no one-frame lag), the auto graphics downgrade waits until the current flight ends, and long-running shader animations stay smooth over a full event day.
- Lower GPU load: the 3D prize model renders at 30 fps, and particle/speed-line buffers are only uploaded when they change.
- The service test uses its own data folder and can run while the game is open.
- A frozen window is restarted through the same crash backoff; a third GPU crash within 10 minutes restarts the whole app.
- The settings backup copy (`.bak`) is no longer kept for the large log list (it could fill the storage); the admin storage meter uses the measured ~50 million character limit.


## [1.1.22] - 2026-12-11
### Added
- Admin warning when the stored settings could not be read and the factory defaults (default stock) were loaded, with a "Kontrol Ettim" (checked) button.

### Changed
- Desktop app: the game record is written to disk right after each game, instead of waiting up to 5 s, so a power cut cannot undo a prize that was just given out.
- If staff close a stage (stock 0 or a limit) while a game is running in "block" mode and the player passes it anyway, the player now gets the next lower prize in stock instead of nothing.
- The "clear logs" confirmation now says that it also resets the daily/hourly limits and the big-prize lock; the factory-reset confirmation no longer mentions the PIN.
- When the player doesn't press at all, the "too late" fail now shows about 50 ms later, so a press made in time but delayed by a busy frame is still judged by its own timestamp.
- The prize tower's altitude marker measures the cards at most every 250 ms and stops updating on the attract screen once it has settled.
- Smaller app bundle: an unused post-processing dependency is no longer included (about 43 KB).

### Security
- The wrong-PIN lockout also works when storage is full (the counter is kept in memory too).
- The service test's update address (`ICLP_UPDATE_URL`) is accepted only for this repository's GitHub Releases or the local computer.
- Content Security Policy in the production build: only the app's own scripts run and nothing connects to other sites.
- Electron fuses: the desktop app can no longer be started as plain Node.js, with `NODE_OPTIONS` or a debugger, and loads only its integrity-checked app archive.

## [1.1.21] - 2026-12-11
### Added
- PIN leak guard for this public repository: git hooks (installed by `npm install`) refuse a commit whose message or added lines contain the admin PIN, and CI scans every tracked file.

### Changed
- Staff shortcuts `Ctrl + Shift + Enter` (+1 play credit) and `Ctrl + Shift + T` (Turbo Boost) now ask for the admin PIN on first use, then work without it for 4 hours (entering the settings PIN also unlocks them). A player who reaches the keyboard can no longer give themselves free plays or Turbo Boost.
- The 3D scene stops rendering while the admin panel or a PIN pad is open (less GPU load behind the blurred panel).
- Settings loaded from storage or a backup are checked field by field: wrong types fall back to the defaults, numbers are kept in a safe range and unknown options are rejected, so a damaged or hand-edited backup cannot lock up the game.

### Fixed
- Desktop app: a page that stays frozen for 8 s is now ended and reloaded with the crash backoff, instead of a reload request the frozen page might never process.
- Player info screen: holding or repeating ENTER can no longer start the game twice.
- Release notes now mask the admin PIN even when it appears inside a longer number.

### Removed
- `npm run release:win` and `PUBLISH_RELEASE.ps1`: they published without the tests, self-test and PIN checks. Use `npm run ship`.

## [1.1.20] - 2026-12-11
### Added
- Desktop app: the game now starts automatically when Windows starts, so the kiosk comes back by itself after a reboot, a Windows update or a power cut. It can be turned off in Admin → Sistem → Yazılım Güncelleme (software update) → "Windows açılışında otomatik başlat" (start with Windows). For this to work unattended, the kiosk PC must sign in to Windows automatically.
- Admin warning when the computer clock looks wrong (set back since the last game, or changed while the app is running).
- Releases: `npm run ship` now runs the unit tests before building and runs the packaged app's self-test (WebGL, fonts, demo, PIN bridge, pause menu) before publishing. It uses a throwaway data folder, so the installed kiosk's data is never touched. `-- --no-selftest` skips the self-test on a machine without a GPU.
- GitHub Actions CI: typecheck, unit tests and web build on every push and pull request.

### Changed
- Prize limits and the big-prize time lock no longer depend on the computer clock alone. Setting the clock back (or a dead CMOS battery) can no longer reopen daily/hourly limits or end the big-prize lock early, and a clock moved forward while the app runs is ignored. Limits now count every log, not just the newest run of logs in time order.
- After a crash, the "Roket bakımda" (rocket under maintenance) screen waits longer each time the error repeats (3 s, then 6 s, 12 s … up to 60 s) instead of reloading every 3 s forever, and asks players to call staff.

### Fixed
- On a computer where WebGL2 cannot start (graphics driver or blocklist), the app no longer reloads in an endless loop. The game runs without the 3D scene, the prize screens show the prize icons, and the problem is written to `app.log`.
- CSV exports (event report and log export): cells starting with `=`, `+`, `-` or `@` (for example a player name) are now prefixed with `'`, so Excel can no longer run them as formulas.
- `npm run ship` now also reverts the version bump when an asset is missing or `latest.yml` does not match.

## [1.1.19] - 2026-12-11
### Fixed
- Desktop app: development mode (remote page, DevTools, kiosk bridge) is only enabled when the app is not packaged, so `ELECTRON_DEV_URL` is ignored on installed kiosks.
- Desktop app: `ICLP_UPDATE_URL` only redirects the update source during the self-test (`--selftest`); in normal use it is ignored, so updates cannot be installed from an unsigned generic source through an environment variable.
- Desktop app: if a frozen window starts responding again, the pending reload is cancelled instead of reloading the page anyway.
- Desktop app: after repeated page or GPU crashes, the reload delay grows (1.5 s → 3 → 6 → … up to 60 s, reset after 2 minutes without a crash) instead of looping every 1.5 s; only one reload waits at a time.
- Self-test: the folder path is everything after the first `=` in `--selftest=<folder>`, so paths containing `=` are no longer cut off.
- Desktop app: the admin PIN hash can only come from an environment variable in development (not packaged and `ELECTRON_DEV_URL` set); on an installed app with a damaged `admin-pin.json`, PIN exit stays refused instead of accepting a PIN from the environment.
- Desktop app (development): the dev server page is trusted by comparing URL origins instead of a string prefix, so addresses like `http://localhost:5173.evil.com` are not treated as the app.
- Chrome kiosk exit endpoint (`POST /__kiosk/exit`): the content type must be exactly `application/json` (a header like `text/plain; x=application/json` is refused), and requests with an `Origin` header are refused (403) unless it is the server's own local origin (localhost / 127.0.0.1), so other websites cannot try PINs.
- Self-test: the update wait also stops on the `disabled` state, so the self-test no longer waits 90 s for nothing when updates are turned off.
- Desktop app: all permission requests and checks (camera, microphone, notifications, location, …) are denied; only fullscreen is allowed for the admin "Tam Ekranı Aç / Kapat" button.
- Desktop app: server redirects (`will-redirect`) to untrusted pages are blocked like normal navigation.
- Game records when storage is nearly full: if a game's log or stock could not be saved, the half-finished record is kept and finished later instead of being dropped, and the warning no longer disappears after the next successful save. Previously the stock went down while the game was missing from the log, so the daily/hourly limits and the big-prize time lock silently stopped working. New games are stopped and a red "KAYIT HATASI" (record error) banner asks for staff until the record is completed; Admin shows "Kaydı Tekrar Dene" (retry the record), and clearing the logs completes it automatically.
- Restoring a backup that cannot be written (storage full) now shows an error instead of "Yedek yüklendi" (backup loaded), and a half-finished game record from before the restore can no longer overwrite the restored settings.
- If the sound system cannot start (for example no audio device), the game keeps working without sound. Previously every key press failed, including SPACE, ESC and Ctrl+Shift+A.

## [1.1.18] - 2026-12-08
### Changed
- Major dependency upgrades: React 19, @react-three/fiber 9, @react-three/postprocessing 3, three 0.187, framer-motion 15, Vite 8, @vitejs/plugin-react 6, TypeScript 7. Electron stays pinned at 45.5.0.
- The stage labels next to the gates ("DURAK n" (stage n), "👑 ZİRVE" (summit), "TÜKENDİ" (sold out)) are now plain DOM elements positioned every frame instead of `@react-three/drei`'s `<Html>`, which React 19 reported as an error; `@react-three/drei` was removed. Their look and placement are unchanged.

## [1.1.17] - 2026-12-08
### Added
- PIN brute-force protection: after 5 wrong PIN entries in a row, the PIN pad locks for 30 s ("Çok fazla hatalı deneme · N sn bekleyin" (Too many wrong attempts · wait N s)), doubling with each further wrong entry up to 5 minutes; the counter resets after 15 minutes without a wrong entry or on a correct PIN. The desktop app's exit bridge and the Chrome kiosk exit endpoint enforce the same limit.
- Unit tests (`npm test`, Vitest) for prize odds, prize settlement, persistence/backups, PIN checks, the leaderboard and the event report.

### Changed
- Desktop app: only pages from the app's own `dist` folder are trusted (navigation and IPC), instead of any local `file://` page; the version/update-status bridge calls now check the sender too. The self-test reports this as `trustedBridge`.
- Electron pinned to exactly 45.5.0 (the version v1.1.16 shipped with): Windows Defender quarantines the `ffmpeg.dll` of 45.6.1 as `Trojan:Win32/Posilod.EB!cl` although it matches Electron's official checksum, so 45.6.1 can't be packaged and would be removed on the kiosks. Fredoka/Rubik fonts updated to 5.3.1.
- Build tooling: `tar` forced to 8.x through `overrides` to close a high-severity advisory in the `electron-builder` dependency chain (build machine only; nothing ships in the app).
- Documentation: added `CHANGELOG.md`; documented Stamp/Turbo Boost, the `fallback`/`backup` stock modes, the big-prize time lock, `graceMs`, Economy & Balance, and the rules for freezing the game while the staff panel is open in `CLAUDE.md`.

### Fixed
- Self-test: the attract demo overlay check (`demoOverlay`) now waits up to 10 s for the demo flight to start instead of checking once, so it no longer reports a false failure on machines where the scene loads slowly.

## [1.1.16] - 2026-12-05
### Fixed
- Opening the PIN screen or the admin panel during a game now freezes the game engine, timers and audio. Previously the game kept running in the background and the player could lose for pressing too late.
- ESC now closes the admin PIN, exit PIN and exit confirmation screens and clears any partially entered PIN.
- The result screen's auto-return timer now also pauses while the admin panel is open.

## [1.1.15] - 2026-12-03
### Added
- A lattice service tower on the launch pad, a red beacon light and an umbilical arm that swings away during the countdown.
- Signal lights along the pad edge (cyan when idle, amber during the countdown, green at launch).
- Neon strips on the rocket that glow with thrust and turn gold on a PERFECT hit and at the summit.
- In orbit (stages 6–8): a rotating ring station, satellites and the silhouette of a distant giant planet.

## [1.1.14] - 2026-12-01
- No code changes (repackaged).

## [1.1.13] - 2026-12-01
### Added
- Cinematic sound engine: sub-bass engine, ignition punch, altitude wind and crystal prize sounds.
- RTX-style lighting: ACES tone mapping, depth of field, dynamic PBR reflections, a Graphics Mode setting and an automatic FPS guard.

## [1.1.12] - 2026-12-01
### Added
- Event analytics and a one-click end-of-day report (CSV).
- Visual polish: atmospheric ascent, neon flame, PERFECT shockwave, glass HUD and celebration effects; tension effects on the critical stages.
### Fixed
- Game time no longer jumps backward when resuming from the ESC menu.

## [1.1.11] - 2026-12-01
### Added
- "Pilots of the Day": a daily leaderboard and the Flight Score.

## [1.1.10] - 2026-12-01
### Added
- Screen latency calibration and compensation (Admin → General).
### Changed
- `npm run ship`: the PIN is masked in release notes.
- The README is now English only; `CLAUDE.md` was updated.

## [1.1.9] - 2026-12-01
### Changed
- The admin PIN is stored in the source code only as a SHA-256 hash; it is now a single central constant, and `.env` was removed.
- The README was translated into English.
### Fixed
- `npm run ship`: fixed the DEP0190 warning.

## [1.1.8] - 2026-11-30
### Added
- One-command releases (`npm run ship`) and faster update checks.

## [1.1.7] - 2026-11-30
### Added
- Staff can leave the game with Alt+Tab / the Windows key and return to it.
### Changed
- The source code moved to this repository (merged from the former `indie-core-launchpad` repository).

## [1.1.1] – [1.1.6] - 2026-11-30
- Initial releases and trials of the OTA update infrastructure; no separate change records exist in this repository.
