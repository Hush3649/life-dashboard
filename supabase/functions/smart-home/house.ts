/**
 * Talks to Smart Life (Tuya's personal-key service) and to Alexa routines (Voice Monkey). TP-Link's plugs are in tplink.ts.
 * Plain functions with no Deno in them, so tests/house.test.ts can run them.
 * Smart Life's rules: https://github.com/tuya/tuya-openclaw-skills. Alexa's: https://voicemonkey.io/docs/api
 */
import { findPlugs, isTplink, readPlugs, setPlug, signedIn, signIn, type Tplink } from './tplink.ts';

export type Service = 'tuya' | 'alexa' | 'tplink';
/** `key`: refused or run out. `busy`: asked too often. `down`: no answer. `gone`: no such device. `no`: refused for another reason. */
export type Why = 'key' | 'busy' | 'down' | 'gone' | 'no' | 'not-connected';
export class HouseError extends Error {
  why: Why;
  constructor(why: Why, message: string) { super(message); this.why = why; }
}
export type Value = boolean | number | string;
export interface Control { code: string; name: string; type: 'bool' | 'enum' | 'value' | 'string'; write: boolean; min?: number; max?: number; step?: number; scale?: number; unit?: string; range?: string[] }
export interface Found { id: string; name: string; category: string; type: string; online: boolean; room: string; home: string }
export interface State { id: string; online?: boolean; values?: Record<string, Value>; controls?: Control[]; error?: Why }
type Fetch = typeof fetch;

/** The key's own first letters say which region it belongs to. Only these addresses are ever called. */
const REGIONS: Record<string, string> = {
  AY: 'https://openapi.tuyacn.com', AZ: 'https://openapi.tuyaus.com', EU: 'https://openapi.tuyaeu.com', IN: 'https://openapi.tuyain.com',
  UE: 'https://openapi-ueaz.tuyaus.com', WE: 'https://openapi-weaz.tuyaeu.com', SG: 'https://openapi-sg.iotbing.com',
};
export const regionOf = (key: string): string | null => REGIONS[/^sk-([A-Za-z]{2})[A-Za-z0-9_-]{6,}$/.exec(key)?.[1].toUpperCase() ?? ''] ?? null;
const ALEXA = 'https://api-v3.voicemonkey.io';
const WAIT = 12_000, AT_ONCE = 4;

/** Runs a few at a time: the trial's limits are not published, so it goes gently. */
export const each = async <A, B>(list: readonly A[], work: (a: A) => Promise<B>): Promise<B[]> => {
  const out: B[] = new Array(list.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, list.length) }, async () => {
    while (next < list.length) { const i = next++; out[i] = await work(list[i]); }
  }));
  return out;
};

const call = async (f: Fetch, url: string, init: RequestInit): Promise<{ status: number; body: any }> => {
  let res: Response;
  try { res = await f(url, { ...init, signal: AbortSignal.timeout(WAIT) }); } catch { throw new HouseError('down', 'No answer'); }
  return { status: res.status, body: await res.json().catch(() => null) };
};

