import { describe, expect, it } from 'vitest';
import { buildHomeRows } from '../electron/home';
import { gamesOf, loadLibrary, snapshot, splitSystemName } from '../electron/retroarch/library';
import { prettyCoreId } from '../electron/retroarch/cores';
import { clampFocus, initialFocus, moveFocus } from '../renderer/screens/homeNav';
import { RepeatTracker } from '../renderer/input/input';
import { defaultConfig, normalizeConfig } from '../shared/config';
import type { Action, HomeRow } from '../shared/types';
import { APP_FILES, HOME, RA_ROOT } from './helpers';

const load = () => loadLibrary({ root: RA_ROOT, home: HOME, appDirs: [APP_FILES] });

describe('display names', () => {
  it('prefixes manufacturer for bare model numbers', () => {
    expect(splitSystemName('Atari - 2600')).toEqual({ manufacturer: 'Atari', displayName: 'Atari 2600' });
    expect(splitSystemName('Sega - Dreamcast')).toEqual({ manufacturer: 'Sega', displayName: 'Dreamcast' });
    expect(splitSystemName('WiiU')).toEqual({ displayName: 'WiiU' });
  });
  it('prettifies core ids without info files', () => {
    expect(prettyCoreId('xenia_edge_libretro')).toBe('Xenia Edge');
  });
});

describe('home rows', () => {
  it('builds default rows in order with consoles grouped by manufacturer', async () => {
    const lib = await load();
    const rows = buildHomeRows(snapshot(lib), defaultConfig(), (p) => gamesOf(lib, p));
    expect(rows.map((r) => r.title)).toEqual(['Recently Played', 'Favorites', 'Consoles', 'Playlists']);
    const consoles = rows[2]!.tiles.map((t) => (t.kind === 'collection' ? t.collection.displayName : ''));
    expect(consoles).toEqual(['Game Boy', 'Super Nintendo Entertainment System', 'Wii U']);
  });

  it('hides empty rows, honours limits and playlist rows', async () => {
    const lib = await load();
    const cfg = {
      hideEmptyRows: true,
      rows: [
        { id: 'a', type: 'recent' as const, limit: 1 },
        { id: 'b', type: 'playlist' as const, playlist: 'Nintendo - Super Nintendo Entertainment System' },
        { id: 'c', type: 'playlist' as const, playlist: 'Missing' },
      ],
    };
    const rows = buildHomeRows(snapshot(lib), cfg, (p) => gamesOf(lib, p));
    expect(rows.map((r) => [r.title, r.tiles.length])).toEqual([
      ['Recently Played', 1],
      ['Nintendo - Super Nintendo Entertainment System', 2],
    ]);
    // Sorted by title ignoring "The".
    const titles = rows[1]!.tiles.map((t) => (t.kind === 'game' ? t.game.title : ''));
    expect(titles).toEqual(['The Legend of Zelda - A Link to the Past', 'Super Mario World']);
  });

  it('attaches thumbnails via toUrl, falling back to the canonical system folder', async () => {
    const lib = await load();
    const snap = snapshot(lib, { toUrl: (p) => `url:${p}` });
    expect(snap.recent[0]!.thumb).toMatch(/^url:.*Nintendo - Wii U\/Named_Boxarts\/Mario Kart 8\.png$/);
  });
});

describe('home navigation', () => {
  const rows: HomeRow[] = [
    { id: 'r1', title: 'R1', type: 'recent', tiles: Array.from({ length: 10 }, (_, i) => ({ kind: 'game', key: `a${i}` }) as never) },
    { id: 'r2', title: 'R2', type: 'consoles', tiles: Array.from({ length: 3 }, (_, i) => ({ kind: 'collection', key: `b${i}` }) as never) },
  ];
  const run = (actions: Action[]) => actions.reduce((f, a) => moveFocus(f, rows, a), initialFocus());

  it('remembers the column per row', () => {
    const f = run(['right', 'right', 'down', 'right', 'up']);
    expect(f).toEqual({ row: 0, cols: { r1: 2, r2: 1 } });
  });
  it('clamps at edges and pages', () => {
    expect(run(['left', 'up']).row).toBe(0);
    expect(run(['pageNext', 'pageNext', 'pageNext']).cols.r1).toBe(9);
    expect(run(['jumpNext', 'jumpPrev']).cols.r1).toBe(0);
  });
  it('clamps after rows shrink', () => {
    expect(clampFocus({ row: 5, cols: { r1: 99 } }, rows)).toEqual({ row: 1, cols: { r1: 9, r2: 0 } });
  });
});

