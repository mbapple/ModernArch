import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'node:path';
import { defaultRetroArchRoot } from './retroarch/paths';
import { gamesOf, loadLibrary, snapshot, type Library } from './retroarch/library';
import type { GameEntry, LibrarySnapshot } from '../shared/types';

const DEV_URL = process.env.VITE_DEV_SERVER_URL;
const RA_ROOT = process.env.MODERNARCH_RA_ROOT || defaultRetroArchRoot();

let lib: Library | undefined;
async function library(): Promise<Library> {
  lib ??= await loadLibrary({ root: RA_ROOT });
  return lib;
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    fullscreen: !DEV_URL,
    width: 1600,
    height: 900,
    backgroundColor: '#0b0d12',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
    },
  });
  win.once('ready-to-show', () => win.show());
  if (DEV_URL) void win.loadURL(DEV_URL);
  else void win.loadFile(path.join(__dirname, '../dist/index.html'));
  return win;
}

ipcMain.handle('library:snapshot', async (): Promise<LibrarySnapshot> => snapshot(await library()));
ipcMain.handle('library:games', async (_e, playlist: string): Promise<GameEntry[]> =>
  gamesOf(await library(), playlist),
);
ipcMain.handle('library:reload', async (): Promise<LibrarySnapshot> => {
  lib = undefined;
  return snapshot(await library());
});

app.whenReady().then(() => {
  createWindow();
});

app.on('window-all-closed', () => app.quit());
