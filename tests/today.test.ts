import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { addDays, today } from '../src/core/dates';
import { wipeDevice } from '../src/core/store';
import { addTodo, setDone, todos } from '../src/pages/todo/data';
import { addGoal, addMilestone, milestones, setGoalDone } from '../src/pages/goals/data';
import { priorityDone, prioritiesFor, savePriority } from '../src/pages/review/data';
import { dropTop, pickTop, taskParts, tickTop, topFor, topIdeas, typeTop } from '../src/today/data';

const T = '2027-01-08', MON = '2027-01-04';
beforeEach(async () => { today.value = T; await wipeDevice(); });

test('three at most, each a real task or milestone, ticked in both places', () => {
  const a = addTodo('A'), g = addGoal('G'), m = addMilestone(g.id, 'M');
  expect(pickTop(a.id, T)).toBe(true); expect(pickTop(m.id, T)).toBe(true);
  expect(typeTop('  a ', T)).toBe(true);
  expect(topFor(T)).toHaveLength(2);
  expect(typeTop('C', T)).toBe(true); expect(typeTop('D', T)).toBe(false);
  expect(todos.all.map(r => r.data.text)).toEqual(['A', 'C']);
  for (const t of topFor(T)) tickTop(t, true);
  expect(todos.get(a.id)!.data.done && milestones.get(m.id)!.data.done).toBe(true);
  dropTop(a.id);
  expect(topFor(T)).toHaveLength(2);
  expect(topFor(addDays(T, 1))).toEqual([]);
});
test('ideas run from what was left to what has waited, and a typed priority becomes the same task', () => {
  const left = addTodo('Left'), due = addTodo('Due', { due: T }), star = addTodo('Star', { starred: true }), old = addTodo('Old');
  pickTop(left.id, addDays(T, -1));
  savePriority(MON, 1, 'Typed one');
  const list = topIdeas(T, 9);
  expect(list.map(i => i.text)).toEqual(['Left', 'Typed one', 'Due', 'Star', 'Old']);
  list[1].pick(T);
  const made = topFor(T)[0];
  setDone(made.id, true);
  expect(priorityDone(prioritiesFor(MON)[0].data)).toBe(true);
  expect(topIdeas(T, 9).map(i => i.key)).toEqual([left.id, due.id, star.id, old.id]);
});
test('a milestone of a finished goal is not offered', () => {
  const g = addGoal('G'); addMilestone(g.id, 'M', T);
  expect(topIdeas(T).map(i => i.text)).toEqual(['M']);
  setGoalDone(g.id, true);
  expect(topIdeas(T)).toEqual([]);
});
test('the card lists each open task once', () => {
  const top = addTodo('Top', { due: T }); pickTop(top.id, T);
  addTodo('Late', { due: '2027-01-01', starred: true }); addTodo('Star', { starred: true }); addTodo('None'); addTodo('Far', { due: '2027-06-01' });
  const p = taskParts(T);
  expect([p.due, p.starred, p.undated].map(l => l.map(r => r.data.text))).toEqual([['Late'], ['Star'], ['None']]);
  expect(p.later).toBe(1);
});
