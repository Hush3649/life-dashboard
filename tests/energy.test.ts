import { afterEach, describe, expect, it, vi } from 'vitest';
import * as bright from '../supabase/functions/links/bright.ts';
import { SignIn, type Ctx, type Row } from '../supabase/functions/links/shared.ts';
import { byMonth, hourly, latest, onCourse, usual, type EnergyDay } from '../src/pages/energy/data';

const NOW = Date.parse('2027-07-10T12:00:00Z'), HALF = 1800_000;
const world = (now = NOW) => {
  const rows = new Map<string, any>();
  const ctx: Ctx = {
    secret: { id: 'me@example.com', key: 'pw' }, state: {}, until: now + 60_000, now: () => now, keep: async () => {},
    write: async (l: Row[]) => { for (const r of l) rows.set(r.id, r.data); return l.length; }, read: async () => [],
  };
  return { ctx, rows };
};
/** A pretend Bright with half-hours from `first` up to `last`. */
const home = (o: { first?: number; last?: number; meters?: string[]; password?: string; units?: string } = {}) => {
  const log: URL[] = [];
  vi.stubGlobal('fetch', async (u: string, init: RequestInit = {}) => {
    const url = new URL(u), h = init.headers as Record<string, string>, say = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    log.push(url);
    expect(h.applicationId).toBeTruthy();
    if (url.pathname.endsWith('/auth')) return JSON.parse(init.body as string).password === (o.password ?? 'pw') ? say({ valid: true, token: 't', exp: NOW / 1000 + 7 * 86400 }) : say({ error: 'no' }, 401);
    expect(h.token).toBe('t');
    if (url.pathname.endsWith('/virtualentity')) return say([{ veId: 'v' }]);
    if (url.pathname.endsWith('/resources')) return say({ resources: (o.meters ?? ['electricity.consumption', 'electricity.consumption.cost']).map((classifier, i) => ({ classifier, resourceId: `${i}:${classifier}` })) });
    const from = Date.parse(`${url.searchParams.get('from')}Z`), to = Date.parse(`${url.searchParams.get('to')}Z`), data = [];
    expect(to - from).toBeLessThanOrEqual(10 * 864e5);
    const old = decodeURIComponent(url.pathname).includes('/0:') && !!o.meters && o.meters[0] === o.meters[1];
    for (let at = from; at <= to; at += HALF) data.push([at / 1000, old || at < (o.first ?? 0) || at >= (o.last ?? NOW) ? null : url.pathname.includes('cost') ? 5 : 0.25]);
    return say({ status: 'OK', units: o.units ?? 'kWh', data });
  });
  return log;
};
afterEach(() => vi.unstubAllGlobals());

describe('Bright', () => {
  it('reads every day once, in UK days, with 13 months of history', async () => {
    const { ctx, rows } = world();
    home();
    expect(await bright.sync(ctx)).toEqual({ more: false });
    expect(rows.get('energy:elec:2027-07-09')).toEqual({ day: '2027-07-09', fuel: 'elec', kwh: 12, pence: 240, hours: Array(24).fill(0.5), slots: 48 });
    expect(rows.get('energy:elec:2027-07-10').slots).toBe(26); // 13:00 in the UK
    expect(rows.get('energy:elec:2027-03-28').slots).toBe(46);
    expect(rows.get('energy:elec:2026-10-25').slots).toBe(50);
    const odd = [...rows.values()].filter(r => ![46, 48, 50].includes(r.slots)).map(r => r.day);
    expect(odd).toEqual(['2027-07-10']);
    expect(rows.size).toBeGreaterThan(395);
  });
  it('stops when time is up and goes on from there', async () => {
    const { ctx, rows } = world();
    home();
    ctx.until = NOW;
    expect(await bright.sync(ctx)).toEqual({ more: true });
    expect(rows.size).toBe(9);
    ctx.until = NOW + 1;
    expect(await bright.sync(ctx)).toEqual({ more: false });
  });
  it('asks again for late days, and for the history each day in the first week only', async () => {
    const { ctx } = world();
    const log = home({ last: 0 }); // nothing to read keeps nine histories quick
    await bright.sync(ctx);
    const count = async (now: number) => { log.length = 0; ctx.now = () => now; ctx.until = now + 60_000; await bright.sync(ctx); return log.filter(u => u.pathname.endsWith('/readings')).length; };
    expect(await count(NOW + 3600_000)).toBe(1);
    expect(await count(NOW + 864e5)).toBeGreaterThan(40);
    for (let d = 2; d <= 8; d++) await count(NOW + d * 864e5);
    expect(await count(NOW + 9 * 864e5)).toBeLessThan(6);
  });
  it('leaves out readings that have not arrived, and uses the meter that has some', async () => {
    const { ctx, rows } = world();
    home({ meters: ['gas.consumption', 'gas.consumption'], first: bright.startOf('2027-07-08'), units: 'm3' });
    await bright.sync(ctx);
    expect([...rows.keys()]).toEqual(['energy:gas:2027-07-08', 'energy:gas:2027-07-09', 'energy:gas:2027-07-10']);
    expect(rows.get('energy:gas:2027-07-08').kwh).toBeCloseTo(12 * 11.22, 0);
    expect(rows.get('energy:gas:2027-07-08').pence).toBeNull();
    expect(bright.dayRows('elec', [[NOW, 0]], [])).toEqual([]);
    expect(bright.dayRows('gas', [[NOW, 0]], [])[0].data.kwh).toBe(0);
  });
  it('says so for a wrong password or no meter', async () => {
    home({ password: 'other' });
    await expect(bright.findMeters(world().ctx)).rejects.toBeInstanceOf(SignIn);
    home({ meters: [] });
    await expect(bright.findMeters(world().ctx)).rejects.toThrow(/no meter/);
  });
});

const day = (d: string, more: Partial<EnergyDay> = {}): EnergyDay => ({ day: d, fuel: 'elec', kwh: 10, pence: 300, hours: Array(24).fill(10 / 24), slots: 48, ...more });
const june = Array.from({ length: 30 }, (_, i) => day(`2027-06-${String(i + 1).padStart(2, '0')}`));
describe('Energy page', () => {
  it('puts use beside what was paid, newest first', () => {
    const m = byMonth(june, [{ day: '2027-06-03', amount: -9000 }, { day: '2027-05-03', amount: -9000 }, { day: '2027-06-20', amount: 1000 }], '2027-07-01');
    expect(m.map(x => x.month)).toEqual(['2027-07-01', '2027-06-01', '2027-05-01']);
    expect(m[1]).toMatchObject({ elec: 300, gas: null, cost: 9000, paid: 8000, missing: 0 });
    expect(m[2]).toMatchObject({ elec: null, cost: null, paid: 9000, missing: 0 });
  });
  it('estimates the month from whole days and never from a part one', () => {
    const list = [...june, day('2027-07-01', { pence: 600 }), day('2027-07-02', { pence: 50, slots: 9, kwh: 1 })];
    // 31 days: one known at 600, and 30 at the average of 27 days of 300 and one of 600.
    expect(onCourse(list, '2027-07-02')).toBe(Math.round(600 + 30 * ((27 * 300 + 600) / 28)));
    expect(latest(list, '2027-07-02')!.day).toBe('2027-07-01');
    expect(usual(june.slice(0, 5), '2027-06-06', d => d.kwh)).toBeNull();
    expect(hourly(list, 'elec', '2027-07-02')![3]).toBeCloseTo(10 / 24);
  });
});
