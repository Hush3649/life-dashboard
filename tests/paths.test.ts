import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { today } from '../src/core/dates';
import { purge, put, remove, restore, wipeDevice } from '../src/core/store';
import { addArea } from '../src/pages/areas/data';
import { addGoal, addMilestone, addPath, allStops, goals, insideOf, milestones, moveStop, moveTask, newStep, part, pathOf, placeNames, placeOf, progress, setMilestoneDone, setStep, settled, stepsToTasks, stopsOn, sweepGoals, tasksAt } from '../src/pages/goals/data';
import { addTodo, openTodos, setDone, todos } from '../src/pages/todo/data';
import { addChecklist, addReminder, addSticky, clipsOn, pinnedTo, setPin } from '../src/pins/data';
import { itemsIn, lists } from '../src/pages/lists/data';

beforeEach(async () => { today.value = '2027-01-06'; await wipeDevice(); });
const names = (l: { data: { text: string } }[]) => l.map(r => r.data.text);

test('milestones hold milestones and tasks, and all of it counts', () => {
  const g = addGoal('Marathon').id, base = addMilestone(g, 'Base').id, race = addMilestone(g, 'Race').id;
  const wk1 = addMilestone(g, 'Week 1', null, { parent: base }).id;
  addMilestone(g, 'Week 2', null, { parent: base });
  const run = addTodo('Run 5k', { at: wk1 }).id;
  addTodo('Stretch', { at: wk1 });
  setDone(run, true);
  expect(part(milestones.get(wk1)!)).toBe(0.5);
  expect(part(milestones.get(base)!)).toBe(0.25);
  expect(progress(goals.get(g)!)).toBe(0.125);
  expect(pathOf(g).map(m => m.id)).toEqual([base, race]);
  expect(allStops(g).map(m => m.data.title)).toEqual(['Base', 'Week 1', 'Week 2', 'Race']);
  expect(placeNames(placeOf(wk1)!)).toEqual(['Marathon', 'Base', 'Week 1']);
  addTodo('Buy shoes', { at: g }); // loose tasks count as one more between them
  expect(progress(goals.get(g)!)).toBeCloseTo(0.25 / 3);
});

test('milestones and tasks saved before this still work', () => {
  const g = addGoal('Old').id, s = newStep('one');
  put('milestone', 'old', { goal: g, title: 'Old stop', notes: 'kept', due: null, done: false, doneAt: null, steps: [s, newStep('two')], order: 1 });
  put('todo', 'plain', { text: 'Plain', notes: '', done: false, doneAt: null, starred: false, due: null, list: null, subtasks: [], movedAt: 1, order: 1 });
  expect(stopsOn(g, null).map(m => m.id)).toEqual(['old']);
  setStep('old', s.id, true);
  expect(progress(goals.get(g)!)).toBe(0.5);
  stepsToTasks('old');
  expect(tasksAt('old').map(t => [t.data.text, t.data.done])).toEqual([['one', true], ['two', false]]);
  expect(milestones.get('old')!.data.steps).toEqual([]);
  expect(progress(goals.get(g)!)).toBe(0.5);
  expect(openTodos().map(t => t.data.text).sort()).toEqual(['Plain', 'two']);
});

test('the last step does not finish a milestone that still has a task', () => {
  const g = addGoal('G').id, m = addMilestone(g, 'M').id, s = newStep('s');
  milestones.patch(m, { steps: [s] });
  const t = addTodo('T', { at: m }).id;
  setStep(m, s.id, true);
  expect(milestones.get(m)!.data.done).toBe(false);
  setDone(t, true);
  expect(settled(milestones.get(m)!)).toBe(true);
  setMilestoneDone(m, true);
  setStep(m, s.id, false);
  expect(milestones.get(m)!.data.done).toBe(false);
});

