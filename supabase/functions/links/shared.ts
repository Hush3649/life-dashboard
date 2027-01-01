/** What the three links share. Nothing here or beside it touches the network except through `call`, so the tests can stand in for it. */
export type Json = any;
export interface Row { id: string; kind?: string; first?: Json; data?: Json; gone?: boolean; mirror?: boolean }
export interface Ctx {
  /** Keys and tokens. Save with keep() as soon as they change. */
  secret: Json;
  /** Everything else worth remembering between runs. */
  state: Json;
  keep: () => Promise<void>;
  write: (rows: Row[]) => Promise<number>;
  read: (kinds: string[]) => Promise<{ id: string; kind: string; data: Json }[]>;
  /** When to stop and leave the rest for the next run. */
  until: number;
  now: () => number;
}
/** The person has to sign in or make a new key. The message is shown to them. */
export class SignIn extends Error {}
export class Refused extends Error {
  constructor(public status: number, public host: string, public why: string) { super(`${host} answered ${status}`); }
}
export const call = async (url: string, init: RequestInit = {}): Promise<Json> => {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(25_000) });
  const text = await res.text();
  if (!res.ok) throw new Refused(res.status, new URL(url).hostname, text.slice(0, 300));
  if (!text) return null;
  try { return JSON.parse(text); } catch { return text; }
};
export const bearer = (token: string) => ({ authorization: `Bearer ${token}`, accept: 'application/json' });
export const form = (o: Record<string, string>): RequestInit => ({ method: 'POST', body: new URLSearchParams(o), headers: { 'content-type': 'application/x-www-form-urlencoded' } });

/** James lives in the UK, and the server does not. */
export const ZONE = 'Europe/London';
const parts = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const local = (ms: number): { day: string; time: string } => {
  const p = Object.fromEntries(parts.formatToParts(ms).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
};
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const hash = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
/** Writes in parts, so one call never grows too big. */
export const writeAll = async (ctx: Ctx, rows: Row[]) => { let n = 0; for (let i = 0; i < rows.length; i += 300) n += await ctx.write(rows.slice(i, i + 300)); return n; };
