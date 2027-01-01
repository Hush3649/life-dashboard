/** How far along a goal is, and what is realistic. No storage in here. */
import { addDays, daysBetween, fmtFull, type Day } from '../../core/dates';
import type { Rec } from '../../core/store';
import { bestOneRep, fmtNum, fmtSecs, type Goal, type Sleep, type Steps, type Weight, type Workout } from './data';
import { weeksToLong } from './plan';

export interface Log { workouts: readonly Rec<Workout>[]; weights: readonly Rec<Weight>[]; steps: readonly Rec<Steps>[]; sleeps: readonly Rec<Sleep>[] }
export interface Point { day: Day; value: number }

/** Average of the last seven days up to each point, which hides day-to-day water weight. */
export const smooth = (p: Point[]): Point[] =>
  p.map(x => { const w = p.filter(y => y.day <= x.day && daysBetween(y.day, x.day) < 7); return { day: x.day, value: w.reduce((n, y) => n + y.value, 0) / w.length }; });
/** Change per week by least squares. Needs four points across at least ten days. */
export const slope = (p: Point[]): number | null => {
  if (p.length < 4 || daysBetween(p[0].day, p.at(-1)!.day) < 10) return null;
  const x = p.map(q => daysBetween(p[0].day, q.day)), mx = x.reduce((a, b) => a + b, 0) / x.length, my = p.reduce((a, q) => a + q.value, 0) / p.length;
  const top = p.reduce((a, q, i) => a + (x[i] - mx) * (q.value - my), 0), under = x.reduce((a, v) => a + (v - mx) ** 2, 0);
  return under ? (top / under) * 7 : null;
};
export const weightPoints = (l: readonly Rec<Weight>[]): Point[] => {
  const m = new Map<Day, Rec<Weight>>();
  for (const w of l) if (!m.has(w.data.day) || m.get(w.data.day)!.updatedAt < w.updatedAt) m.set(w.data.day, w);
  return [...m.values()].map(w => ({ day: w.data.day, value: w.data.kg })).sort((a, b) => a.day.localeCompare(b.day));
};
/** A time over one distance turned into an even-effort time over another (Riegel). */
export const equalTime = (secs: number, km: number, to: number) => secs * (to / km) ** 1.06;
const runPoints = (l: Log, km: number): Point[] =>
  l.workouts.filter(w => w.data.sport === 'run' && w.data.km && w.data.minutes && w.data.km >= km * 0.5)
    .map(w => ({ day: w.data.day, value: equalTime(w.data.minutes! * 60, w.data.km!, km) })).sort((a, b) => a.day.localeCompare(b.day));
export const liftPoints = (l: readonly Rec<Workout>[], exercise: string): Point[] =>
  l.map(w => ({ day: w.data.day, value: Math.round(bestOneRep(w.data, exercise) * 10) / 10 })).filter(p => p.value).sort((a, b) => a.day.localeCompare(b.day));
/** The average over the seven full days before today. Needs four of them. */
const weekAvg = (p: Point[], t: Day) => {
  const w = p.filter(x => x.day < t && daysBetween(x.day, t) <= 7);
  return w.length >= 4 ? w.reduce((n, x) => n + x.value, 0) / w.length : null;
};

