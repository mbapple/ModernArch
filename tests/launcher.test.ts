import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildCommand,
  contentFile,
  formatAppendConfig,
  resolveCore,
  sanitizeEnv,
} from '../electron/retroarch/launcher';
import { guessDisplayEnv } from '../electron/displayEnv';
import { loadLibrary } from '../electron/retroarch/library';
import type { CoreInfo } from '../electron/retroarch/cores';
import type { GameEntry, GameState } from '../shared/types';
import { APP_FILES, HOME, RA_ROOT } from './helpers';

const core = (id: string, so: string | undefined, exts: string[], dbs: string[]): CoreInfo => ({
  id,
  soPath: so,
  displayName: id,
  coreName: id,
  extensions: exts,
  databases: dbs,
  experimental: false,
});

describe('resolveCore', () => {
  const cores = new Map<string, CoreInfo>([
    ['snes9x_libretro', core('snes9x_libretro', '/c/snes9x_libretro.so', ['sfc'], ['Nintendo - Super Nintendo Entertainment System'])],
    ['bsnes_libretro', core('bsnes_libretro', '/c/bsnes_libretro.so', ['sfc'], [])],
    ['cemu_libretro', core('cemu_libretro', '/c/cemu_libretro.so', ['wua'], ['Nintendo - Wii U'])],
  ]);
  const exists = (p: string) => p.startsWith('/c/') || p === '/home/u/.var/x/snes9x_libretro.so';

  it('uses the associated core when its file exists (with ~ expanded)', () => {
    const r = resolveCore({ path: '/r/a.sfc', corePath: '~/.var/x/snes9x_libretro.so' }, cores, '/home/u', exists);
    expect(r).toMatchObject({ ok: true, corePath: '/home/u/.var/x/snes9x_libretro.so', source: 'associated' });
  });

  it('falls back to the installed core with the same id when the stored path is stale', () => {
    const r = resolveCore({ path: '/r/a.wua', corePath: '/old/machine/cemu_libretro.so' }, cores, '/home/u', exists);
    expect(r).toMatchObject({ ok: true, corePath: '/c/cemu_libretro.so', source: 'installed-by-id' });
  });

  it('picks the best compatible core for DETECT (database match beats extension-only)', () => {
    const r = resolveCore(
      { path: '/r/z.zip#Zelda.sfc', corePath: 'DETECT', system: 'Nintendo - Super Nintendo Entertainment System' },
      cores, '/home/u', exists,
    );
    expect(r).toMatchObject({ ok: true, corePath: '/c/snes9x_libretro.so', source: 'compatible' });
  });

  it('explains failures', () => {
    expect(resolveCore({ path: '/r/a.iso' }, cores, '/home/u', exists)).toMatchObject({ ok: false });
    expect(resolveCore({ path: '/r/a.iso', corePath: '/x/dolphin_libretro.so' }, cores, '/home/u', exists))
      .toEqual({ ok: false, reason: 'Core not installed: dolphin_libretro.so' });
  });
});

describe('command + env', () => {
  it('builds flatpak run commands, host-escaping when sandboxed', () => {
    expect(buildCommand({ corePath: '/c/x.so', contentPath: '/r/a b.sfc' })).toEqual({
      cmd: 'flatpak',
      args: ['run', 'org.libretro.RetroArch', '-L', '/c/x.so', '/r/a b.sfc'],
    });
    expect(buildCommand({ corePath: '/c/x.so', contentPath: '/r/a', appendConfig: '/t/a.cfg', sandboxed: true })).toEqual({
      cmd: 'flatpak-spawn',
      args: ['--host', 'flatpak', 'run', 'org.libretro.RetroArch', '-L', '/c/x.so', '/r/a', '--appendconfig', '/t/a.cfg'],
    });
  });

  it('strips AppImage/Electron variables and AppImage path entries', () => {
    const env = sanitizeEnv({
      APPDIR: '/tmp/.mount_X',
      APPIMAGE: '/a/M.AppImage',
      LD_LIBRARY_PATH: '/tmp/.mount_X/usr/lib',
      ELECTRON_RUN_AS_NODE: '1',
      PATH: '/tmp/.mount_X/usr/bin:/usr/bin:/bin',
      XDG_DATA_DIRS: '/tmp/.mount_X/usr/share',
      WAYLAND_DISPLAY: 'wayland-0',
      HOME: '/home/u',
    });
    expect(env).toEqual({ PATH: '/usr/bin:/bin', WAYLAND_DISPLAY: 'wayland-0', HOME: '/home/u' });
  });

  it('formats append config safely', () => {
    expect(formatAppendConfig({ video_fullscreen: 'true', 'bad key': 'x', q: 'a"b' })).toBe('video_fullscreen = "true"\n');
  });

  it('finds the file behind an archive member path', () => {
    expect(contentFile('/r/z.zip#Zelda.sfc')).toBe('/r/z.zip');
    expect(contentFile('/r/a.sfc')).toBe('/r/a.sfc');
  });

  it('guesses a display for Sunshine-started sessions', () => {
    const exists = (p: string) => p === '/run/user/1000' || p === '/run/user/1000/wayland-0';
    expect(guessDisplayEnv({}, exists, 1000)).toEqual({ XDG_RUNTIME_DIR: '/run/user/1000', WAYLAND_DISPLAY: 'wayland-0' });
    expect(guessDisplayEnv({ DISPLAY: ':1' }, exists, 1000)).toEqual({});
    expect(guessDisplayEnv({}, (p) => p === '/tmp/.X11-unix/X0', 1000)).toEqual({ DISPLAY: ':0' });
  });
});

