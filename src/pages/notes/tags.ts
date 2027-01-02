/**
 * What a note is about. A tag is the id of any record (an area, a goal, a habit, another note), `page:<page id>`,
 * or `#word` for a word of the person's own. Words written as #word inside a note count as tags too.
 */
import { allPages, getPage, kindInfo, titleOf } from '../../core/registry';
import { allRecords, getRec, patchMany, type Rec } from '../../core/store';
import { toDay, type Day } from '../../core/dates';
import { goals, placeOf } from '../goals/data';
import { areaNotes, areas, type AreaNote } from '../areas/data';
import { notes, quickNotes, searchText, snippet, type Note, type QuickNote } from './data';

export type AnyNote = Rec<Note> | Rec<QuickNote> | Rec<AreaNote>;
/** A note kept inside a life area. It is written and opened there, and is always about that area. */
export const inArea = (r: Rec): r is Rec<AreaNote> => r.kind === 'area-note';
export const isQuick = (r: Rec): r is Rec<QuickNote> => r.kind === 'quick-note';
/** Every note, newest first. */
export const allNotes = (): AnyNote[] => [...notes.all, ...quickNotes.all, ...areaNotes.all.filter(r => areas.get(r.data.area))].sort((a, b) => dayOf(b).localeCompare(dayOf(a)) || b.createdAt - a.createdAt);
export const noteOf = (id: string): AnyNote | undefined => notes.get(id) ?? quickNotes.get(id);
export const dayOf = (r: AnyNote): Day => (isQuick(r) || inArea(r) ? toDay(new Date(r.createdAt)) : (r.data as Note).day);
export const partsOf = (r: AnyNote) => (inArea(r) ? {} : r.data.parts ?? {});
export const wordsOf = (r: AnyNote) => inArea(r) ? `${r.data.title} ${r.data.text}`.trim() : `${isQuick(r) ? r.data.text : (r.data as Note).title} ${searchText(r.data.parts)}`.trim();

