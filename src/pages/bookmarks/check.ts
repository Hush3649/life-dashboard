/**
 * A web page may not look at other sites itself, so the server function supabase/functions/link-info does it:
 * it says whether each link still works, and what the page is called.
 */
import { session, syncAvailable } from '../../core/sync';
import { patchMany, type Rec } from '../../core/store';
import type { Bookmark, LinkState } from './data';

export interface LinkInfo { url: string; state: LinkState; why: string; title?: string }
export const canCheck = () => syncAvailable && !!session.value;
const SIZE = 15;
const ask = async (urls: string[]): Promise<LinkInfo[]> => {
  const s = session.peek();
  if (!syncAvailable || !s) throw new Error('Sign in to check links.');
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/link-info`, {
    method: 'POST', body: JSON.stringify({ urls }),
    headers: { 'content-type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_KEY as string, authorization: `Bearer ${s.access_token}` },
  });
  if (!res.ok) throw new Error('The link checker is not answering. Try again in a while.');
  return (await res.json()).links;
};
/** Titles are a nicety, so this gives nothing when signed out, offline or refused. */
export const linkInfo = async (urls: string[]): Promise<LinkInfo[]> => (canCheck() ? ask(urls).catch(() => []) : []);

/** Checks a few at a time and saves as it goes. `said` is told how many are done and can stop it by returning false. */
export const checkLinks = async (rows: readonly Rec<Bookmark>[], said: (done: number) => boolean) => {
  let dead = 0, unsure = 0, done = 0;
  for (let i = 0; i < rows.length; i += SIZE) {
    const part = rows.slice(i, i + SIZE);
    const got = new Map((await ask([...new Set(part.map(r => r.data.url))])).map(l => [l.url, l]));
    patchMany(part.flatMap(r => {
      const l = got.get(r.data.url);
      if (!l) return [];
      if (l.state === 'dead') dead++;
      if (l.state === 'unsure') unsure++;
      return [{ id: r.id, data: { check: { at: Date.now(), state: l.state, why: l.why } } }];
    }));
    done += part.length;
    if (!said(done)) break;
  }
  return { dead, unsure, done };
};
