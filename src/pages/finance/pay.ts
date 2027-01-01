/** Pay days: when they fall, which month gets an extra one, and the periods between them. */
import { addDays, addMonths, daysBetween, fmtMonth, fmtShort, fromDay, monthStart, nth, type Day, type Repeat } from '../../core/dates';

const at = (y: number, m: number, d: number): Day => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const weekday = (d: Day) => fromDay(d).getDay();
const mondayFrom = (d: Day): Day => addDays(d, (8 - weekday(d)) % 7);
export const easter = (y: number): Day => {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - (b >> 2) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * (c >> 2) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return at(y, Math.floor(n / 31), (n % 31) + 1);
};
const holidayCache = new Map<number, Set<Day>>();
/** England and Wales. One-off holidays, such as a coronation, are not known in advance. */
export const bankHolidays = (y: number): Set<Day> => {
  let s = holidayCache.get(y);
  if (!s) {
    const e = easter(y), xmas = weekday(at(y, 12, 25)), ny = at(y, 1, 1);
    s = new Set([
      weekday(ny) === 0 || weekday(ny) === 6 ? mondayFrom(ny) : ny, addDays(e, -2), addDays(e, 1),
      mondayFrom(at(y, 5, 1)), addDays(mondayFrom(at(y, 5, 25)), 0), mondayFrom(at(y, 8, 25)),
      ...(xmas === 6 ? [at(y, 12, 27), at(y, 12, 28)] : xmas === 0 ? [at(y, 12, 26), at(y, 12, 27)] : xmas === 5 ? [at(y, 12, 25), at(y, 12, 28)] : [at(y, 12, 25), at(y, 12, 26)]),
    ]);
    holidayCache.set(y, s);
  }
  return s;
};
export const isWorkday = (d: Day) => ![0, 6].includes(weekday(d)) && !bankHolidays(+d.slice(0, 4)).has(d);
export const workdayBefore = (d: Day): Day => { while (!isWorkday(d)) d = addDays(d, -1); return d; };

/** Like `occurrences`, but runs backwards from the start date as well. */
export const series = (start: Day, r: Repeat, from: Day, to: Day): Day[] => {
  const every = Math.max(1, Math.floor(r.every));
  const length = { day: 1, week: 7, month: 30.44, year: 365.25 }[r.unit] * every;
  const out: Day[] = [];
  for (let n = Math.floor(daysBetween(start, from) / length) - 1; ; n++) {
    const d = nth(start, { ...r, every }, n);
    if (d > to || (r.until && d > r.until)) return out;
    if (d >= from) out.push(d);
  }
};
export interface PayPlan { day: Day; repeat: Repeat | null; workdays: boolean }
export const payDates = (p: PayPlan, from: Day, to: Day): Day[] => {
  const raw = p.repeat ? series(p.day, p.repeat, from, addDays(to, 7)) : [p.day];
  return raw.map(d => (p.workdays ? workdayBefore(d) : d)).filter(d => d >= from && d <= to);
};
export const nextPay = (p: PayPlan, from: Day): Day | null => payDates(p, from, addDays(from, 800))[0] ?? null;

export interface PayMonth { month: Day; days: Day[]; extra: boolean }
/** Each month with its pay days. `extra` marks one with more than usual: for four-weekly pay, the month of the 13th pay. */
export const payMonths = (p: PayPlan, from: Day, count: number): PayMonth[] => {
  const cycle = !p.repeat ? 0 : p.repeat.unit === 'week' ? 7 * p.repeat.every : p.repeat.unit === 'day' ? p.repeat.every : 0;
  const usual = cycle ? Math.max(1, Math.floor(28 / cycle)) : Infinity;
  return [...Array(count).keys()].map(i => {
    const month = addMonths(monthStart(from), i);
    const days = payDates(p, month, addDays(addMonths(month, 1), -1));
    return { month, days, extra: days.length > usual };
  });
};
export const nextExtra = (p: PayPlan, from: Day): PayMonth | null => payMonths(p, from, 15).find(m => m.extra && m.days.at(-1)! >= from) ?? null;

export type PeriodMode = 'month' | 'pay';
export interface Period { from: Day; to: Day; label: string }
/** The period `back` steps before the one holding `day`. Without a pay plan, months are used. */
export const periodAt = (day: Day, mode: PeriodMode, plan: PayPlan | null, back = 0): Period => {
  if (mode === 'pay' && plan?.repeat) {
    const days = [...new Set(payDates(plan, addDays(day, -(back + 2) * 32 - (plan.repeat.unit === 'year' ? 800 * (back + 1) : 0)), addDays(day, 800)))];
    let i = days.findIndex(d => d > day) - 1;
    i -= back;
    if (i >= 0 && days[i + 1]) { const to = addDays(days[i + 1], -1); return { from: days[i], to, label: `${fmtShort(days[i])} to ${fmtShort(to)}` }; }
  }
  const from = addMonths(monthStart(day), -back);
  return { from, to: addDays(addMonths(from, 1), -1), label: fmtMonth(from) };
};
