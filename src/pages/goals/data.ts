import { allRecords, collection, getRec, newId, patchMany, purge, remove, type Rec } from '../../core/store';
import { byOrder, nextOrder, reorder, shuffled, type Ordered } from '../../core/order';
import { addDays, today, toDay, weekStart, type Day } from '../../core/dates';
import { emit } from '../../core/bus';
import { toast } from '../../core/ui';
import { addTodo, todos, type Todo } from '../todo/data';
import { areas, type Area } from '../areas/data';

export const QUEST_XP = 50;
export const GOAL_XP = 100;

/** Something real that says how far a goal or milestone has got. Worked out in measure.ts, never stored. */
export type Measure =
  | { by: 'pot'; id: string; target: number }
  | { by: 'saving' | 'plan' | 'fit'; id: string }
  | { by: 'habit'; id: string; times: number; from: Day }
  /** Weeks with at least `aWeek` workouts of a sport. */
  | { by: 'workouts'; sport: string; aWeek: number; weeks: number; from: Day }
  /** Days with at least this much protein logged. */
  | { by: 'protein'; least: number; times: number; from: Day };
let measured: (m: Measure) => number | null = () => null;
/** measure.ts reads finance, fitness and habits, which read goals in turn, so it joins on from outside. */
export const connectMeasures = (f: typeof measured) => { measured = f; };
/** 0 to 1, or null when nothing measures it or what did is gone. */
export const filled = (m: Measure | null | undefined) => (m ? measured(m) : null);

export interface Goal extends Ordered { title: string; why: string; /** An area id, or null. */ area: string | null; start: Day; target: Day | null; done: boolean; doneAt: number | null; /** The name given to its main path, which has no record of its own. */ mainPath?: string; /** What fills it by itself. Null once a suggestion was turned down. */ measure?: Measure | null }

export interface Step { id: string; text: string; done: boolean }
/** One way to reach a goal. A goal always has its main path, which has no record; these are any others. */
export interface Path extends Ordered { goal: string; name: string }
/** One stop on a path. `parent` is the milestone it is part of; a stop with no parent sits on the path itself, or on the main one without `path`. */
export interface Milestone extends Ordered { parent?: string | null; path?: string | null; goal: string; title: string; notes: string; due: Day | null; done: boolean; doneAt: number | null; steps: Step[]; /** The day it was picked as one of today's three. */ top?: Day | null; measure?: Measure | null }
export interface Quest extends Ordered { title: string; every: 'once' | 'day' | 'week'; doneDay: Day | null; skippedDay: Day | null }
/** One award. The id names what earned it, so the same thing finished on two devices counts once. */
export interface Xp { points: number; day: Day; /** `day` is one record for everything small done that day. See everyday.ts. */ from: 'quest' | 'goal' | 'day'; title: string }

export const goals = collection<Goal>('goal');
export const milestones = collection<Milestone>('milestone');
export const paths = collection<Path>('goal-path');
export const quests = collection<Quest>('quest');
export const xp = collection<Xp>('xp');

/* ---------- Levels ---------- */
/** XP needed to go from this level to the next: 200, 300, 400 and so on. */
export const levelCost = (level: number) => 100 + 100 * level;
export const levelFor = (total: number) => {
  let level = 1, into = total;
  while (into >= levelCost(level)) into -= levelCost(level++);
  return { level, into, need: levelCost(level) };
};
export const totalXp = () => xp.all.reduce((n, r) => n + r.data.points, 0);
/** XP for each of the last `n` weeks, oldest first. */
export const weeklyXp = (t: Day, n = 8) =>
  Array.from({ length: n }, (_, i) => {
    const week = addDays(weekStart(t), 7 * (i - n + 1)), end = addDays(week, 6);
    return { week, points: xp.all.filter(r => r.data.day >= week && r.data.day <= end).reduce((s, r) => s + r.data.points, 0) };
  });
