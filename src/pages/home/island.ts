/**
 * Draws the night map. Every life area is a building on it, so the island is as long as the person's life is full.
 * Drawn here, and not kept as pictures, because how many buildings there are, which, and whose lights are on all change.
 * This is everything that stands still. What moves is drawn over it by alive.ts, and the people by people.ts.
 */
import type { NightId } from '../../core/nights';
import { AREA_ICONS } from '../areas/icons';

export type Night = NightId | 'dawn';
/** `kind` is an area's icon: it decides the building. `grown`, 0 to 4, is how much has been finished there: it decides the garden. */
export interface Building { kind: string; lit: boolean; grown?: number }
/** The goal being built: a tower with a floor for each of its milestones. */
export interface Site { floors: number; done: number }

const MOOD = {
  rain: { bg: '#0a0d18', mid: '#121a35', near: '#0c1122', dark: '#080b16', glass: '#0c1226', lamp: '#ffcf8f', warm: '#f0a055', cool: '#86a8ff', strip: '#f0785a', sea: '#0c1229', sea2: '#111938', gleam: '#26335f', land: '#1a2548', land2: '#1e2a52', cliff: '#0d142c', shore: '#3a4a80', road: '#2b3866', roof: '#2a3763', tree: '#121b38', treeLight: '#2c3a69' },
  snow: { bg: '#0b1224', mid: '#2a3a63', near: '#1e2b4e', dark: '#101a33', glass: '#16213f', lamp: '#ffdca8', warm: '#ffb56a', cool: '#bfe0ff', strip: '#ff8a62', sea: '#0c1733', sea2: '#122146', gleam: '#34528f', land: '#a3b7da', land2: '#b9cae7', cliff: '#33477a', shore: '#eef4ff', road: '#7389b6', roof: '#e6eefb', tree: '#21385c', treeLight: '#e0ebfa' },
  storm: { bg: '#0d0818', mid: '#231a45', near: '#18112f', dark: '#0d0820', glass: '#150e2c', lamp: '#ffe28a', warm: '#ffc15e', cool: '#b79cff', strip: '#ff6f91', sea: '#120b26', sea2: '#1a1136', gleam: '#47357d', land: '#2e2355', land2: '#36296a', cliff: '#160f2d', shore: '#6a53a8', road: '#47387e', roof: '#45367c', tree: '#1a1338', treeLight: '#4d3d86' },
  fog: { bg: '#0e1516', mid: '#1e2b2d', near: '#162123', dark: '#0d1415', glass: '#141f20', lamp: '#ffe0a8', warm: '#f5b56b', cool: '#9fd8c4', strip: '#e0705a', sea: '#1a2729', sea2: '#213133', gleam: '#3c5354', land: '#33483f', land2: '#3b5247', cliff: '#18241f', shore: '#6f8a7f', road: '#53655c', roof: '#4a5f5b', tree: '#1b2c25', treeLight: '#557265' },
  stars: { bg: '#050a1a', mid: '#16264a', near: '#0f1b38', dark: '#081024', glass: '#0c1730', lamp: '#ffe3a6', warm: '#ffb765', cool: '#8ecbff', strip: '#ff7d63', sea: '#071229', sea2: '#0b1a38', gleam: '#2b4c86', land: '#173a3d', land2: '#1c4446', cliff: '#0a1d28', shore: '#3f7f80', road: '#35585a', roof: '#2f4a7c', tree: '#0d2a2c', treeLight: '#2f6663' },
  autumn: { bg: '#140b0a', mid: '#3a211c', near: '#281512', dark: '#170b0a', glass: '#1f100d', lamp: '#ffd48a', warm: '#ffab52', cool: '#ffd9a8', strip: '#f2603d', sea: '#1a1317', sea2: '#231a1f', gleam: '#54404a', land: '#4a331f', land2: '#563c24', cliff: '#23150f', shore: '#9a7240', road: '#7a5a38', roof: '#6b3327', tree: '#8a3d1c', treeLight: '#d9822f' },
  aurora: { bg: '#030f14', mid: '#123038', near: '#0b2229', dark: '#06161b', glass: '#091c22', lamp: '#ffe6b0', warm: '#ffb872', cool: '#7df5c5', strip: '#ff6f9c', sea: '#04161d', sea2: '#07212a', gleam: '#1d6a62', land: '#1d4a4c', land2: '#245658', cliff: '#0a262b', shore: '#6fc4b0', road: '#3c6f6d', roof: '#4d8288', tree: '#0b2f30', treeLight: '#3d8a7c' },
  still: { bg: '#060909', mid: '#0c1415', near: '#080d0e', dark: '#040606', glass: '#070c0d', lamp: '#d5f2e8', warm: '#d9cf96', cool: '#9fdccb', strip: '#e2485c', sea: '#070b0c', sea2: '#0a1011', gleam: '#1b2a2a', land: '#111b1b', land2: '#131f1f', cliff: '#060a0a', shore: '#2b3f3d', road: '#1e2d2c', roof: '#1d2b2b', tree: '#0a1211', treeLight: '#1f302f' },
  dawn: { bg: '#d5d8dc', mid: '#8b96a5', near: '#778292', dark: '#5d6878', glass: '#6b7686', lamp: '#fff3dc', warm: '#ffdfae', cool: '#eef4ff', strip: '#c4574a', sea: '#c3c9d1', sea2: '#bac1ca', gleam: '#dfe3e7', land: '#a3adb9', land2: '#a9b3be', cliff: '#7b8695', shore: '#e3e6e9', road: '#c6ccd3', roof: '#b7bfc9', tree: '#76828f', treeLight: '#95a0ad' },
};
export const HEIGHT = 184;
/** Halfway down the island. */
const MIDDLE = 86;
/** From one building to the next. They take turns standing behind and in front of the road. */
const STEP = 49;
const BACK = 80, FRONT = 118;
/** How wide and tall each building is. */
const SIZES: Record<string, [number, number]> = { home: [26, 40], coin: [45, 22], heart: [34, 21], work: [36, 43], people: [38, 26], star: [36, 39], hill: [38, 22], brush: [24, 40], book: [40, 27] };
const sizeOf = (kind: string) => SIZES[kind] ?? SIZES.star;

