import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FrontendConfig, HomeRow, Tile } from '../shared/types';
import { InputManager } from './input/input';
import { InputContext } from './input/useActions';
import { Home } from './screens/Home';
import { resolveTheme, themeToCssVars } from '../shared/theme';

export function App() {
  const [config, setConfig] = useState<FrontendConfig>();
  const [rows, setRows] = useState<HomeRow[]>();
  const [error, setError] = useState<string>();
  const [toast, setToast] = useState<string>();
  const toastTimer = useRef<number>(undefined);

  const input = useMemo(() => (config ? new InputManager(config.keybinds) : null), [config]);
  useEffect(() => {
    if (!input) return;
    input.start();
    return () => input.stop();
  }, [input]);

  // Theme → CSS custom properties on <html>.
  useEffect(() => {
    if (!config) return;
    const vars = themeToCssVars(resolveTheme(config.theme));
    for (const [k, v] of Object.entries(vars)) document.documentElement.style.setProperty(k, v);
  }, [config]);

  useEffect(() => {
    window.modernarch.getConfig().then(setConfig, (e: Error) => setError(e.message));
    window.modernarch.home().then(setRows, (e: Error) => setError(e.message));
  }, []);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(undefined), 2200);
  }, []);

  // Placeholders until later milestones land.
  const onActivate = useCallback(
    (t: Tile) => notify(t.kind === 'game' ? `Launching arrives in M4 — ${t.game.title}` : `Game grid arrives in M3 — ${t.collection.displayName}`),
    [notify],
  );
  const onOptions = useCallback(() => notify('Game options arrive in M5'), [notify]);
  const onFavorite = useCallback(() => notify('Favorites sync arrives in M5'), [notify]);
  const onSettings = useCallback(() => notify('Settings arrive in M6'), [notify]);

  if (error) return <div className="fatal">{error}</div>;
  if (!rows || !input) return <div className="loading">Loading library…</div>;

  return (
    <InputContext.Provider value={input}>
      {rows.length === 0 ? (
        <EmptyLibrary />
      ) : (
        <Home
          rows={rows}
          active
          onActivate={onActivate}
          onOptions={onOptions}
          onFavorite={onFavorite}
          onSettings={onSettings}
          heroArt={resolveTheme(config!.theme).hero.art}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </InputContext.Provider>
  );
}

function EmptyLibrary() {
  const [info, setInfo] = useState<{ root: string; warnings: string[] }>();
  useEffect(() => {
    window.modernarch.snapshot().then((s) => setInfo({ root: s.root, warnings: s.warnings }));
  }, []);
  return (
    <div className="fatal">
      <h1>No games found</h1>
      <p>RetroArch config: {info?.root}</p>
      {info?.warnings.map((w) => <p key={w}>{w}</p>)}
    </div>
  );
}
