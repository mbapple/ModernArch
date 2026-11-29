/** Focus model for the Home screen: one focused row, each row remembers its own column. */
import type { Action, HomeRow } from '../../shared/types';

export interface HomeFocus {
  row: number;
  /** rowId → focused column. */
  cols: Record<string, number>;
}

export const PAGE = 5;

export function initialFocus(): HomeFocus {
  return { row: 0, cols: {} };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Keeps focus valid after rows change (reload, config edit). */
export function clampFocus(f: HomeFocus, rows: HomeRow[]): HomeFocus {
  if (rows.length === 0) return { row: 0, cols: {} };
  const row = clamp(f.row, 0, rows.length - 1);
  const cols: Record<string, number> = {};
  for (const r of rows) cols[r.id] = clamp(f.cols[r.id] ?? 0, 0, Math.max(0, r.tiles.length - 1));
  return { row, cols };
}

export function colOf(f: HomeFocus, rows: HomeRow[], row = f.row): number {
  const r = rows[row];
  return r ? (f.cols[r.id] ?? 0) : 0;
}

/** Returns the new focus, or the same object if the action doesn't move focus. */
export function moveFocus(f: HomeFocus, rows: HomeRow[], a: Action): HomeFocus {
  const r = rows[f.row];
  if (!r) return f;
  const last = r.tiles.length - 1;
  const col = colOf(f, rows);
  const setCol = (c: number) => {
    const next = clamp(c, 0, Math.max(0, last));
    return next === col ? f : { ...f, cols: { ...f.cols, [r.id]: next } };
  };
  switch (a) {
    case 'up':
      return f.row > 0 ? { ...f, row: f.row - 1 } : f;
    case 'down':
      return f.row < rows.length - 1 ? { ...f, row: f.row + 1 } : f;
    case 'left':
      return setCol(col - 1);
    case 'right':
      return setCol(col + 1);
    case 'pagePrev':
      return setCol(col - PAGE);
    case 'pageNext':
      return setCol(col + PAGE);
    case 'jumpPrev':
      return setCol(0);
    case 'jumpNext':
      return setCol(last);
    default:
      return f;
  }
}
