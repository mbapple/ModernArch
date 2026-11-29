/**
 * Thumbnail lookup using libretro-thumbnails naming rules.
 */
import path from 'node:path';
import fs from 'node:fs';
import { displayLabel, type PlaylistItem } from './playlist';

import type { ThumbnailKind } from '../../shared/types';
export type { ThumbnailKind };

const KIND_DIR: Record<ThumbnailKind, string> = {
  boxart: 'Named_Boxarts',
  snap: 'Named_Snaps',
  title: 'Named_Titles',
  logo: 'Named_Logos',
};

const EXTS = ['.png', '.jpg', '.jpeg'];

/** libretro replaces these characters with `_` in thumbnail file names. */
export function sanitizeThumbnailName(name: string): string {
  return name.replace(/[&*/:`"<>?\\|]/g, '_');
}

/** "Mario Kart 8 (USA) (En)" → "Mario Kart 8" — RetroArch's short-name fallback. */
export function shortName(name: string): string {
  const i = name.search(/\s*[([]/);
  return i > 0 ? name.slice(0, i).trim() : name;
}

export interface ThumbnailLookup {
  thumbnailsDir: string;
  /** Playlist the item is shown in; history/favorites have none and rely on db_name. */
  playlistName?: string;
  exists?: (p: string) => boolean;
}

/** Candidate file names, in priority order, for an item. */
export function candidateNames(item: PlaylistItem): string[] {
  const label = displayLabel(item);
  const inner = item.path.split('#').pop() ?? item.path;
  const fileStem = path.basename(inner).replace(/\.[^.]+$/, '');
  const names = [label, fileStem, shortName(label)].map(sanitizeThumbnailName);
  return names.filter((n, i) => n && names.indexOf(n) === i);
}

export function systemDirs(item: PlaylistItem, playlistName?: string): string[] {
  const dirs: string[] = [];
  if (playlistName) dirs.push(playlistName);
  if (item.db_name) dirs.push(item.db_name.replace(/\.lpl$/i, ''));
  return dirs.filter((d, i) => dirs.indexOf(d) === i);
}

export function findThumbnail(
  item: PlaylistItem,
  kind: ThumbnailKind,
  opts: ThumbnailLookup,
): string | undefined {
  const exists = opts.exists ?? fs.existsSync;
  for (const sys of systemDirs(item, opts.playlistName)) {
    for (const name of candidateNames(item)) {
      for (const ext of EXTS) {
        const p = path.join(opts.thumbnailsDir, sys, KIND_DIR[kind], name + ext);
        if (exists(p)) return p;
      }
    }
  }
  return undefined;
}
