/**
 * Covers and details from free, public databases that need no key, asked straight from the browser:
 * Open Library for books, MusicBrainz and the Cover Art Archive for music, Wikipedia for films and series.
 * Each asks for no more than about one request a second, so nothing is looked up while typing.
 */
import type { Media, Shelf } from './data';

export interface Found extends Pick<Media, 'title' | 'by' | 'year' | 'cover' | 'ref'> { /** What the barcode says it is, such as Vinyl. */ format?: string; kind?: string }
const GAP = 1100;
let free = 0;
const DOWN = 'The database did not answer. Try again in a minute.';
/** Waits its turn, so that a run of look-ups never goes faster than these services allow. A busy or missing answer is tried twice more. */
const ask = async (url: string, tries = 3): Promise<any> => {
  const wait = free - Date.now();
  free = Math.max(Date.now(), free) + GAP;
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  const res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (res?.ok) return res.json();
  if (navigator.onLine === false) throw new Error('You are offline, so covers cannot be looked up.');
  const busy = res?.status === 429 || res?.status === 503;
  if (res && !busy) throw new Error(DOWN);
  if (tries <= 1) throw new Error(busy ? 'The database is busy. Try again in a minute.' : DOWN);
  free = Math.max(free, Date.now() + 2000);
  return ask(url, tries - 1);
};
const yearOf = (s: unknown) => { const m = /\d{4}/.exec(String(s ?? '')); return m ? +m[0] : null; };
/** A book or product number, without spaces or dashes. */
export const codeIn = (s: string) => { const c = s.replace(/[\s-]/g, ''); return /^(\d{12,13}|\d{9}[\dXx])$/.test(c) ? c.toUpperCase() : null; };

export const readBooks = (j: any): Found[] => (j.docs ?? []).filter((d: any) => d.title).map((d: any) => ({
  ref: `ol:${d.key}`, title: d.title, by: (d.author_name ?? []).slice(0, 2).join(', '), year: d.first_publish_year ?? null,
  cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : null,
}));
const credit = (c: any[] = []) => c.map(a => `${a.name}${a.joinphrase ?? ''}`).join('');
const front = (id: string) => `https://coverartarchive.org/release-group/${id}/front-250`;
export const readAlbums = (j: any): Found[] => (j['release-groups'] ?? []).map((g: any) => ({
  ref: `mb:${g.id}`, title: g.title, by: credit(g['artist-credit']), year: yearOf(g['first-release-date']), cover: front(g.id), kind: [g['primary-type'], ...(g['secondary-types'] ?? [])].filter(Boolean).join(', '),
}));
const FORMATS: [RegExp, string][] = [[/vinyl/i, 'Vinyl'], [/cassette/i, 'Cassette'], [/CD/, 'CD'], [/digital/i, 'Digital']];
export const readReleases = (j: any): Found[] => {
  const seen = new Set<string>();
  return (j.releases ?? []).filter((r: any) => r['release-group'] && !seen.has(r['release-group'].id) && seen.add(r['release-group'].id)).map((r: any) => ({
    ref: `mb:${r['release-group'].id}`, title: r['release-group'].title ?? r.title, by: credit(r['artist-credit']), year: yearOf(r.date), cover: front(r['release-group'].id),
    format: FORMATS.find(([re]) => (r.media ?? []).some((m: any) => re.test(m.format ?? '')))?.[1],
  }));
};
/** Wikipedia's one-line descriptions say what a page is: "1979 film by Ridley Scott", "British television series (1963–1989)". */
export const readFilms = (j: any): Found[] => Object.values<any>(j.query?.pages ?? {}).sort((a, b) => a.index - b.index).flatMap(p => {
  const about: string = p.description ?? '';
  const both = `${about} ${/\(([^()]*)\)$/.exec(p.title)?.[1] ?? ''}`;
  if (!/\b(film|movie|television|tv|series|miniseries|sitcom|anime|documentary)\b/i.test(both) || /\b(films|soundtrack|score|album|character|franchise|list|episode|festival|studio|company|actor|actress|director|video game|book series|novel|novel series)\b/i.test(both)) return [];
  const by = (/\b(film|movie|documentary)\b/i.test(both) && /\bby (.+)$/i.exec(about)?.[1]) || '';
  return [{ ref: `wp:${p.pageid}`, title: p.title.replace(/ \((?:[^()]*\b(?:film|movie|series|TV|serial|miniseries|programme|program)\b[^()]*)\)$/i, ''), by, year: yearOf(about) ?? yearOf(/\(.*\)$/.exec(p.title)?.[0]), cover: p.thumbnail?.source ?? null, kind: about }];
});

/** Tributes often rank above the record itself, so what was typed in full goes first. */
export const namedFirst = (list: Found[], q: string) => {
  const t = q.toLowerCase();
  const score = (f: Found) => (t.includes(f.by.toLowerCase()) ? 2 : 0) + (t.includes(f.title.toLowerCase()) ? 1 : 0);
  return [...list].sort((a, b) => score(b) - score(a));
};

export const findMedia = async (type: Shelf, text: string): Promise<Found[]> => {
  const q = text.trim(), code = codeIn(q), e = encodeURIComponent;
  if (!q) return [];
  if (type === 'book') return readBooks(await ask(`https://openlibrary.org/search.json?q=${e(code ? `isbn:${code}` : q)}&fields=key,title,author_name,first_publish_year,cover_i&limit=12`));
  if (type === 'music') return code && code.length >= 12
    ? readReleases(await ask(`https://musicbrainz.org/ws/2/release?query=${e(`barcode:${code.replace(/^0/, '')} OR barcode:${code}`)}&fmt=json&limit=10`))
    : namedFirst(readAlbums(await ask(`https://musicbrainz.org/ws/2/release-group?query=${e(q)}&dismax=true&fmt=json&limit=25`)), q).slice(0, 12);
  return findFilms(q);
};
const WIKI = 'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&prop=pageimages%7Cdescription&piprop=thumbnail&pithumbsize=330&pilimit=20&pilicense=any';
/** Titles that start with the words come first. The full text is only searched when that gives little. */
const findFilms = async (q: string) => {
  const y = /^(.*\S)\s+\(?((?:19|20)\d\d)\)?$/.exec(q);
  const name = y?.[1] ?? q;
  let out = readFilms(await ask(`${WIKI}&generator=prefixsearch&gpslimit=20&gpssearch=${encodeURIComponent(name)}`));
  if (out.length < 3) {
    const more = readFilms(await ask(`${WIKI}&generator=search&gsrlimit=20&gsrsearch=${encodeURIComponent(`${q} film`)}`));
    out = [...out, ...more.filter(f => !out.some(o => o.ref === f.ref))];
  }
  const right = (f: Found) => +(!!y && (f.year === +y[2] || f.title.includes(y[2])));
  return out.sort((a, b) => right(b) - right(a)).slice(0, 12);
};
