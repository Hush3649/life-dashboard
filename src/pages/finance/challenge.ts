/** The penny challenge: 1p on the first day, 2p on the second, and so on for a year. It is found in the bank's own pot transfers. */
import { computed } from '@preact/signals';
import { addDays, daysBetween, type Day } from '../../core/dates';
import { entries } from './data';
import type { Pence } from './money';

export interface Challenge { name: string; /** The day 1p was due. */ start: Day; end: Day; length: number; /** The newest day it was paid, and how much that day. */ last: Day; today: Pence }
const upTo = (n: number) => (n * (n + 1)) / 2;
/** What should be in it by now, what is still to go in, and what a whole one comes to. */
export const saved = (c: Challenge): Pence => upTo(c.today);
export const costLeft = (c: Challenge): Pence => upTo(c.length) - upTo(c.today);
export const whole = (c: Challenge): Pence => upTo(c.length);

/** Each pot's newest payment that carries on a run going up by a penny a day, or that starts one again. */
const found = computed<Challenge[]>(() => {
  const pots = new Map<string, Map<Day, Set<Pence>>>();
  // By the exact name: "Saving Challenge (2026)" and "(2027)" are two pots, although the shop matcher drops the year.
  for (const t of entries.value) if (t.kind === 'move' && t.amount < 0 && t.amount >= -366) {
    const days = pots.get(t.name) ?? new Map<Day, Set<Pence>>();
    days.set(t.day, (days.get(t.day) ?? new Set<Pence>()).add(-t.amount));
    pots.set(t.name, days);
  }
  const out: Challenge[] = [];
  for (const [name, days] of pots) {
    const order = [...days.keys()].sort((a, b) => b.localeCompare(a));
    const runs = (day: Day, n: number) => [1, 2, 3, 4, 5, 6, 7].filter(k => days.get(addDays(day, -k))?.has(n - k)).length;
    const starts = (day: Day, n: number) => n <= 3 && (/challenge|penny|1p/i.test(name) || [365, 366].some(x => days.get(addDays(day, -n))?.has(x)));
    for (const day of order.slice(0, 4)) {
      const n = [...days.get(day)!].sort((a, b) => b - a).find(x => runs(day, x) >= 3 || starts(day, x));
      if (!n) continue;
      const start = addDays(day, 1 - n);
      out.push({ name, start, end: addDays(start, 364), length: 365, last: day, today: n });
      break;
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
});
/** The ones still running. One that has missed more than a week has been stopped. */
export const challenges = (t: Day) => found.value.filter(c => c.today < c.length && daysBetween(c.last, t) <= 7);
