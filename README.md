# ModernArch

A console-style, controller-first frontend for RetroArch (Flatpak), packaged as an AppImage and
built to run as a Sunshine app.

> Status: M1 (read-only data layer). See [docs/PLAN.md](docs/PLAN.md).

## Development

```bash
npm install
npm test            # unit tests (fixtures in tests/fixtures)
npm run dev         # Vite + Electron with hot reload
npm run dist        # typecheck + build + release/ModernArch-<ver>-x86_64.AppImage
```

`MODERNARCH_RA_ROOT=/path/to/retroarch` overrides the RetroArch config root
(default `~/.var/app/org.libretro.RetroArch/config/retroarch`).

## Layout

| Path | Contents |
|---|---|
| `electron/` | Main process: RetroArch config/playlist/core/thumbnail modules, IPC |
| `renderer/` | React UI |
| `shared/` | Types, IPC contract, title parser |
| `tests/` | Vitest suites and a fake RetroArch tree |

## License

MIT
