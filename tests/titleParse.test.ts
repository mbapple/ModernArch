import { describe, expect, it } from 'vitest';
import { parseTitle, sortKey } from '../shared/titleParse';

describe('parseTitle', () => {
  const cases: [string, string, string][] = [
    ['Mario Kart 8 (USA) (En)', 'Mario Kart 8', 'USA · En'],
    ['Mario Kart 8 (USA) (En,Fr,Es)', 'Mario Kart 8', 'USA · En · Fr · Es'],
    ["Kirby's Dream Land (USA, Europe)", "Kirby's Dream Land", 'USA · Europe'],
    ['Super Mario World (USA) [!]', 'Super Mario World', 'USA · !'],
    ['Final Fantasy VII (USA) (Disc 1)', 'Final Fantasy VII', 'USA · Disc 1'],
    ['Legend of Zelda, The - A Link to the Past (USA)', 'The Legend of Zelda - A Link to the Past', 'USA'],
    ['Tetris', 'Tetris', ''],
    ['(Pre-release) Thing', '(Pre-release) Thing', ''],
    ['Pokemon - Red Version (USA, Europe) (SGB Enhanced)', 'Pokemon - Red Version', 'USA · Europe · SGB Enhanced'],
    ['  Spaced Out  (Japan)  ', 'Spaced Out', 'Japan'],
  ];
  for (const [raw, title, subtitle] of cases) {
    it(raw, () => {
      const p = parseTitle(raw);
      expect(p.title).toBe(title);
      expect(p.subtitle).toBe(subtitle);
    });
  }

  it('can keep trailing articles', () => {
    expect(parseTitle('Legend of Zelda, The (USA)', { moveArticles: false }).title).toBe('Legend of Zelda, The');
  });
});

describe('sortKey', () => {
  it('ignores leading articles and case', () => {
    expect(sortKey('The Legend of Zelda')).toBe('legend of zelda');
  });
});
