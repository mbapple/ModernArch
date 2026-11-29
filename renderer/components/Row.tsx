import { memo, useLayoutEffect, useRef } from 'react';
import type { HomeRow } from '../../shared/types';
import { Tile } from './Tile';

interface Props {
  row: HomeRow;
  col: number;
  focused: boolean;
}

/**
 * A horizontal strip. The focused tile is kept at the left edge (console-style), re-aligned
 * whenever tile widths change because an image finished loading and revealed its aspect ratio.
 */
export const Row = memo(function Row({ row, col, focused }: Props) {
  const strip = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = strip.current;
    if (!el) return;
    const align = (smooth: boolean) => {
      const tile = el.children[col] as HTMLElement | undefined;
      if (!tile) return;
      const first = el.children[0] as HTMLElement;
      el.scrollTo({ left: tile.offsetLeft - first.offsetLeft, behavior: smooth ? 'smooth' : 'instant' });
    };
    align(true);
    // Observers fire once on attach; skip that so the smooth scroll above isn't cut short.
    let attached = false;
    const ro = new ResizeObserver(() => (attached ? align(false) : (attached = true)));
    for (const child of el.children) ro.observe(child);
    return () => ro.disconnect();
  }, [col, row.tiles]);

  return (
    <section className={`row ${focused ? 'focused' : ''}`}>
      <h2 className="row-title">
        {row.title}
        <span className="row-count">{row.tiles.length}</span>
      </h2>
      <div className="row-strip" ref={strip}>
        {row.tiles.map((t, i) => (
          <Tile key={t.key} tile={t} focused={focused && i === col} height={focused ? 'var(--tile-h-focused)' : 'var(--tile-h)'} />
        ))}
      </div>
    </section>
  );
});
