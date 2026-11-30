# ModernArch — Implementation Plan

A console-style, controller-first frontend for **Flatpak RetroArch on Bazzite**, shipped as an
**AppImage**, reading and writing RetroArch's own config directly and safe to run as a
**Sunshine** app.

RetroArch config root (default, overridable):
`~/.var/app/org.libretro.RetroArch/config/retroarch`

---

## 1. Technology

| Concern | Choice | Why |
|---|---|---|
| Shell | **Electron** | Chromium Gamepad API works on Linux (evdev/Steam Input virtual pads), mature AppImage tooling, no system deps on Bazzite's immutable image. |
| UI | **React + TypeScript + Vite** | Fast iteration, typed IPC contracts. |
| Packaging | **electron-builder → AppImage** (x86_64) | Builds in this Debian container without FUSE. |
| Tests | **Vitest** with fixture RetroArch trees | Parsers/writers are where bugs would corrupt user config. |

*Alternative considered:* Qt/QML + SDL2 (lighter RAM/startup, native gamepad) — more friction to
build in this container and slower UI iteration. Tauri rejected: WebKitGTK gamepad support is
unreliable and WebKitGTK AppImages are fragile.

## 2. Architecture

```
┌──────────── Renderer (React) ────────────┐      ┌──────────── Main process (Node) ────────────┐
│ Focus/spatial-nav engine  ← Gamepad/Keys │ IPC  │ retroarch/paths    locate dirs via retroarch.cfg│
│ Screens: Home rows · Grid · Game sheet   │◄────►│ retroarch/cfg      order/comment-preserving    │
│          Settings (Frontend / RetroArch) │      │ retroarch/playlist .lpl JSON (+ legacy format)  │
│ Title parser · Thumbnail layout          │      │ retroarch/cores    core .info → names/exts/sys  │
└──────────────────────────────────────────┘      │ retroarch/thumbs   libretro thumbnail naming    │
                                                  │ retroarch/writer   ONLY writer: lock, backup,   │
                                                  │                    atomic write, change log     │
                                                  │ retroarch/launcher flatpak spawn + lifecycle     │
                                                  │ store/frontend     ~/.config/modernarch/*.json  │
                                                  └─────────────────────────────────────────────────┘
```

Repo layout:

```
electron/      main process (above modules), preload.ts
renderer/      React app (screens/, components/, nav/, input/)
shared/        IPC types, titleParse.ts, constants
tests/         vitest + fixtures/ (fake RetroArch trees)
docs/          PLAN.md, SUNSHINE.md, CONFIG.md
electron-builder.yml, package.json, tsconfig*.json, vite.config.ts
```

## 3. RetroArch integration

### 3.1 Reading
- **Directories** come from `retroarch.cfg` (`playlist_directory`, `thumbnails_directory`,
  `libretro_directory`, `libretro_info_path`, `assets_directory`, …) with `:` expansion to the
  config root, falling back to Flatpak defaults.
- **Playlists**: every `*.lpl` in the playlist dir (JSON format; legacy 6-line format read-only).
  `content_history.lpl` → Recently Played, `content_favorites.lpl` → Favorites.
- **Consoles vs playlists**: a playlist whose name matches a libretro system/database name
  (`Nintendo - Wii U`, `Sony - PlayStation`, …) or the `db_name` of its entries is a *console*;
  anything else is a custom *playlist*. Overridable per playlist in frontend settings.
- **Cores**: parse `*.info` files (display name, `supported_extensions`, `database`,
  `systemname`) and cross-reference installed `*.so` files. Experimental cores (Wii U, Xbox,
  etc.) appear automatically because nothing is hardcoded — only info files + installed `.so`.
- **Thumbnails**: `thumbnails/<playlist>/Named_{Boxarts,Snaps,Titles,Logos}/<label>.png` with
  libretro's character substitution (`&*/:\`<>?\|"` → `_`), fallback to `db_name` folder, then a
  generated placeholder (title + console icon from RetroArch assets).
- **Play time**: RetroArch runtime logs (`.lrtl`, in `runtime_log_directory` or
  `playlists/logs/[<core>/]`) give play time, last played and play count. RetroArch writes them
  itself on every run (including ours), so we read them, sum across cores, and reload after a
  game exits. Shown in the hero; usable for sorting/rows later.
- **File watching**: reload playlists/cfg when RetroArch (or anything else) changes them.

