import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Action, HomeRow, Tile } from '../../shared/types';
import type { ThemeHero } from '../../shared/theme';
import { useActions } from '../input/useActions';
import { Row } from '../components/Row';
import { Hints, type Hint } from '../components/Hints';
import { formatLastPlayed, formatPlaytime } from '../../shared/format';
import { clampFocus, colOf, initialFocus, moveFocus } from './homeNav';

interface Props {
  rows: HomeRow[];
  active: boolean;
  onActivate: (tile: Tile) => void;
  onOptions: (tile: Tile) => void;
  onFavorite: (tile: Tile) => void;
  onSettings: () => void;
  heroArt: ThemeHero['art'];
}

export function Home({ rows, active, onActivate, onOptions, onFavorite, onSettings, heroArt }: Props) {
  const [focus, setFocus] = useState(initialFocus);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => setFocus((f) => clampFocus(f, rows)), [rows]);

  const row = rows[focus.row];
  const tile = row?.tiles[colOf(focus, rows)];

  useActions((a: Action) => {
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
    { glyph: 'Start', label: 'Settings' },
  ];

  return (
    <div className="screen home">
      <Backdrop tile={tile} />
      <HeroArt tile={tile} mode={heroArt} />
      <header className="hero">{tile && <HeroInfo tile={tile} />}</header>
      <div className="rows" ref={list}>
        {rows.map((r, i) => (
          <Row key={r.id} row={r} col={colOf(focus, rows, i)} focused={i === focus.row} />
        ))}
      </div>
      <Hints hints={hints} />
    </div>
  );
}

function Backdrop({ tile }: { tile?: Tile }) {
  const src = tile?.kind === 'game' ? (tile.game.backdrop ?? tile.game.thumb) : tile?.collection.icon;
  return (
    <div className="backdrop" aria-hidden>
      {src && <img key={src} src={src} alt="" />}
    </div>
  );
}

/** Large, sharp artwork of the focused game on the right of the hero area. */
function HeroArt({ tile, mode }: { tile?: Tile; mode: ThemeHero['art'] }) {
  if (tile?.kind !== 'game' || mode === 'none') return null;
  const g = tile.game;
  const wide = mode === 'snap' && !!g.backdrop;
  const src = wide ? g.backdrop : g.thumb;
  if (!src) return null;
  return (
    <div className={`hero-art ${wide ? 'wide' : 'cover'}`} aria-hidden>
      <img key={src} src={src} alt="" />
    </div>
  );
}

function HeroInfo({ tile }: { tile: Tile }) {
  if (tile.kind === 'collection') {
    const c = tile.collection;
    return (
      <>
        <div className="hero-kicker">{c.kind === 'console' ? (c.manufacturer ?? 'Console') : 'Playlist'}</div>
        <h1 className="hero-title">{c.displayName}</h1>
        <div className="hero-meta">
          {c.count} {c.count === 1 ? 'game' : 'games'}
          {c.defaultCoreName ? ` · ${c.defaultCoreName}` : ''}
        </div>
      </>
    );
  }
  const g = tile.game;
  return (
    <>
      <div className="hero-kicker">{g.systemDisplay ?? g.playlist}</div>
      <h1 className="hero-title">{g.title}</h1>
      {g.subtitle && <div className="hero-subtitle">{g.subtitle}</div>}
      <div className="hero-meta">
        {[
          g.stats && g.stats.seconds > 0 ? `${formatPlaytime(g.stats.seconds)} played` : undefined,
          formatLastPlayed(g.stats?.lastPlayed),
          g.coreName,
        ]
          .filter(Boolean)
          .map((s) => (
            <span key={s}>{s}</span>
          ))}
      </div>
    </>
  );
}
