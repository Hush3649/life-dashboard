/**
 * What moves on the home picture: the sea, smoke, sails, the ferry, the lighthouse, and the weather over it all.
 * A frame is the still picture with this drawn on top, eleven times a second. No browser parts in here.
 */
import { blend, coloursOf, dither, HEIGHT, num, random, type Colours, type Night, type Scene } from './island';

/** Milliseconds between two frames. */
export const TICK = 90;
/** Draws one pixel, as strong as `a` says. With `stands`, whatever stands further down the picture hides it. */
export type Put = (x: number, y: number, k: number, a?: number, stands?: number) => void;
/** A picture being made. `see` is how solid each pixel is, for a layer that lies over another picture. */
export interface Frame { width: number; px: Int32Array; see: Uint8Array | null }
export const newFrame = (width: number, over: boolean): Frame => ({ width, px: new Int32Array(width * HEIGHT), see: over ? new Uint8Array(width * HEIGHT) : null });
export const penOn = (f: Frame, depth?: Uint8Array): Put => (x, y, k, a = 1, stands = 255) => {
  x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= f.width || y >= HEIGHT || a <= 0) return;
  const i = y * f.width + x;
  if (depth && depth[i] > stands) return;
  if (f.see && !f.see[i]) { f.px[i] = k; f.see[i] = Math.min(255, a * 255); return; }
  f.px[i] = a >= 1 ? k : blend(f.px[i], k, a);
  if (f.see) f.see[i] = Math.max(f.see[i], Math.min(255, a * 255));
};
/** The frame as the browser wants it: alpha, blue, green, red. */
export const toPicture = (f: Frame, out: Uint32Array) => {
  for (let i = 0; i < out.length; i++) { const k = f.px[i]; out[i] = ((f.see ? f.see[i] : 255) << 24) | ((k & 255) << 16) | (k & 0xff00) | (k >> 16); }
};
const halo = (put: Put, x0: number, y0: number, rx: number, ry: number, k: number, s: number, stands?: number) => {
  for (let y = Math.floor(y0 - ry); y <= y0 + ry; y++) for (let x = Math.floor(x0 - rx); x <= x0 + rx; x++) {
    const t = (1 - Math.hypot((x - x0) / rx, (y - y0) / ry)) * 3;
    if (t > 0) { const i = Math.floor(t) + (t % 1 > dither(x, y) ? 1 : 0); if (i) put(x, y, k, (s * i) / 3, stands); }
  }
};

