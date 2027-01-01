/**
 * Talks to TP-Link's own cloud, for Kasa and Tapo plugs. TP-Link does not offer this to the public: it is the way its phone apps
 * do it, so it may stop working. Written from the behaviour described at https://github.com/piekstra/tplink-cloud-api.
 * The password is used once to sign in and is never kept. What is kept is the sign-in TP-Link gives back.
 * Only plugs, strips and switches are ever listed. Cameras, doorbells and anything else on the account are left out here, on the server.
 */
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { each, HouseError, type Control, type Found, type State, type Value } from './house.ts';

type App = 'kasa' | 'tapo';
const APPS: App[] = ['kasa', 'tapo'];
/** How each app signs its requests: an id and a secret. Kept in the server's TPLINK_APPS setting, not in the code. */
export type AppKeys = Record<App, [id: string, secret: string]>;
export interface Tplink { fetch: typeof fetch; apps: AppKeys; load(): Promise<string | null>; save(v: string): Promise<void> }
interface Side { host: string; token: string; refresh: string }
/** `at`: the address that looks after a device, where it differs from the account's own. */
interface Session { term: string; kasa?: Side; tapo?: Side; at?: Record<string, string> }
interface Said { code: number; result: any }

const START: Record<App, string> = { kasa: 'https://n-wap.tplinkcloud.com', tapo: 'https://n-wap.i.tplinkcloud.com' };
const NAME: Record<App, string> = { kasa: 'Kasa_Android_Mix', tapo: 'TP-Link_Tapo_Android' };
const VERSION = '3.4.451', WAIT = 12_000;
const NEEDS_CODE = -20677, OLD_TOKEN = -20651, OFFLINE = -20571, WRONG = [-20600, -20601, -20675];
const PLUGS = /^(IOT\.SMARTPLUGSWITCH|IOT\.RANGEEXTENDER\.SMARTPLUG|SMART\.(KASA|TAPO)(PLUG|SWITCH))$/;

/** The sign-in is only ever sent to TP-Link, whatever address an answer may name. */
const ours = (u: unknown): string | null => { try { const x = new URL(String(u)); return x.protocol === 'https:' && x.hostname.endsWith('.tplinkcloud.com') ? x.origin : null; } catch { return null; } };
export const isTplink = (id: string) => /^tp-[kt]:/.test(id);
const appOf = (id: string): App => (id.startsWith('tp-t:') ? 'tapo' : 'kasa');
const bare = (id: string) => id.slice(5);
/** Tapo sends names encoded; Kasa sends them plain. */
const nameOf = (v: unknown): string => {
  const s = String(v ?? '').trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(s) || s.length % 4) return s;
  try {
    const t = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));
    return /^[^\p{Cc}]+$/u.test(t) ? t.trim() : s;
  } catch { return s; }
};

const post = async (tp: Tplink, app: App, term: string, base: string, path: string, body: unknown, token?: string): Promise<Said> => {
  const text = JSON.stringify(body), once = randomUUID(), stamp = '9999999999', [id, secret] = tp.apps[app];
  const md5 = createHash('md5').update(text).digest('base64');
  const signed = createHmac('sha1', secret).update(`${md5}\n${stamp}\n${once}\n${path}`).digest('hex');
  const q = new URLSearchParams({ appName: NAME[app], appVer: VERSION, netType: 'wifi', termID: term, ospf: 'Android 14', brand: 'TPLINK', locale: 'en_US', model: 'Dashboard', termName: 'Life dashboard', termMeta: 'Dashboard', ...(token && { token }) });
  let res: Response;
  // The address holds the token, so nothing about a failure is passed on or logged.
  try {
    res = await tp.fetch(`${base}${path}?${q}`, {
      method: 'POST', body: text, redirect: 'error', signal: AbortSignal.timeout(WAIT),
      headers: { 'content-type': 'application/json;charset=UTF-8', 'content-md5': md5, 'x-authorization': `Timestamp=${stamp}, Nonce=${once}, AccessKey=${id}, Signature=${signed}` },
    });
  } catch { throw new HouseError('down', 'TP-Link did not answer'); }
  if (res.status === 429) throw new HouseError('busy', 'TP-Link was asked too often');
  const data = await res.json().catch(() => null);
  if (!res.ok || typeof data?.error_code !== 'number') throw new HouseError('down', 'TP-Link did not answer properly');
  return { code: data.error_code, result: data.result };
};

