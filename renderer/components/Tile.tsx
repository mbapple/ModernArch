import { memo, useState } from 'react';
import type { Tile as TileData } from '../../shared/types';
import { GamePlaceholder } from './Hero';

/** Aspect ratios are clamped so extreme images (banners, tall manuals) stay navigable. */
export const MIN_ASPECT = 0.5;
export const MAX_ASPECT = 2.0;
const DEFAULT_GAME_ASPECT = 0.75;
const COLLECTION_ASPECT = 1.6;
/** Collections are drawn shorter than game art so a focused console row doesn't dominate. */
const COLLECTION_HEIGHT = 0.72;

export const clampAspect = (a: number) => Math.max(MIN_ASPECT, Math.min(MAX_ASPECT, a));

/** Session-wide cache so tiles don't jump width when re-mounted. */
const aspectCache = new Map<string, number>();

interface Props {
  tile: TileData;
  focused: boolean;
  /** Tile height in CSS units; width follows the image's aspect ratio. */
  height: string;
}

export const Tile = memo(function Tile({ tile, focused, height }: Props) {
  const [aspect, setAspect] = useState(() => {
    if (tile.kind === 'collection') return COLLECTION_ASPECT;
    const g = tile.game;
    return (g.thumb && (aspectCache.get(g.thumb) ?? g.thumbAspect)) || DEFAULT_GAME_ASPECT;
  });
  const [broken, setBroken] = useState(false);

  const h = tile.kind === 'collection' ? `calc(${height} * ${COLLECTION_HEIGHT})` : height;
  const style = { height: h, width: `calc(${h} * ${clampAspect(aspect)})` };
  const cls = `tile ${tile.kind} ${focused ? 'focused' : ''}`;

  if (tile.kind === 'collection') {
    const c = tile.collection;
    const bg = c.slides[0];
    const mark = c.logo ?? (!broken ? c.icon : undefined);
    return (
      <div className={cls} style={style}>
        <div className={`tile-card collection-card ${bg ? 'has-bg' : ''}`}>
          {bg && <img className="cc-bg" src={bg} alt="" draggable={false} />}
          <div className="cc-mark">
            {mark && (
              <img
                className={c.logo ? 'cc-logo' : 'cc-icon'}
                src={mark}
                alt=""
                draggable={false}
                onError={() => setBroken(true)}
              />
            )}
          </div>
          <div className="cc-text">
            <div className="cc-name">{c.displayName}</div>
            <div className="cc-meta">
              {c.count} {c.count === 1 ? 'game' : 'games'}
            </div>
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
          <img
            className="tile-img"
            src={g.thumb}
            alt={g.title}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setBroken(true)}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (!img.naturalWidth || !img.naturalHeight) return;
              const a = img.naturalWidth / img.naturalHeight;
              aspectCache.set(g.thumb!, a);
              setAspect(a);
            }}
          />
        ) : (
          <GamePlaceholder game={g} />
        )}
        {g.favorite && (
          <div className="tile-badge" aria-label="Favorite">
            ★
          </div>
        )}
      </div>
    </div>
  );
});
