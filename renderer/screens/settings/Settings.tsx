/** Settings: a stack of pages (B goes back one level). */
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Collection, FrontendConfig, RetroArchSettings } from '../../../shared/types';
import { ACTION_LABELS, buttonName, rebindKeys } from '../../../shared/settingsModel';
import { Menu, type MenuItem } from '../../components/Menu';
import { Hints } from '../../components/Hints';
import { InputContext } from '../../input/useActions';
import { ChangeLog } from '../ChangeLog';
import type { Page, PageRef, SettingsCtx } from './types';
import {
  addPlaylistRowPage,
  addRowPage,
  appearancePage,
  controlsPage,
  launchPage,
  libraryPage,
  rowPage,
  rowsPage,
} from './frontendPages';
import { advancedGroupPage, advancedPage, retroarchPage } from './retroarchPages';

interface Props {
  active: boolean;
  config: FrontendConfig;
  save: (next: FrontendConfig) => void;
  onBack: () => void;
  notify: (m: string) => void;
  editText: SettingsCtx['editText'];
}

export function Settings({ active, config, save, onBack, notify, editText }: Props) {
  const [stack, setStack] = useState<PageRef[]>([{ kind: 'main' }]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [ra, setRaState] = useState<RetroArchSettings>();
  const [about, setAbout] = useState<Awaited<ReturnType<typeof window.modernarch.about>>>();
  useEffect(() => void window.modernarch.about().then(setAbout), []);
  /** Focused item per page, so going back lands where you were. */
  const focusMemory = useRef(new Map<string, string>());

  const push = useCallback((p: PageRef) => setStack((s) => [...s, p]), []);
  const pop = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), []);
  const top = stack[stack.length - 1]!;

  useEffect(() => {
    void window.modernarch.snapshot().then((s) => setCollections(s.collections));
  }, []);

  const loadRa = useCallback(() => void window.modernarch.retroarchSettings().then(setRaState), []);
  // Fresh RetroArch values whenever a RetroArch page is opened.
  useEffect(() => {
    if (top.kind === 'retroarch' || top.kind === 'advanced' || top.kind === 'advancedGroup') loadRa();
  }, [top.kind, loadRa]);

  const setRa = useCallback(
    async (values: Record<string, string>) => {
      const r = await window.modernarch.setRetroarchSettings(values);
      if (!r.ok) notify(r.error);
      loadRa();
    },
    [notify, loadRa],
  );

  const ctx: SettingsCtx = { config, save, push, pop, notify, collections, ra, setRa: (v) => void setRa(v), editText, about };

  if (top.kind === 'changes') return <ChangeLog active={active} onBack={pop} notify={notify} />;
  if (top.kind === 'capture') {
    return (
      <Capture
        active={active}
        device={top.device}
        actionLabel={ACTION_LABELS[top.action]}
        onCaptured={(input) => {
          save({ ...config, keybinds: rebindKeys(config.keybinds, top.device, top.action, input) });
          notify(`${ACTION_LABELS[top.action]}: ${top.device === 'gamepad' ? buttonName(input) : input}`);
          pop();
        }}
        onCancel={pop}
      />
    );
  }

  const page = buildPage(ctx, top);
  const pageKey = JSON.stringify(top, (_k, v) => (typeof v === 'function' ? undefined : v)) + stack.length;
  return (
    <div className="screen settings-screen">
      <header className="hero settings-hero">
        <div className="hero-kicker">{page.kicker}</div>
        <h1 className="hero-title">{page.title}</h1>
        {page.subtitle && (
          <div className="hero-meta">
            <span>{page.subtitle}</span>
          </div>
        )}
      </header>
      <div className="settings-body">
        <Menu
          key={pageKey}
          items={page.items}
          active={active}
          initial={focusMemory.current.get(pageKey) ?? page.initial}
          onFocusChange={(id) => focusMemory.current.set(pageKey, id)}
          onBack={() => (stack.length > 1 ? pop() : onBack())}
          className="settings-menu"
          empty={<p className="menu-empty">{page.empty ?? 'Nothing here.'}</p>}
        />
      </div>
      <Hints
        hints={[
          { glyph: 'A', label: 'Select' },
          ...(page.items.some((i) => i.onLeft || i.onRight) ? [{ glyph: 'LR' as const, label: 'Change' }] : []),
          { glyph: 'B', label: 'Back' },
        ]}
      />
    </div>
  );
}

