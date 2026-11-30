# ModernArch

A console-style, controller-first frontend for RetroArch (Flatpak), packaged as an AppImage and
built to run as a Sunshine app.

> Status: M6 (full settings). See [docs/PLAN.md](docs/PLAN.md) and [docs/SUNSHINE.md](docs/SUNSHINE.md). See also [docs/SUNSHINE.md](docs/SUNSHINE.md). See [docs/PLAN.md](docs/PLAN.md).

## Install (Bazzite)

Every push to `main` publishes a rolling **nightly** build:

```bash
mkdir -p ~/Applications
curl -fL -o ~/Applications/ModernArch-x86_64.AppImage \
  https://github.com/mbapple/ModernArch/releases/download/nightly/ModernArch-x86_64.AppImage
chmod +x ~/Applications/ModernArch-x86_64.AppImage
```

Tagged versions (`v*`) are published as regular releases.

## Development

```bash
npm install
npm test            # unit tests (fixtures in tests/fixtures)
npm run dev         # Vite + Electron with hot reload
npm run dist        # typecheck + build + release/ModernArch-x86_64.AppImage
```

`MODERNARCH_RA_ROOT=/path/to/retroarch` overrides the RetroArch config root
(default `~/.var/app/org.libretro.RetroArch/config/retroarch`).

### Headless screenshots (dev aid)

```bash
MODERNARCH_SCREENSHOT=/tmp/shots MODERNARCH_SCREENSHOT_KEYS="Right,Right|Down" \
  npx electron . --ozone-platform=headless --ozone-override-screen-size=1920,1080
```

Saves `0.png` after load, then presses each `|`-separated key group and saves `1.png`, `2.png`…

## Layout

| Path | Contents |
|---|---|
| `electron/` | Main process: RetroArch config/playlist/core/thumbnail modules, IPC |
| `renderer/` | React UI |
| `shared/` | Types, IPC contract, title parser |
| `tests/` | Vitest suites and a fake RetroArch tree |

## License

MIT. Bundles the [Inter](https://rsms.me/inter/) typeface (SIL Open Font License 1.1).
