/**
 * Fitness records. Everything typed, imported or sent by a live link ends up in these kinds,
 * and every ring, chart, goal and plan reads only from them.
 *
 * Garmin's rows come from supabase/functions/links/garmin.ts, with source 'garmin', ids `garmin:<activity id>` for fit-workout,
 * `track:<activity id>` for its route in fit-track, and `steps:<day>`, `sleep:<day>`, `weight:<day>`, `burn:<day>` for daily values. A value typed here has source 'manual', and Garmin then leaves it alone.
 */
import { applyRemote, collection, getRec, newId, purge, type Rec } from '../../core/store';
import { emit } from '../../core/bus';
import type { Track } from '../../../supabase/functions/links/fit';
import { addDays, daysBetween, weekStart, type Day } from '../../core/dates';

export type Source = 'manual' | 'hevy' | 'garmin';
export const SPORTS = { strength: 'Strength', run: 'Run', walk: 'Walk', cycle: 'Cycle', swim: 'Swim', sport: 'Sport', other: 'Other' } as const;
export type Sport = keyof typeof SPORTS;

export interface WorkSet { kg: number | null; reps: number | null; km?: number | null; secs?: number | null; warmup?: boolean }
export interface Exercise { name: string; sets: WorkSet[] }
export interface Workout {
  title: string; sport: Sport; day: Day; time: string | null;
  minutes: number | null; km: number | null; kcal: number | null; hr: number | null;
  notes: string; exercises: Exercise[]; source: Source;
  /** The watch's activity id, on a Hevy session that was also recorded on the watch. */
  track?: string;
}
/** Route and readings of one exercise, made by supabase/functions/links/fit.ts. It shows where someone lives, so it never leaves their own records. */
export type { Track, Split } from '../../../supabase/functions/links/fit';
/** What the watch says was burnt. Today's is so far. */
export interface Burn { day: Day; total: number; resting: number; active: number; source: Source }
export type Life = 'sitting' | 'light' | 'active';
export interface Profile { cm: number; born: number; sex: 'male' | 'female' | ''; life: Life }
export const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'] as const;
export type Meal = (typeof MEALS)[number];
export interface Food { day: Day; meal: Meal; name: string; kcal: number; protein: number | null; carbs: number | null; fat: number | null }
export interface Weight { day: Day; kg: number; source: Source }
export interface Steps { day: Day; steps: number; source: Source }
/** `day` is the morning you woke up. */
export interface Sleep { day: Day; bed: string | null; wake: string | null; minutes: number | null; quality: number | null; notes: string; source: Source; /** The watch had sent these hours and they were changed by hand, so it leaves them alone. */ fixed?: boolean }

export interface PlannedExercise { name: string; sets: number; lo: number; hi: number }
export type Effort = 'easy' | 'steady' | 'hard' | 'long' | 'race';
export interface Session {
  /** A fit-plan id, or '' for a one-off planned workout. */
  plan: string;
  week: number; day: Day; time: string | null; title: string; sport: Sport; effort: Effort; note: string;
  km: number | null; minutes: number | null; exercises: PlannedExercise[];
  /** Ticked by hand. A matching workout ticks it without this. */
  done: boolean; skipped: boolean;
  /** Unticked by hand, so no workout should tick it again. */
  noMatch?: boolean;
}
export type Aim = 'muscle' | 'strength' | 'run' | 'mixed';
export interface Plan {
  name: string; aim: Aim; start: Day; end: Day; raceKm: number | null; fixedEnd: boolean;
  weekdays: number[]; time: string | null; onCalendar: boolean; remind: boolean; notes: string[];
  equipment?: 'gym' | 'dumbbells' | 'none';
  /** Monday of the last week whose suggestion was answered. */
  reviewed?: Day | null;
  /** Keys of suggestions that were turned down. */
  aside?: string[];
}
export type GoalType = 'weight' | 'lift' | 'distance' | 'pace' | 'steps' | 'sleep' | 'workouts';
export interface Goal {
  title: string; type: GoalType; target: number; start: number | null; startDay: Day; by: Day | null;
  exercise?: string; km?: number; doneDay: Day | null;
}
export interface Targets { steps: number; kcal: number; protein: number; sleep: number; workouts: number }
export const DEFAULT_TARGETS: Targets = { steps: 8000, kcal: 2200, protein: 100, sleep: 8, workouts: 3 };

