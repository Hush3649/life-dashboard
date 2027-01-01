/**
 * Google Calendar. Reads the calendars James picks, and writes only to a calendar of its own called "Life dashboard".
 * The permission asked for (calendar.app.created) makes that a fact, not a promise: it cannot change his other calendars.
 */
import { addDays, bearer, call, form, hash, local, Refused, SignIn, writeAll, ZONE, type Ctx, type Json, type Row } from './shared.ts';

const API = 'https://www.googleapis.com/calendar/v3';
const SCOPES = ['https://www.googleapis.com/auth/calendar.readonly', 'https://www.googleapis.com/auth/calendar.app.created'];
export const PUSH_NAME = 'Life dashboard';
const BACK = 30, AHEAD = 365;

export const signInUrl = (id: string, redirect: string, state: string) =>
  `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: id, redirect_uri: redirect, response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent', state })}`;
const tokens = async (ctx: Ctx, more: Record<string, string>) => {
  const s = ctx.secret;
  try {
    const t = await call('https://oauth2.googleapis.com/token', form({ client_id: s.id, client_secret: s.key, ...more }));
    ctx.secret = { ...s, access: t.access_token, exp: ctx.now() + t.expires_in * 1000, refresh: t.refresh_token ?? s.refresh };
    if (t.scope) ctx.state.scope = t.scope;
  } catch (e) {
    if (e instanceof Refused && e.status < 500 && e.status !== 429) throw new SignIn(/invalid_client/.test(e.why) ? 'Google does not recognise the client ID and secret. Paste them again.' : 'Google needs you to sign in again.');
    throw e;
  }
  await ctx.keep();
};
export const finish = async (ctx: Ctx, code: string, redirect: string) => {
  await tokens(ctx, { grant_type: 'authorization_code', code, redirect_uri: redirect });
  const got: string = ctx.state.scope ?? '';
  if (!SCOPES.every(s => got.includes(s))) throw new SignIn('Google was not given both calendar permissions. Sign in again and tick both boxes.');
};
const api = async (ctx: Ctx, path: string, init: { method?: string; body?: Json } = {}): Promise<Json> => {
  if (!ctx.secret.refresh) throw new SignIn('Sign in with Google to finish connecting.');
  if (!ctx.secret.access || ctx.secret.exp < ctx.now() + 60_000) await tokens(ctx, { grant_type: 'refresh_token', refresh_token: ctx.secret.refresh });
  const go = () => call(API + path, { method: init.method, body: init.body && JSON.stringify(init.body), headers: { ...bearer(ctx.secret.access), ...(init.body && { 'content-type': 'application/json' }) } });
  try { return await go(); } catch (e) {
    if (e instanceof Refused && e.status === 403 && /accessNotConfigured|has not been used in project/.test(e.why)) throw new Error('The Google Calendar API is not switched on in your Google project yet.');
    if (!(e instanceof Refused) || e.status !== 401) throw e;
    await tokens(ctx, { grant_type: 'refresh_token', refresh_token: ctx.secret.refresh });
    return go();
  }
};

