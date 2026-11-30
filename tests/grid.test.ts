import { describe, expect, it } from 'vitest';
import { buildGridModel, columnsFor, flatOrder, letterOf, medianAspect, moveGrid } from '../shared/gridModel';
import { imageSizeFromBuffer, jpegSize, pngSize } from '../electron/retroarch/imageSize';
import type { GameEntry } from '../shared/types';

const g = (title: string, aspect?: number): GameEntry => ({
  path: `/r/${title}`,
  label: title,
  title,
  subtitle: '',
  playlist: 'P',
  index: 0,
  favorite: false,
  thumbAspect: aspect,
});

const games = ['Zelda', 'The Adventure', 'Banjo', 'Bomberman', 'Castlevania', 'Contra', '1942', 'Doom'].map((t) => g(t));

describe('grid model', () => {
  it('sorts A-Z ignoring articles, symbols first, pinned section on top excluded below', () => {
    const m = buildGridModel(games, ['/r/Doom', '/r/missing'], 3);
    expect(m.rows.map((r) => (r.kind === 'header' ? `[${r.title}]` : r.items.map((i) => i.title).join(',')))).toEqual([
      '[Pinned]',
      'Doom',
      '[All Games]',
      '1942,The Adventure,Banjo',
      'Bomberman,Castlevania,Contra',
      'Zelda',
    ]);
  });

  it('omits section titles without pins', () => {
    const m = buildGridModel(games, [], 4);
    expect(m.rows[0]).toMatchObject({ kind: 'header', title: '' });
    expect(m.first).toBe('/r/1942');
  });

  it('navigates in 2D, clamping columns on short rows and wrapping left/right', () => {
    const m = buildGridModel(games, ['/r/Doom'], 3);
    expect(moveGrid(m, '/r/Doom', 'down')).toBe('/r/1942');
    expect(moveGrid(m, '/r/Banjo', 'down')).toBe('/r/Contra');
    expect(moveGrid(m, '/r/Contra', 'down')).toBe('/r/Zelda'); // clamped to short row
    expect(moveGrid(m, '/r/Banjo', 'right')).toBe('/r/Bomberman'); // wraps
    expect(moveGrid(m, '/r/1942', 'left')).toBe('/r/Doom'); // into pinned
    expect(moveGrid(m, '/r/Doom', 'up')).toBe('/r/Doom');
    expect(moveGrid(m, '/r/Zelda', 'pageUp', 2)).toBe('/r/1942');
    expect(moveGrid(m, undefined, 'down')).toBe('/r/Doom');
  });

  it('jumps between letter groups', () => {
    const m = buildGridModel(games, ['/r/Doom'], 3);
    const next = (p: string) => moveGrid(m, p, 'letterNext');
    const prev = (p: string) => moveGrid(m, p, 'letterPrev');
    expect(next('/r/Doom')).toBe('/r/1942'); // pinned → first of All Games
    expect(next('/r/1942')).toBe('/r/The Adventure');
    expect(next('/r/Banjo')).toBe('/r/Castlevania');
    expect(next('/r/Castlevania')).toBe('/r/Zelda');
    expect(prev('/r/Contra')).toBe('/r/Castlevania'); // start of own letter
    expect(prev('/r/Castlevania')).toBe('/r/Banjo'); // start of previous letter
    expect(prev('/r/1942')).toBe('/r/1942');
    expect(flatOrder(m)).toHaveLength(8);
  });

  it('letterOf groups non-letters under #', () => {
    expect(letterOf('1942')).toBe('#');
    expect(letterOf('The Adventure')).toBe('A');
    expect(letterOf('éclair')).toBe('#');
  });

  it('uses the median known aspect, clamped, and fits columns', () => {
    expect(medianAspect([g('a', 0.7), g('b', 0.72), g('c', 1.4), g('d')])).toBe(0.72);
    expect(medianAspect([g('a')])).toBe(0.75);
    expect(medianAspect([g('a', 5)])).toBe(2);
    expect(columnsFor(1000, 200, 20)).toBe(4);
    expect(columnsFor(100, 200, 20)).toBe(1);
  });
});

describe('image size', () => {
  it('reads PNG IHDR', () => {
    const b = Buffer.alloc(24);
    b.writeUInt32BE(0x89504e47, 0);
    b.writeUInt32BE(0x0d0a1a0a, 4);
    b.writeUInt32BE(13, 8);
    b.write('IHDR', 12, 'ascii');
    b.writeUInt32BE(512, 16);
    b.writeUInt32BE(720, 20);
    expect(pngSize(b)).toEqual({ width: 512, height: 720 });
  });

  it('reads JPEG SOF after an APP segment', () => {
    const app1 = Buffer.from([0xff, 0xe1, 0x00, 0x06, 1, 2, 3, 4]);
    const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0xe0, 0x02, 0x80, 0x03]);
    const b = Buffer.concat([Buffer.from([0xff, 0xd8]), app1, sof, Buffer.alloc(16)]);
    expect(jpegSize(b)).toEqual({ width: 640, height: 480 });
    expect(imageSizeFromBuffer(b)).toEqual({ width: 640, height: 480 });
  });

  it('rejects garbage', () => {
    expect(imageSizeFromBuffer(Buffer.from('not an image at all, really'))).toBeUndefined();
  });
});

describe('search grids', () => {
  it('keep the given (relevance) order', () => {
    const m = buildGridModel([g('Zelda'), g('Banjo'), g('Contra')], [], 5, true);
    expect(flatOrder(m).map((x) => x.title)).toEqual(['Zelda', 'Banjo', 'Contra']);
  });
});
