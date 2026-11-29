/**
 * Splits No-Intro/Redump-style names into a prominent title and faded subtitle tags.
 *   "Mario Kart 8 (USA) (En)"           → { title: "Mario Kart 8", tags: ["USA", "En"] }
 *   "Legend of Zelda, The - A Link..."  → { title: "The Legend of Zelda - A Link...", ... }
 */

export interface ParsedTitle {
  title: string;
  tags: string[];
  /** Tags joined for display, e.g. "USA · En". */
  subtitle: string;
}

export interface TitleOptions {
  /** Move trailing articles to the front: "Zelda, The" → "The Zelda". Default true. */
  moveArticles?: boolean;
}

const ARTICLES = ['The', 'A', 'An', 'Le', 'La', 'Les', 'Der', 'Die', 'Das', 'El', 'Los', 'Las', 'Il'];
const ARTICLE_RE = new RegExp(`^(.*?), (${ARTICLES.join('|')})(?=$| - |: )`);

export function parseTitle(raw: string, opts: TitleOptions = {}): ParsedTitle {
  const tags: string[] = [];
  // Strip trailing groups only, so "(Not) Tagged Game (USA)" keeps its leading parenthetical.
  let rest = raw.trim();
  for (;;) {
    const m = /\s*(\(([^()]*)\)|\[([^[\]]*)\])\s*$/.exec(rest);
    if (!m || m.index === 0) break;
    const inner = (m[2] ?? m[3] ?? '').trim();
    if (inner) tags.unshift(...inner.split(/\s*,\s*/).filter(Boolean));
    rest = rest.slice(0, m.index);
  }
  let title = rest.trim() || raw.trim();
  if (opts.moveArticles ?? true) {
    const m = ARTICLE_RE.exec(title);
    if (m) title = `${m[2]} ${m[1]}${title.slice(m[0].length)}`;
  }
  return { title, tags, subtitle: tags.join(' · ') };
}

/** Sort key: case-insensitive, leading articles ignored. */
export function sortKey(title: string): string {
  return title
    .replace(new RegExp(`^(${ARTICLES.join('|')}) `, 'i'), '')
    .toLocaleLowerCase();
}
