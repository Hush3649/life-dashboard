/** One pay period or month against another, and the shops and categories behind each rise and fall. */
import { addDays, addMonths, daysBetween, type Day } from '../../core/dates';
import { between, cat, entries, payPlan, putAside, totals, type Entry } from './data';
import { periodAt, type Period, type PeriodMode } from './pay';
import { isSetAside } from './today';
import { money, pounds, type Pence } from './money';

export type Against = 'last' | 'three' | 'year';
/** `everyday` is spending without bills, debts and regular payments to people: the part that can be changed from week to week. */
export interface Sums { in: Pence; out: Pence; everyday: Pence; fixed: Pence; saved: Pence; kept: Pence }
export interface Reason { key: string; name: string; diff: Pence; why: string }
export interface Change { id: string; name: string; now: Pence; then: Pence; diff: Pence; reasons: Reason[] }
export interface Comparison {
  now: Period; then: Period;
  /** Set while the period is still running: both sides are then cut at the same day. */
  day: number | null; days: number;
  /** Payments do not go back far enough for the other side. */
  missing: Day | null;
  a: Sums; b: Sums; changes: Change[];
}
/** The day payments start from. Anything before it is unknown, not zero. */
export const firstDay = (): Day | null => entries.value.at(-1)?.day ?? null;
const spentIn = (l: Entry[]): Pence => -l.reduce((n, e) => n + e.amount, 0) || 0;
const sumUp = (list: Entry[], aside: (e: Entry) => boolean): Sums => {
  const t = totals(list), everyday = spentIn(list.filter(e => e.kind === 'spend' && !aside(e)));
  return { in: t.in, out: t.out || 0, everyday, fixed: t.out - everyday, saved: putAside(list) || 0, kept: t.in - t.out };
};
const many = (n: number) => `${n} payment${n === 1 ? '' : 's'}`;
/** Whether it was going more often or paying more each time, whichever made the bigger difference. */
const whyOf = (a: Entry[], b: Entry[]): string => {
  const now = spentIn(a), then = spentIn(b);
  if (!b.length) return a.length === 1 ? 'One payment, none before' : `${many(a.length)}, none before`;
  if (!a.length) return `None this time, ${money(then)} before`;
  const each = now / a.length, was = then / b.length, often = (a.length - b.length) * was, dearer = (each - was) * a.length;
  if (a.length !== b.length && Math.abs(often) >= Math.abs(dearer)) return `${many(a.length)} instead of ${b.length}`;
  const by = Math.abs(each - was);
  return `About ${by < 1000 ? money(by) : pounds(by)} ${each > was ? 'more' : 'less'} each time`;
};
const group = <K extends string>(l: Entry[], by: (e: Entry) => K) => { const m = new Map<K, Entry[]>(); for (const e of l) m.set(by(e), [...(m.get(by(e)) ?? []), e]); return m; };
const changesOf = (a: Entry[], b: Entry[]): Change[] => {
  const x = group(a.filter(e => e.kind === 'spend'), e => e.cat), y = group(b.filter(e => e.kind === 'spend'), e => e.cat);
  return [...new Set([...x.keys(), ...y.keys()])].map(id => {
    const p = x.get(id) ?? [], q = y.get(id) ?? [], now = spentIn(p), then = spentIn(q), shops = group(p, e => e.key), was = group(q, e => e.key), diff = now - then;
    const reasons = [...new Set([...shops.keys(), ...was.keys()])].map(key => {
      const m = shops.get(key) ?? [], n = was.get(key) ?? [];
      return { key, name: (m[0] ?? n[0]).shown, diff: spentIn(m) - spentIn(n), why: whyOf(m, n) };
    // Only what pulled the same way as the whole category explains it.
    }).filter(r => Math.abs(r.diff) >= 200 && Math.sign(r.diff) === Math.sign(diff)).sort((m, n) => Math.abs(n.diff) - Math.abs(m.diff));
    return { id, name: cat(id).name, now, then, diff, reasons };
  }).sort((m, n) => Math.abs(n.diff) - Math.abs(m.diff));
};
/** `back` picks the period being looked at, and `against` what it is held up to. */
export const compare = (t: Day, mode: PeriodMode, against: Against, back = 0): Comparison => {
  const plan = payPlan(), now = periodAt(t, mode, plan, back), monthly = mode === 'month' || !plan?.repeat;
  // A pay day can move a few days for a bank holiday, so last year's is looked for from a week in.
  const then = against !== 'year' ? periodAt(t, mode, plan, back + (against === 'last' ? 1 : 3)) : monthly ? periodAt(addMonths(now.from, -12), 'month', null) : periodAt(addDays(now.from, 7 - 364), mode, plan);
  const running = now.to >= t, n = daysBetween(now.from, t), first = firstDay(), cut = running ? addDays(then.from, n) : then.to;
  const a = between(now.from, running ? t : now.to), b = between(then.from, cut < then.to ? cut : then.to), aside = isSetAside();
  return { now, then, day: running ? n + 1 : null, days: daysBetween(now.from, now.to) + 1, missing: first === null || then.from < first ? first ?? t : null, a: sumUp(a, aside), b: sumUp(b, aside), changes: changesOf(a, b) };
};
/** Small moves are noise, not news. */
export type Verdict = 'better' | 'worse' | 'same';
export const verdict = (now: Pence, then: Pence, lessIsGood = true): Verdict => (Math.abs(now - then) < Math.max(1000, Math.abs(then) * 0.05) ? 'same' : now < then === lessIsGood ? 'better' : 'worse');
export const calledOf = (against: Against, mode: PeriodMode) => { const one = mode === 'pay' ? 'pay period' : 'month'; return against === 'last' ? `the ${one} before` : against === 'three' ? `three ${one}s ago` : 'the same time last year'; };
/** The answer in one sentence. */
export const inWords = (c: Comparison, against: Against, mode: PeriodMode): { is: Verdict; text: string } => {
  const is = verdict(c.a.everyday, c.b.everyday), by = pounds(Math.abs(c.a.everyday - c.b.everyday)), other = `${c.day ? 'by this point in ' : 'in '}${calledOf(against, mode)}`.replace('in three', 'three').replace('in the same time', 'at the same time').replace('by this point three', 'by this point, three').replace('by this point at the same time', 'by this point');
  return { is, text: is === 'same' ? `Your everyday spending is about the same as ${other.replace(/^in /, '')}.` : `You ${c.day ? 'have spent' : 'spent'} ${by} ${c.a.everyday < c.b.everyday ? 'less' : 'more'} on everyday things than ${other}.` };
};

