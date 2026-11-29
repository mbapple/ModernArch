/**
 * Parser/serializer for RetroArch's `key = "value"` config format.
 *
 * Round-trips losslessly: comments, blank lines, unknown keys and key order are preserved.
 * Only lines whose value actually changes are rewritten.
 */

export type CfgLine =
  | { kind: 'entry'; key: string; value: string; raw: string }
  | { kind: 'other'; raw: string };

export interface CfgChange {
  key: string;
  old: string | undefined;
  new: string | undefined;
}

const ENTRY_RE = /^\s*([A-Za-z0-9_.\-]+)\s*=\s*(.*?)\s*$/;

function unquote(v: string): string {
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) return v.slice(1, -1);
  return v;
}

function formatLine(key: string, value: string): string {
  return `${key} = "${value}"`;
}

export class RetroArchCfg {
  private lines: CfgLine[];
  private index = new Map<string, number>();
  private trailingNewline: boolean;

  constructor(text: string) {
    this.trailingNewline = text.endsWith('\n');
    const rawLines = text.split(/\r?\n/);
    if (this.trailingNewline) rawLines.pop();
    this.lines = rawLines.map((raw) => {
      if (raw.trimStart().startsWith('#')) return { kind: 'other', raw };
      const m = ENTRY_RE.exec(raw);
      if (!m) return { kind: 'other', raw };
      return { kind: 'entry', key: m[1]!, value: unquote(m[2]!), raw };
    });
    this.reindex();
  }

  static parse(text: string): RetroArchCfg {
    return new RetroArchCfg(text);
  }

  private reindex(): void {
    this.index.clear();
    // RetroArch: last occurrence wins.
    this.lines.forEach((l, i) => {
      if (l.kind === 'entry') this.index.set(l.key, i);
    });
  }

  get(key: string): string | undefined {
    const i = this.index.get(key);
    if (i === undefined) return undefined;
    return (this.lines[i] as Extract<CfgLine, { kind: 'entry' }>).value;
  }

  getBool(key: string): boolean | undefined {
    const v = this.get(key);
    if (v === undefined) return undefined;
    return v === 'true' || v === '1';
  }

  has(key: string): boolean {
    return this.index.has(key);
  }

  keys(): string[] {
    return [...this.index.keys()];
  }

  toObject(): Record<string, string> {
    const o: Record<string, string> = {};
    for (const k of this.index.keys()) o[k] = this.get(k)!;
    return o;
  }

  /** Sets a value; returns the change, or null if nothing changed. */
  set(key: string, value: string): CfgChange | null {
    if (value.includes('"') || value.includes('\n')) {
      throw new Error(`Invalid value for ${key}: quotes/newlines are not representable`);
    }
    const old = this.get(key);
    if (old === value) return null;
    const line: CfgLine = { kind: 'entry', key, value, raw: formatLine(key, value) };
    const i = this.index.get(key);
    if (i === undefined) {
      this.lines.push(line);
      this.index.set(key, this.lines.length - 1);
    } else {
      this.lines[i] = line;
    }
    return { key, old, new: value };
  }

  delete(key: string): CfgChange | null {
    const old = this.get(key);
    if (old === undefined) return null;
    this.lines = this.lines.filter((l) => !(l.kind === 'entry' && l.key === key));
    this.reindex();
    return { key, old, new: undefined };
  }

  serialize(): string {
    const body = this.lines.map((l) => l.raw).join('\n');
    return this.trailingNewline || this.lines.length === 0 ? body + '\n' : body;
  }
}