const award = (id: string, data: Xp, undo: () => void) => {
  const before = levelFor(totalXp()).level;
  xp.add(data, id);
  const { level } = levelFor(totalXp());
  toast(level > before ? `Level ${level}! That was worth ${data.points} XP` : `+${data.points} XP`, { label: 'Undo', run: undo });
  if (level > before) emit('activity', { type: 'level.up', label: String(level) });
};

/* ---------- Side quests ---------- */
export const addQuest = (title: string, every: Quest['every'] = 'once') => quests.add({ title: title.trim(), every, doneDay: null, skippedDay: null, order: nextOrder(quests.all) });
export const questDone = (q: Quest, t: Day) => !!q.doneDay && (q.every === 'once' || (q.every === 'day' ? q.doneDay >= t : q.doneDay >= weekStart(t)));
export const openQuests = (t: Day) => quests.all.filter(r => !questDone(r.data, t)).sort(byOrder);
export const deck = (t: Day) => openQuests(t).filter(r => r.data.skippedDay !== t);
export const completeQuest = (id: string) => {
  const r = quests.get(id), t = today.peek();
  if (!r || questDone(r.data, t)) return;
  const before = r.data.doneDay;
  const award_ = r.data.every === 'once' ? `xp:quest:${id}` : `xp:quest:${id}:${r.data.every === 'week' ? weekStart(t) : t}`;
  quests.patch(id, { doneDay: t });
  award(award_, { points: QUEST_XP, day: t, from: 'quest', title: r.data.title }, () => { quests.patch(id, { doneDay: before }); remove(award_); });
  emit('activity', { type: 'quest.done', label: r.data.title });
};
export const skipQuest = (id: string) => {
  quests.patch(id, { skippedDay: today.peek() });
  toast('Skipped until tomorrow', { label: 'Undo', run: () => quests.patch(id, { skippedDay: null }) });
};
const IDEAS = [
  'Drink a glass of water before your next coffee', 'Walk somewhere you would normally drive', 'Message someone you have not spoken to in a while', 'Clear one drawer', 'Stretch for five minutes',
  'Read ten pages', 'Cook something you have never made', 'Unsubscribe from five emails', 'Put your phone in another room for an hour', 'Write down three good things from today',
  'Take the longer way home', 'Fix one small thing that bugs you', 'Listen to a whole album without skipping', 'Go to bed half an hour earlier', 'Learn one new word and use it',
  'Take a photo of something nice outside', 'Spend nothing today', 'Say thank you to someone properly', 'Tidy your desk', 'Plan one thing to look forward to',
  'Try a new route on your walk or run', 'Delete ten photos you do not need', 'Eat a proper breakfast', 'Do the job you have been putting off for ten minutes',
];
export const dealIdeas = (n = 5) => {
  const have = new Set(quests.all.map(q => q.data.title));
  const fresh = shuffled(IDEAS.filter(i => !have.has(i)));
  // When every idea has been used, old one-off ones can come round again.
  const pick = (fresh.length ? fresh : shuffled(IDEAS)).slice(0, n);
  for (const i of pick) addQuest(i);
};

/* ---------- Goals ---------- */
export const addGoal = (title: string, more: Partial<Goal> = {}) =>
  goals.add({ title: title.trim(), why: '', area: null, start: today.peek(), target: null, done: false, doneAt: null, order: nextOrder(goals.all), ...more });
export const openGoals = () => goals.all.filter(r => !r.data.done).sort(byOrder);
export const setGoalDone = (id: string, done: boolean) => {
  const r = goals.get(id);
  if (!r || r.data.done === done) return;
  goals.patch(id, { done, doneAt: done ? Date.now() : null });
  if (!done) return remove(`xp:goal:${id}`);
  award(`xp:goal:${id}`, { points: GOAL_XP, day: today.peek(), from: 'goal', title: r.data.title }, () => setGoalDone(id, false));
  emit('activity', { type: 'goal.done', label: r.data.title });
};

