import { describe, expect, it } from 'vitest';
import { arrange, nearest, nudge, spotsFrom, spotsNow, stepsOf, widen, widths, type Box } from '../src/pages/home/layout';
import { happenings } from '../src/pages/home/happening';
import { fits, laptopLink, ownIcons, targetOf } from '../src/shell/links';
import { logos } from '../src/art/logos';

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
  it('takes half columns, which sit side by side, and keeps whole cards on whole columns', () => {
    const at = (boxes: Box[]) => arrange(boxes, 6, 10, 2).map(p => [p.col, p.top]);
    expect(at([box('a', 100), box('b', 100), box('c', 100, { size: 2 }), box('d', 100, { size: 3 })])).toEqual([[0, 0], [1, 0], [2, 0], [0, 110]]);
    expect(at([box('a', 100), box('w', 50, { size: 2 })])[1][0] % 2).toBe(0);
    expect([stepsOf(0.5, 3, 2), stepsOf(1.5, 3, 2), stepsOf(5, 3, 2), stepsOf(0.5, 1, 1)]).toEqual([1, 3, 6, 1]);
    expect(widths(3).map(w => w.size)).toEqual([0.5, 1, 1.5, 2, 3]);
    expect(spotsFrom([box('a', 10, { col: 3 })], 6, [], 2)).toEqual([{ id: 'a', at: { 3: 1.5 } }]);
  });
  it('widens a card where it stands, and moves it left only for lack of room', () => {
    const all = [box('a', 100, { size: 2 }), box('b', 100, { size: 2 }), box('c', 100, { size: 2 })];
    const of = (id: string, size: number) => { const b = widen(all, id, size, 6, 2).find(x => x.id === id)!; return [b.col, b.size]; };
    expect([of('b', 4), of('c', 4), of('c', 3), of('a', 6)]).toEqual([[2, 4], [2, 4], [3, 3], [0, 6]]);
  });
  it('adds new standard cards, and leaves out removed and vanished ones', () => {
    expect(spotsNow([{ id: 'x', size: 2 }, { id: 'gone' }, { id: 'x' }], ['off'], id => id !== 'gone', ['today', 'off', 'x']).map(s => s.id)).toEqual(['x', 'today']);
  });
});

describe('what is on today', () => {
  const at = (items: object[], time: string) => happenings(items.map((x, i) => ({ id: `${i}`, title: `${i}`, day: '2027-01-01', ...x })) as any, '2027-01-01', +time.slice(0, 2) * 60 + +time.slice(3)).map(h => `${h.title} ${h.when}`);
  it('says what is soon, on now, later and all day, and leaves out what is over', () => {
    const day = [{}, { time: '19:00' }, { time: '09:30', endTime: '10:00' }, { time: '08:00' }, { time: '12:00', done: true }];
    expect(at(day, '09:10')).toEqual(['2 in 20 minutes, at 09:30', '1 at 19:00', '0 today']);
    expect(at(day, '09:45')).toEqual(['2 on now, until 10:00', '1 at 19:00', '0 today']);
    expect(at(day, '20:00')).toEqual(['0 today']);
  });
  it('follows things over midnight and over several days', () => {
    expect(at([{ time: '20:00', endTime: '06:00' }], '23:00')).toEqual(['0 on now']);
    expect(at([{ day: '2026-12-31', endDay: '2027-01-01', time: '20:00', endTime: '06:00' }], '05:00')).toEqual(['0 on now, until 06:00']);
    expect(at([{ day: '2026-12-31', endDay: '2027-01-01', time: '20:00', endTime: '06:00' }], '06:00')).toEqual([]);
    expect(at([{ day: '2026-12-31', endDay: '2027-01-03' }, { day: '2026-12-31' }, { day: '2027-01-02' }], '05:00')).toEqual(['0 today']);
  });
});

describe('quick links', () => {
  it('opens web pages, known programs and the laptop, and nothing else', () => {
    expect(targetOf('monzo.com')).toEqual({ type: 'web', href: 'https://monzo.com/' });
    expect(targetOf('steam://open/main')).toEqual({ type: 'program', href: 'steam://open/main' });
    expect(targetOf(laptopLink('Café "Nine" 50%'))).toEqual({ type: 'laptop', name: 'Café "Nine" 50%' });
    for (const bad of ['javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,x', 'file:///C:/x', 'search-ms:x', 'ms-msdt:/id', 'laptop:', 'laptop:%', 'spotify:a b', '']) expect(targetOf(bad), bad).toBeNull();
  });
  it('finds the right logo', () => {
    const best = (u: string) => logos.map(l => [fits(l.used, targetOf(u)!), l.used] as const).sort((a, b) => b[0] - a[0])[0];
    expect(best('https://calendar.google.com/x')[1]).toBe('calendar.google.com');
    expect(best('https://music.youtube.com')[1]).toBe('music.youtube.com');
    expect(best('https://connect.garmin.com/modern')[1]).toBe('garmin.com');
    expect(best('spotify:')[1]).toContain('spotify:');
    expect(best('https://notspotify.com')[0]).toBe(0);
    expect(ownIcons('http://router/')).toEqual([]);
  });
});
