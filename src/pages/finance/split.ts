/** Where money put aside each pay day goes: a safety buffer, debts, goals and savings, and what each choice leads to. */
import { addDays, addMonths, daysBetween, monthStart, type Day } from '../../core/dates';
import { accounts, balanceOf, debtLeft, debts, entries, fin, goalEntries, goals, goalSaved, isBillsPot, moves, payDebt, payPlan, removeDebtPayment, setFin, shopKey, type Move } from './data';
import { restore, type Rec } from '../../core/store';
import { moneyGoals, sumIn } from './life-goals';
import { challenges } from './challenge';
import { payoff, type Payoff } from './sums';
import { nextPay, payDates, periodAt } from './pay';
import { advice } from './advice';
import type { Pence } from './money';

export interface Row {
  /** buffer, debt, saving, or goal: and its id. */
  id: string; name: string;
  /** Null for savings, which have no end. */
  target: Pence | null; have: Pence;
  /** What already goes in each pay day by itself. */
  regular: Pence; by: Day | null;
  /** The bank's name for the pot it is kept in, so a transfer can be recognised. */
  pot: string | null;
  /** The savings goal behind it, which a move is written down in. */
  saving: string | null;
}
const SAFE = /\b(cushion|buffer|emergency|emergencies|rainy|safety|bills)\b/i;
const roundUp = (p: Pence) => Math.ceil(p / 5000) * 5000;
/** Everything money could go to now, and goals that first need an amount. */
export const places = (t: Day): { rows: Row[]; need: { id: string; title: string }[]; loose: Pence } => {
  const life = moneyGoals(), running = new Set(challenges(t).map(c => c.name.trim())), taken = new Set<string>(), named = new Set<string>();
  const list: Row[] = [], need: { id: string; title: string }[] = [];
  const known = new Set(life.map(g => g.saving).filter(Boolean));
  for (const g of goals.all) if (!known.has(g.id)) { list.push({ id: `goal:${g.id}`, name: g.data.name, target: g.data.target, have: goalSaved(g), regular: g.data.regular, by: g.data.by, pot: g.data.pot, saving: g.id }); }
  for (const g of goals.all) if (g.data.pot) named.add(g.data.pot);
  const unknown = new Set<string>();
  for (const g of life) {
    const own = g.saving ? goals.get(g.saving) : null, kept = g.pot ? accounts.get(g.pot) : null, pot = own?.data.pot ?? (kept ? shopKey(kept.data.name) : null);
    if (kept) taken.add(kept.id);
    // The penny challenge fills itself, a penny more each day.
    if (kept && running.has(kept.data.name.trim())) continue;
    // "Build a £1,500 cushion" says how much by itself, and savings with no other use already count towards it.
    const target = g.target ?? (SAFE.test(g.title) ? sumIn(g.title) || null : null);
    if (!target) { need.push({ id: g.id, title: g.title }); continue; }
    if (g.saved === null) unknown.add(`goal:${g.id}`);
    list.push({ id: `goal:${g.id}`, name: g.title, target, have: g.saved ?? 0, regular: own?.data.regular ?? 0, by: g.by, pot, saving: g.saving });
  }
  // Savings that belong to no goal are what there is for a bad month.
  const loose = accounts.all.filter(a => a.data.type !== 'everyday' && !isBillsPot(a) && !taken.has(a.id) && !named.has(shopKey(a.data.name)) && !running.has(a.data.name.trim())).reduce((n, a) => n + Math.max(0, balanceOf(a)), 0);
  const safe = list.find(r => SAFE.test(r.name) && (r.target ?? 0) > r.have) ?? list.find(r => SAFE.test(r.name));
  const a = advice(t, 'steady');
  const buffer: Row | null = safe ? { ...safe, id: 'buffer', have: unknown.has(safe.id) ? loose : safe.have } : a ? { id: 'buffer', name: 'Safety buffer', target: roundUp(a.bills + a.debts), have: loose, regular: 0, by: null, pot: null, saving: null } : null;
  const owed = debts.all.reduce((n, d) => n + debtLeft(d), 0);
  return {
    rows: [
      ...(buffer ? [buffer] : []),
      ...(owed ? [{ id: 'debt', name: debts.all.filter(d => debtLeft(d) > 0).length > 1 ? 'Debts' : debts.all.find(d => debtLeft(d) > 0)!.data.name, target: owed, have: 0, regular: 0, by: null, pot: null, saving: null }] : []),
      ...list.filter(r => r !== safe && r.have < (r.target ?? 0)),
      { id: 'saving', name: 'Savings', target: null, have: 0, regular: 0, by: null, pot: null, saving: null },
    ].filter(r => r.id !== 'buffer' || r.have < (r.target ?? 0)),
    need, loose,
  };
};