/* ---------- The path ---------- */
export const newStep = (text: string): Step => ({ id: newId(), text: text.trim(), done: false });
const livePath = (id: string | null | undefined, goal: string) => (id ? paths.all.find(p => p.id === id && p.data.goal === goal) : undefined);
export const pathsOf = (goal: string) => paths.all.filter(p => p.data.goal === goal).sort(byOrder);
export const addPath = (goal: string, name: string) => paths.add({ goal, name: name.trim(), order: nextOrder(pathsOf(goal)) });
/** The stops on a goal's paths, without the ones inside other milestones. */
export const pathOf = (goal: string) => milestones.all.filter(r => r.data.goal === goal && !r.data.parent).sort(byOrder);
/** The stops on one path. Those of a deleted path are shown on the main one, which is `null`. */
export const stopsOn = (goal: string, path: string | null) => pathOf(goal).filter(m => (livePath(m.data.path, goal)?.id ?? null) === path);
export const insideOf = (milestone: string) => milestones.all.filter(r => r.data.parent === milestone).sort(byOrder);
/** Every milestone under a goal that can be seen, however deep. */
export const allStops = (goal: string): Rec<Milestone>[] => {
  const out: Rec<Milestone>[] = [], walk = (list: Rec<Milestone>[]) => list.forEach(m => { out.push(m); walk(insideOf(m.id)); });
  walk(pathOf(goal));
  return out;
};
export const addMilestone = (goal: string, title: string, due: Day | null = null, where: { parent?: string | null; path?: string | null } = {}) =>
  milestones.add({ goal, title: title.trim(), notes: '', due, done: false, doneAt: null, steps: [], parent: null, path: null, ...where, order: nextOrder(where.parent ? insideOf(where.parent) : pathOf(goal)) });
export const setMilestoneDone = (id: string, done: boolean) => {
  const r = milestones.get(id);
  if (!r || r.data.done === done) return;
  milestones.patch(id, { done, doneAt: done ? Date.now() : null });
  if (done) emit('activity', { type: 'milestone.done', label: r.data.title });
};
/** Ticking the last step finishes the milestone, if nothing else is left inside it. Unticking one opens it again. */
export const setStep = (id: string, step: string, done: boolean) => {
  const r = milestones.get(id);
  if (!r) return;
  milestones.patch(id, { steps: r.data.steps.map(s => (s.id === step ? { ...s, done } : s)) });
  setMilestoneDone(id, settled(milestones.get(id)!));
};
/** Steps are lines of text. As tasks they can have a date and be moved, and they show in To do. */
export const stepsToTasks = (id: string, only?: string) => {
  const r = milestones.get(id);
  if (!r) return;
  const go = r.data.steps.filter(s => !only || s.id === only);
  for (const s of go) addTodo(s.text, { at: id, done: s.done, doneAt: s.done ? Date.now() : null });
  milestones.patch(id, { steps: r.data.steps.filter(s => !go.includes(s)) });
};

