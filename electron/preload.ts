import { contextBridge, ipcRenderer } from 'electron';
import type { ModernArchApi } from '../shared/api';

const api: ModernArchApi = {
  snapshot: () => ipcRenderer.invoke('library:snapshot'),
  games: (playlist) => ipcRenderer.invoke('library:games', playlist),
  reload: () => ipcRenderer.invoke('library:reload'),
};

contextBridge.exposeInMainWorld('modernarch', api);
