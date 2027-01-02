/**
 * Where each card goes. Columns are packed from the top, so no gaps are left between cards.
 * Everything here counts in steps. `per` is how many of them make one column: 2 on a computer, where a card can be half a column wide, and 1 on a phone.
 */
import type { HomeSpot } from '../../core/settings';

export const GAP = 14;
/** The narrowest a card may be at full size. Smaller cards fit more columns. */
export const MIN_WIDTH = 315;
export const SCALES = { small: 0.75, medium: 0.85, large: 1 } as const;
/** How big the contents of cards are, as a part of full size. */
export const scaleOf = (v: keyof typeof SCALES | number) => (typeof v === 'number' ? v : SCALES[v]);
export const SMALLEST = 0.5, BIGGEST = 1.5;
/** A width in columns as steps, never wider than the page. */
export const stepsOf = (size: number, cols: number, per: number) => Math.max(1, Math.min(cols * per, Math.round(size * per)));
const NUMBERS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
/** Every width there is room for, in columns. */
export const widths = (cols: number): { size: number; label: string }[] => [0.5, 1, 1.5, 2, 3, 4, 5, 6].filter(n => n <= cols)
  .map(size => ({ size, label: size === 0.5 ? 'Half a column' : size === 1.5 ? 'One and a half columns' : size === cols && cols > 1 ? 'The full width' : `${NUMBERS[size]} column${size > 1 ? 's' : ''}` }));
export const columnsFor = (width: number, scale = 1) => Math.max(1, Math.min(6, Math.floor((width + GAP) / (MIN_WIDTH * scale + GAP))));

export interface Box { id: string; /** Steps wide. */ size: number; /** Left out, it goes to the shortest column. */ col?: number; h: number }
export interface Place { id: string; col: number; size: number; top: number; h: number }

export const arrange = (boxes: readonly Box[], cols: number, gap = GAP, per = 1): Place[] => {
  const bottoms = Array<number>(cols).fill(0);
  const last = Array<Place | null>(cols).fill(null);
  return boxes.map(b => {
    const size = Math.min(b.size, cols);
    const topAt = (c: number) => Math.max(...bottoms.slice(c, c + size));
    let col = b.col !== undefined && b.col + size <= cols ? b.col : -1;
    if (col < 0) for (let c = col = 0; c + size <= cols; c += size % per ? 1 : per) if (topAt(c) < topAt(col)) col = c;
    const top = topAt(col);
    // A wide card under columns of different lengths would leave a hole. The card above grows to fill it.
    for (let c = col; c < col + size; c++) {
      const up = last[c];
      if (!up || bottoms[c] >= top || up.col < col || up.col + up.size > col + size) continue;
      if (last.slice(up.col, up.col + up.size).some(x => x !== up)) continue;
      up.h += top - bottoms[c];
      for (let k = up.col; k < up.col + up.size; k++) bottoms[k] = top;
    }
    const place: Place = { id: b.id, col, size, top, h: b.h };
    for (let c = col; c < col + size; c++) { bottoms[c] = top + b.h + gap; last[c] = place; }
    return place;
  });
};
export const heightOf = (places: readonly Place[]) => places.reduce((m, p) => Math.max(m, p.top + p.h), 0);

/** The order and column that put `card` nearest to a point, given the top left corner it is held at. `wide` is one step with its gap. */
export const nearest = (rest: readonly Box[], card: Box, cols: number, wide: number, x: number, y: number, per = 1): Box[] => {
  const size = Math.min(card.size, cols);
  let best: Box[] = [...rest, card], off = Infinity;
  for (let i = 0; i <= rest.length; i++) for (let col = 0; col + size <= cols; col += size % per ? 1 : per) {
    const order = [...rest.slice(0, i), { ...card, col }, ...rest.slice(i)];
    const p = arrange(order, cols, GAP, per)[i];
    const d = Math.hypot(p.col * wide - x, p.top - y);
    if (d < off - 0.5) { off = d; best = order; }
  }
  return best;
};

export type Way = 'up' | 'down' | 'left' | 'right' | 'top';
/** One step for the keyboard and the menu. Nothing comes back when there is nowhere to go. */
export const nudge = (boxes: readonly Box[], id: string, way: Way, cols: number, per = 1): Box[] | null => {
  const places = arrange(boxes, cols, GAP, per), me = places.find(p => p.id === id);
  if (!me) return null;
  const list = boxes.map(b => ({ ...b, col: places.find(p => p.id === b.id)!.col }));
  const at = list.findIndex(b => b.id === id), card = list[at], rest = list.filter(b => b.id !== id);
  if (way === 'left' || way === 'right') {
    const col = me.col + (way === 'left' ? -1 : 1) * (me.size % per ? 1 : per);
    return col < 0 || col + me.size > cols ? null : nearest(rest, { ...card, col }, cols, 1e5, col * 1e5, me.top, per);
  }
  const shares = (b: Box) => b.col! < me.col + me.size && b.col! + Math.min(b.size, cols) > me.col;
  if (way === 'top') return rest.slice(0, at).some(shares) ? [card, ...rest] : null;
  const over = way === 'up' ? rest.slice(0, at).findLastIndex(shares) : rest.findIndex((b, i) => i >= at && shares(b));
  if (over < 0) return null;
  const to = way === 'up' ? over : over + 1;
  return [...rest.slice(0, to), card, ...rest.slice(to)];
};

