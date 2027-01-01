import { describe, expect, it } from 'vitest';
import { arrange, nearest, nudge, spotsFrom, spotsNow, type Box } from '../src/pages/home/layout';

const box = (id: string, h: number, more: Partial<Box> = {}): Box => ({ id, h, size: 1, ...more });
const gaps = (boxes: Box[], cols: number) => {
  const places = arrange(boxes, cols, 10);
  for (const p of places) for (let c = p.col; c < p.col + p.size; c++) {
    const above = places.filter(q => q !== p && q.top < p.top && q.col <= c && q.col + q.size > c).sort((a, b) => b.top - a.top)[0];
    if (p.top !== (above ? above.top + above.h + 10 : 0)) return true;
  }
  return false;
};

describe('home page cards', () => {
  it('packs the columns with no gaps, wide cards included', () => {
    expect(arrange([box('a', 300), box('b', 100), box('c', 500), box('d', 80)], 3, 10).map(p => [p.col, p.top])).toEqual([[0, 0], [1, 0], [2, 0], [1, 110]]);
    expect(gaps([box('a', 300), box('b', 100), box('w', 90, { size: 2, col: 0 }), box('c', 50), box('d', 200)], 3)).toBe(false);
    expect(gaps([box('w', 90, { size: 2, col: 0 }), box('c', 400, { col: 2 }), box('x', 50, { size: 3 }), box('d', 20)], 3)).toBe(false);
  });
  it('fits wide cards and far columns onto a phone', () => {
    const p = arrange([box('a', 100, { size: 3 }), box('b', 50, { col: 2 })], 1, 10);
    expect(p.map(x => [x.col, x.size, x.top])).toEqual([[0, 1, 0], [0, 1, 110]]);
  });
  it('drops a card in the place it is held over', () => {
    const rest = [box('a', 200, { col: 0 }), box('b', 200, { col: 1 }), box('c', 200, { col: 2 }), box('d', 200, { col: 1 })];
    const spot = (x: number, y: number) => { const o = nearest(rest, box('me', 100), 3, 400, x, y); const p = arrange(o, 3).find(q => q.id === 'me')!; return [p.col, p.top]; };
    expect(spot(10, 20)).toEqual([0, 0]);
    expect(spot(20, 260)).toEqual([0, 214]);
    expect(spot(410, 200)).toEqual([1, 214]);
    expect(spot(390, 900)).toEqual([1, 428]);
  });
  it('moves one step at a time', () => {
    const all = [box('a', 100, { col: 0 }), box('b', 100, { col: 1 }), box('c', 100, { col: 0 })];
    expect(nudge(all, 'c', 'up', 2)!.map(b => b.id)).toEqual(['c', 'a', 'b']);
    expect(nudge(all, 'a', 'down', 2)!.map(b => b.id)).toEqual(['b', 'c', 'a']);
    expect(nudge(all, 'a', 'up', 2)).toBeNull();
    expect(nudge(all, 'c', 'top', 2)!.map(b => b.id)).toEqual(['c', 'a', 'b']);
    expect(nudge(all, 'a', 'left', 2)).toBeNull();
    expect(nudge(all, 'c', 'right', 2)!.find(b => b.id === 'c')!.col).toBe(1);
  });
  it('remembers columns for each screen width, and the sizes', () => {
    const saved = spotsFrom([box('a', 100), box('b', 300), box('c', 50)], 2, [{ id: 'c', size: 2, at: { 3: 2 }, mine: true }]);
    expect(saved).toEqual([{ id: 'a', at: { 2: 0 } }, { id: 'b', at: { 2: 1 } }, { id: 'c', size: 2, at: { 3: 2, 2: 0 }, mine: true }]);
    expect(spotsFrom([box('b', 1), box('a', 1)], 1, saved.slice(0, 2)).map(s => s.at)).toEqual([{ 2: 1 }, { 2: 0 }]);
  });
  it('keeps the place of a card that is empty today', () => {
    expect(spotsFrom([box('c', 9), box('a', 9)], 1, [{ id: 'a' }, { id: 'b', at: { 3: 1 } }, { id: 'c' }])).toEqual([{ id: 'c' }, { id: 'a' }, { id: 'b', at: { 3: 1 } }]);
  });
  it('adds new standard cards, and leaves out removed and vanished ones', () => {
    expect(spotsNow([{ id: 'x', size: 2 }, { id: 'gone' }, { id: 'x' }], ['off'], id => id !== 'gone', ['today', 'off', 'x']).map(s => s.id)).toEqual(['x', 'today']);
  });
});