/* ---------- Over time ---------- */
export type Metric = keyof Sums | `cat:${string}`;
export interface Step extends Period { value: Pence; running: boolean }
/** One figure for each whole period there are payments for, oldest first, then the one still running. */
export const trend = (t: Day, mode: PeriodMode, metric: Metric, count = 13): Step[] => {
  const first = firstDay(), plan = payPlan(), aside = isSetAside();
  if (!first) return [];
  return [...Array(count).keys()].reverse().map(n => periodAt(t, mode, plan, n)).filter(p => p.from >= first).map(p => {
    const list = between(p.from, p.to);
    return { ...p, running: p.to >= t, value: metric.startsWith('cat:') ? spentIn(list.filter(e => e.kind === 'spend' && e.cat === metric.slice(4))) : sumUp(list, aside)[metric as keyof Sums] };
  });
};
/** What a run of periods says, or null when there are too few to say anything. */
export const trendSays = (steps: Step[], lessIsGood: boolean, one: string): { is: Verdict; text: string } | null => {
  const whole = steps.filter(s => !s.running), last = whole.at(-1);
  if (whole.length < 3 || !last) return null;
  const rest = whole.slice(0, -1), usual = rest.reduce((n, s) => n + s.value, 0) / rest.length, is = verdict(last.value, usual, lessIsGood);
  const low = rest.every(s => s.value > last.value), high = rest.every(s => s.value < last.value);
  return { is, text: `Your last whole ${one} was ${is === 'same' ? 'about your average' : `${pounds(Math.abs(last.value - usual))} ${last.value < usual ? 'below' : 'above'} your average`}${is === 'same' ? '' : low ? `, and the lowest of ${whole.length}` : high ? `, and the highest of ${whole.length}` : ''}.` };
};
