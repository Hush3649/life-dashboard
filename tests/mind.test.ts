import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { getRec, purge, remove, restore, wipeDevice } from '../src/core/store';
import { embedUrl, parseSong, songUrl } from '../src/pages/notes/song';
import { appendDaily, dailyFor, formatOf, notes, partsFor, saveFormat, streak, writeDaily, writeNote } from '../src/pages/notes/data';
import { addItems, addList, copyList, items, itemsIn, splitLines, sweep } from '../src/pages/lists/data';
import { addBookmark, asLink, bookmarks, findSame, folders, importFound, parseTags, sameKey } from '../src/pages/bookmarks/data';
import { parseBookmarks, toHtml } from '../src/pages/bookmarks/transfer';

beforeEach(wipeDevice);

test('song links', () => {
  const t = '4cOdK2wGLETKBW3PvgPWqT';
  const track = { service: 'spotify', type: 'track', id: t };
  for (const s of [`https://open.spotify.com/track/${t}?si=abc`, `https://open.spotify.com/intl-de/track/${t}`, `spotify:track:${t}`, `open.spotify.com/track/${t}`, `<iframe src="https://open.spotify.com/embed/track/${t}?utm_source=x" width="100%"></iframe>`]) expect(parseSong(s)).toEqual(track);
  const v = { service: 'youtube', type: 'video', id: 'dQw4w9WgXcQ' };
  for (const s of ['https://youtu.be/dQw4w9WgXcQ?si=x', 'https://www.youtube.com/watch?list=1&v=dQw4w9WgXcQ', 'https://music.youtube.com/watch?v=dQw4w9WgXcQ', 'https://m.youtube.com/shorts/dQw4w9WgXcQ', 'Listen: youtube.com/watch?v=dQw4w9WgXcQ now']) expect(parseSong(s)).toEqual(v);
  expect(parseSong('https://youtu.be/dQw4w9WgXcQ?t=1m5s')!.start).toBe(65);
  for (const s of ['', 'hello', 'https://evil.com/track/x', 'https://notspotify.com/track/' + t, 'https://open.spotify.com/user/me', 'https://youtube.com/watch?v=<script>', 'https://spotify.link/abc']) expect(parseSong(s)).toBeNull();
  expect(embedUrl(parseSong(songUrl(v as any))!)).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
});

test('a daily note is made by the first thing written, and changes add up', () => {
  writeDaily('2027-01-01', { notes: '  ' });
  expect(notes.all).toHaveLength(0);
  writeDaily('2027-01-01', { notes: 'one' });
  writeDaily('2027-01-01', { day: 4 });
  appendDaily('2027-01-01', 'two');
  expect(notes.all).toHaveLength(1);
  expect(dailyFor('2027-01-01')!.data.parts).toEqual({ notes: 'one\ntwo', day: 4 });
});
test('a deleted note is not brought back by a late save, and a new one does not overwrite it', () => {
  writeDaily('2027-01-01', { notes: 'old' });
  const id = dailyFor('2027-01-01')!.id;
  remove(id);
  writeNote(id, 'daily', '2027-01-01', { parts: { notes: 'late' } });
  expect(notes.all).toHaveLength(0);
  writeDaily('2027-01-01', { notes: 'new' });
  expect(getRec(id)!.data.parts.notes).toBe('old');
  expect(dailyFor('2027-01-01')!.data.parts.notes).toBe('new');
});
test('removing a section hides it, except on notes that use it', () => {
  writeDaily('2027-01-01', { good: 'sun' });
  saveFormat('daily', formatOf('daily').filter(p => p.id !== 'good' && p.id !== 'tasks'));
  const ids = (v: any) => partsFor('daily', v).map(p => p.id);
  expect(ids({})).toEqual(['habits', 'notes', 'day', 'song']);
  expect(ids({ good: 'sun' })).toEqual(['habits', 'notes', 'day', 'song', 'good']);
  expect(formatOf('daily').some(p => p.id === 'top')).toBe(false);
});
test('streak survives until the day is over', () => {
  const d = (...x: string[]) => new Map(x.map(k => [k, null]));
  expect(streak(d('2026-12-31', '2026-12-30'), '2027-01-01')).toBe(2);
  expect(streak(d('2027-01-01', '2026-12-31', '2026-12-29'), '2027-01-01')).toBe(2);
  expect(streak(d('2026-12-30'), '2027-01-01')).toBe(0);
});