export const workouts = collection<Workout>('fit-workout');
export const foods = collection<Food>('fit-food');
export const weights = collection<Weight>('fit-weight');
export const steps = collection<Steps>('fit-steps');
export const sleeps = collection<Sleep>('fit-sleep');
export const sessions = collection<Session>('fit-session');
export const plans = collection<Plan>('fit-plan');
export const goals = collection<Goal>('fit-goal');
export const burns = collection<Burn>('fit-burn');
export const tracks = collection<Track>('fit-track');
const profiles = collection<Profile>('fit-profile');
export const profile = (): Profile | null => { profiles.all; return profiles.get('fit-profile:me')?.data ?? null; };
export const setProfile = (p: Profile) => { profiles.add(p, 'fit-profile:me'); };
/** The route that goes with a workout, when the watch recorded one. */
export const trackOf = (w: Rec<Workout>): Track | null => { tracks.all; const id = w.data.track ?? (w.id.startsWith('garmin:') ? w.id.slice(7) : w.id.startsWith(EXAMPLE) ? w.id : ''); return (id && tracks.get(`track:${id}`)?.data) || null; };
const targetRecs = collection<{ value: number }>('fit-target');

export const target = (k: keyof Targets): number => {
  targetRecs.all;
  return targetRecs.get(`fit-target:${k}`)?.data.value || DEFAULT_TARGETS[k];
};
/** No calorie target typed in: it is worked out each day instead. */
export const autoKcal = () => { targetRecs.all; return !targetRecs.get('fit-target:kcal')?.data.value; };
export const setTarget = (k: keyof Targets, value: number) => { targetRecs.add({ value }, `fit-target:${k}`); };
export const targetsChosen = () => targetRecs.all.length > 0;

/* ---------- One value per day ---------- */
/** Example records, shared with the home page, which offers to remove them. */
export const EXAMPLE = 'example:';
type Daily = { day: Day };
/** The record for a day. If two devices made one each, the later edit counts. */
export const onDay = <T extends Daily>(list: readonly Rec<T>[], day: Day): Rec<T> | undefined =>
  list.filter(r => r.data.day === day).sort((a, b) => b.updatedAt - a.updatedAt)[0];
/** Keeps one record per day, and never writes real data into an example record. */
const saveDay = <T extends Daily>(c: ReturnType<typeof collection<T>>, name: string, blank: T, change: Partial<T>) => {
  const old = onDay(c.all, blank.day);
  if (old?.id.startsWith(EXAMPLE)) purge(old.id);
  if (old && !old.id.startsWith(EXAMPLE)) c.patch(old.id, change);
  else c.add({ ...blank, ...change }, `${name}:${blank.day}`);
};
const between = (n: number, lo: number, hi: number, what: string) => {
  if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`${what} should be between ${lo.toLocaleString('en-GB')} and ${hi.toLocaleString('en-GB')}`);
  return n;
};
export const logWeight = (day: Day, kg: number) => {
  saveDay(weights, 'weight', { day, kg: 0, source: 'manual' }, { kg: between(Math.round(kg * 10) / 10, 25, 350, 'Weight in kg'), source: 'manual' });
  emit('activity', { type: 'fitness.weight' });
};
export const logSteps = (day: Day, n: number) => {
  const before = onDay(steps.all, day)?.data.steps ?? 0;
  saveDay(steps, 'steps', { day, steps: 0, source: 'manual' }, { steps: between(Math.round(n), 0, 150000, 'Steps'), source: 'manual' });
  if (before < target('steps') && n >= target('steps')) emit('activity', { type: 'fitness.steps', label: 'Step target reached' });
};
export const logSleep = (day: Day, change: Partial<Sleep>) => {
  if (change.minutes != null) between(change.minutes / 60, 0, 24, 'Hours of sleep');
  const old = onDay(sleeps.all, day), isNew = !old;
  saveDay(sleeps, 'sleep', { day, bed: null, wake: null, minutes: null, quality: null, notes: '', source: 'manual' }, change.minutes != null && change.minutes !== old?.data.minutes ? { ...change, source: 'manual', ...(old?.data.source === 'garmin' ? { fixed: true } : {}) } : change);
  if (isNew) emit('activity', { type: 'fitness.sleep' });
};
/** Minutes from going to bed to waking, across midnight. */
export const minutesBetween = (bed: string, wake: string) => {
  const m = (s: string) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
  return (m(wake) - m(bed) + 1440) % 1440;
};

/* ---------- Food ---------- */
export const foodsOn = (day: Day) => foods.all.filter(f => f.data.day === day);
export const totals = (list: readonly Rec<Food>[]) =>
  list.reduce((t, { data: f }) => ({ kcal: t.kcal + f.kcal, protein: t.protein + (f.protein ?? 0), carbs: t.carbs + (f.carbs ?? 0), fat: t.fat + (f.fat ?? 0) }), { kcal: 0, protein: 0, carbs: 0, fat: 0 });
