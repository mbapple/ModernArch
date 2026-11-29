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

/**
 * `exists()` backed by one cached readdir per directory — turns thousands of stat calls for a
 * large playlist into a handful of directory reads. Create a new index to invalidate.
 */
export class DirIndex {
  private dirs = new Map<string, Set<string> | null>();

  exists = (p: string): boolean => {
    const dir = path.dirname(p);
    let set = this.dirs.get(dir);
    if (set === undefined) {
      try {
        set = new Set(fs.readdirSync(dir));
      } catch {
        set = null;
      }
      this.dirs.set(dir, set);
    }
    return set !== null && set.has(path.basename(p));
  };
}

export interface ThumbnailLookup {
  thumbnailsDir: string;
  /** Playlist the item is shown in; history/favorites have none and rely on db_name. */
  playlistName?: string;
  /** Extra system folders to try after playlist/db_name (e.g. canonical system name). */
  extraSystems?: string[];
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

export function systemDirs(item: PlaylistItem, playlistName?: string, extra: string[] = []): string[] {
  const dirs: string[] = [];
  if (playlistName) dirs.push(playlistName);
  if (item.db_name) dirs.push(item.db_name.replace(/\.lpl$/i, ''));
  dirs.push(...extra);
  return dirs.filter((d, i) => d && dirs.indexOf(d) === i);
}

export function findThumbnail(
  item: PlaylistItem,
  kind: ThumbnailKind,
  opts: ThumbnailLookup,
): string | undefined {
  const exists = opts.exists ?? fs.existsSync;
  for (const sys of systemDirs(item, opts.playlistName, opts.extraSystems)) {
    for (const name of candidateNames(item)) {
      for (const ext of EXTS) {
        const p = path.join(opts.thumbnailsDir, sys, KIND_DIR[kind], name + ext);
        if (exists(p)) return p;
      }
    }
  }
  return undefined;
}

/** First thumbnail found following the preference order. */
export function findFirstThumbnail(
  item: PlaylistItem,
  order: ThumbnailKind[],
  opts: ThumbnailLookup,
): string | undefined {
  for (const kind of order) {
    const p = findThumbnail(item, kind, opts);
    if (p) return p;
  }
  return undefined;
}

/** System icon from RetroArch's menu assets (XMB icon themes are named by system). */
export function findSystemIcon(
  assetsDir: string,
  systemNames: string[],
  exists: (p: string) => boolean = fs.existsSync,
): string | undefined {
  const themes = ['xmb/systematic/png', 'xmb/monochrome/png', 'xmb/flatui/png', 'xmb/retroactive/png'];
  for (const theme of themes) {
    for (const name of systemNames) {
      const p = path.join(assetsDir, theme, `${name}.png`);
      if (exists(p)) return p;
    }
  }
  return undefined;
}
