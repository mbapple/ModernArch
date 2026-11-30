/**
 * Loads the whole RetroArch library (read-only) into an in-memory model and maps it to the
 * IPC-facing shapes in shared/types.
 */
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RetroArchCfg } from './cfg';
import { flatpakAppDirs, resolveDirs, toHostPath, type RetroArchDirs, type ResolveContext } from './paths';
import {
  DETECT,
  displayLabel,
  effectiveCore,
  FAVORITES_FILE,
  HISTORY_FILE,
  parsePlaylist,
  SPECIAL_FILES,
  type Playlist,
  type PlaylistItem,
} from './playlist';
import { coreIdFromPath, loadCores, prettyCoreId, type CoreInfo } from './cores';
import { DirIndex, findFirstThumbnail, findSystemIcon, findThumbnail } from './thumbnails';
import { loadRuntimeLogs, runtimeKey, toPlayStats, type RuntimeEntry } from './runtime';
import { AspectCache } from './imageSize';
import { parseTitle } from '../../shared/titleParse';
import type { Collection, CollectionKind, GameEntry, LibrarySnapshot, ThumbnailKind } from '../../shared/types';

export interface Library {
  ctx: ResolveContext;
  dirs: RetroArchDirs;
  cfg?: RetroArchCfg;
  playlists: Map<string, Playlist>;
  history?: Playlist;
  favorites?: Playlist;
  cores: Map<string, CoreInfo>;
  /** System names from all core info files (installed or not). */
  systems: Set<string>;
  /** Cached directory listings for thumbnails/assets. */
  files: DirIndex;
  /** Thumbnail aspect ratios read from image headers. */
  aspects: AspectCache;
  /** Play stats keyed by content file stem. */
  runtime: Map<string, RuntimeEntry>;
  /** Fingerprint of source files at load time (see librarySignature). */
  signature?: string;
  /** Lazily built: content path → first playlist entry containing it. */
  pathIndex?: Map<string, { pl: Playlist; item: PlaylistItem }>;
  warnings: string[];
}

export interface LoadOptions {
  root: string;
  home?: string;
  appDirs?: string[];
}

export interface ViewOptions {
  kindOverrides?: Record<string, CollectionKind>;
  thumbnailOrder?: ThumbnailKind[];
  moveArticles?: boolean;
  /** Converts a host file path to a URL the renderer can load. */
  toUrl?: (hostPath: string) => string;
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

  const { cores, systems } = await loadCores(dirs.cores, dirs.coreInfo);
  if (cores.size === 0) warnings.push(`No cores found in ${dirs.cores}`);

  const runtime = await loadRuntimeLogs(dirs.runtimeLogs);

  return { ctx, dirs, cfg, playlists, history, favorites, cores, systems, files: new DirIndex(), aspects: new AspectCache(), runtime, warnings };
}

