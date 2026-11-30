/**
 * Controller on-screen keyboard.
 *   D-pad: move · A: type key · B / LB: delete (B on empty text cancels) · X / RB: space
 *   Y: shift · Start: done. A physical keyboard types directly.
 */
import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { InputContext, useActions } from '../input/useActions';
import { Hints } from './Hints';

type Special = 'shift' | 'space' | 'back' | 'done';
interface Key {
  label: string;
  value?: string;
  special?: Special;
  /** Width in key units. */
  w: number;
}

const ROWS: Key[][] = [
  [...'1234567890'].map((c) => ({ label: c, value: c, w: 1 })),
  [...'qwertyuiop'].map((c) => ({ label: c, value: c, w: 1 })),
  [...'asdfghjkl\''].map((c) => ({ label: c, value: c, w: 1 })),
  [...'zxcvbnm-.:'].map((c) => ({ label: c, value: c, w: 1 })),
  [
    { label: 'Shift', special: 'shift', w: 2 },
    { label: 'Space', special: 'space', w: 4 },
    { label: '⌫', special: 'back', w: 2 },
    { label: 'Done', special: 'done', w: 2 },
  ],
];

/** Horizontal centre of each key in key units, for moving between rows of different widths. */
const CENTERS = ROWS.map((row) => {
  let x = 0;
  return row.map((k) => {
    const c = x + k.w / 2;
    x += k.w;
    return c;
  });
});

function nearest(row: number, x: number): number {
  const cs = CENTERS[row]!;
  let best = 0;
  cs.forEach((c, i) => {
    if (Math.abs(c - x) < Math.abs(cs[best]! - x)) best = i;
  });
  return best;
}

export interface KeyboardProps {
  title: string;
  initial?: string;
  placeholder?: string;
  maxLength?: number;
  active: boolean;
  /** Live info under the input (e.g. search result count). */
  info?: ReactNode;
  onChange?: (text: string) => void;
  onSubmit: (text: string) => void;
  onCancel: () => void;
}

export function Keyboard({ title, initial = '', placeholder, maxLength = 80, active, info, onChange, onSubmit, onCancel }: KeyboardProps) {
  const [text, setText] = useState(initial);
  const [shift, setShift] = useState(false);
  const [pos, setPos] = useState({ r: 1, c: 0 });
  const input = useContext(InputContext);
  const textRef = useRef(text);
  textRef.current = text;

  const update = (t: string) => {
    const next = t.slice(0, maxLength);
    setText(next);
    onChange?.(next);
  };
  const type = (v: string) => {
    update(textRef.current + (shift ? v.toUpperCase() : v));
    if (shift) setShift(false);
  };
  const backspace = () => (textRef.current ? update(textRef.current.slice(0, -1)) : onCancel());
  const press = (k: Key) => {
    if (k.value) return type(k.value);
    switch (k.special) {
      case 'shift':
        return setShift((s) => !s);
      case 'space':
        return update(textRef.current + ' ');
      case 'back':
        return backspace();
      case 'done':
        return onSubmit(textRef.current);
    }
  };

  // Physical keyboard types directly (letters don't trigger shortcuts while this is open).
  useEffect(() => {
    if (!input || !active) return;
    input.setTextHandler((key) => {
      if (key === 'Enter') return onSubmit(textRef.current);
      if (key === 'Escape') return onCancel();
      if (key === 'Backspace') return update(textRef.current.slice(0, -1));
      update(textRef.current + key);
    });
    return () => input.setTextHandler(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, active]);

  useActions((a) => {
    const row = ROWS[pos.r]!;
    switch (a) {
      case 'left':
        return setPos({ r: pos.r, c: (pos.c - 1 + row.length) % row.length });
      case 'right':
        return setPos({ r: pos.r, c: (pos.c + 1) % row.length });
      case 'up':
      case 'down': {
        const r = Math.max(0, Math.min(ROWS.length - 1, pos.r + (a === 'up' ? -1 : 1)));
        return setPos({ r, c: nearest(r, CENTERS[pos.r]![pos.c]!) });
      }
      case 'confirm':
        return press(row[pos.c]!);
      case 'back':
      case 'pagePrev':
        return backspace();
      case 'options':
      case 'pageNext':
        return update(textRef.current + ' ');
      case 'favorite':
        return setShift((s) => !s);
      case 'settings':
        return onSubmit(textRef.current);
      case 'search':
        return onCancel();
    }
  }, active);

  return (
    <div className="osk-backdrop">
      <div className="osk">
        <div className="osk-title label-micro">{title}</div>
        <div className={`osk-input ${text ? '' : 'empty'}`}>
          <span>{text || placeholder}</span>
          <span className="osk-caret" />
        </div>
        <div className="osk-info">{info}</div>
        <div className="osk-keys">
          {ROWS.map((row, r) => (
            <div className="osk-row" key={r}>
              {row.map((k, c) => (
                <div
                  key={k.label}
                  className={`osk-key ${k.special ?? ''} ${pos.r === r && pos.c === c ? 'focused' : ''} ${k.special === 'shift' && shift ? 'on' : ''}`}
                  style={{ flexGrow: k.w }}
                >
                  {k.value && shift ? k.label.toUpperCase() : k.label}
                </div>
              ))}
            </div>
          ))}
        </div>
        <Hints
          hints={[
            { glyph: 'A', label: 'Type' },
            { glyph: 'B', label: 'Delete' },
            { glyph: 'X', label: 'Space' },
            { glyph: 'Y', label: 'Shift' },
            { glyph: 'Start', label: 'Done' },
          ]}
        />
      </div>
    </div>
  );
}
