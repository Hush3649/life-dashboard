/** Forecasts, patterns and payoff plans. Plain calculations over the saved records. */
import { computed } from '@preact/signals';
import { addDays, addMonths, daysBetween, fmtShort, fromDay, monthStart, type Day, type Repeat } from '../../core/dates';
import type { Rec } from '../../core/store';
import { active, nextRenewal, onTrial, renewals, subs, unpaid, yearly, type Sub } from '../subscriptions/data';
import { between, cat, debtLeft, debts, entries, fin, fromBillsPot, goals, goalSaved, inBillsPots, incomes, isDismissed, mainPay, moves, payPlan, planned, putBy, shopKey, shopOf, spendable, totals, type Entry, type Income, type Scenario } from './data';
import { money, pounds, type Pence } from './money';
import { challenges } from './challenge';
import { nextExtra, nextPay, payDates, periodAt, series, type PeriodMode } from './pay';

/* ---------- Which statement lines belong to what ---------- */
const near = (a: Pence, b: Pence, share: number) => Math.abs(a - b) <= Math.abs(b) * share;
export const isForSub = (t: Entry, s: Sub) => {
  if (t.amount >= 0) return false;
  const key = s.shop ?? shopKey(s.name);
  return (t.key === key || (key.length >= 4 && t.key.startsWith(`${key} `))) && near(-t.amount, s.price, 0.35);
};
/** Pay typed in as "Pay" arrives under the employer's name and is rarely the exact amount, so without a known name a near amount is enough. */
const isForIncome = (t: Entry, i: Income) => t.amount > 0 && (i.shop ? t.key === i.shop && near(t.amount, i.amount, 0.6) : t.key === shopKey(i.name) || (t.kind === 'income' && near(t.amount, i.amount, 0.25)));
/** Already on the statement within a few days of when it was due, so it must not be counted again. */
const seen = (day: Day, ok: (t: Entry) => boolean) => between(addDays(day, -4), addDays(day, 4)).some(ok);

/* ---------- Usual everyday spending ---------- */
export interface Everyday { perDay: number; days: number; set: boolean }
/** Average spending a day, over the last 12 weeks of statements, leaving out the bills that are forecast by themselves. */
export const everyday = (): Everyday | null => {
  const set = fin('everyday');
  if (set !== null) return { perDay: (set * 12) / 365, days: 0, set: true };
  const all = entries.value;
  const dated = all.filter(t => t.source !== 'typed');
  if (!dated.length) return null;
  const last = dated[0].day, first = dated.at(-1)!.day;
  const from = first > addDays(last, -83) ? first : addDays(last, -83);
  const days = daysBetween(from, last) + 1;
  if (days < 14) return null;
  const fixed = subs.all.map(r => r.data), owed = debts.all.map(d => shopKey(d.data.name)), found = new Set(foundSubs().flatMap(f => f.ids));
  const spent = all.filter(t => t.day >= from && t.day <= last && t.kind === 'spend' && !fixed.some(s => isForSub(t, s)) && !found.has(t.id) && !owed.includes(t.key));
  return { perDay: Math.max(0, -spent.reduce((n, t) => n + t.amount, 0) / days), days, set: false };
};

/* ---------- Forecast ---------- */
export type FlowKind = 'pay' | 'income' | 'bill' | 'debt' | 'plan' | 'saving';
export interface Flow { day: Day; amount: Pence; name: string; kind: FlowKind; id: string; /** Paid out of a bills pot, not the main account. */ pot?: boolean }
export const debtDue = (d: { due: Day; paidTo: Day | null }, from: Day, to: Day): Day[] => series(d.due, { every: 1, unit: 'month' }, d.paidTo && d.paidTo >= from ? addDays(d.paidTo, 1) : from, to);
type WhatIf = Omit<Scenario, 'name'>;
export const NOTHING: WhatIf = { payPct: 0, everydayPct: 0, monthly: 0, once: 0, onceDay: null, cancel: [] };

