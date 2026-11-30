/**
 * Controller-driven vertical menu: up/down (with repeat), LB/RB page, A select, B back.
 * Used by the game options sheet, Settings and the change log.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useActions } from '../input/useActions';

export interface MenuItem {
  id: string;
  label: ReactNode;
  /** Secondary line under the label. */
  detail?: ReactNode;
  /** Right-aligned value (e.g. current setting). */
  value?: ReactNode;
  checked?: boolean;
  /** Non-selectable row (section label). */
  section?: boolean;
  disabled?: boolean;
  danger?: boolean;
  onSelect?: () => void;
}

interface Props {
  items: MenuItem[];
  active: boolean;
  onBack: () => void;
  /** Initial focused item id. */
  initial?: string;
  className?: string;
  empty?: ReactNode;
}

const PAGE = 6;

function selectable(i: MenuItem | undefined): boolean {
  return !!i && !i.section && !i.disabled;
}

export function Menu({ items, active, onBack, initial, className, empty }: Props) {
  const firstSelectable = () => {
    const byId = initial ? items.findIndex((i) => i.id === initial && selectable(i)) : -1;
    return byId >= 0 ? byId : Math.max(0, items.findIndex(selectable));
  };
  const [index, setIndex] = useState(firstSelectable);
  const list = useRef<HTMLDivElement>(null);

  // Keep focus on a selectable row when items change (e.g. after a reload).
  useEffect(() => {
    setIndex((i) => (selectable(items[i]) ? i : firstSelectable()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  useLayoutEffect(() => {
    const el = list.current?.children[index] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  const step = (from: number, dir: 1 | -1, count = 1): number => {
    let i = from;
    let moved = 0;
    let last = from;
    while (moved < count) {
      i += dir;
      if (i < 0 || i >= items.length) break;
      if (selectable(items[i])) {
        last = i;
        moved++;
      }
    }
    return last;
  };

  useActions((a) => {
    switch (a) {
      case 'up':
        return setIndex((i) => step(i, -1));
      case 'down':
        return setIndex((i) => step(i, 1));
      case 'pagePrev':
      case 'jumpPrev':
        return setIndex((i) => step(i, -1, PAGE));
      case 'pageNext':
      case 'jumpNext':
        return setIndex((i) => step(i, 1, PAGE));
      case 'confirm': {
        const it = items[index];
        if (selectable(it)) it!.onSelect?.();
        return;
      }
      case 'back':
        return onBack();
    }
  }, active);

  if (items.length === 0) return <div className={`menu ${className ?? ''}`}>{empty}</div>;

  return (
    <div className={`menu ${className ?? ''}`} ref={list} role="menu">
      {items.map((it, i) =>
        it.section ? (
          <div key={it.id} className="menu-section">
            {it.label}
          </div>
        ) : (
          <div
            key={it.id}
            role="menuitem"
            className={`menu-item ${i === index ? 'focused' : ''} ${it.disabled ? 'disabled' : ''} ${it.danger ? 'danger' : ''}`}
          >
            <span className="menu-check">{it.checked ? '●' : ''}</span>
            <span className="menu-text">
              <span className="menu-label">{it.label}</span>
              {it.detail && <span className="menu-detail">{it.detail}</span>}
            </span>
            {it.value !== undefined && <span className="menu-value">{it.value}</span>}
          </div>
        ),
      )}
    </div>
  );
}
