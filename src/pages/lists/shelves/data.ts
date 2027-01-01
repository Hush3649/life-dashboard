/** Books, films and music: what is owned, what is waiting, what is finished and how good it was. One record for each title. */
import { batch } from '@preact/signals';
import { collection, put, type Rec } from '../../../core/store';
import { isDay, today, type Day } from '../../../core/dates';
import { emit } from '../../../core/bus';

export type Shelf = 'book' | 'film' | 'music';
export type Status = 'none' | 'want' | 'now' | 'done';
export interface Media {
  type: Shelf;
  title: string;
  /** Author, director or artist. */
  by: string;
  year: number | null;
  /** Web address of a cover, or null. */
  cover: string | null;
  /** The person's own picture, a file id. It goes before the cover. */
  picture: string | null;
  /** Copies owned, such as Vinyl and CD. Empty means not owned. */
  formats: string[];
  status: Status;
  /** 1 to 5, halves allowed. */
  rating: number | null;
  finished: Day | null;
  notes: string;
  /** Where it was found, such as `ol:/works/OL1W`. The same title found twice has the same one. */
  ref: string | null;
}
export const media = collection<Media>('media');
export const shelfOf = (type: Shelf) => media.all.filter(r => r.data.type === type);

interface Words { name: string; one: string; icon: string; by: string; formats: string[]; status: Partial<Record<Status, string>>; verb: string; find: string }
export const WORDS: Record<Shelf, Words> = {
  book: { name: 'Books', one: 'book', icon: 'book-open', by: 'Author', formats: ['Paperback', 'Hardback', 'E-book', 'Audiobook'], status: { want: 'To read', now: 'Reading', done: 'Read' }, verb: 'read', find: 'Title, author or ISBN' },
  film: { name: 'Films and TV', one: 'film', icon: 'tv', by: 'Director', formats: ['4K', 'Blu-ray', 'DVD', 'VHS', 'Digital'], status: { want: 'To watch', now: 'Watching', done: 'Watched' }, verb: 'watched', find: 'Name of a film or series' },
  music: { name: 'Music', one: 'album', icon: 'music', by: 'Artist', formats: ['CD', 'Vinyl', 'Cassette', 'Digital'], status: { want: 'To hear', done: 'Heard' }, verb: 'heard', find: 'Album, artist or barcode number' },
};
export const SHELVES = Object.keys(WORDS) as Shelf[];
/** The usual formats, then any others the person has made up. */
export const formatsFor = (type: Shelf) => [...new Set([...WORDS[type].formats, ...shelfOf(type).flatMap(r => r.data.formats)])];

/** How a shelf is shown, kept so that every device shows it the same way. */
export interface Look { view: 'covers' | 'rows'; sort: Sort; home: boolean }
export type Sort = 'new' | 'title' | 'by' | 'rating' | 'year' | 'finished';
export const shelfLooks = collection<Look>('media-shelf');
export const lookOf = (type: Shelf): Look => ({ view: 'covers', sort: 'new', home: false, ...shelfLooks.all.find(r => r.id === `shelf:${type}`)?.data });
export const setLook = (type: Shelf, c: Partial<Look>) => { put('media-shelf', `shelf:${type}`, { ...lookOf(type), ...c }); };

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and').replace(/^(the|a|an)\s+/, '').replace(/[^\p{L}\p{N}]+/gu, '');
/** The same thing, allowing for a missing author or a year that is one out. */
export const sameWork = (a: Pick<Media, 'title' | 'by' | 'year' | 'ref'>, b: Pick<Media, 'title' | 'by' | 'year' | 'ref'>) => {
  if (a.ref && a.ref === b.ref) return true;
  if (plain(a.title) !== plain(b.title) || !plain(a.title)) return false;
  const x = plain(a.by), y = plain(b.by);
  if (x && y) return x.includes(y) || y.includes(x);
  return !a.year || !b.year || Math.abs(a.year - b.year) <= 1;
};
export const blank = (type: Shelf): Media => ({ type, title: '', by: '', year: null, cover: null, picture: null, formats: [], status: 'none', rating: null, finished: null, notes: '', ref: null });

/** Everything that should change together with the status. */
export const statusChange = (d: Media, status: Status): Partial<Media> => ({ status, finished: status === 'done' ? d.finished ?? (d.status === 'done' ? null : today.peek()) : null });
export const setStatus = (r: Rec<Media>, status: Status) => {
  media.patch(r.id, statusChange(r.data, status));
  if (status === 'done' && r.data.status !== 'done') emit('activity', { type: `media.${r.data.type}`, label: r.data.title });
};
const ORDER: Status[] = ['none', 'want', 'now', 'done'];
/**
 * Adds something, or adds what is new about it to the copy already there: another format, a rating, a cover.
 * Nothing already written is replaced.
 */
export const addMedia = (type: Shelf, m: Partial<Media> & { title: string }): { id: string; isNew: boolean; changed: boolean } => {
  const d: Media = { ...blank(type), ...m, title: m.title.trim() };
  const old = shelfOf(type).find(r => sameWork(r.data, d));
  if (!old) {
    const id = media.add(d).id;
    emit('activity', { type: 'media.added', label: d.title });
    return { id, isNew: true, changed: true };
  }
  const o = old.data, c: Partial<Media> = {};
  if (d.formats.some(f => !o.formats.includes(f))) c.formats = [...new Set([...o.formats, ...d.formats])];
  if (ORDER.indexOf(d.status) > ORDER.indexOf(o.status)) { c.status = d.status; c.finished = d.finished; }
  for (const k of ['by', 'year', 'cover', 'rating', 'notes', 'ref', 'finished'] as const) if (!o[k] && d[k] && (k !== 'finished' || (c.status ?? o.status) === 'done')) (c as Record<string, unknown>)[k] = d[k];
  const changed = Object.keys(c).length > 0;
  if (changed) media.patch(old.id, c);
  return { id: old.id, isNew: false, changed };
};
export const addMany = (type: Shelf, list: (Partial<Media> & { title: string })[]) => batch(() => {
  const ids: string[] = [];
  let joined = 0;
  for (const m of list) { const r = addMedia(type, m); if (r.isNew) ids.push(r.id); else joined++; }
  return { ids, joined };
});

export type Filter = 'all' | 'own' | Exclude<Status, 'none'>;
export const passes = (d: Media, f: Filter) => f === 'all' || (f === 'own' ? d.formats.length > 0 : d.status === f);
const key = (s: string) => s.replace(/^(the|a|an)\s+/i, '');
export const sorters: Record<Sort, (a: Rec<Media>, b: Rec<Media>) => number> = {
  new: (a, b) => b.createdAt - a.createdAt,
  title: (a, b) => key(a.data.title).localeCompare(key(b.data.title)),
  by: (a, b) => (a.data.by || '\uffff').localeCompare(b.data.by || '\uffff') || (a.data.year ?? 0) - (b.data.year ?? 0),
  rating: (a, b) => (b.data.rating ?? 0) - (a.data.rating ?? 0) || b.createdAt - a.createdAt,
  year: (a, b) => (b.data.year ?? 0) - (a.data.year ?? 0),
  finished: (a, b) => (b.data.finished ?? '').localeCompare(a.data.finished ?? ''),
};
/** Finished in each month of a year, January first. */
export const byMonth = (list: readonly Rec<Media>[], year: string) => {
  const out = Array<number>(12).fill(0);
  for (const { data: d } of list) if (d.status === 'done' && d.finished && isDay(d.finished) && d.finished.startsWith(year)) out[+d.finished.slice(5, 7) - 1]++;
  return out;
};
