/**
 * The rooms, drawn in pixels and lit by what is really on.
 * Each room is painted once as if under plain white light. Night, the window and every lamp are then worked
 * out as light falling on that painting, so a lamp at 20% or turned blue looks it. No browser parts in here.
 */
import type { NightId } from '../../core/nights';

export type RoomKind = 'living' | 'kitchen' | 'bedroom' | 'bathroom' | 'office' | 'hall' | 'outside' | 'other';
export type Mood = NightId | 'dawn';
type RGB = [number, number, number];
/** Brightness runs from 0 to 1. */
export interface Glow { on: boolean; bright: number; colour: RGB }
/** What is switched on in a room, as far as the picture can show it. */
export interface Lit { main?: Glow; lamp?: Glow; aurora?: Glow; tv?: boolean; heat?: boolean; laptop?: boolean; console?: boolean; blanket?: boolean; phone?: boolean; kettle?: boolean; leds?: Partial<Record<'router' | 'echo' | 'speaker' | 'plug', boolean>>; curtain?: boolean }
export const W = 400, H = 150;
const FLOOR = 118;

const rgb = (h: string): RGB => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) as RGB;
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const M = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bay = (x: number, y: number) => (M[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
const rnd = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;
/** Light comes in steps with a dithered edge, which is what makes it read as pixel art. */
const steps = (v: number, x: number, y: number, n = 7) => { const q = v * n, i = Math.floor(q); return (i + (q - i > bay(x, y) ? 1 : 0)) / n; };

const MOODS: Record<Mood, { bg: RGB; sky: RGB[]; far: RGB; near: RGB; win: RGB; neon: RGB[]; ambient: RGB; moon: RGB; fall: RGB[] }> = {
  rain: { bg: rgb('#0a0d18'), sky: ['#0b1126', '#152048', '#22336b', '#30488c'].map(rgb), far: rgb('#1d2b58'), near: rgb('#0f1732'), win: rgb('#f0b070'), neon: [rgb('#d86bc8'), rgb('#62c9dc')], ambient: [0.13, 0.155, 0.29], moon: [0.17, 0.25, 0.5], fall: [rgb('#5f79bd'), rgb('#435995')] },
  snow: { bg: rgb('#0b1224'), sky: ['#101b3a', '#1c2c58', '#31497f', '#5573ad'].map(rgb), far: rgb('#2c4273'), near: rgb('#16213f'), win: rgb('#ffc07a'), neon: [rgb('#ff9a6b'), rgb('#bfe0ff')], ambient: [0.17, 0.21, 0.35], moon: [0.3, 0.39, 0.6], fall: [rgb('#f4f8ff'), rgb('#b9cdec')] },
  storm: { bg: rgb('#0d0818'), sky: ['#120b26', '#22164a', '#3a2873', '#5b419c'].map(rgb), far: rgb('#2d2058'), near: rgb('#160f2f'), win: rgb('#ffc15e'), neon: [rgb('#ff6f91'), rgb('#b79cff')], ambient: [0.16, 0.12, 0.29], moon: [0.3, 0.2, 0.52], fall: [rgb('#8a74d6'), rgb('#5f4aa8')] },
  fog: { bg: rgb('#0e1516'), sky: ['#26363a', '#36494b', '#4b605f', '#657b76'].map(rgb), far: rgb('#4a5f5e'), near: rgb('#2a3a3a'), win: rgb('#f5b56b'), neon: [rgb('#e0705a'), rgb('#9fd8c4')], ambient: [0.15, 0.19, 0.18], moon: [0.24, 0.31, 0.29], fall: [] },
  stars: { bg: rgb('#050a1a'), sky: ['#050a1e', '#0b1738', '#152a5c', '#254683'].map(rgb), far: rgb('#132a50'), near: rgb('#0a1630'), win: rgb('#ffb765'), neon: [rgb('#ff7d63'), rgb('#8ecbff')], ambient: [0.11, 0.15, 0.28], moon: [0.2, 0.3, 0.52], fall: [] },
  autumn: { bg: rgb('#140b0a'), sky: ['#1d1114', '#3a1f20', '#6a3526', '#a65a30'].map(rgb), far: rgb('#4a2820'), near: rgb('#26130f'), win: rgb('#ffab52'), neon: [rgb('#f2603d'), rgb('#ffd9a8')], ambient: [0.26, 0.17, 0.13], moon: [0.44, 0.24, 0.13], fall: [rgb('#d9822f'), rgb('#a8431f')] },
  aurora: { bg: rgb('#030f14'), sky: ['#062029', '#0d4a4c', '#178a72', '#3a5a94'].map(rgb), far: rgb('#0e3238'), near: rgb('#071d23'), win: rgb('#ffb872'), neon: [rgb('#ff6f9c'), rgb('#7df5c5')], ambient: [0.09, 0.19, 0.2], moon: [0.12, 0.45, 0.38], fall: [] },
  still: { bg: rgb('#060909'), sky: ['#060a0b', '#0a1315', '#0f1d1f', '#17292a'].map(rgb), far: rgb('#102021'), near: rgb('#070d0e'), win: rgb('#d9cf96'), neon: [rgb('#e2485c'), rgb('#7fd6c2')], ambient: [0.085, 0.125, 0.125], moon: [0.1, 0.19, 0.18], fall: [] },
  dawn: { bg: rgb('#d5d8dc'), sky: ['#a3b1c4', '#bac5d1', '#d5d5d3', '#ecd9c4'].map(rgb), far: rgb('#a5b0bf'), near: rgb('#7d8999'), win: rgb('#ffe2b0'), neon: [rgb('#c4574a'), rgb('#6f8fb5')], ambient: [0.66, 0.69, 0.74], moon: [0.4, 0.36, 0.3], fall: [] },
};

/** `glass` is the view outside, which lamps do not light. `wall` is where a projector lands. */
const SOLID = 0, WALL = 1, GLASS = 2;
interface Spot { x: number; y: number }
type Rect = [x: number, y: number, w: number, h: number];
interface Room { alb: Float32Array; emi: Float32Array; kind: Uint8Array; windows: [number, number, number, number][]; main: Spot; lamp: Spot; tv?: [number, number, number, number]; laptop?: [number, number, number, number]; heat?: Rect; blanket?: Rect; phone?: Spot; console?: Spot; kettle?: Spot; /** Where music notes may rise from. */ notes?: Spot; leds: Partial<Record<'router' | 'echo' | 'speaker' | 'plug', Spot>>; outdoors?: boolean }

const paint = (kind: RoomKind, mood: Mood): Room => {
  const p = MOODS[mood], n = W * H, alb = new Float32Array(n * 3), emi = new Float32Array(n * 3), map = new Uint8Array(n);
  const room: Room = { alb, emi, kind: map, windows: [], main: { x: 190, y: 32 }, lamp: { x: 240, y: 80 }, leds: {} };
  const q = rnd(kind.length * 97 + 11);
  const dot = (x: number, y: number, c: RGB, k = SOLID) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= W || y >= H) return; const i = y * W + x; for (let j = 0; j < 3; j++) { alb[i * 3 + j] = c[j]; emi[i * 3 + j] = 0; } map[i] = k; };
  const shine = (x: number, y: number, c: RGB) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= W || y >= H) return; const i = y * W + x; for (let j = 0; j < 3; j++) emi[i * 3 + j] = c[j]; map[i] = GLASS; };
  const box = (x: number, y: number, w: number, h: number, c: string | RGB, k = SOLID) => { const v = typeof c === 'string' ? rgb(c) : c; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) dot(i, j, v, k); };
  /** A solid thing: lit along the top, darker underneath and at the right. */
  const block = (x: number, y: number, w: number, h: number, c: string) => { const v = rgb(c); box(x, y, w, h, v); box(x, y, w, 1, mix(v, [255, 255, 255], 0.28)); box(x, y + h - 1, w, 1, mix(v, [0, 0, 0], 0.35)); box(x + w - 1, y + 1, 1, h - 2, mix(v, [0, 0, 0], 0.22)); };
  const oval = (cx: number, cy: number, rx: number, ry: number, c: string) => { const v = rgb(c), d = mix(v, [0, 0, 0], 0.28), l = mix(v, [255, 255, 255], 0.22); for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) { const a = (x - cx) / rx, b = (y - cy) / ry; if (a * a + b * b <= 1) dot(x, y, a * 0.5 + b * 0.85 > 0.5 ? d : a * 0.5 + b * 0.85 < -0.55 ? l : v); } };
  const soft = (x: number, y: number, w: number, h: number, c: string) => { block(x, y, w, h, c); const v = rgb(c); for (const [i, j] of [[x, y], [x + w - 1, y]]) { const b = j * W + i; if (i >= 0 && i < W) for (let k = 0; k < 3; k++) alb[b * 3 + k] = alb[(Math.max(0, j - 1) * W + i) * 3 + k]; } box(x + 2, y + 2, w - 4, 1, mix(v, [255, 255, 255], 0.1)); };

  const city = (x: number, y: number, w: number, h: number) => {
    room.windows.push([x, y, w, h]);
    const sky = (i: number, j: number) => { const t = Math.min(0.999, j / h) * 3, a = Math.floor(t); return p.sky[steps(t - a, i, j, 2) > 0.5 ? a + 1 : a]; };
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) shine(x + i, y + j, sky(i, j));
    for (const [c, low, high, light, gap] of [[p.far, 0.3, 0.72, 0.16, 3], [p.near, 0.12, 0.5, 0.24, 4]] as [RGB, number, number, number, number][]) {
      let i = -((q() * 8) | 0);
      while (i < w) {
        const bw = 9 + ((q() * 13) | 0), bh = ((low + q() * (high - low)) * h) | 0;
        for (let a = Math.max(0, i); a < Math.min(w, i + bw); a++) for (let b = h - bh; b < h; b++) shine(x + a, y + b, c);
        if (q() < 0.3) for (let b = 1; b < 6; b++) if (i + 4 >= 0 && i + 4 < w && h - bh - b >= 0) shine(x + i + 4, y + h - bh - b, c);
        for (let b = h - bh + 3; b < h - 2; b += gap) for (let a = i + 2; a < i + bw - 2; a += 3) if (a >= 0 && a < w - 1 && q() < light) shine(x + a, y + b, mix(c, q() < 0.75 ? p.win : p.neon[1], 0.45 + q() * 0.5));
        if (gap === 4 && q() < 0.3 && bh > 16 && i > 2 && i + 4 < w && mood !== 'dawn') { const nc = p.neon[q() < 0.5 ? 0 : 1]; for (let b = 0; b < 11; b++) for (let a = 0; a < 3; a++) shine(x + i + a, y + h - bh + 2 + b, a === 1 && b % 3 === 1 ? mix(nc, [255, 255, 255], 0.5) : mix(nc, c, 0.25)); }
        i += bw + ((q() * 4) | 0);
      }
    }
  };
  const window = (x: number, y: number, w: number, h: number, panes = 2, blind = true) => {
    box(x - 3, y - 3, w + 6, h + 6, '#565a72');
    city(x, y, w, h);
    for (let i = 1; i < panes; i++) box(x + Math.round((w * i) / panes) - 1, y, 2, h, '#4a4e66');
    if (blind) { for (let j = 0; j < 8; j += 2) { box(x - 1, y + j, w + 2, 1, '#9497ab'); box(x - 1, y + j + 1, w + 2, 1, '#54586e'); } box(x + w - 5, y + 8, 1, 14, '#9497ab'); }
    block(x - 6, y + h + 3, w + 12, 3, '#8b8ca2');
  };
  const plant = (x: number, y: number, s = 1, pot = '#8c6a62') => {
    for (const [dx, dy, r] of [[-5, -11, 3], [5, -12, 3], [0, -16, 4], [-8, -5, 3], [8, -6, 3], [-2, -8, 4], [3, -7, 4]]) { for (let t = 0; t < 1; t += 0.08) dot(x + dx * s * t, y + dy * s * t, rgb('#3f6152')); oval(x + dx * s, y + dy * s, r * s * 0.95, r * s * 0.7, '#5e8a70'); }
    block(x - 5, y, 10, 9, pot); box(x - 6, y, 12, 2, pot);
  };
  const books = (x: number, y: number, w: number) => { const cs = ['#8d5d5b', '#55708f', '#a78d62', '#5b7a6c', '#75628c', '#9a7a86']; let i = x; while (i < x + w - 2) { const bw = 2 + ((q() * 2) | 0), bh = 8 + ((q() * 5) | 0); box(i, y - bh, bw, bh, cs[(q() * 6) | 0]); box(i, y - bh + 2, bw, 1, '#c5bda8'); i += bw + (q() < 0.15 ? 3 : 0); } };
  const frame = (x: number, y: number, w: number, h: number, a: string, b: string) => { block(x, y, w, h, '#3c3f52'); box(x + 2, y + 2, w - 4, h - 4, a); for (let i = 0; i < w - 4; i++) { const t = 3 + Math.round(Math.sin(i / 4) * 2 + i / 9); box(x + 2 + i, y + h - 2 - Math.min(t + 3, h - 5), 1, Math.min(t + 3, h - 5), b); } };
  const pendant = (x: number, drop: number, wide = 11) => { box(x, 0, 1, drop, '#2a2c3a'); for (let j = 0; j < 8; j++) { const r = Math.round(2 + (j / 7) ** 0.7 * (wide - 2)); box(x - r, drop + j, r * 2 + 1, 1, j < 1 ? '#8a8ca0' : '#5a5d73'); } room.main = { x, y: drop + 9 }; };
  const tableLamp = (x: number, y: number) => { box(x - 3, y - 1, 7, 1, '#3c3e50'); box(x, y - 8, 1, 7, '#8e8a92'); for (let j = 0; j < 8; j++) box(x - 3 - (j >> 1), y - 16 + j, 7 + (j >> 1) * 2, 1, '#cbb9a2'); room.lamp = { x, y: y - 11 }; };
  const floorLamp = (x: number, top: number) => { box(x, top + 9, 1, FLOOR - top - 7, '#8e8a92'); box(x - 4, FLOOR + 1, 9, 1, '#3c3e50'); for (let j = 0; j < 10; j++) box(x - 4 - (j >> 1), top + j, 9 + (j >> 1) * 2, 1, '#cbb9a2'); room.lamp = { x, y: top + 6 }; };
  const rug = (x: number, w: number, a: string, b: string) => { for (let j = 0; j < 9; j++) { const s = 7 - j; box(x + s, FLOOR + 5 + j, w - s * 2 + 0, 1, j === 1 || j === 7 ? b : a); } };
  const screen = (x: number, y: number, w: number, h: number) => { block(x - 1, y - 1, w + 2, h + 2, '#23252f'); box(x, y, w, h, '#15161d'); };

  // Walls and floor
  const out = kind === 'outside', tile = kind === 'bathroom' || kind === 'kitchen';
  const wall = rgb({ living: '#747a9a', kitchen: '#778b94', bedroom: '#7c7496', bathroom: '#7595a0', office: '#6f7c90', hall: '#8a7f8c', outside: '#6c6f80', other: '#767c96' }[kind]);
  for (let y = 0; y < FLOOR; y++) for (let x = 0; x < W; x++) dot(x, y, mix(wall, [0, 0, 0], y < 5 ? 0.35 : 0.02 + 0.1 * steps(y / FLOOR, x, y, 4)), WALL);
  if (!out) { box(0, 5, W, 1, mix(wall, [255, 255, 255], 0.18), WALL); block(0, FLOOR - 5, W, 5, '#8a8b9d'); }
  const ground = rgb(out ? '#5a606c' : tile ? '#7e858e' : '#7d6359');
  for (let y = FLOOR; y < H; y++) for (let x = 0; x < W; x++) {
    const row = y - FLOOR, lineY = tile ? row % 8 === 0 : [0, 5, 11, 18, 26].includes(row), cut = ((x - W / 2) * (26 / (row + 26)) + 800 + (tile ? 0 : [0, 21, 8, 34, 15][[5, 11, 18, 26, 99].findIndex(v => row < v)]));
    dot(x, y, mix(ground, [0, 0, 0], lineY || (out ? false : cut % (tile ? 16 : 44) < 0.8) ? 0.3 : 0.05 * ((x >> 3) % 3)));
  }

  if (kind === 'living' || kind === 'other') {
    const plain = kind === 'other';
    block(46, 34, 52, FLOOR - 34, '#6e5449'); for (const y of [38, 60, 82]) { box(49, y, 46, 18, '#3a2f31'); books(51, y + 18, y === 60 ? 26 : 40); } plant(86, 69, 0.6);
    window(114, 18, 92, 60, 2);
    if (plain) { block(216, 92, 66, 26, '#76594c'); box(216, 104, 66, 1, '#4e3b36'); frame(222, 34, 30, 36, '#54658a', '#c29a86'); frame(260, 44, 20, 24, '#7a6784', '#d2b48c'); tableLamp(232, 92); books(246, 92, 26); room.leds = { plug: { x: 275, y: 97 }, echo: { x: 270, y: 90 }, router: { x: 275, y: 101 }, speaker: { x: 220, y: 97 } }; }
    else {
      block(214, 99, 76, 19, '#6e5449'); box(216, 102, 35, 13, '#4c3a36'); box(253, 102, 35, 13, '#4c3a36'); screen(222, 62, 60, 34); box(248, 97, 8, 2, '#23252f'); room.tv = [222, 62, 60, 34];
      block(256, 105, 18, 7, '#2a2c36'); block(227, 104, 12, 9, '#30323e'); oval(233, 108.5, 3, 3, '#6a6d7e'); oval(150, 76, 3, 3.4, '#34363f');
      room.console = { x: 270, y: 108 };
      room.leds = { plug: { x: 247, y: 111 }, speaker: { x: 229, y: 105 }, echo: { x: 150, y: 73 }, router: { x: 220, y: 110 } };
      frame(236, 30, 34, 22, '#4d5f86', '#b48a86'); floorLamp(209, 56);
    }
    // Radiator under the window, and the armchair beside it
    block(116, 88, 36, 25, '#b2b4c0'); for (let i = 119; i < 150; i += 4) { box(i, 90, 2, 21, '#d6d8e0'); box(i + 2, 90, 1, 21, '#82859a'); } box(118, 113, 2, 5, '#82859a'); box(148, 113, 2, 5, '#82859a'); room.heat = [116, 88, 36, 25];
    soft(160, 82, 38, 30, '#57708a'); box(164, 86, 30, 1, '#7690aa'); soft(155, 95, 10, 23, '#4d647c'); soft(193, 95, 10, 23, '#4d647c'); soft(165, 101, 28, 10, '#6b86a2'); box(160, FLOOR, 3, 3, '#3a2f31'); box(195, FLOOR, 3, 3, '#3a2f31'); soft(177, 89, 14, 12, '#b0765e');
    rug(132, 128, '#7c5a66', '#b79a8c'); plant(310, 108, 1.5); frame(326, 36, 40, 30, '#3d4d70', '#8f7f9c');
    pendant(182, 20);
  }
  if (kind === 'kitchen') {
    for (let y = 50; y < 86; y += 6) for (let x = 100 + ((y / 6) & 1) * 5; x < 270; x += 10) { box(x, y, 9, 5, mix(wall, [255, 255, 255], 0.14), WALL); }
    window(152, 22, 62, 46, 2, false);
    for (const x of [60, 104, 222]) { block(x, 12, 42, 36, '#5d7380'); box(x + 20, 14, 1, 32, '#43555f'); box(x + 17, 38, 1, 5, '#c6ccd0'); box(x + 24, 38, 1, 5, '#c6ccd0'); }
    block(54, 86, 220, 4, '#c4b6a4'); block(54, 90, 220, 28, '#5d7380'); for (const x of [82, 110, 138, 182, 210]) box(x, 92, 1, 24, '#43555f'); for (const x of [88, 116, 144, 188]) box(x, 95, 14, 1, '#c6ccd0');
    block(214, 91, 38, 26, '#2f323d'); box(218, 99, 30, 14, '#171820'); box(218, 97, 30, 1, '#b5b9c4'); for (const x of [219, 225, 240, 246]) box(x, 93, 2, 2, '#b5b9c4');
    block(222, 50, 42, 4, '#9ea3ad'); block(224, 78, 16, 7, '#8d4b45'); box(221, 79, 3, 1, '#3a2f31'); box(240, 79, 3, 1, '#3a2f31'); box(224, 76, 16, 2, '#b0645a');
    box(170, 84, 26, 2, '#9ea3ad'); box(183, 74, 1, 11, '#c6ccd0'); box(183, 74, 7, 1, '#c6ccd0'); box(189, 74, 1, 4, '#c6ccd0');
    block(114, 74, 11, 12, '#b9bcc6'); box(125, 76, 2, 7, '#3c3e50'); box(117, 72, 5, 2, '#3c3e50'); room.kettle = { x: 119, y: 71 }; block(133, 79, 7, 7, '#c9a06f'); block(142, 80, 6, 6, '#8d9db8'); plant(160, 78, 0.55, '#a86f5c');
    box(64, 64, 34, 2, '#76594c'); for (const x of [66, 74, 82, 90]) block(x, 58, 6, 6, x % 4 ? '#c9a06f' : '#8d9db8'); books(64, 86, 24);
    block(274, 36, 40, 82, '#b4bac2'); box(274, 66, 40, 1, '#7c828c'); box(278, 54, 2, 9, '#6a707a'); box(278, 70, 2, 18, '#6a707a'); box(292, 74, 8, 9, '#c9a06f'); box(302, 78, 6, 7, '#8f6a86'); plant(296, 27, 0.8);
    rug(150, 80, '#6a7c86', '#b0aFa0'.toLowerCase()); room.leds = { plug: { x: 119, y: 84 }, echo: { x: 146, y: 78 }, router: { x: 270, y: 82 }, speaker: { x: 104, y: 82 } }; room.lamp = { x: 243, y: 56 };
    pendant(184, 14, 12);
  }
  if (kind === 'bedroom') {
    window(146, 16, 108, 62, 3);
    frame(104, 30, 24, 30, '#52476e', '#c08aa0'); block(40, 40, 54, 78, '#6a5563'); box(66, 43, 1, 72, '#46383f'); box(63, 78, 1, 8, '#c6b6a4'); box(69, 78, 1, 8, '#c6b6a4');
    block(100, 72, 5, 46, '#5d4742'); soft(104, 82, 26, 14, '#d3cddb'); soft(108, 79, 20, 12, '#e6e0ea'); block(104, 94, 124, 20, '#6b5f8c');
    for (let x = 124; x < 228; x++) { const y = 88 + Math.round(Math.sin((x - 124) / 13) * 1.6 + Math.sin(x / 5) * 0.6); for (let j = y; j < 113; j++) dot(x, j, rgb(j === y ? '#a79bc8' : (x * 3 + j * 5) % 41 < 2 ? '#62578a' : j > 104 ? '#665b8d' : '#7c70a6')); }
    for (let x = 124; x < 152; x++) { const y = 88 + Math.round(Math.sin((x - 124) / 13) * 1.6); for (let j = y; j < y + 9; j++) dot(x, j, rgb(j === y ? '#e9e4ee' : '#c6bed2')); }
    block(226, 84, 4, 34, '#5d4742'); box(104, 114, 124, 2, '#3b2f33');
    block(236, 96, 30, 22, '#76594c'); box(238, 106, 26, 1, '#4e3b36'); box(250, 101, 3, 1, '#c6b6a4'); box(250, 111, 3, 1, '#c6b6a4'); tableLamp(246, 96); oval(260, 93, 3, 3, '#3a3d4a'); block(238, 86, 6, 10, '#23252f'); box(239, 87, 4, 8, '#15161d'); room.phone = { x: 239, y: 87 };
    block(156, 69, 11, 12, '#30323e'); oval(161.5, 76.5, 3.4, 3.4, '#6a6d7e'); oval(161.5, 76.5, 1, 1, '#30323e'); oval(161.5, 71.6, 1.2, 1.2, '#6a6d7e'); room.notes = { x: 162, y: 66 }; room.blanket = [124, 88, 104, 25];
    box(184, 86, 16, 1, '#a9adb8'); screen(185, 76, 14, 9); room.laptop = [185, 76, 14, 9];
    plant(282, 108, 1.3); block(300, 88, 50, 30, '#6e5449'); frame(306, 38, 36, 34, '#46537c', '#9a86b0'); books(306, 88, 30);
    rug(140, 110, '#56688a', '#a99cb4'); room.leds = { echo: { x: 260, y: 90 }, plug: { x: 263, y: 113 }, speaker: { x: 165, y: 71 }, router: { x: 346, y: 92 } };
    pendant(200, 14, 12);
  }
  if (kind === 'bathroom') {
    for (let y = 8; y < 112; y += 8) for (let x = ((y / 8) & 1) * 6; x < W; x += 12) box(x, y, 11, 7, mix(wall, y > 60 ? [220, 235, 240] : [0, 0, 0], y > 60 ? 0.22 : 0.05), WALL);
    window(122, 22, 46, 42, 2);
    block(106, 84, 84, 6, '#dfe3e8'); for (let j = 0; j < 24; j++) { const s = Math.round((j / 24) ** 2 * 8); box(109 + s, 90 + j, 78 - s * 2, 1, j > 18 ? '#a9b2bd' : '#cdd4dc'); } box(112, 74, 2, 10, '#b5b9c4'); box(112, 74, 8, 2, '#b5b9c4'); box(118, 76, 2, 3, '#b5b9c4'); for (const x of [176, 181]) block(x, 76, 4, 8, '#8d9db8');
    block(216, 30, 38, 42, '#8e93a4'); box(219, 33, 32, 36, '#a9bccb'); for (let i = 0; i < 14; i++) box(224 + i, 60 - i, 3, 1, '#c6d6e0'); block(208, 84, 54, 5, '#dfe3e8'); block(212, 89, 46, 29, '#6e5449'); box(235, 92, 1, 22, '#4c3a36'); box(234, 76, 2, 8, '#b5b9c4'); box(229, 76, 6, 2, '#b5b9c4'); block(250, 76, 5, 8, '#a86f5c'); plant(216, 75, 0.5);
    block(276, 52, 3, 30, '#b5b9c4'); soft(270, 56, 16, 28, '#b0765e'); plant(304, 108, 1.4); rug(150, 84, '#9aa9b8', '#d6dde3'); room.lamp = { x: 235, y: 28 }; box(226, 25, 18, 2, '#cbb9a2'); room.leds = { plug: { x: 256, y: 82 }, speaker: { x: 210, y: 82 }, echo: { x: 246, y: 82 }, router: { x: 262, y: 100 } };
    pendant(190, 8, 9);
  }
  if (kind === 'office') {
    window(122, 14, 118, 68, 2, false);
    block(108, 92, 156, 5, '#8a6656'); for (const x of [112, 256]) block(x, 97, 5, 22, '#5d4742'); block(222, 97, 34, 18, '#76594c'); box(224, 105, 30, 1, '#4e3b36'); books(142, 92, 30);
    box(118, 90, 12, 2, '#3c3e50'); for (let i = 0; i < 22; i++) dot(124 - i * 0.35, 90 - i, rgb('#9a9db0')); for (let i = 0; i < 18; i++) dot(116 + i, 68 - i * 0.55, rgb('#9a9db0')); for (let j = 0; j < 8; j++) box(131 - (j >> 1), 56 + j, 7 + j, 1, '#a65f50'); room.lamp = { x: 138, y: 66 };
    screen(186, 62, 44, 25); box(205, 88, 6, 4, '#23252f'); box(200, 91, 16, 1, '#23252f'); room.tv = [186, 62, 44, 25]; box(190, 91, 9, 1, '#c6ccd0'); block(174, 86, 6, 6, '#c9a06f');
    soft(182, 88, 32, 28, '#54453f'); for (let x = 186; x < 212; x += 5) box(x, 92, 2, 20, '#3b302e'); box(197, 116, 2, 8, '#3c3e50'); box(188, 124, 20, 1, '#3c3e50');
    plant(276, 104, 1.5); block(50, 30, 46, 88, '#6e5449'); for (const y of [34, 56, 78, 99]) { box(53, y, 40, 17, '#3a2f31'); books(54, y + 17, 34); } frame(262, 26, 28, 36, '#47587e', '#a98c78'); rug(146, 90, '#6a5a72', '#a99cb4');
    room.laptop = [186, 62, 44, 25]; room.leds = { plug: { x: 251, y: 101 }, speaker: { x: 238, y: 89 }, echo: { x: 246, y: 90 }, router: { x: 227, y: 101 } };
    pendant(200, 4, 9);
  }
  if (kind === 'hall') {
    block(166, 22, 50, 96, '#4d5d72'); box(171, 27, 40, 38, '#3a4758'); city(173, 29, 36, 34); box(190, 29, 2, 34, '#3a4758'); for (const x of [171, 193]) { box(x, 72, 18, 38, '#435165'); box(x, 72, 18, 1, '#6d7f96'); } oval(210, 74, 2, 2, '#c9a06f'); box(184, 68, 12, 2, '#c9a06f'); box(162, 18, 58, 4, '#9a98ab');
    box(112, 50, 42, 3, '#76594c'); for (const [x, c, h] of [[116, '#7a4f4b', 38], [128, '#4f6a86', 42], [141, '#6f7a5c', 34]] as [number, string, number][]) { box(x + 4, 52, 1, 4, '#c6b6a4'); soft(x, 55, 11, h, c); }
    block(112, 108, 42, 4, '#76594c'); box(116, 112, 2, 6, '#4e3b36'); box(148, 112, 2, 6, '#4e3b36'); block(118, 104, 9, 4, '#3c3e50'); block(130, 104, 9, 4, '#8d5d5b');
    block(230, 88, 46, 4, '#8a6656'); box(233, 92, 2, 26, '#5d4742'); box(271, 92, 2, 26, '#5d4742'); tableLamp(242, 88); oval(262, 84, 6, 3, '#8d9db8'); oval(253, 48, 14, 17, '#9a98ab'); oval(253, 48, 11, 14, '#a9bccb'); plant(292, 108, 1.4); rug(146, 92, '#7c5a66', '#b79a8c');
    for (let i = 0; i < 8; i++) { block(20 + i * 9, 50 + i * 9, 80 - i * 9, 9, i % 2 ? '#7a6257' : '#846a5e'); } room.leds = { router: { x: 270, y: 86 }, echo: { x: 252, y: 86 }, plug: { x: 236, y: 97 }, speaker: { x: 248, y: 86 } };
    pendant(190, 2, 8);
  }
  if (out) {
    room.outdoors = true;
    city(0, 0, W, FLOOR); room.windows = [[0, 0, W, FLOOR]];
    for (let y = 30; y < FLOOR; y++) for (let x = 130; x < 262; x++) dot(x, y, mix(rgb('#8a6a62'), [0, 0, 0], y % 5 === 0 || (x + ((y / 5) & 1) * 5) % 10 === 0 ? 0.22 : 0.02), WALL);
    for (let j = 0; j < 24; j++) box(122 + Math.round(j * 0.2) - 4 + (24 - j), 8 + j, 148 + 8 - 2 * (24 - j) - Math.round(j * 0.4), 1, j % 4 === 0 ? '#3d4152' : '#4d5266');
    block(180, 62, 28, 56, '#47606a'); box(184, 66, 20, 18, '#8fa6b0'); box(193, 66, 2, 18, '#47606a'); oval(204, 92, 1.5, 1.5, '#c9a06f'); block(174, 54, 40, 4, '#9a98ab'); block(172, 114, 44, 5, '#8a8b9d');
    for (const x of [142, 224]) { block(x, 62, 28, 28, '#9a98ab'); box(x + 2, 64, 24, 24, '#3a4762'); box(x + 13, 64, 2, 24, '#9a98ab'); box(x - 2, 90, 32, 2, '#b2b0c0'); }
    for (const x of [144, 156, 226, 240]) plant(x, 112, 0.9, '#8c6a62'); for (let x = 264; x < W; x += 7) { block(x, 90, 5, 28, '#6a5850'); } box(264, 96, 136, 2, '#7c685e'); for (let x = 0; x < 128; x += 7) block(x, 90, 5, 28, '#6a5850'); box(0, 96, 128, 2, '#7c685e');
    block(216, 64, 5, 8, '#cbb9a2'); room.lamp = { x: 218, y: 68 }; block(192, 58, 5, 3, '#cbb9a2'); room.main = { x: 194, y: 62 };
  }
  return room;
};

