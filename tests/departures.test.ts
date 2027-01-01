import { beforeEach, describe, expect, it } from 'vitest';
import { answer, cleanBase, forget, londonShift, nearest, readBuses, readTrains, type Board, type Keys } from '../supabase/functions/departures/board';
import { coming, metres, say, search, wait, type Departure, type Place } from '../src/pages/departures/data';

const NOW = Date.parse('2027-01-04T17:00:00Z'), MIN = 6e4, BUS = 'abcdef123456', BASE = 'https://buses.example.com/v1';
const store = (kept: Record<string, string> = {}): Keys & { kept: Record<string, string> } => ({ kept, get: async w => kept[w] ?? null, set: async (w, v) => { if (v === null) delete kept[w]; else kept[w] = v; } });
const fake = (reply: (url: string, init: any) => [number, unknown]) => {
  const calls: { url: string; init: any }[] = [];
  return { calls, f: (async (url: string, init: any) => { calls.push({ url, init }); const [status, body] = reply(url, init); return new Response(JSON.stringify(body), { status }); }) as typeof fetch };
};
const train = (std: string, etd: string, more = {}) => ({ std, etd, operator: 'ScotRail', serviceID: std, destination: [{ locationName: 'Glasgow Queen Street', crs: 'GLQ' }], ...more });
beforeEach(forget);

