import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { today } from '../src/core/dates';
import { everyPage, register } from '../src/core/registry';
import { wipeDevice } from '../src/core/store';
import { addArea, areas } from '../src/pages/areas/data';
import { areaAt, owners, setPages, statusOf, waitingIn } from '../src/pages/areas/due';
import { addGoal, addMilestone } from '../src/pages/goals/data';
import { addTodo, setDone, todos } from '../src/pages/todo/data';
import { drawIsland, HEIGHT, layout, type Night } from '../src/pages/home/island';
import { moveIsland, newFrame, penOn, weather } from '../src/pages/home/alive';
import { drawPerson, livePeople, startPeople, type Ground } from '../src/pages/home/people';
import { facts, gardens, grownBy, putByLately, siteNow, wordsOf } from '../src/pages/home/folk';
import { night, NIGHTS, outside } from '../src/core/nights';
import { setSetting } from '../src/core/settings';
import { nightFor } from '../src/weather/outside';
import { goalEntries } from '../src/pages/finance/data';
import { setGoalDone, setMilestoneDone } from '../src/pages/goals/data';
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
    expect(pic.px).toHaveLength(pic.width * HEIGHT);
  }
  // A light going on changes the picture.
  const dark = drawIsland('snow', [{ kind: 'hill', lit: false }]).px;
  expect(drawIsland('snow', [{ kind: 'hill', lit: true }]).px.some((v, i) => v !== dark[i])).toBe(true);
  // So does a garden, and a floor on the tower.
  expect(drawIsland('snow', [{ kind: 'hill', lit: false, grown: 2 }]).px.some((v, i) => v !== dark[i])).toBe(true);
  const plot = drawIsland('rain', [], { floors: 3, done: 1 }).px;
  expect(drawIsland('rain', [], { floors: 3, done: 2 }).px.some((v, i) => v !== plot[i])).toBe(true);
});
test('every night moves, and people stay on the island', () => {
  for (const n of [...NIGHTS.map(x => x.id), 'dawn'] as Night[]) {
    const s = drawIsland(n, [{ kind: 'people', lit: true }, { kind: 'brush', lit: false }]), shot = (tick: number) => { const f = newFrame(s.width, false); f.px.set(s.px); const put = penOn(f, s.depth); moveIsland(s, put, tick, true); weather(n, s.width, put, tick, 60); return f.px; };
    const a = shot(4), b = shot(9);
    expect(a.some((v, i) => v !== b[i]), n).toBe(true);
    expect(b.every(v => v >= 0 && v <= 0xffffff), n).toBe(true);
  }
  const g: Ground = { road: () => 100, from: 50, to: 400, doors: [[80, 85], [200, 108]], beds: [[120, 84]], site: [70, 118], jetty: [30, 110], islet: [480, 61], gym: [150, 86] };
  const f = { caught: true, training: false, thoughts: 4, building: true, party: false }, all = startPeople(g), seen: string[] = [], frame = newFrame(600, true), put = penOn(frame), c = drawIsland('rain', []).c;
  for (let t = 0; t < 6000; t++) {
    livePeople(all, g, f, t, { x: 260, y: 100, half: 12, still: true }, how => seen.push(how));
    for (const p of all) { expect(p.x).toBeGreaterThan(20); expect(p.x).toBeLessThan(500); expect(p.y).toBeGreaterThan(55); expect(p.y).toBeLessThan(122); if (t % 40 === 0) drawPerson(put, p, c, 'storm', f, t); }
  }
  // The cat was visited, and nobody came while he was away.
  expect(seen.filter(x => x !== 'wait').length).toBeGreaterThan(1);
  for (let t = 6000; t < 9000; t++) livePeople(all, g, f, t, null, () => { throw new Error('nobody to see'); });
});
test('the people go by what is really there', () => {
  expect(facts()).toEqual({ caught: false, training: false, thoughts: 0, building: false, party: false });
  expect(siteNow()).toBeNull();
  goalEntries.add({ goal: 'x', day: '2027-01-04', amount: 2500, note: '' });
  goalEntries.add({ goal: 'x', day: '2026-11-01', amount: 9900, note: '' });
  expect(putByLately()).toEqual({ sum: 2500, last: '2027-01-04' });
  expect(wordsOf('fisher').text).toContain('£25.00 put by');
  const home = addArea('Home', 'home').id, g = addGoal('Own place', { area: home }), a = addMilestone(g.id, 'Save'); addMilestone(g.id, 'Move');
  expect(siteNow()).toEqual({ floors: 2, done: 0 });
  setMilestoneDone(a.id, true);
  expect(siteNow()).toEqual({ floors: 2, done: 1 });
  expect(wordsOf('builder').text).toBe('Own place: 1 of 2 milestones built. Next up, Move.');
  expect(gardens().get(home)).toBe(1);
  setGoalDone(g.id, true);
  expect(gardens().get(home)).toBe(2);
  expect([0, 1, 5, 15, 400].map(grownBy)).toEqual([0, 1, 2, 3, 4]);
});
test('the night can follow the weather outside', () => {
  expect(nightFor('clear', 5)).toBe('stars'); expect(nightFor('cloud', 30)).toBe('autumn'); expect(nightFor('rain', 40)).toBe('rain');
  setSetting('night', 'real');
  expect(night()).toBe('rain');
  outside.value = 'fog';
  expect(night()).toBe('fog');
  setSetting('night', 'snow');
  expect(night()).toBe('snow');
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
