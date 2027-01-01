/**
 * Monzo's API for James's own account. https://docs.monzo.com
 * After he signs in, Monzo waits for a tap in its app. From that tap there are five minutes to read the whole history;
 * later only the last 90 days can be read. So the history comes first, straight away, oldest payment first.
 */
import { addDays, bearer, call, form, local, Refused, SignIn, writeAll, type Ctx, type Json, type Row } from './shared.ts';

const API = 'https://api.monzo.com';
export const LASTS = 90;

export const signInUrl = (id: string, redirect: string, state: string) =>
  `https://auth.monzo.com/?${new URLSearchParams({ client_id: id, redirect_uri: redirect, response_type: 'code', state })}`;
const tokens = async (ctx: Ctx, more: Record<string, string>) => {
  const s = ctx.secret;
  try {
    const t = await call(`${API}/oauth2/token`, form({ client_id: s.id, client_secret: s.key, ...more }));
    ctx.secret = { ...s, access: t.access_token, refresh: t.refresh_token ?? '', exp: ctx.now() + t.expires_in * 1000 };
  } catch (e) {
    if (e instanceof Refused && e.status < 500 && e.status !== 429) throw new SignIn('Monzo needs you to sign in again.');
    throw e;
  }
  // The old renewal code is dead from this moment, so the new one is saved before anything else.
  await ctx.keep();
};
export const finish = async (ctx: Ctx, code: string, redirect: string) => {
  await tokens(ctx, { grant_type: 'authorization_code', code, redirect_uri: redirect });
  ctx.state.step = 'approve';
  ctx.state.asked = ctx.now();
  delete ctx.state.full;
  delete ctx.state.partial;
};
const api = async (ctx: Ctx, path: string): Promise<Json> => {
  if (!ctx.secret.access) throw new SignIn('Sign in with Monzo to finish connecting.');
  if (ctx.secret.exp < ctx.now() + 120_000) {
    if (!ctx.secret.refresh) throw new SignIn('Monzo needs you to sign in again. When you make the Monzo client, set it to Confidential so this lasts 90 days.');
    await tokens(ctx, { grant_type: 'refresh_token', refresh_token: ctx.secret.refresh });
  }
  return call(API + path, { headers: bearer(ctx.secret.access) });
};
const refusedFor = (e: unknown, ...codes: number[]) => e instanceof Refused && codes.includes(e.status);

