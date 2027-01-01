/** The weekly review. It keeps only the priorities and which weeks were reviewed: every figure is worked out from the other pages' records. */
import { collection, getRec, trash, type Rec } from '../../core/store';
import { addDays, daysBetween, fromDay, toDay, weekStart, type Day } from '../../core/dates';
import { datesBetween, type FeedItem } from '../../core/feed';
import { emit } from '../../core/bus';
import { openTodos, setDone, todos, type Todo } from '../todo/data';
import { goals, milestones, setMilestoneDone, xp } from '../goals/data';
import { bucket } from '../bucket/data';
import { logs } from '../maintenance/data';
import { between, cat, entries, knownTo, mainAccount, type Entry } from '../finance/data';
import { foundSubs, isForSub } from '../finance/sums';
import { subs } from '../subscriptions/data';
import type { Pence } from '../finance/money';
import { goals as fitGoals, onDay, sleeps, steps, target, weights, weekWorkouts, workouts, type Workout } from '../fitness/data';
import { isEmpty, liveSessions, sessionDone } from '../fitness/live';

/** `week` is always the Monday. */
export interface Review { week: Day; doneAt: number }
/** One of three for a week. Its id names the week and the slot, so two devices can never make six. */
export interface Priority { week: Day; slot: number; text: string; done: boolean; doneAt: number | null; /** The task or milestone it was picked from. Ticking either ticks both. */ from: string | null }
export const SLOTS = [1, 2, 3] as const;
export const reviews = collection<Review>('review');
export const priorities = collection<Priority>('priority');

/* ---------- Which week ---------- */
export const weekEnd = (week: Day) => addDays(week, 6);
export const reviewed = (week: Day) => { reviews.all; return reviews.get(`review:${week}`)?.data ?? null; };
export const finish = (week: Day) => { reviews.add({ week, doneAt: Date.now() }, `review:${week}`); emit('activity', { type: 'review.done' }); };
/** The week waiting to be looked back on: from its Sunday until the Wednesday after, unless it is done or nothing happened in it. */
export const waiting = (t: Day): Day | null => {
  const dow = fromDay(t).getDay();
  const week = dow === 0 ? weekStart(t) : dow <= 3 ? addDays(weekStart(t), -7) : null;
  return week && !reviewed(week) && (didIn(week).length || weekWorkouts(workouts.all, week).length || prioritiesFor(week).length || between(week, weekEnd(week)).some(e => e.kind === 'spend')) ? week : null;
};

/* ---------- Priorities ---------- */
export const prioritiesFor = (week: Day) => priorities.all.filter(r => r.data.week === week).sort((a, b) => a.data.slot - b.data.slot);
/** Looked up even after the task was cleared away, so a finished priority stays finished. */
const source = (p: Priority) => {
  todos.all; milestones.all;
  const r = p.from ? getRec(p.from) : undefined;
  return r && !r.purged ? (r as Rec<{ done: boolean }>) : undefined;
};
export const priorityDone = (p: Priority) => source(p)?.data.done ?? p.done;
export const setPriorityDone = (id: string, done: boolean) => {
  const r = priorities.get(id);
  if (!r || priorityDone(r.data) === done) return;
  const from = r.data.from;
  priorities.patch(id, { done, doneAt: done ? Date.now() : null });
  // A task in recently deleted cannot be ticked, so the priority carries on by itself.
  if (from && todos.get(from)) return setDone(from, done);
  if (from && milestones.get(from)) return setMilestoneDone(from, done);
  if (from) priorities.patch(id, { from: null });
  if (done) emit('activity', { type: 'priority.done', label: r.data.text });
};
export const savePriority = (week: Day, slot: number, typed: string, from: string | null = null) => {
  const id = `priority:${week}:${slot}`, old = priorities.get(id), text = typed.trim();
  if (!text) { if (old) priorities.remove(id); return; }
  if (old?.data.text === text && !from) return;
  if (old && !from) priorities.patch(id, { text, done: priorityDone(old.data), from: null });
  else priorities.add({ week, slot, text, done: false, doneAt: null, from }, id);
};
export const freeSlot = (week: Day) => SLOTS.find(s => !prioritiesFor(week).some(r => r.data.slot === s));

