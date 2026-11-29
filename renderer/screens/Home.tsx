import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Action, HomeRow, Tile } from '../../shared/types';
import { useActions } from '../input/useActions';
import { Row } from '../components/Row';
import { Hints, type Hint } from '../components/Hints';
import { clampFocus, colOf, initialFocus, moveFocus } from './homeNav';

interface Props {
  rows: HomeRow[];
  active: boolean;
  onActivate: (tile: Tile) => void;
  onOptions: (tile: Tile) => void;
  onFavorite: (tile: Tile) => void;
  onSettings: () => void;
}

export function Home({ rows, active, onActivate, onOptions, onFavorite, onSettings }: Props) {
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

  // Keep the focused row at the top of the rows area.
  useLayoutEffect(() => {
    const el = list.current?.children[focus.row] as HTMLElement | undefined;
    if (el && list.current) list.current.scrollTo({ top: el.offsetTop - list.current.offsetTop, behavior: 'smooth' });
  }, [focus.row]);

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
      {g.coreName && <div className="hero-meta">{g.coreName}</div>}
    </>
  );
}