describe('input repeat', () => {
  it('fires on press, repeats directions after delay, never repeats confirm', () => {
    const t = new RepeatTracker({ initialDelay: 300, interval: 100, minInterval: 50, accel: 0.5 });
    const held = new Set<Action>(['right', 'confirm']);
    expect(t.update(held, 0)).toEqual(['right', 'confirm']);
    expect(t.update(held, 200)).toEqual([]);
    expect(t.update(held, 300)).toEqual(['right']);
    expect(t.update(held, 360)).toEqual(['right']); // interval accelerated to 50
    expect(t.update(new Set(), 400)).toEqual([]);
    expect(t.update(held, 410)).toEqual(['right', 'confirm']);
  });
  it('ignores buttons held when focus returns until released', () => {
    const t = new RepeatTracker();
    const held = new Set<Action>(['confirm']);
    t.blockHeld(held);
    expect(t.update(held, 0)).toEqual([]);
    expect(t.update(new Set(), 10)).toEqual([]);
    expect(t.update(held, 20)).toEqual(['confirm']);
  });
});

describe('config', () => {
  it('falls back to defaults for junk and keeps valid fields', () => {
    expect(normalizeConfig('nope')).toEqual(defaultConfig());
    const c = normalizeConfig({ rows: [{ type: 'favorites' }, { type: 'bogus' }], pins: { X: ['a'] } });
    expect(c.rows).toEqual([{ id: 'row-0', type: 'favorites' }]);
    expect(c.pins).toEqual({ X: ['a'] });
    expect(c.keybinds).toEqual(defaultConfig().keybinds);
  });
});

describe('fuzzy system names', async () => {
  const { fuzzySystem } = await import('../electron/retroarch/library');
  const systems = ['Nintendo - Wii U', 'Microsoft - Xbox 360', 'Nintendo - Wii'];
  it('matches custom playlist names to libretro systems', () => {
    expect(fuzzySystem('WiiU', systems)).toBe('Nintendo - Wii U');
    expect(fuzzySystem('xbox-360', systems)).toBe('Microsoft - Xbox 360');
    expect(fuzzySystem('Wii', systems)).toBe('Nintendo - Wii');
    expect(fuzzySystem('Mario', systems)).toBeUndefined();
  });
});

describe('play stats', async () => {
  const rt = await import('../electron/retroarch/runtime');
  const fmt = await import('../shared/format');
  it('parses lrtl files and keys by content stem', () => {
    expect(rt.parseRuntime('1:38:15')).toBe(5895);
    expect(rt.parseRuntime('120:00:01')).toBe(432001);
    expect(rt.parseRuntime('bad')).toBe(0);
    expect(rt.runtimeKey('/r/zelda.zip#Legend of Zelda, The (USA).sfc')).toBe('Legend of Zelda, The (USA)');
    expect(rt.parseLrtl('{"runtime":"0:10:00","last_played":"2026-11-29 01:58:12","play_count":"7"}')).toEqual({
      seconds: 600, lastPlayed: '2026-11-29 01:58:12', playCount: 7,
    });
  });
  it('sums runtime across cores and aggregate logs', async () => {
    const lib = await load();
    const smw = lib.runtime.get('Super Mario World (USA)');
    expect(smw).toEqual({ seconds: 3600 + 1800, playCount: 3, lastPlayed: '2026-11-28 20:00:00' });
    const snap = snapshot(lib);
    expect(snap.favorites[0]!.stats?.seconds).toBe(5400);
  });
  it('formats play time and dates', () => {
    expect(fmt.formatPlaytime(5895)).toBe('1h 38m');
    expect(fmt.formatPlaytime(420)).toBe('7m');
    expect(fmt.formatPlaytime(5)).toBe('< 1m');
    const now = new Date(2026, 10, 29, 12);
    expect(fmt.formatLastPlayed('2026-11-29 01:58:12', now)).toBe('Today');
    expect(fmt.formatLastPlayed('2026-11-28 23:00:00', now)).toBe('Yesterday');
    expect(fmt.formatLastPlayed('2026-11-25 10:00:00', now)).toBe('4 days ago');
    expect(fmt.formatLastPlayed('2026-10-02 10:00:00', now)).toBe('Oct 2');
    expect(fmt.formatLastPlayed('2025-10-02 10:00:00', now)).toBe('Oct 2, 2025');
  });
});

describe('theme', async () => {
  const th = await import('../shared/theme');
  it('merges overrides onto presets, ignoring bad types', () => {
    const t = th.resolveTheme({ preset: 'oled', overrides: { colors: { accent: '#f00' }, focus: { scale: 'big' as never } } });
    expect(t.colors.bg).toBe('#000000');
    expect(t.colors.accent).toBe('#f00');
    expect(t.focus.scale).toBe(th.THEME_PRESETS.oled!.theme.focus.scale);
    expect(th.normalizeThemeConfig({ preset: 'nope' }).preset).toBe('midnight');
    expect(th.themeToCssVars(t)['--tile-h-focused']).toBe('14rem');
  });
});