/** A card made wider or narrower where it stands. It moves left only when there is no room. */
export const widen = (boxes: readonly Box[], id: string, size: number, cols: number, per = 1): Box[] => {
  const at = arrange(boxes, cols, GAP, per);
  return boxes.map(b => {
    const col = at.find(p => p.id === b.id)!.col;
    return b.id === id ? { ...b, size, col: Math.floor(Math.min(col, cols - size) / (size % per ? 1 : per)) * (size % per ? 1 : per) } : { ...b, col };
  });
};

/** What to keep after a move: the order from top to bottom, and every card's column on a screen this wide. */
export const spotsFrom = (boxes: readonly Box[], cols: number, old: readonly HomeSpot[], per = 1): HomeSpot[] => {
  const was = new Map(old.map(s => [s.id, s]));
  // On one column the order is all there is to know.
  const now: HomeSpot[] = (cols === 1 ? arrange(boxes, 1) : arrange(boxes, cols, GAP, per).sort((a, b) => a.top - b.top || a.col - b.col))
    .map(p => ({ ...was.get(p.id), id: p.id, ...(cols > 1 ? { at: { ...was.get(p.id)?.at, [cols / per]: p.col / per } } : {}) }));
  // A card with nothing to show today keeps its place, after the one it used to follow.
  old.forEach((s, i) => { if (!now.some(n => n.id === s.id)) now.splice(i ? now.findIndex(n => n.id === old[i - 1].id) + 1 : 0, 0, s); });
  return now;
};
/**
 * Home in sections keeps its own widths, heights and columns, so the one board is as it was left when going back to it.
 * These two turn a saved card into the one to show, and back.
 */
const LOOK = ['size', 'tall', 'at'] as const;
const bare = (s: HomeSpot): HomeSpot => { const { size: _s, tall: _t, at: _a, ...rest } = s; return rest; };
/** The same card as it stands in a section, or in a tab. Each way of showing Home keeps sizes and places of its own. */
export const asPart = (s: HomeSpot, where: 'inPart' | 'inTab' = 'inPart'): HomeSpot => ({ ...bare(s), ...s[where] });
export const fromPart = (s: HomeSpot, was?: HomeSpot, where: 'inPart' | 'inTab' = 'inPart'): HomeSpot => {
  const pick = (x?: HomeSpot) => Object.fromEntries(LOOK.filter(k => x?.[k] !== undefined).map(k => [k, x![k]])), look = pick(s);
  const { [where]: _, ...rest } = bare(s);
  return { ...rest, ...pick(was), ...(Object.keys(look).length ? { [where]: look } : {}) };
};
/**
 * How many columns each section gets when small ones stand side by side. `need` is how wide all its cards are together, `widest` the widest one.
 * A section joins the row if at least half of it fits beside the others.
 */
export const spans = (parts: readonly { need: number; widest: number }[], cols: number): number[] => {
  let left = cols;
  return parts.map(p => {
    const want = Math.max(1, Math.min(cols, Math.ceil(p.need)));
    if (left < Math.max(Math.ceil(p.widest), Math.ceil(want / 2), 1) || want >= cols) left = cols;
    const got = Math.min(want, left);
    left -= got;
    if (left <= 0) left = cols;
    return got;
  });
};
/** Puts one section's cards back among all of them: they share out the places they had, and new ones follow the last. */
export const mergeSpots = (all: readonly HomeSpot[], part: readonly HomeSpot[]): HomeSpot[] => {
  const mine = new Set(part.map(s => s.id)), left = [...part], out = all.map(s => (mine.has(s.id) ? left.shift()! : s));
  if (!left.length) return out;
  const last = out.findLastIndex(s => mine.has(s.id));
  out.splice(last < 0 ? out.length : last + 1, 0, ...left);
  return out;
};
/** Saved cards that still exist, then the ones that come with the app and were not taken off. */
export const spotsNow = (saved: readonly HomeSpot[], off: readonly string[], known: (id: string) => boolean, standard: readonly string[]): HomeSpot[] => {
  const kept = saved.filter((s, i) => known(s.id) && saved.findIndex(x => x.id === s.id) === i);
  const fresh = standard.filter(id => !off.includes(id) && !kept.some(s => s.id === id)).map(id => ({ id }));
  // The home page's own cards start at the top, even on a page that was arranged before they existed.
  return [...fresh.filter(s => s.id.startsWith('own:')), ...kept, ...fresh.filter(s => !s.id.startsWith('own:'))];
};