const painted = new Map<string, Room>();
const roomOf = (kind: RoomKind, mood: Mood) => { const key = `${kind} ${mood}`; let r = painted.get(key); if (!r) { if (painted.size > 24) painted.clear(); painted.set(key, (r = paint(kind, mood))); } return r; };
export const placesIn = (kind: RoomKind) => { const r = roomOf(kind, 'rain'); return { main: r.main, lamp: r.lamp }; };

/** Anything this room has no drawing for still shows, as the small light on a plug. */
const fit = (room: Room, lit: Lit): Lit => {
  const lost = (lit.blanket && !room.blanket) || (lit.phone && !room.phone) || (lit.kettle && !room.kettle) || (lit.console && !room.console && !room.tv) || (lit.tv && !room.tv) || (lit.laptop && !room.laptop) || (lit.heat && !room.heat);
  return { ...lit, tv: lit.tv || (lit.console && !room.console), leds: { ...lit.leds, ...(lost && { plug: true }) } };
};
type Pen = (x: number, y: number, c: RGB, t?: number) => void;
const penOn = (out: Uint8ClampedArray): Pen => (x, y, c, t = 1) => { x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= W || y >= H) return; const o = (y * W + x) * 4; for (let j = 0; j < 3; j++) out[o + j] += (c[j] - out[o + j]) * t; };
/** What is on a screen: a slow evening film, or a little game when the console is on too. */
const show = (px: Pen, [sx, sy, w, h]: Rect, big: boolean, game: boolean, tick: number) => {
  const go = Math.floor(tick / 2), jump = Math.max(0, Math.sin(tick / 5)) * h * 0.24, hx = Math.round(w * 0.3), ground = Math.round(h * 0.8), hero = Math.round(ground - 5 - jump);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let c: RGB;
    if (game) {
      const gx = x + go, far = ground - 6 - Math.round(Math.sin((x + go / 3) / 6) * 3);
      c = y >= ground ? (y === ground ? [122, 214, 130] : (gx + ((y >> 1) & 1) * 3) % 6 === 0 ? [74, 50, 58] : [122, 84, 78]) : y > far ? [52, 62, 128] : [28, 34, 82];
      if (gx % 34 < 9 && y === ground - 9) c = [200, 150, 110];
      if (gx % 17 === 4 && (y === ground - 13 || y === ground - 12)) c = [255, 214, 110];
      if (x >= hx && x < hx + 3 && y >= hero && y < hero + 5) c = y < hero + 2 ? [255, 222, 196] : [232, 92, 110];
    } else {
      const t = y / h, hill = 0.62 + Math.sin((x + tick / 12) / 7) * 0.1 + Math.sin((x + tick / 12) / 3.1) * 0.03, sun = big && Math.hypot(x - w * 0.68, y - h * 0.36) < h * 0.17;
      c = sun ? [255, 214, 170] : t > hill ? [38, 48, 104] : steps(t, x, y, 5) > 0.35 ? [150, 128, 214] : [84, 124, 220];
    }
    px(sx + x, sy + y, c);
  }
};
const LED: Record<'router' | 'echo' | 'speaker' | 'plug', RGB> = { router: [110, 240, 160], echo: [90, 200, 255], speaker: [255, 190, 110], plug: [255, 190, 110] };
const COIL: RGB = [255, 138, 76];
/** The warm wire that runs to and fro through the blanket. */
const coil = (x: number, y: number, [bx, by, w, h]: Rect) => { const row = y - by - 4, wave = Math.round(Math.sin((x - bx) / 13) * 1.6), k = row - wave; return k >= 0 && y < by + h - 2 && (k % 6 === 0 || ((k / 6) & 1 ? x === bx + 3 : x === bx + w - 4)) && x > bx + 2 && x < bx + w - 3; };