/** Where the goal stands now, in the goal's own unit. */
export const currentValue = (g: Goal, l: Log, t: Day): number | null => {
  const recent = (p: Point[], days: number) => p.filter(x => x.day <= t && daysBetween(x.day, t) < days);
  switch (g.type) {
    case 'weight': return weightPoints(l.weights).filter(p => p.day <= t).at(-1)?.value ?? null;
    case 'lift': { const p = recent(liftPoints(l.workouts, g.exercise ?? ''), 90); return p.length ? Math.max(...p.map(x => x.value)) : null; }
    case 'distance': { const p = l.workouts.filter(w => w.data.sport === 'run' && w.data.km && daysBetween(w.data.day, t) < 90 && w.data.day <= t); return p.length ? Math.max(...p.map(w => w.data.km!)) : null; }
    case 'pace': { const p = recent(runPoints(l, g.km ?? 5), 60); return p.length ? Math.min(...p.map(x => x.value)) : null; }
    case 'steps': return weekAvg(l.steps.map(s => ({ day: s.data.day, value: s.data.steps })), t);
    case 'sleep': return weekAvg(l.sleeps.filter(s => s.data.minutes).map(s => ({ day: s.data.day, value: s.data.minutes! / 60 })), t);
    case 'workouts': return l.workouts.filter(w => w.data.day >= g.startDay && w.data.day <= t).length;
  }
};
/** The day it was first reached since the goal was set. Estimates do not count: the lift or the run has to have happened. */
export const reachedOn = (g: Goal, l: Log, t: Day): Day | null => {
  const since = l.workouts.filter(w => w.data.day >= g.startDay && w.data.day <= t).sort((a, b) => a.data.day.localeCompare(b.data.day));
  switch (g.type) {
    case 'weight': {
      const down = (g.start ?? g.target) > g.target;
      return weightPoints(l.weights).find(p => p.day >= g.startDay && p.day <= t && (g.start === g.target ? false : down ? p.value <= g.target : p.value >= g.target))?.day ?? null;
    }
    case 'lift': return since.find(w => w.data.exercises.some(e => e.name.toLowerCase() === g.exercise?.toLowerCase() && e.sets.some(s => (s.kg ?? 0) >= g.target && (s.reps ?? 0) >= 1)))?.data.day ?? null;
    case 'distance': return since.find(w => w.data.sport === 'run' && (w.data.km ?? 0) >= g.target)?.data.day ?? null;
    // Watches come up a little short, so 1% is allowed.
    case 'pace': return since.find(w => w.data.sport === 'run' && w.data.minutes && (w.data.km ?? 0) >= g.km! * 0.99 && Math.round(w.data.minutes * 60 * Math.min(1, g.km! / w.data.km!)) <= g.target)?.data.day ?? null;
    case 'workouts': return since[g.target - 1]?.data.day ?? null;
    default: { const v = currentValue(g, l, t); return daysBetween(g.startDay, t) >= 7 && v !== null && v >= g.target ? t : null; }
  }
};
export const progress = (g: Goal, now: number | null): number => {
  if (g.doneDay) return 1;
  if (now === null) return 0;
  const from = g.type === 'workouts' ? 0 : g.start;
  if (from === null || from === g.target) return Math.max(0, Math.min(1, now / g.target));
  return Math.max(0, Math.min(1, (now - from) / (g.target - from)));
};
export const show = (type: Goal['type'], v: number) =>
  type === 'weight' || type === 'lift' ? `${fmtNum(v, 1)} kg` : type === 'distance' ? `${fmtNum(v, 1)} km` : type === 'pace' ? fmtSecs(v) : type === 'steps' ? `${fmtNum(v)} steps` : type === 'sleep' ? `${fmtNum(v, 1)} h` : `${fmtNum(v)}`;

export interface Outlook { tone: 'good' | 'warn' | 'plain'; text: string; /** A date that is realistic, when one can be worked out. */ by: Day | null }
/**
 * What to expect. Weight loss uses 0.5 to 1 kg a week (British Nutrition Foundation). Running adds about a tenth a week.
 * Muscle gain and lifting speeds vary a lot between people, so those are rough and the text says so.
 */
