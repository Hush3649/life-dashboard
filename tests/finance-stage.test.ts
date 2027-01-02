import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { addDays, today } from '../src/core/dates';
import { wipeDevice } from '../src/core/store';
import { accounts, debts, debtLeft, goalEntries, goals, goalSaved, incomes, moves, setFin, txs } from '../src/pages/finance/data';
import { flows, spare } from '../src/pages/finance/sums';
import { compare, inWords, trend, trendSays } from '../src/pages/finance/compare';
import { choices, outcome, payMoves, places, slide, tickMove, tidy, untickMove, applySplit, type Row } from '../src/pages/finance/split';
import { goals as lifeGoals } from '../src/pages/goals/data';

beforeEach(async () => { await wipeDevice(); today.value = '2027-02-15'; });
const pay = () => incomes.add({ name: 'Work', amount: 160000, day: '2027-02-05', repeat: { every: 4, unit: 'week' }, main: true, workdays: false, shop: null });
const main = (balance = 100000) => accounts.add({ name: 'Bank', balance, balanceDay: today.value, type: 'everyday' });
const tx = (day: string, name: string, amount: number, bankCategory = 'Eating out') => txs.add({ day, time: '', name, text: '', amount, account: 'x', bankCategory, category: null, notes: '', source: 'bank', batch: null });
const sumOf = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