test('tasks move between places and keep their order', () => {
  const g = addGoal('G').id, a = addMilestone(g, 'A').id, b = addMilestone(g, 'B').id, area = addArea('Health').id;
  const [t1, t2, t3] = ['1', '2', '3'].map(t => addTodo(t, { at: a }).id);
  moveTask(t3, a, 0);
  expect(names(tasksAt(a))).toEqual(['3', '1', '2']);
  moveTask(t1, b);
  moveTask(t2, b, 0);
  expect(names(tasksAt(b))).toEqual(['2', '1']);
  moveTask(t3, area);
  expect(placeOf(todos.get(t3)!.data.at)!.area!.id).toBe(area);
  moveTask(t3, null);
  expect(placeOf(todos.get(t3)!.data.at)).toBeNull();
});

test('a milestone moves with what is inside it, and never into itself', () => {
  const g = addGoal('One').id, h = addGoal('Two').id;
  const a = addMilestone(g, 'A').id, b = addMilestone(g, 'B', null, { parent: a }).id, c = addMilestone(g, 'C', null, { parent: b }).id;
  expect(moveStop(a, c)).toBe(false);
  expect(moveStop(a, a)).toBe(false);
  expect(moveStop(a, h)).toBe(true);
  expect(pathOf(g)).toHaveLength(0);
  expect(allStops(h).map(m => m.data.title)).toEqual(['A', 'B', 'C']);
  expect(placeOf(c)!.goal!.id).toBe(h);
  const p = addPath(h, 'Plan B').id;
  expect(moveStop(b, p)).toBe(true);
  expect(stopsOn(h, p).map(m => m.id)).toEqual([b]);
  expect(insideOf(a)).toHaveLength(0);
  remove(p);
  expect(stopsOn(h, null).map(m => m.id)).toEqual([a, b]);
  restore(p);
  expect(stopsOn(h, p).map(m => m.id)).toEqual([b]);
});

test('deleting a milestone hides what is inside and brings it back; its tasks stay in To do', () => {
  const g = addGoal('G').id, a = addMilestone(g, 'A').id, b = addMilestone(g, 'B', null, { parent: a }).id;
  const t = addTodo('T', { at: b }).id;
  remove(a);
  expect(allStops(g)).toHaveLength(0);
  expect(placeOf(b)).toBeNull();
  expect(openTodos().map(r => r.id)).toEqual([t]);
  sweepGoals();
  restore(a);
  expect(placeOf(t)).toBeNull();
  expect(allStops(g)).toHaveLength(2);
  purge(a);
  sweepGoals();
  expect(milestones.all).toHaveLength(0);
  expect(todos.get(t)).toBeTruthy();
});

test('two devices nesting milestones in each other cannot hang the app', () => {
  const g = addGoal('G').id, a = addMilestone(g, 'A').id, b = addMilestone(g, 'B', null, { parent: a }).id;
  milestones.patch(a, { parent: b });
  expect(placeOf(a)).toBeNull();
  expect(allStops(g)).toHaveLength(0);
});

test('stickies, checklists and reminders hang on a task and pin to pages', () => {
  const t = addTodo('Race day').id;
  const s = addSticky('Bring gels', t), l = addChecklist('Kit', '- shoes\n[x] vest', t), r = addReminder('Collect bib', '2027-02-01', '09:00', t);
  expect(clipsOn(t).map(x => x.id).sort()).toEqual([s.id, l.id, r.id].sort());
  expect(itemsIn(l.id).map(i => i.data.done)).toEqual([false, true]);
  expect(lists.get(l.id)!.data.name).toBe('Kit');
  setPin('home', t, true);
  setPin('home', s.id, true);
  setPin('todo', t, true);
  expect(pinnedTo('home')).toEqual([t, s.id]);
  setPin('home', t, false);
  expect(pinnedTo('home')).toEqual([s.id]);
  expect(pinnedTo('todo')).toEqual([t]);
  remove(s.id);
  expect(pinnedTo('home')).toEqual([]);
  restore(s.id);
  expect(pinnedTo('home')).toEqual([s.id]);
});
