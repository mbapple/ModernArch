# ModernArch

A console-style, controller-first frontend for **Flatpak RetroArch on Bazzite**, packaged as an
AppImage and built to be streamed with **Sunshine**. It reads RetroArch's own playlists,
thumbnails, history, favorites and play time, and writes changes back to RetroArch (safely, with
backups and a change log).

## Features

- **Home rows you configure**: Recently Played, Favorites, Consoles, Playlists, or any single
  console/playlist; reorder, rename, limit.
- **Collection grids** sized to each console's box-art shape, with frontend-only **pins** on top,
  letter jumps and a searchable library (**View** button).
- **Play time** from RetroArch's runtime logs; clean titles (`Mario Kart 8` with `USA · En` as a
  faded subtitle).
- **Launches through Flatpak RetroArch** and stays open as the Sunshine app, so the stream never
  drops between menu and game. Closing a game returns to ModernArch.
- **Edits synced with RetroArch**: favorites, per-game and per-playlist core, curated RetroArch
  settings (quit combo, video, latency…) and an Advanced editor for every setting. Every write is
  refused while RetroArch runs, backed up, and logged with revert.
- **Themes**: presets, accent colours, focus emphasis, sizes, colour or outline button hints,
  optional interface sounds.
- **Light on resources**: no polling while idle or while a game runs, cached library views, cheap
  blur, no always-on animations.

## Install (Bazzite)

Every push to `main` publishes a rolling **nightly** build:

```bash
mkdir -p ~/Applications
curl -fL -o ~/Applications/ModernArch-x86_64.AppImage \
  https://github.com/mbapple/ModernArch/releases/download/nightly/ModernArch-x86_64.AppImage
chmod +x ~/Applications/ModernArch-x86_64.AppImage
```

Tagged versions (`v*`) are published as regular releases. For streaming setup see
[docs/SUNSHINE.md](docs/SUNSHINE.md).

## Controls

| Button (Xbox layout) | Home | Grid | Menus |
|---|---|---|---|
| D-pad / left stick | Move | Move | Move · ◀▶ change value |
| A | Play / open | Play | Select |
| B | — | Back | Back |
| X | Game options | Game options | — |
| Y | Favorite | Pin | — |
| LB / RB | Page | Page | Page |
| LT / RT | Start / end of row | Previous / next letter | — |
| View | Search | Search | — |
| Menu (Start) | Settings | Settings | — |

On the on-screen keyboard: A types, B deletes, X space, Y shift, Start done. A physical keyboard
works everywhere (arrows, Enter, Esc; it types directly into the on-screen keyboard). All buttons
are rebindable in **Settings → Controls**.

## Files

| Path | What |
|---|---|
| `~/.var/app/org.libretro.RetroArch/config/retroarch` | RetroArch config ModernArch reads/writes |
| `~/.config/modernarch/config.json` | ModernArch settings ([reference](docs/CONFIG.md)) |
| `~/.local/state/modernarch/retroarch-changes.log` | Every change made to RetroArch files (JSON lines) |
| `~/.local/state/modernarch/backups/` | Backups taken before each write |
| `~/.local/state/modernarch/modernarch.log` | App log (launch commands, exit codes) |
| `~/.local/state/modernarch/retroarch-last.log` | RetroArch output of the last game |

## Troubleshooting

- **No games** — the screen shows which RetroArch folder was used and why. Override it with
  `MODERNARCH_RA_ROOT=/path/to/retroarch` or `retroarchRoot` in `config.json`.
- **A game won't launch** — check `retroarch-last.log`; set a core with **X → Change core**.
- **Closing a game opens RetroArch's menu** — keep *Settings → Launching games → Return here when
  a game is closed* on.
- **Undo a RetroArch change** — *Settings → Change log*, select the entry.

## Development

```bash
npm install
npm test            # unit tests (fixtures in tests/fixtures)
npm run dev         # Vite + Electron with hot reload
npm run dist        # typecheck + build + release/ModernArch-x86_64.AppImage
```

`MODERNARCH_RA_ROOT=/path/to/retroarch` overrides the RetroArch config root.

### Releasing

```bash
npm run release:patch    # runs tests + typecheck, bumps version, commits, tags vX.Y.Z
git push --follow-tags   # CI builds the AppImage and publishes the GitHub release
```

### Headless screenshots (dev aid)

```bash
MODERNARCH_SCREENSHOT=/tmp/shots MODERNARCH_SCREENSHOT_KEYS="Right,Right|Down" \
  npx electron . --ozone-platform=headless --ozone-override-screen-size=1920,1080
```

Saves `0.png` after load, then presses each `|`-separated key group and saves `1.png`, `2.png`…

## Layout

| Path | Contents |
|---|---|
| `electron/` | Main process: RetroArch cfg/playlist/core/thumbnail/runtime modules, writer, launcher, IPC |
| `renderer/` | React UI: screens, components, input, styles |
| `shared/` | Types, IPC contract, config/theme models, title parser, search, grid model |
| `tests/` | Vitest suites and a fake RetroArch tree |
| `docs/` | Plan, Sunshine setup, config reference |

## License

MIT. Bundles the [Inter](https://rsms.me/inter/) typeface (SIL Open Font License 1.1).
