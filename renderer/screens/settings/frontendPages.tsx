/** Frontend (ModernArch-only) settings pages. Everything saves to config.json immediately. */
import type { MenuItem } from '../../components/Menu';
import { DEFAULT_KEYBINDS, DEFAULT_ROW_TITLES } from '../../../shared/config';
import { resolveTheme, THEME_PRESETS, DEFAULT_THEME_CONFIG } from '../../../shared/theme';
import {
  ACCENTS,
  ACTION_LABELS,
  LIMIT_OPTIONS,
  addRow,
  bindingsFor,
  buttonName,
  cycle,
  moveRow,
  nearest,
  optionLabel,
  removeRow,
  rowTitle,
  setThemeOverride,
  updateRow,
  type Option,
} from '../../../shared/settingsModel';
import type { Action, CollectionKind, RowType, ThumbnailKind } from '../../../shared/types';
import type { Page, SettingsCtx } from './types';
import { playForAction, setSoundVolume } from '../../sound';

/** A left/right/A-cycled option row. */
export function choice<T>(
  id: string,
  label: string,
  options: Option<T>[],
  current: T,
  onChange: (v: T) => void,
  detail?: string,
): MenuItem {
  return {
    id,
    label,
    detail,
    value: optionLabel(options, current),
    onLeft: () => onChange(cycle(options, current, -1)),
    onRight: () => onChange(cycle(options, current, 1)),
    onSelect: () => onChange(cycle(options, current, 1)),
  };
}

export const ON_OFF: Option<boolean>[] = [
  { value: false, label: 'Off' },
  { value: true, label: 'On' },
];

// ---------- Home rows ----------

const ROW_TYPE_LABEL: Record<RowType, string> = {
  recent: 'Recently played games',
  favorites: 'RetroArch favorites',
  consoles: 'All consoles',
  playlists: 'All custom playlists',
  playlist: 'Games from one playlist',
};

export function rowsPage(ctx: SettingsCtx): Page {
  const { config, save, push } = ctx;
  return {
    kicker: 'Settings · Home',
    title: 'Home rows',
    subtitle: 'Rows appear on Home in this order',
    items: [
      ...config.rows.map((r, i) => ({
        id: r.id,
        label: `${i + 1}. ${rowTitle(r)}`,
        detail: ROW_TYPE_LABEL[r.type],
        value: r.limit ? `${r.limit} items` : undefined,
        onSelect: () => push({ kind: 'row', id: r.id }),
      })),
      { id: 'add', label: '+ Add row', onSelect: () => push({ kind: 'addRow' }) },
      { id: 's-opt', label: 'Options', section: true },
      choice('hideEmpty', 'Hide empty rows', ON_OFF, config.hideEmptyRows, (v) => save({ ...config, hideEmptyRows: v })),
      {
        id: 'reset',
        label: 'Reset rows to default',
        onSelect: () =>
          push({
            kind: 'confirm',
            title: 'Reset Home rows?',
            detail: 'Recently Played, Favorites, Consoles, Playlists',
            confirmLabel: 'Reset rows',
            onConfirm: () => save({ ...config, rows: [
              { id: 'recent', type: 'recent', limit: 20 },
              { id: 'favorites', type: 'favorites' },
              { id: 'consoles', type: 'consoles' },
              { id: 'playlists', type: 'playlists' },
            ] }),
          }),
      },
    ],
  };
}

