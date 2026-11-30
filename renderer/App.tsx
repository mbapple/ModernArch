import { useCallback, useEffect, useRef, useState } from 'react';
import type { Collection, FrontendConfig, GameEntry, GameState, HomeRow, Tile } from '../shared/types';
import { NowPlaying } from './screens/NowPlaying';
import { resolveTheme, themeToCssVars } from '../shared/theme';
import { InputManager } from './input/input';
import { InputContext } from './input/useActions';
import { Home } from './screens/Home';
import { Grid } from './screens/Grid';
import { OptionsSheet } from './screens/OptionsSheet';
import { Settings } from './screens/settings/Settings';

type Screen = { kind: 'grid'; collection: Collection } | { kind: 'settings' };
type Sheet = { game: GameEntry; inGrid: boolean };

export function App() {
  const [config, setConfig] = useState<FrontendConfig>();
  const [rows, setRows] = useState<HomeRow[]>();
  const [error, setError] = useState<string>();
  const [toast, setToast] = useState<string>();
  const [stack, setStack] = useState<Screen[]>([]);
  const [game, setGame] = useState<GameState>({ running: false });
  const [libraryVersion, setLibraryVersion] = useState(0);
  const launching = useRef(false);
  const [sheet, setSheet] = useState<Sheet>();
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
    document.documentElement.dataset.glyphs = resolveTheme(config.theme).glyphs;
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
        window.modernarch.home().then(setRows, () => {});
        setLibraryVersion((v) => v + 1);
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

  // Game lifecycle from the main process.
  useEffect(() => {
    void window.modernarch.gameState().then(setGame);
    const offState = window.modernarch.onGameState((s) => {
      setGame(s);
      const exit = s.lastExit;
      if (!s.running && exit && exit.code !== 0 && exit.signal === null && exit.durationMs < 10_000) {
        notify(`RetroArch exited early (code ${exit.code}). Log: ${exit.logFile}`);
      }
    });
    const offLib = window.modernarch.onLibraryChanged(() => {
      setLibraryVersion((v) => v + 1);
      window.modernarch.home().then(setRows, () => {});
    });
    return () => {
      offState();
      offLib();
    };
  }, [notify]);

  const launch = useCallback(
    async (g: GameEntry) => {
      if (launching.current) return;
      launching.current = true;
      try {
        const r = await window.modernarch.launch(g);
        if (!r.ok) notify(r.error);
        else if (r.notes?.length) notify(r.notes.join(' · '));
        else if (r.coreSource === 'compatible' && r.coreName) notify(`No core set — using ${r.coreName}`);
      } catch (e) {
        notify((e as Error).message);
      } finally {
        launching.current = false;
      }
    },
    [notify],
  );
  const toggleFavorite = useCallback(
    async (g: GameEntry) => {
      const r = await window.modernarch.toggleFavorite(g);
      if (!r.ok) return notify(r.error);
      notify(r.favorite ? `Added ${g.title} to Favorites` : `Removed ${g.title} from Favorites`);
    },
    [notify],
  );

  const onActivate = useCallback(
    (t: Tile) => {
      if (t.kind === 'collection') setStack((s) => [...s, { kind: 'grid', collection: t.collection }]);
      else launch(t.game);
    },
    [launch],
  );
  const onFavorite = useCallback((t: Tile) => t.kind === 'game' && void toggleFavorite(t.game), [toggleFavorite]);
  const onHomeOptions = useCallback((t: Tile) => t.kind === 'game' && setSheet({ game: t.game, inGrid: false }), []);
  const onGridOptions = useCallback((g: GameEntry) => setSheet({ game: g, inGrid: true }), []);
  const onSettings = useCallback(() => setStack((s) => (s.some((x) => x.kind === 'settings') ? s : [...s, { kind: 'settings' }])), []);
  const back = useCallback(() => setStack((s) => s.slice(0, -1)), []);

  if (error) return <div className="fatal">{error}</div>;
  if (!rows || !input || !config) return <div className="loading">Loading library…</div>;

  const theme = resolveTheme(config.theme);
  const heroArt = theme.hero.art;
  const top = stack[stack.length - 1];
  // Exactly one thing takes input: Now playing > options sheet > top screen.
  const blocked = game.running || !!sheet;
  const gridIndex = stack.findLastIndex((x) => x.kind === 'grid');
  const grid = gridIndex >= 0 ? (stack[gridIndex] as Extract<Screen, { kind: 'grid' }>) : undefined;

  return (
    <InputContext.Provider value={input}>
      {/* Home stays mounted underneath so it keeps its focus position. */}
      {/* While a game runs, everything underneath is hidden so it costs nothing to render. */}
      <div className="layer" hidden={!!top || game.running}>
        {rows.length === 0 ? (
          <EmptyLibrary />
        ) : (
          <Home
            rows={rows}
            active={!top && !blocked}
            onActivate={onActivate}
            onOptions={onHomeOptions}
            onFavorite={onFavorite}
            onSettings={onSettings}
            heroArt={heroArt}
          />
        )}
      </div>
      {grid && (
        <div className="layer" hidden={game.running || top !== grid}>
          <Grid
            key={grid.collection.name}
            collection={grid.collection}
            pins={config.pins[grid.collection.name] ?? []}
            libraryVersion={libraryVersion}
            active={top === grid && !blocked}
            heroArt={heroArt}
            cellHeightRem={theme.layout.gridCellHeight}
            focusScale={theme.focus.scale}
            onBack={back}
            onLaunch={launch}
            onOptions={onGridOptions}
            onTogglePin={togglePin}
            onSettings={onSettings}
          />
        </div>
      )}
      {top?.kind === 'settings' && (
        <div className="layer" hidden={game.running}>
          <Settings active={!blocked} config={config} save={(c) => void saveConfig(c)} onBack={back} notify={notify} />
        </div>
      )}
      {sheet && !game.running && (
        <div className="layer">
          <OptionsSheet
            game={sheet.game}
            pinned={sheet.inGrid ? (config.pins[sheet.game.playlist] ?? []).includes(sheet.game.path) : undefined}
            onClose={() => setSheet(undefined)}
            onPlay={() => {
              setSheet(undefined);
              void launch(sheet.game);
            }}
            onToggleFavorite={() => {
              setSheet(undefined);
              void toggleFavorite(sheet.game);
            }}
            onTogglePin={() => {
              setSheet(undefined);
              togglePin(sheet.game);
            }}
            notify={notify}
          />
        </div>
      )}
      {game.running && (
        <div className="layer">
          <NowPlaying state={game} onStop={() => void window.modernarch.stopGame()} />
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
