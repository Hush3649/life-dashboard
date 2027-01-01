/**
 * Habits, and the ticks that fill them.
 *
 * A `habit-mark` is one habit on one day. Its id names both, so a tick in a note, on the home card or on the
 * Habits page is the same record. Automatic ticks are never stored: they are worked out from the workouts, notes
 * and tasks themselves, and a mark made by hand always wins over them.
 */
import { computed } from '@preact/signals';
import { allRecords, collection, getRec, purge, recordsOf, trash, type Rec } from '../../core/store';
import { byOrder, nextOrder, type Ordered } from '../../core/order';
import { addDays, daysBetween, today, toDay, weekStart, type Day } from '../../core/dates';
import { emit } from '../../core/bus';
import { foods, fmtMins, fmtNum, sleeps, SPORTS, steps, target, weights, workouts, type Sport } from '../fitness/data';
import { entries, knownTo, mainAccount } from '../finance/data';
import { dayMoney } from '../finance/today';
import { notes, TYPE_NAMES } from '../notes/data';
import { goals, milestones, placeOf, xp } from '../goals/data';
import { todos, type Todo } from '../todo/data';

/** Weekdays count from Monday, 0 to 6. */
export type Plan = { on: 'days'; days: number[] } | { on: 'week'; times: number };
/** What ticks a habit by itself. */
export type Auto =
  | { by: 'workout'; sport: Sport | 'any'; minutes: number | null; km: number | null }
  | { by: 'steps'; least: number | null }
  | { by: 'sleep'; hours: number | null }
  | { by: 'food' } | { by: 'weight' }
  | { by: 'note'; type: 'any' | 'daily' | 'diary' }
  | { by: 'tag' }
  /** Spending at or under the day's budget, once the day is over. */
  | { by: 'budget' }
  /** A goal or life area id, or null for any task at all. */
  | { by: 'task'; at: string | null }
  | { by: 'quest'; id: string | null };
export interface Habit extends Ordered {
  title: string; why: string; icon: string; plan: Plan; auto: Auto | null;
  /** The goal or life area it helps. */
  at: string | null;
  /** Nothing before this day is counted. */
  start: Day;
  /** Put away on this day, with its history kept. */
  archived: Day | null;
}
/** `not` switches off an automatic tick. `none` says nothing, as if there were no mark. */
export type State = 'done' | 'skip' | 'not' | 'none';
export interface Mark { habit: string; day: Day; state: State }
export const habits = collection<Habit>('habit');
export const marks = collection<Mark>('habit-mark');

export const EVERY_DAY: Plan = { on: 'days', days: [0, 1, 2, 3, 4, 5, 6] };
export const dayIndex = (d: Day) => daysBetween(weekStart(d), d);
export const weekDays = (week: Day) => Array.from({ length: 7 }, (_, i) => addDays(week, i));
export const liveHabits = () => habits.all.filter(r => !r.data.archived).sort(byOrder);
export const archivedHabits = () => habits.all.filter(r => r.data.archived).sort((a, b) => b.data.archived!.localeCompare(a.data.archived!));
export const habitsAt = (id: string) => liveHabits().filter(r => r.data.at === id);
export const addHabit = (title: string, more: Partial<Habit> = {}) =>
  habits.add({ title: title.trim(), why: '', icon: 'badge-check', plan: EVERY_DAY, auto: null, at: null, start: today.peek(), archived: null, order: nextOrder(habits.all), ...more });

