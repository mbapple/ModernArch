import { describe, expect, it } from 'vitest';
import { normalize, scoreTitle, searchGames } from '../shared/search';
import type { GameEntry } from '../shared/types';

const g = (title: string, path = `/r/${title}`): GameEntry => ({ path, label: title, title, subtitle: '', playlist: 'P', index: 0, favorite: false });

describe('search', () => {
  it('normalizes accents, symbols and case', () => {
    expect(normalize('Pokémon: Red & Blue!')).toBe('pokemon red and blue');
  });
  it('requires every word and ranks prefixes first', () => {
    expect(scoreTitle('The Legend of Zelda', 'zel leg')).toBeGreaterThan(0);
    expect(scoreTitle('The Legend of Zelda', 'zelda mario')).toBe(0);
    const out = searchGames([g('Super Mario Kart'), g('Mario Kart 64'), g('Dr. Mario'), g('Zelda')], 'mario');
    expect(out.map((x) => x.title)).toEqual(['Mario Kart 64', 'Dr. Mario', 'Super Mario Kart']);
  });
  it('dedupes by path across playlists', () => {
    expect(searchGames([g('Tetris', '/a'), g('Tetris', '/a'), g('Tetris DX', '/b')], 'tetris')).toHaveLength(2);
  });
});