const read = (v: string | null): Session | null => { try { const s = JSON.parse(v ?? ''); return s?.term ? s : null; } catch { return null; } };
export const signedIn = (v: string | null) => { const s = read(v); return !!(s?.kasa || s?.tapo); };

export interface SignIn { email: string; password: string; code?: string; app?: App }
/** Signs in to both apps' services, since a plug lives in one or the other. Each may ask for an emailed code of its own. */
export const signIn = async (tp: Tplink, { email, password, code, app }: SignIn): Promise<{ ok: true } | { need: 'code'; app: App }> => {
  const s: Session = (code && read(await tp.load())) || { term: randomUUID() };
  for (const which of code && app === 'tapo' ? (['tapo'] as App[]) : APPS) {
    const type = NAME[which], answering = code && which === app;
    try {
      const where = await post(tp, which, s.term, START[which], '/api/v2/account/getAccountStatusAndUrl', { appType: type, cloudUserName: email });
      const host = (where.code === 0 && ours(where.result?.appServerUrl)) || START[which];
      const r = answering
        ? await post(tp, which, s.term, host, '/api/v2/account/checkMFACodeAndLogin', { appType: type, cloudPassword: password, cloudUserName: email, code, terminalUUID: s.term })
        : await post(tp, which, s.term, host, '/api/v2/account/login', { appType: type, appVersion: VERSION, cloudPassword: password, cloudUserName: email, platform: 'Android', refreshTokenNeeded: true, supportBindAccount: false, terminalUUID: s.term, terminalName: 'Life dashboard', terminalMeta: 'Dashboard' });
      if (r.code === NEEDS_CODE && !answering) { await tp.save(JSON.stringify(s)); return { need: 'code', app: which }; }
      if (r.code === 0 && r.result?.token) s[which] = { host, token: String(r.result.token), refresh: String(r.result.refreshToken ?? '') };
      else if (answering) throw new HouseError('key', 'TP-Link did not accept that code');
      else if (WRONG.includes(r.code)) throw new HouseError('key', 'TP-Link did not accept that email and password');
      else throw new HouseError('no', `TP-Link refused the sign-in (${r.code})`);
    } catch (e) {
      // Someone who only uses the Kasa app may have no Tapo side at all. Stop at the first refusal otherwise, so a typing slip never counts twice.
      if (which === 'kasa' || !s.kasa || answering) throw e;
    }
  }
  await tp.save(JSON.stringify(s));
  return { ok: true };
};

/** One visit: the saved sign-in, renewed at most once when it has run out. */
const visit = async (tp: Tplink) => {
  const first = read(await tp.load());
  if (!first?.kasa && !first?.tapo) throw new HouseError('not-connected', 'Not connected yet');
  let s: Session = first;
  const renewing: Partial<Record<App, Promise<void>>> = {};
  const renew = async (app: App, used: string) => {
    const old = s[app]!;
    if (old.token !== used) return;
    const r = await post(tp, app, s.term, old.host, '/api/v2/account/refreshToken', { appType: NAME[app], refreshToken: old.refresh, terminalUUID: s.term });
    const now = read(await tp.load());
    if (r.code === 0 && r.result?.token) {
      s = { ...(now ?? s), [app]: { ...old, token: String(r.result.token), refresh: String(r.result.refreshToken || old.refresh) } };
      await tp.save(JSON.stringify(s));
    } else if (now?.[app] && now[app]!.token !== used) s = now; // Another visit renewed it first.
    else throw new HouseError('key', 'TP-Link has signed the dashboard out');
  };
  const send = async (app: App, base: string | undefined, path: string, body: unknown): Promise<Said> => {
    for (let again = false; ; again = true) {
      const side = s[app];
      if (!side) throw new HouseError('gone', 'No such device');
      const r = await post(tp, app, s.term, base ?? side.host, path, body, side.token);
      if (r.code !== OLD_TOKEN) return r;
      if (again) throw new HouseError('key', 'TP-Link has signed the dashboard out');
      await (renewing[app] ??= renew(app, side.token).finally(() => { delete renewing[app]; }));
    }
  };
  /** Passes an order on to the plug itself. Null when the plug cannot be reached. */
  const tell = async (id: string, order: unknown): Promise<any> => {
    const app = appOf(id), deviceId = bare(id), requestData = JSON.stringify(order), base = ours(s.at?.[id]) ?? undefined;
    const r = app === 'tapo' ? await send(app, base, '/api/v2/common/passthrough', { deviceId, requestData }) : await send(app, base, '/', { method: 'passthrough', params: { deviceId, requestData } });
    if (r.code === OFFLINE) return null;
    if (r.code !== 0) throw new HouseError('no', `TP-Link refused that (${r.code})`);
    const d = r.result?.responseData;
    try { return typeof d === 'string' ? JSON.parse(d) : d; } catch { throw new HouseError('no', 'The plug gave no clear answer'); }
  };
  const remember = async (at: Record<string, string>) => {
    if (JSON.stringify(at) === JSON.stringify(s.at ?? {})) return;
    s = { ...(read(await tp.load()) ?? s), at };
    await tp.save(JSON.stringify(s));
  };
  return { has: (a: App) => !!s[a], host: (a: App) => s[a]?.host, send, tell, remember };
};

