import { describe, expect, it } from 'vitest';
import { bounds, branch, neighbour, newSide, pack, paginate, placeMap, wrap, type MapNode, type Rect } from '../src/pages/research/layout';
import { ansi, writePdf } from '../src/pages/research/pdf';
import { chunks } from '../src/pages/research/mark';

const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const none = (list: Rect[]) => list.every((a, i) => list.slice(i + 1).every(b => !overlap(a, b)));
const measure = (s: string) => s.length * 7;

describe('placing blocks', () => {
  const sizes = Array.from({ length: 40 }, (_, i) => ({ w: 200 + (i % 4) * 90, h: 100 + (i % 7) * 60 }));
  it('never overlaps, with or without blocks already there', () => {
    const taken = [{ x: -300, y: 40, w: 500, h: 300 }, { x: 420, y: -80, w: 200, h: 90 }];
    expect(none(pack(sizes))).toBe(true);
    expect(none([...taken, ...pack(sizes, taken)])).toBe(true);
  });
  it('fits a block wider than the usual width', () => expect(pack([{ w: 4000, h: 10 }, { w: 50, h: 10 }])).toHaveLength(2));
  it('splits into pages without cutting a block', () => {
    const page = { w: 700, h: 1000, gap: 16, first: 80 };
    const items = [{ h: 300, wide: false }, { h: 500, wide: false }, { h: 400, wide: true }, { h: 2400, wide: false }, { h: 100, wide: false }, { h: 90, wide: true }];
    const { placed, heights } = paginate(items, page);
    for (const p of placed) expect(p.y + p.h).toBeLessThanOrEqual(heights[p.page]);
    heights.forEach((_, n) => expect(none(placed.filter(p => p.page === n))).toBe(true));
    expect(placed[0].y).toBe(80);
    expect(Math.max(...heights)).toBe(2400);
  });
});
describe('mind map', () => {
  const nodes: MapNode[] = [
    { id: 'r', parent: null, text: 'Root' }, { id: 'a', parent: 'r', text: 'A', side: 'right' }, { id: 'b', parent: 'r', text: 'B', side: 'left' },
    ...['a1', 'a2', 'a3'].map(id => ({ id, parent: 'a', text: `${id} with a good deal more to say about itself than that` })), { id: 'b1', parent: 'b', text: 'b1' },
  ];
  it('keeps ideas apart and on their side', () => {
    const all = placeMap(nodes, measure);
    expect(all).toHaveLength(nodes.length);
    expect(none(all)).toBe(true);
    const at = (id: string) => all.find(p => p.node.id === id)!;
    expect(at('a1').x).toBeGreaterThan(at('a').x);
    expect(at('b1').x).toBeLessThan(at('b').x);
  });
  it('moves a branch with its parent', () => {
    const was = placeMap(nodes, measure), now = placeMap(nodes.map(n => (n.id === 'a' ? { ...n, dx: 50, dy: -30 } : n)), measure);
    for (const [i, p] of was.entries()) expect(now[i].x - p.x).toBe(branch(nodes, 'a').has(p.node.id) ? 50 : 0);
  });
  it('balances sides, finds neighbours and wraps', () => {
    expect(newSide([...nodes, { id: 'c', parent: 'r', text: '', side: 'right' }], 'r')).toBe('left');
    const all = placeMap(nodes, measure);
    expect(neighbour(all, 'r', 'ArrowRight')).toBe('a');
    expect(neighbour(all, 'a1', 'ArrowDown')).toBe('a2');
    expect(wrap('a'.repeat(100), measure).every(l => measure(l) <= 210)).toBe(true);
    expect(wrap('a'.repeat(100), measure).join('')).toBe('a'.repeat(100));
  });
});
it('reads light formatting', () => {
  expect(chunks('# Title\nHello\nthere\n\n- a\n- b\n\n1. one\n2. two').map(c => [c.type, c.lines.length])).toEqual([['h', 1], ['p', 2], ['ul', 2], ['ol', 2]]);
  expect(chunks('5 - 3 = 2')[0].type).toBe('p');
});
it('writes a PDF whose index points at its objects', async () => {
  expect(ansi('£5 – “ok” 你')).toEqual([0xa3, 53, 32, 0x96, 32, 0x93, 111, 107, 0x94, 32]);
  const page = { w: 794, h: 1123, jpeg: new Uint8Array([1, 2, 255]), pxW: 1, pxH: 1, words: [], links: [] };
  const text = new TextDecoder('latin1').decode(await writePdf('Tést', [page, page]).arrayBuffer());
  const rows = [...text.matchAll(/^(\d{10}) 00000 n $/gm)].map(m => +m[1]);
  expect(rows).toHaveLength(10);
  rows.forEach((at, i) => expect(text.slice(at, at + 8)).toContain(`${i + 1} 0 obj`));
  expect(bounds([])).toBeNull();
});
