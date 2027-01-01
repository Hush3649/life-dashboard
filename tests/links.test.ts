import { afterEach, describe, expect, it, vi } from 'vitest';
import * as garmin from '../supabase/functions/links/garmin.ts';
import { climb, encodeLine, messages, toTrack, unzip } from '../supabase/functions/links/fit.ts';
import * as google from '../supabase/functions/links/google.ts';
import * as monzo from '../supabase/functions/links/monzo.ts';
import { SignIn, type Ctx, type Row } from '../supabase/functions/links/shared.ts';
import { gymTwins, typedTwins } from '../src/pages/connections/tidy';

const NOW = Date.parse('2027-07-10T12:00:00Z');
/** A stand-in for the database: link_write's own rules are tested in supabase/tests. */
const world = (secret: any, state: any = {}, now = NOW) => {
  const rows = new Map<string, any>();
  let kept = 0;
  const ctx: Ctx = {
    secret, state, until: now + 60_000, now: () => now, keep: async () => { kept++; },
    write: async (list: Row[]) => { for (const r of list) { if (r.gone) rows.delete(r.id); else rows.set(r.id, { ...r, data: rows.has(r.id) ? { ...rows.get(r.id).data, ...r.data } : { ...r.first, ...r.data } }); } return list.length; },
    read: async kinds => [...rows.values()].filter(r => kinds.includes(r.kind)).map(r => ({ id: r.id, kind: r.kind, data: r.data })),
  };
  return { ctx, rows, kept: () => kept };
};
type Answer = (url: URL, init: RequestInit) => unknown;
const web = (answer: Answer) => {
  const log: string[] = [];
  vi.stubGlobal('fetch', async (u: string, init: RequestInit = {}) => {
    const url = new URL(u);
    log.push(`${init.method ?? 'GET'} ${url.pathname}`);
    const a = answer(url, init);
    return typeof a === 'number' ? new Response('{"code":"no"}', { status: a }) : new Response(typeof a === 'string' ? a : JSON.stringify(a));
  });
  return log;
};
afterEach(() => vi.unstubAllGlobals());