/** Every known amount from `from` to `to`. Anything due in the last few days that is already on a statement is left out. */
export const flows = (from: Day, to: Day, w: WhatIf = NOTHING): Flow[] => {
  const out: Flow[] = [];
  const main = mainPay();
  for (const r of incomes.all) {
    const i = r.data;
    const amount = Math.round(i.amount * (r.id === main?.id ? 1 + w.payPct / 100 : 1));
    for (const day of payDates(i, from, to)) if (!(daysBetween(from, day) <= 4 && seen(day, t => isForIncome(t, i)))) out.push({ day, amount, name: i.name, kind: r.id === main?.id ? 'pay' : 'income', id: r.id });
  }
  for (const r of active()) {
    if (w.cancel.includes(r.id)) continue;
    const s = r.data;
    const late = unpaid(s, addDays(from, -1)).map(() => from);
    const due = renewals(s, from, to).filter(d => (s.auto ? !(daysBetween(from, d) <= 4 && seen(d, t => isForSub(t, s))) : !(s.paidTo && d <= s.paidTo)));
    const pot = entries.value.some(t => isForSub(t, s) && fromBillsPot(t.id));
    for (const day of [...late, ...due]) out.push({ day, amount: -s.price, name: s.name, kind: 'bill', id: r.id, pot });
  }
  // Regular payments seen on statements count even before they are added to Subscriptions, or rent would be missing from every forecast.
  for (const f of foundSubs()) for (const day of series(f.day, f.repeat, from > f.day ? from : addDays(f.day, 1), to))
    if (!(daysBetween(from, day) <= 4 && seen(day, t => f.ids.includes(t.id)))) out.push({ day, amount: f.amount, name: f.name, kind: 'bill', id: f.id, pot: f.ids.some(fromBillsPot) });
  for (const d of debts.all) {
    let left = debtLeft(d);
    for (const day of debtDue(d.data, from, to)) {
      const amount = Math.min(left, d.data.minimum);
      if (amount > 0) out.push({ day, amount: -amount, name: d.data.name, kind: 'debt', id: d.id });
      left -= amount;
    }
  }
  for (const r of planned.all) for (const day of r.data.repeat ? series(r.data.day, r.data.repeat, from > r.data.day ? from : r.data.day, to) : r.data.day >= from && r.data.day <= to ? [r.data.day] : [])
    out.push({ day, amount: r.data.amount, name: r.data.name, kind: 'plan', id: r.id });
  const plan = payPlan();
  const savingDays = plan ? payDates(plan, from, to) : series(monthStart(from), { every: 1, unit: 'month' }, addDays(from, 1), to);
  for (const g of goals.all) {
    let left = g.data.target - goalSaved(g);
    for (const day of savingDays) {
      const amount = Math.min(left, g.data.regular);
      if (amount > 0) out.push({ day, amount: -amount, name: g.data.name, kind: 'saving', id: g.id });
      left -= amount;
    }
  }
  for (const c of challenges(from)) for (let day = addDays(c.last, 1), n = c.today + 1; day <= to && n <= c.length; day = addDays(day, 1), n++)
    if (day >= from) out.push({ day, amount: -n, name: c.name, kind: 'saving', id: 'challenge' });
  // Money given a place by the split leaves on pay day, less whatever has been moved already.
  const split = fin('split');
  if (split?.amount) for (const day of savingDays) if (day >= split.since) {
    const left = split.amount - moves.all.filter(m => m.data.period === day).reduce((n, m) => n + m.data.amount, 0);
    if (left > 0) out.push({ day, amount: -left, name: 'Put aside, as you planned', kind: 'saving', id: 'split' });
  }
  if (w.monthly) for (const day of series(monthStart(from), { every: 1, unit: 'month' }, addDays(from, 1), to)) out.push({ day, amount: w.monthly, name: 'What if, each month', kind: 'plan', id: 'what-if' });
  if (w.once && w.onceDay && w.onceDay >= from && w.onceDay <= to) out.push({ day: w.onceDay, amount: w.once, name: 'What if, once', kind: 'plan', id: 'what-if' });
  return out.sort((a, b) => a.day.localeCompare(b.day) || b.amount - a.amount);
};
export interface Point { day: Day; balance: Pence }
export interface Forecast { points: Point[]; flows: Flow[]; low: Point; end: Pence }
/** The balance at the end of each day, with bills pots, since the bills below come out of them. Everyday spending is spread evenly from tomorrow. */
export const forecast = (from: Day, days: number, w: WhatIf = NOTHING): Forecast => {
  const to = addDays(from, days);
  const list = flows(from, to, w);
  const byDay = new Map<Day, Pence>();
  for (const f of list) byDay.set(f.day, (byDay.get(f.day) ?? 0) + f.amount);
  const daily = (everyday()?.perDay ?? 0) * (1 + w.everydayPct / 100);
  let fixed = spendable() + inBillsPots();
  const points: Point[] = [];
  for (let i = 0, d = from; i <= days; i++, d = addDays(d, 1)) {
    fixed += byDay.get(d) ?? 0;
    points.push({ day: d, balance: Math.round(fixed - daily * i) });
  }
  return { points, flows: list, low: points.reduce((m, p) => (p.balance < m.balance ? p : m)), end: points.at(-1)!.balance };
};

