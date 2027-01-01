/** Asks the server function supabase/functions/departures, only while someone is looking. The last boards stay on screen if it does not answer. */
import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { idb } from '../../core/idb';
import { now } from '../../core/dates';
import { session, syncAvailable } from '../../core/sync';
import { boardKey, type Departure, type Mode, type Place, type Stop } from './data';

export type Service = 'bus' | 'rail';
export type Why = 'key' | 'busy' | 'down' | 'gone' | 'no' | 'not-connected' | 'signed-out' | 'offline';
export interface Board { key: string; at: number; list?: Departure[]; name?: string; notes?: string[]; error?: Why }
export class TravelProblem extends Error { constructor(public why: Why, message: string) { super(message); } }
const WHO: Record<Service, string> = { bus: 'The council’s bus service', rail: 'National Rail' };
export const serviceOf = (m: Mode): Service => (m === 'rail' ? 'rail' : 'bus');
export const sayWhy = (why: Why, s: Service): string => ({
  key: `${WHO[s]} does not accept the saved key.`, busy: `${WHO[s]} says it has been asked too often. This will try again in a few minutes.`, down: `${WHO[s]} is not answering right now.`,
  gone: 'This stop is not known any more.', no: 'That was refused.', 'not-connected': s === 'bus' ? 'Bus and tram times are not connected yet.' : 'Train times are not connected yet.',
  'signed-out': 'Sign in to the dashboard to see live times.', offline: 'You are offline.',
})[why];

export const canReach = () => syncAvailable && !!session.value;
const ask = async <T>(body: Record<string, unknown>): Promise<T> => {
  const s = session.peek();
  if (!syncAvailable || !s) throw new TravelProblem('signed-out', '');
  if (!navigator.onLine) throw new TravelProblem('offline', '');
  let res: Response;
  try {
    res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/departures`, {
      method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(40e3),
      headers: { 'content-type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_KEY as string, authorization: `Bearer ${s.access_token}` },
    });
  } catch { throw new TravelProblem('down', ''); }
  const data = await res.json().catch(() => null);
  if (res.status === 401) throw new TravelProblem('signed-out', '');
  if (!res.ok || !data) throw new TravelProblem('down', '');
  if (data.why) throw new TravelProblem(data.why, data.message ?? '');
  return data as T;
};
export const whyOf = (e: unknown): Why => (e instanceof TravelProblem ? e.why : 'down');

/* ---------- Keys ---------- */
/** Null until the server has said. */
export const linked = signal<Record<Service, boolean> | null>(null);
export const checkLinks = async () => { try { linked.value = await ask({ do: 'state' }); } catch { /* the boards say what is wrong */ } };
export const connect = async (service: Service, key: string, base?: string) => {
  await ask({ do: 'connect', service, key, base });
  if (service === 'bus') places = null;
  await checkLinks();
  again();
};
export const disconnect = async (service: Service) => { await ask({ do: 'disconnect', service }); await checkLinks(); again(); };

/* ---------- Boards ---------- */
/** The last good list for each stop, with `error` set when the newest try failed. */
export const boards = signal<ReadonlyMap<string, Board>>(new Map());
/** Goes up when a key changes, so what is on screen asks again at once. */
const round = signal(0);
const tried = new Map<string, number>(), running = new Set<string>();
const again = () => { tried.clear(); boards.value = new Map(); round.value++; };
const EVERY = 55e3, LATER = 5 * 6e4;
type Wanted = Pick<Stop, 'mode' | 'code' | 'to'>;
export const load = async (want: readonly Wanted[], force = false) => {
  const t = Date.now(), seen = new Set<string>();
  const due = want.filter(s => {
    const k = boardKey(s), gap = ['busy', 'key', 'gone'].includes(boards.peek().get(k)?.error ?? '') ? LATER : EVERY;
    return !seen.has(k) && seen.add(k) && !running.has(k) && (force || t - (tried.get(k) ?? 0) >= gap);
  });
  if (!due.length) return;
  const ids = due.map(boardKey);
  for (const k of ids) { running.add(k); tried.set(k, t); }
  let got: Board[];
  try {
    got = [];
    for (let i = 0; i < due.length; i += 16) got.push(...(await ask<{ boards: Board[] }>({ do: 'boards', stops: due.slice(i, i + 16).map(s => ({ mode: s.mode, code: s.code, to: s.to?.code })) })).boards);
  } catch (e) { got = ids.map(key => ({ key, at: t, error: whyOf(e) })); }
  const next = new Map(boards.peek());
  for (const b of got) next.set(b.key, b.error ? { ...next.get(b.key), key: b.key, at: next.get(b.key)?.at ?? b.at, error: b.error } : b);
  boards.value = next;
  for (const k of ids) running.delete(k);
};
/** Keeps these stops fresh while the component is on screen. */
export const useBoards = (want: readonly Wanted[], on = true) => {
  const ids = want.map(boardKey).join(' '), t = now.value, reach = canReach(), turn = round.value;
  useEffect(() => {
    if (!on || !reach || !ids) return;
    const look = () => { if (document.visibilityState === 'visible') void load(want); };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [ids, t, on, reach, turn]);
};

/* ---------- The list of stops ---------- */
type Row = [code: string, name: string, lat: number, lon: number, sms: string, mode: 'bus' | 'tram'];
let places: Place[] | null = null;
const KEEP = 'travel-places', WEEK = 7 * 864e5;
/** Kept on this device for a week, so searching is instant and never sent anywhere. */
export const busPlaces = async (): Promise<Place[]> => {
  if (places) return places;
  const read = (rows: Row[]) => (places = rows.map(([code, name, lat, lon, sms, mode]) => ({ code, name, lat, lon, sms, mode })));
  const old = await idb.getMeta<{ got: number; rows: Row[] }>(KEEP).catch(() => undefined);
  if (old && Date.now() - old.got < WEEK) return read(old.rows);
  try {
    const { stops } = await ask<{ stops: Row[] }>({ do: 'stops' });
    if (stops.length) await idb.setMeta(KEEP, { got: Date.now(), rows: stops }).catch(() => {});
    return read(stops);
  } catch (e) { if (old) return read(old.rows); throw e; }
};
export const stations = async (): Promise<Place[]> => ((await import('./stations.json')).default as [string, string, number, number][]).map(([code, name, lat, lon]) => ({ mode: 'rail', code, name, lat, lon, sms: '' }));