/* ---------- Reading ---------- */
type When = [day: string, time: string | null, endDay: string | null, endTime: string | null];
export const whenOf = (e: Json): When | null => {
  if (e.start?.date) {
    const last = addDays(e.end?.date ?? addDays(e.start.date, 1), -1);
    return [e.start.date, null, last > e.start.date ? last : null, null];
  }
  if (!e.start?.dateTime) return null;
  const a = local(Date.parse(e.start.dateTime)), b = local(Date.parse(e.end?.dateTime ?? e.start.dateTime));
  // Ending at midnight is still the evening before.
  const last = b.time === '00:00' && b.day > a.day ? addDays(b.day, -1) : b.day;
  return [a.day, a.time, last > a.day ? last : null, b.day === a.day && b.time === a.time ? null : b.time];
};
const plain = (s?: string) => (s ?? '').replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim().slice(0, 1000);
const wanted = (e: Json) => e.status !== 'cancelled' && e.eventType !== 'workingLocation' && !e.attendees?.some((a: Json) => a.self && a.responseStatus === 'declined');
/** One row for each event, and one for a whole repeating series, however many dates it has. */
export const toRows = async (items: Json[], cal: { id: string; name: string; colour?: string }): Promise<Row[]> => {
  const rows = new Map<string, Json>();
  for (const e of items.filter(wanted)) {
    const when = whenOf(e);
    if (!when) continue;
    const title = e.summary?.trim() || 'Busy', key = `${e.recurringEventId ?? e.id}|${e.recurringEventId ? title : ''}`;
    const old = rows.get(key);
    if (old) old.at.push(when);
    else rows.set(key, { title, notes: plain(e.description), place: e.location ?? '', link: e.htmlLink ?? '', cal: cal.id, calName: cal.name, colour: cal.colour ?? '', at: [when] });
  }
  const from = (await hash(cal.id)).slice(0, 10);
  return Promise.all([...rows].map(async ([key, data]) => {
    data.at.sort((a: When, b: When) => `${a[0]}${a[1] ?? ''}`.localeCompare(`${b[0]}${b[1] ?? ''}`));
    return { id: `gcal:${from}:${(await hash(key)).slice(0, 24)}`, kind: 'google-event', data, mirror: true };
  }));
};
const FIELDS = 'items(id,status,summary,description,location,start,end,recurringEventId,htmlLink,eventType,attendees(self,responseStatus)),nextPageToken,nextSyncToken';
const list = async (ctx: Ctx, cal: string, q: Record<string, string>) => {
  const items: Json[] = [];
  let page = '', token = '';
  do {
    const r = await api(ctx, `/calendars/${encodeURIComponent(cal)}/events?${new URLSearchParams({ maxResults: '2500', ...q, ...(page && { pageToken: page }) })}`);
    items.push(...(r.items ?? []));
    page = r.nextPageToken ?? '';
    token = r.nextSyncToken ?? '';
  } while (page);
  return { items, token };
};
/** Google can say cheaply whether anything changed since last time. Only then is the calendar read again in full. */
const changed = async (ctx: Ctx, cal: string, token?: string): Promise<{ yes: boolean; token?: string }> => {
  if (!token) return { yes: true };
  try { const r = await list(ctx, cal, { singleEvents: 'true', syncToken: token, fields: 'items(id),nextPageToken,nextSyncToken' }); return { yes: r.items.length > 0, token: r.token }; } catch (e) {
    if (e instanceof Refused && (e.status === 410 || e.status === 400)) return { yes: true };
    throw e;
  }
};
export const sync = async (ctx: Ctx) => {
  const s = ctx.state, today = local(ctx.now()).day;
  const cals = ((await api(ctx, '/users/me/calendarList?maxResults=250&fields=items(id,summary,summaryOverride,backgroundColor,primary,accessRole)')).items ?? [])
    .filter((c: Json) => c.id !== s.pushCal && c.accessRole !== 'freeBusyReader')
    .map((c: Json) => ({ id: c.id, name: c.summaryOverride ?? c.summary, colour: c.backgroundColor, main: !!c.primary }));
  const on: string[] = s.chosen ?? cals.filter((c: Json) => c.main).map((c: Json) => c.id);
  s.calendars = cals.map((c: Json) => ({ ...c, on: on.includes(c.id) }));
  s.seen ??= {};
  const have = await ctx.read(['google-event']);
  const gone = have.filter(r => !on.includes(r.data.cal) || !cals.some((c: Json) => c.id === r.data.cal)).map(r => ({ id: r.id, gone: true }));
  for (const c of s.calendars.filter((c: Json) => c.on)) {
    const seen = s.seen[c.id];
    const look = seen?.day === today ? await changed(ctx, c.id, seen.token) : { yes: true };
    if (!look.yes) { s.seen[c.id] = { day: today, token: look.token ?? seen.token }; continue; }
    const from = addDays(today, -BACK);
    const got = await list(ctx, c.id, { singleEvents: 'true', timeZone: ZONE, timeMin: `${from}T00:00:00Z`, timeMax: `${addDays(today, AHEAD)}T00:00:00Z`, fields: FIELDS });
    const rows = await toRows(got.items, c), ids = new Set(rows.map(r => r.id));
    // Older ones are out of view, not gone, so they stay as history.
    gone.push(...have.filter(r => r.data.cal === c.id && !ids.has(r.id) && r.data.at.some((w: When) => (w[2] ?? w[0]) > from)).map(r => ({ id: r.id, gone: true })));
    await writeAll(ctx, rows);
    s.seen[c.id] = { day: today, token: got.token };
  }
  for (const id of Object.keys(s.seen)) if (!on.includes(id)) delete s.seen[id];
  await writeAll(ctx, gone);
};

