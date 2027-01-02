/** The joins between records: which sessions are done, which goals are reached, and what the page says happened. */
import { effect } from '@preact/signals';
import { emit } from '../../core/bus';
import { addDays, today, type Day } from '../../core/dates';
import { getRec, patchMany, purge, recordsOf, trash, type Rec } from '../../core/store';
import { toast } from '../../core/ui';
import { autoKcal, burns, foods, goals, plans, profile, sessions, sleeps, steps, target, tracks, weights, workouts, type Plan, type Session, type Workout } from './data';
import { needFor, topRate, type Facts } from './energy';
import { reachedOn, type Log } from './goals';
import { offDays } from './nights';
import { besideDays, matchSessions, tipsFor, type Tip } from './plan';

/** Sessions of a deleted plan go with it, and come back if the plan is restored. */
export const liveSessions = () => { const on = new Set(plans.all.map(p => p.id)); return sessions.all.filter(s => !s.data.plan || on.has(s.data.plan)); };
let memo: { s: unknown; w: unknown; p: unknown; out: Map<string, Rec<Workout>> } | null = null;
/** Session id to the workout that completed it. */
export const matches = () => {
  const s = sessions.all, w = workouts.all, p = plans.all;
  if (memo?.s !== s || memo.w !== w || memo.p !== p) memo = { s, w, p, out: matchSessions(liveSessions(), w) };
  return memo.out;
};
export const sessionDone = (s: Rec<Session>) => s.data.done || matches().has(s.id);
export const toggleSession = (s: Rec<Session>) => {
  if (sessionDone(s)) sessions.patch(s.id, { done: false, noMatch: matches().has(s.id) || undefined });
  else { sessions.patch(s.id, { done: true, skipped: false, noMatch: undefined }); emit('activity', { type: 'fitness.session', label: s.data.title }); }
};
/** Runs a change to workouts, then says which planned sessions it ticked off. */
export const noticeTicks = (change: () => void) => {
  const before = new Set(matches().keys());
  change();
  const now = liveSessions().filter(s => matches().has(s.id) && !before.has(s.id) && !s.data.done);
  for (const s of now) emit('activity', { type: 'fitness.session', label: s.data.title });
  return now;
};
export const log = (): Log => ({ workouts: workouts.all, weights: weights.all, steps: steps.all, sleeps: sleeps.all });
export const facts = (t: Day): Facts => ({
  profile: profile(), burns: burns.all, workouts: workouts.all, foods: foods.all, weights: weights.all,
  ahead: liveSessions().filter(s => s.data.day >= t && !s.data.skipped && !sessionDone(s)).map(s => s.data),
  goal: goals.all.filter(g => g.data.type === 'weight' && !g.data.doneDay).sort((a, b) => b.createdAt - a.createdAt)[0]?.data ?? null,
});
/** What to eat on a day: the target typed in, or the one worked out from what is burnt. */
export const kcalFor = (day: Day): number => (autoKcal() ? needFor(facts(today.value), day, today.value)?.kcal : null) ?? target('kcal');
export const activePlans = (t: Day) => plans.all.filter(p => p.data.end >= t).sort((a, b) => a.data.start.localeCompare(b.data.start));
export const allTips = (t: Day): { plan: Rec<Plan>; tip: Tip }[] => {
  const on = activePlans(t);
  if (!on.length) return [];
  const off = offDays(t, on.map(p => p.data.end).sort().at(-1)!);
  const top = topRate(profile(), Math.max(0, ...tracks.all.map(r => r.data.hrMax ?? 0)), t);
  return on.flatMap(plan => tipsFor(plan, liveSessions(), matches(), workouts.all, sleeps.all, t, off, top).map(tip => ({ plan, tip })));
};
export const applyTip = (plan: Rec<Plan>, tip: Tip) => {
  const old = [...tip.changes.map(c => ({ id: c.id, data: { ...getRec(c.id)!.data } })), { id: plan.id, data: { ...plan.data } }];
  patchMany([...tip.changes, ...(tip.planData ? [{ id: plan.id, data: tip.planData as Record<string, unknown> }] : [])]);
  toast('Plan updated', { label: 'Undo', run: () => patchMany(old) });
};
/** A running plan under way with no strength training beside it, and the days that would suit some. */
export const wantsStrength = (t: Day): { plan: Rec<Plan>; days: number[]; end: Day } | null => {
  const on = activePlans(t), plan = on.find(p => p.data.aim === 'run'), end = plan && addDays(plan.data.end, plan.data.raceKm ? -7 : 0);
  if (!plan || !end || on.some(p => p.data.aim !== 'run') || plan.data.aside?.includes('strength') || end < addDays(t, 14)) return null;
  const days = besideDays(plan.data.weekdays, liveSessions().filter(s => s.data.plan === plan.id && s.data.day >= t).map(s => s.data));
  return days.length ? { plan, days, end } : null;
};
/** A suggestion turned down stays down, on every device. */
export const putAside = (plan: Rec<Plan>, tip: Tip) => plans.patch(plan.id, { aside: [...(plan.data.aside ?? []), tip.key].slice(-50), ...(tip.planData?.reviewed ? { reviewed: tip.planData.reviewed } : {}) });

export const isEmpty = () => ![workouts, foods, weights, steps, sleeps, plans, goals, burns].some(c => c.all.length) && !sessions.all.length;

/** Started once by the page. Marks goals reached the moment the records show it, and clears up after plans deleted for good. */
export const watch = () => effect(() => {
  const t = today.value, l = log();
  const hit = goals.all.filter(g => !g.data.doneDay).flatMap(g => { const day = reachedOn(g.data, l, t); return day ? [{ g, day }] : []; });
  trash.value;
  const orphans = recordsOf<Session>('fit-session').filter(s => s.data.plan && getRec(s.data.plan)?.purged).map(s => s.id);
  if (!hit.length && !orphans.length) return;
  queueMicrotask(() => {
    if (orphans.length) purge(...orphans);
    for (const { g, day } of hit) {
      if (goals.get(g.id)?.data.doneDay !== null) continue;
      goals.patch(g.id, { doneDay: day });
      if (day < addDays(t, -7)) continue;
      toast(`Goal reached: ${g.data.title}`);
      emit('activity', { type: 'fitness.goal', label: g.data.title });
    }
  });
});
