/**
 * Settings hub. M5: change log + quit. M6 adds frontend (rows, keybinds, theme…) and RetroArch
 * settings pages here.
 */
import { useState } from 'react';
import { Menu, type MenuItem } from '../components/Menu';
import { Hints } from '../components/Hints';
import { ChangeLog } from './ChangeLog';

type Page = 'main' | 'changes' | 'quit';

export function Settings({ active, onBack, notify }: { active: boolean; onBack: () => void; notify: (m: string) => void }) {
  const [page, setPage] = useState<Page>('main');

  if (page === 'changes') return <ChangeLog active={active} onBack={() => setPage('main')} notify={notify} />;

  const items: MenuItem[] =
    page === 'main'
      ? [
          { id: 's-ra', label: 'RetroArch', section: true },
          {
            id: 'changes',
            label: 'Change log',
            detail: 'Every change ModernArch made to RetroArch files, with revert',
            onSelect: () => setPage('changes'),
          },
          { id: 's-app', label: 'ModernArch', section: true },
          { id: 'quit', label: 'Quit ModernArch', detail: 'Ends the Sunshine stream', danger: true, onSelect: () => setPage('quit') },
        ]
      : [
          { id: 'no', label: 'Cancel', onSelect: () => setPage('main') },
          { id: 'yes', label: 'Quit ModernArch', danger: true, onSelect: () => void window.modernarch.quit() },
        ];

  return (
    <div className="screen settings-screen">
      <header className="hero settings-hero">
        <div className="hero-kicker">Settings</div>
        <h1 className="hero-title">{page === 'quit' ? 'Quit ModernArch?' : 'Settings'}</h1>
      </header>
      <div className="settings-body">
        <Menu
          key={page}
          items={items}
          active={active}
          initial={page === 'quit' ? 'no' : undefined}
          onBack={() => (page === 'main' ? onBack() : setPage('main'))}
          className="settings-menu"
        />
      </div>
      <Hints hints={[{ glyph: 'A', label: 'Select' }, { glyph: 'B', label: 'Back' }]} />
    </div>
  );
}
