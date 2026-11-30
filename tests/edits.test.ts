import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gamesOf, loadLibrary, snapshot } from '../electron/retroarch/library';
import { coreMenu, setCore, toggleFavorite } from '../electron/retroarch/edits';
import { RetroArchBusyError, RetroArchWriter } from '../electron/retroarch/writer';
import { APP_FILES, HOME, RA_ROOT } from './helpers';

async function setup(running = false) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-edits-'));
  const home = path.join(tmp, 'home');
  fs.cpSync(HOME, home, { recursive: true });
  const root = path.join(home, path.relative(HOME, RA_ROOT));
  const writer = new RetroArchWriter({ stateDir: path.join(tmp, 'state'), isRetroArchRunning: () => running });
  const load = () => loadLibrary({ root, home, appDirs: [APP_FILES] });
  return { root, writer, load, lib: await load() };
}

const read = (p: string) => JSON.parse(fs.readFileSync(p, 'utf8'));

describe('favorites', () => {
  it('adds a game at the top with its source entry fields, then removes it', async () => {
    const { root, writer, lib, load } = await setup();
    const zelda = gamesOf(lib, 'Nintendo - Super Nintendo Entertainment System')[1]!;
    expect(zelda.favorite).toBe(false);

    expect(toggleFavorite(lib, writer, zelda)).toEqual({ favorite: true });
    const favFile = path.join(root, 'playlists/builtin/content_favorites.lpl');
    const fav = read(favFile);
    expect(fav.items).toHaveLength(2);
    expect(fav.items[0]).toEqual({
      path: zelda.path,
      label: 'Legend of Zelda, The - A Link to the Past (USA)',
      core_path: '~/.var/app/org.libretro.RetroArch/config/retroarch/cores/snes9x_libretro.so',
      core_name: 'Nintendo - SNES / SFC (Snes9x - Current)',
      crc32: '777ACA7D|crc',
      db_name: 'Nintendo - Super Nintendo Entertainment System.lpl',
    });
    expect(snapshot(await load()).favorites[0]!.favorite).toBe(true);

    expect(toggleFavorite(await load(), writer, zelda)).toEqual({ favorite: false });
    expect(read(favFile).items).toHaveLength(1);
    expect(writer.readLog().map((e) => [e.kind, e.reason])).toEqual([
      ['playlist', 'Removed from favorites'],
      ['playlist', 'Added to favorites'],
    ]);
  });

  it('is refused while RetroArch runs', async () => {
    const { writer, lib } = await setup(true);
    expect(() => toggleFavorite(lib, writer, snapshot(lib).recent[0]!)).toThrow(RetroArchBusyError);
  });
});

describe('core association', () => {
  it('sets a core on every playlist entry for the game and its favorite', async () => {
    const { root, writer, lib, load } = await setup();
    const smw = gamesOf(lib, 'Nintendo - Super Nintendo Entertainment System')[0]!;
    const gambatte = lib.cores.get('gambatte_libretro')!; // deliberately odd choice to see it applied
    expect(setCore(lib, writer, smw, { core: gambatte, scope: 'game' })).toBe(2);
    const snes = read(path.join(root, 'playlists/Nintendo - Super Nintendo Entertainment System.lpl'));
    expect(snes.items[0]).toMatchObject({ core_path: gambatte.soPath, core_name: gambatte.displayName });
    expect(snes.items[1].core_name).toBe('Nintendo - SNES / SFC (Snes9x - Current)'); // other game untouched
    expect(snes.label_display_mode).toBe(0); // unknown fields preserved
    const fav = read(path.join(root, 'playlists/builtin/content_favorites.lpl'));
    expect(fav.items[0]).toMatchObject({ core_path: gambatte.soPath });
    // Same value again → no write.
    expect(setCore(await load(), writer, smw, { core: gambatte, scope: 'game' })).toBe(0);
  });

  it('clears to DETECT and sets/clears playlist defaults', async () => {
    const { root, writer, lib } = await setup();
    const zelda = gamesOf(lib, 'Nintendo - Super Nintendo Entertainment System')[1]!;
    setCore(lib, writer, zelda, { core: null, scope: 'game' });
    const file = path.join(root, 'playlists/Nintendo - Super Nintendo Entertainment System.lpl');
    expect(read(file).items[1]).toMatchObject({ core_path: 'DETECT', core_name: 'DETECT' });

    const snes9x = lib.cores.get('snes9x_libretro')!;
    expect(setCore(lib, writer, zelda, { core: snes9x, scope: 'playlist' })).toBe(1);
    expect(read(file)).toMatchObject({ default_core_path: snes9x.soPath, default_core_name: snes9x.displayName });
    setCore(lib, writer, zelda, { core: null, scope: 'playlist' });
    expect(read(file)).toMatchObject({ default_core_path: '', default_core_name: '' });
  });

  it('rejects playlist-default changes for history-only entries', async () => {
    const { writer, lib } = await setup();
    const recent = snapshot(lib).recent[0]!;
    expect(() => setCore(lib, writer, { ...recent, path: '/elsewhere/x.wua', system: undefined }, { core: null, scope: 'playlist' })).toThrow(/not a playlist/);
  });

  it('builds the core menu with compatible cores first', async () => {
    const { lib } = await setup();
    const mk8 = gamesOf(lib, 'Nintendo - Wii U')[0]!;
    const m = coreMenu(lib, mk8);
    expect(m.playlist).toBe('Nintendo - Wii U');
    expect(m.gameCore).toBeUndefined();
    expect(m.playlistDefault).toEqual({ id: 'cemu_libretro', name: 'Nintendo - Wii U (Cemu)' });
    expect(m.options.map((o) => [o.id, o.compatible])).toEqual([
      ['cemu_libretro', true],
      ['gambatte_libretro', false],
      ['snes9x_libretro', false],
    ]);
  });
});

describe('change log revert', () => {
  it('reverts a cfg change (and logs the revert)', async () => {
    const { root, writer } = await setup();
    const cfg = path.join(root, 'retroarch.cfg');
    const [e] = writer.updateCfg(cfg, { video_driver: 'glcore' }, 'test');
    writer.revertCfg(e!);
    expect(fs.readFileSync(cfg, 'utf8')).toContain('video_driver = "vulkan"');
    const [added] = writer.updateCfg(cfg, { brand_new: 'x' }, 'test');
    writer.revertCfg(added!);
    expect(fs.readFileSync(cfg, 'utf8')).not.toContain('brand_new');
    expect(writer.readLog()[0]).toMatchObject({ key: 'brand_new', old: 'x', new: null, reason: 'Revert brand_new' });
    expect(() => writer.revertCfg({ ...e!, kind: 'playlist' })).toThrow();
  });
});

describe('history entries map to their real playlist', () => {
  it('shows and edits the source playlist default for a Recently Played game', async () => {
    const { root, writer, lib } = await setup();
    const recent = snapshot(lib).recent[0]!; // Mario Kart 8 from content_history
    const m = coreMenu(lib, recent);
    expect(m.playlist).toBe('Nintendo - Wii U');
    expect(m.playlistDefault?.id).toBe('cemu_libretro');
    setCore(lib, writer, recent, { core: null, scope: 'playlist' });
    expect(read(path.join(root, 'playlists/Nintendo - Wii U.lpl')).default_core_path).toBe('');
  });
});
