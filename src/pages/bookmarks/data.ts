import { batch } from '@preact/signals';
import { collection, patchMany, type Rec } from '../../core/store';
import { emit } from '../../core/bus';
import { safeUrl } from '../../core/ui';
import type { Found } from './transfer';

export type LinkState = 'ok' | 'dead' | 'unsure';
export interface Bookmark {
  url: string;
  title: string;
  notes: string;
  /** A bookmark-folder id, or null. */
  folder: string | null;
  tags: string[];
  favourite: boolean;
  /** Waiting to be read. */
  later: boolean;
  /** When it joined the read later list, or was read. */
  laterAt?: number;
  readAt?: number;
  check?: { at: number; state: LinkState; why: string };
}
export interface Folder { name: string }
export const bookmarks = collection<Bookmark>('bookmark');
export const folders = collection<Folder>('bookmark-folder');
export const sortedFolders = () => [...folders.all].sort((a, b) => a.data.name.localeCompare(b.data.name));

export const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
/** Typed text that is meant as an address: "monzo.com" is, "milk" is not. */
export const asLink = (text: string): string | null => {
  const t = text.trim();
  if (!t || /\s/.test(t)) return null;
  const u = safeUrl(t);
  return u && (/^https?:\/\//i.test(t) || hostOf(u).includes('.')) ? u : null;
};
/** The same page written two ways gives the same key: http or https, www, trailing slash, trackers. */
export const sameKey = (url: string) => {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$|igsh$|si$)/.test(k)) u.searchParams.delete(k);
    u.searchParams.sort();
    return `${u.hostname.replace(/^www\./, '')}${u.port ? `:${u.port}` : ''}${u.pathname.replace(/\/+$/, '')}${u.search}${/^#[!/]/.test(u.hash) ? u.hash : ''}`;
  } catch { return url; }
};
export const findSame = (url: string, except?: string) => { const k = sameKey(url); return bookmarks.all.find(r => r.id !== except && sameKey(r.data.url) === k); };
export const parseTags = (s: string) => [...new Map(s.split(',').map(t => t.trim().replace(/^#/, '')).filter(Boolean).map(t => [t.toLowerCase(), t])).values()];
/** Renames a tag on every bookmark that has it, joining it to one of that name if there is one. An empty name takes it off them. Returns the way back. */
export const changeTag = (from: string, to: string) => {
  const has = bookmarks.all.filter(r => r.data.tags.includes(from)), put = (tags: (r: Rec<Bookmark>) => string[]) => patchMany(has.map(r => ({ id: r.id, data: { tags: tags(r) } })));
  const same = allTags().find(([t]) => t !== from && t.toLowerCase() === to.toLowerCase())?.[0] ?? to;
  put(r => parseTags(r.data.tags.map(t => (t === from ? same : t)).join(',')));
  return { to: same, undo: () => put(r => r.data.tags) };
};
export const allTags = () => {
  const n = new Map<string, number>();
  for (const r of bookmarks.all) for (const t of r.data.tags) n.set(t, (n.get(t) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};
export const addBookmark = (url: string, more: Partial<Bookmark> = {}) => {
  const r = bookmarks.add({ url, title: hostOf(url), notes: '', folder: null, tags: [], favourite: false, later: false, ...(more.later && { laterAt: Date.now() }), ...more });
  emit('activity', { type: 'bookmark.saved' });
  return r;
};
export const folderNamed = (name: string) => (folders.all.find(f => f.data.name.toLowerCase() === name.trim().toLowerCase()) ?? folders.add({ name: name.trim() })).id;
export const setLater = (r: Rec<Bookmark>, later: boolean) => {
  bookmarks.patch(r.id, later ? { later, laterAt: Date.now() } : { later, readAt: Date.now() });
  if (!later) emit('activity', { type: 'bookmark.read', label: r.data.title });
};
/** Adds what is not already saved. Returns the new ids and how many were duplicates. */
export const importFound = (list: Found[]) => batch(() => {
  const seen = new Set(bookmarks.all.map(r => sameKey(r.data.url)));
  const ids: string[] = [];
  let same = 0;
  const made = new Set(folders.all.map(f => f.id));
  const folderIds: string[] = [];
  for (const f of list) {
    const k = sameKey(f.url);
    if (seen.has(k)) { same++; continue; }
    seen.add(k);
    const folder = f.folder ? folderNamed(f.folder) : null;
    if (folder && !made.has(folder)) { made.add(folder); folderIds.push(folder); }
    ids.push(bookmarks.add({ url: f.url, title: f.title || hostOf(f.url), notes: f.notes, folder, tags: f.tags, favourite: f.favourite, later: f.later, ...(f.later && { laterAt: Date.now() }) }).id);
  }
  return { ids, folderIds, same };
});
