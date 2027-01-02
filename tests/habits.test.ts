import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { addDays, fromDay, today } from '../src/core/dates';
import { remove, wipeDevice, put } from '../src/core/store';
import { addHabit, dayIs, habitsOn, habitWeek, historyOf, isDone, marks, runOf, setHabit, setMark, weekScore, type Habit } from '../src/pages/habits/data';
import { allTracks, changeText, setKeeping } from '../src/pages/habits/keeping';
import { steps, workouts, type Sport } from '../src/pages/fitness/data';
import { addGoal, addMilestone } from '../src/pages/goals/data';
import { addTodo, todos } from '../src/pages/todo/data';
import { writeNote } from '../src/pages/notes/data';
import { addNotTodo, slips } from '../src/pages/not-todo/data';

// A Friday. Its week starts on Monday 28 December.
const T = '2027-01-01', MON = '2026-12-28';
beforeEach(async () => { today.value = T; await wipeDevice(); });
const workout = (day: string, sport: Sport = 'run', km = 5, minutes = 30) => workouts.add({ title: 'Out', sport, day, time: null, minutes, km, kcal: null, hr: null, notes: '', exercises: [], source: 'garmin' });
const habit = (more: Partial<Habit> = {}) => addHabit('Thing', { start: '2026-12-01', ...more });

