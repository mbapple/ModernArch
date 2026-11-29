/**
 * Loads the whole RetroArch library (read-only) into an in-memory model.
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { RetroArchCfg } from './cfg';
import { flatpakAppDirs, resolveDirs, toHostPath, type RetroArchDirs, type ResolveContext } from './paths';
import {
  displayLabel,
  effectiveCore,
  FAVORITES_FILE,
  HISTORY_FILE,
  parsePlaylist,
  SPECIAL_FILES,
  type Playlist,
  type PlaylistItem,
} from './playlist';
import { loadCores, type CoreInfo } from './cores';
import { parseTitle } from '../../shared/titleParse';
import type { Collection, CollectionKind, GameEntry, LibrarySnapshot } from '../../shared/types';

export interface Library {
  ctx: ResolveContext;
  dirs: RetroArchDirs;
  cfg?: RetroArchCfg;
  playlists: Map<string, Playlist>;
  history?: Playlist;
  favorites?: Playlist;
  cores: Map<string, CoreInfo>;
  warnings: string[];
}

export interface LoadOptions {
  root: string;
  home?: string;
  appDirs?: string[];
  /** Force a playlist to be treated as console/playlist (from frontend config). */
  kindOverrides?: Record<string, CollectionKind>;
}

async function readText(p: string): Promise<string | undefined> {
  try {
    return await fs.readFile(p, 'utf8');
  } catch {
    return undefined;
  }
}

export async function loadLibrary(opts: LoadOptions): Promise<Library> {
  const home = opts.home ?? os.homedir();
  const ctx: ResolveContext = { root: opts.root, home, appDirs: opts.appDirs ?? flatpakAppDirs(home) };
  const warnings: string[] = [];

  const cfgText = await readText(path.join(opts.root, 'retroarch.cfg'));
  const cfg = cfgText !== undefined ? RetroArchCfg.parse(cfgText) : undefined;
  if (!cfg) warnings.push(`retroarch.cfg not found in ${opts.root}`);
  const dirs = resolveDirs(cfg, ctx);

  const playlists = new Map<string, Playlist>();
  let history: Playlist | undefined;
  let favorites: Playlist | undefined;
  let files: string[] = [];
  try {
    files = (await fs.readdir(dirs.playlists)).filter((f) => f.toLowerCase().endsWith('.lpl'));
  } catch {
    warnings.push(`Playlist directory not readable: ${dirs.playlists}`);
  }
  // History/favorites location depends on RetroArch version and settings; first existing wins.
  const specialPath = async (candidates: string[]) => {
    for (const p of candidates) {
      const t = await readText(p);
      if (t !== undefined) return { p, t };
    }
    return undefined;
  };

  for (const f of files.sort()) {
    if (SPECIAL_FILES.has(f)) continue;
    const file = path.join(dirs.playlists, f);
    try {
      const pl = parsePlaylist(file, (await readText(file)) ?? '');
      playlists.set(pl.name, pl);
    } catch (e) {
      warnings.push(`Could not parse ${f}: ${(e as Error).message}`);
    }
  }
  for (const [name, candidates, set] of [
    [HISTORY_FILE, dirs.historyFiles, (p: Playlist) => (history = p)],
    [FAVORITES_FILE, dirs.favoritesFiles, (p: Playlist) => (favorites = p)],
  ] as const) {
    const found = await specialPath(candidates);
    if (!found) continue;
    try {
      set(parsePlaylist(found.p, found.t));
    } catch (e) {
      warnings.push(`Could not parse ${name}: ${(e as Error).message}`);
    }
  }

  const cores = await loadCores(dirs.cores, dirs.coreInfo);
  if (cores.size === 0) warnings.push(`No cores found in ${dirs.cores}`);

  return { ctx, dirs, cfg, playlists, history, favorites, cores, warnings };
}

/** Libretro system names known from installed core info files. */
export function knownSystems(lib: Library): Set<string> {
  const s = new Set<string>();
  for (const c of lib.cores.values()) for (const d of c.databases) s.add(d);
  return s;
}

export function classify(
  pl: Playlist,
  systems: Set<string>,
  overrides: Record<string, CollectionKind> = {},
): CollectionKind {
  const forced = overrides[pl.name];
  if (forced) return forced;
  if (systems.has(pl.name)) return 'console';
  // A playlist RetroArch's scanner made: entries' db_name equals the playlist file name.
  const items = pl.doc.items;
  if (items.length > 0) {
    const own = items.filter((i) => i.db_name === `${pl.name}.lpl`).length;
    if (own / items.length >= 0.8) return 'console';
  }
  // "Manufacturer - System" is the libretro naming convention for systems.
  if (/^[^-]+ - [^-]+$/.test(pl.name) && items.length === 0) return 'console';
  return 'playlist';
}

/** "Nintendo - Super Nintendo Entertainment System" → { manufacturer, displayName }. */
export function splitSystemName(name: string): { manufacturer?: string; displayName: string } {
  const i = name.indexOf(' - ');
  if (i < 0) return { displayName: name };
  return { manufacturer: name.slice(0, i), displayName: name.slice(i + 3) };
}

export function toGameEntry(
  item: PlaylistItem,
  index: number,
  pl: Playlist,
  favoritePaths: Set<string>,
): GameEntry {
  const label = displayLabel(item);
  const t = parseTitle(label);
  const core = effectiveCore(item, pl.doc);
  return {
    path: item.path,
    label,
    title: t.title,
    subtitle: t.subtitle,
    playlist: pl.name,
    system: item.db_name?.replace(/\.lpl$/i, '') || undefined,
    corePath: core?.core_path,
    coreName: core?.core_name,
    index,
    favorite: favoritePaths.has(item.path),
  };
}

export function favoritePaths(lib: Library): Set<string> {
  return new Set(lib.favorites?.doc.items.map((i) => i.path) ?? []);
}

export function snapshot(lib: Library, overrides: Record<string, CollectionKind> = {}): LibrarySnapshot {
  const systems = knownSystems(lib);
  const favs = favoritePaths(lib);
  const collections: Collection[] = [...lib.playlists.values()].map((pl) => {
    const kind = classify(pl, systems, overrides);
    const split = kind === 'console' ? splitSystemName(pl.name) : { displayName: pl.name };
    return {
      name: pl.name,
      displayName: split.displayName,
      manufacturer: split.manufacturer,
      kind,
      count: pl.doc.items.length,
      defaultCorePath: pl.doc.default_core_path || undefined,
      defaultCoreName: pl.doc.default_core_name || undefined,
    };
  });
  const list = (pl?: Playlist) => pl?.doc.items.map((it, i) => toGameEntry(it, i, pl, favs)) ?? [];
  return {
    root: lib.dirs.root,
    collections,
    recent: list(lib.history),
    favorites: list(lib.favorites),
    warnings: lib.warnings,
  };
}

export function gamesOf(lib: Library, playlist: string): GameEntry[] {
  const pl = lib.playlists.get(playlist);
  if (!pl) return [];
  const favs = favoritePaths(lib);
  return pl.doc.items.map((it, i) => toGameEntry(it, i, pl, favs));
}

export { toHostPath };