function buildPage(ctx: SettingsCtx, p: PageRef): Page {
  switch (p.kind) {
    case 'main':
      return mainPage(ctx);
    case 'rows':
      return rowsPage(ctx);
    case 'row':
      return rowPage(ctx, p.id);
    case 'addRow':
      return addRowPage(ctx);
    case 'addPlaylistRow':
      return addPlaylistRowPage(ctx);
    case 'controls':
      return controlsPage(ctx, p.device);
    case 'appearance':
      return appearancePage(ctx);
    case 'library':
      return libraryPage(ctx);
    case 'launch':
      return launchPage(ctx);
    case 'retroarch':
      return retroarchPage(ctx);
    case 'advanced':
      return advancedPage(ctx);
    case 'advancedGroup':
      return advancedGroupPage(ctx, p.group);
    case 'confirm':
      return {
        kicker: 'Settings',
        title: p.title,
        subtitle: p.detail,
        initial: 'no',
        items: [
          { id: 'no', label: 'Cancel', onSelect: ctx.pop },
          {
            id: 'yes',
            label: p.confirmLabel,
            danger: true,
            onSelect: () => {
              ctx.pop();
              p.onConfirm();
            },
          },
        ],
      };
    case 'changes':
    case 'capture':
      return { kicker: '', title: '', items: [] }; // rendered directly above
  }
}

function mainPage(ctx: SettingsCtx): Page {
  const { push } = ctx;
  const items: MenuItem[] = [
    { id: 's-fe', label: 'ModernArch', section: true },
    { id: 'rows', label: 'Home rows', detail: 'Add, remove and reorder rows', onSelect: () => push({ kind: 'rows' }) },
    { id: 'appearance', label: 'Appearance', detail: 'Theme, colours, sizes, artwork', onSelect: () => push({ kind: 'appearance' }) },
    { id: 'controls', label: 'Controls', detail: 'Controller and keyboard bindings', onSelect: () => push({ kind: 'controls', device: 'gamepad' }) },
    { id: 'library', label: 'Consoles & playlists', detail: 'Which row each playlist appears in', onSelect: () => push({ kind: 'library' }) },
    { id: 'launch', label: 'Launching games', onSelect: () => push({ kind: 'launch' }) },
    { id: 's-ra', label: 'RetroArch', section: true },
    { id: 'retroarch', label: 'RetroArch settings', detail: 'Quit combo, video, latency, saves…', onSelect: () => push({ kind: 'retroarch' }) },
    { id: 'changes', label: 'Change log', detail: 'Every change ModernArch made to RetroArch files', onSelect: () => push({ kind: 'changes' }) },
    { id: 's-about', label: 'About', section: true },
    { id: 'version', label: 'ModernArch', value: ctx.about ? `v${ctx.about.version}` : '…', disabled: true },
    { id: 'paths', label: 'RetroArch config', detail: ctx.about?.retroarchRoot, disabled: true },
    { id: 'logs', label: 'Logs, backups & change log', detail: ctx.about?.stateDir, disabled: true },
    { id: 's-app', label: '', section: true },
    {
      id: 'quit',
      label: 'Quit ModernArch',
      detail: 'Ends the Sunshine stream',
      danger: true,
      onSelect: () =>
        push({ kind: 'confirm', title: 'Quit ModernArch?', confirmLabel: 'Quit ModernArch', onConfirm: () => void window.modernarch.quit() }),
    },
  ];
  return { kicker: 'ModernArch', title: 'Settings', items };
}

/** "Press a button" page for rebinding. Times out after 8 s; Escape/Backspace on keyboard can't be captured as gamepad. */
function Capture({
  active,
  device,
  actionLabel,
  onCaptured,
  onCancel,
}: {
  active: boolean;
  device: 'gamepad' | 'keyboard';
  actionLabel: string;
  onCaptured: (input: string) => void;
  onCancel: () => void;
}) {
  const input = useContext(InputContext);
  const [left, setLeft] = useState(8);
  useEffect(() => {
    if (!input || !active) return;
    const stop = input.captureNext((c) => {
      if (c.device !== device) return onCancel(); // pressed the other device: treat as cancel
      onCaptured(c.input);
    });
    const tick = window.setInterval(() => setLeft((s) => s - 1), 1000);
    return () => {
      stop();
      window.clearInterval(tick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, active]);
  useEffect(() => {
    if (left <= 0) onCancel();
  }, [left, onCancel]);

  return (
    <div className="screen settings-screen">
      <header className="hero settings-hero">
        <div className="hero-kicker">Settings · Controls</div>
        <h1 className="hero-title">{actionLabel}</h1>
      </header>
      <div className="settings-body capture-body">
        <div className="capture-prompt">
          Press the {device === 'gamepad' ? 'controller button' : 'key'} to use
          <div className="capture-count">{left}</div>
          <div className="capture-hint">
            {device === 'gamepad' ? 'Press a keyboard key to cancel' : 'Press a controller button to cancel'}
          </div>
        </div>
      </div>
      <Hints hints={[]} />
    </div>
  );
}
