/**
 * Live departures from two official, free services. Everything here is plain logic, so it can be tested without a network.
 * Buses (and trams, where the council has them): City of Edinburgh Council's Bus Tracker API. The council sends each person an address and a key.
 * Trains: National Rail's Live Departure Board, through the Rail Data Marketplace.
 */
export type Why = 'key' | 'busy' | 'down' | 'gone' | 'no' | 'not-connected';
export class TravelError extends Error { why: Why; constructor(why: Why, message: string = why) { super(message); this.why = why; } }
export interface Keys { get(which: string): Promise<string | null>; set(which: string, value: string | null): Promise<void> }

export interface Departure {
  id: string;
  /** The bus number, or the train company. */
  line: string;
  to: string;
  via?: string;
  /** When it should go, and when it is now expected, in milliseconds. */
  due: number;
  at: number;
  /** False when only the timetable is known. */
  live: boolean;
  state: 'on' | 'late' | 'unknown' | 'cancelled';
  platform?: string;
  reason?: string;
}
export interface Board { key: string; at: number; list?: Departure[]; name?: string; notes?: string[]; error?: Why }
export interface Place { code: string; sms: string; name: string; lat: number; lon: number }

const MIN = 6e4, DAY = 1440 * MIN;
const str = (v: unknown, max = 120) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** The moment nearest to `near` when a clock reads `hhmm`. `shift` is how far that clock is ahead of UTC. */
export const nearest = (hhmm: unknown, near: number, shift = 0): number | null => {
  const m = /^(\d\d):?(\d\d)/.exec(str(hhmm));
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  const day = Math.floor((near + shift) / DAY) * DAY, t = day + (+m[1] * 60 + +m[2]) * MIN - shift;
  return [t - DAY, t, t + DAY].reduce((a, b) => (Math.abs(b - near) < Math.abs(a - near) ? b : a));
};
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hourCycle: 'h23' });
/** One hour in summer, none in winter. */
export const londonShift = (at: number) => ((+clock.format(at) - new Date(at).getUTCHours() + 24) % 24) * 60 * MIN;