export function rowPage(ctx: SettingsCtx, id: string): Page {
  const { config, save, pop, push } = ctx;
  const i = config.rows.findIndex((r) => r.id === id);
  const r = config.rows[i];
  if (!r) return { kicker: 'Settings · Home', title: 'Row removed', items: [] };
  const setRows = (rows: typeof config.rows) => save({ ...config, rows });
  return {
    kicker: 'Settings · Home rows',
    title: rowTitle(r),
    subtitle: ROW_TYPE_LABEL[r.type],
    items: [
      {
        id: 'rename',
        label: 'Rename',
        value: rowTitle(r),
        onSelect: () =>
          ctx.editText({
            title: 'Row name',
            initial: rowTitle(r),
            onSubmit: (t) => setRows(updateRow(config.rows, id, { title: t.trim() || undefined })),
          }),
      },
      { id: 'up', label: 'Move up', disabled: i === 0, onSelect: () => setRows(moveRow(config.rows, id, -1)) },
      { id: 'down', label: 'Move down', disabled: i === config.rows.length - 1, onSelect: () => setRows(moveRow(config.rows, id, 1)) },
      ...(r.type === 'consoles' || r.type === 'playlists'
        ? []
        : [
            choice('limit', 'Number of items', LIMIT_OPTIONS, r.limit ?? 0, (v) =>
              setRows(updateRow(config.rows, id, { limit: v || undefined })),
            ),
          ]),
      {
        id: 'remove',
        label: 'Remove row',
        danger: true,
        onSelect: () =>
          push({
            kind: 'confirm',
            title: `Remove “${rowTitle(r)}”?`,
            confirmLabel: 'Remove row',
            onConfirm: () => {
              setRows(removeRow(config.rows, id));
              pop(); // leave the deleted row's page too
            },
          }),
      },
    ],
  };
}

export function addRowPage(ctx: SettingsCtx): Page {
  const { config, save, pop, push } = ctx;
  const add = (type: RowType) => {
    save({ ...config, rows: addRow(config.rows, type) });
    pop();
  };
  return {
    kicker: 'Settings · Home rows',
    title: 'Add row',
    items: [
      ...(['recent', 'favorites', 'consoles', 'playlists'] as RowType[]).map((t) => ({
        id: t,
        label: DEFAULT_ROW_TITLES[t],
        detail: ROW_TYPE_LABEL[t],
        onSelect: () => add(t),
      })),
      { id: 'playlist', label: 'One console or playlist…', detail: ROW_TYPE_LABEL.playlist, onSelect: () => push({ kind: 'addPlaylistRow' }) },
    ],
  };
}

export function addPlaylistRowPage(ctx: SettingsCtx): Page {
  const { config, save, pop } = ctx;
  const sorted = [...ctx.collections].sort((a, b) => a.kind.localeCompare(b.kind) || a.displayName.localeCompare(b.displayName));
  return {
    kicker: 'Settings · Home rows',
    title: 'Choose a console or playlist',
    empty: 'Loading…',
    items: sorted.map((c) => ({
      id: c.name,
      label: c.displayName,
      detail: `${c.kind === 'console' ? (c.manufacturer ?? 'Console') : 'Playlist'} · ${c.count} games`,
      onSelect: () => {
        save({ ...config, rows: addRow(config.rows, 'playlist', c.name) });
        pop(); // back past the "add row" page
        pop();
      },
    })),
  };
}

// ---------- Controls ----------

const ACTION_ORDER: Action[] = ['confirm', 'back', 'options', 'favorite', 'settings', 'pagePrev', 'pageNext', 'jumpPrev', 'jumpNext', 'up', 'down', 'left', 'right'];

export function controlsPage(ctx: SettingsCtx, device: 'gamepad' | 'keyboard'): Page {
  const { config, save, push } = ctx;
  const map = config.keybinds[device];
  const name = (b: string) => (device === 'gamepad' ? buttonName(b) : b === ' ' ? 'Space' : b);
  return {
    kicker: 'Settings · Controls',
    title: device === 'gamepad' ? 'Controller buttons' : 'Keyboard keys',
    subtitle: 'Select an action, then press the button to use. Buttons swap if already used.',
    items: [
      choice<'gamepad' | 'keyboard'>(
        'device',
        'Device',
        [
          { value: 'gamepad', label: 'Controller' },
          { value: 'keyboard', label: 'Keyboard' },
        ],
        device,
        (d) => {
          ctx.pop();
          push({ kind: 'controls', device: d });
        },
      ),
      { id: 's-actions', label: 'Actions', section: true },
      ...ACTION_ORDER.map((a) => ({
        id: a,
        label: ACTION_LABELS[a],
        value: bindingsFor(map, a).map(name).join(' / ') || '—',
        onSelect: () => push({ kind: 'capture', device, action: a }),
      })),
      { id: 's-reset', label: '', section: true },
      {
        id: 'reset',
        label: `Reset ${device === 'gamepad' ? 'controller' : 'keyboard'} to defaults`,
        onSelect: () =>
          save({ ...config, keybinds: { ...config.keybinds, [device]: structuredClone(DEFAULT_KEYBINDS[device]) } }),
      },
    ],
  };
}

