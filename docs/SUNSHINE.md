# Streaming ModernArch with Sunshine

ModernArch is designed to *be* the Sunshine app. It never exits when you start a game:
RetroArch runs as a child process, shows up fullscreen above ModernArch on the same display,
and when you quit the game, focus returns to ModernArch. Because the app process lives for the
whole session, Sunshine keeps **one stream** open from the menu, into games, and back.

## 1. Put the AppImage somewhere stable

```bash
mkdir -p ~/Applications
curl -fL -o ~/Applications/ModernArch-x86_64.AppImage \
  https://github.com/mbapple/ModernArch/releases/download/nightly/ModernArch-x86_64.AppImage
chmod +x ~/Applications/ModernArch-x86_64.AppImage
```

## 2. Add the app in Sunshine

Web UI → **Applications → Add New**:

| Field | Value |
|---|---|
| Application Name | `ModernArch` |
| Command | `/var/home/<you>/Applications/ModernArch-x86_64.AppImage` |
| Detached Commands | *(empty)* |
| Auto Detach | **off** |
| Wait All | **on** — the stream ends only when ModernArch *and* RetroArch have exited |
| Exit Timeout | `5` |

Or add it to `~/.config/sunshine/apps.json`:

```json
{
  "name": "ModernArch",
  "cmd": "/var/home/<you>/Applications/ModernArch-x86_64.AppImage",
  "auto-detach": false,
  "wait-all": true,
  "exit-timeout": 5,
  "image-path": ""
}
```

Use the full path (`/var/home/...` on Bazzite) — Sunshine does not expand `~`.

## 3. In a session

- Pick a game → RetroArch opens fullscreen in the same stream.
- Quit the game with your RetroArch hotkey (or Quick Menu → Close Content / Quit) → you're back
  in ModernArch, and Recently Played / play time are refreshed.
- If RetroArch hangs or ends up behind ModernArch, press **B twice** on the *Now playing* screen
  to close it (escalates to `flatpak kill` after 3 s).
- Ending the stream: quit ModernArch (Moonlight's *Quit App*, or Settings → Quit once M6 lands).

## Notes

- **Display environment.** If Sunshine starts ModernArch without `WAYLAND_DISPLAY`/`DISPLAY`,
  ModernArch looks for `$XDG_RUNTIME_DIR/wayland-0` (or X `:0`) itself.
- **No resolution switching.** Games launch with your own `retroarch.cfg` untouched. On KDE Wayland
  RetroArch's fullscreen doesn't change the display mode, so the capture never sees a mode switch.
  Per-launch overrides can be set in `config.json` → `launch.appendConfig` (passed with
  `--appendconfig`); be aware that with `config_save_on_exit = "true"` RetroArch may save them into
  `retroarch.cfg` on exit.
- **Closing a game returns to ModernArch.** RetroArch's *Quit on Close Content* must be on for
  that; otherwise *Close Content* drops into RetroArch's own menu. Before each launch ModernArch
  makes sure `quit_on_close_content` is `"2"` (*CLI*: applies only to games started from the
  command line, i.e. from ModernArch — RetroArch opened on its own behaves as before). The change
  is backed up and logged like every other write (`config.json` → `launch.ensureQuitOnClose: false`
  turns this off).
- **Changes to RetroArch files** are logged to `~/.local/state/modernarch/retroarch-changes.log`
  (one JSON line per key: time, file, old, new, reason, backup) with backups in
  `~/.local/state/modernarch/backups/`.
- **Logs.** `~/.local/state/modernarch/modernarch.log` (launch commands, exit codes) and
  `~/.local/state/modernarch/retroarch-last.log` (RetroArch output of the last game).
