/** Whole collections at once: files from Goodreads and Letterboxd, any spreadsheet with a title column, or plain lines. */
import { parseCsv } from '../../finance/csv';
import { toCsv } from '../../../core/download';
import { isDay } from '../../../core/dates';
import { splitLines } from '../data';
import { WORDS, type Media, type Shelf, type Status } from './data';

export type Brought = Partial<Media> & { title: string };
const num = (s?: string) => { const n = parseFloat(s ?? ''); return Number.isFinite(n) ? n : null; };
const day = (s?: string) => { const d = (s ?? '').trim().replaceAll('/', '-').slice(0, 10); return isDay(d) ? d : null; };
const statusIn = (s: string): Status | undefined => {
  const t = s.toLowerCase();
  return /^(to[- ]|want|wish|watchlist)/.test(t) ? 'want' : /^(currently|reading|watching|now)/.test(t) ? 'now' : /^(read|watched|heard|listened|done|finished|seen)/.test(t) ? 'done' : undefined;
};
/** "Dune by Frank Herbert", "Portishead - Dummy", "Alien (1979)". */
const fromLine = (type: Shelf, line: string): Brought => {
  const y = /\s*\((\d{4})\)\s*$/.exec(line);
  const text = y ? line.slice(0, y.index).trim() : line;
  const year = y ? +y[1] : null;
  const dash = / [-–—] /.exec(text);
  if (type === 'music' && dash) return { by: text.slice(0, dash.index).trim(), title: text.slice(dash.index + 3).trim(), year };
  const by = type === 'film' ? -1 : text.toLowerCase().lastIndexOf(' by ');
  if (by > 0) return { title: text.slice(0, by).trim(), by: text.slice(by + 4).trim(), year };
  if (type === 'book' && dash) return { title: text.slice(0, dash.index).trim(), by: text.slice(dash.index + 3).trim(), year };
  return { title: text, year };
};
export const readCollection = (type: Shelf, text: string): Brought[] => {
  const rows = parseCsv(text.replace(/^\uFEFF/, ''));
  const head = (rows[0] ?? []).map(h => h.trim().toLowerCase());
  const at = (...names: string[]) => names.map(n => head.indexOf(n)).find(i => i >= 0) ?? -1;
  const title = at('title', 'name', 'album', 'film');
  if (title < 0 || head.length < 2) return splitLines(text).map(l => ({ ...fromLine(type, l.text), ...(l.done && { status: 'done' as const }) }));
  const col = { by: at('author', 'artist', 'director', 'directors', 'by'), year: at('original publication year', 'year', 'year published', 'released'), rating: at('my rating', 'rating', 'your rating'), status: at('exclusive shelf', 'status', 'shelf'), done: at('date read', 'watched date', 'finished'), format: at('format', 'formats', 'binding'), notes: at('notes', 'private notes'), owned: at('owned copies'), box: at('letterboxd uri') };
  return rows.slice(1).flatMap(r => {
    const get = (i: number) => (i < 0 ? '' : (r[i] ?? '').trim());
    if (!get(title)) return [];
    const finished = day(get(col.done)), rating = num(get(col.rating));
    const status = statusIn(get(col.status)) ?? (finished || (col.box >= 0 && rating) ? 'done' : undefined);
    const known = WORDS[type].formats;
    const formats = get(col.format).split(/[;/]|, /).map(f => f.trim()).filter(Boolean).map(f => (/mass market/i.test(f) ? 'Paperback' : /hardcover/i.test(f) ? 'Hardback' : /kindle|ebook/i.test(f) ? 'E-book' : known.find(k => k.toLowerCase() === f.toLowerCase()) ?? f));
    // Goodreads says what edition was read, not that it is owned. Only its "owned" count says that.
    const owns = col.owned < 0 || (num(get(col.owned)) ?? 0) > 0;
    return [{ title: get(title), by: get(col.by), year: num(get(col.year)), rating: rating && rating > 0 && rating <= 5 ? rating : null, finished, notes: get(col.notes), ...(status && { status }), ...(formats.length > 0 && owns && { formats }) }];
  });
};
export const collectionCsv = (type: Shelf, list: readonly Media[]) => toCsv([
  ['Title', WORDS[type].by, 'Year', 'Format', 'Status', 'Rating', 'Finished', 'Notes'],
  ...list.map(d => [d.title, d.by, d.year, d.formats.join('; '), WORDS[type].status[d.status] ?? '', d.rating, d.finished, d.notes]),
]);