/* ---------- The island ---------- */
/** How far out the ferry is: it lies at the pier, sails off, and comes back. */
export const ferryAt = (tick: number) => {
  const t = (tick + 700) % 1500, out = (n: number) => Math.round(n * n * 190);
  return t < 900 ? 0 : t < 1200 ? out((t - 900) / 300) : out((1500 - t) / 300);
};
/** `party` is a day a goal was reached: the lantern burns gold and there are fireworks. */
export const moveIsland = (s: Scene, put: Put, tick: number, party: boolean) => {
  const { c, night } = s, day = night === 'dawn', edge = blend(c.roof, c.shore, 0.5);
  // The sea: light lies on it here and there, and it laps at the land.
  s.gleams.forEach(([x, y, w], i) => { const on = Math.sin(tick / 16 + i * 1.7); if (on > -0.35) for (let k = 0; k < w; k++) put(x + k + Math.round(Math.sin(tick / 40 + i) * 3), y, c.gleam, on > 0.3 ? 1 : 0.5, 0); });
  const lap = blend(c.gleam, c.shore, 0.45);
  for (const [x, y] of s.foam) if (Math.sin(x * 0.31 + y * 0.43 - tick * 0.14) > 0.25) put(x, y, lap, 0.75, 0);
  // Lamps and fires are never quite still.
  if (!day) s.lamps.forEach(([x, y], i) => halo(put, x + 2, y - 10, 7, 6, c.lamp, 0.13 + 0.13 * Math.sin(tick / 9 + i * 2.1) * Math.sin(tick / 5 + i), 250));
  for (const [x, y] of s.fires) { const h = 3 + ((tick * 7) % 5) / 2; for (let j = 0; j < h + 2; j++) for (let k = -2; k <= 2; k++) if (Math.abs(k) < (h + 2 - j) * 0.55 + ((tick + j) % 3) * 0.3) put(x + k, y - j, j < 2 ? c.strip : j < 4 ? c.warm : c.lamp); halo(put, x, y, 16, 9, c.warm, 0.12 + 0.08 * Math.sin(tick / 2)); }
  for (const [x, y] of s.smoke) for (let k = 0; k < 5; k++) {
    const age = (tick + k * 13 + x) % 65, r = 1 + age / 26, u = x + Math.sin(age / 9 + k) * 1.5 + age * (night === 'storm' || night === 'autumn' ? 0.34 : 0.1), v = y - age * 0.28;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (i * i + j * j <= r * r) put(u + i, v + j, blend(c.shore, c.mid, 0.25), 0.42 * (1 - age / 65));
  }
  for (const [x, y] of s.mills) {
    const turn = tick * (night === 'storm' || night === 'autumn' ? 0.11 : night === 'still' ? 0.02 : 0.05);
    for (let a = 0; a < 4; a++) { const u = Math.cos(turn + (a * Math.PI) / 2), v = Math.sin(turn + (a * Math.PI) / 2); for (let k = 2; k < 14; k++) { put(x + u * k, y + v * k, edge); if (k > 3) for (const w of [1, 2]) put(x + u * k - v * w, y + v * k + u * w, c.roof, w === 2 ? 0.7 : 1); } }
    for (const [i, j] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) put(x + i, y + j, c.near);
  }
  // The ferry
  {
    const x = s.ferry.x + ferryAt(tick), y = s.ferry.y + Math.round(Math.sin(tick / 12) * 0.7), row = (a: number, b: number, w: number, h: number, k: number) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(a + i, b + j, k); };
    for (let j = 2; j < 9; j++) { const q = ((j - 2) * 4) / 7; row(Math.round(x + q), y + j, 28 - Math.round(q * 2), 1, blend(c.roof, c.mid, 0.3)); }
    row(x, y + 1, 28, 1, edge); row(x + 6, y - 6, 14, 7, c.roof); for (const k of [8, 12, 16]) row(x + k, y - 4, 2, 2, c.lamp);
    row(x + 13, y - 14, 1, 8, c.near); row(x + 12, y - 15, 3, 1, c.strip);
    if (!day) halo(put, x + 13, y - 3, 18, 10, c.lamp, 0.3);
    if (ferryAt(tick) > 0) for (let k = 0; k < 12; k++) if ((k + tick) % 3) put(x + (ferryAt(tick + 1) >= ferryAt(tick) ? -k : 28 + k), y + 8 + (k % 2), c.shore, 0.5 - k * 0.035);
  }
  // The lighthouse turns its lamp.
  if (!day) {
    const { x, y } = s.lantern, turn = Math.cos(tick / 34), side = turn > 0 ? 1 : -1, far = Math.abs(turn) * 150, k = party ? c.warm : c.lamp;
    for (let i = 3; i < far; i++) for (let j = -Math.ceil(i * 0.16); j <= i * 0.16; j++) if (dither(x + side * i, y + j) < (party ? 0.5 : 0.36) * (1 - i / 145) - 0.03) put(x + side * i, y - i * 0.05 + j, k, 0.32);
    if (Math.abs(turn) < 0.35) halo(put, x, y - 1, 26 - Math.abs(turn) * 30, 18 - Math.abs(turn) * 20, k, 0.5);
  }
  if (party) for (let b = 0; b < 3; b++) {
    const t = tick + b * 29, n = Math.floor(t / 88), age = t % 88, q = random(n * 31 + b * 7 + 3), x = s.width / 2 + (q() - 0.5) * s.at.view * 0.8, y = 18 + q() * 26, k = [c.strip, c.lamp, c.cool, c.warm][Math.floor(q() * 4)];
    if (age < 14) put(x, y + (14 - age) * 4, c.lamp, 0.8); else if (age < 44) for (let a = 0; a < 22; a++) { const d = (age - 14) * (0.35 + (a % 3) * 0.16); put(x + Math.cos(a * 0.2856) * d, y + Math.sin(a * 0.2856) * d + ((age - 14) ** 2) / 90, a % 4 ? k : c.lamp, 1 - (age - 14) / 30); }
  }
};