describe('Google Calendar', () => {
  const live = { id: 'x', key: 'y', access: 'a', refresh: 'r', exp: NOW + 9e9 };
  it('reads times in UK time, and days as days', () => {
    expect(google.whenOf({ start: { dateTime: '2027-07-10T08:00:00Z' }, end: { dateTime: '2027-07-10T09:30:00Z' } })).toEqual(['2027-07-10', '09:00', null, '10:30']);
    expect(google.whenOf({ start: { date: '2027-07-10' }, end: { date: '2027-07-11' } })).toEqual(['2027-07-10', null, null, null]);
    expect(google.whenOf({ start: { date: '2027-07-10' }, end: { date: '2027-07-13' } })).toEqual(['2027-07-10', null, '2027-07-12', null]);
    expect(google.whenOf({ start: { dateTime: '2027-07-10T19:00:00+01:00' }, end: { dateTime: '2027-07-11T00:00:00+01:00' } })).toEqual(['2027-07-10', '19:00', null, '00:00']);
  });
  it('keeps a repeating event as one record and leaves out declined ones', async () => {
    const at = (d: string) => ({ start: { date: d }, end: { date: d } });
    const rows = await google.toRows([
      { id: 'a_1', recurringEventId: 'a', summary: 'Gym', ...at('2027-07-20') }, { id: 'a_2', recurringEventId: 'a', summary: 'Gym', ...at('2027-07-13') },
      { id: 'b', summary: 'No', attendees: [{ self: true, responseStatus: 'declined' }], ...at('2027-07-13') },
    ], { id: 'me', name: 'Me' });
    expect(rows).toHaveLength(1);
    expect(rows[0].data.at.map((w: string[]) => w[0])).toEqual(['2027-07-13', '2027-07-20']);
  });
  it('brings events in, notices a deletion, and skips the work when nothing changed', async () => {
    let items = [{ id: 'one', summary: 'One', start: { date: '2027-07-12' }, end: { date: '2027-07-13' } }, { id: 'old', summary: 'Old', start: { date: '2027-06-01' }, end: { date: '2027-06-02' } }];
    let news: unknown[] = [];
    const { ctx, rows } = world(live);
    const log = web(u => u.pathname.endsWith('/calendarList') ? { items: [{ id: 'me', summary: 'Me', primary: true, accessRole: 'owner' }, { id: 'other', summary: 'Other', accessRole: 'owner' }] } : u.searchParams.has('syncToken') ? { items: news, nextSyncToken: 't2' } : { items, nextSyncToken: 't1' });
    await google.sync(ctx);
    expect([...rows.values()].map(r => r.data.title)).toEqual(['One', 'Old']);
    expect(ctx.state.calendars.map((c: any) => c.on)).toEqual([true, false]);
    log.length = 0;
    await google.sync(ctx);
    expect(log).toHaveLength(2);
    news = [{ id: 'one' }]; items = [];
    await google.sync(ctx);
    expect([...rows.values()].map(r => r.data.title)).toEqual(['Old']);
  });
  it('sends only what changed, removes only its own, and makes its calendar once', async () => {
    const there = new Map<string, any>([['mine', { id: 'mine', start: {} }]]);
    const { ctx } = world(live);
    const log = web((u, init) => {
      const id = decodeURIComponent(u.pathname.split('/events/')[1] ?? ''), b = init.body ? JSON.parse(init.body as string) : null;
      if (u.pathname.endsWith('/calendars')) return { id: 'dash' };
      if (init.method === 'POST') { there.set(b.id, b); return b; }
      if (init.method === 'PUT') { there.set(id, b); return b; }
      if (init.method === 'DELETE') { there.delete(id); return ''; }
      return { items: [...there.values()] };
    });
    const a = { key: 'calendar:1:2027-07-12', title: 'Dentist', day: '2027-07-12', time: '23:45' }, b = { key: 'todo:2:2027-07-13', title: 'Bins', day: '2027-07-13' };
    expect(await google.push(ctx, [a, b], '2027-07-10', '2027-11-07')).toEqual({ changed: 2, more: false });
    expect(there.size).toBe(3);
    const made = [...there.values()].find(e => e.summary === 'Dentist');
    expect([made.start.dateTime, made.end.dateTime]).toEqual(['2027-07-12T23:45:00', '2027-07-13T00:15:00']);
    expect(made.id).toMatch(/^[a-v0-9]{5,}$/);
    log.length = 0;
    expect((await google.push(ctx, [a, b], '2027-07-10', '2027-11-07')).changed).toBe(0);
    expect(log).toHaveLength(1);
    await google.push(ctx, [{ ...a, title: 'Dentist 2' }], '2027-07-10', '2027-11-07');
    expect([...there.values()].map(e => e.summary ?? e.id).sort()).toEqual(['Dentist 2', 'mine']);
  });
  it('changes or deletes one date or a whole series, and only when allowed', async () => {
    const sent: any[] = [];
    const inst = { id: 's_20270712T080000Z', recurringEventId: 's', summary: 'Gym', start: { dateTime: '2027-07-12T08:00:00Z' }, end: { dateTime: '2027-07-12T09:00:00Z' }, organizer: { self: true } };
    web((u, init) => {
      if (init.method === 'PATCH' || init.method === 'DELETE') { sent.push([init.method, u.pathname.split('/events/')[1], init.body && JSON.parse(init.body as string)]); return init.method === 'DELETE' ? '' : {}; }
      if (u.pathname.endsWith('/calendarList')) return { items: [{ id: 'me', summary: 'Me', primary: true, accessRole: 'owner' }, { id: 'hols', summary: 'Holidays', accessRole: 'reader' }] };
      if (u.pathname.endsWith('/events/s')) return { start: { dateTime: '2027-07-05T08:00:00Z' }, end: { dateTime: '2027-07-05T09:00:00Z' } };
      return { items: [inst, { ...inst, id: 'their', recurringEventId: undefined, summary: 'Their party', organizer: { self: false } }], nextSyncToken: 't' };
    });
    const { ctx, rows } = world(live, { scope: 'https://www.googleapis.com/auth/calendar.readonly' });
    await google.sync(ctx);
    expect([...rows.values()].map(r => [r.data.gid, r.data.series, r.data.can, r.data.at[0][4]])).toEqual([['s', true, 'edit', '20270712T080000Z'], ['their', false, 'delete', undefined]]);
    expect((await google.edit(ctx, { cal: 'me', id: 's', title: 'X' })).error).toMatch(/Allow changes/);
    expect(sent).toEqual([]);
    ctx.state.scope += ' https://www.googleapis.com/auth/calendar.events';
    expect(await google.edit(ctx, { cal: 'me', id: 's', on: '20270712T080000Z', title: 'Gym, legs', when: { day: '2027-07-13', time: '23:45' } })).toEqual({});
    expect(await google.edit(ctx, { cal: 'me', id: 's', clock: { time: '18:00', endTime: '19:00' } })).toEqual({});
    await google.edit(ctx, { cal: 'me', id: 's', when: { day: '2027-07-13', endDay: '2027-07-14' } });
    await google.edit(ctx, { cal: 'me', id: 's', on: '=q_20270712', remove: true });
    expect(sent[0].slice(0, 2)).toEqual(['PATCH', 's_20270712T080000Z']);
    expect([sent[0][2].summary, sent[0][2].start.dateTime, sent[0][2].end.dateTime, 'description' in sent[0][2]]).toEqual(['Gym, legs', '2027-07-13T23:45:00', '2027-07-14T00:15:00', false]);
    expect([sent[1][1], sent[1][2].start.dateTime, sent[1][2].end.dateTime]).toEqual(['s', '2027-07-05T18:00:00', '2027-07-05T19:00:00']);
    expect([sent[2][2].start.date, sent[2][2].end.date, sent[2][2].start.dateTime]).toEqual(['2027-07-13', '2027-07-15', null]);
    expect(sent[3].slice(0, 2)).toEqual(['DELETE', 'q_20270712']);
  });
  it('says so when Google refuses a change, and treats an event that is already gone as deleted', async () => {
    const { ctx } = world(live, { scope: 'https://www.googleapis.com/auth/calendar.events' });
    web((u, init) => (init.method === 'PATCH' ? 403 : init.method === 'DELETE' ? 410 : { items: [] }));
    expect((await google.edit(ctx, { cal: 'me', id: 'a', title: 'X' })).error).toMatch(/organiser/);
    expect(await google.edit(ctx, { cal: 'me', id: 'a', remove: true })).toEqual({});
  });
  it('asks for a new sign-in when Google refuses to renew', async () => {
    const { ctx } = world({ ...live, exp: 0 });
    web(() => 400);
    await expect(google.sync(ctx)).rejects.toBeInstanceOf(SignIn);
  });
});