/* ---------- Percentages that always add up to 100 ---------- */
/** Whole percentages in the same proportions. What rounding leaves over goes to the ones that lost most. */
const whole = (w: [string, number][], total: number): [string, number][] => {
  const all = w.reduce((n, x) => n + x[1], 0);
  if (!w.length || !all) return w.map(x => [x[0], 0]);
  const exact = w.map(([id, n]) => ({ id, n: (n / all) * total })), out = new Map(exact.map(x => [x.id, Math.floor(x.n)]));
  let over = total - [...out.values()].reduce((a, b) => a + b, 0);
  for (const x of [...exact].sort((a, b) => (b.n % 1) - (a.n % 1))) if (over > 0) { out.set(x.id, out.get(x.id)! + 1); over--; }
  return [...out];
};
export type Shares = Record<string, number>;
/** Keeps only rows that are still there, and gives a row that has gone its share back to the others. */
export const tidy = (parts: Shares, rows: Row[]): Shares => {
  const w = rows.map((r): [string, number] => [r.id, Math.max(0, parts[r.id] ?? 0)]);
  return Object.fromEntries(w.some(x => x[1]) ? whole(w, 100) : w.map(([id]) => [id, id === 'saving' ? 100 : 0]));
};
/** One slider moved: the others give or take in proportion. */
export const slide = (parts: Shares, id: string, to: number): Shares => {
  const value = Math.max(0, Math.min(100, Math.round(to))), rest = Object.entries(parts).filter(([k]) => k !== id);
  if (!rest.length) return { [id]: 100 };
  const others = rest.some(([, n]) => n > 0) ? rest : rest.map(([k], i): [string, number] => [k, k === 'saving' || (id === 'saving' && i === 0) ? 1 : 0]);
  return { ...parts, ...Object.fromEntries(whole(others, 100 - value)), [id]: value };
};
export interface Choice { id: string; name: string; why: string; parts: Shares }
/** Starting points. Only the ones that make sense with what there is are offered. */
export const choices = (rows: Row[]): Choice[] => {
  const has = (id: string) => rows.some(r => r.id === id), aims = rows.filter(r => r.id.startsWith('goal:')), out: Choice[] = [];
  const dear = debts.all.some(d => debtLeft(d) > 0 && d.data.apr >= 10);
  const even = (w: number): [string, number][] => aims.map(r => [r.id, w / aims.length]);
  const make = (id: string, name: string, why: string, w: [string, number][]) => out.push({ id, name, why, parts: tidy(Object.fromEntries(w), rows) });
  make('mix', 'A bit of each', dear ? `Most to the ${has('buffer') ? 'buffer and the ' : ''}debt with high interest, some to ${aims.length ? 'goals' : 'savings'}.` : has('buffer') ? (aims.length ? 'Buffer and goals side by side, with a little to savings.' : 'Mostly the buffer, with a little to savings.') : 'Goals, with a little to savings.', [...(has('buffer') ? [['buffer', 4] as [string, number]] : []), ...(has('debt') ? [['debt', dear ? 4 : 1] as [string, number]] : []), ...(aims.length ? even(4) : []), ['saving', 1]]);
  if (has('buffer')) make('buffer', 'Buffer first', 'All of it until the buffer is full, then on to the rest.', [['buffer', 1]]);
  if (has('debt')) make('debt', 'Debts first', 'All of it until nothing is owed, then on to the rest.', [['debt', 1]]);
  if (aims.length) make('goals', 'Goals first', 'Shared evenly between your goals.', even(1));
  return out;
};

/* ---------- What a split leads to ---------- */
export interface Outcome {
  /** What goes to each row on the next pay day, with what already goes there. */
  each: Shares; done: Record<string, Day | null>;
  debt: (Payoff & { day: Day | null; /** Interest saved against paying only the monthly amounts. Null when those never clear it. */ less: Pence | null }) | null;
  /** Set aside in the first year, debts left out, and what it earns at the savings rate. */
  year: Pence; earned: Pence;
}
const YEARS = 30;
/** Pay day by pay day. A row that is full passes its share to the others, and when none of those has one, to the next in line. */
export const outcome = (t: Day, rows: Row[], amount: Pence, parts: Shares, rate = fin('savingsRate')): Outcome => {
  const plan = payPlan(), days = plan ? payDates(plan, addDays(t, 1), addMonths(t, YEARS * 12)) : [...Array(YEARS * 12).keys()].map(n => addMonths(t, n + 1));
  const perYear = days.filter(d => d <= addDays(t, 365)).length, open = (r: Row) => r.target === null || (have.get(r.id) ?? 0) < r.target;
  const have = new Map(rows.map(r => [r.id, r.have])), each: Shares = {}, done: Record<string, Day | null> = Object.fromEntries(rows.map(r => [r.id, null]));
  const list = debts.all.map(d => ({ id: d.id, name: d.data.name, balance: debtLeft(d), apr: d.data.apr, minimum: d.data.minimum })).filter(d => d.balance > 0);
  const extra = Math.round((amount * (parts.debt ?? 0) * perYear) / 1200), order = fin('debtOrder');
  const off = list.length ? payoff(list, extra + fin('debtExtra'), order) : null, plain = list.length ? payoff(list, fin('debtExtra'), order) : null;
  const clear = off?.months != null ? addMonths(t, off.months) : null;
  let year = 0, earned = 0;
  days.forEach((day, i) => {
    const waiting = rows.filter(r => r.id !== 'debt'), put: Shares = {};
    const give = (r: Row, p: Pence) => { const room = r.target === null ? p : Math.min(p, r.target - have.get(r.id)!); have.set(r.id, have.get(r.id)! + room); put[r.id] = (put[r.id] ?? 0) + room; if (r.target !== null && have.get(r.id)! >= r.target) done[r.id] ??= day; return p - room; };
    for (const r of waiting) if (r.regular && open(r)) give(r, r.regular);
    let left = amount;
    if (off && (clear === null || day <= clear)) { const p = Math.round((amount * (parts.debt ?? 0)) / 100); put.debt = p; left -= p; }
    while (left > 0) {
      const live = waiting.filter(open), sharing = live.filter(r => parts[r.id]), all = sharing.reduce((n, r) => n + parts[r.id], 0), pot = left;
      // Savings never fill up, so there is always a next in line.
      if (!sharing.length) { left = give(live[0], left); continue; }
      let given = 0;
      left = 0;
      sharing.forEach((r, k) => { const p = k === sharing.length - 1 ? pot - given : Math.round((pot * parts[r.id]) / all); given += p; left += give(r, p); });
    }
    if (i === 0) Object.assign(each, put);
    if (i < perYear) { const p = Object.entries(put).reduce((n, [id, x]) => n + (id === 'debt' ? 0 : x), 0); year += p; earned += (p * rate * daysBetween(day, addDays(t, 365))) / 36500; }
  });
  if (off) done.debt = clear;
  return { each, done, debt: off && { ...off, day: clear, less: plain!.months === null || off.months === null ? null : plain!.interest - off.interest }, year, earned: Math.round(earned) };
};

