import { describe, expect, it } from 'vitest';
import { byMonth, passes, sameWork, sorters, statusChange, blank, type Media } from '../src/pages/lists/shelves/data';
import { codeIn, readAlbums, readBooks, namedFirst, readFilms, readReleases } from '../src/pages/lists/shelves/find';
import { collectionCsv, readCollection } from '../src/pages/lists/shelves/bring';
import { nextRating } from '../src/pages/lists/shelves/parts';

const rec = (d: Partial<Media>, createdAt = 0) => ({ id: d.title ?? 'x', createdAt, updatedAt: 0, data: { ...blank('book'), ...d } }) as any;

describe('the same title', () => {
  const w = (title: string, by = '', year: number | null = null, ref: string | null = null) => ({ title, by, year, ref });
  it('ignores The, accents and punctuation', () => expect(sameWork(w('The Hobbit', 'J. R. R. Tolkien'), w('Hobbit', 'J.R.R. Tolkien'))).toBe(true));
  it('tells apart remakes and different authors', () => {
    expect(sameWork(w('Dune', '', 1984), w('Dune', '', 2021))).toBe(false);
    expect(sameWork(w('Emma', 'Jane Austen'), w('Emma', 'Alexander McCall Smith'))).toBe(false);
  });
  it('never matches on an empty title', () => expect(sameWork(w('???'), w('!!!'))).toBe(false));
});
describe('reading what the databases send', () => {
  it('books', () => expect(readBooks({ docs: [{ key: '/works/OL1W', title: 'Dune', author_name: ['Frank Herbert'], first_publish_year: 1965, cover_i: 7 }, { key: '/works/OL2W', title: 'Plain' }] })).toEqual([
    { ref: 'ol:/works/OL1W', title: 'Dune', by: 'Frank Herbert', year: 1965, cover: 'https://covers.openlibrary.org/b/id/7-L.jpg' }, { ref: 'ol:/works/OL2W', title: 'Plain', by: '', year: null, cover: null }]));
  it('albums', () => expect(readAlbums({ 'release-groups': [{ id: 'a', title: 'Dummy', 'first-release-date': '1994-08-22', 'primary-type': 'Album', 'artist-credit': [{ name: 'Portishead' }] }] })[0]).toMatchObject({ title: 'Dummy', by: 'Portishead', year: 1994, kind: 'Album' }));
  it('a barcode gives the format, once for each album', () => {
    const r = { date: '1994', media: [{ format: '12" Vinyl' }], 'artist-credit': [{ name: 'A', joinphrase: ' & ' }, { name: 'B' }], 'release-group': { id: 'g', title: 'T' } };
    expect(readReleases({ releases: [r, r] })).toMatchObject([{ title: 'T', by: 'A & B', format: 'Vinyl' }]);
  });
  it('films and series, and nothing else', () => {
    const pages = { 1: { pageid: 1, index: 2, title: 'Alien (film)', description: '1979 film by Ridley Scott', thumbnail: { source: 'https://x/a.jpg' } }, 2: { pageid: 2, index: 1, title: 'Alien (franchise)', description: 'Science fiction media franchise and film series' }, 3: { pageid: 3, index: 3, title: 'Taskmaster (TV series)', description: 'British comedy television series' }, 5: { pageid: 5, index: 5, title: 'Dune (1984 film)', description: 'American space opera by David Lynch' }, 6: { pageid: 6, index: 6, title: 'Dune (novel)', description: '1965 science fiction novel by Frank Herbert' }, 4: { pageid: 4, index: 4, title: 'Ridley Scott', description: 'English film director' } };
    expect(readFilms({ query: { pages } })).toMatchObject([{ title: 'Alien', by: 'Ridley Scott', year: 1979, cover: 'https://x/a.jpg' }, { title: 'Taskmaster', by: '', year: null }, { title: 'Dune', by: 'David Lynch', year: 1984 }]);
    expect(readFilms({})).toEqual([]);
  });
  it('puts the record before tributes to it', () => {
    const f = (title: string, by: string) => ({ title, by, year: null, cover: null, ref: title + by });
    expect(namedFirst([f('Plays Rumours', 'An Orchestra'), f('Rumours', 'Fleetwood Mac')], 'fleetwood mac rumours')[0].by).toBe('Fleetwood Mac');
  });
  it('knows a barcode', () => { expect(codeIn('978-0-441-17271-9')).toBe('9780441172719'); expect(codeIn('080442957x')).toBe('080442957X'); expect(codeIn('1984')).toBeNull(); });
});
describe('bringing in a collection', () => {
  it('plain lines', () => {
    expect(readCollection('book', 'Dune by Frank Herbert')[0]).toMatchObject({ title: 'Dune', by: 'Frank Herbert' });
    expect(readCollection('music', 'Portishead - Dummy (1994)')[0]).toMatchObject({ title: 'Dummy', by: 'Portishead', year: 1994 });
    expect(readCollection('film', 'Stand by Me (1986)\nAlien')).toMatchObject([{ title: 'Stand by Me', year: 1986 }, { title: 'Alien' }]);
    expect(readCollection('film', 'The Good, the Bad and the Ugly\nAlien')[0].title).toBe('The Good, the Bad and the Ugly');
  });
  it('Goodreads', () => expect(readCollection('book', 'Book Id,Title,Author,My Rating,Binding,Year Published,Original Publication Year,Date Read,Exclusive Shelf,Owned Copies\n1,Dune,Frank Herbert,5,Paperback,2005,1965,2026/03/04,read,0\n2,Emma,Jane Austen,0,Hardcover,2003,1815,,to-read,1')).toMatchObject([
    { title: 'Dune', rating: 5, year: 1965, finished: '2026-03-04', status: 'done' }, { title: 'Emma', rating: null, status: 'want', formats: ['Hardback'] }]));
  it('Letterboxd', () => expect(readCollection('film', 'Date,Name,Year,Letterboxd URI,Rating\n2026-01-01,Alien,1979,https://x,4.5\n2026-01-01,Heat,1995,https://x,')).toMatchObject([{ title: 'Alien', rating: 4.5, status: 'done' }, { title: 'Heat', rating: null }]));
  it('reads back its own file', () => {
    const d: Media = { ...blank('music'), title: 'Dummy, live', by: 'Portishead', year: 1994, formats: ['CD', 'Vinyl'], status: 'done', rating: 4.5, finished: '2026-05-06', notes: 'Two\nlines' };
    expect(readCollection('music', collectionCsv('music', [d]))[0]).toMatchObject({ title: d.title, by: d.by, year: 1994, formats: d.formats, status: 'done', rating: 4.5, finished: d.finished, notes: d.notes });
  });
});
describe('a shelf', () => {
  it('half stars and back to none', () => expect([nextRating(null, 4), nextRating(4, 4), nextRating(3.5, 4), nextRating(2, 4)]).toEqual([4, 3.5, null, 4]));
  it('finishing sets the day, and going back clears it', () => {
    expect(statusChange(blank('film'), 'done').finished).toMatch(/^\d{4}-/);
    expect(statusChange({ ...blank('film'), status: 'done', finished: '2026-01-01' }, 'want').finished).toBeNull();
  });
  it('counts by month, filters and sorts', () => {
    const l = [rec({ title: 'The Zoo', status: 'done', finished: '2026-02-03', formats: ['CD'] }), rec({ title: 'Arc', status: 'done', finished: '2025-02-03' }, 5), rec({ title: 'Bee', status: 'done', finished: '2026-02-20' })];
    expect(byMonth(l, '2026')[1]).toBe(2);
    expect(l.filter(r => passes(r.data, 'own')).length).toBe(1);
    expect([...l].sort(sorters.title).map(r => r.data.title)).toEqual(['Arc', 'Bee', 'The Zoo']);
  });
});
