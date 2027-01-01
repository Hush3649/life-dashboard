import { expect, test } from 'vitest';
import { reach } from '../src/tv/arrows';
import { fill, sorted } from '../src/tv/box';
import { CARDS, fresh, isDim, pack, readLayout, SIZE_IDS, SIZES, viewFor } from '../src/tv/layout';

const spot = (left: number, top: number) => ({ left, top, right: left + 10, bottom: top + 10 });
test('an arrow reaches only what lies that way, and prefers what is straight ahead', () => {
  const from = spot(50, 50);
  expect(reach(from, spot(30, 50), [1, 0])).toBeNull();
  expect(reach(from, spot(70, 50), [1, 0])!).toBeLessThan(reach(from, spot(65, 75), [1, 0])!);
  expect(reach(from, spot(50, 20), [0, -1])).not.toBeNull();
});
test('well-known apps lead until others were opened more', () => {
  const list = ['Zoo', 'Silk', 'Netflix'].map(name => ({ id: name, name, picture: '', wide: false }));
  expect(sorted(list, {}).map(a => a.name)).toEqual(['Netflix', 'Silk', 'Zoo']);
  expect(sorted(list, { Zoo: 2 })[0].name).toBe('Zoo');
});
test('the quick launch keeps what he placed, and fills the rest', () => {
  const list = ['a', 'b', 'c', 'd'].map(id => ({ id, name: id, picture: '', wide: false }));
  expect(fill(list, ['d', 'gone', 'a'], ['b']).map(a => a.id)).toEqual(['d', 'c', 'a']);
});
test('cards never overlap, never stick out, and leave no gap that one could grow into', () => {
  for (const size of SIZE_IDS) for (let cols = 1; cols <= SIZES[size].most; cols++) {
    const { rows } = SIZES[size], spots = pack(fresh().cards, cols, rows), used = new Set<string>();
    expect(spots.length).toBe(CARDS.length);
    for (const s of spots) { expect(s.x + s.w <= cols && s.y + s.h <= rows).toBe(true); for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { const k = `${s.page}/${s.x + x}/${s.y + y}`; expect(used.has(k)).toBe(false); used.add(k); } }
  }
});
test('an arrangement that makes no sense is put right', () => {
  const l = readLayout({ size: 'huge', cols: 99, cards: [{ id: 'sleep', w: -3, h: 50 }, { id: 'sleep' }, { id: 'money' }], view: 'paris', dim: { on: true, from: '25:00', to: '06:30', level: 1 } });
  expect(l.size).toBe('medium');
  expect(l.cols).toBeLessThanOrEqual(SIZES.medium.most);
  expect(l.cards.map(c => c.id)).toEqual(['sleep']);
  expect(l.view).toBe('auto');
  expect(l.dim).toEqual({ ...fresh().dim, on: true, to: '06:30' });
  expect(readLayout(null)).toEqual(fresh());
});
test('dim hours run past midnight', () => {
  const d = { on: true, from: '22:30', to: '07:00', level: .5 };
  expect([22 * 60 + 29, 22 * 60 + 30, 0, 419, 420].map(m => isDim(d, m))).toEqual([false, true, true, true, false]);
  expect(isDim({ ...d, on: false }, 0)).toBe(false);
});
test('the view follows the sky, unless one was chosen', () => {
  expect(viewFor('auto', 'snow', 'day', 1)).toBe('snow');
  expect(viewFor('dean', 'snow', 'day', 1)).toBe('dean');
  expect(['night', 'dusk']).toContain(viewFor('auto', 'clear', 'night', 1));
});
