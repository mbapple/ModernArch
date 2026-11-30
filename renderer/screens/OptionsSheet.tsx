/** X on a game: Play / Favorite / Pin / Change core, as a side sheet over the current screen. */
import { useEffect, useState } from 'react';
import type { CoreMenu, GameEntry } from '../../shared/types';
import { Menu, type MenuItem } from '../components/Menu';
import { Hints } from '../components/Hints';

interface Props {
  game: GameEntry;
  /** Pin state, or undefined when pinning doesn't apply (game not shown inside a collection). */
  pinned?: boolean;
  onClose: () => void;
  onPlay: () => void;
  onToggleFavorite: () => void;
  onTogglePin?: () => void;
  notify: (msg: string) => void;
}

type Page = { kind: 'main' } | { kind: 'core'; scope: 'game' | 'playlist' };

export function OptionsSheet({ game, pinned, onClose, onPlay, onToggleFavorite, onTogglePin, notify }: Props) {
  const [page, setPage] = useState<Page>({ kind: 'main' });
  const [menu, setMenu] = useState<CoreMenu>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void window.modernarch.coreMenu(game).then(setMenu);
  }, [game]);

  const effectiveCore = menu?.gameCore?.name ?? menu?.playlistDefault?.name ?? 'Auto-detect';

  const chooseCore = async (coreId: string | null, scope: 'game' | 'playlist') => {
    if (busy) return;
    setBusy(true);
    const r = await window.modernarch.setCore(game, coreId, scope);
    setBusy(false);
    if (!r.ok) return notify(r.error);
    const name = coreId ? menu?.options.find((o) => o.id === coreId)?.displayName : undefined;
    notify(
      scope === 'playlist'
        ? `${menu?.playlist} default core: ${name ?? 'none'}`
        : `${game.title}: ${name ?? 'core cleared (auto-detect)'}`,
    );
    onClose();
  };

  let title = game.title;
  let items: MenuItem[];
  if (page.kind === 'main') {
    items = [
      { id: 'play', label: 'Play', onSelect: onPlay },
      {
        id: 'fav',
        label: game.favorite ? 'Remove from Favorites' : 'Add to Favorites',
        detail: 'Synced with RetroArch',
        onSelect: onToggleFavorite,
      },
      ...(onTogglePin && pinned !== undefined
        ? [{ id: 'pin', label: pinned ? 'Unpin' : 'Pin to top', detail: 'ModernArch only', onSelect: onTogglePin }]
        : []),
      {
        id: 'core',
        label: 'Change core',
        value: menu ? effectiveCore : '…',
        detail: menu?.gameCore ? 'Set for this game' : menu?.playlistDefault ? 'Playlist default' : undefined,
        onSelect: () => setPage({ kind: 'core', scope: 'game' }),
      },
      ...(menu?.playlist
        ? [
            {
              id: 'pcore',
              label: 'Default core for this playlist',
              value: menu.playlistDefault?.name ?? 'None',
              detail: menu.playlist,
              onSelect: () => setPage({ kind: 'core', scope: 'playlist' }),
            },
          ]
        : []),
    ];
  } else {
    const scope = page.scope;
    const current = scope === 'game' ? menu?.gameCore?.id : menu?.playlistDefault?.id;
    title = scope === 'game' ? `Core for ${game.title}` : `Default core for ${menu?.playlist}`;
    const compatible = menu?.options.filter((o) => o.compatible) ?? [];
    const others = menu?.options.filter((o) => !o.compatible) ?? [];
    const coreItem = (o: CoreMenu['options'][number]): MenuItem => ({
      id: o.id,
      label: o.displayName,
      detail: o.experimental ? 'Experimental' : undefined,
      checked: o.id === current,
      onSelect: () => void chooseCore(o.id, scope),
    });
    items = [
      {
        id: 'none',
        label: scope === 'game' ? 'Use playlist default / auto-detect' : 'No default',
        detail: scope === 'game' && menu?.playlistDefault ? menu.playlistDefault.name : undefined,
        checked: !current,
        onSelect: () => void chooseCore(null, scope),
      },
      ...(compatible.length ? [{ id: 's-compat', label: 'Compatible cores', section: true }] : []),
      ...compatible.map(coreItem),
      ...(others.length ? [{ id: 's-other', label: 'Other installed cores', section: true }] : []),
      ...others.map(coreItem),
    ];
  }

  return (
    <div className="sheet-backdrop">
      <aside className="sheet">
        <div className="sheet-kicker">{page.kind === 'main' ? 'Game options' : 'Change core'}</div>
        <h2 className="sheet-title">{title}</h2>
        {game.subtitle && page.kind === 'main' && <div className="hero-subtitle">{game.subtitle}</div>}
        <Menu
          key={page.kind === 'main' ? 'main' : `core-${page.scope}`}
          items={items}
          active={!busy}
          initial={page.kind === 'core' ? ((page.scope === 'game' ? menu?.gameCore?.id : menu?.playlistDefault?.id) ?? 'none') : undefined}
          onBack={() => (page.kind === 'main' ? onClose() : setPage({ kind: 'main' }))}
          className="sheet-menu"
        />
        <Hints
          hints={[
            { glyph: 'A', label: 'Select' },
            { glyph: 'B', label: page.kind === 'main' ? 'Close' : 'Back' },
          ]}
        />
      </aside>
    </div>
  );
}
