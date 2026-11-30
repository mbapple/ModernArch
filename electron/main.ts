import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'node:path';
import { defaultRetroArchRoot } from './retroarch/paths';
import { gamesOf, librarySignature, loadLibrary, snapshot, type Library, type ViewOptions } from './retroarch/library';
import { loadConfig, saveConfig } from './store/frontendConfig';
import { buildHomeRows } from './home';
import { handleFileProtocol, registerSchemePrivileges, toFileUrl } from './protocol';
import { normalizeConfig } from '../shared/config';
import type { ChangeEntry, CoreMenu, EditResult, FrontendConfig, GameEntry, HomeRow, LibrarySnapshot, RetroArchSettings } from '../shared/types';
import fs from 'node:fs';
import { RetroArchCfg } from './retroarch/cfg';
import { coreMenu, setCore, toggleFavorite } from './retroarch/edits';
import { searchGames } from '../shared/search';
import { GameController } from './game';
import { RetroArchWriter } from './retroarch/writer';
import { retroArchInstanceRunning } from './retroarch/launcher';
import { configDir, stateDir } from './store/frontendConfig';
import { log } from './log';
import { ensureDisplayEnv } from './displayEnv';

const DEV_URL = process.env.VITE_DEV_SERVER_URL;

ensureDisplayEnv();
registerSchemePrivileges();
// Keep Chromium lean: no media-key/MPRIS service (RetroArch owns the screen while playing).
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService');
// Headless screenshot runs have no GPU; offscreen software rendering needs this.
if (process.env.MODERNARCH_SCREENSHOT) app.disableHardwareAcceleration();

let config: FrontendConfig;
let lib: Library | undefined;
let mainWindow: BrowserWindow | undefined;

const writer = new RetroArchWriter({
  stateDir: stateDir(),
  // Our own child, or a RetroArch the user opened separately.
  isRetroArchRunning: () => game.isRunning() || retroArchInstanceRunning(),
});

/** After any write: drop the cached library and tell the renderer to refresh. */
function libraryChanged(): void {
  lib = undefined;
  mainWindow?.webContents.send('library:changed');
}

async function edit<T extends object>(fn: (l: Library) => T): Promise<EditResult<T>> {
  try {
    const out = fn(await library());
    libraryChanged();
    return { ok: true, ...out };
  } catch (e) {
    log(`edit failed: ${(e as Error).message}`);
    return { ok: false, error: (e as Error).message };
  }
}

const game: GameController = new GameController({
  library: () => library(),
  appendConfig: () => config.launch.appendConfig,
  ensureQuitOnClose: () => config.launch.ensureQuitOnClose,
  writer,
  window: () => mainWindow,
  onLibraryChanged: libraryChanged, // history + runtime logs changed
});

const raRoot = () => process.env.MODERNARCH_RA_ROOT || config.retroarchRoot || defaultRetroArchRoot();

const view = (): ViewOptions => ({
  kindOverrides: config.kindOverrides,
  thumbnailOrder: config.thumbnailOrder,
  moveArticles: config.moveArticles,
  toUrl: toFileUrl,
});

async function library(): Promise<Library> {
  if (!lib) {
    lib = await loadLibrary({ root: raRoot() });
    lib.signature = librarySignature(lib);
  }
  return lib;
}

