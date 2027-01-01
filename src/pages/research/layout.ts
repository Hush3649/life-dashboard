/** Working out where things go. No page or storage code here, so it can be tested on its own. */
export interface Size { w: number; h: number }
export interface Rect extends Size { x: number; y: number }
export const SNAP = 8;
export const snap = (n: number) => Math.round(n / SNAP) * SNAP;
const GAP = 24;

const hits = (a: Rect, b: Rect) => a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP;
export const bounds = (list: readonly Rect[]): Rect | null => {
  if (!list.length) return null;
  const x = Math.min(...list.map(r => r.x)), y = Math.min(...list.map(r => r.y));
  return { x, y, w: Math.max(...list.map(r => r.x + r.w)) - x, h: Math.max(...list.map(r => r.y + r.h)) - y };
};
/** Puts each size in the highest, then leftmost, gap around what is already there. */
export const pack = (sizes: readonly Size[], taken: readonly Rect[] = []): Rect[] => {
  const all = [...taken];
  const from = bounds(taken) ?? { x: 0, y: 0, w: 0, h: 0 };
  const area = [...taken, ...sizes].reduce((n, r) => n + (r.w + GAP) * (r.h + GAP), 0);
  const width = Math.max(1200, from.w, Math.sqrt(area * 2), ...sizes.map(s => s.w));
  const up = (n: number) => Math.ceil(n / SNAP) * SNAP;
  return sizes.map(s => {
    const xs = [...new Set([from.x, ...all.map(r => up(r.x + r.w + GAP))])].filter(x => x >= from.x && x + s.w <= from.x + width).sort((a, b) => a - b);
    const ys = [...new Set([from.y, ...all.map(r => up(r.y + r.h + GAP))])].sort((a, b) => a - b);
    for (const y of ys) for (const x of xs) {
      const r = { x, y, ...s };
      if (!all.some(o => hits(r, o))) { all.push(r); return r; }
    }
    throw new Error('unreachable: the row below everything is always free');
  });
};

/** Places blocks on A4-shaped pages, two columns, never cutting one. A block taller than a page gets a longer page. */
export const paginate = (items: readonly { h: number; wide: boolean }[], page: { w: number; h: number; gap: number; first: number }) => {
  const col = (page.w - page.gap) / 2;
  const out: (Rect & { page: number })[] = [];
  const heights: number[] = [page.h];
  let n = 0, tops = [page.first, page.first];
  for (const i of items) {
    const at = () => (i.wide ? Math.max(...tops) : Math.min(...tops));
    if (at() + i.h > page.h && Math.max(...tops) > (n ? 0 : page.first)) { n++; heights.push(page.h); tops = [0, 0]; }
    const y = at();
    const c = i.wide || tops[0] <= tops[1] ? 0 : 1;
    out.push({ page: n, x: c * (col + page.gap), y, w: i.wide ? page.w : col, h: i.h });
    const end = y + i.h;
    if (i.wide) tops = [end + page.gap, end + page.gap]; else tops[c] = end + page.gap;
    heights[n] = Math.max(heights[n], end);
  }
  return { placed: out, heights };
};

/* ---------- Mind map ---------- */
export interface MapNode {
  id: string;
  parent: string | null;
  text: string;
  /** Which side of the middle a main branch sits on. */
  side?: 'left' | 'right';
  tint?: string;
  /** How far it was dragged from its tidy place. Its own branches move with it. */
  dx?: number;
  dy?: number;
}
export interface Placed extends Rect { node: MapNode; lines: string[]; tint: string; side: 'left' | 'right'; from: Placed | null }
export const LINE = 20;
const PAD = 12, MAX_TEXT = 210, ACROSS = 52, DOWN = 14;

