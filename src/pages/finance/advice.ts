/** What could be saved, and where. Every figure comes from the person's own payments, never from what other people spend. */
import { addDays, addMonths, daysBetween, type Day } from '../../core/dates';
import { active, monthly, subs, timesAYear } from '../subscriptions/data';
import { accounts, cat, debtLeft, debts, entries, goals, goalSaved, incomes, isDismissed, payPlan, setBudget, shopKey, type Entry, type Goal } from './data';
import { challenges, costLeft } from './challenge';
import { foundSubs, goalPlan, isForSub } from './sums';
import { payDates } from './pay';
import type { Pence } from './money';

const WEEKS = 12, A_MONTH = 52 / 12;
/** Not things to trim: health and giving are the person's own business, and bills have their own page. */
const LEAVE = ['bills', 'finances', 'health', 'charity', 'family'];
const mean = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);
const perMonth = (r: { every: number; unit: 'day' | 'week' | 'month' | 'year' }) => timesAYear(r) / 12;

export type Level = 'easy' | 'steady' | 'bold';
export interface Habit { key: string; name: string; cat: string; visits: number; month: Pence; each: Pence }
export interface Cut { id: string; name: string; now: Pence; aim: Pence; save: Pence; shops: Habit[]; goal: boolean }
export interface Spending { weeks: number; from: Day; to: Day; cats: { id: string; weekly: number[] }[]; habits: Habit[]; variable: Pence; steady: Habit[]; oneOffs: Entry[]; oneOffMonth: Pence }

/** Spending outside bills over the last whole weeks, sorted into what repeats, what was a one-off and what could bend. */
export const spending = (): Spending | null => {
  const dated = entries.value.filter(t => t.source !== 'typed');
  if (!dated.length) return null;
  const to = dated[0].day, weeks = Math.min(WEEKS, Math.floor((daysBetween(dated.at(-1)!.day, to) + 1) / 7));
  if (weeks < 4) return null;
  const from = addDays(to, 1 - weeks * 7);
  const fixed = subs.all.map(r => r.data), found = new Set(foundSubs().flatMap(f => f.ids)), owed = debts.all.map(d => shopKey(d.data.name));
  const list = entries.value.filter(t => t.day >= from && t.day <= to && t.kind === 'spend' && !found.has(t.id) && !owed.includes(t.key) && !fixed.some(s => isForSub(t, s)));
  const byShop = new Map<string, Entry[]>();
  for (const t of list) byShop.set(t.key, [...(byShop.get(t.key) ?? []), t]);
  const habit = (key: string, l: Entry[]): Habit => { const sum = -l.reduce((n, t) => n + t.amount, 0); return { key, name: l[0].shown, cat: l[0].cat, visits: l.length, month: Math.round((sum / weeks) * A_MONTH), each: Math.round(sum / l.length) }; };
  const out: Spending = { weeks, from, to, cats: [], habits: [], variable: 0, steady: [], oneOffs: [], oneOffMonth: 0 };
  const cats = new Map<string, number[]>();
  for (const [key, l] of byShop) {
    const sizes = l.map(t => -t.amount), big = Math.max(...sizes);
    if (l[0].cat === 'bills' || l[0].cat === 'finances') { out.variable += habit(key, l).month; continue; }
    // One large payment to somewhere that is not seen again says nothing about a usual week.
    if (l.length === 1 && big >= 5000) { out.oneOffs.push(l[0]); continue; }
    // About the same amount most weeks, and not a shop: a lesson, a share of something, a person. It is counted, not questioned.
    if (l.length >= weeks / 2 && Math.min(...sizes) >= Math.max(2000, big * 0.7) && l[0].cat === 'general') { out.steady.push(habit(key, l)); continue; }
    out.habits.push(habit(key, l));
    for (const t of l) { const w = cats.get(t.cat) ?? Array(weeks).fill(0); w[Math.floor(daysBetween(from, t.day) / 7)] -= t.amount; cats.set(t.cat, w); }
  }
  out.cats = [...cats].map(([id, weekly]) => ({ id, weekly }));
  out.habits.sort((a, b) => b.month - a.month);
  out.oneOffMonth = Math.round((-out.oneOffs.reduce((n, t) => n + t.amount, 0) / weeks) * A_MONTH);
  return out;
};
/**
 * The aim is what the person already managed in their own quieter weeks, so it is known to be possible:
 * easy goes half way to the quieter half of their weeks, steady all the way, bold to the quietest quarter.
 */
