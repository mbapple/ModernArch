# `config.json` reference

`~/.config/modernarch/config.json` holds ModernArch's own settings. Everything here is editable in
**Settings**; the file is for backups and hand-tuning. Unknown or invalid values fall back to
defaults (a file that isn't valid JSON is renamed to `config.json.broken-<time>`).
ModernArch never writes RetroArch files from this config except where noted.

```jsonc
{
  "version": 1,

  // RetroArch config root (default: ~/.var/app/org.libretro.RetroArch/config/retroarch).
  // MODERNARCH_RA_ROOT in the environment wins over this.
  "retroarchRoot": "/var/home/me/.var/app/org.libretro.RetroArch/config/retroarch",

  // Home rows, top to bottom. type: recent | favorites | consoles | playlists | playlist
  "rows": [
    { "id": "recent", "type": "recent", "limit": 20 },
    { "id": "favorites", "type": "favorites" },
    { "id": "consoles", "type": "consoles" },
    { "id": "playlists", "type": "playlists" },
    { "id": "playlist-4", "type": "playlist", "playlist": "Mario", "title": "Mario games", "limit": 50 }
  ],
  "hideEmptyRows": true,

  // Which art game tiles show, first found wins: boxart | title | snap | logo
  "thumbnailOrder": ["boxart", "title", "snap"],
  // "Legend of Zelda, The" → "The Legend of Zelda"
  "moveArticles": true,

  // Gamepad: standard-mapping button index → action. Keyboard: KeyboardEvent.key → action.
  // Actions: up down left right confirm back options favorite pagePrev pageNext
  //          jumpPrev jumpNext settings search
  "keybinds": { "gamepad": { "0": "confirm", "1": "back" }, "keyboard": { "Enter": "confirm" } },

  // Force a playlist into the Consoles or Playlists row.
  "kindOverrides": { "Couch Co-op": "playlist" },

  // Per-playlist pinned games (content paths). ModernArch only.
  "pins": { "Nintendo - Wii U": ["/var/mnt/ROMs/WiiU/Mario Kart 8 (USA).wua"] },

  // Theme: a preset (midnight | oled | ember | arcade) plus overrides of any field.
  "theme": {
    "preset": "midnight",
    "overrides": {
      "colors": { "accent": "#ff7a45" },
      "glyphs": "outline",
      "focus": { "scale": 1.1, "glow": false, "dimOthers": 0.7, "inactiveRowOpacity": 0.55, "ring": 0.2 },
      "hero": { "art": "snap", "backdropBlur": 3, "backdropOpacity": 0.35 },
      "layout": { "tileHeight": 8, "tileHeightFocused": 14, "gridCellHeight": 12, "radius": 0.6, "uiScale": 1 }
    }
  },

  "launch": {
    // Before each launch, set RetroArch's quit_on_close_content to "2" (CLI) if it's off, so
    // closing a game returns here. This writes retroarch.cfg (backed up + logged).
    "ensureQuitOnClose": true,
    // retroarch.cfg keys passed only to launches from ModernArch (--appendconfig).
    // With config_save_on_exit = "true", RetroArch may save these into retroarch.cfg.
    "appendConfig": {}
  },

  // Interface sounds and their volume (0–1; perceptual curve, 0.7 default).
  "sounds": false,
  "soundVolume": 0.7
}
```
