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
import { Keyboard } from './components/Keyboard';
import { playForAction, setSoundVolume } from './sound';

/** Grids show a collection, or search results (`games` + `query`). */
type Screen = { kind: 'grid'; collection: Collection; games?: GameEntry[]; query?: string } | { kind: 'settings' };
export interface TextRequest {
  title: string;
  initial?: string;
  placeholder?: string;
  onSubmit: (text: string) => void;
}
type Sheet = { game: GameEntry; inGrid: boolean };

export function App() {
  const [config, setConfig] = useState<FrontendConfig>();
  const [rows, setRows] = useState<HomeRow[]>();
  const [error, setError] = useState<string>();
  const [toast, setToast] = useState<string>();
  const [stack, setStack] = useState<Screen[]>([]);
  const stackRef = useRef(stack);
  stackRef.current = stack;
  const [game, setGame] = useState<GameState>({ running: false });
  const [libraryVersion, setLibraryVersion] = useState(0);
  const launching = useRef(false);
  const [sheet, setSheet] = useState<Sheet>();
  /** On-screen keyboard request (search, rename, text settings). */
  const [keyboard, setKeyboard] = useState<(TextRequest & { search?: boolean }) | undefined>();
  const [searchInfo, setSearchInfo] = useState<string>();
  const searchTimer = useRef<number>(undefined);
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
  useEffect(() => {
    input?.setActionListener(config?.sounds ? playForAction : undefined);
  }, [input, config?.sounds]);
  useEffect(() => {
    if (config) setSoundVolume(config.soundVolume);
  }, [config?.soundVolume]);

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

  const configRef = useRef<FrontendConfig>(undefined);
  configRef.current = config;
  const saveConfig = useCallback(
    async (next: FrontendConfig) => {
      const prev = configRef.current;
      setConfig(next); // optimistic
      try {
        setConfig(await window.modernarch.setConfig(next));
        // Refetch only what the change can affect (pins/theme/keybinds affect neither).
        const same = (k: keyof FrontendConfig) => JSON.stringify(prev?.[k]) === JSON.stringify(next[k]);
        const entries = !same('thumbnailOrder') || !same('moveArticles') || !same('kindOverrides');
        if (entries || !same('rows') || !same('hideEmptyRows')) window.modernarch.home().then(setRows, () => {});
        if (entries) setLibraryVersion((v) => v + 1);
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
      // Search result grids hold their games; refresh them too.
      for (const x of stackRef.current) {
        if (x.kind !== 'grid' || !x.query) continue;
        const q = x.query;
        void window.modernarch.search(q).then((games) =>
          setStack((cur) => cur.map((y) => (y.kind === 'grid' && y.query === q ? { ...y, games, collection: { ...y.collection, count: games.length } } : y))),
        );
      }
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
  // ---- Search ----
  const showResults = useCallback(async (query: string, replace: boolean) => {
    const games = await window.modernarch.search(query);
    const collection: Collection = {
      name: `search:${query}`,
      displayName: `“${query}”`,
      manufacturer: 'Search',
      kind: 'playlist',
      count: games.length,
      slides: [],
    };
    setStack((st) => {
      const screen: Screen = { kind: 'grid', collection, games, query };
      const topIsSearch = st[st.length - 1]?.kind === 'grid' && !!(st[st.length - 1] as Extract<Screen, { kind: 'grid' }>).query;
      return replace && topIsSearch ? [...st.slice(0, -1), screen] : [...st, screen];
    });
  }, []);
  const openSearch = useCallback(
    (initial = '') => {
      setSearchInfo(undefined);
      setKeyboard({
        title: 'Search games',
        initial,
        placeholder: 'Type a game name',
        search: true,
        onSubmit: (q) => {
          setKeyboard(undefined);
          if (q.trim()) void showResults(q.trim(), !!initial);
        },
      });
    },
    [showResults],
  );
  const onSearchChange = useCallback((q: string) => {
    window.clearTimeout(searchTimer.current);
    if (!q.trim()) return setSearchInfo(undefined);
    searchTimer.current = window.setTimeout(async () => {
      const r = await window.modernarch.search(q.trim());
      setSearchInfo(
        r.length === 0
          ? 'No matches'
          : `${r.length === 300 ? '300+' : r.length} ${r.length === 1 ? 'game' : 'games'} · ${r.slice(0, 3).map((g) => g.title).join(', ')}${r.length > 3 ? '…' : ''}`,
      );
    }, 180);
  }, []);
  const editText = useCallback((req: TextRequest) => {
    setKeyboard({ ...req, onSubmit: (t) => { setKeyboard(undefined); req.onSubmit(t); } });
  }, []);

  const onSettings = useCallback(() => setStack((s) => (s.some((x) => x.kind === 'settings') ? s : [...s, { kind: 'settings' }])), []);
  const back = useCallback(() => setStack((s) => s.slice(0, -1)), []);

  if (error) return <div className="fatal">{error}</div>;
  if (!rows || !input || !config) return <div className="loading">Loading library…</div>;

  const theme = resolveTheme(config.theme);
  const heroArt = theme.hero.art;
  const top = stack[stack.length - 1];
  // Exactly one thing takes input: Now playing > options sheet > top screen.
  const blocked = game.running || !!sheet || !!keyboard;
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
            onSearch={() => openSearch()}
            heroArt={heroArt}
          />
        )}
      </div>
      {grid && (
        <div className="layer" hidden={game.running || top !== grid}>
          <Grid
            key={grid.collection.name}
            collection={grid.collection}
            preset={grid.games}
            pins={grid.query ? [] : (config.pins[grid.collection.name] ?? [])}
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
            onSearch={() => openSearch(grid.query ?? '')}
          />
        </div>
      )}
      {top?.kind === 'settings' && (
        <div className="layer" hidden={game.running}>
          <Settings active={!blocked} config={config} save={(c) => void saveConfig(c)} onBack={back} notify={notify} editText={editText} />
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
      {keyboard && !game.running && (
        <div className="layer">
          <Keyboard
            title={keyboard.title}
            initial={keyboard.initial}
            placeholder={keyboard.placeholder}
            active
            info={keyboard.search ? searchInfo : undefined}
            onChange={keyboard.search ? onSearchChange : undefined}
            onSubmit={keyboard.onSubmit}
            onCancel={() => setKeyboard(undefined)}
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
