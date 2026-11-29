import { contextBridge, ipcRenderer } from 'electron';
import type { ModernArchApi } from '../shared/api';

const api: ModernArchApi = {
  snapshot: () => ipcRenderer.invoke('library:snapshot'),
  games: (playlist) => ipcRenderer.invoke('library:games', playlist),
  home: () => ipcRenderer.invoke('library:home'),
  reload: () => ipcRenderer.invoke('library:reload'),
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (cfg) => ipcRenderer.invoke('config:set', cfg),
  quit: () => ipcRenderer.invoke('app:quit'),
};

contextBridge.exposeInMainWorld('modernarch', api);
