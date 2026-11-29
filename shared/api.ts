import type { GameEntry, LibrarySnapshot } from './types';

/** API exposed to the renderer as `window.modernarch`. */
export interface ModernArchApi {
  snapshot(): Promise<LibrarySnapshot>;
  games(playlist: string): Promise<GameEntry[]>;
  reload(): Promise<LibrarySnapshot>;
}

declare global {
  interface Window {
    modernarch: ModernArchApi;
  }
}
