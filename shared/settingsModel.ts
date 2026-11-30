/** Pure helpers behind the Settings screens (unit-tested; no React, no IO). */
import { DEFAULT_ROW_TITLES } from './config';
import type { DeepPartial, Theme, ThemeConfig } from './theme';
import type { Action, Keybinds, RowConfig, RowType } from './types';

export interface Option<T> {
  value: T;
  label: string;
}

/** Next/previous option, wrapping. Unknown current values start from the first option. */
export function cycle<T>(options: Option<T>[], current: T, dir: 1 | -1): T {
  if (options.length === 0) return current;
  const i = options.findIndex((o) => o.value === current);
  const n = i < 0 ? (dir === 1 ? 0 : options.length - 1) : (i + dir + options.length) % options.length;
  return options[n]!.value;
}

export function optionLabel<T>(options: Option<T>[], current: T, fallback?: string): string {
  return options.find((o) => o.value === current)?.label ?? fallback ?? String(current);
}

/** Nearest option for numeric settings that may hold values not in the list. */
export function nearest(options: Option<number>[], value: number): number {
  return options.reduce((best, o) => (Math.abs(o.value - value) < Math.abs(best - value) ? o.value : best), options[0]!.value);
}

// ---------- Home rows ----------

export function rowTitle(r: RowConfig): string {
  return r.title || (r.type === 'playlist' && r.playlist) || DEFAULT_ROW_TITLES[r.type];
}

export function moveRow(rows: RowConfig[], id: string, dir: 1 | -1): RowConfig[] {
  const i = rows.findIndex((r) => r.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= rows.length) return rows;
  const out = [...rows];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}

export function removeRow(rows: RowConfig[], id: string): RowConfig[] {
  return rows.filter((r) => r.id !== id);
}

export function addRow(rows: RowConfig[], type: RowType, playlist?: string): RowConfig[] {
  let n = rows.length;
  const ids = new Set(rows.map((r) => r.id));
  let id = `${type}-${n}`;
  while (ids.has(id)) id = `${type}-${++n}`;
  // Single-playlist rows default to 50 games so a 1000-game console doesn't become one huge row.
  const limit = type === 'recent' ? 20 : type === 'playlist' ? 50 : undefined;
  return [...rows, { id, type, ...(playlist ? { playlist } : {}), ...(limit ? { limit } : {}) }];
}

export function updateRow(rows: RowConfig[], id: string, patch: Partial<RowConfig>): RowConfig[] {
  return rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
}

export const LIMIT_OPTIONS: Option<number>[] = [
  { value: 10, label: '10' },
  { value: 20, label: '20' },
  { value: 30, label: '30' },
  { value: 50, label: '50' },
  { value: 100, label: '100' },
  { value: 0, label: 'All' },
];

// ---------- Controls ----------

export const ACTION_LABELS: Record<Action, string> = {
  confirm: 'Select / Play',
  back: 'Back',
  options: 'Game options',
  favorite: 'Favorite (Home) / Pin (grid)',
  settings: 'Settings',
  search: 'Search (reserved)',
  pagePrev: 'Page left / up',
  pageNext: 'Page right / down',
  jumpPrev: 'Previous letter / start',
  jumpNext: 'Next letter / end',
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
};

/** Standard-mapping button names (Xbox layout, as Sunshine's xone pad reports). */
export const BUTTON_NAMES: Record<string, string> = {
  '0': 'A', '1': 'B', '2': 'X', '3': 'Y', '4': 'LB', '5': 'RB', '6': 'LT', '7': 'RT',
  '8': 'View', '9': 'Menu', '10': 'L3', '11': 'R3', '12': 'D-pad Up', '13': 'D-pad Down',
  '14': 'D-pad Left', '15': 'D-pad Right', '16': 'Guide',
};

export const buttonName = (b: string) => BUTTON_NAMES[b] ?? `Button ${b}`;

