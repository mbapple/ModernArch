/**
 * RetroArch playlist (.lpl) reading/writing.
 *
 * JSON playlists (RetroArch ≥ 1.7.6) round-trip with unknown fields preserved. The legacy
 * 6-lines-per-entry format is read-only; saving one converts it to JSON (as RetroArch does).
 */
import path from 'node:path';

export const DETECT = 'DETECT';

export interface PlaylistItem {
  path: string;
  label: string;
  core_path: string;
  core_name: string;
  crc32?: string;
  db_name?: string;
  [extra: string]: unknown;
}

export interface PlaylistDoc {
  version?: string;
  default_core_path?: string;
  default_core_name?: string;
  items: PlaylistItem[];
  [extra: string]: unknown;
}

export interface Playlist {
  /** File name without `.lpl`, e.g. "Nintendo - Wii U". */
  name: string;
  file: string;
  format: 'json' | 'legacy';
  doc: PlaylistDoc;
}

export const HISTORY_FILE = 'content_history.lpl';
export const FAVORITES_FILE = 'content_favorites.lpl';
export const SPECIAL_FILES = new Set([
  HISTORY_FILE,
  FAVORITES_FILE,
  'content_music_history.lpl',
  'content_video_history.lpl',
  'content_image_history.lpl',
]);

export function playlistName(file: string): string {
  return path.basename(file).replace(/\.lpl$/i, '');
}

function parseLegacy(text: string): PlaylistDoc {
  const lines = text.split(/\r?\n/);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  const items: PlaylistItem[] = [];
  for (let i = 0; i < lines.length; i += 6) {
    const [p, label, core_path, core_name, crc32, db_name] = lines.slice(i, i + 6);
    items.push({
      path: p ?? '',
      label: label ?? '',
      core_path: core_path || DETECT,
      core_name: core_name || DETECT,
      crc32: crc32 || undefined,
      db_name: db_name || undefined,
    });
  }
  return { version: '1.5', items };
}

export function parsePlaylist(file: string, text: string): Playlist {
  const name = playlistName(file);
  const trimmed = text.trimStart();
  if (trimmed === '') return { name, file, format: 'json', doc: { version: '1.5', items: [] } };
  if (trimmed.startsWith('{')) {
    const doc = JSON.parse(text) as PlaylistDoc;
    if (!Array.isArray(doc.items)) doc.items = [];
    for (const it of doc.items) {
      it.path ??= '';
      it.label ??= '';
      it.core_path ||= DETECT;
      it.core_name ||= DETECT;
    }
    return { name, file, format: 'json', doc };
  }
  return { name, file, format: 'legacy', doc: parseLegacy(text) };
}

/** Matches RetroArch's own JSON writer layout closely (2-space indent, trailing newline). */
export function serializePlaylist(pl: Playlist): string {
  return JSON.stringify(pl.doc, null, 2) + '\n';
}

/** The label RetroArch would show: explicit label, else the content file name without extension. */
export function displayLabel(item: PlaylistItem): string {
  if (item.label) return item.label;
  const base = path.basename(item.path.split('#')[0] ?? item.path);
  return base.replace(/\.[^.]+$/, '');
}

/** Effective core for an item: its own association, else the playlist default. */
export function effectiveCore(
  item: PlaylistItem,
  doc: PlaylistDoc,
): { core_path: string; core_name: string } | undefined {
  if (item.core_path && item.core_path !== DETECT) {
    return { core_path: item.core_path, core_name: item.core_name };
  }
  if (doc.default_core_path && doc.default_core_path !== DETECT) {
    return { core_path: doc.default_core_path, core_name: doc.default_core_name ?? '' };
  }
  return undefined;
}

/** Stable identity for a game across playlists (content path, archive member included). */
export function itemKey(item: PlaylistItem): string {
  return item.path;
}