describe('times', () => {
  it('finds the right day either side of midnight', () => {
    const late = Date.parse('2027-01-04T23:50:00Z');
    expect(nearest('00:10', late)).toBe(Date.parse('2027-01-05T00:10:00Z'));
    expect(nearest('23:45', Date.parse('2027-01-05T00:05:00Z'))).toBe(Date.parse('2027-01-04T23:45:00Z'));
    for (const x of ['On time', '', null, '25:00']) expect(nearest(x, late)).toBeNull();
  });
  it('reads train clocks as London time in summer', () => {
    const july = Date.parse('2027-07-05T16:55:00Z');
    expect([londonShift(NOW), londonShift(july)]).toEqual([0, 60 * MIN]);
    expect(readTrains({ crs: 'EDB', generatedAt: '2027-07-05T17:55:00+01:00', trainServices: [train('18:03', 'On time')] }, july)[0].at).toBe(Date.parse('2027-07-05T17:03:00Z'));
  });
});
describe('boards', () => {
  it('reads buses, live or only from the timetable', () => {
    const list = readBuses({ time: '2027-01-04T17:00:00Z', events: [
      { publicservicename: '22', destination: 'Ocean Terminal', scheduledeparturetime: '17:04', departuretime: '17:09' },
      { publicservicename: '16', destination: 'Silverknowes', scheduledeparturetime: '17:06', departuretime: null }, { publicservicename: 'x' }] }, NOW);
    expect(list.map(d => [d.line, (d.at - NOW) / MIN, d.live, d.state])).toEqual([['16', 6, false, 'on'], ['22', 9, true, 'late']]);
    expect(() => readBuses({ message: 'hello' }, NOW)).toThrow();
  });
  it('reads trains that are late, cancelled, delayed or replaced', () => {
    const list = readTrains({ crs: 'EDB', generatedAt: '2027-01-04T17:00:00Z', trainServices: [train('17:05', 'On time', { platform: '14' }), train('17:08', '17:20'), train('17:10', 'Cancelled', { isCancelled: true, cancelReason: 'A fault' }), train('17:12', 'Delayed')], busServices: [train('17:30', 'On time')] }, NOW);
    expect(list.map(d => [(d.at - NOW) / MIN, d.state, d.platform, d.line])).toEqual([[5, 'on', '14', 'ScotRail'], [10, 'cancelled', undefined, 'ScotRail'], [12, 'unknown', undefined, 'ScotRail'], [20, 'late', undefined, 'ScotRail'], [30, 'on', undefined, 'Replacement bus']]);
    expect(list[1].reason).toBe('A fault');
  });
});
describe('the server side', () => {
  it('only takes a proper web address, and always uses https', () => {
    expect(cleanBase('http://buses.example.com/v1/')).toBe(BASE);
    for (const x of ['', 'localhost', 'https://127.0.0.1/x', 'https://[::1]/', 'https://a.internal/', 'https://u:p@example.com', 'https://example.com:8080', 'file:///etc']) expect(cleanBase(x)).toBeNull();
  });
  it('works out how the council takes its key, and keeps it only once it works', async () => {
    const path = fake(url => (url.startsWith(`${BASE}/${BUS}/`) ? [200, { stops: [] }] : [404, {}])), keys = store();
    await answer({ do: 'connect', service: 'bus', key: BUS, base: BASE }, keys, path.f, NOW);
    expect(JSON.parse(keys.kept['edinburgh-bus'])).toEqual({ base: BASE, key: BUS, way: 'path' });
    expect(path.calls.every(c => c.init.redirect === 'manual')).toBe(true);
    const none = store();
    await expect(answer({ do: 'connect', service: 'bus', key: BUS, base: BASE }, none, fake(() => [401, {}]).f, NOW)).rejects.toMatchObject({ why: 'key' });
    await expect(answer({ do: 'connect', service: 'bus', key: BUS, base: BASE }, none, fake(() => [200, { hello: 1 }]).f, NOW)).rejects.toMatchObject({ why: 'down' });
    expect(none.kept).toEqual({});
  });
  it('finds which train product the key opens, and says when none', async () => {
    const keys = store(), t = fake(url => (url.includes('-dep1_1/') ? [200, { crs: 'EDB' }] : [500, {}]));
    await answer({ do: 'connect', service: 'rail', key: 'k'.repeat(40) }, keys, t.f, NOW);
    expect(JSON.parse(keys.kept['national-rail']).way).toContain('dep1_1');
    await expect(answer({ do: 'connect', service: 'rail', key: 'k'.repeat(40) }, keys, fake(url => [url.includes('dep1_2') ? 401 : 500, {}]).f, NOW)).rejects.toMatchObject({ why: 'key' });
  });
  it('answers for each stop apart, asks once in 25 seconds, and refuses odd codes', async () => {
    const keys = store({ 'national-rail': JSON.stringify({ key: 'k', way: 'w' }) }), t = fake(() => [200, { crs: 'EDB', trainServices: [] }]);
    const q = { do: 'boards', stops: [{ mode: 'rail', code: 'EDB', to: 'GLQ' }, { mode: 'rail', code: '../x' }, { mode: 'bus', code: '6200200770' }] };
    const { boards } = await answer(q, keys, t.f, NOW) as { boards: Board[] };
    expect(boards.map(b => b.error)).toEqual([undefined, 'gone', 'not-connected']);
    await answer(q, keys, t.f, NOW + 20e3);
    expect(t.calls.map(c => c.url)).toEqual(['https://api1.raildata.org.uk/w/EDB?numRows=12&filterCrs=GLQ&filterType=to']);
  });
  it('still lists buses when trams are missing', async () => {
    const keys = store({ 'edinburgh-bus': JSON.stringify({ base: BASE, key: BUS, way: 'header' }) });
    const s = (atcocode: string, latitude: number) => ({ atcocode, NaPTAN: '36232323', name: 'High Street', coordinate: { latitude, longitude: -3.19 } });
    const t = fake((_, i) => (i.body.includes('PLT') ? [500, {}] : [200, { stops: [s('6200200770', 55.95), s('999', 51)] }]));
    expect(await answer({ do: 'stops' }, keys, t.f, NOW)).toEqual({ stops: [['6200200770', 'High Street', 55.95, -3.19, '36232323', 'bus']] });
    expect(t.calls[0].init.headers.User_Key).toBe(BUS);
  });
});
describe('on the page', () => {
  const d = (min: number, more: Partial<Departure> = {}): Departure => ({ id: '1', line: '22', to: 'x', due: NOW + min * MIN, at: NOW + min * MIN, live: true, state: 'on', ...more });
  it('counts down, then gives the time', () => {
    expect([d(0), d(7), d(75), d(9, { state: 'cancelled' })].map(x => wait(x, NOW))).toEqual(['Due', '7 min', '18:15', '17:09']);
    expect([say(d(7)), say(d(7, { live: false })), say(d(9, { state: 'late', due: NOW + 4 * MIN }))]).toEqual(['17:07 on time', '17:07 timetable', '17:04, now 17:09']);
  });
  it('drops what has gone and other lines', () => expect(coming([d(-2), d(3), d(4, { line: '16' })], { lines: ['22'] }, NOW)).toHaveLength(1));
  it('finds stops by name, number or nearness', () => {
    const p = (name: string, sms: string, lat: number): Place => ({ mode: 'bus', code: name, name, sms, lat, lon: -3.2 });
    const all = [p('St. Andrew Square', '1', 55.954), p('High Street', '2', 55.95), p('Andrew Street', '3', 55.96)];
    expect(search(all, 'andrew s', null).map(x => x.sms)).toEqual(['3', '1']);
    expect(search(all, '2', null).map(x => x.name)).toEqual(['High Street']);
    expect(search(all, '', { lat: 55.95, lon: -3.2 }).map(x => x.sms)).toEqual(['2', '1', '3']);
    expect(search(all, '', null)).toEqual([]);
    expect(metres(all[0], all[1])).toBe(445);
  });
});