/** A phone on charge, filling up. */
const phone = (px: Pen, at: Spot, full: number) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) px(at.x + x, at.y + y, x > 0 && x < 3 && y > 0 && y < 7 ? (y >= 7 - full ? [120, 236, 160] : [44, 70, 110]) : [132, 190, 236]); };

/** Works out the lit picture: one red, green, blue and solid byte for each of its pixels. */
export const light = (kind: RoomKind, mood: Mood, asked: Lit, time = 0): Uint8ClampedArray<ArrayBuffer> => {
  const room = roomOf(kind, mood), lit = fit(room, asked), p = MOODS[mood], out = new Uint8ClampedArray(W * H * 4), day = mood === 'dawn', strength = day ? 0.5 : 1;
  const sources: { x: number; y: number; r: number; c: RGB; power: number; down?: boolean }[] = [];
  const add = (g: Glow | undefined, at: Spot, r: number, power: number, down = false) => { if (g?.on) sources.push({ ...at, r, c: g.colour, power: (0.3 + 0.7 * g.bright) * power * strength, down }); };
  add(lit.main, room.main, kind === 'outside' ? 90 : 150, 1.3, true);
  add(lit.lamp, room.lamp, 96, 1.4);
  if (lit.tv && room.tv) sources.push({ x: room.tv[0] + room.tv[2] / 2, y: room.tv[1] + room.tv[3] / 2, r: 78, c: [120, 165, 255], power: 0.6 * strength });
  else if (lit.laptop && room.laptop) sources.push({ x: room.laptop[0] + room.laptop[2] / 2, y: room.laptop[1] + room.laptop[3] / 2, r: 40, c: [150, 190, 255], power: 0.55 * strength });
  if (lit.heat && room.heat) sources.push({ x: room.heat[0] + room.heat[2] / 2, y: room.heat[1] + room.heat[3] / 2, r: 46, c: [255, 104, 50], power: 0.55 * strength });
  const small = (on: unknown, at: Spot | undefined, radius: number, c: RGB, power: number) => { if (on && at) sources.push({ ...at, r: radius, c, power: power * strength }); };
  if (lit.blanket && room.blanket) small(true, { x: room.blanket[0] + room.blanket[2] / 2, y: room.blanket[1] + 10 }, 66, [255, 112, 54], 0.75);
  small(lit.phone, room.phone && { x: room.phone.x + 2, y: room.phone.y + 4 }, 17, [150, 215, 255], 0.5);
  small(lit.console, room.console, 20, [120, 255, 150], 0.5);
  small(lit.leds?.echo, room.leds.echo, 18, LED.echo, 0.5);
  small(lit.leds?.speaker, room.notes && room.leds.speaker, 16, LED.speaker, 0.45);
  const win = room.windows[0], au = lit.aurora?.on ? lit.aurora : null, auPower = au ? (0.4 + 0.6 * au.bright) * strength : 0;
  const second: RGB = au ? [au.colour[2], au.colour[0] * 0.55 + 60, Math.min(255, au.colour[1] * 0.6 + 130)] : [0, 0, 0];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, a = i * 3, o = i * 4, glass = room.kind[i] === GLASS;
    let r = p.ambient[0], g = p.ambient[1], b = p.ambient[2];
    if (win && !room.outdoors && !glass) {
      // The window throws a slanted patch on the floor and a faint wash round itself.
      const shift = (y - FLOOR) * 1.1, near = Math.hypot(Math.max(win[0] - x, 0, x - win[0] - win[2]) / 46, Math.max(win[1] - y, 0, y - win[1] - win[3]) / 60);
      let m = lit.curtain ? 0 : steps(Math.max(0, 1 - near) * 0.55, x, y);
      if (!lit.curtain && y > FLOOR + 2 && x > win[0] + 4 + shift && x < win[0] + win[2] - 4 + shift) m += 0.55 * steps(1 - (y - FLOOR) / 36, x, y);
      r += p.moon[0] * m; g += p.moon[1] * m; b += p.moon[2] * m;
    }
    for (const s of sources) {
      const dx = x - s.x, dy = y - s.y, d = Math.hypot(dx, dy * (s.down ? 0.85 : 1.1));
      if (d > s.r) continue;
      let v = (1 - d / s.r) ** 1.35;
      // A shade sends its light down in a cone, with only a little escaping upwards.
      if (s.down) { const spread = dy <= 0 ? 0.16 : Math.min(1, Math.max(0.2, 1.5 - Math.abs(dx) / (dy * 1.15 + 10) * 0.9)); v *= spread; }
      if (glass) v *= 0.07;
      v = steps(Math.min(1, v * 1.35), x, y) * s.power;
      r += (s.c[0] / 255) * v; g += (s.c[1] / 255) * v; b += (s.c[2] / 255) * v;
    }
    if (au && !glass && y < FLOOR) {
      const wave = Math.sin(x / 19 + Math.sin(y / 15 + time * 0.5) * 1.5 + time * 0.35) * 0.5 + 0.5, fade = Math.max(0, 1 - y / 108), v = steps(wave ** 2 * fade, x, y, 6) * auPower * (room.kind[i] === WALL ? 1.15 : 0.5), t = Math.sin(x / 33 - time * 0.25) * 0.5 + 0.5;
      r += ((au.colour[0] * t + second[0] * (1 - t)) / 255) * v; g += ((au.colour[1] * t + second[1] * (1 - t)) / 255) * v; b += ((au.colour[2] * t + second[2] * (1 - t)) / 255) * v;
      if (room.kind[i] === WALL && (x * 7919 + y * 104729) % 397 === 0) { r += 0.9; g += 0.9; b += 1; }
    }
    // The bottom melts into the page.
    const end = y > H - 20 ? steps((y - H + 20) / 20, x, y, 5) : 0;
    const lum = [r, g, b];
    for (let j = 0; j < 3; j++) { const c = glass ? room.emi[a + j] * (room.outdoors ? 1 : 1) + lum[j] * 14 : room.alb[a + j] * lum[j]; out[o + j] = c + (p.bg[j] - c) * end; }
    out[o + 3] = 255;
  }
  const px = penOn(out);
  // Things that shine themselves
  const hot = (g: Glow | undefined, at: Spot, w: number, h: number, top: number) => { if (g?.on) for (let y = 0; y < h; y++) for (let x = -w - (y >> 1); x <= w + (y >> 1); x++) px(at.x + x, at.y + top + y, mix(g.colour, [255, 255, 255], 0.35 + 0.3 * g.bright), 0.55 + 0.45 * g.bright); };
  if (kind === 'outside' || kind === 'office' || kind === 'kitchen' || kind === 'bathroom') hot(lit.lamp, room.lamp, 2, 2, -1); else hot(lit.lamp, room.lamp, 3, 8, -5);
  hot(lit.main, room.main, 4, 2, -1);
  if (lit.tv && room.tv) show(px, room.tv, true, !!lit.console, 0); else if (lit.laptop && room.laptop) show(px, room.laptop, false, false, 0);
  if (lit.blanket && room.blanket) { const [bx, by, w, h] = room.blanket; for (let y = by; y < by + h; y++) for (let x = bx; x < bx + w; x++) if (coil(x, y, room.blanket)) px(x, y, COIL, 0.5); }
  if (lit.phone && room.phone) phone(px, room.phone, 5);
  if (lit.console && room.console) for (const [dx, dy, t] of [[0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1], [-1, 0, 0.5], [2, 0, 0.5], [0, -1, 0.5], [1, 2, 0.5]]) px(room.console.x + dx, room.console.y + dy, [214, 255, 220], t);
  if (lit.heat && room.heat) for (let y = room.heat[1] + 2; y < room.heat[1] + room.heat[3] - 2; y++) for (let x = room.heat[0] + 3; x < room.heat[0] + room.heat[2] - 2; x += 4) for (let j = 0; j < 2; j++) px(x + j, y, [255, 132, 74], 0.5);
  for (const k of ['router', 'echo', 'speaker', 'plug'] as const) { const at = room.leds[k]; if (!lit.leds?.[k] || !at) continue; const c = LED[k], wide = k === 'echo' ? 2 : 1; for (let x = -wide; x <= wide; x++) px(at.x + x, at.y, c, Math.abs(x) === wide ? 0.6 : 1); if (k !== 'echo') { px(at.x, at.y - 1, c, 0.35); px(at.x, at.y + 1, c, 0.35); } }
  if (lit.curtain && win && !room.outdoors) for (let y = win[1] - 3; y < win[1] + win[3] + 4; y++) for (let x = win[0] - 4; x < win[0] + win[2] + 4; x++) { const fold = (x + Math.round(Math.sin(y / 20))) % 7; px(x, y, ([96, 82, 120] as RGB).map((v, j) => v * (p.ambient[j] * 1.6 + (sources.length ? 0.28 : 0)) * (fold < 2 ? 0.6 : fold < 5 ? 1 : 1.25)) as RGB); }
  return out;
};

