/** How well everything is being kept up, one line for each thing: habits, writing, workouts, sleep, tasks. Nothing here is stored except the aims. */
import { computed } from '@preact/signals';
import { collection, trash, type Rec } from '../../core/store';
import { addDays, today, toDay, weekStart, type Day } from '../../core/dates';
import { notes } from '../notes/data';
import { notTodos, slipsOf } from '../not-todo/data';
import { prioritiesFor, priorityDone } from '../review/data';
import { fmtNum, onDay, setTarget, sleeps, steps, target, workouts } from '../fitness/data';
import { liveSessions, sessionDone } from '../fitness/live';
import { milestones } from '../goals/data';
import { todos, type Todo } from '../todo/data';
import { budgetDays, habitWeek, lastWeeks, liveHabits, share, sum, weekDays, weekScore, type Score } from './data';

export interface Keeping { writing: number; hidden: string[] }
const kept = collection<Keeping>('keeping');
const ID = 'keeping:mine', FIRST: Keeping = { writing: 3, hidden: [] };
export const keeping = (): Keeping => { kept.all; return { ...FIRST, ...kept.get(ID)?.data }; };
export const setKeeping = (c: Partial<Keeping>) => { kept.add({ ...keeping(), ...c }, ID); };

export const WEEKS = 8;
export interface Track {
  id: string; name: string; page: string; aim: string;
  /** Oldest first, ending with this week. `aimed` is 0 for a week with nothing to keep. */
  weeks: (Score & { week: Day })[];
  /** 0 to 1, over the last four weeks and the four before. */
  now: number | null; before: number | null;
  /** An aim that can be set from here. */
  edit?: { label: string; value: number; max: number; set: (n: number) => void };
}
const on = (at: number | null) => (at ? toDay(new Date(at)) : null);
const firstDay = (l: readonly Rec<{ day: Day }>[]) => l.reduce<Day | null>((m, r) => (!m || r.data.day < m ? r.data.day : m), null);