/* ---------- What ticks a habit by itself ---------- */
const on = (at: number | null) => (at ? toDay(new Date(at)) : null);
const within = (at: string | null | undefined, id: string) => {
  const p = placeOf(at);
  return !!p && (p.area?.id === id || p.goal?.id === id || p.goal?.data.area === id);
};
/** Each day something happened that ticks this habit, with what it was. */
export const autoDays = (id: string, a: Auto | null): Map<Day, string> => {
  const out = new Map<Day, string>();
  const add = (day: Day | null, what: string) => { if (day && !out.has(day)) out.set(day, what); };
  if (!a) return out;
  if (a.by === 'workout') for (const { data: w } of workouts.all) {
    if ((a.sport === 'any' || w.sport === a.sport) && (!a.minutes || (w.minutes ?? 0) >= a.minutes) && (!a.km || (w.km ?? 0) >= a.km)) add(w.day, w.title || SPORTS[w.sport]);
  }
  if (a.by === 'steps') { const least = a.least ?? target('steps'); for (const { data: s } of steps.all) if (s.steps >= least) add(s.day, `${fmtNum(s.steps)} steps`); }
  if (a.by === 'sleep') { const least = (a.hours ?? target('sleep')) * 60; for (const { data: s } of sleeps.all) if ((s.minutes ?? 0) >= least) add(s.day, `${fmtMins(s.minutes!)} asleep`); }
  if (a.by === 'food') for (const { data: f } of foods.all) add(f.day, 'Food logged');
  if (a.by === 'weight') for (const { data: w } of weights.all) add(w.day, `${fmtNum(w.kg, 1)} kg`);
  if (a.by === 'note') for (const { data: n } of notes.all) if (a.type === 'any' || n.type === a.type) add(n.day, TYPE_NAMES[n.type]);
  if (a.by === 'tag') for (const d of taggedDays(id)) add(d, 'A note tagged with it');
  if (a.by === 'budget') for (const d of budgetDays()) if (d.ok) add(d.day, 'Within the budget');
  if (a.by === 'task') {
    // Clearing away done tasks must not undo the day, so the ones in recently deleted count too.
    const tasks = [...todos.all, ...trash.value.filter((r): r is Rec<Todo> => r.kind === 'todo')];
    for (const r of tasks) if (r.data.done && (!a.at || within(r.data.at, a.at))) add(on(r.data.doneAt), r.data.text);
    for (const r of milestones.all) if (r.data.done && (!a.at || within(r.id, a.at))) add(on(r.data.doneAt), r.data.title);
  }
  if (a.by === 'quest') for (const r of xp.all) if (r.data.from === 'quest' && (!a.id || r.id === `xp:quest:${a.id}` || r.id.startsWith(`xp:quest:${a.id}:`))) add(r.data.day, r.data.title);
  return out;
};
/** Each finished day with a budget, and whether it held. A day the bank has not reported on yet is left out. */
const budgets = computed(() => {
  const main = mainAccount(), known = main ? knownTo(main) : entries.value[0]?.day ?? '', t = today.value;
  return recordsOf('fin-day').map(r => r.id.slice(8)).filter(d => d < t && d <= known).flatMap(day => { const m = dayMoney(day); return m ? [{ day, ok: m.spent <= m.budget }] : []; });
});
export const budgetDays = (): { day: Day; ok: boolean }[] => budgets.value;
const taggedDays = (id: string): Day[] => notes.all.filter(r => (r.data as { tags?: string[] }).tags?.includes(id)).map(r => r.data.day);

/* ---------- Days ---------- */
export interface History { auto: Map<Day, string>; done: Set<Day>; skip: Set<Day> }
/** Every habit's days, worked out again only when something behind them changes. */
const histories = computed(() => {
  const out = new Map<string, History>();
  for (const r of habits.all) { const auto = autoDays(r.id, r.data.auto); out.set(r.id, { auto, done: new Set(auto.keys()), skip: new Set() }); }
  for (const { data: m } of marks.all) {
    const h = out.get(m.habit);
    if (!h || m.state === 'none') continue;
    if (m.state === 'done') h.done.add(m.day); else h.done.delete(m.day);
    if (m.state === 'skip') h.skip.add(m.day);
  }
  return out;
});
const NOTHING: History = { auto: new Map(), done: new Set(), skip: new Set() };
export const historyOf = (id: string) => histories.value.get(id) ?? NOTHING;
export const setMark = (habit: string, day: Day, state: State) => {
  const id = `habit-mark:${habit}:${day}`, old = marks.get(id);
  if (!habits.get(habit) || (old?.data.state ?? 'none') === state) return;
  marks.add({ habit, day, state }, id);
};
export const isDone = (id: string, day: Day) => historyOf(id).done.has(day);
export const setHabit = (r: Rec<Habit>, day: Day, done: boolean) => {
  const auto = historyOf(r.id).auto.has(day);
  if (day > today.peek() || isDone(r.id, day) === done) return;
  setMark(r.id, day, done ? (auto ? 'none' : 'done') : auto ? 'not' : 'none');
  if (done) emit('activity', { type: 'habit.done', label: r.data.title });
};
/** Whether a day is one it is meant for. A habit done so many times a week can be done on any day. */
export const isMeant = (h: Habit, day: Day) => day >= h.start && (h.plan.on === 'week' || h.plan.days.includes(dayIndex(day)));
export type DayIs = 'done' | 'skip' | 'missed' | 'open' | 'off' | 'later';
export const dayIs = (r: Rec<Habit>, day: Day, t: Day): DayIs => {
  const h = historyOf(r.id);
  if (h.done.has(day)) return 'done';
  if (day > t) return 'later';
  if (h.skip.has(day)) return 'skip';
  if (!isMeant(r.data, day) || (r.data.plan.on === 'week' && day < t)) return 'off';
  return day === t ? 'open' : 'missed';
};
/** The habits to show for a day: meant for it, or done anyway. */
export const habitsOn = (day: Day) => liveHabits().filter(r => day <= today.value && (isMeant(r.data, day) || isDone(r.id, day)));

/* ---------- Counting ---------- */
export interface Score { kept: number; aimed: number }
/**
 * How much of a weekly number was kept. Extra does not count towards other weeks, and a week still going counts
 * as missed only what there are no days left for.
 */
