/** What a television shows and where. Shared by the television, which draws it, and by Settings, where it can be arranged from a phone or computer. */
export interface Placed { id: string; w: number; h: number }
export type Size = 'large' | 'medium' | 'small';
export interface Dim { on: boolean; from: string; to: string; level: number }
export interface Layout { size: Size; cols: number; cards: Placed[]; /** An id from VIEWS, '' for the dashboard's own background, or 'auto'. */ view: string; dim: Dim }

export interface CardInfo { id: string; name: string; icon: string; tint: string; /** It needs one of these ticked. */ needs?: string[]; w: number; h: number }
export const CARDS: CardInfo[] = [
  { id: 'next', name: 'Now and next', icon: 'clock', tint: 'blue', needs: ['calendar'], w: 2, h: 1 },
  { id: 'steps', name: 'Steps', icon: 'footprints', tint: 'green', needs: ['health'], w: 1, h: 1 },
  { id: 'today', name: 'Today and tomorrow', icon: 'calendar', tint: 'blue', needs: ['calendar', 'fitness', 'todo', 'home', 'countdowns'], w: 2, h: 2 },
  { id: 'sleep', name: 'Sleep', icon: 'moon', tint: 'purple', needs: ['health'], w: 1, h: 1 },
  { id: 'goals', name: 'Goals and level', icon: 'target', tint: 'yellow', needs: ['goals'], w: 1, h: 1 },
  { id: 'training', name: 'Training', icon: 'dumbbell', tint: 'orange', needs: ['fitness'], w: 1, h: 1 },
  { id: 'runs', name: 'Distance by week', icon: 'route', tint: 'teal', needs: ['fitness', 'health'], w: 1, h: 1 },
  { id: 'cat', name: 'Cat corner', icon: 'paw-print', tint: 'pink', w: 1, h: 1 },
  { id: 'week', name: 'Week ahead', icon: 'calendar-days', tint: 'blue', needs: ['calendar', 'fitness'], w: 2, h: 2 },
  { id: 'forecast', name: 'Weather ahead', icon: 'cloud-sun', tint: 'blue', w: 1, h: 1 },
  { id: 'burn', name: 'Calories burnt', icon: 'flame', tint: 'red', needs: ['health'], w: 1, h: 1 },
  { id: 'month', name: 'Month', icon: 'calendar', tint: 'yellow', needs: ['calendar', 'fitness'], w: 1, h: 2 },
  { id: 'photo', name: 'View of Edinburgh', icon: 'image', tint: 'teal', w: 2, h: 2 },
  { id: 'activity', name: 'Active this week', icon: 'activity', tint: 'orange', needs: ['health'], w: 1, h: 1 },
  { id: 'countdowns', name: 'Countdowns', icon: 'hourglass', tint: 'pink', needs: ['countdowns'], w: 1, h: 1 },
  { id: 'home', name: 'Around the home', icon: 'wrench', tint: 'teal', needs: ['home'], w: 1, h: 1 },
  { id: 'todo', name: 'To do', icon: 'todo', tint: 'purple', needs: ['todo'], w: 1, h: 1 },
  { id: 'shopping', name: 'Shopping', icon: 'shopping-basket', tint: 'green', needs: ['shopping'], w: 1, h: 1 },
  { id: 'energy', name: 'Energy', icon: 'zap', tint: 'yellow', needs: ['energy'], w: 1, h: 1 },
];
export const cardInfo = (id: string) => CARDS.find(c => c.id === id)!;
export const allowed = (id: string, parts: readonly string[]) => { const n = cardInfo(id).needs; return !n || n.some(p => parts.includes(p)); };

/** `unit` scales everything on the board; a smaller unit leaves room for more rows. `most` keeps columns wide enough to read. */
export const SIZES: Record<Size, { name: string; unit: number; rows: number; cols: number; most: number }> = {
  large: { name: 'Large', unit: 1, rows: 3, cols: 2, most: 3 },
  medium: { name: 'Medium', unit: .8, rows: 4, cols: 3, most: 4 },
  small: { name: 'Small', unit: .65, rows: 5, cols: 4, most: 5 },
};
export const SIZE_IDS = Object.keys(SIZES) as Size[];
/** Edinburgh, from art/edinburgh. */
export const VIEWS = [
  { id: 'dugald', name: 'Calton Hill' }, { id: 'arthur', name: 'Arthur’s Seat' }, { id: 'dean', name: 'Dean Village' }, { id: 'dawn', name: 'Pink dawn' },
  { id: 'dusk', name: 'Castle at dusk' }, { id: 'night', name: 'Castle at night' }, { id: 'snow', name: 'Snow' },
];
const pictures = import.meta.glob<string>('../art/edinburgh/*.webp', { eager: true, import: 'default', query: '?url' });
export const viewPicture = (id: string, small = false) => pictures[`../art/edinburgh/${id}${small ? '-small' : ''}.webp`];
export const LEVELS = [{ value: .35, name: 'A little' }, { value: .55, name: 'Half' }, { value: .8, name: 'Very dark' }];

