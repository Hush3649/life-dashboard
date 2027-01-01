import { signal } from '@preact/signals';

/** A calendar day in the person's own time zone, written YYYY-MM-DD. */
export type Day = string;
export type Unit = 'day' | 'week' | 'month' | 'year';
export interface Repeat { every: number; unit: Unit; until?: Day | null }

const pad = (n: number) => String(n).padStart(2, '0');
export const toDay = (d: Date): Day => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Noon avoids every daylight-saving edge when stepping by days. */
export const fromDay = (day: Day): Date => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
export const isDay = (s: unknown): s is Day => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && toDay(fromDay(s)) === s;
export const addDays = (day: Day, n: number): Day => {
  const d = fromDay(day);
  d.setDate(d.getDate() + n);
  return toDay(d);
};
export const daysBetween = (a: Day, b: Day): number => Math.round((fromDay(b).getTime() - fromDay(a).getTime()) / 864e5);
/** Adds months and clamps to the last day, so 31 Jan + 1 month is 28 or 29 Feb. */
export const addMonths = (day: Day, n: number): Day => {
  const [y, m, d] = day.split('-').map(Number);
  const first = new Date(y, m - 1 + n, 1, 12);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0, 12).getDate();
  return toDay(new Date(first.getFullYear(), first.getMonth(), Math.min(d, last), 12));
};
/** Weeks start on Monday. */
export const weekStart = (day: Day): Day => addDays(day, -((fromDay(day).getDay() + 6) % 7));
export const monthStart = (day: Day): Day => `${day.slice(0, 7)}-01`;

/** The nth date of a repeating series (n = 0 is the start). Always counted from the start, so month ends do not drift. */
export const nth = (start: Day, r: Repeat, n: number): Day => {
  const k = n * Math.max(1, Math.floor(r.every));
  if (r.unit === 'day') return addDays(start, k);
  if (r.unit === 'week') return addDays(start, 7 * k);
  return addMonths(start, r.unit === 'month' ? k : 12 * k);
};

/** Every date of a series that falls in from..to, both included. */
export const occurrences = (start: Day, repeat: Repeat | null | undefined, from: Day, to: Day): Day[] => {
  if (!repeat) return start >= from && start <= to ? [start] : [];
  const end = repeat.until && repeat.until < to ? repeat.until : to;
  const approx = { day: 1, week: 7, month: 31, year: 366 }[repeat.unit] * Math.max(1, Math.floor(repeat.every));
  const out: Day[] = [];
  for (let n = Math.max(0, Math.floor(daysBetween(start, from) / approx) - 1); ; n++) {
    const d = nth(start, repeat, n);
    if (d > end) return out;
    if (d >= from) out.push(d);
  }
};

const fmt = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('en-GB', o);
  return (day: Day) => f.format(fromDay(day));
};
export const fmtShort = fmt({ day: 'numeric', month: 'short' });
export const fmtLong = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
export const fmtFull = fmt({ day: 'numeric', month: 'long', year: 'numeric' });
export const fmtMonth = fmt({ month: 'long', year: 'numeric' });
export const fmtWeekday = fmt({ weekday: 'short' });
export const fmtStamp = (ms: number) => new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(ms);

export const relative = (day: Day, today: Day): string => {
  const n = daysBetween(today, day);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n < 0) return `${-n} days ago`;
  if (n < 7) return fmt({ weekday: 'long' })(day);
  return day.slice(0, 4) === today.slice(0, 4) ? fmtShort(day) : fmtFull(day);
};
/** The same, for the middle of a sentence: "today", but still "Monday" and "13 Jan". */
export const relativeIn = (day: Day, today: Day) => relative(day, today).replace(/^(Today|Tomorrow|Yesterday)$/, w => w.toLowerCase());
export const describeRepeat = (r: Repeat | null | undefined): string =>
  !r ? 'Does not repeat' : r.every === 1 ? `Every ${r.unit}` : `Every ${r.every} ${r.unit}s`;

/** Today's date as a signal: components that read it redraw at midnight. */
export const today = signal<Day>(toDay(new Date()));
/** Ticks once a minute, for snoozes and "how long ago" text. */
export const now = signal(Date.now());
export const tick = () => {
  now.value = Date.now();
  today.value = toDay(new Date());
};