test('pasted lists', () => {
  expect(splitLines('- [x] Milk\n* Eggs\n\n 2) Bread\n[ ] 7. up\n2001: A Space Odyssey\n-5 degrees')).toEqual([
    { text: 'Milk', done: true }, { text: 'Eggs', done: false }, { text: 'Bread', done: false }, { text: '7. up', done: false }, { text: '2001: A Space Odyssey', done: false }, { text: '-5 degrees', done: false }]);
});
test('a restored list has its items, and a purged one leaves none behind', () => {
  const l = addList('Packing');
  addItems(l.id, splitLines('a\nb'));
  expect(itemsIn(copyList(l).id).map(r => r.data.text)).toEqual(['a', 'b']);
  remove(l.id);
  sweep();
  restore(l.id);
  expect(itemsIn(l.id).map(r => r.data.text)).toEqual(['a', 'b']);
  purge(l.id);
  sweep();
  expect(items.all).toHaveLength(2);
});

test('addresses and duplicates', () => {
  expect(asLink('monzo.com')).toBe('https://monzo.com/');
  for (const s of ['milk', 'two words.com', 'javascript:alert(1)', 'file:///etc']) expect(asLink(s)).toBeNull();
  expect(sameKey('http://www.a.com/x/?utm_source=q')).toBe(sameKey('https://a.com/x'));
  expect(sameKey('https://a.com/?id=1')).not.toBe(sameKey('https://a.com/?id=2'));
  const r = addBookmark('https://a.com/x');
  expect(findSame('http://a.com/x/')!.id).toBe(r.id);
  expect(parseTags('a, #b,, A')).toEqual(['A', 'b']);
});
test('bookmark files: folders, entities, notes, and a round trip', () => {
  const chrome = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<H1>Bookmarks</H1>
<DL><p>
  <DT><H3 ADD_DATE="1" PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3>
  <DL><p>
    <DT><A HREF="https://one.com/?a=1&amp;b=2" ICON="data:image/png;base64,AA>=">One &amp; only</A>
    <DT><H3>Work</H3>
    <DL><p>
      <DT><H3>Tools</H3>
      <DL><p><DT><A HREF="https://two.com/">Two</A>
<DD>Handy &lt;thing&gt;
      </DL><p>
      <DT><A HREF="https://three.com/">Three</A>
    </DL><p>
    <DT><A HREF="javascript:void(0)">Script</A>
  </DL><p>
  <DT><A HREF="https://four.com/">Four</A>
</DL><p>`;
  const { found, skipped } = parseBookmarks(chrome);
  expect(skipped).toBe(1);
  expect(found.map(f => [f.url, f.title, f.folder, f.notes])).toEqual([
    ['https://one.com/?a=1&b=2', 'One & only', '', ''], ['https://two.com/', 'Two', 'Work / Tools', 'Handy <thing>'], ['https://three.com/', 'Three', 'Work', ''], ['https://four.com/', 'Four', '', '']]);
  found[1].tags = ['x', 'y z']; found[1].favourite = true; found[2].later = true;
  expect(importFound([...found, found[0]])).toMatchObject({ same: 1 });
  expect(importFound(found).ids).toHaveLength(0);
  expect(folders.all.map(f => f.data.name).sort()).toEqual(['Work', 'Work / Tools']);
  const again = parseBookmarks(toHtml(bookmarks.all, id => folders.all.find(f => f.id === id)?.data.name ?? '')).found;
  const key = (l: typeof found) => [...l].sort((a, b) => a.url.localeCompare(b.url));
  expect(key(again)).toEqual(key(found));
  expect(parseBookmarks('see https://a.com/x and\nhttp://b.com').found.map(f => f.url)).toEqual(['https://a.com/x', 'http://b.com/']);
});
test('a big import is quick', () => {
  importFound(Array.from({ length: 3000 }, (_, i) => ({ url: `https://s${i}.com/`, title: `S${i}`, folder: `F${i % 20}`, notes: '', tags: [], favourite: false, later: false })));
  expect(bookmarks.all).toHaveLength(3000);
});
