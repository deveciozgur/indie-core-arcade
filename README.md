# Indie Core Launchpad: Lobby Prize Rocket

A one-button (`SPACE`) vertical rocket timing game with 8 stages. It runs fullscreen at 1920×1080 in kiosk mode and needs no internet.

This repository holds both the game's source code and the Windows installers and auto-update files ([Releases](../../releases)). Installed kiosks download new versions from here.

The game's interface is in Turkish; on-screen labels are quoted below in Turkish with a translation.

## DESKTOP APP (Windows Setup.exe): recommended installation

1. Download `IndieCore-Launchpad-Setup-<version>.exe` from the [Releases](../../releases/latest) page (or build it into the `release\` folder with `npm run build:win`), copy it to the kiosk computer and run it (on the SmartScreen warning: *More info → Run anyway*). No Node.js, terminal or browser is needed.
2. Setup wizard: the folder can be chosen, a desktop and Start menu shortcut (**Indie Core Launchpad**) is created, and **"Indie Core Launchpad'i Şimdi Çalıştır"** (run now) is checked at the end.
3. Double-click the desktop icon → the game opens straight in fullscreen (frameless, the screen doesn't sleep). Staff can switch to other windows with **Alt+Tab** or the **Win** key; when they return to the game, fullscreen and the keys come back on their own.
4. **Exit:** `Ctrl + Shift + Q` → admin PIN → "Evet, Kapat" (yes, close), or Admin → Sistem (system) → **"Uygulamadan Çık (Masaüstüne Dön)"** (exit to desktop). Alt+F4, Ctrl+W, F5, F11 and F12 don't work.
5. **Data** (stock, settings, logs): `%APPDATA%\Indie Core Launchpad`. Restarting, updating and uninstalling don't delete it. When moving from the Chrome kiosk version: in the old version Admin → Sistem → **Yedek İndir** (download backup), in the desktop app **Yedekten Geri Yükle** (restore from backup).
6. Uninstall: Settings → Apps → Indie Core Launchpad → Uninstall.
7. Service test: `"C:\...\Indie Core Launchpad\IndieCoreLaunchpad.exe" --selftest=C:\temp` → opens hidden, writes `selftest.json` + `selftest.png` (WebGL/GPU, fonts, exit bridge, persistent data) and closes itself. It uses its own data folder (`C:\temp\userdata`), so it doesn't touch the kiosk's stock or logs and also works while the game is running.
8. **Start with Windows:** the installed app registers itself to start when the user signs in (on by default; Admin → Sistem → Yazılım Güncelleme (software update) → **"Windows açılışında otomatik başlat"** (start with Windows)). For the kiosk to come back unattended after a reboot or power cut, also turn on automatic sign-in for the kiosk's Windows account (e.g. with Sysinternals *Autologon*) and set the BIOS to power on after power loss if available.
9. **Clock:** keep Windows time sync on. Prize limits and the big-prize lock continue from the last game record if the clock was set back, and a clock change while the app runs is ignored; the admin panel shows a 🕒 warning in both cases. If the Windows clock is actually right (for example a backup from a computer whose clock was ahead pushed the records forward), press **"Bilgisayar Saati Doğru"** (the computer clock is right) next to the warning.
10. **Watchdog:** while *start with Windows* is on, a hidden Windows scheduled task (`IndieCoreLaunchpad-Watchdog`) checks every minute and reopens the app if it is not running (after a crash or an interrupted update). It does not reopen the app after staff exit with the PIN, or while an update is installing (up to 10 minutes). Turning *start with Windows* off, or uninstalling, removes the task.
11. **Windows settings for an unattended kiosk:** set Windows Update *active hours* to cover the event (or pause updates for the event days), turn notifications off (*Do not disturb*), and turn off USB AutoPlay. If a pop-up still takes focus, the game comes back to the front by itself after 45 s without anyone using the computer.

### Automatic updates (OTA, GitHub Releases)
- The app checks for a new version 3 s after launch and every 4 hours, and **downloads it silently in the background** (only the changed blocks, using `.blockmap`). Without internet nothing is shown and the game isn't affected (details: `%APPDATA%\Indie Core Launchpad\update.log`).
- **It never restarts by itself.** The downloaded version is installed when: Admin → Sistem → *Yazılım Güncelleme* (software update) → **"Güncellemeyi Kur ve Yeniden Başlat"** (install and restart); or, if *"Bekleme Ekranında otomatik kur"* (auto-install on the attract screen) is on, while the kiosk is idle (attract screen ≥15 s, no key pressed in the last 15 s); or when someone exits the app with the PIN. It is **not** installed while Windows shuts down or signs out (a half-finished install could leave a kiosk that doesn't start). If the install can't start (for example the antivirus removed the downloaded file), the app stays open and downloads it again. A newer version published after one was downloaded replaces it.
- Stock, settings and logs are kept through updates (`%APPDATA%\Indie Core Launchpad`).
- **Publishing (one command):** `npm run ship` → bumps the version (+1 patch), builds with `npm run build:win`, verifies the files, creates a `chore(release): vX.Y.Z` commit and tag, pushes, and uploads to this repository (`deveciozgur/indie-core-arcade`) as **Latest** with `gh release create`. Options: `npm run ship -- --minor`, `-- --major`, `-- 1.3.0`, `-- --dry-run` (only shows the plan). Requirements: GitHub CLI after `gh auth login` and a clean `main` branch. The script checks that the admin PIN has not changed (its SHA-256 hash) in both the code and the built package, and refuses to publish otherwise. Setup.exe + `latest.yml` are uploaded to GitHub Releases; installed kiosks find them on their next check. The repository must be **public** (a private repo would require embedding a token in the app).
- Hardening: the desktop app ships with Electron fuses (no run-as-Node, no `NODE_OPTIONS`, no debugger, integrity-checked app archive only) and a Content Security Policy; `ICLP_UPDATE_URL` is accepted only for this repository's Releases or localhost.
- PIN leak guard: `npm install` sets git to use the hooks in `.githooks/`, which refuse a commit whose message or added lines contain the admin PIN (`scripts/pin-scan.mjs`); CI scans every tracked file the same way, and release notes mask it even inside a longer number.
- **Staged rollout:** `npm run ship -- --prerelease` publishes the version as a pre-release that kiosks don't see. Try it on one kiosk (the script prints the command: the service test with `ICLP_UPDATE_URL` set to that release's download folder installs it), then `npm run ship -- --promote` makes it *Latest* for every kiosk. There is no rollback (kiosks never install an older version): to undo a bad release, revert the change and ship a new version.
- Release checks: `npm run ship` scans every tracked file for the admin PIN, checks that `node_modules` matches `package-lock.json`, and runs the unit tests first, then after `build:win` runs the packaged app's self-test in a throwaway data folder (`-- --no-selftest` skips it on a machine without a GPU). Any failure reverts the version bump and publishes nothing; the release commit and tag are pushed together or not at all. GitHub Actions CI also runs the PIN scan, a syntax check of the Electron and script files, typecheck, tests and the web build on every push.
- Service test: with `--selftest`, the `ICLP_UPDATE_URL` environment variable temporarily points the update source at an HTTP folder (`latest.yml` + Setup.exe); it is ignored in normal runs.

Developer: `npm run electron:dev` (Vite + windowed Electron, DevTools open) · `npm run electron:preview` (built version) · `npm run build:win` (Setup.exe → `release/`). Icon: `build/icon.ico` (generated with `build/make_icon.py`).

## FIELD OPERATIONS GUIDE (Event Day)

This guide covers Chrome kiosk mode, the fallback option to the desktop app.

### Setup (once, while online)
1. Install **Node.js LTS** and **Google Chrome** (Edge is used if Chrome is missing) on the kiosk computer.
2. Copy the project folder.
3. Display: 1920×1080; Windows sleep/screen off: **Never** (the game screen also keeps the display awake).

### Event morning
1. **Windows:** double-click `START_KIOSK_WINDOWS.bat` · **macOS:** `START_KIOSK_MAC.command` (first time: `chmod +x START_KIOSK_MAC.command`).
2. The script: dependency check → production build → local server (`http://127.0.0.1:4317`) → fullscreen Chrome kiosk.
3. Sound turns on with the first key press or click. Try the speakers with Admin → Genel & Kurallar (general & rules) → Ses (sound) → **Test** buttons.
4. **Screen latency calibration** (once per screen/TV): first turn on the TV's *Game Mode*, then Admin → Genel & Kurallar → **Gecikme Kalibrasyonu** (latency calibration). Stand where players stand and press SPACE when the yellow ball touches the green line (13 tries, ~30 s, silent). Save the suggested value. Ideally two people measure; save if their results are close.
5. Admin → **Ekonomi & Denge** (economy & balance): choose the scenario (in the morning Mode 2 Balanced, near closing Mode 3 Happy Hour) and check the stock.
6. Take a starting backup with Admin → Sistem → **Yedekle** (back up).

### During the day
- If the browser closes or crashes, it **reopens by itself** within 3 s; no data is lost. If the local server stops, the launcher restarts it and reopens the browser.
- If a player leaves the screen, it returns to the attract screen after 20 s. The admin panel closes after 2 minutes idle.
- Every few hours: Admin → Sistem → **Yedekle** (copy it to a USB drive).
- End of day: Admin → **Etkinlik Raporunu İndir (CSV)** (download the event report) at the top of the panel.

### Closing / switching computers
- To close completely: in the game `Ctrl + Shift + X` → admin PIN → "Evet, Kapat" (or Admin → Sistem → "Uygulamadan Çık" (exit the app)). The browser closes, the launcher doesn't reopen it, and the local server stops. Fallback: `STOP_KIOSK_WINDOWS.bat` (Mac: Ctrl+C in Terminal).
- Moving to a backup computer: old one → Admin → Sistem → **Yedekle** → run the script on the new computer → Admin → Sistem → **Yedekten Geri Yükle** (restore from backup).

### Keyboard shortcuts
| Key | Function |
|---|---|
| `SPACE` | Start / fire / (Mode B) continue · skip the result screen (after 2 s) |
| `← →` / `1` `2` | Stamp choice (Standard / Turbo) |
| `M` | Mute / unmute instantly (icon at bottom left) |
| `Ctrl + Shift + A` | Hidden admin panel → admin PIN (5 clicks in 2 s in the top-right corner also open it) |
| `Ctrl + Shift + Q` (or X) | Exit the app / kiosk → admin PIN + confirmation |
| `Ctrl + Shift + Enter` | Staff approval: +1 play credit (when "Görevli onayı" / staff approval is on). Asks for the admin PIN on first use; after that it works without the PIN for 4 hours |
| `Ctrl + Shift + T` | Staff: next game gets Turbo Boost (stamp mode "Görevli verir" / given by staff). Same PIN rule as `Ctrl + Shift + Enter` |
| `Esc` | **Pause menu** (on every screen, including the demo flight): Oyuna Dön (resume) · Ses Aç/Kapat (sound on/off) · Ayarlar (settings, PIN) · Oyundan Çık (quit, PIN). While the menu is open the game/demo freezes; Esc again to continue. In the admin panel, Esc closes the panel and returns to the menu. |

### Kiosk protections
F5, Ctrl+R, Ctrl+P, Ctrl+S, F12, Ctrl+Shift+I, Alt+←/→, Backspace back, right-click, text selection, dragging and zoom are blocked; a 1.5 s key lock on screen transitions; the game result is written crash-safely in one operation (log + stock), and the last good copy of the settings is kept as `.bak`.
**Can't be blocked:** Ctrl+W, Alt+F4, Alt+Tab and the Windows key belong to the browser/operating system; if the browser closes, the script reopens it. For a full lockdown, Windows "Assigned Access (Kiosk)" mode is recommended.
**Note:** `--incognito` is deliberately not used: in incognito mode, stock and logs are deleted when the browser closes. The kiosk uses a separate `.kiosk-profile` profile in the project folder (it doesn't touch your personal Chrome).

## Installation

```bash
npm install
npm run dev        # http://localhost:5173
```

For a permanent setup: `npm run build` → `npm run preview` (serves the dist folder).

Chrome for a real kiosk:

```bash
chrome --kiosk --autoplay-policy=no-user-gesture-required http://localhost:5173
```

## Visual Layer: Real-Time 3D (Three.js / React Three Fiber)

- **Scene:** `src/three/`, a fullscreen R3F canvas behind the HUD. A procedural rocket (lathe body, 3 delta fins, clearcoat glass cockpit, titanium nozzle), a launch pad with clamp arms, torus stage gates, InstancedMesh particles (flame, smoke, sparks, 3D confetti), a sky that changes with altitude, 3D clouds/planets/asteroids/stars and a golden aurora at the summit.
- **Lighting:** Key (warm, shadow-casting, PCFSoftShadowMap soft shadows) + Fill (blue-purple) + Rim (outline), plus a dynamic rocket engine point light under the nozzle that flickers with the flame (orange → warm white with thrust, cyan on the PERFECT burst) and lights the pad at launch. No internet needed.
- **PBR reflections:** `DynamicEnv` in `Scene3D.tsx` renders a tiny environment scene (the altitude sky + horizon glow, three studio softboxes and cyan/gold neon ring lights) into one fixed cube camera target and lets three.js turn it into the PMREM environment map. It is re-rendered at 16 altitude steps (cinematic mode only), so the sky and neon colors shift on the rocket as it climbs; no render targets are reallocated. The rocket body is clearcoated with a procedural panel-seam / rivet roughness map, the nozzle is brushed titanium, and the pad and its clamp hinges are satin / polished metal.
- **Camera:** spring follow, FOV that widens with speed, micro-shake on launch/hit/burn; a close hero shot on the attract screen.
- **Prizes:** the 8 prizes are procedural 3D models; the icons in the right panel are renders of these models taken at startup. On the PS5 card and the victory screen, the model rotates in its own small canvas.
- **Logic split:** `src/game/engine.ts` is only timing/game logic; the 3D scene reads the state through `sceneBus`.

## VFX & Performance (Technical Art)

- **Post-processing:** `src/three/Effects.tsx`: HDR (half-float) selective neon Bloom (threshold 1.2: only the HDR flame, plasma trail, sparks, gate energy currents, shockwaves and PS5 gold lights; the HUD and "PERFECT!" are DOM text, so they never blur), depth of field focused on the rocket (cinematic only), ACES Filmic tone mapping (exposure 1.25), color grading that restores saturation, a cinematic vignette.
- **Space dust parallax:** three point layers around the camera — a sparse, faint foreground layer (blurred by the depth of field), a mid layer and a dense far layer; they wrap vertically so they exist at every altitude, and get stronger in space.
- **Graphics mode & Auto-FPS Guard:** Admin → Genel & Kurallar → *Grafik Modu* (graphics mode): **Sinematik (Ultra)** (cinematic; default: depth of field, dynamic reflections, full bloom, pixel ratio 1.5) or **Standart (60 FPS)** (standard; no depth of field, frozen reflections, lighter bloom, pixel ratio 1.0). In cinematic mode, if the frame rate stays under the threshold for 2 s in a row, the guard switches to standard for the session (the setting is unchanged; "Sinematiği yeniden dene" (retry cinematic) resets it). Threshold = min(52, 87% of the measured display refresh rate), so a 50 Hz TV doesn't trigger it. The guard doesn't measure while the admin panel, a PIN pad or the ESC menu is open (their full-screen blur costs frames). The panel shows the live mode and FPS (`src/three/quality.ts`).
- **Atmosphere:** `src/three/sky.ts` + `World.tsx`: a sky shader and scene fog that follow altitude:
  - stages 1–3: deep blue-turquoise lower atmosphere with a warm sun glow on the horizon;
  - stages 4–6: dark purple → navy stratosphere with a red/amber sunset band; the stars start to appear;
  - stages 7–8: near-black orbit with a dense star field, a faint distant nebula (an additive fbm shader plane that follows the camera) and the golden aurora at the summit.
  
  The lights follow too (`Lights` in `Scene3D.tsx`): the ambient light dims and the rim / fill lights turn neon cyan / magenta in orbit (only colors and intensities change, so no shader recompiles).
- **Rocket & pad:** a three-layer flame (white-yellow core, orange body, cyan neon halo cone that flickers with thrust); at launch a ring of large smoke billows rolls sideways off the pad with skidding sparks.
- **VFX:** `Fx.tsx` (pooled InstancedMesh: plasma exhaust, exhaust rings, smoke, sparks, metallic double-sided confetti ribbons), `Trail.tsx` (camera-facing plasma ribbon), `SpeedLines.tsx` (warp lines), `Gates.tsx` (GLSL energy current, electric sparks, shockwave disc).
- **Performance:** no object allocation in frame loops (cached vectors/colors, struct-of-arrays pools, a dead particle = scale 0), `dpr={[1, 1.5]}`, a single shadow-casting light (1024²), shader pre-compilation at startup, the victory light stays in the scene (so that a change in the light count doesn't recompile every shader).

## Sound Engine (procedural, no files)

`src/lib/audio.ts`: every sound is synthesized with the Web Audio API (oscillators, BiquadFilter, white/pink noise). Output chain: glue compressor → limiter (−3 dB) → mute → master volume.

- Attract mode: a sub-bass that breathes every 4 s + a crystal sonar ping (can be turned on/off in Admin)
- Countdown pulses at 220/330/440 Hz; FIRE: a 120 ms ignition punch (160 → 42 Hz pitch drop + a filtered white-noise hit), then a pink-noise roar + a sub-bass drop
- Engine body: a 45–85 Hz sub-bass rumble (triangle + slightly detuned sawtooth through a low-pass) whose pitch and cutoff rise with speed; a pink-noise body whose low-pass opens with thrust and altitude; a radar lock ticking that speeds up near the target
- Atmosphere: a band-pass wind layer that is dense on the low stages and fades out through the stratosphere, handing over to a deep-space drone (55 Hz + its fifth, slowly breathing LFO) on stages 6–8; tension pad from stage 4, heartbeat from stage 6, a rising riser on stages 7–8
- Hit: a pentatonic climb per stage C4 D4 E4 G4 A4 C5 D5 that gets brighter every stage (filters open, an upper sparkle from stage 4), a C6 chord at the summit; PERFECT adds a short crystal chime on the root, its fifth and its octave
- Burn: a power cut (pitch drop) + an air "puff" when the parachute opens
- Prize: a clear 5-note crystal arpeggio (sine + soft triangle harmonic, micro echo); big prize / champion / summit: layered chords, a rising synth fanfare, a crystal shimmer and firework crackles
- Safety: the demo flight is fully silent (the autopilot engine gets a no-op audio object); the engine voices ramp down and disconnect when it stops; ESC pause and the "Ses" switch both gate everything through the one mute gain. An offline render check of everything at once peaks at −2.8 dBFS with no clipped samples.
- Admin → Genel & Kurallar → Ses: master volume 0–100%, attract sound on/off, test buttons

## Game Feel & Juice

- **Hit-stop:** a 35 ms motion freeze on a hit (40 ms on a PERFECT; only the flash + ring wave continue), then the rocket shoots forward. Engine timing isn't affected.
- **PERFECT (inner 25% of the window):** a neon cyan/magenta "PERFECT!" flash with the sub-line *MÜKEMMEL İSABET* (perfect hit), a neon double screen-edge frame with a soft glow, the 40 ms hit-stop, a two-tone shockwave at the gate (wider cyan disc + gold ring), and an extra thrust burst from the nozzle (a long plasma jet + shock rings) on top of the gold sparks.
- **Camera shake:** light on launch, graded on hits by quality, and heavier (vertical + a little horizontal) on stages 6–8.
- **Glass HUD:** in-game top bar, combo badge and the left "Canlı Uçuş" (live flight) card are dark glass (`rgba(7, 9, 19, 0.72)`, blur, thin neon border); the top bar has an 8-segment stage meter (passed green, current pulsing cyan / gold on 7–8, failed red). Stage, combo, last hit and score values pop with a small scale spring when they change. The left badge and the prize tower keep their bright style.
- **Celebration:** on any prize the result screen fires 3D fireworks (6 bursts, 12 and faster for big prizes; they stop while the ESC menu is open) and a pulsing radial glow behind the card; the champion screen gets a pulsing golden glow under its rays. Both stay under the staff PIN / hold layer.
- **Hit quality (feedback only):** inner 25% MÜKEMMEL / perfect (gold sparks, strong camera punch) · middle HARİKA / great (green shockwave) · outer 10% KIL PAYI / SON ANDA / close call (orange).
- **Late-press tolerance:** Admin → Genel → "Geç basma toleransı" (late-press tolerance, default 18 ms, 0 = off). It never exceeds 25% of the stage tolerance (PS5 ±12 ms → at most 3 ms), and it is never applied on stages with a stock/limit block or a win-rate intervention.
- **Screen latency compensation:** TVs and monitors (especially with *Game Mode* off) show the picture 30–120 ms late, so players press late. Admin → Genel → "Ekran gecikmesi telafisi" (screen latency compensation, 0–150 ms, default 0) is subtracted from every press. The **Gecikme Kalibrasyonu** test measures it: a ball rises with the same approach curve as the rocket, the staff member presses SPACE as it touches the line, 3 warm-up + 10 measured tries; outliers are dropped and the median is suggested. The test is silent (speaker latency differs from the picture) and doesn't show per-try results (so the tester doesn't adjust). The attract demo's autopilot ignores the compensation.
- **Double-press lock:** presses within 180 ms after an accepted press are ignored (in Mode B an accidental second press after "continue" doesn't burn the stage).
- **Tempo:** stages 4–6 add a focus vignette + a tightening tension sound; the heartbeat sound starts at stage 6.
- **Critical stages 7–8:** while approaching, the camera moves in (dramatic zoom, closer on stage 8), a micro camera shake grows as the line gets closer (a few pixels; off in the attract demo), the camera pulses with the heartbeat, golden bloom flares, and a synthesized **riser** (two octave saws + a rising air sweep, about 1.5 octaves) climbs with the approach and cuts off sharply on the hit or burn.
- **Interface:** a screen-edge energy pulse (120 ms), a growing combo badge on the right (x2 … x8 ZİRVE! / summit!), springy screen transitions.

## Daily Leaderboard: "Günün Pilotları" (pilots of the day)

A light competition layer on top of the game. It **never** changes prizes, stock, win rates or timing (`src/lib/leaderboard.ts`).
- **Flight score (Uçuş Skoru):** each passed stage gives `(100 + 150 × accuracy) × stage number × combo multiplier`, where accuracy = 1 − |deviation| / visible tolerance (closer to the line center = more points) and the combo multiplier = 1 + 0.1 × (combo − 1). Reaching the summit adds +1000. The maximum is about 14,200. The live score shows in the left "Canlı Uçuş" card, the points of each hit appear under the hit text, and the score is shown on the result card, stored in the play log (`score`) and exported in the CSV (as the `puan` (score) column).
- **Arcade name entry:** if the score makes today's top 5, a name screen opens before the result card (the prize and stock are already saved). Type up to 5 letters/digits (Turkish letters allowed), Backspace deletes, ENTER saves; or ←→ to pick a box and ↑↓ to change the letter, or the on-screen ▲▼ buttons and KAYDET (save). SPACE is ignored. After 10 s without input it saves what was typed, or **PILOT** if empty.
- **Top 5 card:** "TOP 5 — GÜNÜN PİLOTLARI" (top 5 — pilots of the day) on the attract screen and during the demo flight, to the right of the rocket.
- **New day:** the table switches to the new day by itself at midnight. Admin → İstatistik & Log (statistics & log) → **Liderlik Tablosunu Sıfırla (Yeni Gün)** (reset the leaderboard, new day) clears it by hand. Stored in localStorage (`ic-launchpad-leaderboard-v1`, on the desktop app under `%APPDATA%\Indie Core Launchpad`) and included in full backups.

## Game Economy & Balance (Admin → Ekonomi & Denge)

- **Preset scenarios:** Mode 1 Controlled · Mode 2 Balanced (recommended, the default for new installs) · Mode 3 Happy Hour. They change only speed / tolerance / win rate / the big-prize lock; stock, prize names and limits are kept.
- **Estimated success:** for each stage, the pass probability and the cumulative chance of reaching it, the expected prizes per 100 games, "the stock lasts about how many games", and the real pass rate measured from the logs (`src/lib/economy.ts`).
  - Estimated reach on the balanced curve: S2 93% · S5 46% · S8 ≈ 1.2% (crowd model: 30% beginner / 50% average / 20% expert).
- **When stock runs out:** TÜKENDİ / sold out (can't be passed) · A: the prize of the stage below · B: a backup / surprise prize pool (when the pool runs out, the stage below).
- **Big-prize time lock:** after stage 7/8 is won, that stage's window closes for X minutes; the tower shows 🔒 and the time.
- **Turbo Boost (2+ stamps):** a +20% target window on the first 2 stages. Chosen on the player screen (← →) or with the staff key.

## Event Show: Attract Mode & Champion Screen

**Attract mode (automatic demo flight).** 3 s after the attract screen opens, the rocket climbs the 8 stages on autopilot: hit particles, cinematic side camera angles, the summit show; then it returns to the pad and the loop repeats. The demo is **silent**, uses no stock, writes no logs and uses no credits. On top, a breathing call-to-action layer: *SPACE TUŞUNA BAS VE FIRLAT!* (press SPACE and launch!) + *ZİRVEDE {stage 8 prize} VAR • ŞANSINI DENE!* (the summit holds {prize}, try your luck!). The moment the player presses SPACE, the demo leaves the scene and the real game starts from stage 1. The demo stops while the admin panel is open.

**Champion celebration & photo screen.** When a big prize is won (default: stages 7 and 8), it opens instead of the standard result card: *👑 INDIE CORE ŞAMPİYONU!* (Indie Core champion!) + the prize + date/time + a prize code; in the 3D scene a golden halo, confetti rain and fireworks, and a victory fanfare.
- **No automatic reset**; SPACE/Enter don't close it either. The screen stays until staff approve.
- **"GÖREVLİ ONAYI: YENİ OYUNCUYA GEÇ"** (staff approval: next player) at the bottom right → admin PIN or a **3 s hold** → attract screen.
- Setting: Admin → Genel & Kurallar → *Şampiyon kutlama ekranı* (champion celebration screen): **Stages 7 and 8 / Stage 8 only / Off**. Backup/surprise pool prizes don't open the champion screen.

## HUD Layout (1920×1080)

- **Left:** a 3D embossed logo button, a 3-step "Nasıl Oynanır" (how to play), the Recent Winners feed.
- **Center:** the stage pill, countdown, bouncing TAM İSABET / HARİKA / SÜPER (bullseye / great / super) texts, the "ŞİMDİ BAS" (press now) indicator, a giant SPACEBAR key.
- **Right:** 8 prize cards, stock pills, an altitude rail, the golden PS5 card.

The fonts (Fredoka + Rubik) are bundled locally with `@fontsource`, including Turkish characters (latin-ext).

## Shortcuts

| Shortcut | Function |
|---|---|
| `SPACE` | Start the game / fire / (Mode B) continue |
| `Ctrl + Shift + A` | Hidden admin panel (asks for the PIN) |
| 5 clicks in the top-right corner within 2 s | Admin panel (touch/mouse) |
| `Ctrl + Shift + Q` (or X) | Exit the app / kiosk (PIN + confirmation) |
| `Ctrl + Shift + Enter` | Staff approval: +1 play credit (when "Görevli onayı" / staff approval is on). Asks for the admin PIN on first use; after that it works without the PIN for 4 hours |
| `Ctrl + Shift + T` | Staff: next game gets Turbo Boost (2+ stamps; stamp mode "Görevli verir" / given by staff). Same PIN rule as `Ctrl + Shift + Enter` |
| `M` | Mute / unmute instantly (status icon in the bottom-left corner) |
| `Esc` | **Pause menu** (on every screen, including the demo flight): Oyuna Dön (resume) · Ses Aç/Kapat (sound on/off) · Ayarlar (settings, PIN) · Oyundan Çık (quit, PIN). While the menu is open the game/demo freezes; Esc again to continue. In the admin panel, Esc closes the panel and returns to the menu. |

The admin PIN is **fixed** and is shared with staff separately; its plaintext is **not** in this repository (the repo is public). The code only keeps its SHA-256 hash (`src/lib/defaults.ts` → `ADMIN_PIN_SHA256`); the entered PIN is hashed and compared (`src/lib/pin.ts`). Every PIN point (Settings / admin panel, Oyundan Çık (quit) and `Ctrl + Shift + Q`, the champion screen's staff approval, the kiosk exit endpoint, the Electron main process) uses the same hash. The PIN pad never shows the digits (only ••••). The panel has no option to change the PIN; restoring a JSON backup and "Fabrika Ayarına Döndür" (reset to factory settings) cannot change it (settings have no PIN field). `npm run ship` refuses to publish if the hash differs from the expected value. Note: the hash of a 4-digit PIN can be brute-forced, so this only hides the PIN from people reading the code — the real protection is physical access control at the kiosk.

## Mechanics

- The rocket reaches each stage line in `Speed (ms)`. Pressing SPACE within `± Tolerance (ms)` of the exact moment it reaches the line counts as a success; the target zone on screen is drawn exactly from this window.
- If **Win %** is below 100 and the roll fails, the real window shrinks to 20% inside the visible zone and shifts to one edge (micro-slip).
- If **stock is 0** or the **daily/hourly limit is reached**: in "TÜKENDİ · Geçilemez" (sold out, can't pass) mode the window closes completely; in "Alt Ödüle Düş" (fall back to a lower prize) mode the stage can be passed, and the prize drops to a lower stage that has stock.
- **Mode A (Safe):** on a burn, the prize of the last passed stage. **Mode B (Risk):** after each stage, SPACE = continue, waiting takes the prize; on a burn, only the stage-1 consolation prize.

## Event Analytics & End-of-Day Report

`src/lib/report.ts`. Nothing extra is counted in the background: every play log already has a timestamp, so all figures are computed from the game history (they stay consistent with log backups and restores, and clearing the logs clears them too).
- **Live counters** at the top of the admin panel, on every tab: total games, total prizes won (with the prize rate), big prizes (champion: from the stage set in "Şampiyon kutlama ekranı", stage 7 if that is off) and the average stage reached; each shows the all-time value and today's.
- **Hourly activity:** Admin → İstatistik & Log → *Saatlik Yoğunluk* (hourly activity): games and prizes per hour for the chosen day, with the busiest hour.
- **Etkinlik Raporunu İndir (CSV)** (download the event report): one `.csv` file with sections: summary, hourly breakdown (date, hour range, games, prizes, big prizes), remaining stock (per stage: remaining, given out, daily/hourly limit, plus the backup pool) and the full game history including the score. It uses `;` as the separator, decimal commas, a UTF-8 BOM and CRLF line ends, so Turkish Excel opens it directly in columns. Cells that start like a formula (`=`, `+`, `-`, `@`) are prefixed with `'` in both CSV exports, so a player name cannot run as an Excel formula.

## Data

Settings, stock and game history are kept in the browser's LocalStorage (same computer + same browser profile); the desktop app keeps them in `%APPDATA%\Indie Core Launchpad`. The desktop app also appends every game to `plays.jsonl` in that folder; if the stored logs are ever damaged, they are restored from it on the next start (clearing the logs or restoring a backup archives the old file as `plays-<date>.jsonl`). They can be exported as CSV/JSON from Panel → İstatistik & Log (statistics & log), or as the event report above. Don't forget to take a backup at the end of the event.

## Structure

```
electron/             Desktop app: main process (kiosk window, updates, PIN exit), preload bridge
src/
  game/engine.ts      Game loop, phases and timing (draws nothing)
  game/runtime.ts     Micro-slip/stock logic, prize resolution
  game/demo.ts        Attract-mode autopilot flight
  three/              Real-time 3D scene (React Three Fiber)
  lib/audio.ts        Web Audio synthesized sounds
  lib/store.ts        LocalStorage, limits, CSV/JSON export
  lib/defaults.ts     Default 8 stages, settings and the admin PIN
  components/         Attract, game, result, player sign-up, PIN, admin panel
scripts/release.mjs   One-command release (npm run ship)
```