describe('GameController (fake flatpak on PATH)', () => {
  it('launches, reports running, then exit + library change', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-launch-'));
    const bin = path.join(tmp, 'bin');
    fs.mkdirSync(bin);
    const argsFile = path.join(tmp, 'args.txt');
    // Records its arguments, then "plays" for a moment.
    fs.writeFileSync(path.join(bin, 'flatpak'), `#!/bin/sh\nprintf '%s\\n' "$@" > '${argsFile}'\nsleep 0.3\nexit 0\n`, { mode: 0o755 });
    const content = path.join(tmp, 'Super Mario World (USA).sfc');
    fs.writeFileSync(content, '');

    const oldPath = process.env.PATH;
    const oldState = process.env.XDG_STATE_HOME;
    process.env.PATH = `${bin}:${oldPath}`;
    process.env.XDG_STATE_HOME = path.join(tmp, 'state');
    try {
      const { GameController } = await import('../electron/game');
      const { RetroArchWriter } = await import('../electron/retroarch/writer');
      // Launching may write retroarch.cfg: work on a copy, never the committed fixtures.
      const home = path.join(tmp, 'home');
      fs.cpSync(HOME, home, { recursive: true });
      const root = path.join(home, path.relative(HOME, RA_ROOT));
      const lib = await loadLibrary({ root, home, appDirs: [APP_FILES] });
      const writer = new RetroArchWriter({ stateDir: path.join(tmp, 'state/modernarch'), isRetroArchRunning: () => false });
      const states: GameState[] = [];
      let changed = 0;
      const ctl = new GameController({
        library: async () => lib,
        appendConfig: () => ({}),
        ensureQuitOnClose: () => true,
        writer,
        window: () => ({ webContents: { send: (_c: string, s: GameState) => states.push(s) }, isDestroyed: () => true }) as never,
        onLibraryChanged: () => changed++,
      });
      const game: GameEntry = {
        path: content, label: 'Super Mario World (USA)', title: 'Super Mario World', subtitle: 'USA',
        playlist: 'Nintendo - Super Nintendo Entertainment System', system: 'Nintendo - Super Nintendo Entertainment System',
        corePath: 'DETECT', index: 0, favorite: false,
      };
      const r = await ctl.launch(game);
      expect(r).toMatchObject({ ok: true, coreSource: 'compatible', notes: ['RetroArch setting changed: quit_on_close_content = "2" (logged)'] });
      expect(fs.readFileSync(path.join(root, 'retroarch.cfg'), 'utf8')).toMatch(/\nquit_on_close_content = "2"\n$/);
      expect(writer.readLog()[0]).toMatchObject({ key: 'quit_on_close_content', old: null, new: '2' });
      expect(ctl.isRunning()).toBe(true);
      expect(await ctl.launch(game)).toEqual({ ok: false, error: 'A game is already running' });
      await new Promise((res) => setTimeout(res, 800));
      expect(ctl.isRunning()).toBe(false);
      expect(states.map((s) => s.running)).toEqual([true, false]);
      expect(states[1]!.lastExit).toMatchObject({ code: 0 });
      expect(changed).toBe(1);
      const args = fs.readFileSync(argsFile, 'utf8').trim().split('\n');
      expect(args).toEqual(['run', 'org.libretro.RetroArch', '-L', path.join(root, 'cores/snes9x_libretro.so'), content]);
      expect(fs.readFileSync(path.join(tmp, 'state/modernarch/modernarch.log'), 'utf8')).toMatch(/launch: Super Mario World[\s\S]*exit: Super Mario World \| code=0/);
    } finally {
      process.env.PATH = oldPath;
      if (oldState === undefined) delete process.env.XDG_STATE_HOME;
      else process.env.XDG_STATE_HOME = oldState;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('refuses missing files without spawning', async () => {
    const { GameController } = await import('../electron/game');
    const lib = await loadLibrary({ root: RA_ROOT, home: HOME, appDirs: [APP_FILES] });
    const ctl = new GameController({
      library: async () => lib, appendConfig: () => ({}), window: () => undefined, onLibraryChanged: () => {},
      ensureQuitOnClose: () => true,
      writer: { updateCfg: () => { throw new Error('must not write'); } } as never,
    });
    const r = await ctl.launch({ path: '/nope/x.sfc', label: 'x', title: 'x', subtitle: '', playlist: 'p', index: 0, favorite: false });
    expect(r).toEqual({ ok: false, error: 'Game file not found: /nope/x.sfc' });
  });
});