/** What will be left once next month's subscriptions and bills have gone out. */
export const afterNextMonth = (t: Day) => {
  const next = addMonths(monthStart(t), 1), end = addDays(addMonths(next, 1), -1);
  const list = flows(t, end);
  const add = (ok: (f: Flow) => boolean) => list.filter(ok).reduce((n, f) => n + f.amount, 0);
  const coming = add(f => f.amount > 0 && f.kind !== 'plan'), billsNow = add(f => f.kind === 'bill' && f.day < next), billsNext = add(f => f.kind === 'bill' && f.day >= next);
  const pays = list.filter(f => f.amount > 0 && f.kind !== 'plan');
  const other = add(f => f.kind === 'debt' || f.kind === 'saving' || f.kind === 'plan');
  const usual = -Math.round((everyday()?.perDay ?? 0) * daysBetween(t, end));
  const now = spendable(), pot = inBillsPots(), left = now + pot + coming + billsNow + billsNext + other;
  return { next, end, now, pot, pays, bills: list.filter(f => f.kind === 'bill'), coming, billsNow, billsNext, other, usual, left, leftAfterUsual: left + usual };
};
/** What can be spent before the next pay day without touching bills, savings or the cushion. */
export const safeToSpend = (t: Day) => {
  const plan = payPlan();
  const pay = plan && nextPay(plan, addDays(t, 1));
  if (!pay) return null;
  const due = flows(t, addDays(pay, -1)).filter(f => f.amount < 0), add = (l: Flow[]) => l.reduce((n, f) => n + f.amount, 0);
  // Bills that a pot pays only touch the main account once the pot is empty.
  const going = add(due.filter(f => !f.pot)) + Math.min(0, inBillsPots() + add(due.filter(f => f.pot)));
  const total = spendable() + going - fin('cushion');
  const days = Math.max(1, daysBetween(t, pay));
  return { pay, days, total, perDay: Math.floor(Math.max(0, total) / days) };
};
/** What nobody needs before pay day: safe to spend, less the everyday spending that will happen anyway. */
export const spare = (t: Day) => {
  const safe = safeToSpend(t), e = everyday();
  return safe && e ? { ...safe, usual: Math.round(e.perDay * safe.days), left: Math.round(safe.total - e.perDay * safe.days) } : null;
};

