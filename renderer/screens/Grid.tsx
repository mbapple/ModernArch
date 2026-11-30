/**
 * Collection screen: every game of a console/playlist in a grid, with a frontend-only Pinned
 * section on top. Cells share one aspect ratio — the median of this collection's thumbnails — so
 * DS, Game Boy and wide-box systems each get sensible cells; each image is contained (never
 * cropped or stretched) over a blurred copy of itself. Only visible rows are rendered.
 */
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Action, Collection, GameEntry } from '../../shared/types';
import type { ThemeHero } from '../../shared/theme';
import { buildGridModel, columnsFor, letterOf, medianAspect, moveGrid, type GridMove, type GridRow } from '../../shared/gridModel';
import { useActions } from '../input/useActions';
import { Backdrop, GameMeta, GamePlaceholder, HeroArt } from '../components/Hero';
import { Hints, type Hint } from '../components/Hints';
import { Clock } from '../components/Clock';

interface Props {
  collection: Collection;
  /** Search results: show these instead of loading the collection. */
  preset?: GameEntry[];
  pins: string[];
  /** Bumped when RetroArch data changed (e.g. after a game); triggers a refetch. */
  libraryVersion: number;
  active: boolean;
  heroArt: ThemeHero['art'];
  /** From the resolved theme (rem / unitless); passed in so layout never lags a theme change. */
  cellHeightRem: number;
  focusScale: number;
  onBack: () => void;
  onLaunch: (g: GameEntry) => void;
  onOptions: (g: GameEntry) => void;
  onTogglePin: (g: GameEntry) => void;
  onSettings: () => void;
  onSearch: () => void;
}

const ACTION_MOVES: Partial<Record<Action, GridMove>> = {
  up: 'up',
  down: 'down',
  left: 'left',
  right: 'right',
  pagePrev: 'pageUp',
  pageNext: 'pageDown',
  jumpPrev: 'letterPrev',
  jumpNext: 'letterNext',
};

/** Sizes in rem; converted with the live root font size. */
const GAP_REM = 1.2;
const CAPTION_REM = 2.4;
const HEADER_REM = 3.2;
/** Extra room above the top row beyond the focus scale-up: ring + glow. */
const FOCUS_MARGIN_REM = 1.2;
const PAD_X_REM = 4;

function remPx(): number {
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 20;
}

