/** Bottom bar of button hints, using Xbox-style glyphs (what Sunshine's xone pad reports). */
export type Glyph = 'A' | 'B' | 'X' | 'Y' | 'LB' | 'RB' | 'LT' | 'RT' | 'Start' | 'View' | 'LR';

const GLYPH_TEXT: Partial<Record<Glyph, string>> = { Start: '☰', View: '⧉', LR: '◀▶' };

export interface Hint {
  glyph: Glyph;
  label: string;
}

export function Hints({ hints }: { hints: Hint[] }) {
  return (
    <footer className="hints">
      {hints.map((h) => (
        <span className="hint" key={h.glyph + h.label}>
          <span className={`glyph glyph-${h.glyph}`}>{GLYPH_TEXT[h.glyph] ?? h.glyph}</span>
          {h.label}
        </span>
      ))}
    </footer>
  );
}
