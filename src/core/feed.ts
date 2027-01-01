/** Collects dates, reminders and check-in questions from every page. */
import { addDays, daysBetween, fmtShort, relative, today, type Day } from './dates';
import { allPages, type CheckIn, type DateItem, type PageDef } from './registry';
import { getRec, patchMany, put, recordsOf } from './store';
import { emit } from './bus';

export interface FeedItem extends DateItem { page: PageDef }

export const datesBetween = (from: Day, to: Day): FeedItem[] =>
  allPages()
    .flatMap(page => (page.dates?.(from, to) ?? []).map(d => ({ ...d, page })))
    .sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? '').localeCompare(b.time ?? '') || a.title.localeCompare(b.title));

/** Items on each day, with anything spanning several days repeated on each of them. */
export const byDay = (items: FeedItem[], from: Day, to: Day): Map<Day, FeedItem[]> => {
  const out = new Map<Day, FeedItem[]>();
  for (const it of items) {
    const last = it.endDay && it.endDay < to ? it.endDay : it.endDay ? to : it.day;
    for (let d = it.day < from ? from : it.day; d <= last && d <= to; d = addDays(d, 1)) out.set(d, [...(out.get(d) ?? []), it]);
  }
  return out;
};

export interface InboxItem {
  key: string;
  title: string;
  body: string;
  since: Day;
  page: PageDef;
  recordId?: string;
  open?: () => void;
  read: boolean;
}
interface NoticeState { read?: boolean; dismissed?: boolean; snoozedUntil?: Day | null }
const stateId = (key: string) => `notice:${key}`;
const stateOf = (key: string): NoticeState => {
  const r = getRec(stateId(key));
  return r && !r.purged && !r.deletedAt ? r.data : {};
};
export const setNotice = (keys: string[], change: NoticeState) => {
  const old = keys.filter(k => getRec(stateId(k)) && !getRec(stateId(k))!.purged);
  patchMany(old.map(k => ({ id: stateId(k), data: change as Record<string, unknown> })));
  for (const k of keys) if (!old.includes(k)) put('notice-state', stateId(k), change);
};

/** The single most relevant reminder for a dated item, or nothing if it is too early. */
export const reminderFor = (it: DateItem, on: Day): { stage: string; body: string; since: Day } | null => {
  if (it.done || !it.remind?.length) return null;
  const left = daysBetween(on, it.day);
  if (left < 0) return it.mustDo ? { stage: 'late', body: `Was due ${relative(it.day, on).toLowerCase()}`, since: addDays(it.day, 1) } : null;
  const offset = Math.min(...it.remind.filter(n => left <= n));
  if (!Number.isFinite(offset)) return null;
  const when = left === 0 ? 'Today' : left === 1 ? 'Tomorrow' : `In ${left} days, ${fmtShort(it.day)}`;
  return { stage: `r${offset}`, body: it.time ? `${when} at ${it.time}` : when, since: addDays(it.day, -offset) };
};

/** Every live reminder. Snoozed and deleted ones are left out. */
export const inboxReminders = (): InboxItem[] => {
  const t = today.value;
  recordsOf('notice-state');
  const dated = datesBetween(addDays(t, -366), addDays(t, 60)).flatMap(it => {
    const r = reminderFor(it, t);
    return r ? [{ key: `${it.page.id}:${it.id}:${it.day}:${r.stage}`, title: it.title, body: r.body, since: r.since, page: it.page, recordId: it.id, open: it.open }] : [];
  });
  const custom = allPages().flatMap(page => (page.notices?.() ?? []).map(n => ({ ...n, key: `${page.id}:${n.key}`, body: n.body ?? '', page, open: undefined })));
  return [...dated, ...custom].flatMap(n => {
    const s = stateOf(n.key);
    return s.dismissed || (s.snoozedUntil && s.snoozedUntil > t) ? [] : [{ ...n, read: !!s.read }];
  });
};

const checkinId = (day: Day, page: string, id: string) => `checkin:${day}:${page}:${id}`;
export const openCheckins = (): (CheckIn & { page: PageDef })[] => {
  const t = today.value;
  recordsOf('checkin');
  return allPages()
    .flatMap(page => (page.checkins?.() ?? []).map(c => ({ ...c, page })))
    .filter(c => { const r = getRec(checkinId(t, c.page.id, c.id)); return !r || !!r.purged || !!r.deletedAt; })
    .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0));
};
export const answerCheckin = (c: CheckIn & { page: PageDef }, answer: string | number | null) => {
  if (answer !== null) c.save(answer);
  put('checkin', checkinId(today.peek(), c.page.id, c.id), { day: today.peek(), question: c.question, answer });
  if (answer !== null) emit('activity', { type: 'checkin', label: c.question });
};