export function Grid({ collection, preset, pins, libraryVersion, active, heroArt, cellHeightRem, focusScale, onBack, onLaunch, onOptions, onTogglePin, onSettings, onSearch }: Props) {
  const [games, setGames] = useState<GameEntry[]>();
  const [focused, setFocused] = useState<string>();
  const [letter, setLetter] = useState<string>();
  const letterTimer = useRef<number>(undefined);
  const body = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1600, h: 600, rem: 20 });

  useEffect(() => {
    if (preset) return setGames(preset);
    let alive = true;
    window.modernarch.games(collection.name).then((g) => alive && setGames(g));
    return () => {
      alive = false;
    };
  }, [collection.name, libraryVersion, preset]);

  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight, rem: remPx() });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [games !== undefined]);

  const aspect = useMemo(() => medianAspect(games ?? []), [games]);
  const cellH = cellHeightRem * size.rem;
  // Space above the top visible row so a focused cell can scale up (it grows upward from its
  // bottom edge) without being clipped by the hero. Follows the theme's emphasis setting.
  const topInset = cellH * Math.max(0, focusScale - 1) + FOCUS_MARGIN_REM * size.rem;
  const cellW = cellH * aspect;
  const gap = GAP_REM * size.rem;
  const cols = columnsFor(size.w - 2 * PAD_X_REM * size.rem, cellW, gap);
  const model = useMemo(() => buildGridModel(games ?? [], pins, cols, !!preset), [games, pins, cols, preset]);

  // Row geometry for virtualization.
  const geometry = useMemo(() => {
    // Row pitch grows with the emphasis setting so a focused cell never covers the captions above.
    const itemH = cellH + CAPTION_REM * size.rem + gap + cellH * Math.max(0, focusScale - 1);
    const headerH = HEADER_REM * size.rem;
    const tops: number[] = [];
    let y = topInset;
    for (const r of model.rows) {
      tops.push(y);
      y += r.kind === 'header' ? (r.title ? headerH : 0) : itemH;
    }
    return { tops, total: y, itemH };
  }, [model, cellH, gap, size.rem, topInset, focusScale]);

  // Default focus: first game; keep focus valid when the model changes.
  useEffect(() => {
    if (!games) return;
    setFocused((f) => (f && model.index.has(f) ? f : model.first));
  }, [model, games]);

  const pos = focused ? model.index.get(focused) : undefined;
  const focusedGame = pos ? (model.rows[pos[0]] as Extract<GridRow, { kind: 'items' }>).items[pos[1]] : undefined;

  // Scroll on whole-row boundaries: keep one full row of context above the focused row (its
  // section header too, when the focused row is a section's first).
  const scroll = useMemo(() => {
    if (!pos) return 0;
    const ri = pos[0];
    let anchor = ri;
    if (ri > 0 && model.rows[ri - 1]?.kind === 'header') anchor = ri - 1;
    if (anchor > 0) anchor -= 1;
    if (anchor > 0 && model.rows[anchor]?.kind === 'items' && model.rows[anchor - 1]?.kind === 'header') anchor -= 1;
    const max = Math.max(0, geometry.total - size.h + gap);
    // Subtract the inset so whichever row lands at the top still has room to scale up.
    let target = (geometry.tops[anchor] ?? 0) - topInset;
    // But the focused row itself must be fully on screen (large cells / high emphasis).
    const rowBottom = (geometry.tops[ri] ?? 0) + geometry.itemH;
    if (rowBottom - target > size.h) target = rowBottom - size.h;
    return Math.max(0, Math.min(max, target));
  }, [pos?.[0], model, geometry, size.h, topInset, gap]);

  const pageRows = Math.max(1, Math.floor(size.h / geometry.itemH) - 1);

  useActions((a) => {
    if (a === 'back') return onBack();
    if (a === 'settings') return onSettings();
    if (a === 'search') return onSearch();
    if (!focusedGame) return;
    if (a === 'confirm') return onLaunch(focusedGame);
    if (a === 'options') return onOptions(focusedGame);
    if (a === 'favorite') return onTogglePin(focusedGame);
    const move = ACTION_MOVES[a];
    if (!move) return;
    const next = moveGrid(model, focused, move, pageRows);
    if (next && next !== focused) {
      setFocused(next);
      if (move === 'letterPrev' || move === 'letterNext') {
        const g = model.index.get(next);
        const row = g && model.rows[g[0]];
        const game = row?.kind === 'items' ? row.items[g![1]] : undefined;
        if (game) {
          setLetter(row?.kind === 'items' && row.section === 'pinned' ? '★' : letterOf(game.title));
          window.clearTimeout(letterTimer.current);
          letterTimer.current = window.setTimeout(() => setLetter(undefined), 700);
        }
      }
    }
  }, active);

  // Virtual window: rows intersecting [scroll - 1 screen, scroll + 2 screens].
  const visible: number[] = [];
  for (let i = 0; i < model.rows.length; i++) {
    const top = geometry.tops[i]!;
    if (top + geometry.itemH >= scroll - size.h && top <= scroll + size.h * 2) visible.push(i);
  }

  const pinned = focusedGame ? pins.includes(focusedGame.path) : false;
  const hints: Hint[] = [
    { glyph: 'A', label: 'Play' },
    { glyph: 'Y', label: pinned ? 'Unpin' : 'Pin' },
    { glyph: 'X', label: 'Options' },
    preset ? { glyph: 'View', label: 'Edit search' } : { glyph: 'LT', label: 'Letter' },
    { glyph: 'B', label: 'Back' },
  ];

  const subject = focusedGame ? ({ kind: 'game', game: focusedGame } as const) : undefined;

  return (
    <div className="screen grid-screen">
      <Backdrop subject={subject} />
      <HeroArt subject={subject} mode={heroArt} />
      <header className="hero grid-hero">
        <div className="hero-kicker">
          {[collection.manufacturer, collection.displayName].filter(Boolean).join(' · ')}
          <span className="grid-count">
            {games ? `${games.length} ${games.length === 1 ? 'game' : 'games'}` : ''}
          </span>
        </div>
        {focusedGame ? (
          <>
            <h1 className="hero-title">{focusedGame.title}</h1>
            {focusedGame.subtitle && <div className="hero-subtitle">{focusedGame.subtitle}</div>}
            <GameMeta game={focusedGame} />
          </>
        ) : (
          <h1 className="hero-title">{games ? 'No games' : 'Loading…'}</h1>
        )}
      </header>
      <div className="grid-body" ref={body}>
        <div
          className="grid-content"
          style={{ height: geometry.total, transform: `translateY(${-scroll}px)` }}
        >
          {visible.map((i) => {
            const r = model.rows[i]!;
            const top = geometry.tops[i]!;
            if (r.kind === 'header') {
              return r.title ? (
                <h2 key={r.key} className="grid-section" style={{ top }}>
                  {r.section === 'pinned' ? '★ ' : ''}
                  {r.title}
                  <span className="row-count">{r.count}</span>
                </h2>
              ) : null;
            }
            return (
              <div key={r.key} className="grid-row" style={{ top, gap }}>
                {r.items.map((g) => (
                  <GridCell
                    key={g.path}
                    game={g}
                    focused={g.path === focused}
                    pinned={r.section === 'pinned'}
                    width={cellW}
                    height={cellH}
                    cellAspect={aspect}
                  />
                ))}
              </div>
            );
          })}
        </div>
        {letter && <div className="letter-overlay">{letter}</div>}
      </div>
      <Clock />
      <Hints hints={hints} />
    </div>
  );
}