/** A name as it is written after a #: "Ben Nevis" is ben-nevis. */
export const slug = (s: string) => s.trim().toLowerCase().replace(/^#+/, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
export const inlineTags = (text: string) => [...text.matchAll(/(?:^|[\s(])#([\p{L}_][\p{L}\p{N}_-]*)/gu)].map(m => slug(m[1])).filter(Boolean).map(s => `#${s}`);
const known = new WeakMap<object, string[]>();
/** The tags picked for a note, then any written in it. */
export const tagsOf = (r: AnyNote): string[] => {
  let t = known.get(r.data);
  if (!t) known.set(r.data, (t = [...new Set([...(inArea(r) ? [r.data.area] : []), ...(r.data.tags ?? []), ...inlineTags(wordsOf(r))])]));
  return t;
};
const live = (id: string) => { const r = getRec(id); return r && !r.deletedAt && !r.purged ? r : undefined; };
/** What a tag is called, or nothing when what it points at has been deleted. */
export const tagName = (tag: string): string | undefined => {
  if (tag[0] === '#') return tag;
  if (tag.startsWith('page:')) return getPage(tag.slice(5))?.title;
  const r = live(tag);
  return r && titleOf(r);
};
export const tagKind = (tag: string) => (tag[0] === '#' ? 'Tag' : tag.startsWith('page:') ? 'Page' : kindInfo(getRec(tag)?.kind ?? '')?.label ?? '');
export const tagIcon = (tag: string) => (tag[0] === '#' ? 'hash' : tag.startsWith('page:') ? getPage(tag.slice(5))?.icon ?? 'note' : getPage(kindInfo(getRec(tag)?.kind ?? '')?.page ?? '')?.icon ?? 'note');

/** Everything a note about this would be tagged with: itself, and its name written as a #word. */
const keysFor = (id: string) => { const n = tagName(id); return n ? [id, `#${slug(n)}`] : [id]; };
/** With an area, notes about its goals, paths and milestones belong too. With a goal, those about its milestones. */
const under = (tag: string, id: string) => {
  if (tag[0] === '#' || tag.startsWith('page:')) return false;
  const p = placeOf(tag);
  return !!p && (p.area?.id === id || p.goal?.data.area === id || p.goal?.id === id || p.path?.id === id || p.stops.some(m => m.id === id));
};
export const notesAboutRecs = (id: string): AnyNote[] => {
  const keys = keysFor(id);
  // Words that name one of an area's own goals count as being about that goal.
  const names = areas.get(id) ? goals.all.filter(g => g.data.area === id).map(g => `#${slug(g.data.title)}`) : [];
  // An area already lists the notes kept in it.
  return allNotes().filter(r => r.id !== id && !(inArea(r) && r.data.area === id) && tagsOf(r).some(t => keys.includes(t) || names.includes(t) || under(t, id)));
};
/** Words that say nothing about what a goal is about. */
const PLAIN = new Set('a an and the to of in on at for from with my our your me i is be it its this that by or up out off into onto over more less some any all new first next per each every day days week weeks month months year years do get go make start stop keep finish learn save read run try build buy become have take reach complete improve better best good great least most than once twice under about'.split(' '));
const words = (s: string) => (s.toLowerCase().replace(/['\u2019]/g, '').match(/[\p{L}\p{N}]+/gu) ?? []).map(w => (w.length > 3 ? w.replace(/(?<!s)s$/, '') : w));
/** What a note must contain to be about a name: all of its telling words, in any order. A name with one short telling word must be there whole. */
const mentionOf = (name: string): ((text: string[]) => boolean) => {
  const whole = words(name), telling = whole.filter(w => !PLAIN.has(w) && !/^\d+$/.test(w));
  if (!whole.length) return () => false;
  if (telling.length > 1 || (telling.length === 1 && telling[0].length > 4)) return text => telling.every(w => text.includes(w));
  return text => text.some((_, i) => whole.every((w, j) => text[i + j] === w));
};
const wordsIn = new WeakMap<object, string[]>();
const textOf = (r: AnyNote) => { let w = wordsIn.get(r.data); if (!w) wordsIn.set(r.data, (w = words(wordsOf(r)))); return w; };
/** Notes that name a goal or an area in their words and were never tagged with it. Ones turned down stay out. */
export const mentionsOf = (id: string): AnyNote[] => {
  const name = areas.get(id)?.data.name ?? goals.get(id)?.data.title;
  if (!name) return [];
  const has = mentionOf(name), known = new Set(notesAboutRecs(id).map(r => r.id));
  return allNotes().filter(r => !known.has(r.id) && !(inArea(r) && r.data.area === id) && !r.data.not?.includes(id) && has(textOf(r)));
};
export interface About { id: string; kind: string; day: Day; title: string; text: string }
/** Notes tagged with a record, a page (`page:<id>`) or a `#word`, newest first. For other pages to use. */
export const notesAbout = (id: string): About[] => notesAboutRecs(id).map(r => ({ id: r.id, kind: r.kind, day: dayOf(r), title: titleOf(r), text: isQuick(r) || inArea(r) ? r.data.text : snippet(r.data.parts) }));

export const setTags = (id: string, tags: string[]) => patchMany([{ id, data: { tags: [...new Set(tags)] } }]);
/** Every tag in use and how many notes have it, most used first. */
export const tagCounts = (list: AnyNote[] = allNotes()): [string, number][] => {
  const n = new Map<string, number>();
  for (const r of list) for (const t of tagsOf(r)) if (tagName(t)) n.set(t, (n.get(t) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || tagName(a[0])!.localeCompare(tagName(b[0])!));
};
const swapText = (text: string, from: string, to: string) => text.replace(/(^|[\s(])#([\p{L}_][\p{L}\p{N}_-]*)/gu, (all, lead, w) => (`#${slug(w)}` === from ? `${lead}${to}` : all));
/** Gives a word tag another name everywhere, in the writing as well. Returns how to undo it. */
export const renameTag = (from: string, name: string) => {
  const to = `#${slug(name)}`, was: { id: string; data: Record<string, unknown> }[] = [], next: typeof was = [];
  if (to === '#' || to === from) return () => {};
  for (const r of allNotes()) {
    if (!tagsOf(r).includes(from)) continue;
    if (inArea(r)) {
      const { title, text, tags = [] } = r.data;
      was.push({ id: r.id, data: { title, text, tags } });
      next.push({ id: r.id, data: { title: swapText(title, from, to), text: swapText(text, from, to), tags: [...new Set(tags.map(t => (t === from ? to : t)))] } });
      continue;
    }
    const d = r.data as Note & QuickNote;
    const keep = { tags: d.tags ?? [], parts: d.parts ?? {}, ...(isQuick(r) ? { text: d.text } : { title: d.title }) };
    was.push({ id: r.id, data: keep });
    next.push({ id: r.id, data: {
      tags: [...new Set(keep.tags.map(t => (t === from ? to : t)))],
      parts: Object.fromEntries(Object.entries(keep.parts).map(([k, v]) => [k, typeof v === 'string' ? swapText(v, from, to) : Array.isArray(v) ? v.map(c => ({ ...c, text: swapText(c.text, from, to) })) : v])),
      ...(isQuick(r) ? { text: swapText(d.text, from, to) } : { title: swapText(d.title, from, to) }),
    } });
  }
  patchMany(next);
  return () => patchMany(was);
};

const FIRST = ['area', 'goal', 'milestone', 'habit', 'research-project', 'list'];
/** Things a note is not usefully about: parts of other things, and lines in a log. */
const SKIP = new Set(['file', 'reminder', 'todo-list', 'area-file', 'area-note', 'subscription', 'xp', 'not-todo-slip', 'google-event']);
export const suggest = (q: string, has: string[], self?: string): string[] => {
  const words = q.toLowerCase().replace(/^#/, '').split(/\s+/).filter(Boolean);
  const used = tagCounts().map(([t]) => t);
  const free = used.filter(t => t[0] === '#');
  const recs = allRecords().filter(r => !r.deletedAt && !r.purged && r.id !== self && kindInfo(r.kind) && !kindInfo(r.kind)!.hidden && !SKIP.has(r.kind) && !/^(fit|fin|house|energy|maintenance)-/.test(r.kind));
  const rank = (r: Rec) => { const i = FIRST.indexOf(r.kind); return i < 0 ? 9 : i; };
  // With nothing typed it offers what is used most, then the areas and goals.
  const pool = words.length
    ? [...recs.filter(r => rank(r) < 9).sort((a, b) => rank(a) - rank(b)).map(r => r.id), ...allPages().filter(p => p.group !== 'system' && p.id !== 'home' && p.id !== 'notes').map(p => `page:${p.id}`), ...free, ...recs.filter(r => rank(r) === 9).map(r => r.id)]
    : [...used.slice(0, 8), ...recs.filter(r => rank(r) < 2).sort((a, b) => rank(a) - rank(b)).map(r => r.id)];
  const fits = (t: string) => { const n = (tagName(t) ?? '').toLowerCase(); return !!n && words.every(w => n.includes(w)); };
  const starts = (t: string) => +!slug(tagName(t)!).startsWith(slug(q));
  const found = [...new Set(pool)].filter(t => !has.includes(t) && fits(t));
  return (words.length ? found.sort((a, b) => starts(a) - starts(b)) : found).slice(0, 8);
};