export const txRow = (t: Json, account: string, pots: Map<string, string>): Row => {
  const id = `tx:${t.id}`;
  if (t.decline_reason || !t.amount) return { id, gone: true };
  const { day, time } = local(Date.parse(t.created));
  const pot = t.metadata?.pot_id ?? (/^pot_/.test(t.description ?? '') ? t.description : null);
  const m = t.merchant && typeof t.merchant === 'object' ? t.merchant : null;
  return {
    id, kind: 'fin-transaction',
    // Only the amount moves after a payment appears, when a pending one settles. The rest may be his own by then.
    first: {
      day, time, name: (pot ? pots.get(pot) ?? 'Pot' : m?.name || t.counterparty?.name || t.description || 'Unknown').trim(), text: pot ? '' : (t.description ?? '').replace(/\s+/g, ' ').trim(),
      account, bankCategory: pot ? 'savings' : t.category ?? '', category: null, notes: t.notes && t.notes !== t.description && !pot ? t.notes : '', source: 'bank', batch: null,
    },
    data: { amount: t.amount },
  };
};
const KINDS: Record<string, string> = { uk_retail: 'Monzo', uk_retail_joint: 'Monzo joint' };
/** The dashboard account a Monzo account belongs to: the one his statement files went into, if there is one. */
const placeFor = (a: Json, have: { id: string; kind: string; data: Json }[], taken: string[]) => {
  const joint = a.type === 'uk_retail_joint';
  const old = have.find(r => r.data.type === 'everyday' && !r.id.startsWith('example:') && !taken.includes(r.id) && /monzo/i.test(r.data.name) && /joint/i.test(r.data.name) === joint);
  return old?.id ?? `account:monzo:${a.id}`;
};
export const sync = async (ctx: Ctx): Promise<{ more: boolean }> => {
  const s = ctx.state, today = local(ctx.now()).day;
  /** Not approved yet. What Monzo said is kept, as a word or a code, to tell a missed tap from a fault. */
  const waits = (why: string) => { s.waiting = why; return s.step === 'approve' && ctx.now() - s.asked < 3600_000; };
  let found: Json[];
  try { found = (await api(ctx, '/accounts')).accounts ?? []; } catch (e) {
    if (refusedFor(e, 401, 403)) {
      if (waits(`${(e as Refused).status} ${/"code":\s*"([\w.]+)"/.exec((e as Refused).why)?.[1] ?? ''}`.trim())) return { more: false };
      throw new SignIn(s.step === 'approve' ? 'The request in the Monzo app was not approved in time. Sign in again.' : 'Monzo needs you to sign in again.');
    }
    throw e;
  }
  const mine = found.filter(a => !a.closed && KINDS[a.type]);
  if (!mine.length) {
    if (waits('no accounts')) return { more: false };
    throw new Error('Monzo did not list a current account.');
  }
  delete s.waiting;
  if (s.step !== 'on') { s.step = 'on'; s.since = today; s.full = {}; }
  s.accounts ??= {};
  s.full ??= {};
  const have = await ctx.read(['fin-account']);
  const pots = new Map<string, string>(), rows: Row[] = [];
  for (const a of mine) {
    s.accounts[a.id] ??= placeFor(a, have, Object.values(s.accounts));
    for (const p of (await api(ctx, `/pots?current_account_id=${a.id}`)).pots ?? []) {
      pots.set(p.id, p.name);
      const id = `account:monzo-pot:${p.id}`;
      rows.push(p.deleted ? { id, gone: true } : { id, kind: 'fin-account', first: { name: p.name, type: 'savings' }, data: { balance: p.balance, balanceDay: today } });
    }
  }
  const recent = new Map<string, Json[]>();
  const read = async (a: Json, since: string, keepPlace: boolean) => {
    for (;;) {
      const page: Json[] = (await api(ctx, `/transactions?${new URLSearchParams({ 'expand[]': 'merchant', account_id: a.id, limit: '100', since })}`)).transactions ?? [];
      recent.get(a.id)!.push(...page.filter(t => local(Date.parse(t.created)).day === today));
      await writeAll(ctx, page.map(t => txRow(t, s.accounts[a.id], pots)));
      if (page.length < 100) return;
      since = page.at(-1)!.id;
      if (keepPlace) { s.full[a.id] = since; await ctx.keep(); }
    }
  };
  for (const a of mine) {
    recent.set(a.id, []);
    if (s.full[a.id] !== 'done') {
      // If the five minutes ran out part way, the last 90 days are still allowed.
      try { await read(a, s.full[a.id] ?? a.created, true); } catch (e) { if (!refusedFor(e, 400, 403)) throw e; recent.set(a.id, []); await read(a, `${addDays(today, -LASTS + 2)}T00:00:00Z`, false); s.partial = true; }
      s.full[a.id] = 'done';
      await ctx.keep();
    } else await read(a, `${addDays(s.upTo ?? today, -14)}T00:00:00Z`, false);
    // The dashboard adds payments made after balanceDay, so today's are taken off and the balance dated yesterday.
    const balance = (await api(ctx, `/balance?account_id=${a.id}`)).balance;
    const spent = [...new Map(recent.get(a.id)!.map(t => [t.id, t])).values()].filter(t => !t.decline_reason).reduce((n, t) => n + t.amount, 0);
    rows.push({ id: s.accounts[a.id], kind: 'fin-account', first: { name: KINDS[a.type], type: 'everyday' }, data: { balance: balance - spent, balanceDay: addDays(today, -1) } });
  }
  await writeAll(ctx, rows);
  s.upTo = today;
  return { more: false };
};
export const revoke = async (ctx: Ctx) => { if (ctx.secret.access) await call(`${API}/oauth2/logout`, { method: 'POST', headers: bearer(ctx.secret.access) }).catch(() => {}); };
