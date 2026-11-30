/** Focused-item presentation shared by Home and the collection grid. */
import { useEffect, useState } from 'react';
import type { Collection, GameEntry } from '../../shared/types';
import type { ThemeHero } from '../../shared/theme';
import { formatLastPlayed, formatPlaytime } from '../../shared/format';

export type HeroSubject = { kind: 'game'; game: GameEntry } | { kind: 'collection'; collection: Collection } | undefined;

/** Cycles through `slides` while mounted; restarts when the list changes. */
export function useSlideshow(slides: string[] | undefined, intervalMs = 5000): string | undefined {
  const [i, setI] = useState(0);
  const key = slides?.join('|') ?? '';
  useEffect(() => {
    setI(0);
    if (!slides || slides.length < 2) return;
    const t = window.setInterval(() => setI((n) => (n + 1) % slides.length), intervalMs);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, intervalMs]);
  // Preload the next slide so the crossfade never shows a half-loaded image.
  useEffect(() => {
    if (slides && slides.length > 1) new Image().src = slides[(i + 1) % slides.length]!;
  }, [i, slides]);
  return slides?.[i % Math.max(1, slides.length)];
}

/** Image that crossfades from the previous src to the new one. */
export function CrossfadeImg({ src, className }: { src?: string; className?: string }) {
  const [layers, setLayers] = useState<string[]>(src ? [src] : []);
  useEffect(() => {
    if (!src) return setLayers([]);
    setLayers((l) => (l[l.length - 1] === src ? l : [...l.slice(-1), src]));
    const t = window.setTimeout(() => setLayers((l) => l.slice(-1)), 900);
    return () => window.clearTimeout(t);
  }, [src]);
  return (
    <>
      {layers.map((s, i) => (
        <img key={s} src={s} alt="" className={`${className ?? ''} ${i === layers.length - 1 ? 'xf-in' : 'xf-out'}`} onError={hideBroken} />
      ))}
    </>
  );
}

export function Backdrop({ subject, slide }: { subject: HeroSubject; slide?: string }) {
  const src = subject?.kind === 'game' ? (subject.game.backdrop ?? subject.game.thumb) : (slide ?? subject?.collection.icon);
  return (
    <div className="backdrop" aria-hidden>
      {subject?.kind === 'collection' ? <CrossfadeImg src={src} /> : src && <img key={src} src={src} alt="" onError={hideBroken} />}
    </div>
  );
}

/** Large, sharp artwork of the focused game (or a console/playlist slideshow) on the right of the hero. */
export function HeroArt({ subject, mode, slide }: { subject: HeroSubject; mode: ThemeHero['art']; slide?: string }) {
  if (mode === 'none') return null;
  if (subject?.kind === 'collection') {
    if (!slide) return null;
    return (
      <div className="hero-art wide slideshow" aria-hidden>
        <CrossfadeImg src={slide} className="slide" />
      </div>
    );
  }
  if (subject?.kind !== 'game') return null;
  const g = subject.game;
  const wide = mode === 'snap' && !!g.backdrop;
  const src = wide ? g.backdrop : g.thumb;
  if (!src) return null;
  return (
    <div className={`hero-art ${wide ? 'wide' : 'cover'}`} aria-hidden>
      <img key={src} src={src} alt="" onError={hideBroken} />
    </div>
  );
}

export function GameMeta({ game }: { game: GameEntry }) {
  const parts = [
    game.stats && game.stats.seconds > 0 ? `${formatPlaytime(game.stats.seconds)} played` : undefined,
    formatLastPlayed(game.stats?.lastPlayed),
    game.coreName,
  ].filter((s): s is string => !!s);
  return (
    <div className="hero-meta">
      {parts.map((s) => (
        <span key={s}>{s}</span>
      ))}
    </div>
  );
}

export function HeroInfo({ subject, kicker }: { subject: NonNullable<HeroSubject>; kicker?: string }) {
  if (subject.kind === 'collection') {
    const c = subject.collection;
    return (
      <>
        <div className="hero-kicker">{kicker ?? (c.kind === 'console' ? (c.manufacturer ?? 'Console') : 'Playlist')}</div>
        <h1 className="hero-title">{c.displayName}</h1>
        <div className="hero-meta">
          <span>
            {c.count} {c.count === 1 ? 'game' : 'games'}
          </span>
          {c.defaultCoreName && <span>{c.defaultCoreName}</span>}
        </div>
      </>
    );
  }
  const g = subject.game;
  return (
    <>
      <div className="hero-kicker">{kicker ?? g.systemDisplay ?? g.playlist}</div>
      <h1 className="hero-title">{g.title}</h1>
      {g.subtitle && <div className="hero-subtitle">{g.subtitle}</div>}
      <GameMeta game={g} />
    </>
  );
}

/** Missing/corrupt art should vanish, not show a broken-image icon. */
export function hideBroken(e: React.SyntheticEvent<HTMLImageElement>): void {
  e.currentTarget.style.display = 'none';
}

/** Stand-in art for games without a thumbnail: console icon + title, so the tile still reads as a game. */
export function GamePlaceholder({ game }: { game: GameEntry }) {
  const [iconOk, setIconOk] = useState(true);
  return (
    <div className="tile-placeholder">
      <div className="ph-icon">
        {game.systemIcon && iconOk ? <img src={game.systemIcon} alt="" onError={() => setIconOk(false)} /> : <PadIcon />}
      </div>
      <div className="ph-title">{game.title}</div>
      {game.systemDisplay && <div className="ph-system">{game.systemDisplay}</div>}
    </div>
  );
}

function PadIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M7 8h10a5 5 0 0 1 4.9 6l-.6 3a2.6 2.6 0 0 1-4.5 1.2L14.5 16h-5l-2.3 2.2A2.6 2.6 0 0 1 2.7 17l-.6-3A5 5 0 0 1 7 8zm0 2.5v1.5H5.5v1.5H7V15h1.5v-1.5H10V12H8.5v-1.5H7zm9.5 1a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm2 2a1 1 0 1 0 0 2 1 1 0 0 0 0-2z" />
    </svg>
  );
}