export const findPlugs = async (tp: Tplink): Promise<Found[]> => {
  const v = await visit(tp), out = new Map<string, Found>(), at: Record<string, string> = {};
  for (const app of APPS) {
    if (!v.has(app)) continue;
    const r = await v.send(app, undefined, '/', { method: 'getDeviceList' });
    if (r.code !== 0) throw new HouseError('no', `TP-Link refused that (${r.code})`);
    for (const d of r.result?.deviceList ?? []) {
      const own = String(d?.deviceId ?? '');
      if (!/^[\w-]{1,64}$/.test(own) || out.has(own) || !PLUGS.test(String(d.deviceType))) continue;
      const id = `tp-${app[0]}:${own}`, base = ours(d.appServerUrl);
      if (base && base !== v.host(app)) at[id] = base;
      out.set(own, { id, name: nameOf(d.alias) || String(d.deviceName || 'Plug'), category: 'cz', type: `TP-Link ${String(d.deviceModel ?? '').split('(')[0]}`.trim(), online: d.status === 1, room: '', home: '' });
    }
  }
  await v.remember(at);
  return [...out.values()];
};

const LOOK = { system: { get_sysinfo: null } };
const on = (x: unknown) => x === 1 || x === true;
export const readPlugs = async (tp: Tplink, ids: readonly string[], learn: readonly string[]): Promise<State[]> => {
  const v = await visit(tp);
  let stop: HouseError | null = null;
  return each(ids, async (id): Promise<State> => {
    if (stop) return { id, error: stop.why };
    try {
      const said = await v.tell(id, LOOK);
      if (!said) return { id, online: false, values: {} };
      const info = said.system?.get_sysinfo;
      if (!info) return { id, error: 'no' };
      const many: any[] = Array.isArray(info.children) ? info.children : [];
      const states: unknown[] = many.length ? many.map(c => c?.state) : info.relay_state === undefined ? [] : [info.relay_state];
      const s: State = { id, online: true, values: Object.fromEntries(states.map((x, i) => [`switch_${i + 1}`, on(x)])) };
      if (learn.includes(id)) s.controls = states.map((_, i): Control => ({ code: `switch_${i + 1}`, name: many.length ? nameOf(many[i]?.alias) || `Socket ${i + 1}` : 'Switch', type: 'bool', write: true }));
      return s;
    } catch (e) {
      const err = e instanceof HouseError ? e : new HouseError('down', '');
      if (err.why === 'key' || err.why === 'busy') stop = err;
      return { id, error: err.why };
    }
  });
};

export const setPlug = async (tp: Tplink, id: string, values: Record<string, Value>) => {
  const v = await visit(tp), wanted = Object.entries(values).map(([k, x]) => [Number(/^switch_(\d{1,2})$/.exec(k)?.[1]) - 1, x] as const);
  if (!wanted.every(([i, x]) => i >= 0 && typeof x === 'boolean')) throw new HouseError('no', 'That request did not make sense');
  const info = (await v.tell(id, LOOK))?.system?.get_sysinfo;
  if (!info) throw new HouseError('no', 'That plug cannot be reached');
  const many: any[] = Array.isArray(info.children) ? info.children : [];
  for (const [i, x] of wanted) {
    const child = many[i]?.id;
    if (many.length ? !child : i > 0) throw new HouseError('no', 'There is no such socket');
    const r = await v.tell(id, { system: { set_relay_state: { state: x ? 1 : 0 } }, ...(child && { context: { child_ids: [String(child)] } }) });
    if (r?.system?.set_relay_state?.err_code !== 0) throw new HouseError('no', 'The plug did not follow');
  }
};