/** Foods eaten before, the most used first, with their latest numbers. */
export const knownFoods = (list: readonly Rec<Food>[]): Food[] => {
  const m = new Map<string, { n: number; f: Rec<Food> }>();
  for (const f of list) {
    const k = f.data.name.trim().toLowerCase(), old = m.get(k);
    m.set(k, { n: (old?.n ?? 0) + 1, f: !old || f.createdAt > old.f.createdAt ? f : old.f });
  }
  return [...m.values()].sort((a, b) => b.n - a.n || b.f.createdAt - a.f.createdAt).map(x => x.f.data);
};
/** "Porridge 350" becomes a name and its calories. */
export const parseFood = (text: string): { name: string; kcal: number } | null => {
  const m = text.trim().match(/^(.+?)[\s,:]+(\d{1,5})\s*(?:k?cals?)?$/i);
  return m ? { name: m[1].trim(), kcal: +m[2] } : null;
};
export const mealAt = (hour: number): Meal => (hour < 11 ? 'Breakfast' : hour < 15 ? 'Lunch' : hour >= 17 && hour < 22 ? 'Dinner' : 'Snacks');

/* ---------- Workout sums ---------- */
export const byNewest = (a: Rec<Workout>, b: Rec<Workout>) => b.data.day.localeCompare(a.data.day) || (b.data.time ?? '').localeCompare(a.data.time ?? '') || b.createdAt - a.createdAt;
export const workingSets = (e: Exercise) => e.sets.filter(s => !s.warmup);
export const volume = (w: Workout) => w.exercises.reduce((t, e) => t + workingSets(e).reduce((n, s) => n + (s.kg ?? 0) * (s.reps ?? 0), 0), 0);
/** Estimated one-rep max (Epley). Long sets say little about it, so they are left out. */
export const oneRep = (s: WorkSet) => (!s.warmup && s.kg && s.reps && s.reps <= 12 ? (s.reps === 1 ? s.kg : s.kg * (1 + s.reps / 30)) : 0);
export const bestOneRep = (w: Workout, exercise: string) =>
  Math.max(0, ...w.exercises.filter(e => e.name.toLowerCase() === exercise.toLowerCase()).flatMap(e => e.sets.map(oneRep)));
export const exerciseNames = (list: readonly Rec<Workout>[]) => {
  const n = new Map<string, number>();
  for (const w of list) for (const e of w.data.exercises) n.set(e.name, (n.get(e.name) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(x => x[0]);
};
/** Seconds per km. */
export const pace = (w: Workout) => (w.km && w.minutes && w.km >= 0.5 ? (w.minutes * 60) / w.km : null);
export const fmtPace = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')} /km`;
export const fmtMins = (m: number) => { const r = Math.round(m); return r < 60 ? `${r}m` : `${Math.floor(r / 60)}h${r % 60 ? ` ${r % 60}m` : ''}`; };
export const fmtNum = (n: number, dp = 0) => n.toLocaleString('en-GB', { maximumFractionDigits: dp });
export const setText = (s: WorkSet) =>
  [s.kg ? `${fmtNum(s.kg, 2)} kg` : '', s.reps ? `${s.kg ? '× ' : ''}${s.reps}${s.kg ? '' : ' reps'}` : '', s.km ? `${fmtNum(s.km, 2)} km` : '', s.secs ? fmtSecs(s.secs) : ''].filter(Boolean).join(' ') || 'Done';
export const fmtSecs = (n: number) => { const s = Math.round(n), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
/** "25:30" or "1:45:00" to seconds. A bare number is minutes. */
export const parseTime = (s: string): number | null => {
  const p = s.trim().split(':').map(Number);
  if (!s.trim() || p.length > 3 || p.some(n => !Number.isFinite(n) || n < 0)) return null;
  return p.length === 1 ? p[0] * 60 : p.length === 2 ? p[0] * 60 + p[1] : p[0] * 3600 + p[1] * 60 + p[2];
};
export const weekWorkouts = (list: readonly Rec<Workout>[], day: Day) => {
  const a = weekStart(day), b = addDays(a, 6);
  return list.filter(w => w.data.day >= a && w.data.day <= b);
};
/** One number per Monday-to-Sunday week, oldest first, ending with the week of `t`. */
export const perWeek = (list: readonly Rec<Workout>[], t: Day, n: number, value: (w: Workout) => number) => {
  const first = addDays(weekStart(t), -7 * (n - 1));
  const out = Array.from({ length: n }, (_, i) => ({ day: addDays(first, 7 * i), value: 0 }));
  for (const w of list) {
    const i = Math.floor(daysBetween(first, w.data.day) / 7);
    if (i >= 0 && i < n) out[i].value += value(w.data);
  }
  return out;
};

/* ---------- Saving many at once ---------- */
export const putMany = <T>(kind: string, items: { id?: string; data: T }[]) => {
  const at = Date.now();
  applyRemote(items.map(({ id = newId(), data }) => {
    const old = getRec(id);
    return { id, kind, data, createdAt: old?.createdAt ?? at, updatedAt: Math.max(at, (old?.updatedAt ?? 0) + 1), deletedAt: null, dirty: 1 as const };
  }));
  emit('changed', undefined);
};
