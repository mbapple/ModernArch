import { describe, expect, it } from 'vitest';
import {
  addRow,
  advancedGroups,
  bindingsFor,
  cycle,
  moveRow,
  nearest,
  rebind,
  removeRow,
  setThemeOverride,
  stepValue,
  updateRow,
  valueKind,
} from '../shared/settingsModel';
import { DEFAULT_KEYBINDS, DEFAULT_ROWS } from '../shared/config';
import { resolveTheme } from '../shared/theme';

describe('cycle / nearest', () => {
  const opts = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }];
  it('wraps both ways and recovers from unknown values', () => {
    expect(cycle(opts, 'a', 1)).toBe('b');
    expect(cycle(opts, 'c', 1)).toBe('a');
    expect(cycle(opts, 'a', -1)).toBe('c');
    expect(cycle(opts, 'zzz', 1)).toBe('a');
    expect(cycle(opts, 'zzz', -1)).toBe('c');
  });
  it('snaps numbers to the nearest option', () => {
    expect(nearest([{ value: 1, label: '' }, { value: 1.08, label: '' }], 1.07)).toBe(1.08);
  });
});

describe('rows', () => {
  it('moves, removes, adds with unique ids, updates', () => {
    expect(moveRow(DEFAULT_ROWS, 'favorites', -1).map((r) => r.id)).toEqual(['favorites', 'recent', 'consoles', 'playlists']);
    expect(moveRow(DEFAULT_ROWS, 'recent', -1)).toBe(DEFAULT_ROWS); // already first
    expect(removeRow(DEFAULT_ROWS, 'consoles').map((r) => r.id)).toEqual(['recent', 'favorites', 'playlists']);
    const added = addRow(addRow(DEFAULT_ROWS, 'playlist', 'Mario'), 'playlist', 'Zelda');
    expect(added.slice(-2)).toEqual([
      { id: 'playlist-4', type: 'playlist', playlist: 'Mario', limit: 50 },
      { id: 'playlist-5', type: 'playlist', playlist: 'Zelda', limit: 50 },
    ]);
    expect(updateRow(DEFAULT_ROWS, 'recent', { limit: 50 })[0]).toEqual({ id: 'recent', type: 'recent', limit: 50 });
  });
});

describe('rebind', () => {
  it('swaps so no action loses its only button', () => {
    // Bind "confirm" to B (button 1): back moves to A (button 0).
    const m = rebind(DEFAULT_KEYBINDS.gamepad, 'confirm', '1');
    expect(m['1']).toBe('confirm');
    expect(m['0']).toBe('back');
    expect(bindingsFor(m, 'back')).toEqual(['0']);
  });
  it('binds an unused button without disturbing others', () => {
    const m = rebind(DEFAULT_KEYBINDS.gamepad, 'search', '10');
    expect(m['10']).toBe('search');
    expect(m['8']).toBeUndefined();
    expect(m['0']).toBe('confirm');
  });
  it('rebinding to the same button is a no-op', () => {
    expect(rebind(DEFAULT_KEYBINDS.gamepad, 'confirm', '0')).toEqual(DEFAULT_KEYBINDS.gamepad);
  });
});

describe('theme overrides', () => {
  it('sets nested overrides without mutating the input', () => {
    const base = { preset: 'midnight', overrides: {} };
    const next = setThemeOverride(setThemeOverride(base, ['focus', 'scale'], 1.12), ['colors', 'accent'], '#ff0000');
    expect(base.overrides).toEqual({});
    expect(resolveTheme(next).focus.scale).toBe(1.12);
    expect(resolveTheme(next).colors.accent).toBe('#ff0000');
    expect(resolveTheme(next).focus.glow).toBe(false); // untouched defaults remain (glow is off by default)
  });
});

describe('advanced values', () => {
  it('groups keys by prefix and steps numbers', () => {
    expect(advancedGroups({ video_vsync: 'true', video_driver: 'vulkan', audio_latency: '64' })).toEqual([
      { group: 'audio', keys: ['audio_latency'] },
      { group: 'video', keys: ['video_driver', 'video_vsync'] },
    ]);
    expect(valueKind('true')).toBe('bool');
    expect(valueKind('-3')).toBe('int');
    expect(valueKind('1.000000')).toBe('float');
    expect(valueKind('~/x')).toBe('text');
    expect(stepValue('64', 1)).toBe('65');
    expect(stepValue('1.000000', -1)).toBe('0.990000');
    expect(stepValue('0.5', 1)).toBe('0.6');
  });
});

describe('sound volume config', async () => {
  const { normalizeConfig, defaultConfig } = await import('../shared/config');
  it('defaults to 70% and clamps bad values', () => {
    expect(defaultConfig().soundVolume).toBe(0.7);
    expect(normalizeConfig({ soundVolume: 3 }).soundVolume).toBe(1);
    expect(normalizeConfig({ soundVolume: -1 }).soundVolume).toBe(0);
    expect(normalizeConfig({ soundVolume: 'loud' }).soundVolume).toBe(0.7);
  });
});