export const aimFor = (weekly: number[], level: Level, id: string): number => {
  const all = mean(weekly), low = [...weekly].sort((a, b) => a - b), calm = mean(low.slice(0, Math.ceil(low.length / 2)));
  const aim = level === 'easy' ? (all + calm) / 2 : level === 'steady' ? calm : mean(low.slice(0, Math.ceil(low.length / 4)));
  // Nobody can live on a week with no food shop, so groceries never drop far.
  return Math.max(aim, all * (id === 'groceries' ? 0.85 : 0.35));
};
const mine = (from: string) => goals.all.find(g => g.data.from === from && goalSaved(g) < g.data.target);
export const cuts = (s: Spending, level: Level): Cut[] => s.cats.filter(c => !LEAVE.includes(c.id)).map(c => {
  const now = Math.round(mean(c.weekly) * A_MONTH), aim = Math.round((aimFor(c.weekly, level, c.id) * A_MONTH) / 100) * 100;
  return { id: `cut:${c.id}`, name: cat(c.id).name, now, aim, save: now - aim, shops: s.habits.filter(h => h.cat === c.id).slice(0, 3), goal: !!mine(`cut:${c.id}`) };
}).filter(c => c.save >= 500 && !isDismissed(c.id)).sort((a, b) => b.save - a.save);

export interface Advice {
  /** All a month. */
  income: Pence; bills: Pence; debts: Pence; steady: Pence; everyday: Pence; oneOffs: Pence; challenge: Pence; saving: Pence;
  /** What is left now, before any change. It can be below zero. */
  free: Pence; cuts: Cut[]; trim: Pence;
  /** The most that looks sensible to add, a month and each time pay arrives. */
  best: Pence; each: Pence; unit: 'pay day' | 'month'; payDays: number; spend: Spending;
}
export const advice = (t: Day, level: Level): Advice | null => {
  const spend = spending(), income = Math.round(incomes.all.reduce((n, r) => n + (r.data.repeat ? r.data.amount * perMonth(r.data.repeat) : 0), 0));
  if (!spend || !income) return null;
  const plan = payPlan(), payDays = plan?.repeat ? timesAYear(plan.repeat) : 12, all = cuts(spend, level);
  const bills = active().reduce((n, r) => n + monthly(r.data), 0) + foundSubs().reduce((n, f) => n - f.amount * perMonth(f.repeat), 0) + spend.variable;
  const owe = debts.all.reduce((n, d) => n + Math.min(debtLeft(d), d.data.minimum), 0);
  const everyday = spend.cats.reduce((n, c) => n + mean(c.weekly) * A_MONTH, 0);
  const steady = spend.steady.reduce((n, h) => n + h.month, 0);
  const challenge = challenges(t).reduce((n, c) => n + costLeft(c) / 12, 0);
  const saving = goals.all.filter(g => goalSaved(g) < g.data.target).reduce((n, g) => n + (g.data.regular * payDays) / 12, 0);
  const free = Math.round(income - bills - owe - everyday - steady - spend.oneOffMonth - challenge - saving);
  const trim = all.reduce((n, c) => n + c.save, 0);
  // A tenth of what is spare is left alone, because no month goes to plan.
  const best = Math.max(0, (free > 0 ? free * 0.9 : free) + trim);
  const each = Math.floor((best * 12) / payDays / 500) * 500;
  return { income, bills: Math.round(bills), debts: owe, steady, everyday: Math.round(everyday), oneOffs: spend.oneOffMonth, challenge: Math.round(challenge), saving: Math.round(saving), free, cuts: all, trim, best: Math.round((each * payDays) / 12), each, unit: plan ? 'pay day' : 'month', payDays, spend };
};
/** Savings day by day for a year: what is put by now, the challenge, regular goals, and `each` on every pay day on top. */
export const grow = (t: Day, start: Pence, each: Pence, days = 365): Pence[] => {
  const plan = payPlan(), regular = goals.all.filter(g => goalSaved(g) < g.data.target).map(g => ({ left: g.data.target - goalSaved(g), each: g.data.regular }));
  const on = new Set(plan ? payDates(plan, addDays(t, 1), addDays(t, days)) : [...Array(Math.ceil(days / 30)).keys()].map(n => addMonths(t, n + 1)));
  const daily = challenges(t);
  let sum = start;
  return [...Array(days + 1).keys()].map(i => {
    const d = addDays(t, i);
    if (i) for (const c of daily) { const n = c.today + daysBetween(c.last, d); if (d > c.last && n <= c.length) sum += n; }
    if (i && on.has(d)) { sum += each; for (const g of regular) { const a = Math.min(g.left, g.each); g.left -= a; sum += a; } }
    return sum;
  });
};

