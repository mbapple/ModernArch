import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Action, HomeRow, Tile } from '../../shared/types';
import type { ThemeHero } from '../../shared/theme';
import { useActions } from '../input/useActions';
import { Row } from '../components/Row';
import { Clock } from '../components/Clock';
import { Hints, type Hint } from '../components/Hints';
import { Backdrop, HeroArt, HeroInfo, useSlideshow } from '../components/Hero';
import { clampFocus, colOf, initialFocus, moveFocus } from './homeNav';

interface Props {
  rows: HomeRow[];
  active: boolean;
  onActivate: (tile: Tile) => void;
  onOptions: (tile: Tile) => void;
  onFavorite: (tile: Tile) => void;
  onSettings: () => void;
  onSearch: () => void;
  heroArt: ThemeHero['art'];
}

export function Home({ rows, active, onActivate, onOptions, onFavorite, onSettings, onSearch, heroArt }: Props) {
  const [focus, setFocus] = useState(initialFocus);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => setFocus((f) => clampFocus(f, rows)), [rows]);

  const row = rows[focus.row];
  const tile = row?.tiles[colOf(focus, rows)];
  // Screenshot slideshow while a console/playlist is highlighted (paused when Home is inactive).
  const slide = useSlideshow(tile?.kind === 'collection' && active ? tile.collection.slides : undefined);

  useActions((a: Action) => {
    if (a === 'search') return onSearch();
    if (!tile) return a === 'settings' && onSettings();
    switch (a) {
      case 'confirm':
        return onActivate(tile);
      case 'options':
        return onOptions(tile);
      case 'favorite':
        return tile.kind === 'game' && onFavorite(tile);
      case 'settings':
        return onSettings();
      default:
        setFocus((f) => moveFocus(f, rows, a));
    }
  }, active);

  // Keep the focused row at the top of the rows area. Rows above it change height as they lose
  // focus (animated), so re-align on every resize until they settle.
  useLayoutEffect(() => {
    const box = list.current;
    if (!box) return;
    // .rows is position:relative, so offsetTop is already relative to it.
    const align = (smooth: boolean) => {
      const el = box.children[focus.row] as HTMLElement | undefined;
      if (el) box.scrollTo({ top: el.offsetTop, behavior: smooth ? 'smooth' : 'instant' });
    };
    align(true);
    let attached = false;
    const ro = new ResizeObserver(() => (attached ? align(false) : (attached = true)));
    for (const child of box.children) ro.observe(child);
    return () => ro.disconnect();
  }, [focus.row, rows]);

  const hints: Hint[] = [
    { glyph: 'A', label: tile?.kind === 'collection' ? 'Open' : 'Play' },
    ...(tile?.kind === 'game'
      ? [
          { glyph: 'Y', label: tile.game.favorite ? 'Unfavorite' : 'Favorite' } as Hint,
          { glyph: 'X', label: 'Options' } as Hint,
        ]
      : []),
    { glyph: 'View', label: 'Search' },
    { glyph: 'Start', label: 'Settings' },
  ];

  return (
    <div className="screen home">
      <Backdrop subject={tile} slide={slide} />
      <HeroArt subject={tile} mode={heroArt} slide={slide} />
      <header className="hero">{tile && <HeroInfo subject={tile} />}</header>
      <div className="rows" ref={list}>
        {rows.map((r, i) => (
          <Row key={r.id} row={r} col={colOf(focus, rows, i)} focused={i === focus.row} />
        ))}
      </div>
      <Clock />
      <Hints hints={hints} />
    </div>
  );
}