test('a running pay period is held up to the same days of the one before, and says why', () => {
  pay();
  tx('2026-12-01', 'Old Shop', -100);
  // 8 January to 4 February, then 5 February on. Day 11 of each is the last one counted.
  for (const d of ['2027-01-09', '2027-01-12']) tx(d, 'Noodle Bar', -1000);
  tx('2027-01-30', 'Noodle Bar', -9900);
  for (const d of ['2027-02-06', '2027-02-08', '2027-02-10', '2027-02-12']) tx(d, 'Noodle Bar', -1000);
  tx('2027-02-07', 'Tea House', -1500);
  tx('2027-01-10', 'Book Shop', -3000, 'Shopping');
  const c = compare(today.value, 'pay', 'last');
  expect([c.now.from, c.then.from, c.day, c.days, c.missing]).toEqual(['2027-02-05', '2027-01-08', 11, 28, null]);
  expect([c.a.everyday, c.b.everyday]).toEqual([5500, 5000]);
  expect(c.changes.map(x => [x.name, x.diff])).toEqual([['Eating out', 3500], ['Shopping', -3000]]);
  expect(c.changes[0].reasons.map(r => [r.name, r.diff, r.why])).toEqual([['Noodle Bar', 2000, '4 payments instead of 2'], ['Tea House', 1500, 'One payment, none before']]);
  expect(inWords(c, 'last', 'pay')).toEqual({ is: 'same', text: 'Your everyday spending is about the same as by this point in the pay period before.' });
  // A whole one is compared with the whole of the other.
  const w = compare(today.value, 'pay', 'last', 1);
  expect([w.day, w.a.everyday, w.b.everyday]).toEqual([null, 14900, 0]);
});
test('a side from before the payments start is missing, never zero', () => {
  pay();
  tx('2027-01-20', 'Cafe', -500); tx('2027-02-06', 'Cafe', -500);
  expect(compare(today.value, 'pay', 'last').missing).toBe('2027-01-20');
  expect(compare(today.value, 'pay', 'year').missing).toBe('2027-01-20');
  expect(trend(today.value, 'pay', 'everyday').map(s => [s.from, s.value, s.running])).toEqual([['2027-02-05', 500, true]]);
});
test('a year ago is the pay period thirteen pays back', () => {
  pay();
  tx('2026-01-01', 'Cafe', -500); tx('2027-02-06', 'Cafe', -500);
  expect(compare(today.value, 'pay', 'year').then.from).toBe('2026-02-06');
  expect(compare(today.value, 'month', 'year').then.from).toBe('2026-02-01');
  expect(compare(today.value, 'pay', 'three').then.from).toBe('2026-11-13');
});
test('over time', () => {
  const s = (value: number, running = false) => ({ from: '', to: '', label: '', value, running });
  expect(trendSays([s(10000), s(12000), s(5000), s(100, true)], true, 'month')).toEqual({ is: 'better', text: 'Your last whole month was £60 below your average, and the lowest of 3.' });
  expect(trendSays([s(10000), s(5000)], true, 'month')).toBeNull();
});
test('shares always come to 100, whatever is moved', () => {
  const rows = ['buffer', 'goal:a', 'goal:b', 'saving'].map((id): Row => ({ id, name: id, target: id === 'saving' ? null : 1000, have: 0, regular: 0, by: null, pot: null, saving: null }));
  let p = tidy({ buffer: 1, 'goal:a': 1, 'goal:b': 1 }, rows);
  for (const [id, n] of [['buffer', 55], ['saving', 33], ['goal:a', 100], ['goal:a', 0], ['saving', 100], ['saving', 10]] as const) { p = slide(p, id, n); expect(sumOf(p), `${id} ${n}`).toBe(100); expect(p[id]).toBe(n); }
  // A goal that has gone gives its share back.
  expect(tidy({ buffer: 50, gone: 50 }, rows)).toEqual({ buffer: 100, 'goal:a': 0, 'goal:b': 0, saving: 0 });
  for (const c of choices(rows)) expect(sumOf(c.parts)).toBe(100);
});
test('what a split leads to: full rows pass their share on, and every penny is placed', () => {
  pay();
  const rows: Row[] = [{ id: 'buffer', name: 'B', target: 25000, have: 5000, regular: 0, by: null, pot: null, saving: null }, { id: 'goal:a', name: 'A', target: 30000, have: 0, regular: 0, by: null, pot: null, saving: null }, { id: 'saving', name: 'S', target: null, have: 0, regular: 0, by: null, pot: null, saving: null }];
  const o = outcome(today.value, rows, 10000, { buffer: 100, 'goal:a': 0, saving: 0 });
  expect(o.each).toEqual({ buffer: 10000 });
  // Two pays fill the buffer, the next three the goal.
  expect([o.done.buffer, o.done['goal:a']]).toEqual(['2027-04-02', '2027-06-25']);
  expect(o.year).toBe(130000);
  expect(sumOf(outcome(today.value, rows, 9999, { buffer: 33, 'goal:a': 33, saving: 34 }).each)).toBe(9999);
  expect(outcome(today.value, rows, 10000, { buffer: 100 }, 4).earned).toBeGreaterThan(2000);
});
test('debts join in with their interest', () => {
  pay();
  expect(places(today.value).rows.map(r => r.id)).toEqual(['saving']);
  debts.add({ name: 'Card', balance: 100000, balanceDay: today.value, apr: 24, minimum: 5000, due: addDays(today.value, 9), paidTo: today.value });
  const { rows } = places(today.value);
  expect(rows.map(r => [r.id, r.name])).toEqual([['debt', 'Card'], ['saving', 'Savings']]);
  const none = outcome(today.value, rows, 10000, { saving: 100 }), all = outcome(today.value, rows, 10000, { debt: 100 });
  expect(none.debt!.less).toBe(0);
  expect(all.debt!.months!).toBeLessThan(none.debt!.months!);
  expect(all.debt!.less!).toBeGreaterThan(5000);
  expect(all.year).toBeGreaterThan(0); // after it is cleared
});
test('goals from the Goals page: one with a pot, one without an amount, and savings with no goal count as the buffer', () => {
  pay(); main();
  const pot = accounts.add({ name: 'Car', balance: 20000, balanceDay: today.value, type: 'savings' });
  accounts.add({ name: 'Spare pot', balance: 50000, balanceDay: today.value, type: 'savings' });
  const base = { why: '', area: null, start: today.value, target: null, done: false, doneAt: null, order: 1 };
  lifeGoals.add({ ...base, title: 'Save for a car', measure: { by: 'pot', id: pot.id, target: 150000 } } as never);
  goals.add({ name: 'Emergency fund', target: 200000, start: 0, startDay: today.value, by: null, regular: 0, pot: null });
  const p = places(today.value);
  expect(p.loose).toBe(50000);
  expect(p.rows.map(r => r.id)[0]).toBe('buffer');
});
test('a plan is taken out of the forecast on pay day, ticked off once, and can be put back', () => {
  pay(); main();
  const g = goals.add({ name: 'Trip', target: 100000, start: 0, startDay: today.value, by: null, regular: 0, pot: null });
  const before = flows(today.value, '2027-03-10').length;
  const undo = applySplit(today.value, 6000, { [`goal:${g.id}`]: 50, saving: 50 });
  expect(flows(today.value, '2027-03-10').filter(f => f.id === 'split').map(f => [f.day, f.amount])).toEqual([['2027-03-05', -6000]]);
  expect(payMoves(today.value)).toMatchObject({ started: false, period: '2027-03-05' });
  today.value = '2027-03-05';
  const m = payMoves(today.value)!;
  expect([m.started, m.left, m.list.map(x => [x.name, x.amount])]).toEqual([true, 6000, [['Trip', 3000], ['Savings', 3000]]]);
  const rec = tickMove(today.value, m.period, m.list[0]);
  expect([goalSaved(g), payMoves(today.value)!.left, flows(today.value, today.value).find(f => f.id === 'split')!.amount]).toEqual([3000, 3000, -3000]);
  const back = untickMove(rec);
  expect([goalSaved(g), goalEntries.all.length, moves.all.length]).toEqual([0, 0, 0]);
  back();
  expect(goalSaved(g)).toBe(3000);
  undo();
  expect(payMoves(today.value)).toBeNull();
  today.value = '2027-02-15';
  expect(flows(today.value, '2027-03-10').length).toBe(before);
});
test('a debt payment from the plan is noted in the debt', () => {
  pay(); main();
  const d = debts.add({ name: 'Card', balance: 50000, balanceDay: '2027-02-01', apr: 20, minimum: 2000, due: '2027-03-20', paidTo: today.value });
  applySplit(today.value, 5000, { debt: 100 });
  today.value = '2027-03-05';
  const m = payMoves(today.value)!, rec = tickMove(today.value, m.period, m.list[0]);
  expect(debtLeft(d)).toBe(45000);
  untickMove(rec);
  expect(debtLeft(d)).toBe(50000);
});
test('spare is what is left after bills and everyday spending', () => {
  pay(); main(100000);
  expect(spare(today.value)).toBeNull();
  setFin('everyday', 30417);
  const s = spare(today.value)!;
  expect([s.total, s.days, s.usual, s.left]).toEqual([100000, 18, 18000, 82000]);
});