/** Buttons currently bound to an action. */
export function bindingsFor(map: Record<string, Action>, action: Action): string[] {
  return Object.entries(map).filter(([, a]) => a === action).map(([b]) => b);
}

/**
 * Binds `input` to `action`, swapping: whatever `input` did before moves to the action's old
 * input, so no action (notably confirm/back) is ever left without a button.
 */
export function rebind(map: Record<string, Action>, action: Action, input: string): Record<string, Action> {
  const out = { ...map };
  const displaced = out[input];
  const previous = bindingsFor(out, action);
  for (const b of previous) delete out[b];
  out[input] = action;
  if (displaced && displaced !== action && previous[0] !== undefined) out[previous[0]] = displaced;
  return out;
}

export function rebindKeys(binds: Keybinds, device: 'gamepad' | 'keyboard', action: Action, input: string): Keybinds {
  return { ...binds, [device]: rebind(binds[device], action, input) };
}

// ---------- Theme ----------

/** Returns a theme config with one override set (path like ['focus', 'scale']). */
export function setThemeOverride(cfg: ThemeConfig, path: [keyof Theme, string?], value: unknown): ThemeConfig {
  const [group, key] = path;
  const overrides: DeepPartial<Theme> = structuredClone(cfg.overrides);
  if (key === undefined) {
    (overrides as Record<string, unknown>)[group] = value;
  } else {
    const g = ((overrides as Record<string, Record<string, unknown> | undefined>)[group] ??= {});
    g[key] = value;
  }
  return { ...cfg, overrides };
}

export const ACCENTS: Option<string>[] = [
  { value: '#6aa8ff', label: 'Blue' },
  { value: '#ff7a45', label: 'Orange' },
  { value: '#c86bff', label: 'Purple' },
  { value: '#4cd38a', label: 'Green' },
  { value: '#ff5fa2', label: 'Pink' },
  { value: '#ff5a5a', label: 'Red' },
  { value: '#f2c037', label: 'Gold' },
];

// ---------- RetroArch curated settings ----------

export type RaSetting =
  | { key: string; label: string; detail?: string; type: 'bool'; default: boolean }
  | { key: string; label: string; detail?: string; type: 'enum'; options: Option<string>[]; default: string };

/** RetroArch's gamepad combo enum (input_quit_gamepad_combo / input_menu_toggle_gamepad_combo). */
export const COMBO_OPTIONS: Option<string>[] = [
  { value: '0', label: 'None' },
  { value: '1', label: 'Down + Y + L1 + R1' },
  { value: '2', label: 'L3 + R3' },
  { value: '3', label: 'L1 + R1 + Start + Select' },
  { value: '4', label: 'Start + Select' },
  { value: '5', label: 'L3 + R1' },
  { value: '6', label: 'L1 + R1' },
  { value: '7', label: 'Hold Start (2 s)' },
  { value: '8', label: 'Hold Select (2 s)' },
  { value: '9', label: 'Down + Select' },
  { value: '10', label: 'L2 + R2' },
];

const num = (vals: number[], suffix = '') => vals.map((v) => ({ value: String(v), label: `${v}${suffix}` }));