function createWindow(): BrowserWindow {
  const shots = !!process.env.MODERNARCH_SCREENSHOT;
  const win = new BrowserWindow({
    fullscreen: !DEV_URL && !shots,
    width: shots ? 1920 : 1600,
    height: shots ? 1080 : 900,
    useContentSize: true,
    backgroundColor: '#0b0d12',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      offscreen: shots,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win.show());
  if (process.env.MODERNARCH_SCREENSHOT) void devScreenshots(win, process.env.MODERNARCH_SCREENSHOT);
  if (DEV_URL) void win.loadURL(DEV_URL);
  else void win.loadFile(path.join(__dirname, '../dist/index.html'));
  return win;
}

/**
 * Dev aid: MODERNARCH_SCREENSHOT=<dir> [MODERNARCH_SCREENSHOT_KEYS="ArrowDown,ArrowRight|Enter"]
 * saves 0.png, then presses each `|`-separated key group and saves 1.png, 2.png…, then quits.
 */
async function devScreenshots(win: BrowserWindow, dir: string): Promise<void> {
  const fs = await import('node:fs/promises');
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  win.webContents.on('console-message', (e) => console.log(`[renderer] ${e.message}`));
  let frame: Electron.NativeImage | undefined;
  win.webContents.on('paint', (_e, _dirty, image) => (frame = image));
  win.webContents.setFrameRate(30);
  await new Promise<void>((r) => win.webContents.once('did-finish-load', () => r()));
  await wait(2500);
  win.focus();
  win.webContents.focus();
  const groups = (process.env.MODERNARCH_SCREENSHOT_KEYS ?? '').split('|').filter(Boolean);
  await fs.mkdir(dir, { recursive: true });
  for (let i = 0; i <= groups.length; i++) {
    if (i > 0) {
      for (const key of groups[i - 1]!.split(',')) {
        win.webContents.sendInputEvent({ type: 'keyDown', keyCode: key });
        win.webContents.sendInputEvent({ type: 'keyUp', keyCode: key });
        await wait(120);
      }
      await wait(900);
    }
    win.webContents.invalidate();
    await wait(200);
    if (frame) await fs.writeFile(path.join(dir, `${i}.png`), frame.toPNG());
  }
  app.quit();
}

/**
 * Memoized views of the library: recomputed only when the library is reloaded or one of the view
 * options that affect entries changes (not on pin/theme/keybind saves).
 */
const memo = { lib: undefined as Library | undefined, key: '', snap: undefined as LibrarySnapshot | undefined, games: new Map<string, GameEntry[]>() };
function memoFor(l: Library) {
  const key = JSON.stringify([config.kindOverrides, config.thumbnailOrder, config.moveArticles]);
  if (memo.lib !== l || memo.key !== key) {
    memo.lib = l;
    memo.key = key;
    memo.snap = undefined;
    memo.games.clear();
  }
  return memo;
}
async function cachedSnapshot(): Promise<LibrarySnapshot> {
  const l = await library();
  const m = memoFor(l);
  return (m.snap ??= snapshot(l, view()));
}
async function cachedGames(playlist: string): Promise<GameEntry[]> {
  const l = await library();
  const m = memoFor(l);
  let g = m.games.get(playlist);
  if (!g) m.games.set(playlist, (g = gamesOf(l, playlist, view())));
  return g;
}

async function home(): Promise<HomeRow[]> {
  const snap = await cachedSnapshot();
  const rows = config.rows.filter((r) => r.type === 'playlist' && r.playlist).map((r) => r.playlist!);
  const games = new Map(await Promise.all(rows.map(async (p) => [p, await cachedGames(p)] as const)));
  return buildHomeRows(snap, config, (p) => games.get(p) ?? []);
}

ipcMain.handle('library:snapshot', (): Promise<LibrarySnapshot> => cachedSnapshot());
ipcMain.handle('library:games', async (_e, playlist: string): Promise<GameEntry[]> =>
  cachedGames(playlist),
);
ipcMain.handle('library:home', home);
ipcMain.handle('library:search', async (_e, query: string): Promise<GameEntry[]> => {
  const l = await library();
  const all: GameEntry[] = [];
  for (const name of l.playlists.keys()) all.push(...(await cachedGames(name)));
  return searchGames(all, query);
});
ipcMain.handle('library:reload', async (): Promise<HomeRow[]> => {
  lib = undefined;
  return home();
});
ipcMain.handle('config:get', (): FrontendConfig => config);
ipcMain.handle('config:set', async (_e, next: unknown): Promise<FrontendConfig> => {
  const prevRoot = raRoot();
  config = normalizeConfig(next);
  await saveConfig(config);
  if (raRoot() !== prevRoot) lib = undefined;
  return config;
});
ipcMain.handle('app:quit', () => app.quit());
ipcMain.handle('app:about', async () => ({
  version: app.getVersion(),
  retroarchRoot: raRoot(),
  configFile: path.join(configDir(), 'config.json'),
  stateDir: stateDir(),
}));
ipcMain.handle('game:launch', (_e, g: GameEntry) => game.launch(g));
ipcMain.handle('game:stop', () => game.stop());
ipcMain.handle('game:state', () => game.getState());
ipcMain.handle('edit:favorite', (_e, g: GameEntry) => edit((l) => toggleFavorite(l, writer, g)));
ipcMain.handle('edit:coreMenu', async (_e, g: GameEntry): Promise<CoreMenu> => coreMenu(await library(), g));
ipcMain.handle('edit:setCore', (_e, g: GameEntry, coreId: string | null, scope: 'game' | 'playlist') =>
  edit((l) => {
    const core = coreId ? l.cores.get(coreId) : null;
    if (coreId && !core) throw new Error(`Core not installed: ${coreId}`);
    return { changed: setCore(l, writer, g, { core: core ?? null, scope }) };
  }),
);
ipcMain.handle('changes:list', (): ChangeEntry[] => writer.readLog());
ipcMain.handle('ra:get', async (): Promise<RetroArchSettings> => {
  const l = await library();
  const text = fs.existsSync(l.dirs.cfgFile) ? fs.readFileSync(l.dirs.cfgFile, 'utf8') : '';
  return { values: RetroArchCfg.parse(text).toObject(), running: game.isRunning() || retroArchInstanceRunning(), cfgFile: l.dirs.cfgFile };
});
ipcMain.handle('ra:set', (_e, values: Record<string, string>) =>
  edit((l) => ({ changed: writer.updateCfg(l.dirs.cfgFile, values, 'Changed in ModernArch settings').length })),
);
ipcMain.handle('changes:revert', (_e, entry: ChangeEntry) => edit(() => ({ reverted: writer.revertCfg(entry).length })));

app.whenReady().then(async () => {
  config = await loadConfig();
  handleFileProtocol(() => {
    const d = lib?.dirs;
    return d ? [d.thumbnails, d.assets] : [];
  });
  log(`start: ModernArch ${app.getVersion()} | RetroArch root ${raRoot()}`);
  mainWindow = createWindow();
  // Pick up changes made in RetroArch itself (or elsewhere) when we regain focus — no watchers.
  mainWindow.on('focus', () => {
    if (lib && !game.isRunning() && librarySignature(lib) !== lib.signature) {
      log('library files changed on disk; reloading');
      libraryChanged();
    }
  });
});

app.on('window-all-closed', () => app.quit());
