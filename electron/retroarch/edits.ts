/**
 * Edits to RetroArch playlists: favorites and core association. Every operation re-reads the
 * file from disk (never trusts the cached library) and writes through RetroArchWriter, so it is
 * refused while RetroArch runs, backed up, atomic and logged.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Library } from './library';
import { DETECT, displayLabel, parsePlaylist, serializePlaylist, type Playlist, type PlaylistItem } from './playlist';
import { compatibleCores, coreIdFromPath, prettyCoreId, type CoreInfo } from './cores';
import { toSandboxPath } from './paths';
import type { RetroArchWriter } from './writer';
import type { CoreMenu, CoreOption, GameEntry } from '../../shared/types';

function readPlaylist(file: string): Playlist {
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  return parsePlaylist(file, text);
}

/** Where favorites live: the file RetroArch already uses, else its configured location. */
export function favoritesFile(lib: Library): string {
  return lib.favorites?.file ?? lib.dirs.favoritesFiles[0]!;
}

/**
 * The playlist entry a game came from: its own playlist, else (for history/favorites entries) the
 * playlist named by its db_name, else any playlist containing it.
 */
function source(lib: Library, game: GameEntry): { item?: PlaylistItem; playlist?: Playlist } {
  const find = (pl?: Playlist) => pl?.doc.items.find((i) => i.path === game.path);
  const candidates = [lib.playlists.get(game.playlist), game.system ? lib.playlists.get(game.system) : undefined];
  for (const pl of candidates) {
    const item = find(pl);
    if (item) return { item, playlist: pl };
  }
  for (const pl of lib.playlists.values()) {
    const item = find(pl);
    if (item) return { item, playlist: pl };
  }
  return { item: find(lib.history) ?? find(lib.favorites) };
}

/** Adds the game to favorites (top, like RetroArch) or removes it. Returns the new state. */
export function toggleFavorite(lib: Library, writer: RetroArchWriter, game: GameEntry): { favorite: boolean } {
  const file = favoritesFile(lib);
  const pl = readPlaylist(file);
  const items = pl.doc.items;
  const idx = items.findIndex((i) => i.path === game.path);
  if (idx >= 0) {
    const [removed] = items.splice(idx, 1);
    writer.writeFile(file, serializePlaylist(pl), 'Removed from favorites', [
      { key: `favorites: ${displayLabel(removed!)}`, old: removed!.path, new: null },
    ]);
    return { favorite: false };
  }
  const src = source(lib, game).item;
  const item: PlaylistItem = {
    path: game.path,
    label: src?.label || game.label,
    core_path: src?.core_path && src.core_path !== DETECT ? src.core_path : (game.corePath ?? DETECT),
    core_name: src?.core_name && src.core_name !== DETECT ? src.core_name : (game.coreName ?? DETECT),
    crc32: src?.crc32 ?? '',
    db_name: src?.db_name ?? (game.system ? `${game.system}.lpl` : ''),
  };
  items.unshift(item);
  // Respect RetroArch's favorites size limit (-1 = unlimited).
  const max = Number.parseInt(lib.cfg?.get('content_favorites_size') ?? '-1', 10);
  if (max > 0 && items.length > max) items.length = max;
  pl.doc.version ??= '1.5';
  writer.writeFile(file, serializePlaylist(pl), 'Added to favorites', [
    { key: `favorites: ${displayLabel(item)}`, old: null, new: item.path },
  ]);
  return { favorite: true };
}

export interface CoreChoice {
  /** null = clear the association (back to DETECT / playlist default). */
  core: CoreInfo | null;
  /** 'game': every playlist entry for this content (+ its favorite). 'playlist': the playlist default. */
  scope: 'game' | 'playlist';
}

/** Sets (or clears) the core for a game everywhere it appears, or as a playlist's default. */
export function setCore(lib: Library, writer: RetroArchWriter, game: GameEntry, choice: CoreChoice): number {
  const corePath = choice.core?.soPath ? toSandboxPath(choice.core.soPath, lib.ctx) : DETECT;
  const coreName = choice.core ? choice.core.displayName : DETECT;
  const label = game.label;
  let changed = 0;

  if (choice.scope === 'playlist') {
    const pl0 = source(lib, game).playlist;
    if (!pl0) throw new Error(`"${game.playlist}" is not a playlist; open the game from its console or playlist`);
    const pl = readPlaylist(pl0.file);
    const old = pl.doc.default_core_path || null;
    const nextPath = choice.core ? corePath : '';
    if ((pl.doc.default_core_path ?? '') === nextPath) return 0;
    pl.doc.default_core_path = nextPath;
    pl.doc.default_core_name = choice.core ? coreName : '';
    changed += writer.writeFile(pl.file, serializePlaylist(pl), `Default core for ${pl.name}`, [
      { key: `${pl.name}: default_core_path`, old, new: nextPath || null },
    ]).length;
    return changed;
  }

  const files = [...lib.playlists.values()].map((p) => p.file);
  const fav = favoritesFile(lib);
  if (fs.existsSync(fav)) files.push(fav);
  for (const file of files) {
    const pl = readPlaylist(file);
    const hits = pl.doc.items.filter((i) => i.path === game.path);
    if (hits.length === 0) continue;
    const old = hits[0]!.core_path;
    if (hits.every((i) => i.core_path === corePath && i.core_name === coreName)) continue;
    for (const it of hits) {
      it.core_path = corePath;
      it.core_name = coreName;
    }
    changed += writer.writeFile(file, serializePlaylist(pl), `Core for ${label}`, [
      { key: `${path.basename(file, '.lpl')}: ${label} core_path`, old: old === DETECT ? null : old, new: corePath === DETECT ? null : corePath },
    ]).length;
  }
  return changed;
}

/** What the "Change core" menu shows for a game. */
export function coreMenu(lib: Library, game: GameEntry): CoreMenu {
  const { item, playlist: own } = source(lib, game);
  const named = (p?: string, n?: string) => {
    if (!p || p === DETECT) return undefined;
    const id = coreIdFromPath(p);
    return { id, name: lib.cores.get(id)?.displayName ?? (n && n !== DETECT ? n : prettyCoreId(id)) };
  };
  const compatible = new Set(compatibleCores(lib.cores.values(), game.path, game.system ?? item?.db_name).map((c) => c.id));
  const options: CoreOption[] = [...lib.cores.values()]
    .map((c) => ({ id: c.id, displayName: c.displayName, compatible: compatible.has(c.id), experimental: c.experimental }))
    .sort((a, b) => Number(b.compatible) - Number(a.compatible) || a.displayName.localeCompare(b.displayName));
  return {
    gameCore: named(item?.core_path, item?.core_name),
    playlistDefault: named(own?.doc.default_core_path, own?.doc.default_core_name),
    playlist: own?.name,
    options,
  };
}
