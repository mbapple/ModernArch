import { contextBridge, ipcRenderer } from 'electron';
import type { ModernArchApi } from '../shared/api';
import type { GameState } from '../shared/types';

const api: ModernArchApi = {
  snapshot: () => ipcRenderer.invoke('library:snapshot'),
  games: (playlist) => ipcRenderer.invoke('library:games', playlist),
  home: () => ipcRenderer.invoke('library:home'),
  search: (query) => ipcRenderer.invoke('library:search', query),
  reload: () => ipcRenderer.invoke('library:reload'),
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (cfg) => ipcRenderer.invoke('config:set', cfg),
  quit: () => ipcRenderer.invoke('app:quit'),
  about: () => ipcRenderer.invoke('app:about'),
  launch: (game) => ipcRenderer.invoke('game:launch', game),
  stopGame: () => ipcRenderer.invoke('game:stop'),
  gameState: () => ipcRenderer.invoke('game:state'),
  onGameState: (cb) => {
    const h = (_e: Electron.IpcRendererEvent, s: GameState) => cb(s);
    ipcRenderer.on('game:state', h);
    return () => ipcRenderer.removeListener('game:state', h);
  },
  toggleFavorite: (game) => ipcRenderer.invoke('edit:favorite', game),
  coreMenu: (game) => ipcRenderer.invoke('edit:coreMenu', game),
  setCore: (game, coreId, scope) => ipcRenderer.invoke('edit:setCore', game, coreId, scope),
  changes: () => ipcRenderer.invoke('changes:list'),
  revertChange: (entry) => ipcRenderer.invoke('changes:revert', entry),
  retroarchSettings: () => ipcRenderer.invoke('ra:get'),
  setRetroarchSettings: (values) => ipcRenderer.invoke('ra:set', values),
  onLibraryChanged: (cb) => {
    const h = () => cb();
    ipcRenderer.on('library:changed', h);
    return () => ipcRenderer.removeListener('library:changed', h);
  },
};

contextBridge.exposeInMainWorld('modernarch', api);