/* ---------- The weather ---------- */
const FLAKE = num('#f4f8ff'), HAZE = num('#a9c0b8'), BOLT = num('#efe6ff');
const DROPS: Partial<Record<Night, number[]>> = { rain: ['#4a5fa6', '#6a80c6', '#394c86'].map(num), storm: ['#7f6ac8', '#9c89e4', '#5a4798'].map(num) };
const LEAVES = ['#e08a2e', '#c9531f', '#f0b54a', '#8f3a1c'].map(num), GREEN = num('#3df0a2'), VIOLET = num('#8f6bff');
/** `sky` is how far down the picture stars and northern lights reach, and `open` says where stars may show. */
export const weather = (night: Night, width: number, put: Put, tick: number, sky: number, open: (x: number, y: number) => boolean = () => true) => {
  const q = random(77), c: Colours = coloursOf(night), some = (n: number, f: (i: number) => void) => { for (let i = 0; i < (width / 860) * n; i++) f(i); };
  const drops = DROPS[night];
  if (drops) {
    const hard = night === 'storm', lean = hard ? 0.45 : 0.12;
    some(hard ? 230 : 130, i => {
      const x = q() * width, y = q() * HEIGHT, v = (hard ? 9 : 6) + q() * 3, len = (hard ? 5 : 3) + ((q() * 5) | 0), down = (y + tick * v) % (HEIGHT + 20) - 10, at = (x - tick * v * lean + width * 99) % width;
      for (let j = 0; j < len; j++) put(at + j * lean, down - j, drops[i % 3], 0.75);
    });
    // Where they land
    some(hard ? 46 : 26, i => { const life = (tick + i * 5) % 9, r = random(Math.floor((tick + i * 5) / 9) * 131 + i * 17 + 5); r(); const x = r() * width, y = sky + r() * (HEIGHT - 28 - sky); if (life < 3) { put(x - life, y, drops[1], 0.6 - life * 0.15); put(x + life, y, drops[1], 0.6 - life * 0.15); } });
  }
  if (night === 'storm') {
    // Now and then a far flash. It fades, so that nothing flickers hard.
    const t = tick % 310, r = random(Math.floor(tick / 310) * 97 + 11);
    if (t < 7) {
      const x0 = width * (0.2 + r() * 0.6);
      let x = x0;
      if (t < 4) for (let y = 0; y < sky + 14; y++) { x += Math.round((r() - 0.5) * 3.4); put(x, y, BOLT, 1 - t * 0.2); put(x + 1, y, BOLT, 0.6 - t * 0.12); }
      const a = 0.16 * (1 - t / 7);
      for (let y = 0; y < HEIGHT; y++) for (let u = 0; u < width; u++) { const s = a * Math.max(0.25, 1 - Math.abs(u - x0) / 420); if (s > dither(u, y) * 0.16) put(u, y, BOLT, 0.14); }
    }
  }
  if (night === 'snow') some(190, i => { const x = q() * width, y = q() * HEIGHT, v = 0.35 + q() * 0.75, at = (x + Math.sin(tick / 15 + i) * 4 + width) % width, down = (y + tick * v) % HEIGHT; put(at, down, FLAKE, 0.5 + v * 0.45); if (i % 6 === 0) { put(at + 1, down, FLAKE, 0.8); put(at, down + 1, FLAKE, 0.8); put(at + 1, down + 1, FLAKE, 0.55); } });
  if (night === 'fog') some(15, i => {
    const rx = 70 + q() * 90, ry = 6 + q() * 9, y0 = 14 + q() * (HEIGHT - 44), x0 = ((q() * (width + 320) + tick * (0.16 + q() * 0.3)) % (width + 320)) - 160, a = 0.1 + q() * 0.13;
    for (let y = Math.floor(y0 - ry); y <= y0 + ry; y++) for (let x = Math.max(0, Math.floor(x0 - rx)); x <= Math.min(width, x0 + rx); x++) { const t = 1 - Math.hypot((x - x0) / rx, (y - y0 + Math.sin(x / 21 + i) * 2) / ry); if (t > 0) { const n = Math.min(1, t * 1.5) * 3, e = Math.floor(n) + (n % 1 > dither(x, y) ? 1 : 0); if (e) put(x, y, HAZE, (a * e) / 1.6); } }
  });
  if (night === 'stars' || night === 'aurora') {
    some(night === 'stars' ? 210 : 90, i => { const x = Math.floor(q() * width), y = Math.floor(q() * q() * sky * 1.6), b = q(); if (open(x, y)) { const a = (0.35 + b * 0.65) * (0.62 + 0.38 * Math.sin(tick / (8 + b * 12) + i)); put(x, y, i % 5 ? FLAKE : c.warm, a); if (b > 0.93) for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(x + u, y + v, FLAKE, a * 0.4); } });
    const t = tick % 240, r = random(Math.floor(tick / 240) * 53 + 7), x = width * (0.15 + r() * 0.5), y = 6 + r() * 16;
    if (night === 'stars' && t < 12) for (let k = 0; k < 14; k++) put(x + t * 7 - k, y + t * 2.2 - k * 0.31, FLAKE, 1 - k / 14 - t / 26);
  }
  if (night === 'aurora') for (const [k, base, tall, seed] of [[VIOLET, 0.34, 0.85, 2.4], [GREEN, 0.62, 1, 0]] as const) for (let x = 0; x < width; x++) {
    const low = sky * (base + 0.24 * Math.sin(x / 74 + tick / 61 + seed) + 0.1 * Math.sin(x / 23 - tick / 37 + seed)), h = sky * 0.62 * tall * (0.7 + 0.3 * Math.sin(x / 31 + tick / 24 + seed)), ray = 0.62 + 0.38 * Math.sin(x / 5.3 + Math.sin(tick / 30 + x / 60) * 2);
    for (let j = 0; j < h; j++) { const a = (1 - j / h) * Math.min(1, (j + 1) / 5) * ray * 0.62 * 5, n = Math.floor(a) + (a % 1 > dither(x, Math.round(low - j)) ? 1 : 0); if (n) put(x, low - j, k, n / 7); }
  }
  if (night === 'autumn') some(110, i => {
    const x = q() * width, y = q() * HEIGHT, v = 1.5 + q() * 2.4, gust = 1 + 0.5 * Math.sin(tick / 50), at = (x + tick * v * 1.1 + gust * 20) % width, down = (y + tick * v * 0.3 + Math.sin(tick / 8 + i) * 5 + HEIGHT) % HEIGHT, flat = (tick + i) % 6 < 3;
    put(at, down, LEAVES[i % 4]); put(at + (flat ? 1 : 0), down + (flat ? 0 : 1), LEAVES[(i + 1) % 4]); if (i % 3 === 0) put(at + 1, down + 1, LEAVES[i % 4], 0.8);
  });
  // A quiet night has fireflies, and a light day has gulls.
  if (night === 'still') some(26, i => { const x = q() * width, y = sky + q() * (HEIGHT - 40 - sky), a = Math.sin(tick / (11 + (i % 5) * 2) + i * 1.9); if (a > 0) { const u = x + Math.sin(tick / 31 + i) * 9, v = y + Math.cos(tick / 23 + i * 2) * 5; put(u, v, c.warm, a); for (const [m, n] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(u + m, v + n, c.warm, a * 0.25); } });
  if (night === 'dawn') some(6, i => { const x = (q() * width + tick * (0.5 + q() * 0.4)) % width, y = 12 + q() * sky + Math.sin(tick / 20 + i) * 4, up = Math.sin(tick / 3 + i) > 0 ? -1 : 1; for (const [u, v] of [[0, 0], [1, up], [-1, up], [2, up], [-2, up]]) put(x + u, y + v, c.dark, 0.8); });
};
