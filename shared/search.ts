/** Game search: every query word must match; earlier/whole-word matches rank higher. */
import type { GameEntry } from './types';

export function normalize(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // accents
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Score a title for a query; 0 = no match. */
export function scoreTitle(title: string, query: string): number {
  const t = normalize(title);
  const words = normalize(query).split(' ').filter(Boolean);
  if (words.length === 0) return 0;
  let score = 0;
  for (const w of words) {
    const i = t.indexOf(w);
    if (i < 0) return 0;
    if (i === 0) score += 3; // title starts with it
    else if (t[i - 1] === ' ') score += 2; // starts a word
    else score += 1; // inside a word
  }
  if (t.startsWith(normalize(query))) score += 2;
  return score;
}

export function searchGames(games: Iterable<GameEntry>, query: string, limit = 300): GameEntry[] {
  const seen = new Set<string>();
  const hits: { g: GameEntry; s: number }[] = [];
  for (const g of games) {
    if (seen.has(g.path)) continue;
    const s = Math.max(scoreTitle(g.title, query), scoreTitle(g.label, query) - 1);
    if (s > 0) {
      seen.add(g.path);
      hits.push({ g, s });
    }
  }
  return hits
    .sort((a, b) => b.s - a.s || a.g.title.localeCompare(b.g.title))
    .slice(0, limit)
    .map((h) => h.g);
}
