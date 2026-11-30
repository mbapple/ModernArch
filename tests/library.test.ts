import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { classify, gamesOf, knownSystems, loadLibrary, snapshot } from '../electron/retroarch/library';
import { parsePlaylist, serializePlaylist } from '../electron/retroarch/playlist';
import { compatibleCores } from '../electron/retroarch/cores';
import { findThumbnail, sanitizeThumbnailName } from '../electron/retroarch/thumbnails';
import { toHostPath, toSandboxPath } from '../electron/retroarch/paths';
import { APP_FILES, HOME, RA_ROOT } from './helpers';

const load = () => loadLibrary({ root: RA_ROOT, home: HOME, appDirs: [APP_FILES] });

describe('paths', () => {
  const ctx = { root: RA_ROOT, home: HOME, appDirs: [APP_FILES] };
  it('expands ~, : and /app', () => {
    expect(toHostPath('~/x', ctx)).toBe(path.join(HOME, 'x'));
    expect(toHostPath(':/cores', ctx)).toBe(path.join(RA_ROOT, 'cores'));
    expect(toHostPath('/app/share/libretro/info', ctx)).toBe(path.join(APP_FILES, 'share/libretro/info'));
    expect(toHostPath('default', ctx)).toBeUndefined();
    expect(toSandboxPath(path.join(APP_FILES, 'lib/x.so'), ctx)).toBe('/app/lib/x.so');
  });
});

describe('library', () => {
  it('resolves directories from retroarch.cfg', async () => {
    const lib = await load();
    expect(lib.dirs.playlists).toBe(path.join(RA_ROOT, 'playlists'));
    expect(lib.dirs.cores).toBe(path.join(RA_ROOT, 'cores'));
    expect(lib.dirs.thumbnails).toBe(path.join(RA_ROOT, 'thumbnails'));
    expect(lib.warnings).toEqual([]);
  });

  it('loads cores from installed .so + info in multiple dirs, incl. experimental', async () => {
    const lib = await load();
    expect([...lib.cores.keys()].sort()).toEqual(['cemu_libretro', 'gambatte_libretro', 'snes9x_libretro']);
    expect(lib.cores.get('cemu_libretro')?.experimental).toBe(true);
    expect(lib.cores.get('snes9x_libretro')?.extensions).toContain('sfc');
  });

  it('separates consoles from custom playlists', async () => {
    const lib = await load();
    const sys = knownSystems(lib);
    const kinds = Object.fromEntries([...lib.playlists.values()].map((p) => [p.name, classify(p, sys)]));
    expect(kinds).toEqual({
      'Couch Co-op': 'playlist',
      'Nintendo - Game Boy': 'console',
      'Nintendo - Super Nintendo Entertainment System': 'console',
      'Nintendo - Wii U': 'console',
    });
    expect(classify(lib.playlists.get('Couch Co-op')!, sys, { 'Couch Co-op': 'console' })).toBe('console');
  });

  it('builds a snapshot with history, favorites and parsed titles', async () => {
    const snap = snapshot(await load());
    expect(snap.recent).toHaveLength(2);
    expect(snap.recent[0]!.title).toBe('Mario Kart 8'); // empty label → derived from file name
    expect(snap.favorites[0]!.favorite).toBe(true);
    const wiiu = snap.collections.find((c) => c.name === 'Nintendo - Wii U')!;
    expect(wiiu).toMatchObject({ displayName: 'Wii U', manufacturer: 'Nintendo', kind: 'console', count: 1 });
  });

  it('reads legacy playlists', async () => {
    const games = gamesOf(await load(), 'Nintendo - Game Boy');
    expect(games.map((g) => g.title)).toEqual(['Tetris', "Kirby's Dream Land"]);
    expect(games[1]!.corePath).toBeUndefined();
  });

  it('uses playlist default core when entry is DETECT', async () => {
    const [mk8] = gamesOf(await load(), 'Nintendo - Wii U');
    expect(mk8!.coreName).toBe('Nintendo - Wii U (Cemu)');
  });

  it('suggests compatible cores by database then extension', async () => {
    const lib = await load();
    const c = compatibleCores(lib.cores.values(), '/r/zelda.zip#Zelda (USA).sfc', 'Nintendo - Super Nintendo Entertainment System.lpl');
    expect(c.map((x) => x.id)).toEqual(['snes9x_libretro']);
    expect(compatibleCores(lib.cores.values(), '/r/x.gbc').map((x) => x.id)).toEqual(['gambatte_libretro']);
  });
});

describe('playlist round-trip', () => {
  it('preserves unknown fields', () => {
    const file = path.join(RA_ROOT, 'playlists/Nintendo - Super Nintendo Entertainment System.lpl');
    const text = fs.readFileSync(file, 'utf8');
    const pl = parsePlaylist(file, text);
    expect(JSON.parse(serializePlaylist(pl))).toEqual(JSON.parse(text));
  });
});

describe('thumbnails', () => {
  it('sanitizes names like libretro', () => {
    expect(sanitizeThumbnailName('A/B: C? <D> "E" | F*&`')).toBe('A_B_ C_ _D_ _E_ _ F___');
  });

  it('finds by label, then falls back to short name, then db_name dir', async () => {
    const lib = await load();
    const thumbs = lib.dirs.thumbnails;
    const snes = lib.playlists.get('Nintendo - Super Nintendo Entertainment System')!;
    expect(findThumbnail(snes.doc.items[1]!, 'boxart', { thumbnailsDir: thumbs, playlistName: snes.name })).toMatch(
      /Legend of Zelda, The - A Link to the Past \(USA\)\.png$/,
    );
    // Custom playlist: not in its own folder → db_name folder, short-name fallback.
    const coop = lib.playlists.get('Couch Co-op')!;
    expect(findThumbnail(coop.doc.items[0]!, 'boxart', { thumbnailsDir: thumbs, playlistName: coop.name })).toMatch(
      /Nintendo - Wii U\/Named_Boxarts\/Mario Kart 8\.png$/,
    );
    expect(findThumbnail(coop.doc.items[0]!, 'snap', { thumbnailsDir: thumbs, playlistName: coop.name })).toBeUndefined();
  });
});