test('a run from the watch ticks the habit, and a hand can untick and retick it', () => {
  const h = habit({ auto: { by: 'workout', sport: 'run', km: 3, minutes: null } });
  workout(T); workout('2026-12-30', 'run', 2); workout('2026-12-29', 'walk');
  expect([...historyOf(h.id).done]).toEqual([T]);
  setHabit(h, T, false);
  expect(isDone(h.id, T)).toBe(false);
  setHabit(h, T, true);
  expect(isDone(h.id, T)).toBe(true);
  expect(marks.all).toHaveLength(1);
});
test('unticking a day with nothing behind it does not block a run that arrives later', () => {
  const h = habit({ auto: { by: 'workout', sport: 'any', km: null, minutes: null } });
  setHabit(h, T, true); setHabit(h, T, false);
  expect(isDone(h.id, T)).toBe(false);
  workout(T);
  expect(isDone(h.id, T)).toBe(true);
});
test('a tick made on two devices is one record, and days to come cannot be ticked', () => {
  const h = habit();
  setMark(h.id, T, 'done'); setMark(h.id, T, 'skip'); setMark(h.id, T, 'done');
  setHabit(h, addDays(T, 1), true);
  expect(marks.all.map(m => m.id)).toEqual([`habit-mark:${h.id}:${T}`]);
});
test('diary entries and tags tick', () => {
  const d = habit({ auto: { by: 'note', type: 'diary' } }), g = habit({ auto: { by: 'tag' } });
  writeNote('n', 'diary', '2026-12-30', { title: 'Hello' });
  put('note', 'n2', { type: 'daily', day: '2026-12-31', title: 'x', parts: {}, tags: [g.id] });
  expect([...historyOf(d.id).done]).toEqual(['2026-12-30']);
  expect([...historyOf(g.id).done]).toEqual(['2026-12-31']);
});
test('tasks tick the habit of their goal or its area, however deep, and after being cleared away', () => {
  put('area', 'a', { name: 'Work', icon: 'star', vision: '', order: 1 });
  const g = addGoal('Certificate', { area: 'a' }), m = addMilestone(g.id, 'Chapter one');
  const byGoal = habit({ auto: { by: 'task', at: g.id } }), byArea = habit({ auto: { by: 'task', at: 'a' } }), other = habit({ auto: { by: 'task', at: addGoal('Other').id } });
  const done = (at: string | null, day: string) => todos.patch(addTodo('Read', { at }).id, { done: true, doneAt: fromDay(day).getTime() });
  done(m.id, '2026-12-29'); done(null, '2026-12-30');
  remove(...todos.all.map(r => r.id));
  expect([...historyOf(byGoal.id).done]).toEqual(['2026-12-29']);
  expect([...historyOf(byArea.id).done]).toEqual(['2026-12-29']);
  expect(historyOf(other.id).done.size).toBe(0);
});
test('streaks pass over days off and skipped days, and today waits until it is over', () => {
  const h = habit({ plan: { on: 'days', days: [0, 1, 2, 3, 4] }, start: '2026-12-21' });
  for (const d of ['2026-12-21', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-28', '2026-12-29', '2026-12-31']) setMark(h.id, d, 'done');
  setMark(h.id, '2026-12-30', 'skip');
  expect(runOf(h, T)).toEqual({ now: 6, best: 6, unit: 'day' });
  expect(dayIs(h, '2026-12-22', T)).toBe('missed');
  expect(dayIs(h, '2026-12-26', T)).toBe('off');
  expect(dayIs(h, T, T)).toBe('open');
  expect(habitWeek(h, MON, T)).toEqual({ kept: 3, aimed: 3 });
  expect(runOf(h, addDays(T, 1)).now).toBe(0);
});
test('times a week: this week is only missed once it cannot be done any more', () => {
  const h = habit({ plan: { on: 'week', times: 3 }, start: '2026-12-14' });
  for (const d of ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-21', '2026-12-22', '2026-12-23', MON]) setMark(h.id, d, 'done');
  expect(habitWeek(h, '2026-12-14', T)).toEqual({ kept: 3, aimed: 3 });
  expect(habitWeek(h, MON, T)).toEqual({ kept: 1, aimed: 1 }); // Friday, Saturday and Sunday are left
  expect(runOf(h, T)).toEqual({ now: 2, best: 2, unit: 'week' });
  expect(habitWeek(h, MON, '2027-01-03')).toEqual({ kept: 1, aimed: 2 });
  expect(runOf(h, '2027-01-03').now).toBe(0);
  expect(weekScore(2, 3, MON, '2027-01-03', '2027-01-02', true)).toEqual({ kept: 2, aimed: 2 }); // started on the Saturday
});
test('a day shows what is meant for it, and not what was archived or had not begun', () => {
  const a = habit(); habit({ plan: { on: 'days', days: [0] } }); habit({ archived: T }); habit({ start: T });
  expect(habitsOn('2026-12-31').map(r => r.id)).toEqual([a.id]);
  expect(habitsOn(addDays(T, 1))).toEqual([]);
});
test('keeping up compares four weeks with the four before, and leaves out what has no records', () => {
  expect(allTracks(T)).toEqual([]);
  for (let i = 1; i <= 56; i++) steps.add({ day: addDays(T, -i), steps: i <= 28 ? 9000 : 100, source: 'garmin' });
  const [s, ...rest] = allTracks(T);
  expect(rest).toEqual([]);
  expect(s).toMatchObject({ id: 'steps', now: 1 });
  expect(s.before).toBeLessThan(0.2);
  expect(changeText(s)).toMatch(/^Up from/);
});
test('writing has its own aim, late tasks count against, and slips count once a day', () => {
  writeNote('n', 'diary', '2026-12-21', { title: 'x' }); writeNote('m', 'daily', '2026-12-21', { title: 'x' }); writeNote('o', 'daily', '2026-12-23', { title: 'x' });
  setKeeping({ writing: 2 });
  const task = (due: string, doneOn: string | null) => todos.patch(addTodo('t', { due }).id, { done: !!doneOn, doneAt: doneOn ? fromDay(doneOn).getTime() : null });
  task('2026-12-22', '2026-12-22'); task('2026-12-22', '2026-12-24'); task('2026-12-29', null); task(T, null);
  const n = addNotTodo('Scrolling', { start: '2026-12-21' });
  slips.add({ habit: n.id, day: '2026-12-22' }); slips.add({ habit: n.id, day: '2026-12-22' });
  const by = (id: string) => allTracks(T).find(x => x.id === id)!.weeks.slice(-2).map(w => [w.kept, w.aimed]);
  expect(by('writing')).toEqual([[2, 2], [0, 0]]);
  expect(by('tasks')).toEqual([[1, 2], [0, 1]]);
  expect(by('not-todo')).toEqual([[6, 7], [5, 5]]);
});
