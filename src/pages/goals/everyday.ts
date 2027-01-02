/**
 * Small XP for everyday things. Each day has one record, worked out from what was done that day, so undoing something takes
 * its XP back, a workout sent by the watch counts like any other, and two devices always agree.
 */
import { effect } from '@preact/signals';
import { emit } from '../../core/bus';
import { addDays, today, toDay, type Day } from '../../core/dates';
import { trash, type Rec } from '../../core/store';
import { syncState } from '../../core/sync';
import { toast } from '../../core/ui';
import { workouts } from '../fitness/data';
import { historyOf, liveHabits } from '../habits/data';
import { todos, type Todo } from '../todo/data';
import { levelFor, milestones, totalXp, xp } from './data';

export const EACH = { task: 5, habit: 5, workout: 15, milestone: 20 } as const;
/** As much as one side quest, so ticking many small things never beats doing one. */
export const MOST_A_DAY = 50;
/** Nothing done before this began is counted. */
export const SINCE: Day = '2027-01-02';
const BACK = 7;
const on = (at: number | null) => (at ? toDay(new Date(at)) : null);
const many = (n: number, one: string) => (n ? [`${n} ${one}${n === 1 ? '' : 's'}`] : []);
export const dayXp = (day: Day): { points: number; title: string } => {
  if (day < SINCE) return { points: 0, title: '' };
  // Clearing away done tasks must not take their XP, so the ones in recently deleted count too.
  const tasks = [...todos.all, ...trash.value.filter((r): r is Rec<Todo> => r.kind === 'todo')].filter(r => r.data.done && on(r.data.doneAt) === day).length;
  const stops = milestones.all.filter(r => r.data.done && on(r.data.doneAt) === day).length;
  const kept = liveHabits().filter(r => historyOf(r.id).done.has(day)).length, trained = workouts.all.filter(r => r.data.day === day).length;
  return {
    points: Math.min(MOST_A_DAY, tasks * EACH.task + kept * EACH.habit + trained * EACH.workout + stops * EACH.milestone),
    title: [...many(tasks, 'task'), ...many(kept, 'habit'), ...many(trained, 'workout'), ...many(stops, 'milestone')].join(', '),
  };
};
/** Brings the last week's records up to date. Older days are settled. */
export const settleEveryday = (t: Day) => {
  const before = levelFor(totalXp()).level;
  for (let i = 0; i <= BACK; i++) {
    const day = addDays(t, -i), id = `xp:day:${day}`, now = dayXp(day), old = xp.get(id)?.data;
    if ((old?.points ?? 0) !== now.points || (old && old.title !== now.title)) xp.add({ ...now, day, from: 'day' }, id);
  }
  const { level } = levelFor(totalXp());
  if (level > before) { toast(`Level ${level}!`); emit('activity', { type: 'level.up', label: String(level) }); }
};
/** Started once by the page. It waits for a quiet moment, and never counts while records are still arriving. */
export const watchEveryday = () => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return effect(() => {
    const t = today.value, busy = syncState.value === 'syncing';
    for (let i = 0; i <= BACK; i++) { dayXp(addDays(t, -i)); xp.get(`xp:day:${addDays(t, -i)}`); }
    clearTimeout(timer);
    if (!busy) timer = setTimeout(() => settleEveryday(today.peek()), 1500);
  });
};