/* ---------- Repeating payments found on statements ---------- */
export interface Found { key: string; name: string; amount: Pence; repeat: Repeat; day: Day; times: number; cat: string; /** The payments it was found from. */ ids: string[] }
const middle = (l: number[]) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
const cycleOf = (gaps: number[], sameBill: boolean): Repeat | null => {
  const m = middle(gaps), mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const steady = (by: number) => gaps.every(g => Math.abs(g - m) <= by);
  if (m >= 350 && m <= 380) return { every: 1, unit: 'year' };
  // Two are enough for a household bill of exactly the same amount a month apart.
  if (gaps.length < 2) return sameBill && m >= 28 && m <= 31 ? { every: 1, unit: 'month' } : null;
  if (m === 7 && steady(2)) return { every: 1, unit: 'week' };
  if (m >= 13 && m <= 15 && steady(3)) return { every: 2, unit: 'week' };
  // Four-weekly and monthly look alike over a short run: the average gap settles it.
  if (m >= 26 && m <= 33 && steady(5)) return mean < 29.2 ? { every: 4, unit: 'week' } : { every: 1, unit: 'month' };
  if (m >= 88 && m <= 94 && steady(5)) return { every: 3, unit: 'month' };
  return null;
};
export const findRepeats = (list: Entry[], spread: number): Found[] => {
  const byShop = new Map<string, Entry[]>();
  for (const t of list) byShop.set(t.key, [...(byShop.get(t.key) ?? []), t]);
  const newest = list.reduce((m, t) => (t.day > m ? t.day : m), '');
  const check = (key: string, group: Entry[]): Found | null => {
    const g = [...group].sort((a, b) => a.day.localeCompare(b.day));
    if (g.length < 2) return null;
    const sizes = g.map(t => Math.abs(t.amount));
    if (Math.min(...sizes) < Math.max(...sizes) * (1 - spread)) return null;
    const repeat = cycleOf(g.slice(1).map((t, i) => daysBetween(g[i].day, t.day)), g.every(t => t.cat === 'bills' && t.amount === g[0].amount));
    if (!repeat) return null;
    const cycle = { day: 1, week: 7, month: 31, year: 366 }[repeat.unit] * repeat.every, last = g.at(-1)!;
    if (daysBetween(last.day, newest) > cycle * 1.5) return null; // it has stopped
    // A bank holiday can move one payment, so the series is counted from the latest one on the usual weekday.
    const dows = g.map(t => fromDay(t.day).getDay()), usual = middle(dows.map(d => dows.filter(x => x === d).length)) > 1 ? dows.reduce((a, b) => (dows.filter(x => x === b).length > dows.filter(x => x === a).length ? b : a)) : -1;
    const day = repeat.unit === 'week' ? [...g].reverse().find(t => fromDay(t.day).getDay() === usual)?.day ?? last.day : last.day;
    return { key, name: last.shown, amount: last.amount, repeat, day, times: g.length, cat: last.cat, ids: g.map(t => t.id) };
  };
  const out: Found[] = [];
  for (const [key, group] of byShop) {
    const whole = check(key, group);
    if (whole) { out.push(whole); continue; }
    // One shop can hold several: split by exact amount.
    const byAmount = new Map<Pence, Entry[]>();
    for (const t of group) byAmount.set(t.amount, [...(byAmount.get(t.amount) ?? []), t]);
    for (const same of byAmount.values()) { const f = same.length >= 3 ? check(key, same) : null; if (f) out.push(f); }
  }
  return out.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
};
const foundId = (what: string, f: Found) => `${what}:${f.key}:${f.repeat.every}${f.repeat.unit}`;
const foundNow = computed((): (Found & { id: string })[] => {
  const have = subs.all.map(r => r.data), owed = debts.all.map(d => shopKey(d.data.name));
  const list = entries.value.filter(t => t.amount < 0 && t.kind === 'spend' && !['groceries', 'eating_out', 'transport', 'cash'].includes(t.cat));
  return findRepeats(list, 0.3).map(f => ({ ...f, id: foundId('sub', f) }))
    .filter(f => !isDismissed(f.id) && !owed.includes(f.key) && !have.some(s => (s.shop ?? shopKey(s.name)) === f.key && near(s.price, -f.amount, 0.35)));
});
export const foundSubs = () => foundNow.value;
/** `same` is pay the person has already typed in that this looks like. It is joined up, never added as a second income. */
export const foundPay = (): (Found & { id: string; same?: Rec<Income> })[] => {
  const have = incomes.all.map(r => r.data);
  return findRepeats(entries.value.filter(t => t.amount > 2000 && t.kind === 'income'), 0.6).map(f => ({ ...f, id: foundId('pay', f) }))
    
    .filter(f => !isDismissed(f.id) && !have.some(i => (i.shop ?? shopKey(i.name)) === f.key))
    .map(f => ({ ...f, same: incomes.all.find(r => !r.data.shop && r.data.repeat?.unit === f.repeat.unit && r.data.repeat.every === f.repeat.every && near(f.amount, r.data.amount, 0.4)) }));
};
/**
 * The latest statement price, when it is not the one saved. Only a payment around the day it was due counts, so buying
 * something else from the same shop is not taken for a new price. A rise can be large, so it is allowed more room than
 * `isForSub` gives. Bills that go up and down by nature are left out: a bill must have been the same twice before.
 */
export const priceChanges = (): { rec: Rec<Sub>; price: Pence; day: Day }[] => active().flatMap(rec => {
  const s = rec.data, key = s.shop ?? shopKey(s.name), since = s.was.at(-1)?.until ?? '';
  const mine = entries.value.filter(x => x.amount < 0 && (x.key === key || (key.length >= 4 && x.key.startsWith(`${key} `))));
  const others = active().filter(o => o.id !== rec.id && (o.data.shop ?? shopKey(o.data.name)) === key).map(o => o.data.price);
  const t = mine.find(x => -x.amount >= s.price * 0.65 && -x.amount <= s.price * 2.5 && !others.includes(-x.amount) && series(s.day, s.repeat, addDays(x.day, -4), addDays(x.day, 4)).length > 0);
  if (!t || -t.amount === s.price || t.day < since || onTrial(s, t.day) || isDismissed(`price:${rec.id}:${-t.amount}`)) return [];
  if (mine.some(x => -x.amount === s.price && Math.abs(daysBetween(x.day, t.day)) <= 6)) return [];
  if (s.type === 'bill' && (-t.amount < s.price || mine.filter(x => x.day < t.day && -x.amount === s.price).length < 2)) return [];
  return [{ rec, price: -t.amount, day: t.day }];
});

