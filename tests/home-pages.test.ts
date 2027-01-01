import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { getRec, wipeDevice } from '../src/core/store';
import { blankCountdown, countdowns, nextDay, pastOf, saveCountdown, startOf, stateOf, timeLeft, type Countdown } from '../src/pages/countdowns/data';
import { jobs, logs, logsOf, markDone, nextDue, putOff, stateOf as jobState, type Job } from '../src/pages/maintenance/data';
import { parsePrice, money } from '../src/pages/wishlist/data';
import { combine, scaleLine } from '../src/pages/shopping/amounts';
import { addToShopping, shopping, toBuy } from '../src/pages/shopping/data';
import { toLines } from '../src/pages/recipes/data';

beforeEach(wipeDevice);
const cd = (x: Partial<Countdown>): Countdown => ({ ...blankCountdown('2027-01-01'), title: 'x', day: '2027-01-10', ...x });
const made = (data: Countdown, on: string) => ({ ...countdowns.add(data), createdAt: startOf(on, '12:00') });

test('a countdown lasts all day, or an hour when it has a time', () => {
  expect(nextDay(cd({}), startOf('2027-01-10', '23:59'))).toBe('2027-01-10');
  expect(nextDay(cd({}), startOf('2027-01-11', null))).toBe(null);
  expect(nextDay(cd({ time: '09:00' }), startOf('2027-01-10', '09:59'))).toBe('2027-01-10');
  expect(nextDay(cd({ time: '09:00' }), startOf('2027-01-10', '10:00'))).toBe(null);
});

test('repeating countdowns roll on, stop at their end, and measure from the date before', () => {
  const yearly = cd({ day: '2020-02-29', repeat: { every: 1, unit: 'year' } });
  expect(nextDay(yearly, startOf('2027-02-28', '12:00'))).toBe('2027-02-28');
  expect(nextDay(yearly, startOf('2027-03-01', null))).toBe('2028-02-29');
  const weekly = cd({ repeat: { every: 1, unit: 'week', until: '2027-01-20' } });
  expect(nextDay(weekly, startOf('2027-01-12', null))).toBe('2027-01-17');
  expect(nextDay(weekly, startOf('2027-01-19', null))).toBe(null);
  const s = stateOf(made(cd({ repeat: { every: 1, unit: 'week' } }), '2027-01-01'), startOf('2027-01-13', '12:00'))!;
  expect(s.day).toBe('2027-01-17');
  expect(s.progress).toBeCloseTo(0.5);
});

test('progress starts empty when it is made, and never leaves 0 to 1', () => {
  const r = made(cd({}), '2027-01-01');
  expect(stateOf(r, r.createdAt)!.progress).toBe(0);
  expect(stateOf(r, startOf('2027-01-10', '08:00'))!).toMatchObject({ here: true, progress: 1 });
  expect(stateOf({ ...r, data: cd({ from: '2027-02-01' }) }, startOf('2027-01-05', null))!.progress).toBe(0);
});

test('history lists only dates since it was made, and survives a change of date', () => {
  const r = made(cd({ day: '2000-01-03', repeat: { every: 1, unit: 'week' } }), '2027-01-01');
  expect(pastOf(r, startOf('2027-01-18', '12:00'))).toEqual(['2027-01-11', '2027-01-04']);
  const weekly = countdowns.add(cd({ day: '2000-01-03', repeat: { every: 1, unit: 'day' } }));
  const later = weekly.createdAt + 3 * 864e5;
  const before = pastOf(weekly, later);
  expect(before.length).toBeGreaterThan(1);
  saveCountdown(weekly.id, { ...weekly.data, day: '2099-01-01' }, later);
  expect(pastOf(countdowns.get(weekly.id)!, later)).toEqual(before);
});

test('time left counts calendar days', () => {
  expect(timeLeft(startOf('2027-01-01', '18:00'), startOf('2027-01-03', '09:30'))).toEqual({ days: 1, hours: 15, minutes: 30, seconds: 0 });
  // The clocks go forward in the UK on 28 March 2027.
  expect(timeLeft(startOf('2027-03-27', '12:00'), startOf('2027-03-29', '12:00'))).toEqual({ days: 2, hours: 0, minutes: 0, seconds: 0 });
  expect(timeLeft(2, 1)).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0 });
});

const job = (x: Partial<Job> = {}): Job => ({ title: 'Filter', every: 3, unit: 'month', fixed: false, anchor: '2027-01-10', due: '2027-01-10', dueFor: null, notes: '', remind: 0, ...x });
const due = (id: string) => nextDue(jobs.get(id)!.data, logsOf(id)[0]);