const build = (t: Day): Track[] => {
  const weeks = lastWeeks(t, WEEKS), out: Track[] = [];
  const add = (id: string, name: string, page: string, aim: string, score: (week: Day) => Score, edit?: Track['edit']) => {
    const list = weeks.map(week => ({ week, ...score(week) }));
    // Nothing to measure in eight weeks means it is not something being kept up.
    if (list.some(w => w.aimed)) out.push({ id, name, page, aim, weeks: list, now: share(sum(list.slice(-4))), before: share(sum(list.slice(0, 4))), edit });
  };
  const inWeek = (day: Day | null, week: Day) => !!day && day >= week && day <= addDays(week, 6);
  /** Days of the week with a reading, and whether each was good enough. Today counts once it is. */
  const readings = <T extends { day: Day }>(list: readonly Rec<T>[], week: Day, good: (d: T) => boolean): Score =>
    sum(weekDays(week).filter(d => d <= t).flatMap(d => { const r = onDay(list, d); if (!r) return []; const ok = good(r.data); return ok || d < t ? [{ kept: Number(ok), aimed: 1 }] : []; }));

  const live = liveHabits();
  add('habits', 'Habits', 'habits', `${live.length} ${live.length === 1 ? 'habit' : 'habits'}`, w => sum(live.map(h => habitWeek(h, w, t))));

  const wrote = new Set(notes.all.map(r => r.data.day)), firstNote = firstDay(notes.all), aim = keeping().writing;
  if (firstNote) add('writing', 'Diary and daily notes', 'notes', `${aim} ${aim === 1 ? 'day' : 'days'} a week`, w => weekScore(weekDays(w).filter(d => d <= t && wrote.has(d)).length, aim, w, t, firstNote, wrote.has(t)),
    { label: 'Days a week you want to write', value: aim, max: 7, set: writing => setKeeping({ writing }) });

  const firstWorkout = firstDay(workouts.all), times = target('workouts');
  if (firstWorkout) add('workouts', 'Workouts', 'fitness', `${times} a week`, w => { const l = workouts.all.filter(r => inWeek(r.data.day, w) && r.data.day <= t); return weekScore(l.length, times, w, t, firstWorkout, l.some(r => r.data.day === t)); },
    { label: 'Workouts a week', value: times, max: 14, set: n => setTarget('workouts', n) });
  const plan = liveSessions().filter(s => !s.data.skipped);
  add('plan', 'Training plan', 'fitness', 'Planned sessions done', w => { const l = plan.filter(s => inWeek(s.data.day, w) && s.data.day <= t && (s.data.day < t || sessionDone(s))); return { kept: l.filter(sessionDone).length, aimed: l.length }; });
  const stepAim = target('steps'), sleepAim = target('sleep');
  add('steps', 'Steps', 'fitness', `${fmtNum(stepAim)} a day`, w => readings(steps.all, w, d => d.steps >= stepAim), { label: 'Steps a day', value: stepAim, max: 100000, set: n => setTarget('steps', n) });
  const nights = sleeps.all.filter(r => r.data.minutes !== null);
  add('sleep', 'Sleep', 'fitness', `${fmtNum(sleepAim, 1)} hours a night`, w => readings(nights, w, d => d.minutes! >= sleepAim * 60), { label: 'Hours of sleep a night', value: sleepAim, max: 14, set: n => setTarget('sleep', n) });

  const money = budgetDays();
  add('budget', 'Daily budget', 'finance', 'Days within it, leaving out bills', w => { const l = money.filter(d => inWeek(d.day, w)); return { kept: l.filter(d => d.ok).length, aimed: l.length }; });

  const dated = [
    ...[...todos.all, ...trash.value.filter((r): r is Rec<Todo> => r.kind === 'todo' && r.data.done)].map(r => r.data),
    ...milestones.all.map(r => r.data),
  ].filter(d => d.due && d.due <= t);
  add('tasks', 'Tasks on time', 'todo', 'Done by the day they were due', w => {
    const l = dated.filter(d => inWeek(d.due, w) && (d.done || d.due! < t));
    return { kept: l.filter(d => d.done && (on(d.doneAt) ?? d.due!) <= d.due!).length, aimed: l.length };
  });
  add('priorities', 'Weekly priorities', 'review', 'Three a week, if you set them', w => { const l = prioritiesFor(w), done = l.filter(r => priorityDone(r.data)).length; return { kept: done, aimed: w === weekStart(t) ? done : l.length }; });
  const stops = notTodos.all.map(r => ({ start: r.data.start, slips: new Set(slipsOf(r.id)) }));
  add('not-todo', 'Not to do', 'not-todo', 'Days without a slip', w => sum(stops.flatMap(s => weekDays(w).filter(d => d >= s.start && d <= t).map(d => ({ kept: s.slips.has(d) ? 0 : 1, aimed: 1 })))));
  return out;
};
/** The home page asks several times in one drawing, so the answer is kept until something changes. */
const current = computed(() => build(today.value));
export const allTracks = (t: Day) => (t === today.value ? current.value : build(t));
export const tracks = (t: Day) => { const off = keeping().hidden; return allTracks(t).filter(x => !off.includes(x.id)); };

export type Word = 'On top of it' | 'Getting there' | 'Slipping';
export const wordFor = (n: number): Word => (n >= 0.8 ? 'On top of it' : n >= 0.5 ? 'Getting there' : 'Slipping');
export const toneOf = (n: number) => (n >= 0.8 ? 'good' : n >= 0.5 ? 'warn' : 'bad');
/** Small changes are noise, so they are called steady. */
export const changeText = (x: Track) => {
  if (x.now === null || x.before === null) return '';
  const d = Math.round((x.now - x.before) * 100);
  return Math.abs(d) < 8 ? 'Steady' : d > 0 ? `Up from ${Math.round(x.before * 100)}%` : `Down from ${Math.round(x.before * 100)}%`;
};
