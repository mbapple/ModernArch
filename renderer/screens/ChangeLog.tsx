/** Every change ModernArch wrote into the RetroArch tree, newest first; settings can be reverted. */
import { useCallback, useEffect, useState } from 'react';
import type { ChangeEntry } from '../../shared/types';
import { Menu, type MenuItem } from '../components/Menu';
import { Hints } from '../components/Hints';

function when(ts: string): string {
  const d = new Date(ts);
  return Number.isNaN(d.getTime())
    ? ts
    : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const base = (p: string) => p.split('/').pop() ?? p;
const show = (v: string | null) => (v === null ? '(unset)' : v === '' ? '""' : v);

export function ChangeLog({ active, onBack, notify }: { active: boolean; onBack: () => void; notify: (m: string) => void }) {
  const [entries, setEntries] = useState<ChangeEntry[]>();
  const [confirm, setConfirm] = useState<ChangeEntry>();

  const load = useCallback(() => void window.modernarch.changes().then(setEntries), []);
  useEffect(load, [load]);

  const revert = async (e: ChangeEntry) => {
    const r = await window.modernarch.revertChange(e);
    setConfirm(undefined);
    if (!r.ok) return notify(r.error);
    notify(`Reverted ${e.key} to ${show(e.old)}`);
    load();
  };

  let items: MenuItem[];
  if (confirm) {
    items = [
      { id: 'no', label: 'Cancel', onSelect: () => setConfirm(undefined) },
      {
        id: 'yes',
        label: `Set ${confirm.key} back to ${show(confirm.old)}`,
        detail: base(confirm.file),
        onSelect: () => void revert(confirm),
      },
    ];
  } else {
    items = (entries ?? []).map((e, i) => ({
      id: `${e.ts}-${i}`,
      label: e.key,
      // Playlist edits carry paths as values; their reason reads better.
      detail: e.kind === 'cfg' ? `${show(e.old)} → ${show(e.new)} · ${e.reason}` : e.reason,
      value: (
        <>
          <span className="cl-file">{base(e.file)}</span>
          <span className="cl-time">{when(e.ts)}</span>
        </>
      ),
      // Playlist edits are undone by repeating the action (favorite / change core) instead.
      onSelect:
        e.kind === 'cfg'
          ? () => setConfirm(e)
          : () => notify('Undo playlist changes by toggling the favorite or changing the core again'),
    }));
  }

  return (
    <div className="screen settings-screen">
      <header className="hero settings-hero">
        <div className="hero-kicker">Settings · RetroArch</div>
        <h1 className="hero-title">{confirm ? 'Revert change?' : 'Change log'}</h1>
        <div className="hero-meta">
          <span>Backups: ~/.local/state/modernarch/backups</span>
        </div>
      </header>
      <div className="settings-body">
        <Menu
          key={confirm ? 'confirm' : 'list'}
          items={items}
          active={active}
          initial={confirm ? 'no' : undefined}
          onBack={() => (confirm ? setConfirm(undefined) : onBack())}
          className="settings-menu changelog"
          empty={<p className="menu-empty">{entries ? 'ModernArch has not changed any RetroArch files yet.' : 'Loading…'}</p>}
        />
      </div>
      <Hints
        hints={[
          ...(confirm || entries?.some((e) => e.kind === 'cfg') ? [{ glyph: 'A' as const, label: confirm ? 'Select' : 'Revert setting' }] : []),
          { glyph: 'B', label: 'Back' },
        ]}
      />
    </div>
  );
}
