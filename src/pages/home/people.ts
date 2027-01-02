/**
 * The people on the home picture: how they look, and what they do with their time. What each stands for is in folk.ts.
 * They go about by themselves, and now and then one of them sees to the cat. No browser parts in here.
 */
import { blend, num, type Colours, type Night } from './island';
import type { Put } from './alive';

export type Who = 'fisher' | 'runner' | 'postie' | 'builder' | 'gardener' | 'keeper';
/** What is true today, which decides how they spend it. */
export interface Facts {
  /** Money was put by lately: the fisherman lands a catch. */
  caught: boolean;
  /** Training is planned for today, or done. */
  training: boolean;
  /** Thoughts waiting to be sorted: the postie's bag. */
  thoughts: number;
  building: boolean;
  /** A goal was reached today. */
  party: boolean;
}
type Spot = [x: number, y: number];
export type Pose = 'stand' | 'walk' | 'run' | 'sit' | 'fish' | 'catch' | 'hammer' | 'water' | 'stretch' | 'wave' | 'read' | 'look' | 'stroke' | 'feed';
type Step = { to: Spot; free?: boolean } | { do: Pose; for: number; right?: boolean };
export interface Person { who: Who; x: number; y: number; right: boolean; pose: Pose; left: number; todo: Step[]; /** Off to see the cat, and since when. */ cat?: number }

/** The ground they have: a road to follow and the places they go to. */
export interface Ground {
  road: (x: number) => number;
  from: number; to: number;
  /** Doors the postie calls at, and gardens to water. */
  doors: Spot[]; beds: Spot[];
  site?: Spot; jetty?: Spot; islet?: Spot; gym?: Spot;
}
export interface CatAt { x: number; y: number; half: number; still: boolean }
export type Care = (how: 'wait' | 'stroke' | 'feed') => void;

const any = <T,>(l: readonly T[]): T => l[Math.floor(Math.random() * l.length)];
const some = (a: number, b: number) => Math.round(a + Math.random() * (b - a));

/** What someone does next when there is nothing left to do. */
const next = (p: Person, g: Ground, f: Facts): Step[] => {
  const stroll: Step[] = [{ to: [some(g.from, g.to), NaN] }, { do: 'stand', for: some(25, 60) }];
  switch (p.who) {
    case 'fisher':
      if (!g.jetty) return [...stroll, { do: 'look', for: 40 }];
      return f.caught ? [{ do: 'fish', for: some(90, 170), right: false }, { do: 'catch', for: 42, right: false }] : [{ do: 'fish', for: some(200, 320), right: false }, { do: 'look', for: 40, right: false }];
    case 'runner':
      if (f.training) return [{ to: [p.x < (g.from + g.to) / 2 ? g.to - 6 : g.from + 6, NaN] }, { do: 'stretch', for: some(30, 60) }];
      return Math.random() < 0.5 && g.gym ? [{ to: g.gym }, { do: 'stretch', for: some(60, 120) }, { do: 'stand', for: 40 }] : stroll;
    case 'postie': return [{ to: any(g.doors) }, { do: 'read', for: some(28, 50) }];
    case 'builder':
      if (!g.site) return [...stroll, { do: 'hammer', for: 40 }];
      if (!f.building) return [{ to: [g.site[0] + 24, g.site[1]] }, { do: 'sit', for: some(150, 260), right: false }, { do: 'stand', for: 40 }];
      return [{ to: [g.site[0] + any([-17, 17]), g.site[1] + 1] }, { do: 'hammer', for: some(50, 110), right: p.x < g.site[0] }, { do: 'look', for: 26 }];
    case 'gardener': return [{ to: any(g.beds) }, { do: 'water', for: some(50, 90), right: true }, { do: 'stand', for: 20 }];
    case 'keeper': return g.islet ? [{ to: [g.islet[0] + some(-9, 11), g.islet[1] + some(-1, 2)], free: true }, { do: any(['look', 'stand', 'look'] as const), for: some(60, 140) }] : stroll;
  }
};
/** Who may leave what they are doing to see the cat. */
const MINDERS: Who[] = ['postie', 'gardener', 'builder', 'runner'];

