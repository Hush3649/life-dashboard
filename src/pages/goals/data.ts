import { allRecords, collection, getRec, newId, patchMany, purge, remove, type Rec } from '../../core/store';
import { byOrder, nextOrder, reorder, shuffled, type Ordered } from '../../core/order';
import { addDays, today, toDay, weekStart, type Day } from '../../core/dates';
import { emit } from '../../core/bus';
import { toast } from '../../core/ui';

export const QUEST_XP = 50;
export const GOAL_XP = 100;

export interface Goal extends Ordered { title: string; why: string; /** An area id, or null. */ area: string | null; start: Day; target: Day | null; done: boolean; doneAt: number | null }
export interface Step { id: string; text: string; done: boolean }
/** One stop on the path to a goal. */
export interface Milestone extends Ordered { goal: string; title: string; notes: string; due: Day | null; done: boolean; doneAt: number | null; steps: Step[] }
export interface Quest extends Ordered { title: string; every: 'once' | 'day' | 'week'; doneDay: Day | null; skippedDay: Day | null }
/** One award. The id names what earned it, so the same thing finished on two devices counts once. */
export interface Xp { points: number; day: Day; from: 'quest' | 'goal'; title: string }

export const goals = collection<Goal>('goal');
export const milestones = collection<Milestone>('milestone');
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
export const pathOf = (goal: string) => milestones.all.filter(r => r.data.goal === goal).sort(byOrder);
export const addMilestone = (goal: string, title: string, due: Day | null = null) =>
  milestones.add({ goal, title: title.trim(), notes: '', due, done: false, doneAt: null, steps: [], order: nextOrder(pathOf(goal)) });
export const setMilestoneDone = (id: string, done: boolean) => {
  const r = milestones.get(id);
  if (!r || r.data.done === done) return;
  milestones.patch(id, { done, doneAt: done ? Date.now() : null });
  if (done) emit('activity', { type: 'milestone.done', label: r.data.title });
};
/** Ticking the last step finishes the milestone. Unticking one opens it again. */
export const setStep = (id: string, step: string, done: boolean) => {
  const r = milestones.get(id);
  if (!r) return;
  const steps = r.data.steps.map(s => (s.id === step ? { ...s, done } : s));
  milestones.patch(id, { steps });
  setMilestoneDone(id, steps.every(s => s.done));
};
export const part = (m: Milestone) => (m.done ? 1 : m.steps.length ? m.steps.filter(s => s.done).length / m.steps.length : 0);
/** 0 to 1. Every milestone counts the same, and its ticked steps count towards it. */
export const progress = (g: Rec<Goal>, path = pathOf(g.id)) => (g.data.done ? 1 : path.length ? path.reduce((n, m) => n + part(m.data), 0) / path.length : 0);
export const doneDay = (at: number | null) => (at ? toDay(new Date(at)) : null);

/** Positions are worked out in the full list, so anything hidden by a filter stays where it is. */
export const moveWithin = (all: readonly Rec<Ordered>[], shown: readonly Rec<Ordered>[], id: string, index: number) => {
  const rest = shown.filter(r => r.id !== id), others = all.filter(r => r.id !== id);
  const next = rest[index], prev = rest[index - 1];
  patchMany(reorder(all, id, next ? others.indexOf(next) : prev ? others.indexOf(prev) + 1 : 0));
};
/** Milestones wait in place while their goal is in recently deleted. Once it is gone forever, so are they. */
export const sweepGoals = () => purge(...allRecords().filter(r => r.kind === 'milestone' && !r.purged && getRec(r.data.goal)?.purged).map(r => r.id));