export const fresh = (): Layout => ({ size: 'medium', cols: 3, cards: CARDS.map(({ id, w, h }) => ({ id, w, h })), view: 'auto', dim: { on: false, from: '22:30', to: '07:00', level: .55 } });
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const whole = (n: unknown, lo: number, hi: number, or: number) => (Number.isInteger(n) && (n as number) >= lo && (n as number) <= hi ? n as number : or);
/** Makes sense of whatever was saved, by this version or another. */
export const readLayout = (x: any): Layout => {
  const f = fresh();
  if (!x || typeof x !== 'object') return f;
  const size: Size = SIZE_IDS.includes(x.size) ? x.size : f.size, seen = new Set<string>();
  const cards = Array.isArray(x.cards) ? x.cards.flatMap((c: any) => {
    const info = CARDS.find(i => i.id === c?.id);
    if (!info || seen.has(info.id)) return [];
    seen.add(info.id);
    return [{ id: info.id, w: whole(c.w, 1, 5, info.w), h: whole(c.h, 1, 5, info.h) }];
  }) : f.cards;
  const d = x.dim ?? {};
  return { size, cols: whole(x.cols, 1, SIZES[size].most, SIZES[size].cols), cards, view: x.view === '' || x.view === 'auto' || VIEWS.some(v => v.id === x.view) ? x.view : f.view,
    dim: { on: d.on === true, from: TIME.test(d.from) ? d.from : f.dim.from, to: TIME.test(d.to) ? d.to : f.dim.to, level: LEVELS.some(l => l.value === d.level) ? d.level : f.dim.level } };
};

export interface Spot extends Placed { page: number; x: number; y: number }
/** Puts the cards in order into the first gap they fit, page after page, then lets them grow into what is left over. */
export const pack = (cards: readonly Placed[], cols: number, rows: number): Spot[] => {
  const pages: boolean[][] = [], out: Spot[] = [];
  const free = (p: boolean[], x: number, y: number, w: number, h: number) => {
    if (x + w > cols || y + h > rows) return false;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (p[j * cols + i]) return false;
    return true;
  };
  const take = (p: boolean[], x: number, y: number, w: number, h: number) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) p[j * cols + i] = true; };
  next: for (const c of cards) {
    const w = Math.min(c.w, cols), h = Math.min(c.h, rows);
    for (let n = 0; ; n++) {
      const p = (pages[n] ??= []);
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (free(p, x, y, w, h)) { take(p, x, y, w, h); out.push({ id: c.id, w, h, page: n, x, y }); continue next; }
    }
  }
  for (const s of out) {
    const p = pages[s.page];
    while (free(p, s.x, s.y + s.h, s.w, 1)) { take(p, s.x, s.y + s.h, s.w, 1); s.h++; }
    while (free(p, s.x + s.w, s.y, 1, s.h)) { take(p, s.x + s.w, s.y, 1, s.h); s.w++; }
  }
  return out;
};
/** How many lines of text fit in a card this many rows high. */
export const linesIn = (size: Size, h: number) => { const { unit, rows } = SIZES[size], row = (27.9 / unit - .9 * (rows - 1)) / rows; return Math.floor((row * h + .9 * (h - 1) - 2.8) / 1.42); };

/* ---------- Changes ---------- */
export const move = (l: Layout, id: string, by: number): Layout => {
  const from = l.cards.findIndex(c => c.id === id), to = Math.max(0, Math.min(l.cards.length - 1, from + by)), cards = [...l.cards];
  cards.splice(to, 0, ...cards.splice(from, 1));
  return { ...l, cards };
};
export const grow = (l: Layout, id: string, w: number, h: number): Layout =>
  ({ ...l, cards: l.cards.map(c => (c.id === id ? { ...c, w: Math.max(1, Math.min(l.cols, Math.min(c.w, l.cols) + w)), h: Math.max(1, Math.min(SIZES[l.size].rows, Math.min(c.h, SIZES[l.size].rows) + h)) } : c)) });
export const drop = (l: Layout, id: string): Layout => ({ ...l, cards: l.cards.filter(c => c.id !== id) });
export const add = (l: Layout, id: string): Layout => { const { w, h } = cardInfo(id); return { ...l, cards: [{ id, w, h }, ...l.cards.filter(c => c.id !== id)] }; };
export const resize = (l: Layout, size: Size): Layout => ({ ...l, size, cols: SIZES[size].cols });

/** Whether a time of day, as minutes, falls in the dim hours. They usually run past midnight. */
export const isDim = (d: Dim, minutes: number) => {
  const m = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3), a = m(d.from), b = m(d.to);
  return d.on && (a <= b ? minutes >= a && minutes < b : minutes >= a || minutes < b);
};
/** The view that suits the sky outside. In clear daylight it changes from day to day. */
export const viewFor = (view: string, sort: string | null, phase: string, day: number) =>
  view !== 'auto' ? view : sort === 'snow' ? 'snow' : phase === 'night' ? (day % 2 ? 'night' : 'dusk') : phase === 'dusk' ? 'dusk' : phase === 'dawn' ? 'dawn' : ['dugald', 'arthur', 'dean'][day % 3];