/* ---------- Smart Life ---------- */
const tuya = async (f: Fetch, key: string, path: string, post?: unknown) => {
  const base = regionOf(key);
  if (!base) throw new HouseError('key', 'That does not look like a Smart Life key');
  const { status, body } = await call(f, base + path, {
    method: post === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${key}`, ...(post !== undefined && { 'content-type': 'application/json' }) },
    ...(post !== undefined && { body: JSON.stringify(post) }),
  });
  if (status < 300 && body?.success === true) return body.result;
  const code = String(body?.code ?? ''), msg = String(body?.msg ?? '').slice(0, 200);
  if (status === 429 || code === '429') throw new HouseError('busy', msg);
  if (status === 401 || status === 403 || ['1010', '1011', '1012', '10010'].includes(code)) throw new HouseError('key', msg);
  if (code === '40000901' || /DEVICE_NOT_EXIST/.test(code)) throw new HouseError('gone', msg);
  if (status >= 500 || !body || code === '500') throw new HouseError('down', msg);
  throw new HouseError('no', msg || `Code ${code}`);
};
const at = encodeURIComponent;

export const checkTuya = async (f: Fetch, key: string) => { await tuya(f, key, '/v1.0/end-user/homes/all'); };

export const findDevices = async (f: Fetch, key: string): Promise<Found[]> => {
  const homes = ((await tuya(f, key, '/v1.0/end-user/homes/all'))?.homes ?? []) as any[];
  const out = new Map<string, Found>();
  for (const h of homes) {
    const [rooms, devices] = await Promise.all([
      tuya(f, key, `/v1.0/end-user/homes/${at(h.home_id)}/rooms`),
      tuya(f, key, `/v1.0/end-user/homes/${at(h.home_id)}/devices`),
    ]);
    const names = new Map<string, string>((rooms?.rooms ?? []).map((r: any) => [String(r.room_id), String(r.name ?? '')]));
    for (const d of devices?.devices ?? []) {
      if (!d?.device_id) continue;
      out.set(String(d.device_id), {
        id: String(d.device_id), name: String(d.name || d.category_name || 'Device'), category: String(d.category ?? ''), type: String(d.category_name ?? ''),
        online: d.online === true, room: names.get(String(d.room_id ?? '')) ?? '', home: homes.length > 1 ? String(h.name ?? '') : '',
      });
    }
  }
  return [...out.values()];
};

/** Keeps what a person could understand: switches, choices, numbers and short text. */
export const controlsIn = (model: unknown): Control[] => {
  let m: any = model;
  if (typeof m === 'string') { try { m = JSON.parse(m); } catch { return []; } }
  return (m?.services ?? []).flatMap((s: any) => s?.properties ?? []).flatMap((p: any): Control[] => {
    const t = p?.typeSpec ?? {};
    if (!p?.code || !['bool', 'enum', 'value', 'string'].includes(t.type)) return [];
    const c: Control = { code: String(p.code), name: String(p.name || p.code), type: t.type, write: p.accessMode !== 'ro' };
    if (t.type === 'enum') c.range = (t.range ?? []).map(String);
    if (t.type === 'value') Object.assign(c, { min: Number(t.min ?? 0), max: Number(t.max ?? 100), step: Number(t.step) || 1, scale: Number(t.scale) || 0, unit: String(t.unit ?? '') });
    return [c];
  });
};
const plain = (o: unknown): Record<string, Value> =>
  Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => typeof v === 'boolean' || typeof v === 'number' || (typeof v === 'string' && v.length <= 64))) as Record<string, Value>;

/** One device failing does not spoil the rest. A refused key or a limit does, so it stops there. */
export const readDevices = async (f: Fetch, key: string, ids: readonly string[], learn: readonly string[]): Promise<State[]> => {
  let stop: HouseError | null = null;
  const out = await each(ids, async (id): Promise<State> => {
    if (stop) return { id, error: stop.why };
    try {
      const d = await tuya(f, key, `/v1.0/end-user/devices/${at(id)}/detail`);
      if (!d) return { id, error: 'gone' };
      const s: State = { id, online: d.online === true, values: plain(d.properties) };
      if (learn.includes(id)) {
        try { s.controls = controlsIn((await tuya(f, key, `/v1.0/end-user/devices/${at(id)}/model`))?.model); } catch (e) {
          // Some devices publish no list of what they can do. They still show what they report.
          if (e instanceof HouseError && (e.why === 'no' || e.why === 'gone')) s.controls = []; else throw e;
        }
      }
      return s;
    } catch (e) {
      const err = e instanceof HouseError ? e : new HouseError('down', '');
      if (err.why === 'key' || err.why === 'busy') stop = err;
      return { id, error: err.why };
    }
  });
  if (stop && out.every(s => s.error)) throw stop;
  return out;
};

export const setDevice = async (f: Fetch, key: string, id: string, values: Record<string, Value>) => {
  // The service wants the values as text inside the message, not as an object.
  await tuya(f, key, `/v1.0/end-user/devices/${at(id)}/shadow/properties/issue`, { properties: JSON.stringify(values) });
};

/* ---------- Alexa routines ---------- */
const alexa = async (f: Fetch, key: string, path: string, post: Record<string, unknown> = {}) => {
  const { status, body } = await call(f, ALEXA + path, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(post) });
  if (status < 300 && body?.success === true) return body.data;
  const text = JSON.stringify(body ?? '');
  if (/MONTHLY_QUOTA/.test(text)) throw new HouseError('busy', 'This month’s free Alexa presses are used up');
  if (status === 429) throw new HouseError('busy', 'Alexa was asked too often');
  if (status === 401) throw new HouseError('key', 'The Alexa token was refused');
  if (status === 404) throw new HouseError('gone', 'That routine button is no longer there');
  if (status >= 500 || !body) throw new HouseError('down', 'Alexa did not answer');
  throw new HouseError('no', 'Alexa refused that');
};
export const findRoutines = async (f: Fetch, key: string) =>
  ((await alexa(f, key, '/devices')) as any[] ?? []).filter(d => d?.capability === 'routines' && d.id).map(d => ({ id: String(d.id), name: String(d.name || d.id) }));
export const runRoutine = async (f: Fetch, key: string, id: string) => { await alexa(f, key, '/trigger', { device: id }); };

/* ---------- What the page may ask ---------- */
export interface Keys { get(which: Service): Promise<string | null>; set(which: Service, value: string | null): Promise<void> }
const ID = /^[\w.:-]{1,80}$/;
const bad = () => new HouseError('no', 'That request did not make sense');
const ids = (v: unknown, max: number): string[] => {
  if (!Array.isArray(v) || v.length > max || !v.every(x => typeof x === 'string' && ID.test(x))) throw bad();
  return v;
};
export const MAX_AT_ONCE = 30;
export const answer = async (body: any, keys: Keys, f: Fetch, plugs?: Pick<Tplink, 'fetch' | 'apps'>): Promise<unknown> => {
  const tp: Tplink | null = plugs ? { ...plugs, load: () => keys.get('tplink'), save: v => keys.set('tplink', v) } : null;
  const needTp = () => { if (!tp) throw new HouseError('no', 'TP-Link is not set up on the server'); return tp; };
  const service = (): Service => { if (!['tuya', 'alexa', 'tplink'].includes(body?.service)) throw bad(); return body.service; };
  const need = async (which: Service) => {
    const k = await keys.get(which);
    if (!k) throw new HouseError('not-connected', 'Not connected yet');
    return k;
  };
  switch (body?.do) {
    case 'status': return { tuya: !!(await keys.get('tuya')), alexa: !!(await keys.get('alexa')), tplink: signedIn(await keys.get('tplink')) };
    case 'connect': {
      const which = service();
      if (which === 'tplink') {
        const { email, password, code, app } = body, text = (v: unknown, max: number) => typeof v === 'string' && v.length > 0 && v.length <= max;
        if (!text(email, 200) || !text(password, 200) || (code !== undefined && (!text(code, 20) || (app !== 'kasa' && app !== 'tapo')))) throw bad();
        return signIn(needTp(), { email, password, code, app });
      }
      const key = typeof body.key === 'string' ? body.key.trim() : '';
      if (!key || key.length > 500 || /\s/.test(key)) throw new HouseError('key', 'That does not look like a key');
      if (which === 'tuya') await checkTuya(f, key); else await alexa(f, key, '/devices');
      await keys.set(which, key);
      return { ok: true };
    }
    case 'disconnect': await keys.set(service(), null); return { ok: true };
    case 'devices': {
      const withPlugs = tp && signedIn(await keys.get('tplink'));
      if (!withPlugs) return { devices: await findDevices(f, await need('tuya')) };
      const missed: { service: Service; why: Why }[] = [];
      const miss = (which: Service) => (e: unknown): Found[] => { missed.push({ service: which, why: e instanceof HouseError ? e.why : 'down' }); return []; };
      const key = await keys.get('tuya');
      const [a, b] = await Promise.all([key ? findDevices(f, key).catch(miss('tuya')) : [], findPlugs(tp).catch(miss('tplink'))]);
      return { devices: [...a, ...b], missed };
    }
    case 'read': {
      const list = ids(body.ids, MAX_AT_ONCE), learn = ids(body.learn ?? [], MAX_AT_ONCE), theirs = list.filter(isTplink), rest = list.filter(i => !isTplink(i));
      if (!theirs.length) return { states: await readDevices(f, await need('tuya'), rest, learn) };
      // One service in trouble does not hide what the other has to say.
      const failed = (l: string[]) => (e: unknown): State[] => l.map(id => ({ id, error: e instanceof HouseError ? e.why : 'down' }));
      const [a, b] = await Promise.all([rest.length ? need('tuya').then(k => readDevices(f, k, rest, learn)).catch(failed(rest)) : [], (async () => readPlugs(needTp(), theirs, learn))().catch(failed(theirs))]);
      return { states: [...a, ...b] };
    }
    case 'set': {
      const [id] = ids([body.id], 1), v = body.values;
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw bad();
      const all = Object.entries(v);
      if (!all.length || all.length > 10 || !all.every(([k, x]) => /^\w{1,64}$/.test(k) && (typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x)) || (typeof x === 'string' && x.length <= 255)))) throw bad();
      if (isTplink(id)) await setPlug(needTp(), id, v); else await setDevice(f, await need('tuya'), id, v);
      return { ok: true };
    }
    case 'routines': return { routines: await findRoutines(f, await need('alexa')) };
    case 'routine': { const [id] = ids([body.id], 1); await runRoutine(f, await need('alexa'), id); return { ok: true }; }
    default: throw bad();
  }
};