/* ---------- Spending by category, against what is usual ---------- */
export interface CatRow { id: string; name: string; spent: Pence; usual: Pence | null; budget: Pence | null }
/** `usual` is the average by the same point in the three periods before, where there are statements for them. */
export const byCategory = (t: Day, mode: PeriodMode, back = 0): CatRow[] => {
  const plan = payPlan(), p = periodAt(t, mode, plan, back);
  const upTo = back === 0 ? daysBetween(p.from, t) : Infinity;
  const first = entries.value.at(-1)?.day ?? t;
  const spent = (from: Day, to: Day) => { const m = new Map<string, Pence>(); for (const e of between(from, to)) if (e.kind === 'spend') m.set(e.cat, (m.get(e.cat) ?? 0) - e.amount); return m; };
  const nowMap = spent(p.from, p.to);
  const before = [1, 2, 3].map(n => periodAt(t, mode, plan, back + n)).filter(x => x.from >= first)
    .map(x => { const cut = upTo === Infinity ? x.to : addDays(x.from, upTo); return spent(x.from, cut < x.to ? cut : x.to); });
  // Limits are monthly, so a shorter pay period gets its share of one.
  const limit = (b: Pence | null) => (b !== null && mode === 'pay' && plan ? Math.round((b * (daysBetween(p.from, p.to) + 1)) / 30.44) : b);
  const ids = new Set([...nowMap.keys(), ...before.flatMap(m => [...m.keys()])]);
  return [...ids].map(id => ({
    id, name: cat(id).name, spent: nowMap.get(id) ?? 0, budget: limit(cat(id).budget),
    usual: before.length ? Math.round(before.reduce((n, m) => n + (m.get(id) ?? 0), 0) / before.length) : null,
  })).filter(r => r.spent !== 0).sort((a, b) => b.spent - a.spent);
};
export const history = (t: Day, mode: PeriodMode, count: number) => {
  const first = entries.value.at(-1)?.day;
  if (!first) return [];
  return [...Array(count).keys()].reverse().map(n => periodAt(t, mode, payPlan(), n)).filter(p => p.to >= first).map(p => ({ ...p, ...totals(between(p.from, p.to)) }));
};

/* ---------- Things worth saying ---------- */
export interface Tip { id: string; text: string; page?: 'subscriptions'; tab?: string }
export const tips = (t: Day): Tip[] => {
  const out: Tip[] = [];
  const f = forecast(t, 60);
  if (spendable() >= 0 && f.low.balance < 0) out.push({ id: 'low', text: f.low.balance + putBy() >= 0 ? `At your usual spending you may need about ${pounds(-f.low.balance)} of your ${pounds(putBy())} savings by ${fmtShort(f.low.day)}.` : `At this rate your balance drops to ${pounds(f.low.balance)} around ${fmtShort(f.low.day)}.`, tab: 'plan' });
  for (const r of byCategory(t, fin('period'))) if (r.usual !== null && r.spent - r.usual > 1500 && r.spent > r.usual * 1.2) out.push({ id: `up:${r.id}`, text: `${r.name} is ${pounds(r.spent - r.usual)} more than usual by this point.`, tab: 'expenses' });
  for (const c of priceChanges()) out.push({ id: `price:${c.rec.id}`, text: `${c.rec.data.name} went ${c.price > c.rec.data.price ? 'up' : 'down'} from ${money(c.rec.data.price)} to ${money(c.price)}.`, page: 'subscriptions' });
  const drop = active().filter(r => r.data.toCancel);
  if (drop.length) out.push({ id: 'cancel', text: `Cancelling ${drop.map(r => r.data.name).join(' and ')} would save ${pounds(drop.reduce((n, r) => n + yearly(r.data), 0))} a year.`, page: 'subscriptions' });
  const plan = payPlan(), extra = plan && nextExtra(plan, t), main = mainPay();
  if (extra && main && daysBetween(t, extra.month) < 120) {
    const goal = goals.all.find(g => goalSaved(g) < g.data.target);
    out.push({ id: 'extra', text: `${fromDay(extra.month).toLocaleDateString('en-GB', { month: 'long' })} has an extra pay day worth about ${pounds(main.data.amount)}. ${goal ? `It could go towards ${goal.data.name}.` : 'Decide now what it is for.'}`, tab: 'earnings' });
  }
  const loose = unsorted(), big = loose.slice(0, 3).reduce((n, u) => n + u.sum, 0);
  if (big >= 10000) out.push({ id: 'unsorted', text: `${pounds(big)} of spending has no category yet. ${loose.length === 1 ? 'One answer sorts it.' : `${Math.min(3, loose.length)} answers sort it.`}`, tab: 'expenses' });
  return out.slice(0, 5);
};

