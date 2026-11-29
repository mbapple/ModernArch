import type { FrontendConfig, GameEntry, HomeRow, LibrarySnapshot } from './types';

/** API exposed to the renderer as `window.modernarch`. */
export interface ModernArchApi {
  snapshot(): Promise<LibrarySnapshot>;
  games(playlist: string): Promise<GameEntry[]>;
  home(): Promise<HomeRow[]>;
  reload(): Promise<HomeRow[]>;
  getConfig(): Promise<FrontendConfig>;
  setConfig(cfg: FrontendConfig): Promise<FrontendConfig>;
  quit(): Promise<void>;
}

declare global {
  interface Window {
    modernarch: ModernArchApi;
  }
}