/* ---------- Turning a suggestion into a goal ---------- */
export interface Idea { id: string; name: string; why: string; target: Pence; regular: Pence; ready: Day | null }
const nice = (p: Pence) => Math.ceil(p / 5000) * 5000;
/** Things worth saving for that fit the amount, each with the day it would be ready. */
export const ideas = (t: Day, a: Advice): Idea[] => {
  if (!a.each) return [];
  const must = a.bills + a.debts, make = (id: string, name: string, why: string, target: Pence): Idea => ({ id, name, why, target, regular: a.each, ready: goalPlan({ target, by: null, regular: a.each }, 0, t).done });
  return [
    make('idea:month', 'One month of bills', 'Kept back, so a bad month is not an emergency.', nice(must)),
    make('idea:three', 'Three months of bills', 'The usual size for an emergency fund.', nice(must * 3)),
    make('idea:year', 'A year of this', 'Whatever you like: a holiday, a car, a deposit.', a.each * Math.round(a.payDays)),
  ].filter(i => !mine(i.id));
};
export const startGoal = (t: Day, d: Pick<Goal, 'name' | 'target' | 'regular'> & Partial<Goal>) => goals.add({ start: 0, startDay: t, by: null, pot: null, ...d });
/** One tap: a goal for a year of what the trim saves, and a monthly limit on that category to hold it. Returns how to undo it. */
export const goalFromCut = (t: Day, c: Cut, a: Advice) => {
  const id = c.id.slice(4), before = cat(id), each = Math.max(100, Math.round((c.save * 12) / a.payDays / 100) * 100), target = each * Math.round(a.payDays);
  const g = startGoal(t, { name: `Less on ${c.name.toLowerCase()}`, target, regular: each, by: goalPlan({ target, by: null, regular: each }, 0, t).done, from: c.id });
  setBudget(before, c.aim);
  return () => { goals.remove(g.id); setBudget(before, before.budget); };
};
/** Half as often at one place. */
export const goalFromHabit = (t: Day, h: Habit, a: Advice) => {
  const each = Math.max(100, Math.round((h.month * 6) / a.payDays / 100) * 100), target = each * Math.round(a.payDays);
  return startGoal(t, { name: `Half as much at ${h.name}`, target, regular: each, by: goalPlan({ target, by: null, regular: each }, 0, t).done, from: `habit:${h.key}` });
};
export const hasHabitGoal = (h: Habit) => !!mine(`habit:${h.key}`);
/** Shops and places outside bills and the food shop, dearest first. */
export const places = (s: Spending) => s.habits.filter(h => !LEAVE.includes(h.cat) && h.visits >= 3 && h.month >= 500 && !isDismissed(`habit:${h.key}`));
export const potNames = () => accounts.all.filter(a => a.data.type !== 'everyday').map(a => a.data.name);