/* ---------- Carrying it out ---------- */
export const nextPayDay = (t: Day): Day => { const plan = payPlan(); return (plan && nextPay(plan, t)) ?? addMonths(monthStart(t), 1); };
export interface PayMove { row: string; name: string; amount: Pence; /** Ticked off by hand. */ rec: Rec<Move> | null; /** Seen on the statement. */ bank: boolean }
export interface PayMoves { period: Day; /** False until the first pay day it counts from. */ started: boolean; list: PayMove[]; left: Pence }
/** What to move this pay day, and what has been moved. Null when no split is in use. */
export const payMoves = (t: Day): PayMoves | null => {
  const split = fin('split');
  if (!split?.amount) return null;
  const p = periodAt(t, 'pay', payPlan()), started = p.from >= split.since, period = started ? p.from : split.since;
  const { rows } = places(t), { each } = outcome(t, rows, split.amount, tidy(split.parts, rows)), made = started ? moves.all.filter(m => m.data.period === period) : [];
  const went = (pot: string) => -entries.value.filter(e => e.day >= period && e.key === pot && e.cat === 'savings').reduce((n, e) => n + e.amount, 0);
  const list: PayMove[] = rows.filter(r => each[r.id] > 0 && !made.some(m => m.data.row === r.id)).map(r => ({ row: r.id, name: r.name, amount: each[r.id], rec: null, bank: started && !!r.pot && went(r.pot) >= each[r.id] }));
  const all = [...made.map(m => ({ row: m.data.row, name: m.data.name, amount: m.data.amount, rec: m, bank: false })), ...list];
  return { period, started, list: all, left: all.filter(m => !m.rec && !m.bank).reduce((n, m) => n + m.amount, 0) };
};
/** Writes down that it was moved, in the goal or debt as well. The bank is never touched. */
export const tickMove = (t: Day, period: Day, m: PayMove) => {
  const row = places(t).rows.find(r => r.id === m.row), goal = row?.saving ? goals.get(row.saving) : null;
  // Transfers to a goal's own pot are counted from the statement, so they are not written down twice.
  const entry = goal && !goal.data.pot ? goalEntries.add({ goal: goal.id, day: t, amount: m.amount, note: 'Pay day plan' }).id : undefined;
  let payment: string | undefined;
  if (m.row === 'debt') {
    const first = debts.all.filter(d => debtLeft(d) > 0).sort((a, b) => (fin('debtOrder') === 'rate' ? b.data.apr - a.data.apr || debtLeft(a) - debtLeft(b) : debtLeft(a) - debtLeft(b)))[0];
    if (first) payment = payDebt(first, Math.min(m.amount, debtLeft(first)), t).id;
  }
  return moves.add({ period, row: m.row, name: m.name, amount: m.amount, day: t, ...(entry && { entry }), ...(payment && { payment }) });
};
/** Takes a tick back, with everything it wrote. Returns the way to put it back. */
export const untickMove = (rec: Rec<Move>) => {
  const { entry, payment } = rec.data, back = payment ? removeDebtPayment(payment) : null;
  moves.remove(rec.id);
  if (entry) goalEntries.remove(entry);
  return () => { restore(rec.id, ...(entry ? [entry] : [])); back?.(); };
};
/** From the next pay day on. */
export const applySplit = (t: Day, amount: Pence, parts: Shares) => { const was = fin('split'); setFin('split', { amount, parts, since: was?.since && was.since <= t ? was.since : nextPayDay(t) }); return () => setFin('split', was); };
