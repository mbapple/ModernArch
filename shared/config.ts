import { DEFAULT_THEME_CONFIG, normalizeThemeConfig } from './theme';
import type { FrontendConfig, Keybinds, RowConfig, RowType } from './types';

export const DEFAULT_ROW_TITLES: Record<RowType, string> = {
  recent: 'Recently Played',
  favorites: 'Favorites',
  consoles: 'Consoles',
  playlists: 'Playlists',
  playlist: 'Playlist',
};

export const DEFAULT_ROWS: RowConfig[] = [
  { id: 'recent', type: 'recent', limit: 20 },
  { id: 'favorites', type: 'favorites' },
  { id: 'consoles', type: 'consoles' },
  { id: 'playlists', type: 'playlists' },
];

/** Xbox-style standard mapping (what Sunshine's `xone` pad and Steam Input expose). */
export const DEFAULT_KEYBINDS: Keybinds = {
  gamepad: {
    '0': 'confirm', // A
    '1': 'back', // B
    '2': 'options', // X
    '3': 'favorite', // Y
    '4': 'pagePrev', // LB
    '5': 'pageNext', // RB
    '6': 'jumpPrev', // LT
    '7': 'jumpNext', // RT
    '8': 'search', // View/Back
    '9': 'settings', // Menu/Start
    '12': 'up',
    '13': 'down',
    '14': 'left',
    '15': 'right',
  },
  keyboard: {
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right',
    Enter: 'confirm',
    Escape: 'back',
    Backspace: 'back',
    x: 'options',
    f: 'favorite',
    PageUp: 'pagePrev',
    PageDown: 'pageNext',
    Home: 'jumpPrev',
    End: 'jumpNext',
    s: 'settings',
    '/': 'search',
  },
};

export function defaultConfig(): FrontendConfig {
  return {
    version: 1,
    rows: structuredClone(DEFAULT_ROWS),
    hideEmptyRows: true,
    thumbnailOrder: ['boxart', 'title', 'snap'],
    moveArticles: true,
    keybinds: structuredClone(DEFAULT_KEYBINDS),
    kindOverrides: {},
    pins: {},
    theme: structuredClone(DEFAULT_THEME_CONFIG),
    launch: { appendConfig: {}, ensureQuitOnClose: true },
    sounds: false,
    soundVolume: 0.7,
  };
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Merges a stored (possibly partial/older/hand-edited) config over the defaults. */
export function normalizeConfig(raw: unknown): FrontendConfig {
  const d = defaultConfig();
  if (!isObj(raw)) return d;
  const rows = Array.isArray(raw.rows)
    ? (raw.rows.filter((r) => isObj(r) && typeof r.type === 'string' && r.type in DEFAULT_ROW_TITLES) as unknown as RowConfig[])
        .map((r, i) => ({ ...r, id: typeof r.id === 'string' && r.id ? r.id : `row-${i}` }))
    : d.rows;
  return {
    version: 1,
    retroarchRoot: typeof raw.retroarchRoot === 'string' && raw.retroarchRoot ? raw.retroarchRoot : undefined,
    rows,
    hideEmptyRows: typeof raw.hideEmptyRows === 'boolean' ? raw.hideEmptyRows : d.hideEmptyRows,
    thumbnailOrder: Array.isArray(raw.thumbnailOrder) && raw.thumbnailOrder.length
      ? (raw.thumbnailOrder as FrontendConfig['thumbnailOrder'])
      : d.thumbnailOrder,
    moveArticles: typeof raw.moveArticles === 'boolean' ? raw.moveArticles : d.moveArticles,
    keybinds: {
      gamepad: isObj(raw.keybinds) && isObj(raw.keybinds.gamepad)
        ? (raw.keybinds.gamepad as Keybinds['gamepad']) : d.keybinds.gamepad,
      keyboard: isObj(raw.keybinds) && isObj(raw.keybinds.keyboard)
        ? (raw.keybinds.keyboard as Keybinds['keyboard']) : d.keybinds.keyboard,
    },
    kindOverrides: isObj(raw.kindOverrides) ? (raw.kindOverrides as FrontendConfig['kindOverrides']) : {},
    pins: isObj(raw.pins) ? (raw.pins as FrontendConfig['pins']) : {},
    theme: normalizeThemeConfig(raw.theme),
    sounds: typeof raw.sounds === 'boolean' ? raw.sounds : false,
    soundVolume:
      typeof raw.soundVolume === 'number' && Number.isFinite(raw.soundVolume)
        ? Math.min(1, Math.max(0, raw.soundVolume))
        : d.soundVolume,
    launch: {
      appendConfig:
        isObj(raw.launch) && isObj(raw.launch.appendConfig)
          ? Object.fromEntries(Object.entries(raw.launch.appendConfig).filter(([, v]) => typeof v === 'string')) as Record<string, string>
          : {},
      ensureQuitOnClose: isObj(raw.launch) && typeof raw.launch.ensureQuitOnClose === 'boolean' ? raw.launch.ensureQuitOnClose : true,
    },
  };
}
