/**
 * The live links: Google Calendar, Garmin, Monzo and the smart meter (Bright). Three callers reach this, so it checks each itself and is deployed with "verify JWT" off:
 *   the dashboard, signed in (am_i_signed_in);  the scheduler, every 15 minutes, with its own key;
 *   Google or Monzo sending the person back after sign-in, with a one-time code that was made here.
 * Keys and tokens are kept in private.links and never sent to the browser. See supabase/migrations.
 */
import * as bright from './bright.ts';
import * as garmin from './garmin.ts';
import * as google from './google.ts';
import * as monzo from './monzo.ts';
import { addDays, Refused, SignIn, type Ctx, type Json } from './shared.ts';

declare const Deno: { env: { get(k: string): string | undefined }; serve(f: (r: Request) => Promise<Response>): void };
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };
type Service = 'google' | 'garmin' | 'monzo' | 'bright';
/** These two send the person to their own sign-in page. The others take a key or password on the Connections page. */
const visits = (s: Service): s is 'google' | 'monzo' => s === 'google' || s === 'monzo';
const SERVICES: Service[] = ['google', 'garmin', 'monzo', 'bright'];
/** Minutes between automatic runs. */
const EVERY: Record<Service, number> = { google: 14, garmin: 55, monzo: 29, bright: 55 };
const APP = 'https://hush3649.github.io/life-dashboard/#connections';
const URL_ = Deno.env.get('SUPABASE_URL')!, ADMIN = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const REDIRECT = `${URL_}/functions/v1/links/callback`;
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type', 'access-control-allow-methods': 'POST' };
const json = (code: number, data: unknown) => new Response(JSON.stringify(data), { status: code, headers: { ...cors, 'content-type': 'application/json' } });
const back = () => new Response(null, { status: 302, headers: { location: APP } });

