/** What each life area holds and what is waiting in it: its tasks, its goals, and whatever its pages say is due. The island, the pages and To do all read it from here. */
import { computed, signal } from '@preact/signals';
import { addDays, today, type Day } from '../../core/dates';
import { allPages, getPage, type PageDef } from '../../core/registry';
import type { FeedItem } from '../../core/feed';
import { getRec, patchMany, recordsOf, type Rec } from '../../core/store';
import { placeOf } from '../goals/data';
import { openTodos, type Todo } from '../todo/data';
import { areas, sortedAreas, type Area } from './data';

/** The pages an area starts with, by its icon, until someone chooses. */
const USUAL: Record<string, string[]> = { coin: ['finance', 'subscriptions', 'wishlist'], heart: ['fitness'], home: ['house', 'energy', 'maintenance', 'renewals', 'shopping', 'recipes'], book: ['research'], hill: ['bucket'] };
/** Pages that can belong to an area. The others are about all of life at once. */
export const canBelong = (p: PageDef) => !['system', 'today'].includes(p.group) && !['goals', 'areas'].includes(p.id);

/** Which area each page belongs to. A page has one area: a choice beats a guess, and the first area wins. */
export const owners = computed(() => {
  const out = new Map<string, string>(), list = sortedAreas();
  const claim = (a: Rec<Area>, pages: string[] = []) => { for (const p of pages) if (!out.has(p) && getPage(p)) out.set(p, a.id); };
  for (const a of list) claim(a, a.data.pages);
  for (const a of list) if (!a.data.pages) claim(a, USUAL[a.data.icon]);
  return out;
});
export const pagesOf = (area: string) => allPages().filter(p => owners.value.get(p.id) === area);
/** Gives an area exactly these pages, and takes them from any other. */
export const setPages = (area: string, pages: string[]) =>
  patchMany([{ id: area, data: { pages } }, ...areas.all.filter(a => a.id !== area && a.data.pages?.some(p => pages.includes(p))).map(a => ({ id: a.id, data: { pages: a.data.pages!.filter(p => !pages.includes(p)) } }))]);

/** The area something belongs to, straight away or through its goal. */
export const areaAt = (id: string | null | undefined): string | null => {
  const p = placeOf(id), area = p?.area?.id ?? p?.goal?.data.area;
  return area && areas.all.some(a => a.id === area) ? area : null;
};
const areaOfItem = (page: string, id: string): string | null => {
  const r = getRec(id);
  if (r?.kind === 'todo') return areaAt(r.data.at);
  if (r?.kind === 'reminder') return areaAt(r.data.on) ?? (getRec(r.data.on)?.kind === 'todo' ? areaAt(getRec(r.data.on)!.data.at) : null);
  return (page === 'goals' ? areaAt(id) : null) ?? owners.value.get(page) ?? null;
};

export interface Waiting {
  /** Still to be done from an earlier day. */
  late: FeedItem[];
  today: FeedItem[];
  /** The next seven days. */
  soon: FeedItem[];
  /** Every open task, with or without a date. */
  tasks: Rec<Todo>[];
}
const look = computed(() => {
  const t = today.value, out = new Map<string, Waiting>(areas.all.map(a => [a.id, { late: [], today: [], soon: [], tasks: [] }]));
  if (!out.size) return out;
  for (const r of openTodos()) { const a = areaAt(r.data.at); if (a) out.get(a)!.tasks.push(r); }
  const seen = new Set<string>();
  for (const page of allPages()) for (const d of page.dates?.(addDays(t, -366), addDays(t, 7)) ?? []) {
    const last = d.endDay ?? d.day;
    if (d.done || (last < t && !d.mustDo)) continue;
    const a = areaOfItem(page.id, d.id), w = a && out.get(a);
    // Something that repeats says so once.
    if (!w || seen.has(d.id)) continue;
    seen.add(d.id);
    w[last < t ? 'late' : d.day <= t ? 'today' : 'soon'].push({ ...d, page });
  }
  for (const w of out.values()) for (const l of [w.late, w.today, w.soon]) l.sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? '').localeCompare(b.time ?? ''));
  return out;
});
const NOTHING: Waiting = { late: [], today: [], soon: [], tasks: [] };
export const waitingIn = (area: string): Waiting => look.value.get(area) ?? NOTHING;
/** A few words on how an area is doing. */
export const statusOf = (w: Waiting): string =>
  w.late.length ? (w.today.length ? `${w.late.length + w.today.length} due` : `${w.late.length} overdue`) : w.today.length ? `${w.today.length} due today` : w.soon.length ? `${w.soon.length} this week` : w.tasks.length ? `${w.tasks.length} to do` : 'all clear';
export const isPressing = (w: Waiting) => w.late.length + w.today.length > 0;

/** The area whose panel is open over the page. */
export const openArea = signal<string | null>(null);
/** The next day something ends that is being counted down to, on any page. */
export const nextEnding = (t: Day) => { recordsOf('goal'); return allPages().flatMap(page => (page.endings?.() ?? []).filter(e => e.to >= t).map(e => ({ ...e, page }))).sort((a, b) => a.to.localeCompare(b.to))[0]; };
