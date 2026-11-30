/** Data shapes shared between the main process and the renderer (over IPC). */
import type { ThemeConfig } from './theme';

export type ThumbnailKind = 'boxart' | 'snap' | 'title' | 'logo';

export interface PlayStats {
  /** Total play time across cores, in seconds. */
  seconds: number;
  /** RetroArch local time "YYYY-MM-DD HH:MM:SS". */
  lastPlayed?: string;
  playCount: number;
}

export interface GameEntry {
  /** Content path — the game's identity. */
  path: string;
  /** Raw RetroArch label, e.g. "Mario Kart 8 (USA) (En)". */
  label: string;
  title: string;
  subtitle: string;
  /** Playlist this entry belongs to (system/collection). */
  playlist: string;
  /** System name the entry belongs to (from db_name or playlist). */
  system?: string;
  /** Friendly system name, e.g. "PlayStation 2". */
  systemDisplay?: string;
  corePath?: string;
  coreName?: string;
  /** Index of the entry inside its playlist file. */
  index: number;
  favorite: boolean;
  /** From RetroArch runtime logs, if any. */
  stats?: PlayStats;
  /** `ma-file://` URL of the preferred thumbnail, if any. */
  thumb?: string;
  /** Width / height of `thumb`, read from the file header (undefined if unknown). */
  thumbAspect?: number;
  /** Console icon (RetroArch menu assets) for placeholders when the game has no art. */
  systemIcon?: string;
  /** Secondary image for backdrops (snap/title), if any. */
  backdrop?: string;
}

export type CollectionKind = 'console' | 'playlist';

export interface Collection {
  name: string;
  /** Human name, e.g. "Wii U". */
  displayName: string;
  /** e.g. "Nintendo". */
  manufacturer?: string;
  kind: CollectionKind;
  count: number;
  defaultCorePath?: string;
  defaultCoreName?: string;
  /** `ma-file://` URL of a system icon/logo, if any. */
  icon?: string;
  /** Playlists: a game logo (Named_Logos) representing the playlist. */
  logo?: string;
  /** Screenshots for the background slideshow while highlighted. */
  slides: string[];
}

export interface LibrarySnapshot {
  root: string;
  collections: Collection[];
  recent: GameEntry[];
  favorites: GameEntry[];
  warnings: string[];
}

// ---------- Games ----------

export interface GameExit {
  game?: GameEntry;
  code: number | null;
  signal: string | null;
  durationMs: number;
  logFile: string;
}

export interface GameState {
  running: boolean;
  game?: GameEntry;
  startedAt?: number;
  lastExit?: GameExit;
}

export type LaunchResult =
  | { ok: true; coreName?: string; coreSource?: 'associated' | 'installed-by-id' | 'compatible'; notes?: string[] }
  | { ok: false; error: string };

// ---------- Editing ----------

export interface CoreOption {
  id: string;
  displayName: string;
  /** Supports this game (database or extension match). */
  compatible: boolean;
  experimental: boolean;
}

export interface CoreMenu {
  /** Core set on the game itself, if any. */
  gameCore?: { id: string; name: string };
  /** The playlist's default core, if any. */
  playlistDefault?: { id: string; name: string };
  /** The game's own playlist (for "set as default"); undefined for history/favorites-only entries. */
  playlist?: string;
  options: CoreOption[];
}

export interface ChangeEntry {
  ts: string;
  kind: 'cfg' | 'playlist';
  file: string;
  key: string;
  old: string | null;
  new: string | null;
  reason: string;
  backup?: string;
}

export interface RetroArchSettings {
  values: Record<string, string>;
  /** Edits are refused while RetroArch runs. */
  running: boolean;
  cfgFile: string;
}

export type EditResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

// ---------- Home rows ----------

export type RowType = 'recent' | 'favorites' | 'consoles' | 'playlists' | 'playlist';

export interface RowConfig {
  id: string;
  type: RowType;
  /** Shown above the row; defaults per type. */
  title?: string;
  /** For type "playlist": the playlist name. */
  playlist?: string;
  /** Max items; 0 = unlimited. */
  limit?: number;
}

export type Tile =
  | { kind: 'game'; key: string; game: GameEntry }
  | { kind: 'collection'; key: string; collection: Collection };

export interface HomeRow {
  id: string;
  title: string;
  type: RowType;
  tiles: Tile[];
}

// ---------- Frontend config ----------

export type Action =
  | 'up' | 'down' | 'left' | 'right'
  | 'confirm' | 'back' | 'options' | 'favorite'
  | 'pagePrev' | 'pageNext' | 'jumpPrev' | 'jumpNext'
  | 'settings' | 'search';

export interface Keybinds {
  /** Standard-mapping gamepad button index → action. */
  gamepad: Record<string, Action>;
  /** KeyboardEvent.key → action. */
  keyboard: Record<string, Action>;
}

export interface FrontendConfig {
  version: 1;
  retroarchRoot?: string;
  rows: RowConfig[];
  hideEmptyRows: boolean;
  /** Preference order for game tiles; first existing image wins. */
  thumbnailOrder: ThumbnailKind[];
  moveArticles: boolean;
  keybinds: Keybinds;
  /** Force a playlist to be shown as console or playlist. */
  kindOverrides: Record<string, CollectionKind>;
  /** Per-playlist pinned content paths (frontend only). */
  pins: Record<string, string[]>;
  theme: ThemeConfig;
  launch: LaunchConfig;
  /** Interface sounds (off by default). */
  sounds: boolean;
  /** Interface sound volume, 0–1. */
  soundVolume: number;
}

export interface LaunchConfig {
  /**
   * retroarch.cfg keys applied only for launches from ModernArch (via --appendconfig). Empty by
   * default. Note: with config_save_on_exit, RetroArch may persist these into retroarch.cfg.
   */
  appendConfig: Record<string, string>;
  /**
   * Before launching, make sure retroarch.cfg has quit_on_close_content set to "CLI" so closing a
   * game returns to ModernArch instead of RetroArch's menu (written + logged by the writer).
   */
  ensureQuitOnClose: boolean;
}
