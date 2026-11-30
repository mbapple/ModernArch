/**
 * Pure layout + navigation model for the collection grid.
 *
 * Games are split into a Pinned section (frontend-only pins, in pin order) and an All Games
 * section (A–Z, pinned games excluded). Each section is chunked into visual rows of `cols` items.
 * Focus is tracked by game path, so it survives re-layout (column count changes, pin toggles).
 */
import { sortKey } from './titleParse';
import type { GameEntry } from './types';

export type GridRow =
  | { kind: 'header'; key: string; section: 'pinned' | 'all'; title: string; count: number }
  | { kind: 'items'; key: string; section: 'pinned' | 'all'; items: GameEntry[] };

export interface GridModel {
  rows: GridRow[];
  /** path → [row index, column] */
  index: Map<string, [number, number]>;
  /** Item rows only, in order (row indices into `rows`). */
  itemRows: number[];
  first?: string;
}

export function letterOf(title: string): string {
  const c = sortKey(title).charAt(0).toUpperCase();
  return c >= 'A' && c <= 'Z' ? c : '#';
}

export function sortGames(games: GameEntry[]): GameEntry[] {
  return [...games].sort((a, b) => sortKey(a.title).localeCompare(sortKey(b.title)) || a.label.localeCompare(b.label));
}

/** `keepOrder`: show games in the given order (search relevance) instead of A–Z. */
export function buildGridModel(games: GameEntry[], pins: string[], cols: number, keepOrder = false): GridModel {
  const c = Math.max(1, cols);
  const byPath = new Map(games.map((g) => [g.path, g]));
  const pinned = pins.map((p) => byPath.get(p)).filter((g): g is GameEntry => !!g);
  const pinnedSet = new Set(pinned.map((g) => g.path));
  const unpinned = games.filter((g) => !pinnedSet.has(g.path));
  const rest = keepOrder ? unpinned : sortGames(unpinned);

  const rows: GridRow[] = [];
  const pushSection = (section: 'pinned' | 'all', title: string, list: GameEntry[]) => {
    if (list.length === 0) return;
    rows.push({ kind: 'header', key: `h-${section}`, section, title, count: list.length });
    for (let i = 0; i < list.length; i += c) {
      rows.push({ kind: 'items', key: `${section}-${i}`, section, items: list.slice(i, i + c) });
    }
  };
  pushSection('pinned', 'Pinned', pinned);
  // Only label the main section when there is a pinned section above it.
  pushSection('all', pinned.length ? 'All Games' : '', rest);

  const index = new Map<string, [number, number]>();
  const itemRows: number[] = [];
  rows.forEach((r, ri) => {
    if (r.kind !== 'items') return;
    itemRows.push(ri);
    r.items.forEach((g, ci) => index.set(g.path, [ri, ci]));
  });
  const firstRow = rows[itemRows[0] ?? -1];
  return { rows, index, itemRows, first: firstRow?.kind === 'items' ? firstRow.items[0]?.path : undefined };
}

function itemsAt(m: GridModel, itemRowPos: number): GameEntry[] {
  const r = m.rows[m.itemRows[itemRowPos] ?? -1];
  return r?.kind === 'items' ? r.items : [];
}

export type GridMove = 'up' | 'down' | 'left' | 'right' | 'pageUp' | 'pageDown' | 'letterPrev' | 'letterNext' | 'home' | 'end';

/** Returns the path of the newly focused game (or the same path when it can't move). */
export function moveGrid(m: GridModel, focused: string | undefined, move: GridMove, pageRows = 3): string | undefined {
  const pos = focused ? m.index.get(focused) : undefined;
  if (!pos || !focused) return m.first;
  const [ri, ci] = pos;
  const irp = m.itemRows.indexOf(ri);
  const lastIrp = m.itemRows.length - 1;
  const goRow = (target: number, col: number) => {
    const t = Math.max(0, Math.min(lastIrp, target));
    const items = itemsAt(m, t);
    return items[Math.min(col, items.length - 1)]?.path ?? focused;
  };
  switch (move) {
    case 'up':
      return goRow(irp - 1, ci);
    case 'down':
      return goRow(irp + 1, ci);
    case 'pageUp':
      return goRow(irp - pageRows, ci);
    case 'pageDown':
      return goRow(irp + pageRows, ci);
    case 'left': {
      if (ci > 0) return itemsAt(m, irp)[ci - 1]!.path;
      if (irp === 0) return focused;
      const prev = itemsAt(m, irp - 1);
      return prev[prev.length - 1]!.path;
    }
    case 'right': {
      const items = itemsAt(m, irp);
      if (ci < items.length - 1) return items[ci + 1]!.path;
      return irp < lastIrp ? itemsAt(m, irp + 1)[0]!.path : focused;
    }
    case 'home':
      return m.first;
    case 'end': {
      const items = itemsAt(m, lastIrp);
      return items[items.length - 1]?.path ?? focused;
    }
    case 'letterPrev':
    case 'letterNext':
      return jumpLetter(m, focused, move === 'letterNext' ? 1 : -1);
  }
}

/** Flat order of all items as displayed. */
export function flatOrder(m: GridModel): GameEntry[] {
  const out: GameEntry[] = [];
  for (const ri of m.itemRows) {
    const r = m.rows[ri];
    if (r?.kind === 'items') out.push(...r.items);
  }
  return out;
}

/**
 * Next/previous letter group within the All Games section. From the pinned section, "next" goes
 * to the first game of All Games. Going back from mid-letter lands on that letter's first game.
 */
function jumpLetter(m: GridModel, focused: string, dir: 1 | -1): string {
  const all = flatOrder(m);
  const i = all.findIndex((g) => g.path === focused);
  const pinnedCount = m.rows.reduce((n, r) => n + (r.kind === 'items' && r.section === 'pinned' ? r.items.length : 0), 0);
  if (i < pinnedCount) {
    return dir === 1 ? (all[pinnedCount]?.path ?? focused) : (all[0]?.path ?? focused);
  }
  const cur = letterOf(all[i]!.title);
  if (dir === 1) {
    for (let j = i + 1; j < all.length; j++) if (letterOf(all[j]!.title) !== cur) return all[j]!.path;
    return focused;
  }
  // Start of the current letter group.
  let start = i;
  while (start > pinnedCount && letterOf(all[start - 1]!.title) === cur) start--;
  if (start < i) return all[start]!.path;
  if (start === pinnedCount) return focused;
  const prevLetter = letterOf(all[start - 1]!.title);
  let k = start - 1;
  while (k > pinnedCount && letterOf(all[k - 1]!.title) === prevLetter) k--;
  return all[k]!.path;
}

/** Median aspect ratio of known thumbnails, clamped; `fallback` when none are known. */
export function medianAspect(games: GameEntry[], fallback = 0.75, min = 0.5, max = 2): number {
  const a = games.map((g) => g.thumbAspect).filter((v): v is number => !!v && Number.isFinite(v)).sort((x, y) => x - y);
  if (a.length === 0) return fallback;
  const mid = a.length >> 1;
  const med = a.length % 2 ? a[mid]! : (a[mid - 1]! + a[mid]!) / 2;
  return Math.max(min, Math.min(max, med));
}

/** How many cells of `cellWidth` fit in `width` with `gap` between them. */
export function columnsFor(width: number, cellWidth: number, gap: number): number {
  if (cellWidth <= 0) return 1;
  return Math.max(1, Math.floor((width + gap) / (cellWidth + gap)));
}
