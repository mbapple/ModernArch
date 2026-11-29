import type { FrontendConfig, GameEntry, GameState, HomeRow, LaunchResult, LibrarySnapshot } from './types';

/** API exposed to the renderer as `window.modernarch`. */
export interface ModernArchApi {
  snapshot(): Promise<LibrarySnapshot>;
  games(playlist: string): Promise<GameEntry[]>;
  home(): Promise<HomeRow[]>;
  reload(): Promise<HomeRow[]>;
  getConfig(): Promise<FrontendConfig>;
  setConfig(cfg: FrontendConfig): Promise<FrontendConfig>;
  quit(): Promise<void>;
  launch(game: GameEntry): Promise<LaunchResult>;
  stopGame(): Promise<void>;
  gameState(): Promise<GameState>;
  /** Subscribe; returns an unsubscribe function. */
  onGameState(cb: (s: GameState) => void): () => void;
  onLibraryChanged(cb: () => void): () => void;
}

declare global {
  interface Window {
    modernarch: ModernArchApi;
  }
}