export const startPeople = (g: Ground): Person[] => {
  const at: Record<Who, Spot | undefined> = { fisher: g.jetty ?? [g.from + 30, NaN], runner: g.gym ?? [g.from + 90, NaN], postie: g.doors[1] ?? g.doors[0], builder: g.site ? [g.site[0] + 17, g.site[1] + 1] : [g.to - 60, NaN], gardener: g.beds.at(-1), keeper: g.islet };
  return (Object.keys(at) as Who[]).filter(who => at[who]).map(who => { const [x, y] = at[who]!; return { who, x, y: Number.isNaN(y) ? g.road(x) : y, right: who === 'builder' ? false : who !== 'fisher', pose: who === 'fisher' ? 'fish' : 'stand', left: some(10, 50), todo: [] }; });
};
const toward = (a: number, b: number, by: number) => (Math.abs(b - a) <= by ? b : a + Math.sign(b - a) * by);

/** One frame of everyone's life. `cat` is where he is, and null while he is away or wants to be left alone. */
export const livePeople = (all: Person[], g: Ground, f: Facts, tick: number, cat: CatAt | null, care: Care) => {
  if (cat && tick % 1600 === 160 && !all.some(p => p.cat !== undefined)) {
    const free = all.filter(p => MINDERS.includes(p.who) && !(p.who === 'runner' && f.training));
    const p = free.sort((a, b) => Math.abs(a.x - cat.x) - Math.abs(b.x - cat.x))[Math.random() < 0.6 ? 0 : 1] ?? free[0];
    if (p) { p.cat = tick; p.todo = []; p.left = 0; }
  }
  for (const p of all) {
    if (p.left > 0) { p.left--; continue; }
    if (p.cat !== undefined && !p.todo.length) {
      if (!cat || tick - p.cat > 900) { delete p.cat; continue; }
      const side = p.x < cat.x ? -1 : 1, x = Math.max(g.from, Math.min(g.to, cat.x + side * (cat.half + 3)));
      if (Math.abs(p.x - cat.x) < cat.half + 26 && !cat.still) care('wait');
      if (Math.abs(p.x - x) < 2 && Math.abs(p.y - cat.y) < 2.5) {
        const how = Math.random() < 0.5 ? 'feed' : 'stroke';
        care(how); p.right = side < 0; p.pose = how; p.left = how === 'feed' ? 48 : 40; delete p.cat;
      } else step(p, [x, cat.y], g, 0.75);
      continue;
    }
    if (!p.todo.length) p.todo = next(p, g, f);
    const s = p.todo[0];
    if ('do' in s) { p.pose = s.do; p.left = s.for; if (s.right !== undefined) p.right = s.right; p.todo.shift(); continue; }
    const fast = p.who === 'runner' && f.training, [x, y] = s.to;
    if (s.free) { if (Math.abs(p.x - x) > 0.3) p.right = x > p.x; p.x = toward(p.x, x, 0.3); p.y = toward(p.y, y, 0.1); p.pose = 'walk'; if (p.x === x && p.y === y) p.todo.shift(); } else if (step(p, [x, Number.isNaN(y) ? g.road(x) : y], g, fast ? 1.25 : 0.45)) p.todo.shift();
  }
};
/** Along the road, and off it only at the end. Says when it is there. */
const step = (p: Person, [x, y]: Spot, g: Ground, speed: number): boolean => {
  const far = Math.abs(p.x - x), near = far < 14;
  if (far > 0.3) p.right = x > p.x;
  p.x = toward(p.x, x, speed);
  p.y = toward(p.y, near ? y : g.road(p.x), speed * (near ? 1 : 0.8));
  p.pose = speed > 1 ? 'run' : 'walk';
  return p.x === x && p.y === y;
};
/** Someone the person tapped stops and waves. */
export const greet = (p: Person, ticks: number) => { p.pose = p.pose === 'fish' || p.pose === 'sit' ? p.pose : 'wave'; p.left = ticks; };
export const personAt = (all: Person[], x: number, y: number): Person | undefined =>
  all.filter(p => Math.abs(p.x - x) < 9 && y > p.y - 18 && y < p.y + 5).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];