test('the next date counts from when it was done, and undoing puts it back', () => {
  const { id } = jobs.add(job());
  expect(due(id)).toBe('2027-01-10');
  const log = markDone(id, '2027-01-20')!;
  expect(due(id)).toBe('2027-04-20');
  logs.remove(log);
  expect(due(id)).toBe('2027-01-10');
});

test('an earlier date added later does not move the next one', () => {
  const { id } = jobs.add(job());
  markDone(id, '2027-01-20');
  markDone(id, '2026-10-01');
  expect(due(id)).toBe('2027-04-20');
});

test('fixed dates stay put whether it is done early or late', () => {
  const { id } = jobs.add(job({ fixed: true, every: 1, due: '2027-01-31', anchor: '2027-01-31' }));
  markDone(id, '2027-01-25');
  expect(due(id)).toBe('2027-02-28');
  markDone(id, '2027-04-02');
  expect(due(id)).toBe('2027-04-30');
  putOff(id, '2027-05-07');
  expect(due(id)).toBe('2027-05-07');
  markDone(id, '2027-05-07');
  expect(due(id)).toBe('2027-05-31');
});

test('overdue, soon and later', () => {
  const at = (day: string, x: Partial<Job> = {}) => jobState(jobs.add(job({ due: day, ...x })), '2027-01-10').stage;
  expect([at('2027-01-09'), at('2027-01-10'), at('2027-01-24'), at('2027-01-25')]).toEqual(['overdue', 'soon', 'soon', 'later']);
  expect(at('2027-01-15', { every: 1, unit: 'week' })).toBe('later');
});

test('prices', () => {
  expect(['£1,299.99', '24.5', ' 10 ', '', 'about 20', '1,2', '-5'].map(parsePrice)).toEqual([129999, 2450, 1000, null, undefined, undefined, undefined]);
  expect([money(129999), money(1000)]).toEqual(['£1,299.99', '£10']);
});

test('scaling a recipe', () => {
  const x = (l: string) => scaleLine(l, 2);
  expect(['200g flour', '1½ tsp salt', '1/2 onion', '1 1/2 cups milk', '2-3 carrots', '1 x 400g tin tomatoes', 'Salt'].map(x)).toEqual(['400g flour', '3 tsp salt', '1 onion', '3 cups milk', '4-6 carrots', '2 x 400g tin tomatoes', 'Salt']);
  expect(scaleLine('1 egg', 0.5)).toBe('½ egg');
  expect(scaleLine('1/8 tsp salt', 0.25)).toBe('0.03 tsp salt');
});

test('joining shopping lines', () => {
  expect(combine('200g flour', '100 g Flour')).toBe('300g flour');
  expect(combine('800g potatoes', '0.5kg potatoes')).toBe('1.3kg potatoes');
  expect(combine('2 eggs', '3 eggs')).toBe('5 eggs');
  expect(combine('2 tbsp olive oil', '1 tablespoon olive oil')).toBe('3 tbsp olive oil');
  expect(combine('Bread', 'bread')).toBe('Bread');
  for (const [a, b] of [['200g flour', '2 flour'], ['200g flour', '200ml flour'], ['Milk', '500ml milk'], ['2-3 carrots', '2 carrots'], ['1 x 400g tin beans', '1 x 200g tin beans']]) expect(combine(a, b)).toBe(null);
});

test('sending a recipe to the list joins lines, and undo takes out only what it added', () => {
  addToShopping(['2 eggs', 'Bread']);
  const { count, undo } = addToShopping(['3 eggs', '200g flour', '100g flour'], 'Pancakes');
  expect(count).toBe(3);
  expect(toBuy().map(r => r.data.text)).toEqual(['5 eggs', 'Bread', '300g flour']);
  expect(toBuy()[0].data.recipes).toEqual(['Pancakes']);
  undo();
  expect(toBuy().map(r => [r.data.text, r.data.recipes])).toEqual([['2 eggs', []], ['Bread', []]]);
  expect(shopping.all.every(r => getRec(r.id))).toBe(true);
});

test('pasted recipe text', () => {
  expect(toLines('- 200g flour\n\n• 2 eggs\n')).toEqual(['200g flour', '2 eggs']);
  expect(toLines('1. Mix\n2) Rest\nStep 3: Fry\n30 minutes in the oven\n1.5 litres in', true)).toEqual(['Mix', 'Rest', 'Fry', '30 minutes in the oven', '1.5 litres in']);
});