/* ---------- Tasks on a path ---------- */
/** Tasks live in To do. `at` is the goal, path, milestone or area they belong to. */
export const tasksAt = (id: string) => todos.all.filter(r => r.data.at === id).sort(byOrder);
export interface Place { area?: Rec<Area>; goal?: Rec<Goal>; path?: Rec<Path>; /** Outermost first. */ stops: Rec<Milestone>[] }
/** Where an id points, or null once any part of the way there is deleted. */
export const placeOf = (id: string | null | undefined): Place | null => {
  if (!id) return null;
  const find = <T,>(list: readonly Rec<T>[], x: string) => list.find(r => r.id === x);
  const area = find(areas.all, id);
  if (area) return { area, stops: [] };
  const whole = find(goals.all, id);
  if (whole) return { goal: whole, stops: [] };
  const path = find(paths.all, id);
  if (path) { const goal = find(goals.all, path.data.goal); return goal ? { goal, path, stops: [] } : null; }
  const stops: Rec<Milestone>[] = [];
  for (let at: string | null | undefined = id; at;) {
    const m: Rec<Milestone> | undefined = find(milestones.all, at);
    if (!m || stops.includes(m)) return null;
    stops.unshift(m);
    at = m.data.parent;
  }
  const goal = stops[0] && find(goals.all, stops[0].data.goal);
  return goal ? { goal, path: livePath(stops[0].data.path, goal.id), stops } : null;
};
export const placeName = (p: Place) => p.stops.at(-1)?.data.title ?? p.path?.data.name ?? p.goal?.data.title ?? p.area?.data.name ?? '';
export const placeNames = (p: Place) => [p.area?.data.name, p.goal?.data.title, p.path?.data.name, ...p.stops.map(m => m.data.title)].filter((x): x is string => !!x);
/** Puts a task somewhere else, at a position in that place's tasks or at the end. `null` takes it off every path. */
export const moveTask = (id: string, at: string | null, index?: number) => {
  const r = todos.get(id);
  if (!r) return;
  if ((r.data.at ?? null) !== at) todos.patch(id, { at });
  if (at && index !== undefined) moveWithin([...todos.all].sort(byOrder), tasksAt(at), id, index);
};
/** Moves a milestone, with everything inside it, to a goal, a path or another milestone. Says no to putting it inside itself. */
export const moveStop = (id: string, to: string): boolean => {
  const m = milestones.get(id), p = placeOf(to);
  if (!m || !p?.goal || p.stops.some(s => s.id === id)) return false;
  const goal = p.goal.id, parent = p.stops.at(-1)?.id ?? null;
  const under = (x: string): string[] => insideOf(x).flatMap(c => [c.id, ...under(c.id)]);
  const order = nextOrder((parent ? insideOf(parent) : pathOf(goal)).filter(x => x.id !== id));
  patchMany([{ id, data: { goal, parent, path: parent ? null : p.path?.id ?? null, order } }, ...under(id).map(x => ({ id: x, data: { goal } }))]);
  return true;
};

/* ---------- Progress ---------- */
const mean = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);
const ticked = (l: readonly { done: boolean }[]) => l.map(x => Number(x.done));
/** Everything inside a milestone counts the same: each step, each task and each milestone in it. */
const inside = (m: Rec<Milestone>) => [...ticked(m.data.steps), ...ticked(tasksAt(m.id).map(t => t.data)), ...insideOf(m.id).map(part)];
export const part = (m: Rec<Milestone>): number => (m.data.done ? 1 : filled(m.data.measure) ?? mean(inside(m)));
/** There is something inside it, and all of it is done. */
export const settled = (m: Rec<Milestone>) => { const l = inside(m), n = filled(m.data.measure); return (n === null ? l.length > 0 : n >= 1) && l.every(x => x === 1); };
const looseTasks = (goal: string): Rec<Todo>[] => [goal, ...pathsOf(goal).map(p => p.id)].flatMap(tasksAt);
/** 0 to 1. What measures the goal decides, when something does. Otherwise every milestone on the goal's paths counts the same. Tasks that are on no milestone count as one more between them. */
export const progress = (g: Rec<Goal>) => {
  if (g.data.done) return 1;
  const real = filled(g.data.measure);
  if (real !== null) return real;
  const loose = looseTasks(g.id);
  return mean([...pathOf(g.id).map(part), ...(loose.length ? [mean(ticked(loose.map(t => t.data)))] : [])]);
};
export const doneDay = (at: number | null) => (at ? toDay(new Date(at)) : null);

/** Positions are worked out in the full list, so anything hidden by a filter stays where it is. */
export const moveWithin = (all: readonly Rec<Ordered>[], shown: readonly Rec<Ordered>[], id: string, index: number) => {
  const rest = shown.filter(r => r.id !== id), others = all.filter(r => r.id !== id);
  const next = rest[index], prev = rest[index - 1];
  patchMany(reorder(all, id, next ? others.indexOf(next) : prev ? others.indexOf(prev) + 1 : 0));
};
/** Paths and milestones wait in place while what they belong to is in recently deleted. Once it is gone forever, so are they. */
export const sweepGoals = () => {
  for (;;) {
    const gone = allRecords().filter(r => !r.purged && ((['milestone', 'goal-path'].includes(r.kind) && getRec(r.data.goal)?.purged) || (r.kind === 'milestone' && r.data.parent && getRec(r.data.parent)?.purged)));
    if (!gone.length) return;
    purge(...gone.map(r => r.id));
  }
};
