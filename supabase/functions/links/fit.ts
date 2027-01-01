/**
 * Reads the file a watch makes for one exercise: a zip holding a FIT file. https://developer.garmin.com/fit/protocol/
 * Only what the exercise page draws is kept: where, when, how high, how fast and the heart rate.
 */
type Fields = Map<number, number>;
export interface Message { type: number; f: Fields }

/** The FIT file out of a zip, or the bytes themselves if they are one already. */
export const unzip = async (b: Uint8Array): Promise<Uint8Array | null> => {
  const isFit = (x: Uint8Array) => x.length > 14 && x[8] === 0x2e && x[9] === 0x46 && x[10] === 0x49 && x[11] === 0x54;
  if (isFit(b)) return b;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let end = b.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) return null;
  for (let n = v.getUint16(end + 10, true), at = v.getUint32(end + 16, true); n-- > 0;) {
    if (v.getUint32(at, true) !== 0x02014b50) return null;
    const how = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), head = v.getUint32(at + 42, true);
    const from = head + 30 + v.getUint16(head + 26, true) + v.getUint16(head + 28, true), part = b.slice(from, from + size);
    const out = how === 8 ? new Uint8Array(await new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : part;
    if (isFit(out)) return out;
    at += 46 + v.getUint16(at + 28, true) + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return null;
};

/** Number types by the low five bits of their code: bytes, how to read one, and the value that means "nothing here". */
const TYPES: Record<number, [number, (v: DataView, at: number, le: boolean) => number, number]> = {
  0: [1, (v, a) => v.getUint8(a), 0xff], 1: [1, (v, a) => v.getInt8(a), 0x7f], 2: [1, (v, a) => v.getUint8(a), 0xff],
  3: [2, (v, a, l) => v.getInt16(a, l), 0x7fff], 4: [2, (v, a, l) => v.getUint16(a, l), 0xffff],
  5: [4, (v, a, l) => v.getInt32(a, l), 0x7fffffff], 6: [4, (v, a, l) => v.getUint32(a, l), 0xffffffff],
  8: [4, (v, a, l) => v.getFloat32(a, l), NaN], 9: [8, (v, a, l) => v.getFloat64(a, l), NaN],
  10: [1, (v, a) => v.getUint8(a), 0], 11: [2, (v, a, l) => v.getUint16(a, l), 0], 12: [4, (v, a, l) => v.getUint32(a, l), 0],
};
const TIME = 253;
export const messages = (b: Uint8Array): Message[] => {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out: Message[] = [];
  const defs = new Map<number, { type: number; le: boolean; fields: [number, number, number][]; skip: number }>();
  let at = b[0], time = 0;
  const end = Math.min(b.length, at + v.getUint32(4, true));
  while (at < end) {
    const h = b[at++], short = h & 0x80, id = short ? (h >> 5) & 3 : h & 15;
    if (!short && h & 0x40) {
      const le = b[at + 1] === 0, type = v.getUint16(at + 2, le), n = b[at + 4];
      at += 5;
      const fields: [number, number, number][] = [];
      for (let i = 0; i < n; i++, at += 3) fields.push([b[at], b[at + 1], b[at + 2] & 31]);
      let skip = 0;
      if (h & 0x20) { const dev = b[at++]; for (let i = 0; i < dev; i++, at += 3) skip += b[at + 1]; }
      defs.set(id, { type, le, fields, skip });
      continue;
    }
    const d = defs.get(id);
    if (!d) break; // not a file this can follow any further
    const f: Fields = new Map();
    for (const [num, size, base] of d.fields) {
      const t = TYPES[base];
      // Lists are read as their first value; nothing used here is a list.
      if (t && size >= t[0] && at + size <= end) { const x = t[1](v, at, d.le); if (x !== t[2] && !Number.isNaN(x)) f.set(num, x); }
      at += size;
    }
    at += d.skip;
    if (short) { time += ((h & 31) - (time & 31) + 32) & 31; f.set(TIME, time); } else if (f.has(TIME)) time = f.get(TIME)!;
    out.push({ type: d.type, f });
  }
  return out;
};

