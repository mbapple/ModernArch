import { memo, useState } from 'react';
import type { Tile as TileData } from '../../shared/types';
import { GamePlaceholder } from './Hero';

/** Aspect ratios are clamped so extreme images (banners, tall manuals) stay navigable. */
export const MIN_ASPECT = 0.5;
export const MAX_ASPECT = 2.0;
const DEFAULT_GAME_ASPECT = 0.75;
const COLLECTION_ASPECT = 1.3;
/** Collections are drawn shorter than game art so a focused console row doesn't dominate. */
const COLLECTION_HEIGHT = 0.75;

export const clampAspect = (a: number) => Math.max(MIN_ASPECT, Math.min(MAX_ASPECT, a));

/** Session-wide cache so tiles don't jump width when re-mounted. */
const aspectCache = new Map<string, number>();

interface Props {
  tile: TileData;
  focused: boolean;
  /** Tile height in CSS units; width follows the image's aspect ratio. */
  height: string;
}

function GameImage({ src, alt, onAspect, onError }: { src: string; alt: string; onAspect: (a: number) => void; onError: () => void }) {
  return (
    <img
      className="tile-img"
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={onError}
      onLoad={(e) => {
        const img = e.currentTarget;
        if (img.naturalWidth && img.naturalHeight) onAspect(img.naturalWidth / img.naturalHeight);
      }}
    />
  );
}

export const Tile = memo(function Tile({ tile, focused, height }: Props) {
  const [aspect, setAspect] = useState(() => {
    if (tile.kind === 'collection') return COLLECTION_ASPECT;
    return (tile.game.thumb && aspectCache.get(tile.game.thumb)) || DEFAULT_GAME_ASPECT;
  });
  const [broken, setBroken] = useState(false);

  const h = tile.kind === 'collection' ? `calc(${height} * ${COLLECTION_HEIGHT})` : height;
  const style = { height: h, width: `calc(${h} * ${clampAspect(aspect)})` };
  const cls = `tile ${tile.kind} ${focused ? 'focused' : ''}`;

  if (tile.kind === 'collection') {
    const c = tile.collection;
    return (
      <div className={cls} style={style}>
        <div className={`tile-card collection-card ${c.slides[0] ? 'has-bg' : ''}`}>
          {c.slides[0] && <img className="collection-bg" src={c.slides[0]} alt="" draggable={false} />}
          {c.logo ? (
            <img className="collection-logo" src={c.logo} alt="" draggable={false} />
          ) : c.icon && !broken ? (
            /* system icon */
            <img className="collection-icon" src={c.icon} alt="" draggable={false} onError={() => setBroken(true)} />
          ) : (
            <div className="collection-glyph">{c.displayName.slice(0, 1)}</div>
          )}
          <div className="collection-name">{c.displayName}</div>
          <div className="collection-meta">
            {c.manufacturer ? `${c.manufacturer} · ` : ''}
            {c.count} {c.count === 1 ? 'game' : 'games'}
          </div>
        </div>
      </div>
    );
  }

  const g = tile.game;
  return (
    <div className={cls} style={style}>
      <div className="tile-card">
        {g.thumb && !broken ? (
          <GameImage
            src={g.thumb}
            alt={g.title}
            onAspect={(a) => {
              aspectCache.set(g.thumb!, a);
              setAspect(a);
            }}
            onError={() => setBroken(true)}
          />
        ) : (
          <GamePlaceholder game={g} />
        )}
        {g.favorite && <div className="tile-badge" aria-label="Favorite">★</div>}
      </div>
      <div className="tile-caption">
        <div className="tile-title">{g.title}</div>
        {g.subtitle && <div className="tile-subtitle">{g.subtitle}</div>}
      </div>
    </div>
  );
});
