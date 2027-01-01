// Looks at web links for the signed-in person: does each still work, and what is the page called?
// Deploy it with "verify JWT" on, as is standard. It also asks am_i_signed_in, so a device that was signed out is refused at once.
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type', 'access-control-allow-methods': 'POST' };
const json = (code: number, data: unknown) => new Response(JSON.stringify(data), { status: code, headers: { ...cors, 'content-type': 'application/json' } });
const MAX = 15, WAIT = 8000;

type State = 'ok' | 'dead' | 'unsure';
interface Info { url: string; state: State; why: string; title?: string }

/** Only ordinary public sites: no addresses inside a network, and no unusual ports. */
export const allowed = (u: URL) =>
  (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.port &&
  u.hostname.includes('.') && !/^[\d.]+$/.test(u.hostname) && !u.hostname.startsWith('[') &&
  !/\.(local|internal|localhost|lan|home|arpa|test|invalid)\.?$/i.test(u.hostname);

const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) => s.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, dec, name) => {
  const n = hex ? parseInt(hex, 16) : dec ? +dec : 0;
  return name ? named[name.toLowerCase()] ?? all : n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
});
const tidy = (s: string | undefined) => (s ? decode(s).replace(/\s+/g, ' ').trim().slice(0, 300) || undefined : undefined);

const headOf = async (res: Response) => {
  if (!res.body || !/html/i.test(res.headers.get('content-type') ?? '')) { await res.body?.cancel(); return ''; }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = '', size = 0;
  while (size < 300_000 && !/<\/title>/i.test(text)) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    text += decoder.decode(value, { stream: true });
  }
  await reader.cancel().catch(() => {});
  return text;
};
/** Spotify and YouTube answer "fine" for songs that are gone. Their embed service tells the truth, and gives the name. */
const embedService = (u: URL) => {
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  const at = encodeURIComponent(u.href);
  if (host === 'open.spotify.com') return `https://open.spotify.com/oembed?url=${at}`;
  if (host === 'youtu.be' || (host === 'youtube.com' && /^\/(watch|shorts\/|live\/)/.test(u.pathname))) return `https://www.youtube.com/oembed?format=json&url=${at}`;
  return null;
};
const get = (url: string, signal: AbortSignal) => fetch(url, { redirect: 'manual', signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; LinkCheck/1.0)', accept: 'text/html,*/*;q=0.8', 'accept-language': 'en-GB,en;q=0.8' } });

export const look = async (url: string): Promise<Info> => {
  const say = (state: State, why: string, title?: string): Info => ({ url, state, why, ...(title && { title }) });
  let u: URL;
  try { u = new URL(url); } catch { return say('dead', 'Not a web address'); }
  if (!allowed(u)) return say('unsure', 'Not a public site, so it was not checked');
  const signal = AbortSignal.timeout(WAIT);
  try {
    const embed = embedService(u);
    if (embed) {
      const res = await fetch(embed, { signal });
      if (res.ok) return say('ok', 'Works', tidy((await res.json()).title));
      await res.body?.cancel();
      if (res.status === 404 || res.status === 400) return say('dead', 'No longer there');
      return say('unsure', 'May be private');
    }
    for (let hop = 0; hop < 8; hop++) {
      const res = await get(u.href, signal);
      const to = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (to) {
        await res.body?.cancel();
        u = new URL(to, u);
        if (!allowed(u)) return say('unsure', 'Sends you somewhere that could not be checked');
        continue;
      }
      if (res.ok) return say('ok', 'Works', tidy(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(await headOf(res))?.[1]));
      await res.body?.cancel();
      if (res.status === 404 || res.status === 410) return say('dead', 'Page not found');
      // Many sites turn away anything that is not a browser. That does not make the link dead.
      return say('unsure', res.status >= 500 ? 'The site had a problem' : 'The site would not say');
    }
    return say('unsure', 'Keeps sending you on');
  } catch (e) {
    const text = `${e} ${(e as { cause?: unknown })?.cause ?? ''}`;
    if (/dns error|failed to lookup|ENOTFOUND|name or service not known|No address associated/i.test(text)) return say('dead', 'The site no longer exists');
    return say('unsure', /timed? ?out|timeout|abort/i.test(text) ? 'Took too long to answer' : 'Could not connect');
  }
};

const signedIn = async (req: Request) => {
  const auth = req.headers.get('authorization'), key = req.headers.get('apikey');
  if (!auth || !key) return false;
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/am_i_signed_in`, { method: 'POST', body: '{}', headers: { authorization: auth, apikey: key, 'content-type': 'application/json' } });
  const answer = await res.json().catch(() => null);
  return res.ok && answer === true;
};
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  if (!(await signedIn(req))) return json(401, { error: 'Not signed in' });
  const body = await req.json().catch(() => null);
  const urls = body?.urls;
  if (!Array.isArray(urls) || !urls.length || urls.length > MAX || !urls.every(u => typeof u === 'string' && u.length < 4000)) return json(400, { error: `Send 1 to ${MAX} links` });
  return json(200, { links: await Promise.all(urls.map(look)) });
});