/** A watch file for a straight run north: 3 m every second with a minute's pause half way, then zipped. */
const runFile = (secs: number) => {
  const b: number[] = [];
  const u = (n: number, size: number) => { for (let i = 0; i < size; i++) b.push(Math.floor(n / 256 ** i) & 255); };
  const define = (id: number, type: number, fields: number[][]) => { b.push(0x40 | id, 0, 0); u(type, 2); b.push(fields.length, ...fields.flat()); };
  define(0, 20, [[253, 4, 0x86], [0, 4, 0x85], [1, 4, 0x85], [5, 4, 0x86], [2, 2, 0x84], [3, 1, 2], [4, 1, 2]]);
  define(1, 21, [[253, 4, 0x86], [0, 1, 0], [1, 1, 0]]);
  define(2, 18, [[253, 4, 0x86], [5, 1, 0], [22, 2, 0x84]]);
  const half = secs / 2, T = 1_000_000_000, semi = (d: number) => Math.round((d * 2 ** 31) / 180);
  for (let i = 0; i <= secs; i++) {
    const t = T + i + (i > half ? 60 : 0);
    if (i === half + 1) { b.push(1); u(T + half, 4); b.push(0, 4, 1); u(t - 1, 4); b.push(0, 0); }
    b.push(0); u(t, 4); u(semi(10 + (i * 3) / 111195), 4); u(semi(20), 4); u(i * 300, 4); u((100 + i / 60 + 500) * 5, 2); b.push(i < 5 ? 255 : 150, 85);
  }
  b.push(2); u(T + secs + 60, 4); b.push(1); u(0xffff, 2);
  return Uint8Array.from([14, 16, 0, 0, ...[0, 8, 16, 24].map(n => (b.length >> n) & 255), 0x2e, 0x46, 0x49, 0x54, 0, 0, ...b, 0, 0]);
};
const zipped = async (fit: Uint8Array<ArrayBuffer>) => {
  const body = new Uint8Array(await new Response(new Blob([fit]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  const out = new Uint8Array(108 + body.length), v = new DataView(out.buffer), dir = 35 + body.length, end = dir + 51, name = new TextEncoder().encode('a.fit');
  v.setUint32(0, 0x04034b50, true); v.setUint16(26, 5, true); out.set(name, 30); out.set(body, 35);
  v.setUint32(dir, 0x02014b50, true); v.setUint16(dir + 10, 8, true); v.setUint32(dir + 20, body.length, true); v.setUint16(dir + 28, 5, true); out.set(name, dir + 46);
  v.setUint32(end, 0x06054b50, true); v.setUint16(end + 10, 1, true); v.setUint32(end + 16, dir, true);
  return out;
};

describe('The file for an exercise', () => {
  it('reads the route, splits and best times, leaving pauses out', async () => {
    const t = toTrack(messages((await unzip(await zipped(runFile(1200))))!))!;
    expect(t.moving).toBe(1200);
    expect(t.splits.map(s => [s.km, s.secs, s.up, s.hr])).toEqual([[1, 333, 5, 150], [1, 333, 5, 150], [1, 333, 6, 150], [0.6, 200, 4, 150]].map(x => [x[0], expect.closeTo(x[1], -1), expect.closeTo(x[2], -1), x[3]]));
    expect(t.best['1000']).toBeCloseTo(333, -1);
    expect(t.best['5000']).toBeUndefined();
    expect([t.t.length <= 500, t.t.at(-1), t.d!.at(-1), t.hr![0], t.cadence, t.hrMax]).toEqual([true, 1200, 3600, 150, 170, 150]);
    expect(t.up).toBeGreaterThan(15);
  });
  it('writes a line as maps read it, and ignores small wobbles in height', () => {
    expect(encodeLine([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]])).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@'); // the worked example in Google's own description
    expect(climb([10, 11, 10, null, 20, 19, 20, 12])).toEqual([10, 8]);
  });
  it('gives up quietly on a file that is not one', async () => {
    expect(await unzip(new Uint8Array(40))).toBe(null);
    expect(toTrack(messages(runFile(4)))).toBe(null);
  });
});

describe('Garmin', () => {
  it('reads each kind, whether or not values are nested', () => {
    expect(garmin.stepRows([{ calendarDate: '2027-07-09', totalSteps: 8123 }])[0]).toMatchObject({ id: 'steps:2027-07-09', data: { steps: 8123, source: 'garmin' } });
    expect(garmin.stepRows({ values: [{ calendarDate: '2027-07-09', values: { totalSteps: 8123 } }, { calendarDate: '2027-07-08', values: { totalSteps: 0 } }] })).toHaveLength(1);
    const night = { calendarDate: '2027-07-09', sleepTimeSeconds: 27000, sleepStartTimestampLocal: Date.parse('2027-07-08T23:10:00Z'), sleepEndTimestampGMT: Date.parse('2027-07-09T06:00:00Z'), sleepScores: { overall: { value: 82 } } };
    expect(garmin.sleepRows([night])[0]).toMatchObject({ id: 'sleep:2027-07-09', first: { notes: 'Garmin sleep score 82' }, data: { minutes: 450, bed: '23:10', wake: '07:00' } });
    expect(garmin.weightRows({ dailyWeightSummaries: [{ summaryDate: '2027-07-09', latestWeight: { calendarDate: '2027-07-09', weight: 81250 } }] })[0].data.kg).toBe(81.3);
    expect(garmin.workoutRows([{ activityId: 5, activityName: 'Morning Run', startTimeLocal: '2027-07-09 07:30:00', activityType: { typeKey: 'trail_running' }, distance: 5012.4, duration: 1800, calories: 400, averageHR: 150.4 }])[0])
      .toMatchObject({ id: 'garmin:5', first: { title: 'Morning Run', sport: 'run' }, data: { day: '2027-07-09', time: '07:30', minutes: 30, km: 5.01, kcal: 400, hr: 150 } });
  });
  it('fetches the last month, then works back, and carries on where it stopped', async () => {
    const pass = `h.${btoa(JSON.stringify({ exp: NOW / 1000 + 86400 }))}.s`;
    const { ctx, rows } = world({ key: 'k' });
    const asked: string[] = [];
    web((u, init) => {
      if (u.pathname.includes('token')) { expect((init.headers as any).authorization).toBe('ApiKey k'); return pass; }
      expect((init.headers as any).authorization).toBe(`Bearer ${pass}`);
      if (u.pathname.includes('/steps/')) { const [a, b] = u.pathname.split('/').slice(-2); asked.push(a); expect((Date.parse(b) - Date.parse(a)) / 864e5).toBeLessThan(28); return [{ calendarDate: b, totalSteps: 100 }]; }
      return u.pathname.includes('weight') ? 404 : [];
    });
    ctx.until = 0;
    expect(await garmin.sync(ctx)).toEqual({ more: true });
    expect(asked).toEqual(['2027-06-13']);
    ctx.until = Infinity;
    expect(await garmin.sync(ctx)).toEqual({ more: false });
    expect(ctx.state.back <= ctx.state.goal).toBe(true);
    expect(rows.size).toBe(asked.length - 1); // the latest days are read again each time
    expect(ctx.state.missed.weight).toBe(404);
  });
  it('keeps the shape of an answer it cannot read, and nothing else from it', async () => {
    const { ctx } = world({ key: 'k', access: 'a', exp: NOW + 9e9 });
    ctx.until = 0;
    web(u => (u.pathname.includes('sleep') ? { nights: [{ date: '2027-07-09', secret: 27000 }] } : []));
    await garmin.sync(ctx);
    expect(ctx.state.odd).toEqual({ sleep: { nights: [{ date: 'string', secret: 'number' }] } });
  });
  it('brings calories and routes for a link that finished its history before they existed', async () => {
    const { ctx, rows } = world({ key: 'k', access: 'a', exp: NOW + 9e9 }, { goal: '2026-07-10', back: '2026-07-01', upTo: '2027-07-10' });
    rows.set('garmin:7', { id: 'garmin:7', kind: 'fit-workout', data: {} });
    rows.set('garmin:8', { id: 'garmin:8', kind: 'fit-workout', data: {} });
    const fit = await zipped(runFile(600));
    let files = 0;
    vi.stubGlobal('fetch', async (u: string) => {
      if (u.includes('/files/activity/')) { files++; return u.endsWith('8') ? new Response('', { status: 404 }) : new Response(fit); }
      const day = new URL(u).searchParams.get('endDate');
      return new Response(JSON.stringify(u.includes('dailysummaries') ? { data: [{ calendarDate: day, calories: { burnedResting: 1800, burnedActive: 400, burnedTotal: 2200 } }] } : []));
    });
    expect(await garmin.sync(ctx)).toEqual({ more: false });
    expect(rows.get('burn:2027-07-10').data).toMatchObject({ total: 2200, resting: 1800, active: 400 });
    expect([...rows.keys()].filter(k => k.startsWith('burn:')).length).toBe(6);
    expect(rows.get('track:7').data.moving).toBe(600);
    expect(rows.has('track:8')).toBe(false);
    await garmin.sync(ctx);
    expect(files).toBe(2);
  });
  it('says when the key is refused', async () => {
    web(() => 401);
    await expect(garmin.exchange(world({ key: 'k' }).ctx)).rejects.toBeInstanceOf(SignIn);
  });
});

describe('Monzo', () => {
  const live = { id: 'i', key: 'k', access: 'a', refresh: 'r', exp: NOW + 9e9 };
  const tx = (n: number, more: object = {}) => ({ id: `tx_${n}`, created: '2027-07-01T10:00:00Z', amount: -100 - n, description: 'SHOP', category: 'groceries', merchant: { name: 'Shop' }, ...more });
  const bank = (list: any[], more: Answer = () => 404): Answer => (u, init) =>
    u.pathname === '/accounts' ? { accounts: [{ id: 'acc_1', type: 'uk_retail', created: '2020-01-01T00:00:00Z' }, { id: 'acc_0', type: 'uk_retail', closed: true }] }
      : u.pathname === '/pots' ? { pots: [{ id: 'pot_1', name: 'Rainy day', balance: 5000 }] }
      : u.pathname === '/balance' ? { balance: 10_000 }
      : u.pathname === '/transactions' ? { transactions: (i => list.slice(i + 1, i + 101))(list.findIndex(t => t.id === u.searchParams.get('since'))) }
      : more(u, init);
  it('waits for the tap in the app, then reads everything, page by page', async () => {
    const { ctx, rows } = world(live, { step: 'approve', asked: NOW });
    web(() => 403);
    await monzo.sync(ctx);
    expect(ctx.state).toMatchObject({ step: 'approve', waiting: '403 no' });
    const today = tx(250, { created: '2027-07-10T08:00:00Z', amount: -700 });
    web(bank([...Array.from({ length: 250 }, (_, n) => tx(n)), today, tx(251, { decline_reason: 'OTHER' }), tx(252, { merchant: null, description: 'pot_1', metadata: { pot_id: 'pot_1' }, amount: -5000 })]));
    await monzo.sync(ctx);
    expect(ctx.state.step).toBe('on');
    expect([...rows.keys()].filter(k => k.startsWith('tx:'))).toHaveLength(252);
    expect(rows.get('tx:tx_0').data).toMatchObject({ name: 'Shop', amount: -100, time: '11:00', account: 'account:monzo:acc_1', source: 'bank' });
    expect(rows.get('tx:tx_252').data).toMatchObject({ name: 'Rainy day', bankCategory: 'savings' });
    // Today's 7 pounds is added again by the dashboard, so the balance is the one from the end of yesterday.
    expect(rows.get('account:monzo:acc_1').data).toMatchObject({ name: 'Monzo', balance: 10_700, balanceDay: '2027-07-09' });
    expect(rows.get('account:monzo-pot:pot_1').data).toMatchObject({ balance: 5000, type: 'savings' });
  });
  it('joins the account his statement files went into', async () => {
    const { ctx, rows } = world(live, { step: 'on', full: { acc_1: 'done' } });
    rows.set('mine', { id: 'mine', kind: 'fin-account', data: { name: 'Monzo', type: 'everyday' } });
    web(bank([tx(1)]));
    await monzo.sync(ctx);
    expect(rows.get('tx:tx_1').data.account).toBe('mine');
  });
  it('saves a renewed pass before using it, and asks to sign in when renewal is refused', async () => {
    const { ctx, kept } = world({ ...live, exp: 0 }, { step: 'on', full: { acc_1: 'done' } });
    web(bank([], u => (u.pathname === '/oauth2/token' ? (expect(kept()).toBe(0), { access_token: 'b', refresh_token: 'r2', expires_in: 21600 }) : 404)));
    await monzo.sync(ctx);
    expect(ctx.secret).toMatchObject({ access: 'b', refresh: 'r2' });
    const old = world({ ...live, exp: 0 }, { step: 'on' });
    web(() => 401);
    await expect(monzo.sync(old.ctx)).rejects.toBeInstanceOf(SignIn);
  });
});

describe('doubles', () => {
  const rec = (id: string, data: any, createdAt = 1) => ({ id, kind: '', data, createdAt, updatedAt: 1, deletedAt: null });
  it('a typed payment gives way to the bank\'s own, once', () => {
    const t = (id: string, source: string, at: number, day = '2027-07-10') => rec(id, { source, amount: -300, account: 'a', day }, at);
    expect(typedTwins([t('typed', 'typed', 1), t('b1', 'bank', 2, '2027-07-12'), t('b2', 'bank', 2)]).map(x => x.bank.id)).toEqual(['b2']);
    expect(typedTwins([t('later', 'typed', 3), t('b1', 'bank', 2)])).toEqual([]);
  });
  it('a gym session on both Hevy and the watch is one', () => {
    const w = (id: string, source: string, time: string | null) => rec(id, { source, sport: 'strength', day: '2027-07-10', time });
    expect(gymTwins([w('h', 'hevy', '18:00'), w('garmin:1', 'garmin', '18:10'), w('garmin:2', 'garmin', '07:00')] as any).map(x => x.watch.id)).toEqual(['garmin:1']);
  });
});
