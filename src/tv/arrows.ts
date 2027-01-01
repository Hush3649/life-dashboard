/** Moves the highlight with a remote's arrows, to the nearest button in that direction. */
const WAY: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
export interface Spot { left: number; top: number; right: number; bottom: number }
/** How far `b` is from `a` going one way, counting sideways distance double. Null when it is not that way at all. */
export const reach = (a: Spot, b: Spot, [x, y]: [number, number]): number | null => {
  const gap = (lo1: number, hi1: number, lo2: number, hi2: number) => Math.max(0, lo2 - hi1, lo1 - hi2);
  const ahead = x > 0 ? b.left - a.right : x < 0 ? a.left - b.right : y > 0 ? b.top - a.bottom : a.top - b.bottom;
  if (ahead < -4) return null;
  const aside = x ? gap(a.top, a.bottom, b.top, b.bottom) : gap(a.left, a.right, b.left, b.right);
  const off = x ? Math.abs(a.top + a.bottom - b.top - b.bottom) / 2 : Math.abs(a.left + a.right - b.left - b.right) / 2;
  return Math.max(0, ahead) + aside * 2 + off * .1;
};
export const moveHighlight = (key: string): boolean => {
  const way = WAY[key];
  if (!way) return false;
  const all = [...([...document.querySelectorAll('.tv-sheet')].at(-1) ?? document).querySelectorAll<HTMLElement>('button:not(:disabled)')].filter(b => b.getClientRects().length), from = document.activeElement;
  if (!(from instanceof HTMLElement) || !all.includes(from)) { (all.find(b => b.getAttribute('aria-pressed') === 'true') ?? all[0])?.focus(); return true; }
  const a = from.getBoundingClientRect();
  const best = all.flatMap(b => { const d = b === from ? null : reach(a, b.getBoundingClientRect(), way); return d === null ? [] : [{ b, d }]; }).sort((p, q) => p.d - q.d)[0];
  best?.b.focus();
  best?.b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return true;
};