export interface Idea { text: string; from: string | null; why: string }
/** Things already in the app that could be a priority: what was left from this week, then what is late, due or starred. */
export const ideas = (week: Day, count = 5): Idea[] => {
  const next = addDays(week, 7), end = weekEnd(next);
  const all: Idea[] = [
    ...prioritiesFor(week).filter(r => !priorityDone(r.data)).map(r => ({ text: r.data.text, from: r.data.from, why: 'Not finished' })),
    ...openTodos().filter(r => r.data.due && r.data.due <= end).sort((a, b) => a.data.due!.localeCompare(b.data.due!)).map(r => ({ text: r.data.text, from: r.id, why: r.data.due! < next ? 'Left over' : 'Due that week' })),
    ...milestones.all.filter(r => !r.data.done && r.data.due && r.data.due <= end && goals.get(r.data.goal)).map(r => ({ text: r.data.title, from: r.id, why: goals.get(r.data.goal)!.data.title })),
    ...openTodos().filter(r => r.data.starred).map(r => ({ text: r.data.text, from: r.id, why: 'Starred' })),
  ];
  const seen = new Set(prioritiesFor(next).flatMap(r => [r.data.text.toLowerCase(), r.data.from ?? '']));
  return all.filter(i => {
    const text = i.text.trim().toLowerCase();
    if (!text || seen.has(text) || (i.from && seen.has(i.from))) return false;
    seen.add(text); if (i.from) seen.add(i.from);
    return true;
  }).slice(0, count);
};

/* ---------- What you did ---------- */
export interface Did { id: string; title: string; day: Day; page: string }
const on = (at: number | null) => (at ? toDay(new Date(at)) : null);
export const didIn = (week: Day): Did[] => {
  const end = weekEnd(week), out: Did[] = [];
  const add = (id: string, title: string, day: Day | null, page: string) => { if (day && day >= week && day <= end) out.push({ id, title, day, page }); };
  // Clearing away done tasks must not undo the week, so the ones in recently deleted count too.
  for (const r of [...todos.all, ...trash.value.filter((x): x is Rec<Todo> => x.kind === 'todo')]) if (r.data.done) add(r.id, r.data.text, on(r.data.doneAt), 'todo');
  for (const r of milestones.all) if (r.data.done) add(r.id, r.data.title, on(r.data.doneAt), 'goals');
  for (const r of goals.all) if (r.data.done) add(r.id, r.data.title, on(r.data.doneAt), 'goals');
  for (const r of xp.all) if (r.data.from === 'quest') add(r.id, r.data.title, r.data.day, 'goals');
  for (const r of bucket.all) if (r.data.stage === 'achieved') add(r.id, r.data.title, r.data.achievedOn, 'bucket');
  for (const r of logs.all) add(r.id, r.data.title, r.data.day, 'maintenance');
  for (const r of fitGoals.all) add(r.id, r.data.title, r.data.doneDay, 'fitness');
  for (const r of priorities.all) if (r.data.done && !source(r.data)) add(r.id, r.data.text, on(r.data.doneAt), 'review');
  return out.sort((a, b) => a.day.localeCompare(b.day));
};
/** One number for each day, Monday first. */
export const perDay = <T>(week: Day, list: readonly T[], day: (x: T) => Day, value: (x: T) => number) => {
  const out = Array<number>(7).fill(0);
  for (const x of list) { const i = daysBetween(week, day(x)); if (i >= 0 && i < 7) out[i] += value(x); }
  return out;
};