### 3.2 Writing (and the change log)
All writes go through **one module, `writer`**, which:
1. **Refuses to write while RetroArch is running** (RetroArch rewrites `retroarch.cfg` on exit
   when `config_save_on_exit = true`, which would silently revert our change). Edits are queued
   and applied when RetroArch exits.
2. Takes a **timestamped backup** of the file (`~/.local/state/modernarch/backups/`, rotating).
3. Writes **atomically** (temp file + rename), preserving key order, comments and unknown keys.
4. Appends a **JSONL change log** entry:
   `~/.local/state/modernarch/retroarch-changes.log`
   `{ts, file, kind: "cfg"|"playlist", key|entry, old, new, reason}`
5. A **Change Log screen** in Settings lists entries and offers *Revert* (from backup).

Implemented in `electron/retroarch/writer.ts` (pulled forward from M5 for the launch
prerequisite `quit_on_close_content = "2"`). Files we may write: `retroarch.cfg`, `playlists/*.lpl` (core association, default core),
`content_favorites.lpl` (favorite toggle), and — later — per-core/per-game override `.cfg`/`.opt`.

## 4. UI / UX

### 4.1 Input
- Gamepad API with deadzone + key-repeat (initial delay, accelerating repeat), plus keyboard.
- Default bindings: **A** confirm · **B** back · **X** game options · **Y** favorite/pin ·
  **LB/RB** jump row/section or page · **LT/RT** jump by letter in grids · **Start** settings ·
  **Select** search (later).
- Rebindable in Settings (capture "press a button" dialog), stored in frontend config.
- Input is ignored while a game runs and while the window is unfocused.

### 4.2 Home (configurable rows)
Default rows: **Recently Played → Favorites → Consoles → Playlists**.
Row types: `recent`, `favorites`, `consoles`, `playlists`, `playlist:<name>` (one playlist's games),
`pinned:<name>`. Per row: title, max items, thumbnail type. Add / remove / reorder in Settings.
Horizontal tiles, focused tile scales up; a backdrop + info strip shows the focused game.

### 4.3 Console / Playlist grid
- Opens from a console/playlist tile. Grid of games, sorted A–Z by cleaned title.
- **Pinned section** at the top: per-playlist pins stored **only in frontend config**
  (keyed by playlist + content path, survives relabels). Y toggles pin.
- Letter jump (LT/RT), header with count and current core.

### 4.4 Thumbnails & aspect ratios
- Image aspect ratio measured on load and cached (keyed by file path + mtime).
- **Rows**: fixed tile height, width follows each image's aspect (clamped 0.5–2.0).
- **Grids**: cell aspect = median aspect of that playlist's thumbnails (so DS/GB/wide boxarts
  each get sensible cells); images use `object-fit: contain` over a blurred copy of themselves,
  so nothing is cropped or stretched. Spatial nav is geometric so mixed widths still navigate
  naturally.
- Console tiles use RetroArch's system icons/logos when available.

### 4.5 Titles
`Mario Kart 8 (USA) (En)` → **Mario Kart 8** with faded subtitle `USA · En`.
Parser handles `(...)` and `[...]` groups, `Title, The` → `The Title` (toggle), disc tags
(`(Disc 1)` kept visible in subtitle), and leaves titles without tags untouched. Unit-tested
against a corpus of No-Intro/Redump-style names.

### 4.6 Game options sheet (X on any game)
- **Core association**: list installed cores whose info matches the system / extension; writes
  `core_path`/`core_name` on the playlist entry (and optionally the playlist's
  `default_core_path`). Logged.
- Favorite toggle (synced to `content_favorites.lpl`), Pin toggle (frontend-only).
- Later: per-game core options / overrides.

### 4.7 Settings
- **Frontend**: row editor, keybinds, thumbnail type, title options, console/playlist
  classification, RetroArch path, theme/scale, launch behavior.
- **RetroArch**: curated, typed controls for commonly changed `retroarch.cfg` keys (video
  driver, vsync, fullscreen mode, shaders, run-ahead, rewind, audio latency, hotkeys such as
  quit/menu combo, history size, …) plus an **Advanced** raw key/value editor. All logged.
- **Change Log** viewer with revert.

### 4.8 Theme framework
`shared/theme.ts`: a theme is a **preset** (Midnight, OLED Black, Ember, Arcade) plus
**deep-partial overrides**, stored in `config.json` → `theme`. It resolves to CSS custom
properties on `<html>`; the stylesheet reads only those variables. Knobs: colours (bg, fg,
accent, cards, favourite), focus (scale, ring width, glow, dimming of neighbours, inactive-row
opacity), hero (art: snap/boxart/none, backdrop blur/opacity), layout (tile heights, radius, UI
scale) and font. M7 adds the in-app editor with live preview; adding a knob = one field in
`Theme` + one CSS variable.

