import type {
  ChangeEntry,
  CoreMenu,
  EditResult,
  FrontendConfig,
  GameEntry,
  GameState,
  HomeRow,
  LaunchResult,
  LibrarySnapshot,
  RetroArchSettings,
} from './types';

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
  toggleFavorite(game: GameEntry): Promise<EditResult<{ favorite: boolean }>>;
  coreMenu(game: GameEntry): Promise<CoreMenu>;
  setCore(game: GameEntry, coreId: string | null, scope: 'game' | 'playlist'): Promise<EditResult>;
  changes(): Promise<ChangeEntry[]>;
  revertChange(entry: ChangeEntry): Promise<EditResult>;
  retroarchSettings(): Promise<RetroArchSettings>;
  setRetroarchSettings(values: Record<string, string>): Promise<EditResult>;
}

declare global {
  interface Window {
    modernarch: ModernArchApi;
  }
}
