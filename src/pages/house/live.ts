/**
 * What the house is doing right now. It is asked for when someone looks, never in the background,
 * through the server function supabase/functions/smart-home, which holds the keys.
 * Everything here may fail without touching the rest of the dashboard.
 */
import { signal } from '@preact/signals';
import { emit } from '../../core/bus';
import { session, syncAvailable } from '../../core/sync';
import { toast } from '../../core/ui';
import { active, demo, deviceOf, link, makerOf, patchDevice, setLink, takeDevices, takeRoutines, type Control, type Device, type Found, type Live, type Maker, type Scene, type Value } from './data';
import { demoLive } from './demo';

export type Why = 'key' | 'busy' | 'down' | 'gone' | 'no' | 'not-connected' | 'signed-out' | 'offline';
export class HouseProblem extends Error { constructor(public why: Why, message: string) { super(message); } }
export const SAY: Record<Why, string> = {
  key: 'Smart Life no longer accepts the saved key. It may have run out, so a new one is needed.',
  busy: 'Smart Life says it has been asked too often. Leave it a few minutes, then refresh.',
  down: 'Smart Life is not answering right now. Your devices still work in the Smart Life app.',
  gone: 'That device is no longer in your Smart Life account.',
  no: 'Smart Life refused that.',
  'not-connected': 'Smart Life is not connected yet.',
  'signed-out': 'Sign in to the dashboard to control your home.',
  offline: 'You are offline, so the house cannot be reached.',
};

const TP: Partial<Record<Why, string>> = {
  key: 'TP-Link has signed the dashboard out, so you need to sign in again.', busy: 'TP-Link says it has been asked too often. Leave it a few minutes, then refresh.',
  down: 'TP-Link is not answering right now. Your plugs still work in the Kasa or Tapo app.', gone: 'That plug is no longer in your TP-Link account.', no: 'TP-Link or the plug refused that.', 'not-connected': 'TP-Link is not connected yet.',
};
export const sayWhy = (why: Why, maker: Maker) => (maker === 'tplink' && TP[why]) || SAY[why];

export const live = signal<ReadonlyMap<string, Live>>(new Map());
export const problem = signal<Why | null>(null);
/** The same, for TP-Link. */
export const plugProblem = signal<Why | null>(null);
export const loading = signal(false);
export const canReach = () => syncAvailable && !!session.value;

