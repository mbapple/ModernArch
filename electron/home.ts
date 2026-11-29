/** Builds the configurable Home rows from the library + frontend config. */
import { DEFAULT_ROW_TITLES } from '../shared/config';
import { sortKey } from '../shared/titleParse';
import type { FrontendConfig, GameEntry, HomeRow, LibrarySnapshot, RowConfig, Tile } from '../shared/types';

const gameTile = (g: GameEntry, row: string): Tile => ({ kind: 'game', key: `${row}:${g.playlist}:${g.path}`, game: g });

export function buildHomeRows(
  snap: LibrarySnapshot,
  cfg: Pick<FrontendConfig, 'rows' | 'hideEmptyRows'>,
  gamesOf: (playlist: string) => GameEntry[],
): HomeRow[] {
  const rows: HomeRow[] = [];
  for (const rc of cfg.rows) {
    const tiles = rowTiles(rc, snap, gamesOf);
    const limited = rc.limit && rc.limit > 0 ? tiles.slice(0, rc.limit) : tiles;
    if (cfg.hideEmptyRows && limited.length === 0) continue;
    rows.push({
      id: rc.id,
      type: rc.type,
      title: rc.title || (rc.type === 'playlist' && rc.playlist) || DEFAULT_ROW_TITLES[rc.type],
      tiles: limited,
    });
  }
  return rows;
}

function rowTiles(rc: RowConfig, snap: LibrarySnapshot, gamesOf: (p: string) => GameEntry[]): Tile[] {
  switch (rc.type) {
    case 'recent':
      return snap.recent.map((g) => gameTile(g, rc.id));
    case 'favorites':
      return snap.favorites.map((g) => gameTile(g, rc.id));
    case 'consoles':
    case 'playlists': {
      const kind = rc.type === 'consoles' ? 'console' : 'playlist';
      return snap.collections
        .filter((c) => c.kind === kind && c.count > 0)
        .sort((a, b) =>
          kind === 'console'
            ? Number(!a.manufacturer) - Number(!b.manufacturer) ||
              (a.manufacturer ?? '').localeCompare(b.manufacturer ?? '') ||
              a.displayName.localeCompare(b.displayName)
            : sortKey(a.displayName).localeCompare(sortKey(b.displayName)),
        )
        .map((c) => ({ kind: 'collection', key: `${rc.id}:${c.name}`, collection: c }));
    }
    case 'playlist':
      return rc.playlist
        ? gamesOf(rc.playlist)
            .sort((a, b) => sortKey(a.title).localeCompare(sortKey(b.title)))
            .map((g) => gameTile(g, rc.id))
        : [];
  }
}
