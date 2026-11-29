/** Focused-item presentation shared by Home and the collection grid. */
import type { Collection, GameEntry } from '../../shared/types';
import type { ThemeHero } from '../../shared/theme';
import { formatLastPlayed, formatPlaytime } from '../../shared/format';

export type HeroSubject = { kind: 'game'; game: GameEntry } | { kind: 'collection'; collection: Collection } | undefined;

export function Backdrop({ subject }: { subject: HeroSubject }) {
  const src =
    subject?.kind === 'game' ? (subject.game.backdrop ?? subject.game.thumb) : subject?.collection.icon;
  return (
    <div className="backdrop" aria-hidden>
      {src && <img key={src} src={src} alt="" onError={hideBroken} />}
    </div>
  );
}

/** Large, sharp artwork of the focused game on the right of the hero area. */
export function HeroArt({ subject, mode }: { subject: HeroSubject; mode: ThemeHero['art'] }) {
  if (subject?.kind !== 'game' || mode === 'none') return null;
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
