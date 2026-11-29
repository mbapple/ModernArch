/** Bottom bar of button hints, using Xbox-style glyphs (what Sunshine's xone pad reports). */
export type Glyph = 'A' | 'B' | 'X' | 'Y' | 'LB' | 'RB' | 'LT' | 'RT' | 'Start' | 'View';

export interface Hint {
  glyph: Glyph;
  label: string;
}

export function Hints({ hints }: { hints: Hint[] }) {
  return (
    <footer className="hints">
      {hints.map((h) => (
        <span className="hint" key={h.glyph + h.label}>
          <span className={`glyph glyph-${h.glyph}`}>{h.glyph === 'Start' ? '☰' : h.glyph === 'View' ? '⧉' : h.glyph}</span>
          {h.label}
        </span>
      ))}
    </footer>
  );
}