/* ---------- Asking ---------- */
const ask = async (url: string, headers: Record<string, string>, get: typeof fetch, body?: unknown) => {
  let res: Response;
  try {
    // Redirects are refused, so a key never follows one to somewhere else.
    res = await get(url, { method: body ? 'POST' : 'GET', redirect: 'manual', signal: AbortSignal.timeout(12e3), headers: { accept: 'application/json', ...headers, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  } catch { throw new TravelError('down'); }
  if (res.status === 429) throw new TravelError('busy');
  if (res.status === 401 || res.status === 403) throw new TravelError('key');
  if (res.status === 404 || res.status === 400) throw new TravelError('gone');
  if (!res.ok) throw new TravelError('down');
  const data = await res.json().catch(() => null);
  if (!data || typeof data !== 'object') throw new TravelError('down');
  return data;
};

/* ---------- Buses ---------- */
export interface BusKey { base: string; key: string; way: 'header' | 'path' }
/** The council's guide describes the key both as a header and as part of the address, without naming the header. These are the names such services use. */
const busAsk = (k: BusKey, what: string, get: typeof fetch, body?: unknown) =>
  ask(`${k.base}${k.way === 'path' ? `/${encodeURIComponent(k.key)}` : ''}/${what}`, k.way === 'header' ? { User_Key: k.key, 'Ocp-Apim-Subscription-Key': k.key } : {}, get, body);
export const cleanBase = (text: unknown): string | null => {
  try {
    const s = str(text, 300), u = new URL(/^https?:/i.test(s) ? s : `https://${s}`);
    const host = u.hostname;
    if (u.username || u.password || u.port || !/^([a-z\d-]+\.)+[a-z]{2,}$/i.test(host) || /\.(local|internal|localhost)$/i.test(host)) return null;
    return `https://${host}${u.pathname.replace(/\/+$/, '')}`;
  } catch { return null; }
};
export const readBuses = (j: any, now: number): Departure[] => {
  const near = Date.parse(j.time) || now;
  if (!Array.isArray(j.events)) throw new TravelError('down');
  return j.events.flatMap((e: any, i: number): Departure[] => {
    const due = nearest(e.scheduleddeparturetime ?? e.scheduledeparturetime ?? e.schedulearrivaltime, near), real = nearest(e.departuretime ?? e.arrivaltime, near), at = real ?? due;
    if (at === null) return [];
    const plan = due ?? at, line = str(e.publicservicename, 12);
    return [{ id: `${line}:${plan}:${i}`, line, to: str(e.destination), due: plan, at, live: real !== null, state: at - plan >= 2 * MIN ? 'late' : 'on' }];
  }).sort((a: Departure, b: Departure) => a.at - b.at);
};
export const readPlaces = (j: any): Place[] => {
  if (!Array.isArray(j.stops)) throw new TravelError('down');
  return j.stops.flatMap((s: any) => {
    const code = str(s.atcocode, 20), lat = +s.coordinate?.latitude, lon = +s.coordinate?.longitude;
    // Edinburgh, the Lothians and the Fife side of the bridges.
    return code && lat > 55.7 && lat < 56.15 && lon > -3.9 && lon < -2.4 ? [{ code, sms: str(s.NaPTAN ?? s.naptan, 12), name: str(s.name, 80), lat, lon }] : [];
  });
};
const AREA = { NatGazRegions: ['S'], MaximumResults: 20000 };
const BUS_STOPS = { ...AREA, ATCOAreaCodes: ['620'], stopTypes: ['BCT'] };
/** Tram platforms are listed under a national area of their own. */
const TRAM_STOPS = { ...AREA, ATCOAreaCodes: ['940'], stopTypes: ['PLT'] };

/* ---------- Trains ---------- */
const RAIL = 'https://api1.raildata.org.uk/';
/** The marketplace puts the product's version in the address and each key opens one of them, so connecting finds out which. */
const RAIL_WAYS = ['1010-live-departure-board-dep1_2', '1010-live-departure-board-dep1_1', '1010-live-departure-board-dep'].map(p => `${p}/LDBWS/api/20220120/GetDepartureBoard`);
export interface RailKey { key: string; way: string }
const railAsk = (k: RailKey, crs: string, to: string, get: typeof fetch) => ask(`${RAIL}${k.way}/${crs}?numRows=12${to ? `&filterCrs=${to}&filterType=to` : ''}`, { 'x-apikey': k.key }, get);
export const readTrains = (j: any, now: number): Departure[] => {
  const near = Date.parse(j.generatedAt) || now, shift = londonShift(near);
  if (!j.crs && !j.locationName) throw new TravelError('down');
  // Replacement buses are listed apart.
  return [...(j.trainServices ?? []), ...(j.busServices ?? []).map((s: any) => ({ ...s, bus: true }))].flatMap((s: any, i: number): Departure[] => {
    const due = nearest(s.std, near, shift);
    if (due === null) return [];
    const etd = str(s.etd).toLowerCase(), real = nearest(s.etd, near, shift), off = s.isCancelled === true || etd === 'cancelled';
    const ends = Array.isArray(s.destination) ? s.destination : [];
    return [{
      id: str(s.serviceID ?? s.serviceIdUrlSafe) || `${due}:${i}`, line: s.bus ? 'Replacement bus' : str(s.operator, 60), to: ends.map((d: any) => str(d.locationName)).filter(Boolean).join(' and ') || 'Unknown',
      ...(str(ends[0]?.via) && { via: str(ends[0].via) }), due, at: real ?? due, live: etd === 'on time' || real !== null || off,
      state: off ? 'cancelled' : real !== null && real > due ? 'late' : etd === 'delayed' ? 'unknown' : 'on',
      ...(str(s.platform, 6) && { platform: str(s.platform, 6) }), ...(str(s.cancelReason ?? s.delayReason, 200) && { reason: str(s.cancelReason ?? s.delayReason, 200) }),
    }];
  }).sort((a, b) => a.at - b.at);
};

/** When every way of connecting failed: the reason that says most. A refused key says more than a wrong address. */
const SAYS: Why[] = ['gone', 'no', 'not-connected', 'down', 'key', 'busy'];
const whyOf = (e: unknown): Why => (e instanceof TravelError ? e.why : 'down');
const firstThatWorks = async (ways: (() => Promise<unknown>)[]) => {
  let worst: Why = 'gone';
  for (const way of ways) try { await way(); return; } catch (e) { if (SAYS.indexOf(whyOf(e)) > SAYS.indexOf(worst)) worst = whyOf(e); }
  throw new TravelError(worst);
};

/* ---------- What the page can ask for ---------- */
const parse = <T>(s: string | null): T | null => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
const need = <T>(k: T | null): T => { if (!k) throw new TravelError('not-connected'); return k; };
const held = new Map<string, Board>();
const FRESH = 25e3;
export const forget = () => held.clear();

export const answer = async (q: any, keys: Keys, get: typeof fetch = fetch, now = Date.now()): Promise<unknown> => {
  const bus = async () => parse<BusKey>(await keys.get('edinburgh-bus')), rail = async () => parse<RailKey>(await keys.get('national-rail'));
  if (q?.do === 'state') return { bus: !!(await bus()), rail: !!(await rail()) };
  if (q?.do === 'disconnect' && (q.service === 'bus' || q.service === 'rail')) {
    await keys.set(q.service === 'bus' ? 'edinburgh-bus' : 'national-rail', null);
    held.clear();
    return {};
  }
  if (q?.do === 'connect') {
    const key = str(q.key, 300);
    if (!/^[\x21-\x7e]{8,}$/.test(key)) throw new TravelError('key');
    if (q.service === 'rail') {
      await firstThatWorks(RAIL_WAYS.map(way => async () => { const k = { key, way }; readTrains(await railAsk(k, 'EDB', '', get), now); await keys.set('national-rail', JSON.stringify(k)); }));
    } else if (q.service === 'bus') {
      const base = cleanBase(q.base);
      if (!base) throw new TravelError('no', 'That address does not look right. Copy it whole from the council’s email.');
      await firstThatWorks((['header', 'path'] as const).map(way => async () => {
        const k = { base, key, way };
        readPlaces(await busAsk(k, 'GetFilteredStops', get, { ...BUS_STOPS, MaximumResults: 5 }));
        await keys.set('edinburgh-bus', JSON.stringify(k));
      }));
    } else throw new TravelError('no');
    held.clear();
    return {};
  }
  if (q?.do === 'stops') {
    const k = need(await bus());
    const buses = readPlaces(await busAsk(k, 'GetFilteredStops', get, BUS_STOPS));
    // If the council does not have them, buses still work.
    const trams = await busAsk(k, 'GetFilteredStops', get, TRAM_STOPS).then(readPlaces, () => []);
    return { stops: [...buses.map(s => [s.code, s.name, s.lat, s.lon, s.sms, 'bus']), ...trams.map(s => [s.code, s.name, s.lat, s.lon, s.sms, 'tram'])] };
  }
  if (q?.do === 'boards') {
    const want = (Array.isArray(q.stops) ? q.stops : []).slice(0, 16) as { mode?: string; code?: string; to?: string }[];
    const keysFor = { bus: want.some(s => s.mode !== 'rail') ? await bus() : null, rail: want.some(s => s.mode === 'rail') ? await rail() : null };
    const one = async (s: { mode?: string; code?: string; to?: string }): Promise<Board> => {
      const train = s.mode === 'rail', code = str(s.code, 20), to = train ? str(s.to, 3) : '', key = `${train ? 'rail' : 'bus'}:${code}:${to}`;
      const old = held.get(key);
      if (old && now - old.at < FRESH) return old;
      try {
        if (train ? !/^[A-Z]{3}$/.test(code) || (to && !/^[A-Z]{3}$/.test(to)) : !/^[\dA-Z]{5,16}$/i.test(code)) throw new TravelError('gone');
        let board: Board;
        if (train) {
          const j = await railAsk(need(keysFor.rail), code, to, get), notes = (j.nrccMessages ?? []).map((m: any) => str(m.Value ?? m.value ?? m, 300)).filter(Boolean).slice(0, 3);
          board = { key, at: now, list: readTrains(j, now), name: str(j.locationName), ...(notes.length && { notes }) };
        } else {
          const j = await busAsk(need(keysFor.bus), `StopEvents?${new URLSearchParams({ AtcoCode: code, EventType: 'departure', Lookahead: '90', MaxEvents: '30', TimeFormat: 'UTC' })}`, get);
          board = { key, at: now, list: readBuses(j, now), name: str(j.name) };
        }
        held.set(key, board);
        return board;
      } catch (e) { return { key, at: now, error: whyOf(e) }; }
    };
    return { boards: await Promise.all(want.map(one)) };
  }
  throw new TravelError('no');
};
