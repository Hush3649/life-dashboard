/**
 * Draws the night map. Every life area is a building on it, so the island is as long as the person's life is full.
 * Drawn here, and not kept as pictures, because how many buildings there are, which, and whose lights are on all change.
 */
import { AREA_ICONS } from '../areas/icons';

export type Night = 'rain' | 'snow' | 'still' | 'dawn';
/** `kind` is an area's icon: it decides the building. */
export interface Building { kind: string; lit: boolean }

const MOOD = {
  rain: { bg: '#0a0d18', mid: '#121a35', near: '#0c1122', dark: '#080b16', glass: '#0c1226', lamp: '#ffcf8f', warm: '#f0a055', cool: '#86a8ff', strip: '#f0785a', sea: '#0c1229', sea2: '#111938', gleam: '#26335f', land: '#1a2548', land2: '#1e2a52', cliff: '#0d142c', shore: '#3a4a80', road: '#2b3866', roof: '#2a3763', tree: '#121b38', treeLight: '#2c3a69' },
  snow: { bg: '#0f1620', mid: '#1d2938', near: '#151f2c', dark: '#0e151f', glass: '#111a26', lamp: '#dcebff', warm: '#f0a262', cool: '#b4d2f5', strip: '#e88a5a', sea: '#121c29', sea2: '#182433', gleam: '#31445b', land: '#4b617b', land2: '#536a85', cliff: '#1c2938', shore: '#8fa7c0', road: '#35485e', roof: '#9fb5cc', tree: '#1e2c3c', treeLight: '#8ea5be' },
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

/** Where everything goes, in the picture's own pixels. Labels are a middle and a top; the creature's spots are where its feet go. */
export const layout = (kinds: string[]) => {
  const n = Math.max(kinds.length, 4), span = (n - 1) * STEP;
  const width = Math.max(860, span + 420), first = Math.round(width / 2 - span / 2 - 33), last = first + span;
  const plots = Array.from({ length: n }, (_, i) => ({ x: first + i * STEP, y: i % 2 ? FRONT : BACK }));
  const road: [number, number][] = [[first - 38, 116], ...plots.map((p, i): [number, number] => [p.x, i % 2 ? 87 : 102]), [last + 34, 106], [last + 54, 110]];
  return {
    width, plots, road, first, last,
    /** The part worth seeing, labels included: it is centred in the picture. */
    view: span + 182,
    labels: kinds.map((k, i) => ({ x: plots[i].x, y: i % 2 ? FRONT + 4 : BACK - sizeOf(k)[1] - 25 })),
    ferry: { x: last + 86, y: 123 }, light: { x: last + 84, y: 74 }, add: { x: first - 50, y: 108 },
    spots: [...plots.slice(1).map((p, i) => ({ x: p.x - STEP / 2, y: i % 2 ? 102 : 100 })), { x: last + 32, y: 110 }],
  };
};

const num = (h: string) => parseInt(h.slice(1), 16);
const blend = (a: number, b: number, t: number) => [16, 8, 0].reduce((o, s) => { const u = (a >> s) & 255, v = (b >> s) & 255; return o | (Math.round(u + (v - u) * t) << s); }, 0);
const GRID = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const dither = (x: number, y: number) => (GRID[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
const random = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;

/** The whole picture as pixels, four numbers each. */
export const drawIsland = (night: Night, list: Building[]): { width: number; data: Uint8ClampedArray } => {
  const at = layout(list.map(b => b.kind)), W = at.width, H = HEIGHT, day = night === 'dawn';
  const c = Object.fromEntries(Object.entries(MOOD[night]).map(([k, v]) => [k, num(v)])) as Record<keyof typeof MOOD.rain, number>;
  const edge = blend(c.roof, c.shore, 0.5);
  const px = new Int32Array(W * H);
  const set = (x: number, y: number, k: number) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < W && y < H) px[y * W + x] = k; };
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
  for (let i = 0; i < W / 5.7; i++) { const x = (r() * W) | 0, y = (12 + r() * 136) | 0; if (land(x, y) < -10 && land(x, y - 8) < -4 && land(x + 6, y) < -10) rect(x, y, (3 + r() * 5) | 0, 1, c.gleam); }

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
      box(x, y, 26, 34, 6);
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
      rect(x + 11, y - 25, 3, 8, c.near); rect(x + 11, y - 25, 3, 1, edge);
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
      if (on) { rect(x + 30, y - 5, 4, 3, c.strip); rect(x + 31, y - 7, 2, 4, c.lamp); set(x + 31, y - 9, c.warm); }
    },
    // A windmill.
    brush: (x, y, on) => {
      if (on) glow(x + 12, y - 10, 24, 18, c.warm, 0.34);
      for (let j = 0; j < 24; j++) { const half = 5 + Math.round(j * 0.16); rect(x + 12 - half, y - 24 + j, half * 2, 1, c.mid); set(x + 11 + half, y - 24 + j, c.near); }
      gable(x + 5, y - 23, 14, 6); rect(x + 10, y - 16, 4, 4, on ? c.warm : c.glass); rect(x + 10, y - 7, 4, 7, c.dark);
      for (let k = 2; k < 13; k++) for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { set(x + 12 + sx * k, y - 26 + sy * k, edge); if (k > 3) set(x + 12 + sx * k - sx, y - 26 + sy * k, c.roof); }
      rect(x + 11, y - 27, 2, 2, c.near);
    },
    // A library with pillars.
    book: (x, y, on) => {
      if (on) glow(x + 20, y - 7, 32, 15, c.warm, 0.34);
      box(x + 2, y, 36, 15, 0); gable(x, y - 15, 40, 11); rect(x, y - 16, 40, 2, c.roof); rect(x, y - 16, 40, 1, edge);
      rect(x + 5, y - 13, 30, 11, on ? blend(c.warm, c.mid, 0.25) : c.glass); for (let k = 4; k < 38; k += 6) rect(x + k, y - 13, 2, 11, c.roof);
      rect(x + 18, y - 9, 4, 9, c.dark); rect(x, y - 2, 40, 2, c.near);
    },
  };
  const things: [number, () => void][] = [], add = (y: number, f: () => void) => things.push([y, f]);
  const busy: [number, number, number, number][] = [];
  list.forEach((b, i) => {
    const kind = b.kind in AREA_ICONS && DRAW[b.kind] ? b.kind : 'star', [w, h] = sizeOf(kind), { x, y } = at.plots[i], left = x - Math.round(w / 2);
    busy.push([left - 6, y - h - 2, left + w + 6, y + 13]);
    add(y, () => DRAW[kind](left, y, b.lit));
  });
  const lamps = at.plots.slice(1).map((p, i): [number, number] => [p.x - STEP / 2 + (i % 2 ? 5 : -5), i % 2 ? 101 : 90]);
  lamps.push([at.last + 30, 101]);
  for (const [x, y] of lamps) add(y, () => {
    if (!day) { glow(x + 2, y + 1, 15, 6, c.lamp, 0.42); glow(x + 2, y - 10, 6, 5, c.lamp, 0.45); }
    rect(x, y - 11, 1, 12, c.dark); rect(x, y - 11, 4, 1, c.dark); rect(x + 2, y - 10, 2, 1, day ? c.near : c.lamp);
  });
  // Pines stand in twos and threes wherever there is room.
  const q = random(77), pines: [number, number][] = [];
  for (let tries = 0; tries < 900 && pines.length < at.plots.length * 5; tries++) {
    const x = Math.round(at.first - 60 + q() * (at.last - at.first + 125)), y = Math.round(40 + q() * 98);
    const clear = (a: number, b: number) => land(a, b) > 4 && land(a - 4, b + 3) > 2 && land(a + 4, b + 3) > 2 && !busy.some(([l, t, e, u]) => a > l && a < e && b > t && b - 12 < u)
      && !trail.some(([u, v]) => Math.abs(u - a) < 9 && b - v > -5 && b - v < 15) && !lamps.some(([u, v]) => Math.abs(u - a) < 9 && Math.abs(v - b) < 14);
    for (const [dx, dy] of [[0, 0], [6, 4], [-6, 5]].slice(0, 1 + ((q() * 3) | 0))) if (clear(x + dx, y + dy) && !pines.some(([u, v]) => Math.abs(u - x - dx) < 5 && Math.abs(v - y - dy) < 4)) pines.push([x + dx, y + dy]);
  }
  pines.push([isle + 15, 58], [isle + 20, 55]);
  for (const [x, y] of pines) add(y, () => {
    for (let k = 0; k < 11; k++) { const w = ((k % 4) * 0.5 + k * 0.28) | 0; for (let i = -w; i <= w; i++) set(x + i, y - 12 + k, i === -w && k > 1 ? c.treeLight : c.tree); }
    set(x, y - 1, c.cliff);
  });
  // The ferry at its pier.
  add(MIDDLE + 40, () => {
    const x = at.last + 52, y = MIDDLE + 26;
    rect(x - 8, y - 1, 30, 4, c.road); for (let k = 0; k < 30; k += 6) rect(x - 8 + k, y + 3, 1, 4, c.cliff);
    for (let j = 2; j < 9; j++) { const s = ((j - 2) * 4) / 7; rect(x + 20 + s, y + j, 28 - Math.round(s * 2), 1, blend(c.roof, c.mid, 0.3)); }
    rect(x + 20, y + 1, 28, 1, edge); rect(x + 26, y - 6, 14, 7, c.roof); for (const k of [28, 32, 36]) rect(x + k, y - 4, 2, 2, c.lamp);
    rect(x + 33, y - 14, 1, 8, c.near); if (!day) glow(x + 33, y - 3, 18, 10, c.lamp, 0.3); rect(x + 32, y - 15, 3, 1, c.strip);
  });
  // The lighthouse.
  add(58, () => {
    const x = isle - 2, y = 58;
    if (!day) for (let i = 0; i < 150; i++) for (let j = (-i * 0.16) | 0; j <= i * 0.16; j++) { const u = x - i, v = (y - 31 - i * 0.05 + j) | 0; if (u >= 0 && v >= 0 && dither(u, v) < 0.34 * (1 - i / 135) - 0.03) set(u, v, blend(px[v * W + u], c.lamp, 0.3)); }
    for (let j = 0; j < 27; j++) { const l = Math.round(x - 3 - (j * 2) / 27), e = Math.round(x + 4 + (j * 2) / 27); rect(l, y - 27 + j, e - l, 1, c.mid); }
    const red = blend(c.strip, c.mid, 0.55);
    rect(x - 4, y - 19, 9, 4, red); rect(x - 5, y - 8, 11, 4, red); rect(x - 4, y - 28, 9, 1, c.near); rect(x - 2, y - 33, 5, 5, c.lamp); rect(x - 3, y - 35, 7, 2, c.near);
    if (!day) glow(x, y - 31, 13, 10, c.lamp, 0.5);
  });
  things.sort((a, b) => a[0] - b[0]).forEach(t => t[1]());

  const data = new Uint8ClampedArray(W * H * 4);
  px.forEach((k, i) => { data[i * 4] = k >> 16; data[i * 4 + 1] = (k >> 8) & 255; data[i * 4 + 2] = k & 255; data[i * 4 + 3] = 255; });
  return { width: W, data };
};