// ---------- Appearance ----------

const SCALES: Option<number>[] = [
  { value: 1.03, label: 'Subtle' },
  { value: 1.06, label: 'Normal' },
  { value: 1.1, label: 'Strong' },
  { value: 1.14, label: 'Maximum' },
];
const DIM: Option<number>[] = [
  { value: 1, label: 'Off' },
  { value: 0.8, label: 'Light' },
  { value: 0.6, label: 'Medium' },
  { value: 0.4, label: 'Strong' },
];
const UI_SCALE: Option<number>[] = [0.85, 0.9, 1, 1.1, 1.2, 1.3].map((v) => ({ value: v, label: `${Math.round(v * 100)}%` }));
const ROW_SIZE: Option<number>[] = [
  { value: 11, label: 'Small' },
  { value: 14, label: 'Medium' },
  { value: 17, label: 'Large' },
];
const GRID_SIZE: Option<number>[] = [
  { value: 9, label: 'Small' },
  { value: 12, label: 'Medium' },
  { value: 15, label: 'Large' },
];
/** 10%–100% in 10% steps (0.1–1.0). */
const VOLUME: Option<number>[] = Array.from({ length: 10 }, (_, i) => ({ value: (i + 1) / 10, label: `${(i + 1) * 10}%` }));
const THUMB_ORDERS: Option<string>[] = [
  { value: 'boxart,title,snap', label: 'Box art' },
  { value: 'title,snap,boxart', label: 'Title screen' },
  { value: 'snap,title,boxart', label: 'Screenshot' },
  { value: 'logo,boxart,title,snap', label: 'Logo' },
];