export const RA_SECTIONS: { title: string; settings: RaSetting[] }[] = [
  {
    title: 'Exiting games',
    settings: [
      { key: 'input_quit_gamepad_combo', label: 'Quit combo', detail: 'Controller combo that closes RetroArch (back to ModernArch)', type: 'enum', options: COMBO_OPTIONS, default: '0' },
      { key: 'input_menu_toggle_gamepad_combo', label: 'Menu combo', detail: 'Controller combo that opens the RetroArch menu', type: 'enum', options: COMBO_OPTIONS, default: '0' },
      { key: 'quit_press_twice', label: 'Confirm quit (press twice)', type: 'bool', default: true },
      {
        key: 'quit_on_close_content',
        label: 'Quit on Close Content',
        detail: 'CLI = only games started by ModernArch',
        type: 'enum',
        options: [
          { value: '0', label: 'Off' },
          { value: '1', label: 'On' },
          { value: '2', label: 'CLI' },
        ],
        default: '0',
      },
    ],
  },
  {
    title: 'Video',
    settings: [
      { key: 'video_driver', label: 'Video driver', type: 'enum', options: ['vulkan', 'glcore', 'gl', 'sdl2'].map((v) => ({ value: v, label: v })), default: 'vulkan' },
      { key: 'video_fullscreen', label: 'Fullscreen', type: 'bool', default: false },
      { key: 'video_windowed_fullscreen', label: 'Windowed (borderless) fullscreen', type: 'bool', default: true },
      { key: 'video_vsync', label: 'VSync', type: 'bool', default: true },
      { key: 'video_scale_integer', label: 'Integer scaling', type: 'bool', default: false },
      { key: 'video_smooth', label: 'Bilinear filtering', type: 'bool', default: false },
      { key: 'video_shader_enable', label: 'Shaders', type: 'bool', default: false },
      { key: 'fps_show', label: 'Show FPS', type: 'bool', default: false },
    ],
  },
  {
    title: 'Latency & audio',
    settings: [
      { key: 'run_ahead_enabled', label: 'Run-ahead', detail: 'Reduces input latency; costs CPU', type: 'bool', default: false },
      { key: 'run_ahead_frames', label: 'Run-ahead frames', type: 'enum', options: num([1, 2, 3, 4]), default: '1' },
      { key: 'audio_latency', label: 'Audio latency', type: 'enum', options: num([32, 48, 64, 96, 128], ' ms'), default: '64' },
      { key: 'audio_sync', label: 'Audio sync', type: 'bool', default: true },
    ],
  },
  {
    title: 'Saves & behaviour',
    settings: [
      { key: 'savestate_auto_save', label: 'Auto save state on exit', type: 'bool', default: false },
      { key: 'savestate_auto_load', label: 'Auto load state on start', type: 'bool', default: false },
      { key: 'rewind_enable', label: 'Rewind', type: 'bool', default: false },
      { key: 'pause_nonactive', label: 'Pause when window loses focus', type: 'bool', default: true },
      { key: 'config_save_on_exit', label: 'Save configuration on exit', type: 'bool', default: true },
      { key: 'cheevos_enable', label: 'RetroAchievements', type: 'bool', default: false },
      { key: 'menu_driver', label: 'Menu style', type: 'enum', options: ['ozone', 'xmb', 'rgui', 'glui'].map((v) => ({ value: v, label: v })), default: 'ozone' },
    ],
  },
];

export const raBool = (v: string | undefined, dflt: boolean) => (v === undefined ? dflt : v === 'true' || v === '1');

/** Groups for the Advanced browser: key prefix before the first underscore. */
export function advancedGroups(values: Record<string, string>): { group: string; keys: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const k of Object.keys(values).sort()) {
    const g = k.split('_')[0] || k;
    (groups.get(g) ?? groups.set(g, []).get(g)!).push(k);
  }
  return [...groups.entries()].map(([group, keys]) => ({ group, keys }));
}

export type ValueKind = 'bool' | 'int' | 'float' | 'text';
export function valueKind(v: string): ValueKind {
  if (v === 'true' || v === 'false') return 'bool';
  if (/^-?\d+$/.test(v)) return 'int';
  if (/^-?\d+\.\d+$/.test(v)) return 'float';
  return 'text';
}

/** Step a numeric RetroArch value (floats keep their decimals). */
export function stepValue(v: string, dir: 1 | -1): string {
  const k = valueKind(v);
  if (k === 'int') return String(Number.parseInt(v, 10) + dir);
  if (k === 'float') {
    const decimals = v.split('.')[1]!.length;
    const step = decimals >= 2 ? 0.01 : 0.1;
    return (Number.parseFloat(v) + dir * step).toFixed(decimals);
  }
  return v;
}