const GridCell = memo(function GridCell({
  game,
  focused,
  pinned,
  width,
  height,
  cellAspect,
}: {
  game: GameEntry;
  focused: boolean;
  pinned: boolean;
  width: number;
  height: number;
  cellAspect: number;
}) {
  const [broken, setBroken] = useState(false);
  const showImg = game.thumb && !broken;
  // Fill letterbox bars with a blurred copy only when the art's shape differs noticeably.
  const fill = showImg && game.thumbAspect !== undefined && Math.abs(game.thumbAspect / cellAspect - 1) > 0.08;
  return (
    <div className={`grid-cell ${focused ? 'focused' : ''}`} style={{ width }}>
      <div
        className={`tile-card ${fill ? 'with-fill' : ''}`}
        style={{ height, ...(fill ? ({ '--img': `url("${game.thumb}")` } as CSSProperties) : {}) }}
      >
        {showImg ? (
          <img
            className="tile-img"
            src={game.thumb}
            alt={game.title}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setBroken(true)}
          />
        ) : (
          <GamePlaceholder game={game} />
        )}
        {(pinned || game.favorite) && (
          <div className="tile-badge">
            {pinned && <PinIcon />}
            {game.favorite && <span>★</span>}
          </div>
        )}
      </div>
      <div className="grid-caption">
        <div className="tile-title">{game.title}</div>
        {focused && game.subtitle && <div className="tile-subtitle">{game.subtitle}</div>}
      </div>
    </div>
  );
});

function PinIcon() {
  return (
    <svg className="pin-badge" viewBox="0 0 24 24" aria-label="Pinned">
      <path d="M14.5 2.5l7 7-2.1.7-3.6 3.6.4 4.6-1.5 1.5-4-4-5.2 5.2H4.4v-1.1l5.2-5.2-4-4 1.5-1.5 4.6.4 3.6-3.6.7-2.1z" />
    </svg>
  );
}
