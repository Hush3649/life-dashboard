import { collection, type Rec } from '../../core/store';
import { addDays, daysBetween, describeRepeat, fmtFull, occurrences, toDay, type Day, type Repeat } from '../../core/dates';
import type { DateItem } from '../../core/registry';

export interface Countdown {
  title: string;
  day: Day;
  /** HH:MM, or null for the whole day. */
  time: string | null;
  notes: string;
  repeat: Repeat | null;
  /** Where the progress bar starts for the first date. Later repeats start at the one before. */
  from: Day;
  /** Days before to remind, or null for none. */
  remind: number | null;
  /** Dates that had already passed when a repeating countdown was last changed, so its history survives edits. */
  past: Day[];
  /** The last date the "how did it go" card was answered for. */
  reviewed: Day | null;
}
export const countdowns = collection<Countdown>('countdown');
export const blankCountdown = (today: Day): Countdown => ({ title: '', day: '', time: null, notes: '', repeat: null, from: today, remind: 1, past: [], reviewed: null });

/** The moment it arrives, in local time. */
export const startOf = (day: Day, time: string | null): number => {
  const [y, m, d] = day.split('-').map(Number);
  const [h, min] = (time ?? '00:00').split(':').map(Number);
  return new Date(y, m - 1, d, h, min).getTime();
};
/** It counts as "now" all day, or for an hour when it has a time. After that it is history. */
const endOf = (day: Day, time: string | null) => (time ? startOf(day, time) + 36e5 : startOf(addDays(day, 1), null));

const stepDays = (r: Repeat) => ({ day: 1, week: 7, month: 31, year: 366 })[r.unit] * Math.max(1, r.every);

/** The date being counted down to, or null once there are none left. */
export const nextDay = (c: Countdown, at: number): Day | null => {
  if (!c.repeat) return endOf(c.day, c.time) > at ? c.day : null;
  const from = [c.day, addDays(toDay(new Date(at)), -1)].sort()[1];
  return occurrences(c.day, c.repeat, from, addDays(from, stepDays(c.repeat) + 2)).find(d => endOf(d, c.time) > at) ?? null;
};
export interface State { day: Day; target: number; here: boolean; progress: number }
export const stateOf = (r: Rec<Countdown>, at: number): State | null => {
  const c = r.data;
  const day = nextDay(c, at);
  if (!day) return null;
  const target = startOf(day, c.time);
  const before = c.repeat && day > c.day ? occurrences(c.day, c.repeat, addDays(day, -stepDays(c.repeat) - 1), addDays(day, -1)).at(-1) : undefined;
  // Counting from the day it was made means from that minute, so the bar starts empty.
  const first = c.from === toDay(new Date(r.createdAt)) ? r.createdAt : startOf(c.from, null);
  const begin = before ? startOf(before, c.time) : first;
  const progress = at >= target ? 1 : target <= begin ? 0 : Math.max(0, Math.min(1, (at - begin) / (target - begin)));
  return { day, target, here: at >= target, progress };
};
/** Dates gone by since this was made, newest first. */
export const pastOf = (r: Rec<Countdown>, at: number): Day[] => {
  const c = r.data;
  if (!c.repeat) return endOf(c.day, c.time) <= at ? [c.day] : [];
  const since = [c.day, toDay(new Date(r.createdAt))].sort()[1];
  const gone = occurrences(c.day, c.repeat, since, toDay(new Date(at))).filter(d => endOf(d, c.time) <= at);
  return [...new Set([...c.past, ...gone])].sort().reverse();
};
/** Saves changes without losing the dates a repeating countdown has already been through. */
export const saveCountdown = (id: string, data: Countdown, at: number) => {
  const old = countdowns.get(id);
  if (!old) return;
  countdowns.patch(id, { ...data, past: old.data.repeat ? pastOf(old, at) : old.data.past });
};

export interface Left { days: number; hours: number; minutes: number; seconds: number }
/** Whole calendar days first, so a clock change never turns "3 days" into "2 days 23 hours". */
export const timeLeft = (at: number, target: number): Left => {
  if (target <= at) return { days: 0, hours: 0, minutes: 0, seconds: 0 };
  const now = new Date(at);
  const plus = (n: number) => { const d = new Date(now); d.setDate(d.getDate() + n); return d.getTime(); };
  let days = Math.max(0, daysBetween(toDay(now), toDay(new Date(target))));
  while (days > 0 && plus(days) > target) days--;
  const s = Math.floor((target - plus(days)) / 1000);
  return { days, hours: Math.floor(s / 3600), minutes: Math.floor(s / 60) % 60, seconds: s % 60 };
};

/** Soonest first, without the ones that are over. */
export const upcoming = (at: number) =>
  countdowns.all.flatMap(r => { const s = stateOf(r, at); return s ? [{ r, s }] : []; }).sort((a, b) => a.s.target - b.s.target || a.r.createdAt - b.r.createdAt);
export const history = (at: number) =>
  countdowns.all.flatMap(r => pastOf(r, at).map(day => ({ r, day }))).sort((a, b) => b.day.localeCompare(a.day) || b.r.createdAt - a.r.createdAt);

export const countdownDates = (from: Day, to: Day): DateItem[] =>
  countdowns.all.flatMap(r => occurrences(r.data.day, r.data.repeat, from, to).map(day => ({
    id: r.id, title: r.data.title, day, time: r.data.time ?? undefined, note: r.data.notes || undefined,
    remind: r.data.remind === null ? undefined : [...new Set([0, r.data.remind])],
  })));

export const exportRows = (at: number): (string | null)[][] => [
  ['Title', 'Date', 'Time', 'Repeats', 'Status', 'Notes'],
  ...upcoming(at).map(({ r, s }) => [r.data.title, s.day, r.data.time, r.data.repeat ? describeRepeat(r.data.repeat) : 'No', 'Coming up', r.data.notes]),
  ...history(at).map(({ r, day }) => [r.data.title, day, r.data.time, r.data.repeat ? describeRepeat(r.data.repeat) : 'No', 'Past', r.data.notes]),
];
export const asText = (at: number) =>
  upcoming(at).map(({ r, s }) => `${r.data.title}: ${fmtFull(s.day)}${r.data.time ? ` at ${r.data.time}` : ''}${s.here ? ' (now)' : ` (${timeLeft(at, s.target).days} days)`}`).join('\n');