/* ---------- Payments nobody has sorted ---------- */
export interface Unsorted { key: string; name: string; n: number; sum: Pence; last: Day; /** One of its payments, to sort the rest by. */ tx: string }
/** Money out that the bank calls "general" and nobody has given a category, one line for each shop or person, the biggest first. */
export const unsorted = (least: Pence = 2000): Unsorted[] => {
  const by = new Map<string, Unsorted>();
  for (const e of entries.value) {
    if (e.cat !== 'general' || e.amount >= 0 || e.category !== null || shopOf(e.key)?.category || isDismissed(`sort:${e.key}`)) continue;
    const o = by.get(e.key) ?? { key: e.key, name: e.shown, n: 0, sum: 0, last: e.day, tx: e.id };
    by.set(e.key, { ...o, n: o.n + 1, sum: o.sum - e.amount });
  }
  return [...by.values()].filter(u => u.sum >= least).sort((a, b) => b.sum - a.sum);
};

/* ---------- Savings goals ---------- */
export const goalPlan = (g: { target: Pence; by: Day | null; regular: Pence }, saved: Pence, t: Day) => {
  const left = Math.max(0, g.target - saved), plan = payPlan();
  const days = (to: Day) => (plan ? payDates(plan, addDays(t, 1), to) : series(monthStart(t), { every: 1, unit: 'month' }, addDays(t, 1), to));
  const unit = plan ? 'pay day' : 'month';
  const need = g.by && g.by > t && left ? Math.ceil(left / Math.max(1, days(g.by).length)) : null;
  const turns = g.regular > 0 ? Math.ceil(left / g.regular) : Infinity;
  const done = left && turns <= 1300 ? days(addDays(t, turns * 32 + 400 * (plan?.repeat?.unit === 'year' ? turns : 1)))[turns - 1] ?? null : null;
  return { left, unit, need, done, late: !!(done && g.by && done > g.by) };
};

/* ---------- Paying off debts ---------- */
export interface Owed { id: string; name: string; balance: Pence; apr: number; minimum: Pence }
export interface Payoff { months: number | null; interest: Pence; cleared: Record<string, number>; line: Pence[] }
/** Month by month. Minimums are always paid; everything spare, including the minimums of cleared debts, goes to the first debt in order. */
export const payoff = (list: Owed[], extra: Pence, order: 'rate' | 'small'): Payoff => {
  const d = list.filter(x => x.balance > 0).map(x => ({ ...x }));
  const first = [...d].sort(order === 'rate' ? (a, b) => b.apr - a.apr || a.balance - b.balance : (a, b) => a.balance - b.balance);
  const budget = d.reduce((n, x) => n + x.minimum, 0) + extra;
  const cleared: Record<string, number> = {}, line = [d.reduce((n, x) => n + x.balance, 0)];
  let interest = 0;
  for (let m = 1; m <= 600 && d.some(x => x.balance > 0); m++) {
    let pot = budget;
    for (const x of d) { const i = Math.round((x.balance * x.apr) / 1200); x.balance += i; interest += i; }
    for (const x of d) { const p = Math.min(x.balance, x.minimum, pot); x.balance -= p; pot -= p; }
    for (const x of first) { const p = Math.min(x.balance, pot); x.balance -= p; pot -= p; }
    for (const x of d) if (x.balance <= 0 && !(x.id in cleared)) cleared[x.id] = m;
    line.push(d.reduce((n, x) => n + x.balance, 0));
  }
  const over = d.every(x => x.balance <= 0);
  return { months: over ? line.length - 1 : null, interest, cleared, line };
};
export const nextSubRenewals = (t: Day, days: number) => active().flatMap(rec => { const day = nextRenewal(rec.data, t); return day && daysBetween(t, day) <= days ? [{ rec, day }] : []; }).sort((a, b) => a.day.localeCompare(b.day));
