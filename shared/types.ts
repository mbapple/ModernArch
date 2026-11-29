/** Data shapes shared between the main process and the renderer (over IPC). */

export type ThumbnailKind = 'boxart' | 'snap' | 'title' | 'logo';

export interface GameEntry {
  /** Content path — the game's identity. */
  path: string;
  /** Raw RetroArch label, e.g. "Mario Kart 8 (USA) (En)". */
  label: string;
  title: string;
  subtitle: string;
  /** Playlist this entry belongs to (system/collection). */
  playlist: string;
  /** System name the entry belongs to (from db_name or playlist). */
  system?: string;
  corePath?: string;
  coreName?: string;
  /** Index of the entry inside its playlist file. */
  index: number;
  favorite: boolean;
}

export type CollectionKind = 'console' | 'playlist';

export interface Collection {
  name: string;
  /** Human name, e.g. "Wii U". */
  displayName: string;
  /** e.g. "Nintendo". */
  manufacturer?: string;
  kind: CollectionKind;
  count: number;
  defaultCorePath?: string;
  defaultCoreName?: string;
}

export interface LibrarySnapshot {
  root: string;
  collections: Collection[];
  recent: GameEntry[];
  favorites: GameEntry[];
  warnings: string[];
}