export const outlook = (g: Goal, l: Log, t: Day): Outlook => {
  const now = currentValue(g, l, t) ?? g.start;
  const weeksLeft = g.by ? daysBetween(t, g.by) / 7 : null;
  const inWeeks = (n: number) => addDays(t, Math.ceil(n * 7));
  const verdict = (text: string, by: Day, tight = 'Your date is sooner than that, so a later one is kinder.'): Outlook =>
    g.by && g.by < by ? { tone: 'warn', text: `${text} ${tight}`, by } : { tone: g.by ? 'good' : 'plain', text, by };
  const trend = (p: Point[]) => slope(p.filter(x => daysBetween(x.day, t) < 42));
  const atTrend = (perWeek: number | null, gap: number) => (perWeek && Math.sign(perWeek) === Math.sign(gap) && Math.abs(gap / perWeek) < 104 ? inWeeks(gap / perWeek) : null);

  if (g.type === 'weight') {
    if (now === null) return { tone: 'plain', text: 'Log your weight to see what is realistic.', by: null };
    const gap = g.target - now, rate = trend(weightPoints(l.weights));
    const on = atTrend(rate, gap);
    const pace = on ? `At your recent ${fmtNum(Math.abs(rate!), 1)} kg a week you would get there around ${fmtFull(on)}.` : rate !== null && Math.abs(rate) >= 0.1 ? `Your weight is moving the other way, by ${fmtNum(Math.abs(rate), 1)} kg a week.` : '';
    if (gap < 0) {
      const slow = inWeeks(-gap / 0.5), fast = inWeeks(-gap);
      const need = weeksLeft && weeksLeft > 0 ? -gap / weeksLeft : null;
      if (need && need > 1) return { tone: 'warn', text: `That needs ${fmtNum(need, 1)} kg a week. A steady 0.5 to 1 kg a week lands between ${fmtFull(fast)} and ${fmtFull(slow)}. ${pace}`.trim(), by: slow };
      return { tone: g.by ? 'good' : 'plain', text: `${pace || `At a steady 0.5 to 1 kg a week, expect between ${fmtFull(fast)} and ${fmtFull(slow)}.`}`, by: slow };
    }
    return verdict(`${pace} As a rough guide, 1 kg a month is a good pace for gaining mostly muscle.`.trim(), inWeeks(gap * 4.3));
  }
  if (g.type === 'distance') return verdict(now ? `From ${fmtNum(now, 1)} km, adding about a tenth a week, expect around ${weeksToLong(now, g.target)} weeks.` : `Starting from 2 km, expect around ${weeksToLong(0, g.target)} weeks.`, inWeeks(weeksToLong(now ?? 0, g.target)));
  if (g.type === 'lift' || g.type === 'pace') {
    if (now === null) return { tone: 'plain', text: g.type === 'lift' ? 'Log this lift once to see what is realistic.' : 'Log a run with its time to see what is realistic.', by: null };
    const gap = g.target - now;
    if (g.type === 'lift' ? gap <= 0 : gap >= 0) return { tone: 'good', text: g.type === 'lift' ? 'Your sets suggest you could lift this already. Try it when you feel fresh.' : 'Your recent runs suggest you could do this now. Pick a flat route.', by: t };
    const p = g.type === 'lift' ? liftPoints(l.workouts, g.exercise ?? '') : runPoints(l, g.km ?? 5);
    const on = atTrend(trend(p), gap);
    if (on) return verdict(`At the rate you have been improving, around ${fmtFull(on)}.`, on);
    return verdict(`As a rough guide, improving 1% a week would take ${Math.ceil(Math.abs(gap / now) * 100)} weeks. This gets sharper as you log more.`, inWeeks(Math.abs(gap / now) * 100));
  }
  if (g.type === 'workouts') {
    const left = Math.max(0, g.target - (now ?? 0));
    const rate = l.workouts.filter(w => daysBetween(w.data.day, t) < 28 && w.data.day <= t).length / 4;
    if (!rate) return { tone: 'plain', text: `${left} to go.`, by: null };
    return verdict(`${left} to go. At your recent ${fmtNum(rate, 1)} a week, around ${fmtFull(inWeeks(left / rate))}.`, inWeeks(left / rate), 'Your date needs more per week than that.');
  }
  return { tone: 'plain', text: now === null ? 'Needs four logged days out of seven to measure.' : `Averaging ${show(g.type, now)} over the last seven days.`, by: null };
};