export const weekScore = (done: number, times: number, week: Day, t: Day, from: Day = week, doneToday = false, blocked = 0): Score => {
  const end = addDays(week, 6);
  if (from > end || week > t) return { kept: 0, aimed: 0 };
  const first = from > week ? from : week;
  const need = Math.max(0, Math.min(times, daysBetween(first, end) + 1 - blocked));
  const left = t > end ? 0 : daysBetween(t, end) + (doneToday ? 0 : 1);
  const kept = Math.min(done, need);
  return { kept, aimed: Math.max(kept, need - left) };
};
export const habitWeek = (r: Rec<Habit>, week: Day, t: Day): Score => {
  const h = historyOf(r.id), p = r.data.plan, days = weekDays(week).filter(d => d >= r.data.start && d <= t);
  const done = days.filter(d => h.done.has(d));
  if (p.on === 'week') return weekScore(done.length, p.times, week, t, r.data.start, h.done.has(t) || h.skip.has(t), weekDays(week).filter(d => d >= r.data.start && h.skip.has(d)).length);
  const meant = days.filter(d => p.days.includes(dayIndex(d)));
  const kept = meant.filter(d => h.done.has(d)).length;
  return { kept, aimed: meant.filter(d => h.done.has(d) || (d < t && !h.skip.has(d))).length };
};
export const sum = (l: readonly Score[]): Score => l.reduce((a, b) => ({ kept: a.kept + b.kept, aimed: a.aimed + b.aimed }), { kept: 0, aimed: 0 });
export const share = (s: Score) => (s.aimed ? s.kept / s.aimed : null);
/** Mondays, oldest first, ending with this week's. */
export const lastWeeks = (t: Day, n: number) => Array.from({ length: n }, (_, i) => addDays(weekStart(t), -7 * (n - 1 - i)));

export interface Run { now: number; best: number; unit: 'day' | 'week' }
/** In a row. Days it is not meant for and skipped days neither add nor break, and nor does today until it is over. */
export const runOf = (r: Rec<Habit>, t: Day): Run => {
  const p = r.data.plan, h = historyOf(r.id);
  let now = 0, best = 0;
  const step = (kept: boolean) => { now = kept ? now + 1 : 0; best = Math.max(best, now); };
  if (p.on === 'week') {
    for (let w = weekStart(r.data.start); w <= t; w = addDays(w, 7)) {
      const s = habitWeek(r, w, t), over = addDays(w, 6) < t;
      const need = weekScore(7, p.times, w, t, r.data.start, true, weekDays(w).filter(d => d >= r.data.start && h.skip.has(d)).length).kept;
      if (need && (s.kept >= need || over || s.aimed > s.kept)) step(s.kept >= need);
    }
    return { now, best, unit: 'week' };
  }
  for (let d = r.data.start; d <= t; d = addDays(d, 1)) {
    if (!p.days.includes(dayIndex(d)) || h.skip.has(d)) continue;
    if (h.done.has(d)) step(true); else if (d < t) step(false);
  }
  return { now, best, unit: 'day' };
};
export const sweepHabits = () => purge(...allRecords().filter(r => r.kind === 'habit-mark' && !r.purged && getRec(r.data.habit)?.purged).map(r => r.id));

/* ---------- In words ---------- */
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const planText = (p: Plan) => {
  if (p.on === 'week') return p.times === 1 ? 'Once a week' : p.times === 2 ? 'Twice a week' : `${p.times} times a week`;
  const key = [...p.days].sort().join('');
  return key === '0123456' ? 'Every day' : key === '01234' ? 'Weekdays' : key === '56' ? 'Weekends' : [...p.days].sort().map(d => DAYS[d]).join(', ');
};
const nameAt = (id: string) => goals.all.find(g => g.id === id)?.data.title ?? (getRec(id)?.data.name as string | undefined) ?? 'something deleted';
export const autoText = (a: Auto | null): string => {
  if (!a) return '';
  switch (a.by) {
    case 'workout': return [`after ${a.sport === 'any' ? 'any workout' : a.sport === 'strength' ? 'a strength session' : a.sport === 'sport' ? 'playing a sport' : a.sport === 'other' ? 'any other workout' : `a ${SPORTS[a.sport].toLowerCase()}`}`, [a.km && `${a.km} km`, a.minutes && `${a.minutes} min`].filter(Boolean).join(' and ')].filter(Boolean).join(' of at least ');
    case 'steps': return `at ${fmtNum(a.least ?? target('steps'))} steps`;
    case 'sleep': return `after ${fmtNum(a.hours ?? target('sleep'), 1)} hours of sleep`;
    case 'food': return 'when food is logged';
    case 'weight': return 'when your weight is logged';
    case 'note': return a.type === 'any' ? 'when you write a daily note or diary entry' : a.type === 'daily' ? 'when you write the daily note' : 'when you write in the diary';
    case 'tag': return 'when a note is tagged with it';
    case 'budget': return 'after a day within your budget';
    case 'task': return a.at ? `when a task for ${nameAt(a.at)} is done` : 'when any task is done';
    case 'quest': return 'when a side quest is done';
  }
};