## 5. Launching & Sunshine

- Launch: `flatpak run org.libretro.RetroArch -L <core.so> <content> --appendconfig <tmp.cfg>`
  - `--appendconfig` applies per-launch settings (e.g. `video_fullscreen = true`,
    `video_windowed_fullscreen = true` — no mode switch, so the capture never sees a resolution
    change) **without touching** `retroarch.cfg`.
  - **Environment is sanitized** before spawning: AppImage/Electron vars (`LD_LIBRARY_PATH`,
    `APPDIR`, `APPIMAGE`, `ELECTRON_*`, `CHROME_*`, …) are stripped so they can't leak into
    the Flatpak.
- **Stream continuity**: Sunshine keeps a stream alive while the app's process lives. ModernArch
  is the Sunshine app (`cmd` → the AppImage, **not** detached); it never exits on launch, it
  spawns RetroArch as a child, shows a "Now playing" state, pauses rendering/input polling, and
  re-focuses its fullscreen window when RetroArch exits. One process, one stream, from menu to
  game and back.
- Works in Gamescope (Game Mode — newest window takes focus) and in KDE desktop
  (fullscreen + explicit focus on return). `docs/SUNSHINE.md` will give the exact `apps.json`
  entry.
- Quitting a game is RetroArch's job (hotkey combo); Settings exposes that hotkey.

## 6. Frontend config

`~/.config/modernarch/config.json` (versioned schema, migrations):
`retroarchRoot, rows[], keybinds, thumbnailType, titleOptions, playlistOverrides{},
pins{ "<playlist>": ["<content path>", …] }, launch{appendConfig{}}`.
Logs: `~/.local/state/modernarch/` (app log, change log, backups).

## 7. Milestones

| # | Deliverable | Verifiable by |
|---|---|---|
| M0 ✅ | Repo setup, plan (this) | — |
| M1 ✅ | Toolchain scaffold; read-only data layer: cfg, lpl, info, thumbnails, title parser | Vitest on fixtures + your real config copy |
| M2 ✅ | Electron shell, focus engine, gamepad/keyboard input, Home rows (read-only) | Runs in dev; first AppImage |
| M3 ✅ | Grid screen, pins, aspect-ratio layout, title subtitles | AppImage on Bazzite |
| M4 ✅ | Launcher, Sunshine behavior, "Now playing" / return | Stream test on your setup |
| M5 ✅ | `writer` + change log + backups; favorites sync; core association | Tests + log inspection |
| M6 ✅ | Settings: frontend (rows, keybinds…), RetroArch curated + advanced, change-log viewer | — |
| M7 ✅ | On-screen keyboard (search, row names, text settings), theme controls in Settings (§4.8), transitions, optional interface sounds, placeholders, docs, release scripts, CPU pass | — |

## 8. Risks

- **RetroArch overwriting edits** → write only while RetroArch is stopped (see 3.2).
- **Gamepad API quirks** with Steam Input / multiple virtual pads → pick the most recently active
  pad, allow keyboard fallback, expose a "controller test" in Settings.
- **Chromium sandbox in AppImage** → Bazzite allows unprivileged user namespaces; keep
  `--no-sandbox` only as a documented fallback.
- **Focus in KDE Wayland** after a game closes → fullscreen + `focus()`; Game Mode unaffected.
- I can't run Flatpak RetroArch or Sunshine here, so M4 needs testing on your machine.

## 9. Status and deviations (all milestones done)

- **File watching** was replaced by a fingerprint check (mtimes/sizes of cfg + playlists) when the
  window regains focus, plus reloads after every game and edit — no watchers or polling.
- **Theme editor**: knob-by-knob controls live in Settings → Appearance (preset, accent, emphasis,
  glow, dimming, art, sizes, hint style); arbitrary colours remain a config.json override.
- **Writer** landed in M4 (needed for `quit_on_close_content`), M5 built on it.
- **Search** uses the View button and the on-screen keyboard; results keep relevance order.
- **CPU**: gamepad polling runs only while focused with a pad connected; no backdrop-filter or
  continuous animations; backdrop blur rendered at quarter resolution; library views memoized in
  the main process; refetches limited to what a config change can affect.