const rpc = async (name: string, args: Json = {}, auth = ADMIN, apikey = ADMIN): Promise<Json> => {
  const res = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(args), headers: { authorization: `Bearer ${auth}`, apikey, 'content-type': 'application/json' } });
  const text = await res.text();
  if (!res.ok) throw new Error(`Database: ${name} ${res.status}`);
  return text ? JSON.parse(text) : null;
};
/** The signed-in person's id, or null. The database checks the token; only then is it read here. */
const whoIs = async (req: Request): Promise<string | null> => {
  const token = req.headers.get('authorization')?.replace(/^Bearer /i, ''), key = req.headers.get('apikey');
  if (!token || !key || (await rpc('am_i_signed_in', {}, token, key).catch(() => false)) !== true) return null;
  return JSON.parse(atob(token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/'))).sub ?? null;
};

/** What the dashboard shows. It travels as a record, so it is there offline and on every device. */
const report = (which: Service, owner: string, s: Json) => rpc('link_write', { who: owner, rows: [{
  id: `link:${which}`, kind: 'link-status', mirror: true,
  data: {
    service: which, step: s.step ?? 'signin', at: s.at ?? null, error: s.error ?? null, expires: s.expires ?? null,
    info: which === 'google' ? { calendars: s.calendars ?? [], pushed: s.pushed ?? 0, canEdit: google.canEdit(s) } : which === 'garmin' ? { back: s.back ?? null, done: !!s.back && s.back <= s.goal, missed: Object.keys(s.odd ?? {}) } : which === 'bright' ? { back: s.back ?? null, done: !!s.readOn } : { partial: !!s.partial },
  },
}] });
type Work<T> = (ctx: Ctx) => Promise<T>;
/** Borrows a link, does the work, and always puts it back with what was learnt. */
const using = async <T>(which: Service, work: Work<T>, seconds = 60): Promise<{ busy?: true; error?: string; value?: T }> => {
  const got = await rpc('link_take', { which, secs: 145 });
  if (!got) return { busy: true };
  const owner: string = got.owner;
  const save = (done: boolean) => rpc('link_keep', { which, who: owner, new_secret: ctx.secret, new_state: ctx.state, done });
  const ctx: Ctx = {
    secret: got.secret, state: got.state, until: Date.now() + seconds * 1000, now: Date.now,
    keep: () => save(false),
    write: rows => rpc('link_write', { who: owner, rows }),
    read: kinds => rpc('link_read', { who: owner, kinds }),
  };
  let out: { error?: string; value?: T } = {};
  try {
    out.value = await work(ctx);
    ctx.state.error = null;
  } catch (e) {
    const why = e instanceof SignIn ? e.message : e instanceof Refused ? (e.status === 429 ? 'Asked to slow down. It will try again by itself.' : `${NAMES[which]} had a problem (${e.status}). It will try again by itself.`) : e instanceof Error && !/^Database/.test(e.message) && e.name === 'Error' ? e.message : 'That did not work this time. It will try again by itself.';
    if (e instanceof SignIn) ctx.state.step = 'signin';
    ctx.state.error = why;
    // Codes and hosts only: no keys, tokens or personal data in the log.
    console.error(which, e instanceof Refused ? `${e.host} ${e.status}` : e instanceof Error ? `${e.name}: ${e.message}` : 'unknown');
    out = { error: why };
  }
  ctx.state.tried = Date.now();
  await save(true);
  await report(which, owner, ctx.state);
  return out;
};
const NAMES: Record<Service, string> = { google: 'Google', garmin: 'Garmin', monzo: 'Monzo', bright: 'Bright' };
const syncWork = (which: Service): Work<{ more: boolean }> => async ctx => {
  const r = which === 'google' ? (await google.sync(ctx), { more: false }) : which === 'garmin' ? await garmin.sync(ctx) : which === 'bright' ? await bright.sync(ctx) : await monzo.sync(ctx);
  if (which !== 'monzo') ctx.state.step = 'on';
  if (which === 'monzo' && ctx.state.step === 'on') ctx.state.expires = addDays(ctx.state.since, monzo.LASTS);
  if (ctx.state.step === 'on') ctx.state.at = Date.now();
  return r;
};
/** A fresh one-time code for the trip to Google or Monzo and back. */
const signInUrl = (which: 'google' | 'monzo', ctx: Ctx) => {
  const ticket = `${which}.${crypto.randomUUID()}${crypto.randomUUID()}`;
  ctx.state.ticket = ticket;
  ctx.state.ticketAt = Date.now();
  return (which === 'google' ? google : monzo).signInUrl(ctx.secret.id, REDIRECT, ticket);
};

/** Monzo's full history can be read for five minutes from the tap in its app, whenever that comes and whatever page is open. */
const watchMonzo = async (ms: number) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 5000))) {
    if ((await links()).get('monzo')?.step !== 'approve') return;
    await using('monzo', syncWork('monzo'), 90);
  }
};
/** Each link's state, without its keys. */
const links = async () => new Map(((await rpc('link_list')) as { service: Service; state: Json }[]).map(l => [l.service, l.state]));
const callback = async (url: URL) => {
  const ticket = url.searchParams.get('state') ?? '', which = ticket.split('.')[0], code = url.searchParams.get('code');
  if (which !== 'google' && which !== 'monzo') return back();
  const fits = (s: Json) => s?.ticket === ticket && Date.now() - s.ticketAt < 3600_000;
  // Anyone can open this address. Unless the trip started here, nothing is touched.
  if (!fits((await links()).get(which))) return back();
  const finish = () => using(which, async ctx => {
    if (!fits(ctx.state)) return;
    delete ctx.state.ticket; // it works once
    if (!code && ctx.state.step === 'on') return; // he only said no to something extra
    if (!code) throw new SignIn(`${NAMES[which]} sign-in was cancelled.`);
    await (which === 'google' ? google : monzo).finish(ctx, code, REDIRECT);
    if (which === 'google') await syncWork('google')(ctx);
  });
  // The code is good for one try, so wait for a scheduled run to finish rather than lose it.
  for (let n = 0; n < 8 && (await finish()).busy; n++) await new Promise(r => setTimeout(r, 4000));
  if (which === 'monzo') EdgeRuntime.waitUntil(watchMonzo(50_000));
  return back();
};
const allDue = async () => {
  for (const [service, state] of await links()) {
    if (state.step === 'approve') { await watchMonzo(45_000); continue; }
    if (state.step === 'signin' || Date.now() - (state.tried ?? 0) < EVERY[service] * 60_000) continue;
    await using(service, syncWork(service), 40);
  }
};

const str = (v: unknown, max = 4000): string => (typeof v === 'string' && v.length <= max ? v.trim() : '');
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isItem = (i: Json) => i && str(i.key, 400) && str(i.title, 1000) && isDay(i.day) && (!i.endDay || isDay(i.endDay)) && [i.time, i.endTime].every(t => !t || /^\d{2}:\d{2}$/.test(t)) && (!i.note || typeof i.note === 'string');
const optional = (v: unknown, max: number) => v === undefined || (typeof v === 'string' && v.length <= max);
const isTime = (v: unknown) => typeof v === 'string' && /^\d{2}:\d{2}$/.test(v);
const isEdit = (e: Json) => e && str(e.cal, 300) && str(e.id, 1100) && (e.on === undefined || /^([\dTZ]{8,20}|=[\w@.-]{5,1100})$/.test(e.on)) && optional(e.title, 1000) && optional(e.notes, 8000) && optional(e.place, 1000) &&
  (!e.when || (isDay(e.when.day) && (!e.when.endDay || isDay(e.when.endDay)) && [e.when.time, e.when.endTime].every((t: unknown) => !t || isTime(t)))) && (!e.clock || (isTime(e.clock.time) && isTime(e.clock.endTime)));