export interface Split { km: number; secs: number; up: number | null; hr: number | null }
export interface Track {
  /** The line on the map, as an encoded polyline with one place for each entry of `t`. Empty indoors. */
  line: string;
  /** Seconds from the start with pauses left out, metres, metres above the sea, beats a minute. */
  t: number[]; d: number[] | null; alt: number[] | null; hr: number[] | null;
  splits: Split[];
  /** Fastest seconds over each of these distances, in metres. */
  best: Record<string, number>;
  moving: number; up: number | null; down: number | null; hrMax: number | null;
  /** Steps a minute on foot, turns of the pedals on a bike. */
  cadence: number | null;
}
const KEEP = 500, BEST = [400, 1000, 1609, 5000, 10000, 21097];
export const encodeLine = (p: [number, number][]): string => {
  let out = '', was = [0, 0];
  for (const q of p) {
    const now = [Math.round(q[0] * 1e5), Math.round(q[1] * 1e5)];
    for (const i of [0, 1]) { let n = now[i] - was[i]; n = n < 0 ? ~(n * 2) : n * 2; while (n >= 32) { out += String.fromCharCode((32 | (n & 31)) + 63); n = Math.floor(n / 32); } out += String.fromCharCode(n + 63); }
    was = now;
  }
  return out;
};
const metres = (a: [number, number], b: [number, number]) => {
  const r = Math.PI / 180, x = (b[1] - a[1]) * r * Math.cos(((a[0] + b[0]) / 2) * r), y = (b[0] - a[0]) * r;
  return Math.hypot(x, y) * 6371000;
};
interface Spot { t: number; at: [number, number] | null; d: number | null; alt: number | null; hr: number | null; cad: number | null }
/** Carries the last known value over gaps, and the first one back to the start. */
const filled = (l: (number | null)[], dp = 0): number[] | null => {
  const first = l.find(x => x !== null);
  if (first == null || l.filter(x => x !== null).length < l.length * 0.2) return null;
  let last: number = first;
  const p = 10 ** dp;
  return l.map(x => { last = x ?? last; return Math.round(last * p) / p; });
};
/** Climb and drop, ignoring wobbles under three metres, which a watch makes standing still. */
export const climb = (alt: (number | null)[]): [number, number] => {
  let up = 0, down = 0, from: number | null = null;
  for (const a of alt) {
    if (a === null) continue;
    from ??= a;
    if (a - from >= 3) { up += a - from; from = a; } else if (from - a >= 3) { down += from - a; from = a; }
  }
  return [Math.round(up), Math.round(down)];
};
export const toTrack = (all: Message[]): Track | null => {
  const spots: Spot[] = [];
  let t = 0, was = 0, paused = false, d = 0, place: [number, number] | null = null;
  for (const { type, f } of all) {
    const at = f.get(TIME);
    if (type === 21 && f.get(0) === 0 && at) {
      // The timer. Time only counts while it runs.
      const k = f.get(1);
      if (k === 0) { if (paused) was = at; paused = false; } else if (k === 1 || k === 4 || k === 9) { if (was && at > was && !paused) t += at - was; was = at; paused = true; }
    }
    if (type !== 20 || !at) continue;
    if (was && at > was && !paused) t += at - was;
    was = at;
    const la = f.get(0), lo = f.get(1), here: [number, number] | null = la === undefined || lo === undefined ? null : [(la * 180) / 2 ** 31, (lo * 180) / 2 ** 31];
    const far = f.get(5);
    if (far !== undefined) d = far / 100; else if (here && place) d += metres(place, here);
    if (here) place = here;
    const alt = f.get(78) ?? f.get(2), cad = f.get(4);
    spots.push({ t, at: here, d: far !== undefined || place ? d : null, alt: alt === undefined ? null : alt / 5 - 500, hr: f.get(3) ?? null, cad: cad ?? null });
  }
  if (spots.length < 10 || t < 30) return null;
  const s = all.filter(m => m.type === 18), sum = (n: number) => { const l = s.flatMap(m => m.f.get(n) ?? []); return l.length ? l.reduce((a, b) => a + b, 0) : null; };
  const sport = s[0]?.f.get(5), onFoot = sport === 1 || sport === 11 || sport === 17;
  const total = spots.at(-1)!.d ?? 0, alts = spots.map(x => x.alt), flat = alts.every(a => a === null);
  const [up, down] = climb(alts);
  /** Seconds at a distance, between the two readings either side. */
  const timeAt = (m: number, from = 1) => {
    let i = from;
    while (i < spots.length - 1 && spots[i].d! < m) i++;
    const a = spots[i - 1], b = spots[i], gap = b.d! - a.d!;
    return { i, t: gap > 0 ? a.t + (b.t - a.t) * Math.max(0, Math.min(1, (m - a.d!) / gap)) : b.t };
  };
  const splits: Split[] = [], best: Record<string, number> = {};
  if (total >= 400 && spots.every(x => x.d !== null)) {
    for (let m = 0, i = 1, from = 0; total - m >= 100; m += 1000) {
      const e = timeAt(Math.min(total, m + 1000), i), part = spots.slice(i - 1, e.i + 1), hr = part.flatMap(x => x.hr ?? []);
      splits.push({ km: Math.round(Math.min(1000, total - m)) / 1000, secs: Math.round(e.t - from), up: flat ? null : Math.round((part.at(-1)!.alt ?? 0) - (part[0].alt ?? 0)), hr: hr.length ? Math.round(hr.reduce((a, b) => a + b, 0) / hr.length) : null });
      i = e.i; from = e.t;
    }
    for (const m of BEST) {
      if (total < m * 0.995) continue;
      let least = Infinity;
      for (let a = 0, i = 1; a < spots.length && spots[a].d! + m * 0.995 <= total; a++) { const e = timeAt(Math.min(total, spots[a].d! + m), Math.max(i, a + 1)); i = e.i; least = Math.min(least, e.t - spots[a].t); }
      if (Number.isFinite(least) && least > 0) best[m] = Math.round(least);
    }
  }
  const many = Math.min(KEEP, spots.length), kept = Array.from({ length: many }, (_, i) => spots[Math.round((i * (spots.length - 1)) / (many - 1))]);
  let seen = spots.find(x => x.at)?.at ?? null;
  const line = seen ? encodeLine(kept.map(x => (seen = x.at ?? seen)!)) : '';
  const cads = spots.flatMap(x => x.cad || []), hrs = spots.flatMap(x => x.hr ?? []);
  return {
    line, t: kept.map(x => Math.round(x.t)), d: total >= 50 ? filled(kept.map(x => x.d)) : null, alt: filled(kept.map(x => x.alt), 1), hr: filled(kept.map(x => x.hr)),
    splits, best, moving: Math.round(t), up: sum(22) ?? (flat ? null : up), down: sum(23) ?? (flat ? null : down), hrMax: hrs.length ? Math.max(...hrs) : null,
    cadence: cads.length ? Math.round((cads.reduce((a, b) => a + b, 0) / cads.length) * (onFoot ? 2 : 1)) : null,
  };
};