/** How much room the building site and the jetty take, left of the first building. */
const WEST = 84;
/** Where everything goes, in the picture's own pixels. Labels are a middle and a top; the creature's spots are where its feet go. */
export const layout = (kinds: string[]) => {
  const n = Math.max(kinds.length, 4), span = (n - 1) * STEP;
  const width = Math.max(860, span + 420 + WEST), first = Math.round(width / 2 - span / 2 - 33 + WEST / 2), last = first + span;
  const plots = Array.from({ length: n }, (_, i) => ({ x: first + i * STEP, y: i % 2 ? FRONT : BACK }));
  const site = { x: first - STEP, y: FRONT };
  const road: [number, number][] = [[site.x - 42, 104], [site.x - 18, 101], [site.x + 8, 95], ...plots.map((p, i): [number, number] => [p.x, i % 2 ? 87 : 102]), [last + 34, 106], [last + 54, 110]];
  return {
    width, plots, road, first, last, site,
    /** Where the fisherman sits. */
    jetty: { x: site.x - 72, y: 110 },
    /** The part worth seeing, labels included: it is centred in the picture. */
    view: span + 182 + WEST,
    labels: kinds.map((k, i) => ({ x: plots[i].x, y: i % 2 ? FRONT + 4 : BACK - sizeOf(k)[1] - 29 })),
    ferry: { x: last + 86, y: 123 }, light: { x: last + 84, y: 74 }, add: { x: site.x - 12, y: 60 },
    spots: [...plots.slice(1).map((p, i) => ({ x: p.x - STEP / 2, y: i % 2 ? 102 : 100 })), { x: last + 32, y: 110 }],
  };
};

