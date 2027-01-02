/** A rough amount to spend today, leaving out bills, and how past days went. */
import { addDays, today, type Day } from '../../core/dates';
import { getRec, put, recordsOf } from '../../core/store';
import { debts, entries, fin, fromBillsPot, putBy, shopKey, type Entry } from './data';
import { subs } from '../subscriptions/data';
import { aimFor, spending } from './advice';
import { flows, foundSubs, isForSub, safeToSpend } from './sums';
import type { Pence } from './money';

/** Bills, debts and regular payments to people. They are set aside before the day's amount is worked out, so they never use it up. */
export const isSetAside = () => {
  const found = new Set(foundSubs().flatMap(f => f.ids)), fixed = subs.all.map(r => r.data), owed = new Set(debts.all.map(d => shopKey(d.data.name))), people = new Set(spending()?.steady.map(h => h.key));
  // A bank also calls small things bills, such as a parking or vending machine, so only larger ones are taken at its word.
  return (t: Entry) => found.has(t.id) || owed.has(t.key) || people.has(t.key) || fromBillsPot(t.id) || (t.cat === 'bills' && t.amount <= -1500) || fixed.some(s => isForSub(t, s));
};
/** What was spent on a day, without bills. */
export const spentOn = (day: Day): Entry[] => { const aside = isSetAside(); return entries.value.filter(t => t.day === day && t.kind === 'spend' && t.amount < 0 && !aside(t)); };
const sumOf = (l: Entry[]): Pence => l.reduce((n, t) => n - t.amount, 0);

export interface DayBudget {
  /** For the whole day, and what is left of it. Below zero means it has gone over. */
  budget: Pence; spent: Pence; left: Pence; list: Entry[];
  /** What each day could take until pay, and what a usual day costs. The lower of the two is the suggestion. When the
   *  account cannot cover even a careful day but savings can, a careful day is suggested, and `fromSavings` is what that takes. */
  afford: Pence; usual: Pence | null; own: boolean; fromSavings: Pence;
  /** Each day after today until pay, if nothing more is spent. */
  after: Pence | null; pay: Day; days: number;
}
export const dayBudget = (t: Day): DayBudget | null => {
  const safe = safeToSpend(t), own = fin('dayBudget');
  if (!safe) return null;
  const s = spending(), list = spentOn(t), spent = sumOf(list);
  // Pay due today that has not landed yet is part of what there is to spend.
  const landing = flows(t, t).filter(f => f.kind === 'pay' || f.kind === 'income').reduce((n, f) => n + f.amount, 0);
  // Bills with no set amount, and people paid most weeks, have no dates to go by, so their share of the time left is kept back.
  const aside = s ? ((s.variable + s.steady.reduce((n, h) => n + h.month, 0)) * 12 / 365) * safe.days : 0;
  const pool = safe.total + landing - aside;
  const afford = Math.max(0, Math.floor((pool + spent) / safe.days));
  const usual = s ? Math.round(s.cats.reduce((n, c) => n + c.weekly.reduce((a, b) => a + b, 0), 0) / (s.weeks * 7)) : null;
  // A careful day is one from the quieter half of the person's own weeks.
  const careful = s ? Math.round(s.cats.reduce((n, c) => n + aimFor(c.weekly, 'steady', c.id), 0) / 7) : 0;
  const gap = Math.max(0, Math.ceil(careful * safe.days - spent - pool)), lean = own === null && afford < careful && gap <= putBy();
  // Whole pounds: it is a rough guide. Small change is kept when that is all there is.
  const pick = lean ? careful : Math.min(afford, usual ?? afford), budget = own ?? (pick >= 500 ? Math.floor(pick / 100) * 100 : pick);
  return { budget, spent, left: budget - spent, list, afford, usual, own: own !== null, fromSavings: lean ? gap : 0, after: safe.days > 1 ? Math.max(0, Math.floor((budget * safe.days - spent) / (safe.days - 1))) : null, pay: safe.pay, days: safe.days };
};

/* ---------- Kept for each day, so that past days can be looked back on ---------- */
const KIND = 'fin-day';
const kept = (day: Day): Pence | null => { recordsOf(KIND); const r = getRec(`${KIND}:${day}`); return r && !r.deletedAt && !r.purged ? r.data.budget : null; };
/** Call outside drawing. Small moves are not written, or every payment would sync a new figure. */
export const keepDay = (t: Day, budget: Pence) => { const was = kept(t); if (was === null || Math.abs(was - budget) >= 100) put(KIND, `${KIND}:${t}`, { budget }); };
/** For notes and habits: the budget and the spending of any day, or null if no budget was known for it. */
export const dayMoney = (day: Day): { budget: Pence; spent: Pence } | null => {
  const budget = day === today.value ? dayBudget(day)?.budget ?? kept(day) : kept(day);
  return budget === null ? null : { budget, spent: sumOf(spentOn(day)) };
};
/** The last seven days, oldest first. */
export const week = (t: Day) => [6, 5, 4, 3, 2, 1, 0].map(n => { const day = addDays(t, -n); return { day, money: dayMoney(day) }; });
