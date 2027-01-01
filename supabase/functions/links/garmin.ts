/**
 * Garmin Connect Personal API: read only, with a key James makes himself. https://developer.garmin.com/gc-developer-program/personal/personal-api/
 * Garmin's reference is not public in full, so the readers below look for the named values wherever they sit in an answer.
 * If an answer has something in it but nothing could be read, its shape (never its values) is kept in state.odd.
 */
import { messages, toTrack, unzip } from './fit.ts';
import { addDays, bearer, call, local, Refused, SignIn, writeAll, type Ctx, type Json, type Row } from './shared.ts';

const API = 'https://personal.connectapi.garmin.com';
/** Steps allow 28 days at a time, sleep 31. */
const CHUNK = 28;
const HISTORY = 730;

export const exchange = async (ctx: Ctx) => {
  try {
    const t = await call(`${API}/personalapitoken-service/personal-api/personal-api-key/token`, { method: 'POST', headers: { accept: '*/*', authorization: `ApiKey ${ctx.secret.key}` } });
    const token = (typeof t === 'string' ? t : t?.access_token ?? t?.token ?? '').trim();
    if (!token) throw new Error('Garmin answered, but without a pass.');
    let exp = ctx.now() + 3600_000;
    try { exp = JSON.parse(atob(token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/'))).exp * 1000; } catch { /* keep an hour */ }
    ctx.secret = { ...ctx.secret, access: token, exp };
    await ctx.keep();
  } catch (e) {
    if (e instanceof Refused && [400, 401, 403, 404].includes(e.status)) throw new SignIn('Garmin did not accept the key. Make a new one and paste it in.');
    throw e;
  }
};
const api = async (ctx: Ctx, path: string, get: (url: string, init: RequestInit) => Promise<Json> = call): Promise<Json> => {
  if (!ctx.secret.access || ctx.secret.exp < ctx.now() + 300_000) await exchange(ctx);
  const go = () => get(API + path, { headers: bearer(ctx.secret.access) });
  try { return await go(); } catch (e) {
    if (!(e instanceof Refused) || e.status !== 401) throw e;
    await exchange(ctx);
    return go();
  }
};

/* ---------- Reading answers ---------- */
/** Every object anywhere inside, with a `values` object beside its date folded in. */
export const objects = function* (j: Json): Generator<Json> {
  if (Array.isArray(j)) { for (const x of j) yield* objects(x); return; }
  if (!j || typeof j !== 'object') return;
  yield j.values && !Array.isArray(j.values) && typeof j.values === 'object' ? { ...j, ...j.values } : j;
  for (const v of Object.values(j)) if (v && typeof v === 'object') yield* objects(v);
};
const day = (s: Json): string | null => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);
const num = (...n: Json[]): number | null => n.find(x => typeof x === 'number' && Number.isFinite(x) && x > 0) ?? null;
/** A "Local" time in milliseconds is the clock on the wall written as if it were UTC. */
const wall = (v: Json): string | null => (typeof v === 'number' ? new Date(v).toISOString().slice(11, 16) : typeof v === 'string' ? /[T ](\d{2}:\d{2})/.exec(v)?.[1] ?? null : null);
const gmt = (v: Json): string | null => {
  const ms = typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(/Z|[+-]\d\d:?\d\d$/.test(v) ? v : `${v.replace(' ', 'T')}Z`) : NaN;
  return Number.isFinite(ms) ? local(ms).time : null;
};
const perDay = (rows: Row[]) => [...new Map(rows.map(r => [r.id, r])).values()];

export const stepRows = (j: Json): Row[] => perDay([...objects(j)].flatMap(o => {
  const d = day(o.calendarDate), n = num(o.totalSteps);
  return d && n ? [{ id: `steps:${d}`, kind: 'fit-steps', data: { day: d, steps: Math.round(n), source: 'garmin' } }] : [];
}));
export const sleepRows = (j: Json): Row[] => perDay([...objects(j)].flatMap(o => {
  const d = day(o.calendarDate), secs = num(o.sleepTimeSeconds, o.sleepTimeInSeconds, o.totalSleepTimeInSeconds);
  if (!d || !secs) return [];
  const score = num(o.sleepScores?.overall?.value, o.sleepScore, o.overallSleepScore);
  return [{
    id: `sleep:${d}`, kind: 'fit-sleep', first: { quality: null, notes: score ? `Garmin sleep score ${Math.round(score)}` : '' },
    data: { day: d, minutes: Math.round(secs / 60), bed: wall(o.sleepStartTimestampLocal) ?? gmt(o.sleepStartTimestampGMT), wake: wall(o.sleepEndTimestampLocal) ?? gmt(o.sleepEndTimestampGMT), source: 'garmin' },
  }];
}));
export const weightRows = (j: Json): Row[] => perDay([...objects(j)].flatMap(o => {
  const d = day(o.calendarDate), w = num(o.weight);
  if (!d || !w) return [];
  const kg = Math.round((w > 1000 ? w / 1000 : w) * 10) / 10; // sent in grams
  return kg >= 25 && kg <= 350 ? [{ id: `weight:${d}`, kind: 'fit-weight', data: { day: d, kg, source: 'garmin' } }] : [];
}));
/** What the watch thinks was burnt: just by living, by moving, and both. Today's numbers are so far. */
export const burnRows = (j: Json): Row[] => perDay([...objects(j)].flatMap(o => {
  const d = day(o.calendarDate), c = o.calories, total = num(c?.burnedTotal);
  return d && total ? [{ id: `burn:${d}`, kind: 'fit-burn', data: { day: d, total: Math.round(total), resting: Math.round(num(c.burnedResting) ?? 0), active: Math.round(num(c.burnedActive) ?? 0), source: 'garmin' } }] : [];
}));
const SPORTS: [RegExp, string][] = [
  [/strength|weight_?training|crossfit/, 'strength'], [/run|treadmill/, 'run'], [/swim/, 'swim'], [/cycl|bik|ride|bmx/, 'cycle'], [/walk|hik|rucking|steps/, 'walk'],
  [/soccer|football|tennis|badminton|squash|padel|pickleball|golf|rugby|cricket|basketball|volleyball|hockey|boxing|martial|climb|bouldering|ski|snowboard|skat|surf|row|paddl|sport/, 'sport'],
];
export const workoutRows = (j: Json): Row[] => perDay([...objects(j)].flatMap(o => {
  const start = o.startTimeLocal, d = day(start);
  if (!o.activityId || !d) return [];
  const type = String(o.activityType?.typeKey ?? o.activityTypeKey ?? (typeof o.activityType === 'string' ? o.activityType : '')).toLowerCase();
  const secs = num(o.duration, o.movingDuration, o.elapsedDuration), m = num(o.distance), kcal = num(o.calories), hr = num(o.averageHR, o.averageHeartRate);
  return [{
    id: `garmin:${o.activityId}`, kind: 'fit-workout',
    // His to change afterwards: the name, the sport and his notes.
    first: { title: o.activityName?.trim() || 'Workout', sport: SPORTS.find(([re]) => re.test(type))?.[1] ?? 'other', notes: '', exercises: [], source: 'garmin' },
    data: { day: d, time: wall(start), minutes: secs && Math.round(secs / 6) / 10, km: m && m >= 50 ? Math.round(m / 10) / 100 : null, kcal: kcal && Math.round(kcal), hr: hr && Math.round(hr) },
  }];
}));
/** The names and kinds of value in an answer, without any of the values. */
export const shape = (j: Json, deep = 4): Json =>
  Array.isArray(j) ? (j.length ? [shape(j[0], deep - 1)] : []) : j && typeof j === 'object' ? (deep > 0 ? Object.fromEntries(Object.entries(j).slice(0, 40).map(([k, v]) => [/^\d/.test(k) ? '(number)' : k, shape(v, deep - 1)])) : '{}') : j === null ? 'null' : typeof j;
const hasAny = (j: Json): boolean => (Array.isArray(j) ? j.length > 0 : !!j && typeof j === 'object' && Object.values(j).some(v => (Array.isArray(v) ? v.length > 0 : false)));

const activities = async (ctx: Ctx, a: string, b: string): Promise<Json[]> => {
  const out: Json[] = [];
  for (let start = 0; start < 1000; start += 40) {
    const r = await api(ctx, `/activitylist-service/activities/search/activities?start=${start}&limit=40&startDate=${a}&endDate=${b}`);
    const page: Json[] = Array.isArray(r) ? r : r?.activityList ?? r?.activities ?? [];
    out.push(...page);
    if (page.length < 40) break;
  }
  return out;
};
const SOURCES: [string, (ctx: Ctx, a: string, b: string) => Promise<Json>, (j: Json) => Row[]][] = [
  ['workouts', activities, workoutRows],
  ['steps', (c, a, b) => api(c, `/usersummary-service/stats/steps/daily/${a}/${b}`), stepRows],
  ['sleep', (c, a, b) => api(c, `/sleep-service/sleep/dailySleepSummariesByDate?startDate=${a}&endDate=${b}`), sleepRows],
  ['weight', (c, a, b) => api(c, `/weight-service/weight/range/${a}/${b}?includeAll=true`), weightRows],
  ['calories', (c, a, b) => api(c, `/usersummary-service/v2/dailysummaries?startDate=${a}&endDate=${b}`), burnRows],
];
const bring = async (ctx: Ctx, a: string, b: string, only?: string) => {
  const sources = SOURCES.filter(x => !only || x[0] === only);
  const s = ctx.state, rows: Row[] = [];
  let failed = 0, last: unknown;
  for (const [name, get, read] of sources) {
    try {
      const j = await get(ctx, a, b), got = read(j);
      rows.push(...got);
      // Each exercise has a file of its own to fetch, when there is time.
      if (name === 'workouts') for (const r of got) { const id = r.id.slice(7); if (!(id in (s.tracks ?? {}))) s.tracks = { ...s.tracks, [id]: 0 }; }
      s.found = { ...s.found, [name]: (s.found?.[name] ?? 0) + got.length };
      if (got.length) { if (s.odd) delete s.odd[name]; } else if (hasAny(j) && !s.found[name]) s.odd = { ...s.odd, [name]: shape(j) };
      if (s.missed) delete s.missed[name];
    } catch (e) {
      // One kind may not exist for this watch or this far back. The others still count.
      if (!(e instanceof Refused) || ![400, 404].includes(e.status)) throw e;
      failed++; last = e;
      s.missed = { ...s.missed, [name]: e.status };
    }
  }
  if (failed === sources.length && !only) throw last;
  await writeAll(ctx, rows);
};

/* ---------- The file for each exercise ---------- */
const file = async (url: string, init: RequestInit): Promise<Uint8Array> => {
  const res = await fetch(url, { ...init, headers: { ...init.headers, accept: '*/*' }, signal: AbortSignal.timeout(25_000) });
  if (!res.ok) throw new Refused(res.status, new URL(url).hostname, '');
  return new Uint8Array(await res.arrayBuffer());
};
const TRIES = 3, GOT = 9;
/** state.tracks holds, for each exercise, how many times its file was asked for, or GOT once there is nothing more to do. */
const tracks = async (ctx: Ctx): Promise<boolean> => {
  const s = ctx.state;
  // Exercises brought in before routes were read.
  if (!s.tracksFrom) {
    const old = (await ctx.read(['fit-workout'])).filter(r => r.id.startsWith('garmin:')).map(r => [r.id.slice(7), 0]);
    s.tracks = { ...Object.fromEntries(old), ...s.tracks };
    s.tracksFrom = true;
  }
  const left = () => Object.keys(s.tracks).filter(id => s.tracks[id] < TRIES).sort((a, b) => s.tracks[a] - s.tracks[b] || +b - +a);
  const todo = left();
  for (const id of todo) {
    if (ctx.now() >= ctx.until) break;
    s.tracks[id]++;
    try {
      const fit = await unzip(await api(ctx, `/download-service/files/activity/${id}`, file));
      const track = fit && toTrack(messages(fit));
      if (track) await ctx.write([{ id: `track:${id}`, kind: 'fit-track', data: track }]);
      s.tracks[id] = GOT;
    } catch (e) {
      // Typed in by hand, so there is no file.
      if (e instanceof Refused && [400, 404].includes(e.status)) { s.tracks[id] = GOT; continue; }
      if (e instanceof Refused || e instanceof SignIn) { s.tracks[id]--; throw e; }
      // A file this cannot read. Its name is all that is kept.
      console.error('garmin track', e instanceof Error ? e.name : 'unknown');
    }
    await ctx.keep();
  }
  return left().length > 0 && ctx.now() >= ctx.until;
};
/** The last few days every time, since a watch can sync late, and then two years of history, a month at a time. */
export const sync = async (ctx: Ctx): Promise<{ more: boolean }> => {
  const s = ctx.state, today = local(ctx.now()).day;
  s.goal ??= addDays(today, -HISTORY);
  const late = s.upTo ? addDays(s.upTo, -3) : addDays(today, -CHUNK + 1);
  for (let a = late; a <= today; a = addDays(a, CHUNK)) { const b = addDays(a, CHUNK - 1); await bring(ctx, a, b < today ? b : today); }
  s.upTo = today;
  s.back ??= addDays(late, -1);
  while (s.back > s.goal && ctx.now() < ctx.until) {
    await bring(ctx, addDays(s.back, -CHUNK + 1), s.back);
    s.back = addDays(s.back, -CHUNK);
    await ctx.keep();
  }
  if (s.back > s.goal) return { more: true };
  // Calories came later than the rest, so links made before then fetch their own history once.
  s.burnBack ??= addDays(today, -1);
  while (s.burnBack > s.goal && ctx.now() < ctx.until) {
    await bring(ctx, addDays(s.burnBack, -89), s.burnBack, 'calories');
    s.burnBack = addDays(s.burnBack, -90);
    await ctx.keep();
  }
  return { more: s.burnBack > s.goal || await tracks(ctx) };
};