interface Part { at: Rect; draw(px: Pen, tick: number): void }
/** Everything that moves while it is on. Each part keeps to its own rectangle. */
const partsOf = (room: Room, mood: Mood, lit: Lit): Part[] => {
  const parts: Part[] = [], p = MOODS[mood], win = room.windows[0], day = mood === 'dawn' ? 0.7 : 1;
  const wisps = (x: number, y: number, wide: number, high: number, n: number, c: RGB, t: number): Part => ({ at: [x - wide / 2, y - high, wide, high], draw: (px, tick) => {
    for (let k = 0; k < n; k++) for (let j = 0; j < 5; j++) { const up = ((tick * 0.45 + (k * high) / n * 1.7) % (high + 5)) - j; if (up < 0 || up >= high) continue; const base = x - wide / 2 + ((k + 0.5) * wide) / n; px(Math.min(x + wide / 2 - 1, Math.max(x - wide / 2, base + Math.sin(up / 3.2 + k * 2) * 1.6)), y - 1 - up, c, t * (1 - up / high) * day); }
  } });
  if (p.fall.length && win) {
    const [wx, wy, ww, wh] = win, snow = mood === 'snow' || mood === 'autumn';
    if (!lit.curtain || room.outdoors) parts.push({ at: win, draw: (px, tick) => {
      const q = rnd(29), count = Math.round((ww * wh) / (snow ? 90 : 105));
      for (let k = 0; k < count; k++) {
        const sx = q() * ww, sy = q() * wh, speed = snow ? 0.35 + q() * 0.5 : 5 + q() * 4, len = snow ? 1 : 3 + ((q() * 4) | 0), c = p.fall[k % 2];
        const y0 = Math.floor((sy + tick * speed) % (wh + len)), x0 = Math.floor((sx + (snow ? Math.sin(tick / 14 + k) * 3 : 0) + ww) % ww);
        for (let j = 0; j < len; j++) { const y = y0 - j; if (y >= 0 && y < wh && room.kind[(wy + y) * W + wx + x0] === GLASS) px(wx + x0, wy + y, c, snow ? 0.8 : 0.5 - j * 0.06); }
      }
    } });
  }
  if (lit.heat && room.heat) { const [x, y, w] = room.heat; parts.push(wisps(x + w / 2, y, w, 20, 5, [255, 150, 96], 0.4)); }
  if (lit.tv && room.tv) { const at = room.tv; parts.push({ at, draw: (px, tick) => show(px, at, true, !!lit.console, tick) }); }
  else if (lit.laptop && room.laptop) { const at = room.laptop; parts.push({ at, draw: (px, tick) => show(px, at, false, false, tick) }); }
  if (lit.blanket && room.blanket) { const at = room.blanket; parts.push({ at, draw: (px, tick) => { for (let y = at[1]; y < at[1] + at[3]; y++) for (let x = at[0]; x < at[0] + at[2]; x++) if (coil(x, y, at)) px(x, y, [255, 196, 130], 0.55 * Math.max(0, Math.sin(x / 15 - tick / 8))); } }); }
  if (lit.phone && room.phone) { const at = room.phone; parts.push({ at: [at.x, at.y, 4, 8], draw: (px, tick) => phone(px, at, 1 + (Math.floor(tick / 7) % 6)) }); }
  if (lit.kettle && room.kettle) parts.push(wisps(room.kettle.x, room.kettle.y, 12, 20, 3, [226, 234, 244], 0.7));
  if (lit.leds?.speaker && room.notes) {
    const { x, y } = room.notes, high = 26;
    parts.push({ at: [x - 9, y - high, 20, high], draw: (px, tick) => { for (let k = 0; k < 2; k++) { const up = (tick * 0.4 + k * 15) % 30; if (up >= high - 5) continue; const nx = x - 2 + k * 3 + Math.round(Math.sin(up / 5 + k * 2) * 3), ny = y - 3 - Math.floor(up), t = Math.min(1, (high - 5 - up) / 9) * 0.95; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1], [2, 1], [2, 0], [2, -1], [2, -2], [3, -2], [4, -1]]) px(nx + a, ny + b, [255, 206, 138], t); } } });
  }
  const led = room.leds;
  if (lit.leds?.router && led.router) { const at = led.router; parts.push({ at: [at.x - 1, at.y - 1, 3, 3], draw: (px, tick) => { if ((tick * 7919) % 13 < 4) px(at.x, at.y, [20, 60, 44], 0.8); } }); }
  if (lit.leds?.echo && led.echo) { const at = led.echo; parts.push({ at: [at.x - 2, at.y, 5, 1], draw: (px, tick) => px(at.x - 2 + (Math.floor(tick / 3) % 5), at.y, [226, 250, 255]) }); }
  return parts;
};
/** Moves the picture on by one step. Draws on a copy of the lit picture and says which parts of it changed. */
export const animate = (kind: RoomKind, mood: Mood, asked: Lit, from: Uint8ClampedArray, to: Uint8ClampedArray, tick: number): Rect[] => {
  const room = roomOf(kind, mood), parts = partsOf(room, mood, fit(room, asked)), px = penOn(to);
  for (const { at: [x, y, w, h] } of parts) for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) to.set(from.subarray((j * W + x) * 4, (j * W + x + w) * 4), (j * W + x) * 4);
  for (const part of parts) part.draw(px, tick);
  return parts.map(part => part.at);
};
export const moves = (kind: RoomKind, mood: Mood, asked: Lit) => { const room = roomOf(kind, mood); return partsOf(room, mood, fit(room, asked)).length > 0; };
