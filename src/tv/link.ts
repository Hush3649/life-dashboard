/** How the television gets its records: a long random key it made itself, which reads nothing until someone approves its code. */
import { signal } from '@preact/signals';
import { showOnly, type Rec } from '../core/store';
import { fresh, readLayout, type Layout } from './layout';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined, key = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
const KEY = 'tv-key', WAITING = 4000, ON = 15_000, GIVE_UP = 30 * 60_000;
export type Link = { at: 'starting' } | { at: 'code'; code: string } | { at: 'paused' } | { at: 'on'; parts: string[]; got: number } | { at: 'trouble' };
export const link = signal<Link>({ at: 'starting' });

const call = async (name: string, body: object) => {
  const res = await fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: key!, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
};
const freshKey = () => {
  const k = [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem(KEY, k);
  return k;
};
/** How this television is arranged. Kept with it on the server, where a phone can change it too. */
export const layout = signal<Layout>(fresh());
let unsaved = 0;
/** Shown at once, and sent when he stops pressing for a moment. */
export const arrange = (l: Layout) => {
  layout.value = l;
  clearTimeout(unsaved);
  const send = async () => {
    const sent = layout.peek();
    try { await call('tv_layout', { secret, layout: sent }); if (layout.peek() === sent) unsaved = 0; } catch { if (layout.peek() === sent) unsaved = window.setTimeout(send, 15_000); }
  };
  unsaved = window.setTimeout(send, 1000);
};
let had = '';
let secret = localStorage.getItem(KEY) ?? '', stamp: number | null = null, began = Date.now(), timer = 0, turn = 0;

const ask = async () => {
  stamp = null;
  showOnly([]);
  if (Date.now() - began > GIVE_UP) { link.value = { at: 'paused' }; return null; }
  secret = freshKey();
  const code = await call('tv_ask', { secret }) as string;
  link.value = { at: 'code', code };
  return WAITING;
};
/** One look at the server. Says how long to wait before the next, or nothing to stop. */
const look = async (): Promise<number | null> => {
  if (!secret) return ask();
  const r = await call('tv_read', { secret, have: stamp }) as { state: 'gone' | 'waiting' | 'on'; stamp: number; parts: string[]; layout?: unknown; records?: Pick<Rec, 'id' | 'kind' | 'data' | 'createdAt'>[] };
  if (r.state === 'gone') { if (link.peek().at === 'on') began = Date.now(); return ask(); }
  // Reloaded while it was waiting: the old digits are not known any more.
  if (r.state === 'waiting') return link.peek().at === 'code' ? WAITING : ask();
  // What it may show was changed: what it has now is no longer the right set.
  if (!r.records && had !== r.parts.join()) { stamp = null; return 0; }
  had = r.parts.join();
  if (!unsaved) { const l = readLayout(r.layout); if (JSON.stringify(l) !== JSON.stringify(layout.peek())) layout.value = l; }
  if (r.records) showOnly(r.records.map(x => ({ ...x, updatedAt: x.createdAt, deletedAt: null })));
  stamp = r.stamp;
  link.value = { at: 'on', parts: r.parts, got: Date.now() };
  return ON;
};
const beat = async () => {
  clearTimeout(timer);
  const me = ++turn;
  let next: number | null;
  try { next = await look(); } catch {
    // Keep showing what is there. Only a television with nothing to show says that it cannot connect.
    if (link.peek().at === 'starting') link.value = { at: 'trouble' };
    next = 15_000;
  }
  if (next !== null && me === turn) timer = window.setTimeout(beat, next);
};
/** Starts, or starts again after it gave up waiting. */
export const connect = () => { began = Date.now(); link.value = { at: 'starting' }; void beat(); };
export const wake = () => { if (link.peek().at !== 'paused') void beat(); };