/* ---------- What you spent ---------- */
export interface Spent {
  total: Pence; bills: Pence; everyday: Pence;
  /** Everyday spending by the same weekday in an average week, from up to four weeks before. */
  usual: Pence | null;
  cats: { id: string; name: string; amount: Pence }[]; days: Pence[];
  /** The last day the bank is known for, when that is before the days shown. */
  upTo: Day | null;
}
export const spentIn = (week: Day, t: Day): Spent | null => {
  const first = entries.value.at(-1)?.day;
  if (!first) return null;
  const found = new Set(foundSubs().flatMap(f => f.ids)), mine = subs.all.map(r => r.data);
  const isBill = (e: Entry) => e.cat === 'bills' || found.has(e.id) || mine.some(s => isForSub(e, s));
  const spend = (from: Day, to: Day) => between(from, to).filter(e => e.kind === 'spend');
  const sum = (l: Entry[]) => -l.reduce((n, e) => n + e.amount, 0) || 0;
  const list = spend(week, weekEnd(week)), everyday = list.filter(e => !isBill(e));
  const last = t < weekEnd(week) ? t : weekEnd(week), known = mainAccount() ? knownTo(mainAccount()!) : entries.value[0].day;
  const shownTo = known < last ? known : last, span = daysBetween(week, shownTo);
  const before = [1, 2, 3, 4].map(n => addDays(week, -7 * n)).filter(w => w >= first);
  const cats = new Map<string, Pence>();
  for (const e of everyday) cats.set(e.cat, (cats.get(e.cat) ?? 0) - e.amount);
  return {
    total: sum(list), bills: sum(list) - sum(everyday), everyday: sum(everyday),
    usual: before.length >= 2 && span >= 0 ? Math.round(before.reduce((n, w) => n + sum(spend(w, addDays(w, span)).filter(e => !isBill(e))), 0) / before.length) : null,
    cats: [...cats].filter(c => c[1] > 0).sort((a, b) => b[1] - a[1]).map(([id, amount]) => ({ id, name: cat(id).name, amount })),
    days: perDay(week, everyday, e => e.day, e => -e.amount),
    // Nothing spent for a day is normal. Two days behind means the bank has not been heard from.
    upTo: daysBetween(known, last) >= 2 ? known : null,
  };
};

/* ---------- What you trained ---------- */
export interface Trained {
  list: Rec<Workout>[]; aim: number; minutes: number; km: number; days: number[];
  planned: number; kept: number;
  steps: number | null; sleep: number | null; /** Change in kg between the first and last weight of the week. */ weight: number | null;
}
const mean = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
export const trainedIn = (week: Day, t: Day): Trained | null => {
  if (isEmpty()) return null;
  const end = weekEnd(week), days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const list = weekWorkouts(workouts.all, week).sort((a, b) => a.data.day.localeCompare(b.data.day) || (a.data.time ?? '').localeCompare(b.data.time ?? ''));
  const plan = liveSessions().filter(s => s.data.day >= week && s.data.day <= end && s.data.day <= t && !s.data.skipped && (s.data.day < t || sessionDone(s)));
  const kg = days.flatMap(d => onDay(weights.all, d)?.data.kg ?? []);
  return {
    list, aim: target('workouts'), minutes: list.reduce((n, w) => n + (w.data.minutes ?? 0), 0), km: list.reduce((n, w) => n + (w.data.km ?? 0), 0),
    days: perDay(week, list, w => w.data.day, w => w.data.minutes ?? 0),
    planned: plan.length, kept: plan.filter(sessionDone).length,
    // Today's steps are still being counted, so they would pull the average down.
    steps: mean(days.filter(d => d < t).flatMap(d => onDay(steps.all, d)?.data.steps ?? [])),
    sleep: mean(days.flatMap(d => onDay(sleeps.all, d)?.data.minutes ?? [])),
    weight: kg.length > 1 ? Math.round((kg.at(-1)! - kg[0]) * 10) / 10 : null,
  };
};

/* ---------- The week ahead ---------- */
export const ahead = (week: Day, t: Day): FeedItem[] => {
  const from = addDays(week, 7), end = weekEnd(from);
  return end < t ? [] : datesBetween(from < t ? t : from, end).filter(i => !i.done);
};
