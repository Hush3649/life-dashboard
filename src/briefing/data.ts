/** What the morning briefing says: today's shift, events, bills and workout, all read from the pages they live on. */
import { addDays, daysBetween, today, type Day } from '../core/dates';
import { datesBetween, type FeedItem } from '../core/feed';
import { patchMany, remove, restore, type Rec } from '../core/store';
import { blankEvent, events, type CalEvent } from '../pages/calendar/data';
import { typeOf } from '../pages/calendar/types';

/* ---------- Shifts ---------- */
const WORDS = /\b(shifts?|rota|on[ -]call)\b/i;
/** Names people give a shift when that is all the title says. "Night out" and "Late lunch" are not shifts. */
const WHOLE = /^(work(ing)?|(an? )?(early|late|night|day|back|long day|twilight)s?)( \(?\d.*)?$/i;
export const soundsLikeShift = (title: string) => WORDS.test(title) || WHOLE.test(title.trim());
export const isShift = (i: Pick<FeedItem, 'id' | 'title'> & { page: { id: string } }) => i.page.id === 'calendar' && (!!events.get(i.id)?.data.shift || soundsLikeShift(i.title));

export interface Run { name: string; first: Day; start: string; end: string; days: number; every: number | null }
/** A run of shifts as calendar events: one for each day of the run, each coming round again after `every` days. */
export const shiftEvents = (r: Run, group: string): CalEvent[] =>
  Array.from({ length: r.days }, (_, n) => {
    const day = addDays(r.first, n);
    return { ...blankEvent(day), title: r.name.trim() || 'Shift', time: r.start, endTime: r.end, endDay: r.end <= r.start ? addDays(day, 1) : null, repeat: r.every ? { every: r.every, unit: 'day' as const } : null, remind: null, pushToGoogle: false, shift: group };
  });
export const addRun = (r: Run) => {
  const group = Math.random().toString(36).slice(2);
  return shiftEvents(r, group).map(e => events.add(e));
};
export const runs = (): { group: string; list: Rec<CalEvent>[] }[] => {
  const by = new Map<string, Rec<CalEvent>[]>();
  for (const e of events.all) if (e.data.shift) by.set(e.data.shift, [...(by.get(e.data.shift) ?? []), e]);
  return [...by].map(([group, list]) => ({ group, list: list.sort((a, b) => a.data.day.localeCompare(b.data.day)) }))
    .filter(({ list }) => list.some(e => e.data.repeat || (e.data.endDay ?? e.data.day) >= today.value));
};
export const asRun = (list: readonly Rec<CalEvent>[]): Run => { const e = list[0].data; return { name: e.title, first: e.day, start: e.time ?? '09:00', end: e.endTime ?? '17:00', days: list.length, every: e.repeat?.every ?? null }; };
/** Changes a run that is there already. With the first day and length left alone each shift keeps its own day, so a swapped one stays swapped. Returns the way back. */
export const changeRun = (group: string, list: readonly Rec<CalEvent>[], r: Run) => {
  const was = asRun(list), moved = r.first !== was.first || r.days !== was.days, next = shiftEvents(r, group);
  const keep = list.slice(0, next.length);
  patchMany(keep.map((e, i) => {
    const day = moved ? next[i].day : e.data.day, { title, time, endTime, repeat } = next[i];
    return { id: e.id, data: { title, time, endTime, repeat, day, endDay: r.end <= r.start ? addDays(day, 1) : null } };
  }));
  const extra = list.slice(next.length).map(e => e.id), added = next.slice(list.length).map(e => events.add(e).id);
  remove(...extra);
  return () => { patchMany(keep.map(e => ({ id: e.id, data: { ...e.data } }))); restore(...extra); remove(...added); };
};
export const dropRun = (list: readonly Rec<CalEvent>[]) => { const ids = list.map(e => e.id); remove(...ids); return ids; };

/* ---------- The day ---------- */
export interface Brief {
  shifts: FeedItem[]; nextShift: FeedItem | null; events: FeedItem[]; bills: FeedItem[]; late: FeedItem[]; nextBill: FeedItem | null; workouts: FeedItem[]; nextWorkout: FeedItem | null;
}
const isGoal = (i: FeedItem) => /^goal: /i.test(i.title);
export const briefFrom = (all: FeedItem[], t: Day): Brief => {
  const on = all.filter(i => i.day <= t && (i.endDay ?? i.day) >= t), after = all.filter(i => i.day > t && !i.done);
  const of = (list: FeedItem[], type: string) => list.filter(i => typeOf(i) === type && !isGoal(i));
  const isEvent = (i: FeedItem) => i.page.id === 'calendar' && !isShift(i);
  return {
    shifts: on.filter(isShift), nextShift: after.find(isShift) ?? null,
    events: on.filter(isEvent),
    bills: of(on, 'bill'), late: of(all, 'bill').filter(i => i.day < t && i.mustDo && !i.done), nextBill: of(after, 'bill')[0] ?? null,
    workouts: of(on, 'exercise'), nextWorkout: of(after, 'exercise')[0] ?? null,
  };
};
export const brief = (t: Day) => briefFrom(datesBetween(addDays(t, -62), addDays(t, 62)), t);

/** "07:00 to 15:00", or the half of it that falls on this day when it runs over midnight or for days. */
export const hoursOn = (i: Pick<FeedItem, 'day' | 'endDay' | 'time' | 'endTime'>, t: Day): string => {
  const begins = i.day === t, last = (i.endDay ?? i.day) === t;
  const overnight = !!i.endDay && daysBetween(i.day, i.endDay) === 1;
  if (begins && i.time) return i.endTime ? `${i.time} to ${i.endTime}${last ? '' : overnight ? ' tomorrow' : ''}` : i.time;
  if (!begins && last && i.endTime) return `until ${i.endTime}`;
  return 'All day';
};
