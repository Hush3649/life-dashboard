import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { addDays, fromDay, today } from '../src/core/dates';
import { remove, wipeDevice } from '../src/core/store';
import { addTodo, setDone, todos } from '../src/pages/todo/data';
import { accounts, txs } from '../src/pages/finance/data';
import { sessions, workouts } from '../src/pages/fitness/data';
import { didIn, finish, freeSlot, ideas, prioritiesFor, priorityDone, savePriority, setPriorityDone, spentIn, trainedIn, waiting } from '../src/pages/review/data';

const WEEK = '2026-12-28', SUNDAY = '2027-01-03', NEXT = '2027-01-04';
beforeEach(async () => { today.value = SUNDAY; await wipeDevice(); });
const doneOn = (text: string, day: string) => todos.patch(addTodo(text).id, { done: true, doneAt: fromDay(day).getTime() });
const pay = (day: string, name: string, amount: number, bankCategory: string) => txs.add({ day, time: '', name, text: '', amount, account: 'a', bankCategory, category: null, notes: '', source: 'bank', batch: null });
const workout = (day: string, minutes: number, sport: 'run' | 'cycle' = 'run') => workouts.add({ title: 'Out', sport, day, time: null, minutes, km: 5, kcal: null, hr: null, notes: '', exercises: [], source: 'manual' });

test('a week is ready from its Sunday to the Wednesday after, until it is reviewed', () => {
  expect(waiting(SUNDAY)).toBeNull(); // nothing happened in it
  doneOn('Call the bank', '2026-12-30');
  expect(waiting('2027-01-02')).toBeNull();
  expect(waiting(SUNDAY)).toBe(WEEK);
  expect(waiting('2027-01-06')).toBe(WEEK);
  expect(waiting('2027-01-07')).toBeNull();
  finish(WEEK);
  expect(waiting(SUNDAY)).toBeNull();
});

test('what was done keeps to the week and survives clearing away done tasks', () => {
  doneOn('Before', '2026-12-27'); doneOn('Monday', '2026-12-28'); doneOn('Sunday', SUNDAY); doneOn('After', NEXT);
  expect(didIn(WEEK).map(d => d.title)).toEqual(['Monday', 'Sunday']);
  remove(...todos.all.map(r => r.id));
  expect(didIn(WEEK)).toHaveLength(2);
});

test('spending leaves bills and savings out of the everyday part, and compares it with the weeks before', () => {
  accounts.add({ name: 'Main', balance: 0, balanceDay: '2026-11-01', type: 'everyday' }, 'a');
  for (const n of [1, 2, 3, 4]) pay(addDays(WEEK, -7 * n), 'Tesco', -4000, 'groceries');
  pay('2026-12-29', 'Tesco', -5000, 'groceries');
  pay('2026-12-30', 'Cafe', -1000, 'eating_out');
  pay('2026-12-30', 'Tesco', 500, 'groceries');
  pay('2027-01-01', 'Council', -12000, 'bills');
  pay('2027-01-02', 'Rainy day', -9900, 'savings');
  const s = spentIn(WEEK, SUNDAY)!;
  expect(s).toMatchObject({ total: 17500, bills: 12000, everyday: 5500, usual: 4000, upTo: null });
  expect(s.cats.map(c => [c.id, c.amount])).toEqual([['groceries', 4500], ['eating_out', 1000]]);
  expect(s.days).toEqual([0, 5000, 500, 0, 0, 0, 0]);
  expect(spentIn(NEXT, '2027-01-08')!.upTo).toBe('2027-01-02');
});

test('training counts the week, and only planned sessions whose day has come', () => {
  expect(trainedIn(WEEK, SUNDAY)).toBeNull();
  workout('2026-12-27', 90); workout('2026-12-29', 30); workout('2027-01-02', 45, 'cycle');
  const plan = (day: string) => sessions.add({ plan: '', week: 0, day, time: null, title: 'Run', sport: 'run', effort: 'easy', note: '', km: null, minutes: null, exercises: [], done: false, skipped: false });
  plan('2026-12-29'); plan('2026-12-31'); plan(SUNDAY); // the last is still to come
  const r = trainedIn(WEEK, SUNDAY)!;
  expect([r.list.length, r.minutes, r.km, r.kept, r.planned]).toEqual([2, 75, 10, 1, 2]);
});

test('a priority picked from a task is ticked with it, both ways', () => {
  const id = addTodo('Book the MOT', { due: '2027-01-06' }).id;
  expect(ideas(WEEK)).toEqual([{ text: 'Book the MOT', from: id, why: 'Due that week' }]);
  savePriority(NEXT, 1, 'Book the MOT', id);
  expect(ideas(WEEK)).toEqual([]);
  const p = prioritiesFor(NEXT)[0];
  setPriorityDone(p.id, true);
  expect(todos.get(id)!.data.done).toBe(true);
  setDone(id, false);
  expect(priorityDone(prioritiesFor(NEXT)[0].data)).toBe(false);
  setDone(id, true);
  remove(id);
  expect(priorityDone(prioritiesFor(NEXT)[0].data)).toBe(true);
  setPriorityDone(p.id, false);
  expect(priorityDone(prioritiesFor(NEXT)[0].data)).toBe(false);
});

test('priorities have three slots, and one left undone is offered for the next week', () => {
  savePriority(WEEK, 1, ' Finish the CV '); savePriority(WEEK, 2, 'Rest');
  setPriorityDone(prioritiesFor(WEEK)[1].id, true);
  expect(ideas(WEEK).map(i => [i.text, i.why])).toEqual([['Finish the CV', 'Not finished']]);
  for (const s of [1, 2, 3]) savePriority(NEXT, s, `p${s}`);
  expect(freeSlot(NEXT)).toBeUndefined();
  savePriority(NEXT, 2, '');
  expect(freeSlot(NEXT)).toBe(2);
  savePriority(NEXT, 2, 'again');
  expect(prioritiesFor(NEXT).map(r => r.data.text)).toEqual(['p1', 'again', 'p3']);
});
