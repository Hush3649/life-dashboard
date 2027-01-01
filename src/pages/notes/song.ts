/** Spotify and YouTube links, turned into players. Only ids are kept, so nothing typed ever reaches an iframe address. */
export interface Song { service: 'spotify' | 'youtube'; type: string; id: string; start?: number; title?: string }

const seconds = (t: string | null) => {
  if (!t) return undefined;
  if (/^\d+$/.test(t)) return +t || undefined;
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  return m ? (+(m[1] ?? 0) * 3600 + +(m[2] ?? 0) * 60 + +(m[3] ?? 0)) || undefined : undefined;
};
const SPOTIFY = /^(?:intl-[a-z-]+\/)?(?:embed\/)?(track|album|playlist|artist|episode|show)\/([A-Za-z0-9]{22})(?:\/|$)/i;
const TUBE_ID = /^[\w-]{11}$/;

/** Takes a share link, a Spotify URI or a pasted embed code. Null when there is no song in it. */
export const parseSong = (text: string): Song | null => {
  const uri = /spotify:(track|album|playlist|artist|episode|show):([A-Za-z0-9]{22})/.exec(text);
  if (uri) return { service: 'spotify', type: uri[1], id: uri[2] };
  const found = /(?:https?:\/\/)?(?:[\w-]+\.)*(?:spotify\.com|youtube\.com|youtube-nocookie\.com|youtu\.be)\/[^\s"'<>]*/i.exec(text)?.[0];
  if (!found) return null;
  let u: URL;
  try { u = new URL(/^https?:/i.test(found) ? found : `https://${found}`); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  const path = u.pathname.slice(1);
  if (host === 'open.spotify.com') {
    const m = SPOTIFY.exec(path);
    return m ? { service: 'spotify', type: m[1].toLowerCase(), id: m[2] } : null;
  }
  const id = host === 'youtu.be' ? path.split('/')[0]
    : host === 'youtube.com' || host === 'youtube-nocookie.com' ? (path === 'watch' ? u.searchParams.get('v') : /^(?:shorts|live|embed|v)\/([^/]+)/.exec(path)?.[1]) : null;
  if (!id || !TUBE_ID.test(id)) return null;
  const start = seconds(u.searchParams.get('t') ?? u.searchParams.get('start'));
  return { service: 'youtube', type: 'video', id, ...(start ? { start } : {}) };
};
export const isShortSpotify = (text: string) => /spotify\.link\/|spotify\.app\.link\//i.test(text);
export const songUrl = (s: Song) => (s.service === 'spotify' ? `https://open.spotify.com/${s.type}/${s.id}` : `https://www.youtube.com/watch?v=${s.id}${s.start ? `&t=${s.start}` : ''}`);
export const embedUrl = (s: Song) => (s.service === 'spotify' ? `https://open.spotify.com/embed/${s.type}/${s.id}` : `https://www.youtube-nocookie.com/embed/${s.id}${s.start ? `?start=${s.start}` : ''}`);
export const songName = (s: Song) => s.title || (s.service === 'spotify' ? `Spotify ${s.type}` : 'YouTube video');