/** Libretro system names known from core info files. */
export function knownSystems(lib: Library): Set<string> {
  return lib.systems;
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

/**
 * "Nintendo - Super Nintendo Entertainment System" → { manufacturer: "Nintendo", displayName: "Super…" }
 * "Atari - 2600" → { manufacturer: "Atari", displayName: "Atari 2600" } (a bare model number reads badly).
 */
export function splitSystemName(name: string): { manufacturer?: string; displayName: string } {
  const i = name.indexOf(' - ');
  if (i < 0) return { displayName: name };
  const manufacturer = name.slice(0, i);
  const system = name.slice(i + 3);
  return { manufacturer, displayName: /^\d/.test(system) ? `${manufacturer} ${system}` : system };
}

/**
 * Canonical libretro system name for a playlist: its own name if canonical, else the
 * database of its default core (e.g. a playlist named "WiiU" with Cemu → "Nintendo - Wii U").
 */
export function canonicalSystem(lib: Library, pl: Playlist, systems = knownSystems(lib)): string | undefined {
  if (systems.has(pl.name)) return pl.name;
  const dbCounts = new Map<string, number>();
  for (const it of pl.doc.items) {
    const db = it.db_name?.replace(/\.lpl$/i, '');
    if (db && systems.has(db)) dbCounts.set(db, (dbCounts.get(db) ?? 0) + 1);
  }
  const top = [...dbCounts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (top) return top[0];
  const def = pl.doc.default_core_path;
  if (def && def !== DETECT) {
    const db = lib.cores.get(coreIdFromPath(def))?.databases[0];
    if (db) return db;
  }
  return fuzzySystem(pl.name, systems);
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** "WiiU" → "Nintendo - Wii U": match ignoring case/spacing/punctuation, with or without maker. */
export function fuzzySystem(name: string, systems: Iterable<string>): string | undefined {
  const n = squash(name);
  if (!n) return undefined;
  for (const s of systems) {
    const i = s.indexOf(' - ');
    if (squash(s) === n || (i >= 0 && squash(s.slice(i + 3)) === n)) return s;
  }
  return undefined;
}

/** Human core name; falls back to the installed core's info when RetroArch stored a file name. */
export function coreDisplayName(lib: Library, corePath?: string, coreName?: string): string | undefined {
  if (coreName && coreName !== DETECT && !coreName.endsWith('.so')) return coreName;
  if (!corePath || corePath === DETECT) return undefined;
  const id = coreIdFromPath(corePath);
  return lib.cores.get(id)?.displayName ?? prettyCoreId(id);
}

export function favoritePaths(lib: Library): Set<string> {
  return new Set(lib.favorites?.doc.items.map((i) => i.path) ?? []);
}

interface EntryContext {
  lib: Library;
  pl: Playlist;
  /** Thumbnail folder name for items of this list (undefined for history/favorites). */
  thumbFolder?: string;
  extraSystems: string[];
  /** For history/favorites: playlist name (from db_name) → canonical system folder. */
  canonByPlaylist?: Map<string, string>;
  favs: Set<string>;
  view: ViewOptions;
  /** system names → icon URL (memoized per list). */
  iconCache: Map<string, string | undefined>;
}

function systemIconFor(c: EntryContext, names: (string | undefined)[]): string | undefined {
  const list = names.filter((n): n is string => !!n);
  const key = list.join('|');
  if (!c.iconCache.has(key)) {
    const p = findSystemIcon(c.lib.dirs.assets, list, c.lib.files.exists);
    c.iconCache.set(key, p ? (c.view.toUrl ?? ((x: string) => x))(p) : undefined);
  }
  return c.iconCache.get(key);
}

export function toGameEntry(item: PlaylistItem, index: number, c: EntryContext): GameEntry {
  const label = displayLabel(item);
  const system = item.db_name?.replace(/\.lpl$/i, '') || undefined;
  const t = parseTitle(label, { moveArticles: c.view.moveArticles ?? true });
  const core = effectiveCore(item, c.pl.doc);
  const dbCanon = item.db_name && c.canonByPlaylist?.get(item.db_name.replace(/\.lpl$/i, ''));
  const lookup = {
    thumbnailsDir: c.lib.dirs.thumbnails,
    playlistName: c.thumbFolder,
    extraSystems: dbCanon ? [...c.extraSystems, dbCanon] : c.extraSystems,
    exists: c.lib.files.exists,
  };
  const order = c.view.thumbnailOrder ?? ['boxart', 'title', 'snap'];
  const thumb = findFirstThumbnail(item, order, lookup);
  const backdrop = findThumbnail(item, 'snap', lookup) ?? findThumbnail(item, 'title', lookup);
  const toUrl = c.view.toUrl ?? ((p: string) => p);
  return {
    path: item.path,
    label,
    title: t.title,
    subtitle: t.subtitle,
    playlist: c.pl.name,
    system,
    systemDisplay: system ? splitSystemName(system).displayName : undefined,
    corePath: core?.core_path,
    coreName: coreDisplayName(c.lib, core?.core_path, core?.core_name),
    index,
    favorite: c.favs.has(item.path),
    stats: toPlayStats(c.lib.runtime.get(runtimeKey(item.path))),
    systemIcon: systemIconFor(c, [system, dbCanon || undefined, ...c.extraSystems, c.thumbFolder]),
    thumb: thumb ? toUrl(thumb) : undefined,
    thumbAspect: thumb ? c.lib.aspects.get(thumb) : undefined,
    backdrop: backdrop && backdrop !== thumb ? toUrl(backdrop) : undefined,
  };
}

function entries(lib: Library, pl: Playlist | undefined, view: ViewOptions, inPlaylist: boolean): GameEntry[] {
  if (!pl) return [];
  const systems = knownSystems(lib);
  const canon = inPlaylist ? canonicalSystem(lib, pl, systems) : undefined;
  let canonByPlaylist: Map<string, string> | undefined;
  if (!inPlaylist) {
    canonByPlaylist = new Map();
    for (const other of lib.playlists.values()) {
      const s = canonicalSystem(lib, other, systems);
      if (s && s !== other.name) canonByPlaylist.set(other.name, s);
    }
  }
  const ctx: EntryContext = {
    lib,
    pl,
    thumbFolder: inPlaylist ? pl.name : undefined,
    extraSystems: canon ? [canon] : [],
    canonByPlaylist,
    favs: favoritePaths(lib),
    view,
    iconCache: new Map(),
  };
  // Each game once: RetroArch keeps one history entry per (game, core), so a game played on two
  // cores appears twice. The first occurrence is the most recent / the playlist's own order.
  const seen = new Set<string>();
  const out: GameEntry[] = [];
  pl.doc.items.forEach((it, i) => {
    if (seen.has(it.path)) return;
    seen.add(it.path);
    out.push(toGameEntry(inPlaylist ? it : enrichFromPlaylists(lib, it), i, ctx));
  });
  return out;
}

export function pathIndex(lib: Library): Map<string, { pl: Playlist; item: PlaylistItem }> {
  if (!lib.pathIndex) {
    lib.pathIndex = new Map();
    for (const pl of lib.playlists.values()) {
      for (const item of pl.doc.items) if (!lib.pathIndex.has(item.path)) lib.pathIndex.set(item.path, { pl, item });
    }
  }
  return lib.pathIndex;
}

/**
 * History/favorites entries for games started from the command line (e.g. by ModernArch) have no
 * db_name (RetroArch doesn't know their playlist) and often no label. Borrow both from the
 * playlist entry for the same content so system name and thumbnails resolve. Core stays as is.
 */
export function enrichFromPlaylists(lib: Library, item: PlaylistItem): PlaylistItem {
  const missingDb = !item.db_name || /^content_/i.test(item.db_name);
  if (!missingDb && item.label) return item;
  const src = pathIndex(lib).get(item.path);
  if (!src) return item;
  return {
    ...item,
    db_name: missingDb ? src.item.db_name || `${src.pl.name}.lpl` : item.db_name,
    label: item.label || src.item.label,
  };
}

/** Evenly spread sample of indices 0..len-1 (at most n). */
export function spread(len: number, n: number): number[] {
  if (len <= n) return Array.from({ length: len }, (_, i) => i);
  return Array.from({ length: n }, (_, k) => Math.floor((k * len) / n));
}

const SLIDES = 10;
const SCAN_LIMIT = 400;

/** Screenshots (snaps, else title screens) spread across a playlist, for the background slideshow. */
function collectionSlides(lib: Library, pl: Playlist, extra: string[], toUrl: (p: string) => string): string[] {
  const items = pl.doc.items;
  const lookup = { thumbnailsDir: lib.dirs.thumbnails, playlistName: pl.name, extraSystems: extra, exists: lib.files.exists };
  const found: string[] = [];
  const tried = new Set<number>();
  const tryIndex = (i: number) => {
    if (tried.has(i) || found.length >= SLIDES) return;
    tried.add(i);
    const it = items[i]!;
    const p = findThumbnail(it, 'snap', lookup) ?? findThumbnail(it, 'title', lookup);
    if (p && !found.includes(p)) found.push(p);
  };
  for (const i of spread(items.length, SLIDES * 3)) tryIndex(i);
  for (let i = 0; i < Math.min(items.length, SCAN_LIMIT) && found.length < SLIDES; i++) tryIndex(i);
  return found.map(toUrl);
}

/** A game logo to represent a custom playlist (most-played game with a logo, else first found). */
function collectionLogo(lib: Library, pl: Playlist, extra: string[]): string | undefined {
  const lookup = { thumbnailsDir: lib.dirs.thumbnails, playlistName: pl.name, extraSystems: extra, exists: lib.files.exists };
  const items = pl.doc.items.slice(0, SCAN_LIMIT);
  const byPlay = [...items].sort(
    (a, b) => (lib.runtime.get(runtimeKey(b.path))?.seconds ?? 0) - (lib.runtime.get(runtimeKey(a.path))?.seconds ?? 0),
  );
  for (const it of byPlay) {
    const p = findThumbnail(it, 'logo', lookup);
    if (p) return p;
  }
  return undefined;
}

export function collectionOf(lib: Library, pl: Playlist, view: ViewOptions = {}, systems = knownSystems(lib)): Collection {
  const kind = classify(pl, systems, view.kindOverrides);
  const canon = kind === 'console' ? canonicalSystem(lib, pl, systems) ?? pl.name : undefined;
  const split = canon ? splitSystemName(canon) : { displayName: pl.name };
  const iconPath = findSystemIcon(lib.dirs.assets, [pl.name, ...(canon ? [canon] : [])], lib.files.exists);
  const toUrl = view.toUrl ?? ((p: string) => p);
  const extra = canon ? [canon] : [canonicalSystem(lib, pl, systems)].filter((s): s is string => !!s);
  const logo = kind === 'playlist' ? collectionLogo(lib, pl, extra) : undefined;
  return {
    name: pl.name,
    displayName: split.displayName,
    manufacturer: split.manufacturer,
    kind,
    count: pl.doc.items.length,
    defaultCorePath: pl.doc.default_core_path || undefined,
    defaultCoreName: coreDisplayName(lib, pl.doc.default_core_path, pl.doc.default_core_name),
    icon: iconPath ? toUrl(iconPath) : undefined,
    logo: logo ? toUrl(logo) : undefined,
    slides: collectionSlides(lib, pl, extra, toUrl),
  };
}

export function snapshot(lib: Library, view: ViewOptions = {}): LibrarySnapshot {
  const systems = knownSystems(lib);
  return {
    root: lib.dirs.root,
    collections: [...lib.playlists.values()].map((pl) => collectionOf(lib, pl, view, systems)),
    recent: entries(lib, lib.history, view, false),
    favorites: entries(lib, lib.favorites, view, false),
    warnings: lib.warnings,
  };
}

export function gamesOf(lib: Library, playlist: string, view: ViewOptions = {}): GameEntry[] {
  return entries(lib, lib.playlists.get(playlist), view, true);
}

export { toHostPath };

/**
 * Cheap fingerprint of the files the library was built from (mtimes + sizes). Compared when the
 * window regains focus so edits made in RetroArch itself show up without any polling or watchers.
 */
export function librarySignature(lib: Library): string {
  const files = [
    lib.dirs.cfgFile,
    lib.dirs.playlists,
    ...[...lib.playlists.values()].map((p) => p.file),
    lib.history?.file ?? lib.dirs.historyFiles[0]!,
    lib.favorites?.file ?? lib.dirs.favoritesFiles[0]!,
  ];
  return files
    .map((f) => {
      try {
        const st = fsSync.statSync(f);
        return `${st.mtimeMs}:${st.size}`;
      } catch {
        return '-';
      }
    })
    .join('|');
}