export const num = (h: string) => parseInt(h.slice(1), 16);
export const blend = (a: number, b: number, t: number) => [16, 8, 0].reduce((o, s) => { const u = (a >> s) & 255, v = (b >> s) & 255; return o | (Math.round(u + (v - u) * t) << s); }, 0);
const GRID = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const dither = (x: number, y: number) => (GRID[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
export const random = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;

export type Colours = Record<keyof typeof MOOD.rain, number>;
export const coloursOf = (night: Night) => Object.fromEntries(Object.entries(MOOD[night]).map(([k, v]) => [k, num(v)])) as Colours;
type Spot = [x: number, y: number];
/** The still picture, one colour for each pixel, and where the things on it are that move. */
export interface Scene {
  night: Night; width: number; at: ReturnType<typeof layout>; c: Colours; px: Int32Array;
  /** How far down the picture the thing stands that each pixel belongs to. Whoever walks behind it is hidden by it. */
  depth: Uint8Array;
  /** Sea that touches land. */
  foam: Spot[];
  /** Where light lies on the sea, and how wide. */
  gleams: [number, number, number][];
  lamps: Spot[]; fires: Spot[]; mills: Spot[]; smoke: Spot[];
  ferry: { x: number; y: number }; lantern: { x: number; y: number };
}

export const drawIsland = (night: Night, list: Building[], site: Site | null = null): Scene => {
  const at = layout(list.map(b => b.kind)), W = at.width, H = HEIGHT, day = night === 'dawn';
  const c = coloursOf(night), snowy = night === 'snow';
  const edge = blend(c.roof, c.shore, 0.5);
  const px = new Int32Array(W * H), depth = new Uint8Array(W * H);
  const fires: Spot[] = [], mills: Spot[] = [], smoke: Spot[] = [];
  /** Where the thing being drawn stands. */
  let stands = 0;
  const set = (x: number, y: number, k: number) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < W && y < H) { px[y * W + x] = k; depth[y * W + x] = stands; } };
  const rect = (x: number, y: number, w: number, h: number, k: number) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, k); };
  const oval = (cx: number, cy: number, rx: number, ry: number, k: number) => { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) set(x, y, k); };
  const glow = (x0: number, y0: number, rx: number, ry: number, k: number, s: number) => {
    if (day) s *= 0.4;
    for (let y = Math.max(0, Math.floor(y0 - ry)); y <= Math.min(H - 1, y0 + ry); y++) for (let x = Math.max(0, Math.floor(x0 - rx)); x <= Math.min(W - 1, x0 + rx); x++) {
      const t = (1 - Math.hypot((x - x0) / rx, (y - y0) / ry)) * 3;
      if (t <= 0) continue;
      const i = Math.floor(t) + (t % 1 > dither(x, y) ? 1 : 0);
      if (i) px[y * W + x] = blend(px[y * W + x], k, (s * i) / 3);
    }
  };

  /* Land and sea */
  const isle = at.light.x;
  const lumps = at.plots.map((p, i, all) => (i === all.length - 1 ? { x: p.x, y: MIDDLE + 9, rx: 60, ry: 46 } : { x: p.x, y: MIDDLE + (i % 2 ? 4 : -1), rx: 68, ry: [55, 50, 57, 52, 54][i % 5] }));
  lumps.push({ x: at.site.x + 4, y: MIDDLE + 6, rx: 62, ry: 50 });
  const ground = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = (1 - Math.hypot((x - isle) / 25, (y - 54) / 17)) * 17;
    for (const l of lumps) if (Math.abs(x - l.x) < 160) v = Math.max(v, (1 - Math.hypot((x - l.x) / l.rx, (y - l.y) / l.ry)) * l.ry);
    const u = x - W / 2, w = y - MIDDLE;
    ground[y * W + x] = v + Math.sin(u / 19 + 1) * Math.cos(w / 12) * 4 + Math.sin(u / 8 + w / 10) * 1.8;
  }
  const land = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? -99 : ground[(y | 0) * W + (x | 0)]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = land(x, y), d = dither(x, y);
    let k: number;
    if (v > 0) k = v < 1.6 ? c.shore : v > 18 && v * 0.03 > d ? c.land2 : c.land;
    else if (land(x, y - 7) > 0) k = land(x, y - 1) > 0 ? blend(c.cliff, c.shore, 0.35) : c.cliff;
    else k = Math.max((y - 138) / 44, (6 - y) / 30, 0) > d * 0.95 ? c.bg : (v > -9 ? 0.9 : v > -20 ? 0.45 : 0) > d ? c.sea2 : c.sea;
    px[y * W + x] = k;
  }
  const r = random(12);
  const gleams: [number, number, number][] = [], foam: Spot[] = [];
  for (let i = 0; i < W / 4; i++) { const x = (r() * W) | 0, y = (12 + r() * 136) | 0; if (land(x, y) < -10 && land(x, y - 8) < -4 && land(x + 8, y) < -10) gleams.push([x, y, (3 + r() * 5) | 0]); }
  const wet = (x: number, y: number) => land(x, y) <= 0 && land(x, y - 7) <= 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (wet(x, y) && !(wet(x - 1, y) && wet(x + 1, y) && wet(x, y - 1) && wet(x, y + 1))) foam.push([x, y]);

  /* The road: a smooth line through the points, which are evenly used and not evenly spaced. */
  const P = at.road, trail: [number, number][] = [];
  for (let t = 0; t < P.length - 1; t += 0.01) {
    const i = Math.min(P.length - 2, Math.floor(t)), f = t - i, [a, b, d, e] = [P[Math.max(0, i - 1)], P[i], P[i + 1], P[Math.min(P.length - 1, i + 2)]];
    const on = (k: 0 | 1) => 0.5 * (2 * b[k] + (d[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * d[k] - e[k]) * f * f + (-a[k] + 3 * b[k] - 3 * d[k] + e[k]) * f * f * f);
    trail.push([on(0), on(1)]);
  }
  for (const [x, y] of trail) if (land(x, y) > 1) oval(x, y, 3.4, 2.4, c.road);

  /* Buildings. Each is drawn from its left foot. */
  const box = (x: number, y: number, w: number, h: number, roof: number) => {
    rect(x, y - h - roof, w, roof, c.roof); if (roof) rect(x, y - h - roof, w, 1, edge);
    rect(x, y - h, w, h, c.mid); rect(x, y - h, w, 1, c.near); rect(x + w - 1, y - h, 1, h, c.near);
    for (let i = 0; i < w; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) set(x + i + 2, y + j, c.cliff);
  };
  /** A pointed roof, `h` rows from its tip to the eaves, whose foot is at y. */
  const gable = (x: number, y: number, w: number, h: number) => { for (let j = 0; j < h; j++) { const half = Math.round(((j + 1) / h) * (w / 2)); rect(x + w / 2 - half, y - h + j, half * 2, 1, c.roof); set(x + w / 2 - half, y - h + j, edge); } };
  const DRAW: Record<string, (x: number, y: number, on: boolean) => void> = {
    home: (x, y, on) => {
      if (on) glow(x + 12, y - 19, 24, 18, c.warm, 0.34);
      box(x, y, 26, 34, 6); rect(x + 18, y - 44, 4, 5, c.near); smoke.push([x + 20, y - 46]);
      for (let f = 0; f < 4; f++) for (let k = 0; k < 3; k++) rect(x + 3 + k * 8, y - 30 + f * 8, 4, 4, on && (f * 3 + k) % 4 === 1 ? c.warm : c.glass);
      rect(x + 11, y - 4, 4, 4, c.dark);
    },
    coin: (x, y, on) => {
      if (on) glow(x + 22, y - 3, 38, 17, c.lamp, 0.36);
      box(x + 8, y - 4, 30, 9, 3);
      for (const k of [10, 25]) rect(x + k, y - 11, 11, 5, on ? c.warm : c.glass);
      for (const k of [3, 40]) rect(x + k, y - 15, 2, 17, c.near);
      rect(x, y - 22, 45, 7, c.roof); rect(x, y - 22, 45, 1, edge); rect(x, y - 15, 45, 3, c.dark); rect(x + 1, y - 14, 43, 1, on ? c.strip : blend(c.strip, c.mid, 0.8));
      if (on) for (const k of [8, 21, 34]) rect(x + k, y - 12, 4, 1, c.lamp);
      for (const k of [12, 30]) { rect(x + k, y - 6, 4, 7, c.dark); rect(x + k, y - 5, 3, 2, on ? c.cool : c.glass); }
    },
    heart: (x, y, on) => {
      if (on) glow(x + 17, y - 3, 28, 13, c.cool, 0.32);
      box(x, y, 34, 12, 9); rect(x + 3, y - 9, 22, 6, on ? blend(c.cool, c.mid, 0.3) : c.glass);
      for (const k of [9, 16]) rect(x + k, y - 9, 1, 6, c.near);
      rect(x + 28, y - 8, 4, 8, c.dark); rect(x + 3, y - 11, 10, 1, on ? c.cool : c.near);
    },
    work: (x, y, on) => {
      if (on) glow(x + 18, y - 8, 30, 15, c.warm, 0.32);
      box(x, y, 36, 14, 8);
      for (const k of [3, 9, 23, 29]) rect(x + k, y - 10, 3, 5, on && k !== 23 ? c.warm : c.glass);
      rect(x + 15, y - 7, 6, 7, c.dark);
      rect(x + 12, y - 36, 12, 23, c.mid); rect(x + 12, y - 36, 12, 1, edge); rect(x + 23, y - 36, 1, 23, c.near);
      for (let k = 0; k < 7; k++) rect(x + 18 - k, y - 43 + k, k * 2, 1, c.roof);
      oval(x + 17.5, y - 29, 3.4, 3.4, day ? num('#eef0f2') : on ? c.lamp : blend(c.lamp, c.mid, 0.3)); rect(x + 17, y - 31, 1, 3, c.dark); rect(x + 18, y - 29, 2, 1, c.dark);
    },
    // Two cottages with a string of lights between them.
    people: (x, y, on) => {
      if (on) glow(x + 19, y - 8, 30, 16, c.warm, 0.34);
      rect(x + 11, y - 25, 3, 8, c.near); rect(x + 11, y - 25, 3, 1, edge); smoke.push([x + 12, y - 27]);
      box(x + 1, y - 2, 16, 10, 0); gable(x - 1, y - 12, 20, 10); rect(x + 4, y - 9, 4, 4, on ? c.warm : c.glass); rect(x + 11, y - 8, 3, 6, c.dark);
      box(x + 23, y, 14, 9, 0); gable(x + 21, y - 9, 18, 9); rect(x + 31, y - 6, 4, 3, on ? c.warm : c.glass); rect(x + 25, y - 6, 3, 6, c.dark);
      for (let k = 0; k < 7; k++) set(x + 17 + k, y - 11 + [0, 1, 2, 2, 2, 1, 1][k], k % 2 ? c.near : on ? c.lamp : c.roof);
    },
    // A small keep with a flag.
    star: (x, y, on) => {
      if (on) glow(x + 18, y - 12, 30, 20, c.warm, 0.34);
      box(x + 5, y, 26, 14, 0); for (let k = 5; k < 31; k += 4) rect(x + k, y - 16, 2, 2, c.roof); rect(x + 5, y - 14, 26, 1, edge);
      for (const [k, h] of [[0, 24], [26, 20]]) { box(x + k, y, 10, h, 2); for (let j = 0; j < 10; j += 4) rect(x + k + j, y - h - 4, 2, 2, c.roof); rect(x + k + 4, y - h + 5, 2, 5, on ? c.warm : c.glass); }
      rect(x + 5, y - 38, 1, 12, c.near); rect(x + 6, y - 38, 6, 2, c.strip); rect(x + 6, y - 36, 4, 1, c.strip);
      rect(x + 15, y - 8, 6, 8, c.dark); rect(x + 16, y - 9, 4, 1, c.dark);
    },
    // A tent by a fire.
    hill: (x, y, on) => {
      if (on) glow(x + 31, y - 2, 24, 14, c.warm, 0.5);
      for (let j = 0; j < 20; j++) { const half = Math.round((j + 1) * 0.62); rect(x + 13 - half, y - 20 + j, half * 2, 1, j < 1 ? edge : c.roof); set(x + 13 - half, y - 20 + j, edge); rect(x + 13, y - 20 + j, half, 1, c.mid); }
      for (let j = 0; j < 12; j++) rect(x + 13 - Math.round(j * 0.3), y - 12 + j, Math.round(j * 0.6), 1, on ? blend(c.warm, c.mid, 0.35) : c.dark);
      rect(x + 12, y - 22, 1, 3, c.near); rect(x + 15, y - 22, 1, 3, c.near);
      rect(x + 28, y - 1, 8, 2, c.dark); rect(x + 29, y - 2, 6, 1, c.near);
      if (on) { fires.push([x + 32, y - 3]); smoke.push([x + 32, y - 10]); }
    },
    // A windmill.
    brush: (x, y, on) => {
      if (on) glow(x + 12, y - 10, 24, 18, c.warm, 0.34);
      for (let j = 0; j < 24; j++) { const half = 5 + Math.round(j * 0.16); rect(x + 12 - half, y - 24 + j, half * 2, 1, c.mid); set(x + 11 + half, y - 24 + j, c.near); }
      gable(x + 5, y - 23, 14, 6); rect(x + 10, y - 16, 4, 4, on ? c.warm : c.glass); rect(x + 10, y - 7, 4, 7, c.dark);
      mills.push([x + 12, y - 26]);
    },
    // A library with pillars.
    book: (x, y, on) => {
      if (on) glow(x + 20, y - 7, 32, 15, c.warm, 0.34);
      box(x + 2, y, 36, 15, 0); gable(x, y - 15, 40, 11); rect(x, y - 16, 40, 2, c.roof); rect(x, y - 16, 40, 1, edge);
      rect(x + 5, y - 13, 30, 11, on ? blend(c.warm, c.mid, 0.25) : c.glass); for (let k = 4; k < 38; k += 6) rect(x + k, y - 13, 2, 11, c.roof);
      rect(x + 18, y - 9, 4, 9, c.dark); rect(x, y - 2, 40, 2, c.near);
    },
  };
  /** What grows beside a place as things get finished there: flowers, then a fence and more of them, then a tree, then a flag. */
  const petals = [c.strip, c.lamp, c.cool].map(k => blend(k, c.land, day ? 0.1 : 0.15));
  const garden = (left: number, right: number, y: number, grown: number, n: number) => {
    const bed = (x: number, w: number) => { rect(x, y, w, 2, blend(c.cliff, c.land, 0.3)); for (let k = 0; k < w; k += 2) { const up = 2 + ((k + n) % 3 === 0 ? 1 : 0); rect(x + k, y - up + 1, 1, up, c.treeLight); set(x + k, y - up, petals[(k / 2 + n) % 3]); } };
    bed(left - 12, 9);
    if (grown > 1) { bed(right + 3, 9); for (const x of [left - 13, right + 3]) { rect(x, y - 2, 10, 1, c.shore); for (let k = 0; k < 11; k += 3) rect(x + k, y - 4, 1, 5, c.shore); } }
    if (grown > 2) { const x = right + 9; rect(x, y - 9, 2, 10, c.cliff); oval(x + 0.5, y - 13, 5.4, 5, c.tree); oval(x - 0.5, y - 14, 3.8, 3.4, blend(c.treeLight, c.tree, 0.35)); for (const [a, b] of [[-3, -12], [2, -15], [3, -11], [-1, -16], [0, -12]]) set(x + a, y + b, petals[(n + a + 9) % 3]); }
    if (grown > 3) { const x = left - 8; rect(x, y - 20, 1, 20, c.shore); for (let j = 0; j < 6; j++) rect(x + 1, y - 20 + j, 7 - Math.abs(j * 2 - 5), 1, j % 3 ? petals[n % 3] : c.lamp); }
  };
  const things: [number, () => void][] = [], add = (y: number, f: () => void) => things.push([y, f]);
  const busy: [number, number, number, number][] = [];
  list.forEach((b, i) => {
    const kind = b.kind in AREA_ICONS && DRAW[b.kind] ? b.kind : 'star', [w, h] = sizeOf(kind), { x, y } = at.plots[i], left = x - Math.round(w / 2);
    const grown = b.grown ?? 0, room = grown ? 20 : 6;
    busy.push([left - room, y - h - 2, left + w + room, y + 13]);
    add(y, () => DRAW[kind](left, y, b.lit));
    if (grown) add(y + 1, () => garden(left, left + w, y, grown, i));
  });
  // The tower: finished floors, the one being built, and scaffolding round it. With no goal there is a plot of ground and some bricks.
  busy.push([at.site.x - 24, at.site.y - 62, at.site.x + 24, at.site.y + 10], [at.add.x - 14, at.add.y - 14, at.add.x + 14, at.add.y + 30]);
  add(at.site.y, () => {
    const { x, y } = at.site, l = x - 10, pole = blend(c.warm, c.mid, 0.45);
    rect(l - 3, y - 1, 26, 3, blend(c.cliff, c.land, 0.35));
    for (let j = 0; j < 3; j++) rect(x + 14, y - 1 - j * 2, 6 - j * 2, 1, blend(c.strip, c.mid, 0.45));
    if (!site) { rect(x - 1, y - 9, 1, 9, c.near); rect(x - 6, y - 13, 11, 6, c.roof); rect(x - 4, y - 11, 7, 1, c.near); rect(x - 4, y - 9, 5, 1, c.near); return; }
    const TALL = 8, up = Math.min(site.done, site.floors);
    if (up) glow(x, y - up * 4, 24, 8 + up * 4, c.warm, 0.3);
    for (let f = 0; f < up; f++) { const t = y - (f + 1) * TALL; rect(l, t, 20, TALL, c.mid); rect(l, t, 20, 1, edge); rect(l + 19, t, 1, TALL, c.near); for (const k of f ? [3, 9, 15] : [3, 15]) rect(l + k, t + 3, 3, 3, (f + k) % 5 === 3 ? c.glass : c.warm); if (!f) rect(l + 8, t + 2, 4, 6, c.dark); }
    if (up >= site.floors) { const t = y - up * TALL; rect(l - 1, t - 2, 22, 2, c.roof); rect(x, t - 12, 1, 10, c.near); rect(x + 1, t - 12, 7, 4, c.strip); return; }
    const t = y - (up + 1) * TALL - 2;
    for (const k of [-3, 4, 14, 21]) rect(l + k, t, 1, y - t, pole);
    for (let j = y - TALL; j >= t; j -= TALL) rect(l - 3, j, 25, 1, pole);
    for (let j = 0; j < TALL; j++) for (let k = 0; k < 20; k++) if ((k + j * 2) % 5 === 0) set(l + k, y - (up + 1) * TALL + j, blend(c.mid, c.land, 0.3));
    rect(l + 17, t - 9, 1, 9, pole); rect(l + 8, t - 9, 13, 1, pole); rect(l + 9, t - 8, 1, 5, c.near); rect(l + 8, t - 3, 3, 2, c.strip);
  });
  // The jetty, out over the water.
  add(at.jetty.y - 1, () => { const { x, y } = at.jetty; rect(x - 6, y, 34, 3, c.road); rect(x - 6, y, 34, 1, edge); for (let k = 0; k < 34; k += 7) rect(x - 5 + k, y + 3, 1, 5, c.cliff); rect(x + 13, y - 3, 4, 4, c.near); rect(x + 13, y - 3, 4, 1, c.roof); });
  const lamps = at.plots.slice(1).map((p, i): [number, number] => [p.x - STEP / 2 + (i % 2 ? 5 : -5), i % 2 ? 101 : 90]);
  lamps.push([at.last + 30, 101], [at.site.x - 24, 97]);
  for (const [x, y] of lamps) add(y, () => {
    if (!day) { glow(x + 2, y + 1, 15, 6, c.lamp, 0.42); glow(x + 2, y - 10, 6, 5, c.lamp, 0.45); }
    rect(x, y - 11, 1, 12, c.dark); rect(x, y - 11, 4, 1, c.dark); rect(x + 2, y - 10, 2, 1, day ? c.near : c.lamp);
  });
  // Pines stand in twos and threes wherever there is room.
  const q = random(77), pines: [number, number][] = [];
  for (let tries = 0; tries < 900 && pines.length < at.plots.length * 5 + 6; tries++) {
    const x = Math.round(at.site.x - 50 + q() * (at.last - at.site.x + 115)), y = Math.round(40 + q() * 98);
    const clear = (a: number, b: number) => land(a, b) > 4 && land(a - 4, b + 3) > 2 && land(a + 4, b + 3) > 2 && !busy.some(([l, t, e, u]) => a > l && a < e && b > t && b - 12 < u)
      && !trail.some(([u, v]) => Math.abs(u - a) < 9 && b - v > -5 && b - v < 15) && !lamps.some(([u, v]) => Math.abs(u - a) < 9 && Math.abs(v - b) < 14);
    for (const [dx, dy] of [[0, 0], [6, 4], [-6, 5]].slice(0, 1 + ((q() * 3) | 0))) if (clear(x + dx, y + dy) && !pines.some(([u, v]) => Math.abs(u - x - dx) < 5 && Math.abs(v - y - dy) < 4)) pines.push([x + dx, y + dy]);
  }
  pines.push([isle + 15, 58], [isle + 20, 55]);
  for (const [x, y] of pines) add(y, () => {
    for (let k = 0; k < 11; k++) { const w = ((k % 4) * 0.5 + k * 0.28) | 0; for (let i = -w; i <= w; i++) set(x + i, y - 12 + k, i === -w && k > 1 ? c.treeLight : c.tree); }
    set(x, y - 1, c.cliff);
    if (snowy) for (const [a, b] of [[0, -12], [-1, -9], [0, -9], [-2, -5], [-1, -5], [1, -5]]) set(x + a, y + b, c.shore);
  });
  // The pier. alive.ts sails the ferry.
  add(MIDDLE + 40, () => {
    const x = at.last + 52, y = MIDDLE + 26;
    rect(x - 8, y - 1, 30, 4, c.road); for (let k = 0; k < 30; k += 6) rect(x - 8 + k, y + 3, 1, 4, c.cliff);
  });
  // The lighthouse.
  add(58, () => {
    const x = isle - 2, y = 58;
    for (let j = 0; j < 27; j++) { const l = Math.round(x - 3 - (j * 2) / 27), e = Math.round(x + 4 + (j * 2) / 27); rect(l, y - 27 + j, e - l, 1, c.mid); }
    const red = blend(c.strip, c.mid, 0.55);
    rect(x - 4, y - 19, 9, 4, red); rect(x - 5, y - 8, 11, 4, red); rect(x - 4, y - 28, 9, 1, c.near); rect(x - 2, y - 33, 5, 5, c.lamp); rect(x - 3, y - 35, 7, 2, c.near);
    if (!day) glow(x, y - 31, 13, 10, c.lamp, 0.5);
  });
  for (const [y, draw] of things.sort((a, b) => a[0] - b[0])) { stands = y; draw(); }
  return { night, width: W, at, c, px, depth, foam, gleams, lamps, fires, mills, smoke, ferry: { x: at.last + 72, y: MIDDLE + 26 }, lantern: { x: isle - 2, y: 27 } };
};
