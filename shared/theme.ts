/**
 * Theme model. A theme = a preset + user overrides, flattened into CSS custom properties on
 * <html>. Every visual knob the stylesheet uses is exposed here so the Settings UI (M6/M7) can
 * edit themes without touching CSS.
 */

export interface ThemeColors {
  bg: string;
  fg: string;
  accent: string;
  card: string;
  cardHi: string;
  favorite: string;
}

export interface ThemeFocus {
  /** Scale applied to the focused tile. */
  scale: number;
  /** Focus ring width in rem. */
  ring: number;
  /** Glow around the focused tile. */
  glow: boolean;
  /** Brightness of non-focused tiles in the focused row (1 = no dimming). */
  dimOthers: number;
  /** Opacity of rows other than the focused one. */
  inactiveRowOpacity: number;
}

export interface ThemeHero {
  /** Large artwork for the focused game in the hero area. */
  art: 'snap' | 'boxart' | 'none';
  /** Backdrop blur in rem (0 = sharp). */
  backdropBlur: number;
  backdropOpacity: number;
}

export interface ThemeLayout {
  /** Tile height in rem for non-focused rows. */
  tileHeight: number;
  /** Tile height in rem for the focused row. */
  tileHeightFocused: number;
  /** Grid cell height in rem (collection screen). */
  gridCellHeight: number;
  /** Corner radius in rem. */
  radius: number;
  /** UI scale multiplier (1 = 1rem is 1/54 of screen height). */
  uiScale: number;
}

export interface Theme {
  colors: ThemeColors;
  /** Button hints: filled Xbox colours or white outlines. */
  glyphs: 'color' | 'outline';
  focus: ThemeFocus;
  hero: ThemeHero;
  layout: ThemeLayout;
  fontFamily: string;
}

export interface ThemeConfig {
  preset: string;
  /** Deep-partial overrides on top of the preset. */
  overrides: DeepPartial<Theme>;
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

const MIDNIGHT: Theme = {
  colors: {
    bg: '#0c0e13',
    fg: '#f2f4f8',
    accent: '#6aa8ff',
    card: '#171a22',
    cardHi: '#20242f',
    favorite: '#ffcf5c',
  },
  glyphs: 'color',
  focus: { scale: 1.06, ring: 0.2, glow: false, dimOthers: 0.7, inactiveRowOpacity: 0.55 },
  hero: { art: 'snap', backdropBlur: 3, backdropOpacity: 0.35 },
  layout: { tileHeight: 8, tileHeightFocused: 14, gridCellHeight: 12, radius: 0.6, uiScale: 1 },
  fontFamily: "'Inter Variable', Inter, 'Noto Sans', system-ui, sans-serif",
};

export const THEME_PRESETS: Record<string, { name: string; theme: Theme }> = {
  midnight: { name: 'Midnight', theme: MIDNIGHT },
  oled: {
    name: 'OLED Black',
    theme: {
      ...MIDNIGHT,
      colors: { ...MIDNIGHT.colors, bg: '#000000', card: '#111216', cardHi: '#1b1d23' },
      hero: { ...MIDNIGHT.hero, backdropOpacity: 0.25 },
    },
  },
  ember: {
    name: 'Ember',
    theme: {
      ...MIDNIGHT,
      colors: { ...MIDNIGHT.colors, bg: '#120c0b', accent: '#ff7a45', card: '#231918', cardHi: '#33221f' },
    },
  },
  arcade: {
    name: 'Arcade',
    theme: {
      ...MIDNIGHT,
      colors: { ...MIDNIGHT.colors, bg: '#0d0a1a', accent: '#c86bff', card: '#1c1630', cardHi: '#2a2145' },
      focus: { ...MIDNIGHT.focus, scale: 1.12 },
    },
  },
};

export const DEFAULT_THEME_CONFIG: ThemeConfig = { preset: 'midnight', overrides: {} };

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Deep-merges overrides onto base, ignoring keys/types the base doesn't have. */
function mergeInto<T>(base: T, over: unknown): T {
  if (!isObj(over) || !isObj(base)) return base;
  const out: Record<string, unknown> = { ...base };
  for (const [k, bv] of Object.entries(base)) {
    const ov = over[k];
    if (ov === undefined) continue;
    if (isObj(bv)) out[k] = mergeInto(bv, ov);
    else if (typeof ov === typeof bv) out[k] = ov;
  }
  return out as T;
}

export function resolveTheme(cfg: ThemeConfig | undefined): Theme {
  const preset = THEME_PRESETS[cfg?.preset ?? '']?.theme ?? MIDNIGHT;
  return mergeInto(preset, cfg?.overrides);
}

export function normalizeThemeConfig(raw: unknown): ThemeConfig {
  if (!isObj(raw)) return structuredClone(DEFAULT_THEME_CONFIG);
  return {
    preset: typeof raw.preset === 'string' && raw.preset in THEME_PRESETS ? raw.preset : DEFAULT_THEME_CONFIG.preset,
    overrides: isObj(raw.overrides) ? (raw.overrides as DeepPartial<Theme>) : {},
  };
}

/** Flattens a theme to CSS custom properties consumed by styles.css. */
export function themeToCssVars(t: Theme): Record<string, string> {
  return {
    '--bg': t.colors.bg,
    '--fg': t.colors.fg,
    '--accent': t.colors.accent,
    '--card': t.colors.card,
    '--card-hi': t.colors.cardHi,
    '--favorite': t.colors.favorite,
    '--focus-scale': String(t.focus.scale),
    '--ring': `${t.focus.ring}rem`,
    '--glow': t.focus.glow ? '1' : '0',
    '--dim-others': String(t.focus.dimOthers),
    '--inactive-row-opacity': String(t.focus.inactiveRowOpacity),
    '--hero-art-display': t.hero.art === 'none' ? 'none' : 'block',
    '--backdrop-blur': `${t.hero.backdropBlur}rem`,
    '--backdrop-opacity': String(t.hero.backdropOpacity),
    '--tile-h': `${t.layout.tileHeight}rem`,
    '--tile-h-focused': `${t.layout.tileHeightFocused}rem`,
    '--grid-cell-h': `${t.layout.gridCellHeight}rem`,
    '--radius': `${t.layout.radius}rem`,
    '--ui-scale': String(t.layout.uiScale),
    '--font': t.fontFamily,
  };
}
