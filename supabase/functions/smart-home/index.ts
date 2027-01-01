// The private link between the dashboard and the house. The keys stay here: the page can hand one over, never read it back.
// Deploy it with "verify JWT" on. It also asks am_i_signed_in, so a device that was signed out is refused at once.
import { answer, HouseError, type Keys } from './house.ts';
import { CA } from './tplink-ca.ts';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type', 'access-control-allow-methods': 'POST' };
const json = (code: number, data: unknown) => new Response(JSON.stringify(data), { status: code, headers: { ...cors, 'content-type': 'application/json' } });
const url = Deno.env.get('SUPABASE_URL');

const rpc = async (name: string, args: unknown, headers: Record<string, string>) => {
  const res = await fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(args), headers: { ...headers, 'content-type': 'application/json' } });
  const text = await res.text();
  if (!res.ok) throw new Error(`${name} answered ${res.status}`);
  return text ? JSON.parse(text) : null;
};
const serverKey = (): Record<string, string> => {
  const old = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (old) return { apikey: old, ...(old.startsWith('ey') && { authorization: `Bearer ${old}` }) };
  return { apikey: JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? '' };
};
/** Who is asking, once the database has confirmed their sign-in is real and still live. */
const ownerOf = async (req: Request): Promise<string | null> => {
  const authorization = req.headers.get('authorization'), apikey = req.headers.get('apikey');
  if (!authorization || !apikey) return null;
  try {
    if ((await rpc('am_i_signed_in', {}, { authorization, apikey })) !== true) return null;
    const part = authorization.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part)).sub ?? null;
  } catch { return null; }
};

/**
 * TP-Link signs its own certificates, so its roots are trusted here, for its addresses only.
 * The app keys are a saved key called tplink-apps. Without them, or if anything here is wrong, this part is off and Smart Life carries on.
 */
type Plugs = NonNullable<Parameters<typeof answer>[3]>;
let plugs: Plugs | undefined;
const plugsFor = async (owner: string): Promise<Plugs | undefined> => {
  if (plugs) return plugs;
  try {
    const apps = await rpc('get_connection_key', { owner, which: 'tplink-apps' }, serverKey());
    if (!apps) return undefined;
    const client = Deno.createHttpClient({ caCerts: CA });
    plugs = { apps: JSON.parse(apps), fetch: ((u: string, i: RequestInit) => fetch(u, { ...i, client } as RequestInit)) as typeof fetch };
  } catch { console.error('TP-Link is not set up properly'); }
  return plugs;
};

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { why: 'no', message: 'POST only' });
  const owner = await ownerOf(req);
  if (!owner) return json(401, { why: 'signed-out', message: 'Not signed in' });
  const keys: Keys = {
    get: which => rpc('get_connection_key', { owner, which }, serverKey()),
    set: async (which, value) => { await rpc('set_connection_key', { owner, which, value }, serverKey()); },
  };
  try {
    return json(200, await answer(await req.json().catch(() => null), keys, fetch, await plugsFor(owner)));
  } catch (e) {
    if (e instanceof HouseError) return json(200, { why: e.why, message: e.message });
    console.error(e instanceof Error ? e.message : 'Unknown problem');
    return json(500, { why: 'down', message: 'The server had a problem' });
  }
});
