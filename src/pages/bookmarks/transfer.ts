/** The bookmark file every browser reads and writes (Netscape HTML), plain lists of links, and a spreadsheet. */
import { toCsv } from '../../core/download';
import type { Bookmark } from './data';

export interface Found { url: string; title: string; folder: string; notes: string; tags: string[]; favourite: boolean; later: boolean }
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) => s.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, dec, name) => {
  const n = hex ? parseInt(hex, 16) : dec ? +dec : 0;
  return name ? NAMED[name.toLowerCase()] ?? all : n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
});
const encode = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const clean = (s: string) => decode(s.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
const attr = (tag: string, name: string) => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag); return m ? decode(m[1] ?? m[2] ?? m[3]) : null; };
const web = (s: string) => { try { const u = new URL(s.trim()); return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null; } catch { return null; } };

export const parseBookmarks = (text: string): { found: Found[]; skipped: number } => {
  const found: Found[] = [];
  let skipped = 0;
  const blank = { title: '', folder: '', notes: '', tags: [], favourite: false, later: false };
  if (!/<a\s/i.test(text)) {
    for (const m of text.matchAll(/https?:\/\/[^\s"'<>,]+/gi)) { const url = web(m[0]); if (url) found.push({ ...blank, url }); }
    return { found, skipped };
  }
  // A folder heading is followed by the <DL> that holds its contents.
  const path: (string | null)[] = [];
  let heading: string | null = null;
  let last: Found | null = null;
  for (const m of text.matchAll(/<h3\b([^>]*)>([\s\S]*?)<\/h3>|<dl\b[^>]*>|<\/dl>|<a\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)<\/a>|<dd\b[^>]*>([^<]*)/gi)) {
    const t = m[0].toLowerCase();
    if (t.startsWith('<h3')) {
      // The browser's own top folders ("Bookmarks bar") are not folders the person made.
      heading = attr(m[1], 'PERSONAL_TOOLBAR_FOLDER') || attr(m[1], 'UNFILED_BOOKMARKS_FOLDER') ? null : clean(m[2]) || null;
      last = null;
    } else if (t.startsWith('<dl')) { path.push(heading); heading = null; } else if (t.startsWith('</dl')) { path.pop(); last = null; } else if (t.startsWith('<dd')) { if (last) last.notes = clean(m[5]); } else {
      const url = web(attr(m[3], 'HREF') ?? '');
      last = null;
      if (!url) { skipped++; continue; }
      last = { url, title: clean(m[4]), folder: path.filter(Boolean).join(' / '), notes: '', tags: (attr(m[3], 'TAGS') ?? '').split(',').map(x => x.trim()).filter(Boolean), favourite: attr(m[3], 'FAVOURITE') === '1', later: attr(m[3], 'TOREAD') === '1' };
      found.push(last);
    }
  }
  return { found, skipped };
};

interface Row { createdAt: number; data: Bookmark }
export const toHtml = (rows: readonly Row[], folderName: (id: string | null) => string) => {
  const line = ({ createdAt, data: d }: Row) =>
    `<DT><A HREF="${encode(d.url)}" ADD_DATE="${Math.floor(createdAt / 1000)}"${d.tags.length ? ` TAGS="${encode(d.tags.join(','))}"` : ''}${d.favourite ? ' FAVOURITE="1"' : ''}${d.later ? ' TOREAD="1"' : ''}>${encode(d.title)}</A>${d.notes ? `\n<DD>${encode(d.notes.replace(/\s+/g, ' '))}` : ''}`;
  const names = [...new Set(rows.map(r => folderName(r.data.folder)))].sort();
  return ['<!DOCTYPE NETSCAPE-Bookmark-file-1>', '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">', '<TITLE>Bookmarks</TITLE>', '<H1>Bookmarks</H1>', '<DL><p>',
    ...names.flatMap(n => {
      const mine = rows.filter(r => folderName(r.data.folder) === n).map(line);
      return n ? [`<DT><H3>${encode(n)}</H3>`, '<DL><p>', ...mine, '</DL><p>'] : mine;
    }), '</DL><p>', ''].join('\n');
};
export const toSheet = (rows: readonly Row[], folderName: (id: string | null) => string) =>
  toCsv([['Title', 'Address', 'Folder', 'Tags', 'Favourite', 'Read later', 'Notes'], ...rows.map(({ data: d }) => [d.title, d.url, folderName(d.folder), d.tags.join(', '), d.favourite ? 'Yes' : 'No', d.later ? 'Yes' : 'No', d.notes])]);