export const ask = async <T>(body: Record<string, unknown>): Promise<T> => {
  const s = session.peek();
  if (!syncAvailable || !s) throw new HouseProblem('signed-out', SAY['signed-out']);
  if (!navigator.onLine) throw new HouseProblem('offline', SAY.offline);
  let res: Response;
  try {
    res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/smart-home`, {
      method: 'POST', body: JSON.stringify(body),
      headers: { 'content-type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_KEY as string, authorization: `Bearer ${s.access_token}` },
    });
  } catch { throw new HouseProblem('down', 'The dashboard’s server could not be reached.'); }
  const data = await res.json().catch(() => null);
  if (res.status === 401) throw new HouseProblem('signed-out', SAY['signed-out']);
  if (!res.ok || !data) throw new HouseProblem('down', 'The dashboard’s server had a problem.');
  if (data.why) throw new HouseProblem(data.why, data.message || SAY[data.why as Why]);
  return data as T;
};
const whyOf = (e: unknown): Why => (e instanceof HouseProblem ? e.why : 'down');

interface State { id: string; online?: boolean; values?: Record<string, Value>; controls?: Control[]; error?: string }
/** Goes up each time a device is told to do something, so a slower, older answer cannot undo it on screen. */
const told = new Map<string, number>();
const MAX = 30, FRESH = 60_000, LIST_FRESH = 10 * 60_000;
const readAt = new Map<string, number>();
let listAt = 0;

const setLive = (id: string, s: Live) => { live.value = new Map(live.peek()).set(id, s); };
const read = async (ids: string[]) => {
  for (let i = 0; i < ids.length; i += MAX) {
    const part = ids.slice(i, i + MAX);
    const before = new Map(part.map(id => [id, told.get(id) ?? 0]));
    const { states } = await ask<{ states: State[] }>({ do: 'read', ids: part, learn: part.filter(id => !deviceOf(id)?.controls?.length) });
    if (demo.peek()) return;
    const next = new Map(live.peek());
    for (const s of states) {
      if (s.controls) { if (JSON.stringify(deviceOf(s.id)?.controls) !== JSON.stringify(s.controls)) patchDevice(s.id, { controls: s.controls }); }
      if ((told.get(s.id) ?? 0) !== before.get(s.id)) continue;
      if (s.values) { next.set(s.id, { online: !!s.online, values: s.values }); readAt.set(s.id, Date.now()); } else if (s.error) next.delete(s.id);
    }
    live.value = next;
    const bad = states.filter(s => s.error === 'busy' || s.error === 'key'), plug = bad.find(s => makerOf(s.id) === 'tplink');
    if (plug) plugProblem.value = plug.error as Why;
    const stopped = bad.find(s => makerOf(s.id) === 'tuya');
    if (stopped) throw new HouseProblem(stopped.error as Why, '');
  }
};

let running: { job: Promise<void>; all: boolean } | null = null;
const round = async (only: string[] | null, force: boolean) => {
  loading.value = true;
  let trouble: Why | null = null;
  try {
    if (force) plugProblem.value = null;
    if (force || (!only && Date.now() - listAt > LIST_FRESH)) {
      const { devices: found, missed = [] } = await ask<{ devices: (Found & { online: boolean })[]; missed?: { service: Maker; why: Why }[] }>({ do: 'devices' });
      if (demo.peek()) return;
      takeDevices(found, missed.map(m => m.service));
      trouble = missed.find(m => m.service === 'tuya')?.why ?? null;
      plugProblem.value = missed.find(m => m.service === 'tplink')?.why ?? null;
      listAt = Date.now();
      // Things that are switched off at the wall have nothing to tell, so they are not asked.
      const next = new Map(live.peek());
      for (const f of found) {
        if (!f.online) { next.set(f.id, { online: false, values: {} }); readAt.set(f.id, Date.now()); }
        else if (next.get(f.id)?.online === false) { next.delete(f.id); readAt.delete(f.id); }
      }
      live.value = next;
    }
    const due = active().filter(d => !d.hidden && (!only || only.includes(d.device)) && (Date.now() - (readAt.get(d.device) ?? 0) > FRESH || (force && live.peek().get(d.device)?.online !== false)));
    await read(due.map(d => d.device));
    problem.value = trouble;
  } catch (e) {
    problem.value = whyOf(e);
    if (problem.value === 'not-connected') setLink({ tuya: false, tplink: false });
  } finally { loading.value = false; }
};
/** Brings the page up to date. Without `force` it only asks about things not looked at in the last minute. */
export const refresh = (o: { only?: string[]; force?: boolean } = {}): Promise<void> => {
  if (demo.peek() || !(link().tuya || link().tplink) || !canReach()) return Promise.resolve();
  const all = !o.only;
  if (running?.all || (running && !all)) return running.job;
  const mine = { all, job: (running?.job ?? Promise.resolve()).then(() => round(o.only ?? null, !!o.force)).finally(() => { if (running === mine) running = null; }) };
  running = mine;
  return mine.job;
};

const settle = new Map<string, ReturnType<typeof setTimeout>>();
/** Shows the change at once, sends it, and puts it back if the device did not take it. */
const change = async (id: string, values: Record<string, Value>) => {
  const old = live.peek().get(id);
  const turn = (told.get(id) ?? 0) + 1;
  told.set(id, turn);
  setLive(id, { online: old?.online ?? true, values: { ...old?.values, ...values } });
  if (demo.peek()) return;
  try { await ask({ do: 'set', id, values }); } catch (e) {
    if (old && told.get(id) === turn) setLive(id, old);
    if (['key', 'busy', 'not-connected'].includes(whyOf(e))) (makerOf(id) === 'tplink' ? plugProblem : problem).value = whyOf(e);
    throw e;
  }
  // A device can accept an order and still not do it, so look again shortly.
  clearTimeout(settle.get(id));
  settle.set(id, setTimeout(() => { settle.delete(id); if (!demo.peek()) void read([id]).catch(() => {}); }, 2500));
};
export const control = async (d: Device, values: Record<string, Value>) => {
  try { await change(d.device, values); } catch (e) {
    toast(`${d.name} did not change. ${sayWhy(whyOf(e), makerOf(d.device))}`);
  }
};
/** Several things at once. Says plainly which ones did not follow. */
export const controlMany = async (steps: { d: Device; values: Record<string, Value> }[], done: string) => {
  const missed: string[] = [];
  let why = '';
  const queue = [...steps];
  await Promise.all([0, 1, 2, 3].map(async () => {
    for (let s = queue.shift(); s; s = queue.shift()) {
      if (live.peek().get(s.d.device)?.online === false) { missed.push(`${s.d.name} (offline)`); continue; }
      try { await change(s.d.device, s.values); } catch (e) { why = sayWhy(whyOf(e), makerOf(s.d.device)); missed.push(s.d.name); }
    }
  }));
  if (!missed.length) toast(done);
  else toast(`Not changed: ${missed.slice(0, 4).join(', ')}${missed.length > 4 ? ` and ${missed.length - 4} more` : ''}.${why ? ` ${why}` : ''}`);
  return missed.length === 0;
};
export const runScene = async (s: Scene) => {
  const steps = s.steps.flatMap(x => { const d = deviceOf(x.device); return d ? [{ d, values: x.values }] : []; });
  if (!steps.length) { toast(`Nothing in ${s.name} is in your home any more`); return; }
  if (await controlMany(steps, s.name) && !demo.peek()) emit('activity', { type: 'house.scene', label: s.name });
};

export const startDemo = () => { live.value = demoLive(); problem.value = null; demo.value = true; };
export const stopDemo = () => { demo.value = false; live.value = new Map(); readAt.clear(); listAt = 0; };

/* ---------- Connecting ---------- */
export const connect = async (service: 'tuya' | 'alexa', key: string) => {
  await ask({ do: 'connect', service, key });
  if (demo.peek()) stopDemo();
  setLink({ [service]: true });
  if (service === 'alexa') await findRoutines(); else { problem.value = null; listAt = 0; void refresh({ force: true }); }
};
/** The password is passed straight on to TP-Link and kept nowhere. Says which app wants a code, if one does. */
export const connectPlugs = async (who: { email: string; password: string; code?: string; app?: string }): Promise<string | null> => {
  const r = await ask<{ need?: string; app?: string }>({ do: 'connect', service: 'tplink', ...who });
  if (r.need) return r.app ?? 'kasa';
  if (demo.peek()) stopDemo();
  setLink({ tplink: true });
  plugProblem.value = null;
  void refresh({ force: true });
  return null;
};
/** The server forgets the key. Names, stars and scenes stay, for next time. */
export const disconnect = async (service: 'tuya' | 'alexa' | 'tplink') => {
  await ask({ do: 'disconnect', service });
  setLink({ [service]: false });
  if (service === 'tplink') plugProblem.value = null;
  if (service === 'tuya') { live.value = new Map(); readAt.clear(); problem.value = null; }
};
const ALEXA: Partial<Record<Why, string>> = { key: 'Voice Monkey no longer accepts the saved token.', gone: 'That routine is no longer in Voice Monkey.', down: 'Voice Monkey is not answering right now.', no: 'Voice Monkey refused that.', 'not-connected': 'Alexa is not connected.' };
export const sayAlexa = (e: unknown) => ALEXA[whyOf(e)] ?? (e as Error).message;
export const findRoutines = async () => takeRoutines((await ask<{ routines: { id: string; name: string }[] }>({ do: 'routines' })).routines);
export const pressRoutine = async (id: string, name: string) => {
  try { await ask({ do: 'routine', id }); toast(`Alexa was told: ${name}`); } catch (e) {
    if (whyOf(e) === 'not-connected') setLink({ alexa: false });
    toast(sayAlexa(e));
  }
};