/* ---------- Sending ---------- */
export interface Item { key: string; title: string; day: string; endDay?: string; time?: string; endTime?: string; note?: string }
export const body = (i: Item): Json => {
  const base = { summary: i.title, description: i.note || undefined, status: 'confirmed', transparency: i.time ? 'opaque' : 'transparent' };
  if (!i.time) return { ...base, start: { date: i.day }, end: { date: addDays(i.endDay ?? i.day, 1) }, reminders: { useDefault: false } };
  let endDay = i.endDay ?? i.day, endTime = i.endTime;
  if (!endTime) { const m = +i.time.slice(0, 2) * 60 + +i.time.slice(3) + 30; endTime = `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; if (m >= 1440) endDay = addDays(endDay, 1); }
  const at = (day: string, time: string) => ({ dateTime: `${day}T${time}:00`, timeZone: ZONE });
  return { ...base, start: at(i.day, i.time), end: at(endDay, endTime), reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] } };
};
const MAX_CHANGES = 300;
/** Makes the "Life dashboard" calendar hold exactly these items from `from` to `to`. Earlier days are left as they are. */
export const push = async (ctx: Ctx, items: Item[], from: string, to: string): Promise<{ changed: number; more: boolean }> => {
  const s = ctx.state;
  if (!s.pushCal) {
    if (!items.length) return { changed: 0, more: false };
    s.pushCal = (await api(ctx, '/calendars', { method: 'POST', body: { summary: PUSH_NAME, description: 'Made by your life dashboard. Change these there: changes made here are put back.', timeZone: ZONE } })).id;
    await ctx.keep();
  }
  const path = `/calendars/${encodeURIComponent(s.pushCal)}/events`;
  let there: Json[];
  try {
    there = (await list(ctx, s.pushCal, { singleEvents: 'true', timeMin: `${from}T00:00:00Z`, timeMax: `${addDays(to, 1)}T00:00:00Z`, fields: 'items(id,status,updated,extendedProperties),nextPageToken' })).items;
  } catch (e) {
    // He deleted the calendar in Google. Start it again, if there is anything to put in it.
    if (e instanceof Refused && (e.status === 404 || e.status === 410)) { delete s.pushCal; await ctx.keep(); return push(ctx, items, from, to); }
    throw e;
  }
  const now = new Map(there.map(e => [e.id, e.extendedProperties?.private?.h]));
  const want = new Map(await Promise.all(items.map(async i => { const b = body(i); return [`ld${(await hash(i.key)).slice(0, 40)}`, { b, h: (await hash(JSON.stringify(b))).slice(0, 16) }] as const; })));
  const jobs: (() => Promise<unknown>)[] = [];
  for (const [id, { b, h }] of want) {
    if (now.get(id) === h) continue;
    const full = { ...b, id, extendedProperties: { private: { h } } };
    jobs.push(async () => {
      if (now.has(id)) return api(ctx, `${path}/${id}`, { method: 'PUT', body: full });
      // An id that was used and deleted before cannot be made again, only brought back.
      try { return await api(ctx, path, { method: 'POST', body: full }); } catch (e) { if (e instanceof Refused && e.status === 409) return api(ctx, `${path}/${id}`, { method: 'PUT', body: full }); throw e; }
    });
  }
  // Only ever removes what this app put there.
  for (const [id, h] of now) if (h && !want.has(id)) jobs.push(() => api(ctx, `${path}/${id}`, { method: 'DELETE' }).catch(e => { if (!(e instanceof Refused && e.status === 410)) throw e; }));
  const part = jobs.slice(0, MAX_CHANGES);
  let n = 0;
  while (n < part.length && ctx.now() < ctx.until) { await Promise.all(part.slice(n, n + 4).map(j => j())); n += 4; }
  n = Math.min(n, part.length);
  s.pushed = want.size;
  return { changed: n, more: n < jobs.length };
};
export const revoke = async (ctx: Ctx) => { if (ctx.secret.refresh) await call(`https://oauth2.googleapis.com/revoke`, form({ token: ctx.secret.refresh })).catch(() => {}); };