const act = async (owner: string, b: Json): Promise<Response> => {
  const which = b.service as Service;
  if (!SERVICES.includes(which)) return json(400, { error: 'Unknown service' });
  const reply = (r: { busy?: true; error?: string; value?: unknown }) => json(200, r.busy ? { busy: true } : r.error ? { error: r.error } : { ...(r.value as object) });
  if (b.do === 'keys') {
    const id = str(b.id, 300), key = str(b.key);
    if (!key || (which !== 'garmin' && !id)) return json(400, { error: 'Something is missing.' });
    if (which === 'google' && !/\.apps\.googleusercontent\.com$/.test(id)) return json(400, { error: 'A Google client ID ends in .apps.googleusercontent.com.' });
    if (which === 'monzo' && !/^oauth2client_/.test(id)) return json(400, { error: 'A Monzo client ID starts with oauth2client_.' });
    if (!(await links()).has(which)) await rpc('link_keep', { which, who: owner, new_secret: {}, new_state: { step: 'signin' }, done: true });
    return reply(await using(which, async ctx => {
      const old = ctx.secret;
      ctx.secret = { id, key };
      if (visits(which)) { ctx.state.step = 'signin'; return { url: signInUrl(which, ctx) }; }
      // A key that does not work never replaces one that does. What was already read is remembered either way.
      try { await (which === 'bright' ? bright.findMeters(ctx) : garmin.exchange(ctx)); } catch (e) { ctx.secret = old; if (old.key) throw new Error((e as Error).message); throw e; }
      ctx.state.step = 'on';
      ctx.state.expires = isDay(b.expires) ? b.expires : null;
      return { more: true };
    }));
  }
  if (b.do === 'signin' && visits(which)) return reply(await using(which, async ctx => ({ url: signInUrl(which, ctx) })));
  if (b.do === 'sync') return reply(await using(which, syncWork(which)));
  if (b.do === 'calendars' && which === 'google' && Array.isArray(b.ids) && b.ids.every((i: unknown) => str(i, 300))) return reply(await using(which, async ctx => { ctx.state.chosen = b.ids; return syncWork(which)(ctx); }));
  if (b.do === 'edit' && which === 'google' && isEdit(b.event)) return reply(await using(which, ctx => google.edit(ctx, b.event)));
  if (b.do === 'push' && which === 'google' && Array.isArray(b.items) && b.items.length <= 1500 && b.items.every(isItem) && isDay(b.from) && isDay(b.to)) return reply(await using(which, ctx => google.push(ctx, b.items, b.from, b.to)));
  if (b.do === 'off') {
    const r = await using(which, async ctx => {
      if (which === 'google') { await google.revoke(ctx); const rows = await ctx.read(['google-event']); for (let i = 0; i < rows.length; i += 300) await ctx.write(rows.slice(i, i + 300).map(x => ({ id: x.id, gone: true }))); }
      if (which === 'monzo') await monzo.revoke(ctx);
      return {};
    });
    if (r.busy) return json(200, r);
    await rpc('link_drop', { which });
    await rpc('link_write', { who: owner, rows: [{ id: `link:${which}`, gone: true }] });
    return json(200, {});
  }
  return json(400, { error: 'That request was not understood.' });
};

Deno.serve(async req => {
  const url = new URL(req.url);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    if (req.method === 'GET' && url.pathname.endsWith('/callback')) return await callback(url);
    if (req.method !== 'POST') return json(405, { error: 'POST only' });
    const cron = req.headers.get('x-cron-key');
    if (cron) {
      if ((await rpc('link_cron_ok', { k: cron })) !== true) return json(401, { error: 'No' });
      EdgeRuntime.waitUntil(allDue().catch(e => console.error('scheduled run', e?.message)));
      return json(202, {});
    }
    const owner = await whoIs(req);
    if (!owner) return json(401, { error: 'Not signed in' });
    const body = await req.json().catch(() => null);
    return body ? await act(owner, body) : json(400, { error: 'Nothing was sent' });
  } catch (e) {
    console.error('links', e instanceof Error ? e.message : e);
    return json(500, { error: 'The server had a problem. Try again in a moment.' });
  }
});
