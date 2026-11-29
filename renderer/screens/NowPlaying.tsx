/**
 * Shown while RetroArch runs. Normally RetroArch is in front and this is never seen; it matters
 * when RetroArch is still starting, or failed to take focus/hangs: B twice force-closes it.
 */
import { useEffect, useRef, useState } from 'react';
import type { GameState } from '../../shared/types';
import { formatPlaytime } from '../../shared/format';
import { useActions } from '../input/useActions';
import { Hints } from '../components/Hints';
import { hideBroken } from '../components/Hero';

const CONFIRM_MS = 1800;

export function NowPlaying({ state, onStop }: { state: GameState; onStop: () => void }) {
  const g = state.game;
  const [now, setNow] = useState(Date.now());
  const [armed, setArmed] = useState(false);
  const armTimer = useRef<number>(undefined);

  // Low-frequency clock: this screen should cost nothing while a game runs.
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, []);

  useActions((a) => {
    if (a !== 'back') return;
    if (armed) {
      window.clearTimeout(armTimer.current);
      setArmed(false);
      onStop();
      return;
    }
    setArmed(true);
    window.clearTimeout(armTimer.current);
    armTimer.current = window.setTimeout(() => setArmed(false), CONFIRM_MS);
  });

  const elapsed = state.startedAt ? Math.max(0, Math.floor((now - state.startedAt) / 1000)) : 0;
  const art = g?.backdrop ?? g?.thumb;

  return (
    <div className="screen now-playing">
      <div className="backdrop" aria-hidden>
        {art && <img src={art} alt="" onError={hideBroken} />}
      </div>
      <div className="np-body">
        {g?.thumb && <img className="np-cover" src={g.thumb} alt="" onError={hideBroken} />}
        <div className="np-info">
          <div className="hero-kicker">Now playing</div>
          <h1 className="hero-title">{g?.title ?? 'Game'}</h1>
          {g?.subtitle && <div className="hero-subtitle">{g.subtitle}</div>}
          <div className="hero-meta">
            {g?.coreName && <span>{g.coreName}</span>}
            <span>{elapsed < 60 ? 'Starting…' : formatPlaytime(elapsed)}</span>
          </div>
          {armed && <div className="np-warning">Press B again to close RetroArch</div>}
        </div>
      </div>
      <Hints hints={[{ glyph: 'B', label: armed ? 'Confirm close' : 'Close RetroArch (press twice)' }]} />
    </div>
  );
}