export const wrap = (text: string, measure: (s: string) => number, max = MAX_TEXT): string[] => {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (let word of para.split(/\s+/).filter(Boolean)) {
      if (line && measure(`${line} ${word}`) > max) { lines.push(line); line = ''; }
      // A single word that is too long, such as a web address, is cut into pieces.
      while (measure(word) > max && word.length > 1) {
        let k = word.length - 1;
        while (k > 1 && measure(word.slice(0, k)) > max) k--;
        lines.push(word.slice(0, k));
        word = word.slice(k);
      }
      line = line ? `${line} ${word}` : word;
    }
    lines.push(line);
  }
  return lines;
};
export const childrenOf = (nodes: readonly MapNode[], id: string) => nodes.filter(n => n.parent === id);
/** The node and everything under it. */
export const branch = (nodes: readonly MapNode[], id: string): Set<string> => {
  const got = new Set([id]);
  for (let size = 0; size !== got.size;) {
    size = got.size;
    for (const n of nodes) if (n.parent && got.has(n.parent)) got.add(n.id);
  }
  return got;
};
export const newSide = (nodes: readonly MapNode[], root: string): 'left' | 'right' => {
  const main = childrenOf(nodes, root);
  return main.filter(n => n.side === 'left').length < main.filter(n => n.side !== 'left').length ? 'left' : 'right';
};
export const BRANCH_TINTS = ['accent', 'amber', 'green'];

export const placeMap = (nodes: readonly MapNode[], measure: (s: string, bold: boolean) => number): Placed[] => {
  const root = nodes.find(n => !n.parent);
  if (!root) return [];
  const sized = new Map(nodes.map(n => {
    const m = (s: string) => measure(s, n === root);
    const lines = wrap(n.text || ' ', m);
    return [n.id, { lines, w: Math.ceil(Math.max(40, ...lines.map(m))) + PAD * 2, h: lines.length * LINE + 16 }] as const;
  }));
  const kids = new Map(nodes.map(n => [n.id, childrenOf(nodes, n.id)] as const));
  const tall = new Map<string, number>();
  const height = (id: string): number => {
    let t = tall.get(id);
    if (t === undefined) tall.set(id, (t = Math.max(sized.get(id)!.h, stack(kids.get(id)!))));
    return t;
  };
  const stack = (list: readonly MapNode[]) => list.reduce((n, k) => n + height(k.id) + DOWN, -DOWN);
  const out: Placed[] = [];
  const put = (n: MapNode, cx: number, cy: number, side: 'left' | 'right', tint: string, from: Placed | null) => {
    const s = sized.get(n.id)!;
    const x = (from ? (side === 'right' ? cx : cx - s.w) : cx - s.w / 2) + (from ? n.dx ?? 0 : 0);
    const mid = cy + (from ? n.dy ?? 0 : 0);
    const me: Placed = { ...s, x, y: mid - s.h / 2, node: n, side, tint, from };
    out.push(me);
    for (const way of ['right', 'left'] as const) {
      const list = from ? (way === side ? kids.get(n.id)! : []) : kids.get(n.id)!.filter(k => (k.side ?? 'right') === way);
      let y = mid - stack(list) / 2;
      for (const k of list) {
        const t = k.tint ?? (from ? tint : BRANCH_TINTS[kids.get(n.id)!.indexOf(k) % 3]);
        put(k, way === 'right' ? x + s.w + ACROSS : x - ACROSS, y + height(k.id) / 2, way, t, me);
        y += height(k.id) + DOWN;
      }
    }
  };
  put(root, 0, 0, 'right', root.tint ?? 'plain', null);
  return out;
};
export const edgePath = (p: Placed) => {
  const f = p.from!;
  const right = p.x + p.w / 2 > f.x + f.w / 2;
  const x1 = right ? f.x + f.w : f.x, y1 = f.y + f.h / 2;
  const x2 = right ? p.x : p.x + p.w, y2 = p.y + p.h / 2;
  const mid = Math.round((x1 + x2) / 2);
  return `M${x1} ${y1}H${mid}V${y2}H${x2}`;
};
/** The nearest node in a direction, for the arrow keys. */
export const neighbour = (all: readonly Placed[], id: string, key: string): string | null => {
  const me = all.find(p => p.node.id === id);
  if (!me) return null;
  const c = (p: Rect) => ({ x: p.x + p.w / 2, y: p.y + p.h / 2 });
  const a = c(me);
  let best: string | null = null, low = Infinity;
  for (const p of all) {
    const b = c(p);
    const [along, off] = { ArrowRight: [b.x - a.x, b.y - a.y], ArrowLeft: [a.x - b.x, b.y - a.y], ArrowDown: [b.y - a.y, b.x - a.x], ArrowUp: [a.y - b.y, b.x - a.x] }[key] ?? [0, 0];
    const cost = along + Math.abs(off) * 2;
    if (p !== me && along > 4 && cost < low) { low = cost; best = p.node.id; }
  }
  return best;
};
