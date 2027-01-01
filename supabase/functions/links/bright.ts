/**
 * Smart meter readings through Bright, Hildebrand's free app for UK homes, whoever the supplier is. Read only.
 * Individuals may read their own home this way: https://docs.glowmarkt.com/GlowmarktAPIDataRetrievalDocumentationIndividualUserForBright.pdf
 * There is no key to make. A pass lasts 7 days and only the email and password can get another, so both are kept in private.links.
 * Readings come every half hour, in UTC and late. They are added up here into UK days, so the two clock changes come out right.
 */
import { addDays, call, local, Refused, SignIn, writeAll, type Ctx, type Json, type Row } from './shared.ts';

const API = 'https://api.glowmarkt.com/api/v0-1';
/** Not a secret: the guide gives this to everyone who reads their own home. */
const APP = 'b0f1b774-a586-4f72-9edd-27ead8aa7a8d';
/** Half-hours can be asked for 10 days at a time. One less leaves room for the hour a clock change adds. */
const CHUNK = 9;
const HISTORY = 395;
const KINDS = { elec: ['electricity.consumption', 'electricity.consumption.cost'], gas: ['gas.consumption', 'gas.consumption.cost'] } as const;
export type Fuel = keyof typeof KINDS;
type Slot = [number, number];

const signIn = async (ctx: Ctx) => {
  const no = () => new SignIn('Bright did not accept that email and password. Use the ones you sign in to the Bright app with.');
  let t: Json;
  try {
    t = await call(`${API}/auth`, { method: 'POST', headers: { applicationId: APP, 'content-type': 'application/json' }, body: JSON.stringify({ username: ctx.secret.id, password: ctx.secret.key }) });
  } catch (e) {
    if (e instanceof Refused && [400, 401, 403].includes(e.status)) throw no();
    throw e;
  }
  if (!t?.token || t.valid === false) throw no();
  ctx.secret = { ...ctx.secret, access: t.token, exp: t.exp ? t.exp * 1000 : ctx.now() + 6 * 864e5 };
  await ctx.keep();
};
const api = async (ctx: Ctx, path: string): Promise<Json> => {
  if (!ctx.secret.access || ctx.secret.exp < ctx.now() + 300_000) await signIn(ctx);
  const go = () => call(API + path, { headers: { applicationId: APP, token: ctx.secret.access } });
  try { return await go(); } catch (e) {
    if (!(e instanceof Refused) || e.status !== 401) throw e;
    await signIn(ctx);
    return go();
  }
};

/** Which readings this home has. Kept, and looked up again once a day in case a meter was added. */
export const findMeters = async (ctx: Ctx) => {
  const found: Record<string, string[]> = {};
  for (const home of (await api(ctx, '/virtualentity')) ?? []) {
    for (const r of (await api(ctx, `/virtualentity/${home.veId}/resources`))?.resources ?? []) (found[r.classifier] ??= []).push(r.resourceId);
  }
  if (!Object.values(KINDS).some(([use]) => found[use]?.length)) throw new Error('Bright has no meter on this account yet. Finish adding your meter in the Bright app, then connect again.');
  ctx.state.meters = found;
  ctx.state.metersAt = ctx.now();
};
/** The moment a UK day starts. */
export const startOf = (day: string): number => {
  const utc = Date.parse(`${day}T00:00:00Z`);
  return local(utc).time === '00:00' ? utc : utc - 3600_000;
};
const stamp = (ms: number) => new Date(ms).toISOString().slice(0, 19);
/** A home can have the same reading listed twice, such as from an old meter. The first with something in it is used. */
const slots = async (ctx: Ctx, classifier: string, a: string, b: string): Promise<Slot[]> => {
  const from = startOf(a), to = startOf(addDays(b, 1));
  for (const id of ctx.state.meters[classifier] ?? []) {
    const r = await api(ctx, `/resource/${id}/readings?${new URLSearchParams({ from: stamp(from), to: stamp(to - 1000), period: 'PT30M', offset: '0', function: 'sum', nulls: '1' })}`);
    // Gas in cubic metres, as some meters send it, becomes kWh the way bills do it, with a usual heat value.
    const times = /^m(3|³)$/i.test(r?.units ?? '') ? (1.02264 * 39.5) / 3.6 : 1;
    const got = ((r?.data ?? []) as Json[]).filter(([at, v]) => typeof v === 'number' && v >= 0 && at * 1000 >= from && at * 1000 < to).map(([at, v]): Slot => [at * 1000, v * times]);
    if (got.some(([, v]) => v > 0)) return got;
  }
  return [];
};
export const dayRows = (fuel: Fuel, use: Slot[], cost: Slot[]): Row[] => {
  const days = new Map<string, { hours: (number | null)[]; kwh: number; slots: number; pence: number }>();
  for (const [at, v] of use) {
    // A home always uses a little electricity, so nothing at all means the reading has not arrived.
    if (fuel === 'elec' && v === 0) continue;
    const { day, time } = local(at), h = +time.slice(0, 2);
    const d = days.get(day) ?? { hours: Array(24).fill(null), kwh: 0, slots: 0, pence: 0 };
    days.set(day, d);
    d.hours[h] = (d.hours[h] ?? 0) + v;
    d.kwh += v;
    d.slots++;
  }
  for (const [at, v] of cost) { const d = days.get(local(at).day); if (d) d.pence += v; }
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return [...days].map(([day, d]) => ({
    id: `energy:${fuel}:${day}`, kind: 'energy-day', mirror: true,
    data: { day, fuel, kwh: round(d.kwh), pence: d.pence > 0 ? Math.round(d.pence) : null, hours: d.hours.map(h => h === null ? null : round(h)), slots: d.slots },
  }));
};
const bring = async (ctx: Ctx, a: string, b: string) => {
  for (const fuel of ['elec', 'gas'] as const) {
    const use = await slots(ctx, KINDS[fuel][0], a, b);
    if (use.length) await writeAll(ctx, dayRows(fuel, use, await slots(ctx, KINDS[fuel][1], a, b)));
  }
};
/** The last nine days every time, since readings arrive late, and then 13 months of history. */
export const sync = async (ctx: Ctx): Promise<{ more: boolean }> => {
  const s = ctx.state, today = local(ctx.now()).day;
  if (!s.meters || ctx.now() - s.metersAt > 864e5) await findMeters(ctx);
  s.since ??= today;
  const late = s.upTo && s.upTo < today ? addDays(s.upTo, -CHUNK + 1) : addDays(today, -CHUNK + 1);
  for (let a = late; a <= today; a = addDays(a, CHUNK)) { const b = addDays(a, CHUNK - 1); await bring(ctx, a, b < today ? b : today); }
  s.upTo = today;
  // Bright fills in a new home's past over its first days, so the history is read once a day for the first week.
  if (s.readOn && s.readOn < today && s.readOn <= addDays(s.since, 7)) { delete s.back; delete s.readOn; }
  if (s.readOn) return { more: false };
  s.goal = addDays(today, -HISTORY);
  s.back ??= addDays(today, -CHUNK);
  while (s.back > s.goal && ctx.now() < ctx.until) {
    await bring(ctx, addDays(s.back, -CHUNK + 1), s.back);
    s.back = addDays(s.back, -CHUNK);
    await ctx.keep();
  }
  if (s.back > s.goal) return { more: true };
  s.readOn = today;
  return { more: false };
};
