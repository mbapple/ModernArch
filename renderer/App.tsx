import { useCallback, useEffect, useRef, useState } from 'react';
import type { Collection, FrontendConfig, GameEntry, HomeRow, Tile } from '../shared/types';
import { resolveTheme, themeToCssVars } from '../shared/theme';
import { InputManager } from './input/input';
import { InputContext } from './input/useActions';
import { Home } from './screens/Home';
import { Grid } from './screens/Grid';

type Screen = { kind: 'grid'; collection: Collection };

export function App() {
  const [config, setConfig] = useState<FrontendConfig>();
  const [rows, setRows] = useState<HomeRow[]>();
  const [error, setError] = useState<string>();
  const [toast, setToast] = useState<string>();
  const [stack, setStack] = useState<Screen[]>([]);
  const toastTimer = useRef<number>(undefined);

  // One input manager for the app's lifetime: recreating it would forget which buttons are held
  // (e.g. pressing Y to pin saves config, and a new manager would see Y as a fresh press).
  const [input, setInput] = useState<InputManager | null>(null);
  useEffect(() => {
    if (!config || input) return;
    const m = new InputManager(config.keybinds);
    m.start();
    setInput(m);
  }, [config, input]);
  useEffect(() => () => input?.stop(), [input]);
  useEffect(() => {
    if (input && config) input.setBinds(config.keybinds);
  }, [input, config]);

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

  const saveConfig = useCallback(
    async (next: FrontendConfig) => {
      setConfig(next); // optimistic
      try {
        setConfig(await window.modernarch.setConfig(next));
      } catch (e) {
        notify(`Could not save settings: ${(e as Error).message}`);
      }
    },
    [notify],
  );

  const togglePin = useCallback(
    (g: GameEntry) => {
      if (!config) return;
      const list = config.pins[g.playlist] ?? [];
      const pinned = list.includes(g.path);
      const nextList = pinned ? list.filter((p) => p !== g.path) : [...list, g.path];
      const pins = { ...config.pins };
      if (nextList.length) pins[g.playlist] = nextList;
      else delete pins[g.playlist];
      void saveConfig({ ...config, pins });
      notify(pinned ? `Unpinned ${g.title}` : `Pinned ${g.title}`);
    },
    [config, saveConfig, notify],
  );

  const launch = useCallback((g: GameEntry) => notify(`Launching arrives in M4 — ${g.title}`), [notify]);
  const options = useCallback(() => notify('Game options arrive in M5'), [notify]);

  const onActivate = useCallback(
    (t: Tile) => {
      if (t.kind === 'collection') setStack((s) => [...s, { kind: 'grid', collection: t.collection }]);
      else launch(t.game);
    },
    [launch],
  );
  const onFavorite = useCallback(() => notify('Favorites sync arrives in M5'), [notify]);
  const onSettings = useCallback(() => notify('Settings arrive in M6'), [notify]);
  const back = useCallback(() => setStack((s) => s.slice(0, -1)), []);

  if (error) return <div className="fatal">{error}</div>;
  if (!rows || !input || !config) return <div className="loading">Loading library…</div>;

  const heroArt = resolveTheme(config.theme).hero.art;
  const top = stack[stack.length - 1];

  return (
    <InputContext.Provider value={input}>
      {/* Home stays mounted underneath so it keeps its focus position. */}
      <div className="layer" hidden={!!top}>
        {rows.length === 0 ? (
          <EmptyLibrary />
        ) : (
          <Home
            rows={rows}
            active={!top}
            onActivate={onActivate}
            onOptions={options}
            onFavorite={onFavorite}
            onSettings={onSettings}
            heroArt={heroArt}
          />
        )}
      </div>
      {top?.kind === 'grid' && (
        <div className="layer">
          <Grid
            key={top.collection.name}
            collection={top.collection}
            pins={config.pins[top.collection.name] ?? []}
            active
            heroArt={heroArt}
            onBack={back}
            onLaunch={launch}
            onOptions={options}
            onTogglePin={togglePin}
          />
        </div>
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