export function appearancePage(ctx: SettingsCtx): Page {
  const { config, save } = ctx;
  const t = resolveTheme(config.theme);
  const setT = (path: Parameters<typeof setThemeOverride>[1], v: unknown) =>
    save({ ...config, theme: setThemeOverride(config.theme, path, v) });
  const presets: Option<string>[] = Object.entries(THEME_PRESETS).map(([value, p]) => ({ value, label: p.name }));
  return {
    kicker: 'Settings · Appearance',
    title: 'Appearance',
    subtitle: 'Changes apply instantly',
    items: [
      choice('preset', 'Theme', presets, config.theme.preset, (v) => save({ ...config, theme: { preset: v, overrides: {} } }), 'Choosing a theme resets the tweaks below'),
      choice('accent', 'Accent colour', ACCENTS, t.colors.accent, (v) => setT(['colors', 'accent'], v)),
      { id: 's-focus', label: 'Highlighted game', section: true },
      choice('scale', 'Emphasis', SCALES, nearest(SCALES, t.focus.scale), (v) => setT(['focus', 'scale'], v)),
      choice('glow', 'Glow', ON_OFF, t.focus.glow, (v) => setT(['focus', 'glow'], v)),
      choice('dim', 'Dim other games', DIM, nearest(DIM, t.focus.dimOthers), (v) => setT(['focus', 'dimOthers'], v)),
      choice<'snap' | 'boxart' | 'none'>(
        'heroArt',
        'Large artwork',
        [
          { value: 'snap', label: 'Screenshot' },
          { value: 'boxart', label: 'Box art' },
          { value: 'none', label: 'None' },
        ],
        t.hero.art,
        (v) => setT(['hero', 'art'], v),
      ),
      choice<'color' | 'outline'>(
        'glyphs',
        'Button hints',
        [
          { value: 'color', label: 'Colour' },
          { value: 'outline', label: 'White outline' },
        ],
        t.glyphs,
        (v) => setT(['glyphs'], v),
      ),
      { id: 's-size', label: 'Size', section: true },
      choice('uiScale', 'Interface size', UI_SCALE, nearest(UI_SCALE, t.layout.uiScale), (v) => setT(['layout', 'uiScale'], v)),
      choice('rowSize', 'Home tile size', ROW_SIZE, nearest(ROW_SIZE, t.layout.tileHeightFocused), (v) => {
        const theme = setThemeOverride(setThemeOverride(config.theme, ['layout', 'tileHeightFocused'], v), ['layout', 'tileHeight'], Math.round(v * 0.57));
        save({ ...config, theme });
      }),
      choice('gridSize', 'Grid tile size', GRID_SIZE, nearest(GRID_SIZE, t.layout.gridCellHeight), (v) => setT(['layout', 'gridCellHeight'], v)),
      { id: 's-art', label: 'Artwork & names', section: true },
      choice('thumbs', 'Game tiles show', THUMB_ORDERS, config.thumbnailOrder.join(','), (v) =>
        save({ ...config, thumbnailOrder: v.split(',') as ThumbnailKind[] }),
      'Falls back to other art when missing'),
      choice('articles', '“Zelda, The” → “The Zelda”', ON_OFF, config.moveArticles, (v) => save({ ...config, moveArticles: v })),
      { id: 's-sound', label: 'Sound', section: true },
      choice('sounds', 'Interface sounds', ON_OFF, config.sounds, (v) => save({ ...config, sounds: v })),
      {
        ...choice('soundVolume', 'Volume', VOLUME, nearest(VOLUME, config.soundVolume), (v) => {
          // Apply immediately and preview at the new level.
          setSoundVolume(v);
          playForAction('confirm');
          save({ ...config, soundVolume: v });
        }),
        ...(config.sounds ? {} : { disabled: true, onLeft: undefined, onRight: undefined, onSelect: undefined }),
      },
      {
        id: 'resetTheme',
        label: 'Reset appearance',
        onSelect: () => save({ ...config, theme: structuredClone(DEFAULT_THEME_CONFIG) }),
      },
    ],
  };
}

// ---------- Library ----------

export function libraryPage(ctx: SettingsCtx): Page {
  const { config, save } = ctx;
  const opts: Option<CollectionKind | 'auto'>[] = [
    { value: 'auto', label: 'Auto' },
    { value: 'console', label: 'Console' },
    { value: 'playlist', label: 'Playlist' },
  ];
  const sorted = [...ctx.collections].sort((a, b) => a.name.localeCompare(b.name));
  return {
    kicker: 'Settings · Library',
    title: 'Consoles & playlists',
    subtitle: 'Decide which row each playlist appears in',
    empty: 'Loading…',
    items: sorted.map((c) => {
      const cur = config.kindOverrides[c.name] ?? 'auto';
      return choice(c.name, c.displayName, opts, cur, (v) => {
        const kindOverrides = { ...config.kindOverrides };
        if (v === 'auto') delete kindOverrides[c.name];
        else kindOverrides[c.name] = v;
        save({ ...config, kindOverrides });
      }, cur === 'auto' ? `Detected: ${c.kind}` : c.name);
    }),
  };
}

// ---------- Launching ----------

export function launchPage(ctx: SettingsCtx): Page {
  const { config, save } = ctx;
  const extra = Object.entries(config.launch.appendConfig);
  return {
    kicker: 'Settings · Launching',
    title: 'Launching games',
    items: [
      choice('quitOnClose', 'Return here when a game is closed', ON_OFF, config.launch.ensureQuitOnClose, (v) =>
        save({ ...config, launch: { ...config.launch, ensureQuitOnClose: v } }),
      'Keeps RetroArch’s “Quit on Close Content” at CLI before each launch'),
      { id: 's-append', label: 'Per-launch RetroArch overrides (config.json → launch.appendConfig)', section: true },
      ...(extra.length
        ? extra.map(([k, v]) => ({ id: `ac-${k}`, label: k, value: v, disabled: true }))
        : [{ id: 'none', label: 'None', disabled: true }]),
    ],
  };
}