/* ---------- How they look ---------- */
interface Look { skin: string; hair: string; top: string; legs: string; hat?: string; brim?: boolean; beard?: string }
const LOOKS: Record<Who, Look> = {
  fisher: { skin: '#e9b48c', hair: '#d8d3c8', top: '#f2c230', legs: '#3f5a78', hat: '#f2c230', brim: true, beard: '#d8d3c8' },
  runner: { skin: '#a8703f', hair: '#2a1c16', top: '#21d0c3', legs: '#32405f', hat: '#ff5a5f' },
  postie: { skin: '#f0c4a0', hair: '#8a4a24', top: '#e2443e', legs: '#2c3350', hat: '#e2443e' },
  builder: { skin: '#c98d5e', hair: '#3a261a', top: '#ff8a2a', legs: '#4d5b73', hat: '#f6f1e4', brim: true },
  gardener: { skin: '#7c4a2c', hair: '#1f1512', top: '#63b85a', legs: '#6a5136', hat: '#e3c27a', brim: true },
  keeper: { skin: '#efc3a0', hair: '#f2efe8', top: '#4a6fd0', legs: '#28304c', hat: '#2f4a9e', beard: '#f2efe8' },
};
const WET: Night[] = ['rain', 'storm'];
/** Draws someone, twelve pixels tall, with their feet at y. Whatever stands nearer hides them. */
export const drawPerson = (put: Put, p: Person, c: Colours, night: Night, f: Facts, tick: number) => {
  const l = LOOKS[p.who], dim = night === 'dawn' ? 0.04 : night === 'snow' ? 0.1 : 0.16, tone = (h: string) => blend(num(h), c.near, dim), dark = (k: number) => blend(k, c.dark, 0.38);
  const x = Math.round(p.x), y = Math.round(p.y), dir = p.right ? 1 : -1, t = tick + p.who.length * 7;
  const skin = tone(l.skin), top = tone(l.top), legs = tone(l.legs), hair = tone(l.hair);
  const moving = p.pose === 'walk' || p.pose === 'run', seated = p.pose === 'sit' || p.pose === 'fish' || p.pose === 'catch', bends = p.pose === 'stroke' || p.pose === 'feed' || p.pose === 'water';
  /** Across from the middle the way they face, up from the feet, wide, tall. */
  const box = (a: number, b: number, w: number, h: number, k: number, s = 1) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + dir * (a + i), y - b - j, k, s, y); };
  // A soft shadow keeps them on the ground
  for (let i = -3; i <= 3; i++) put(x + i, y + 1, c.dark, 0.3, y);
  const gait = Math.floor(t / (p.pose === 'run' ? 1 : 2)) % 4, up = moving && gait % 2 ? 1 : 0, sink = seated ? -2 : bends ? -1 : 0, lean = p.pose === 'run' || bends ? 1 : 0;
  if (seated) box(0, 0, 4, 1, legs), box(3, -2, 1, 2, legs);
  else if (moving) { const a = [[-2, 1], [-1, 0], [1, -2], [0, -1]][gait]; box(a[0], 0, 1, 3, dark(legs)); box(a[1], gait % 2 ? 1 : 0, 1, 3, legs); } else if (p.pose === 'stretch') { box(-1, 0, 1, 3, legs); const s = Math.sin(t / 9) > 0; box(1, 0, 1, s ? 2 : 3, legs); if (s) box(2, 1, 2, 1, legs); } else { box(-1, 0, 1, 3, legs); box(1, 0, 1, 3, dark(legs)); }
  const b = 3 + sink + up; // the bottom of the coat
  box(-2 + (lean ? 1 : 0), b, 4, 4, top); box(-2 + (lean ? 1 : 0), b, 1, 4, dark(top));
  if (p.who === 'builder' || p.who === 'fisher') box(-1, b + 1, 3, 1, blend(top, c.lamp, 0.7));
  if (p.who === 'gardener') box(-1, b, 3, 2, legs);
  const h = b + 4, a = lean; // the head
  box(-2 + a, h, 4, 4, skin); box(-2 + a, h, 1, 4, hair); box(-2 + a, h + 3, 4, 1, hair); if (l.beard) box(0 + a, h, 2, 1, tone(l.beard));
  if (!(t % 47 < 2)) box(1 + a, h + 2, 1, 1, c.dark);
  if (l.hat) { const k = tone(l.hat); if (p.who === 'runner') box(-2 + a, h + 2, 2, 1, k); else { box(-2 + a, h + 3, 4, 2, k); if (l.brim) box(-3 + a, h + 3, 6, 1, dark(k)); else box(1 + a, h + 3, 2, 1, dark(k)); } }
  const arm = dark(top), wood = blend(num('#b98a55'), c.near, dim);
  switch (p.pose) {
    case 'wave': { const s = Math.floor(t / 3) % 2; box(2, b + 3, 1, 2, arm); box(2 + s, b + 5, 1, 2, skin); break; }
    case 'hammer': { const s = t % 8 < 4; box(2, b + 2, 2, 1, arm); if (s) { box(4, b + 2, 1, 4, wood); box(3, b + 6, 3, 2, c.shore); } else { box(4, b + 1, 4, 1, wood); box(7, b, 2, 3, c.shore); if (t % 8 === 4) for (const [u, v] of [[10, 3], [10, 0], [9, 5]]) box(u, b + v, 1, 1, c.lamp); } break; }
    case 'water': { box(2, b + 1, 2, 1, arm); box(4, b, 3, 2, c.cool); box(7, b + 1, 1, 1, c.cool); for (let j = 0; j < 3; j++) box(8 + (j > 1 ? 1 : 0), b - ((j * 2 + t) % 5), 1, 1, c.cool, 0.8); break; }
    case 'read': box(2, b + 2, 2, 1, arm); box(3, b + 2, 3, 2, c.shore); break;
    case 'look': box(1, b + 4, 1, 2, arm); box(2, b + 6, 3, 1, c.shore); break;
    case 'stretch': if (Math.sin(t / 9) > 0) box(1, b + 2, 2, 1, arm); else { box(-2, b + 4, 1, 5, arm); box(1, b + 4, 1, 5, arm); } break;
    case 'stroke': case 'feed': box(2, b + 1 + (p.pose === 'stroke' ? Math.floor(t / 4) % 2 : 0), 3, 1, arm); box(5, b + 1 + (p.pose === 'stroke' ? Math.floor(t / 4) % 2 : 0), 1, 1, skin); if (p.pose === 'feed') box(4, 0, 4, 2, num('#f27d7d')); break;
    case 'fish': case 'catch': {
      const s = p.pose === 'catch' ? Math.min(1, (42 - p.left) / 14) : 0, tip = 9, rise = Math.round(5 + s * 5);
      box(1, b + 1, 2, 1, arm); for (let k = 0; k <= tip; k++) box(2 + k, b + 1 + Math.round((k / tip) * rise), 1, 1, wood);
      const line = b + 1 + rise, low = Math.round(-11 + s * 11 + (s ? 0 : Math.sin(t / 7) * 0.8));
      for (let k = low; k < line; k += 1) box(3 + tip, k, 1, 1, c.shore, 0.55);
      if (s) { box(2 + tip, low - 2, 3, 3, c.cool); box(3 + tip, low - 4, 1, 2 + (t % 2), c.cool); box(3 + tip, low, 1, 1, c.dark); } else { box(3 + tip, low - 1, 1, 2, c.strip); box(1 + tip, low - 2, 5, 1, c.gleam); }
      break;
    }
    case 'sit': box(1, b + 1, 2, 1, arm); box(3, b + 1, 2, 2, c.shore); if (t % 9 < 6) box(3, b + 4 + (t % 3), 1, 1, c.shore, 0.5); break;
    default: if (moving) { const s = gait < 2 ? 1 : -2; box(s, b + 1, 1, 2, arm); } else box(-2, b, 1, 3, arm);
  }
  if (p.who === 'postie') { const n = Math.min(3, Math.ceil(f.thoughts / 3)), k = blend(num('#c98d4a'), c.near, dim); box(-4 - (n > 1 ? 1 : 0), b, 3 + (n > 1 ? 1 : 0), 2 + Math.min(2, n), k); box(-1, b + 3, 2, 1, dark(k)); for (let j = 0; j < n; j++) box(-4 + j, b + 2 + Math.min(2, n), 1, 1 + (j % 2), num('#fff6e0')); }
  // What is in the basket beside the fisherman is what has been put by.
  if (p.who === 'fisher' && seated) { box(-7, 0, 4, 3, wood); if (f.caught) { box(-7, 3, 3, 1, c.cool); box(-6, 4, 1, 1, c.cool); } }
  if (WET.includes(night) && p.who !== 'fisher' && p.who !== 'runner' && p.who !== 'builder' && (p.pose === 'walk' || p.pose === 'stand')) { const k = tone({ postie: '#f0f0f4', gardener: '#ff8fb0', keeper: '#f2c230' }[p.who as 'postie']); box(1, b + 2, 1, 9, c.shore); for (const [w, j] of [[11, 0], [9, 1], [5, 2]]) box(1 - (w >> 1), b + 10 + j, w, 1, j ? k : dark(k)); }
  if (night === 'snow') { const k = tone(p.who === 'postie' ? '#ffd257' : '#e2443e'); box(-2 + a, h - 1, 4, 1, k); box(-3 + a, h - 2, 1, 2, k); }
  // Someone with the cat has a heart over them.
  if (p.pose === 'stroke' || p.pose === 'feed') { const r = Math.floor((t % 20) / 4), k = num('#ff6b81'); for (const [u, v] of [[0, 1], [1, 2], [2, 1], [3, 2], [4, 1], [1, 1], [3, 1], [1, 0], [2, 0], [3, 0], [2, -1]]) put(x - 2 + u, y - 17 - r - v, k, 1 - r * 0.14); }
};
