import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { today } from '../src/core/dates';
import { everyPage, register } from '../src/core/registry';
import { wipeDevice } from '../src/core/store';
import { addArea, areas } from '../src/pages/areas/data';
import { areaAt, owners, setPages, statusOf, waitingIn } from '../src/pages/areas/due';
import { addGoal, addMilestone } from '../src/pages/goals/data';
import { addTodo, setDone, todos } from '../src/pages/todo/data';
import { drawIsland, HEIGHT, layout } from '../src/pages/home/island';
import { AREA_ICONS } from '../src/pages/areas/icons';
import { addReminder, reminders } from '../src/pins/data';
import { dailyId, notes, writeDaily } from '../src/pages/notes/data';
import { blankJob, jobsReady } from './jobs';
import { elsewhere } from '../src/pages/todo/everything';
import { fileThought } from '../src/capture/file';
import { guess, timeIn } from '../src/capture/guess';
import { events } from '../src/pages/calendar/data';
import { shopping } from '../src/pages/shopping/data';
import todoPage from '../src/pages/todo';
import goalsPage from '../src/pages/goals';

const bills: { id: string; title: string; day: string; done?: boolean; mustDo?: boolean }[] = [];
const blank = { icon: 'star', group: 'money' as const, component: () => null };
if (!everyPage().length) {
  register(todoPage); register(goalsPage);
  register({ ...blank, id: 'finance', title: 'Finance', dates: (from, to) => bills.filter(b => b.day >= from && b.day <= to) });
  register({ ...blank, id: 'maintenance', title: 'Maintenance' });
}
beforeEach(async () => { today.value = '2027-01-06'; bills.length = 0; await wipeDevice(); });

test('a place shows its tasks, its goals and what its pages say is due', () => {
  const money = addArea('Money', 'coin').id, home = addArea('Home', 'home').id;
  expect(statusOf(waitingIn(money))).toBe('all clear');
  const isa = addTodo('Open an ISA', { at: money });
  expect(statusOf(waitingIn(money))).toBe('1 to do');
  todos.patch(isa.id, { due: '2027-01-06' });
  expect(statusOf(waitingIn(money))).toBe('1 due today');
  // Paid by itself, so nobody must do it, but it is still due.
  bills.push({ id: 'b', title: 'Rent', day: '2027-01-06' }, { id: 'gone', title: 'Old', day: '2027-01-02' }, { id: 'l', title: 'Card', day: '2027-01-04', mustDo: true });
  setDone(isa.id, true);
  expect(waitingIn(money).today.map(i => i.title)).toEqual(['Rent']);
  expect(waitingIn(money).late.map(i => i.title)).toEqual(['Card']);
  expect(statusOf(waitingIn(money))).toBe('2 due');
  const goal = addGoal('Own place', { area: home }), stop = addMilestone(goal.id, 'See three flats', '2027-01-09');
  addTodo('Ring the agent', { at: stop.id });
  expect(areaAt(stop.id)).toBe(home);
  expect(statusOf(waitingIn(home))).toBe('1 this week');
  expect(waitingIn(home).tasks).toHaveLength(1);
});
test('a page belongs to one area, guessed until it is chosen', () => {
  const a = addArea('Money', 'coin').id, b = addArea('Savings', 'coin').id;
  expect(owners.value.get('finance')).toBe(a);
  setPages(b, ['finance']);
  expect(owners.value.get('finance')).toBe(b);
  setPages(a, ['finance', 'maintenance']);
  expect(areas.get(b)!.data.pages).toEqual([]);
  expect(owners.value.get('finance')).toBe(a);
});
test('the island grows with each area, and everything on it fits', () => {
  const kinds = Object.keys(AREA_ICONS);
  expect(layout(kinds).view).toBeGreaterThan(layout(kinds.slice(0, 5)).view);
  for (const n of [0, 1, 7, 9, 24]) {
    const list = Array.from({ length: n }, (_, i) => kinds[i % kinds.length]), at = layout(list);
    expect(at.labels).toHaveLength(n);
    for (const l of [...at.labels, at.ferry, at.light, at.add]) { expect(Math.abs(l.x - at.width / 2)).toBeLessThanOrEqual(at.view / 2); expect(l.y).toBeGreaterThan(5); expect(l.y).toBeLessThan(HEIGHT - 40); }
    const pic = drawIsland('rain', list.map(kind => ({ kind, lit: true })));
    expect(pic.data).toHaveLength(pic.width * HEIGHT * 4);
  }
  // A light going on changes the picture.
  const dark = drawIsland('snow', [{ kind: 'hill', lit: false }]).data;
  expect(drawIsland('snow', [{ kind: 'hill', lit: true }]).data.some((v, i) => v !== dark[i])).toBe(true);
});
test('everything brings in what other pages keep, and ticks it there', () => {
  const home = addArea('Home', 'home').id, g = addGoal('Own place', { area: home });
  const first = addMilestone(g.id, 'Save'); addMilestone(g.id, 'Move');
  const r = addReminder('Ring mum', '2027-01-07', null, home);
  jobsReady(blankJob('Boiler', '2027-01-10'), blankJob('Gutters', '2027-06-01'));
  writeDaily('2027-01-05', { top: [{ id: 'x', text: 'Post the form', done: false }, { id: 'y', text: 'Old', done: true }] });
  const list = elsewhere();
  expect(list.map(x => x.text)).toEqual(['Ring mum', 'Boiler', 'Save', 'Post the form']);
  expect(list.map(x => x.area)).toEqual([home, home, home, null]);
  list.forEach(x => x.tick());
  expect(reminders.get(r.id)!.data.done).toBe(true);
  expect((notes.get(dailyId('2027-01-05'))!.data.parts.top as { done: boolean }[]).every(c => c.done)).toBe(true);
  expect(elsewhere().map(x => x.text)).toEqual(['Move']);
  expect(first.id).toBeTruthy();
});
test('quick capture knows times, reminders and shopping', () => {
  expect(timeIn('Dentist at 3pm on Friday')).toEqual({ time: '15:00', words: 'Dentist on Friday' });
  expect(timeIn('Call 09:05')).toEqual({ time: '09:05', words: 'Call' });
  expect(timeIn('Run 10 km')).toBeNull();
  expect(timeIn('12am snack')!.time).toBe('00:00');
  const at = { 'Dentist at 3pm on Friday': 'event', 'Remind me to ring mum': 'reminder', 'shopping: milk': 'shopping', 'Buy milk': 'todo' };
  for (const [text, place] of Object.entries(at)) expect(guess(text, '2027-01-06'), text).toBe(place);
  const area = addArea('Family', 'people').id;
  fileThought('Remind me to ring mum', 'reminder', { due: '2027-01-08', time: '10:00', at: area });
  expect(reminders.all[0].data).toEqual({ text: 'ring mum', day: '2027-01-08', time: '10:00', done: false, on: area });
  fileThought('Dentist', 'event', { due: '2027-01-08', time: '15:00' });
  expect(events.all[0].data).toMatchObject({ title: 'Dentist', day: '2027-01-08', time: '15:00' });
  fileThought('shopping: milk\nbread', 'shopping').undo!();
  expect(shopping.all).toHaveLength(0);
  fileThought('Pay in cheque', 'todo', { at: area });
  expect(todos.all[0].data.at).toBe(area);
});
