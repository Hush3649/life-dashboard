/** Calories needed, burnt and expected, and where weight is heading. No storage in here. */
import { addDays, daysBetween, type Day } from '../../core/dates';
import type { Rec } from '../../core/store';
import { totals, type Burn, type Food, type Goal, type Life, type Profile, type Session, type Sport, type Weight, type Workout } from './data';
import { slope, smooth, weightPoints, type Point } from './goals';

export interface Facts {
  profile: Profile | null; burns: readonly Rec<Burn>[]; workouts: readonly Rec<Workout>[]; foods: readonly Rec<Food>[]; weights: readonly Rec<Weight>[];
  /** Planned sessions that are not done, skipped or in the past. */
  ahead: readonly Session[]; goal: Goal | null;
}
/** A kilogram of body weight in calories. The usual rule of thumb; real changes vary, mostly because of water. */
const KG = 7700;
/** Each kilogram gained or lost changes what a body burns in a day by about this much (Hall and others, The Lancet, 2011: 100 kJ). */
const PER_KG = 24;
/** A day without exercise, as a multiple of resting. */
export const LIFE: Record<Life, [string, number]> = { sitting: ['Mostly sitting', 1.25], light: ['On my feet some of the day', 1.4], active: ['On my feet most of the day', 1.6] };

const median = (l: number[]) => { const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
export const kgNow = (f: Facts) => weightPoints(f.weights).at(-1)?.value ?? null;
/** Resting calories a day by the Mifflin-St Jeor equation. With no sex given, half way between the two. */
export const resting = (p: Profile, kg: number, t: Day) => 10 * kg + 6.25 * p.cm - 5 * (+t.slice(0, 4) - p.born) + (p.sex === 'male' ? 5 : p.sex === 'female' ? -161 : -78);

export interface Usual { rest: number; base: number; from: 'watch' | 'sums'; days: number }
/** Calories a workout added to the day, on top of what resting would have burnt. */
const net = (kcal: number, minutes: number | null, rest: number) => Math.max(0, kcal - ((minutes ?? 0) * rest) / 1440);
const burnOn = (f: Facts, d: Day) => f.burns.find(b => b.data.day === d)?.data ?? null;
/** What an ordinary day without exercise burns: measured by the watch if it has been worn lately, worked out if not. */
export const usual = (f: Facts, t: Day): Usual | null => {
  const kg = kgNow(f), sums = f.profile && kg ? resting(f.profile, kg, t) : null;
  const recent = f.burns.map(b => b.data).filter(b => b.day < t && daysBetween(b.day, t) <= 42);
  const rest = sums ?? (recent.length ? median(recent.map(b => b.resting)) : 0);
  if (!rest) return null;
  // A day with hardly any movement is a day the watch was off.
  const worn = recent.filter(b => b.active >= 50 && b.total > b.resting).map(b => b.total - f.workouts.filter(w => w.data.day === b.day && w.data.kcal).reduce((n, w) => n + net(w.data.kcal!, w.data.minutes, rest), 0));
  if (worn.length >= 5) return { rest, base: median(worn), from: 'watch', days: worn.length };
  return f.profile ? { rest, base: rest * LIFE[f.profile.life][1], from: 'sums', days: 0 } : null;
};
/** Energy a minute, as a multiple of resting, and calories per kg per km, for someone with nothing logged yet. */
const ROUGH: Record<Sport, [number, number]> = { run: [9, 1], walk: [3.5, 0.55], cycle: [7, 0.35], swim: [7, 3], strength: [4.5, 0], sport: [7, 0], other: [5, 0] };
/** Calories a planned session should add, from his own past sessions of that kind where there are any. */
export const sessionKcal = (s: Pick<Session, 'sport' | 'km' | 'minutes'>, f: Facts, rest: number): number => {
  const past = f.workouts.filter(w => w.data.sport === s.sport && w.data.kcal).sort((a, b) => b.data.day.localeCompare(a.data.day)).slice(0, 12).map(w => ({ n: net(w.data.kcal!, w.data.minutes, rest), ...w.data }));
  const far = past.filter(w => w.km), long = past.filter(w => w.minutes), kg = kgNow(f) ?? 75;
  if (s.km) return s.km * (far.length ? median(far.map(w => w.n / w.km!)) : ROUGH[s.sport][1] * kg);
  const mins = s.minutes ?? (long.length ? median(long.map(w => w.minutes!)) : 45);
  return mins * (long.length ? median(long.map(w => w.n / w.minutes!)) : ((ROUGH[s.sport][0] - 1) * kg) / 60);
};
export interface DayBurn { total: number; soFar: number | null; base: number; done: number; planned: number; real: boolean }
/** A past day as it was, or today and later as expected. */
export const burnFor = (f: Facts, d: Day, t: Day, u = usual(f, t)): DayBurn | null => {
  const seen = burnOn(f, d);
  if (d < t && seen) return { total: seen.total, soFar: seen.total, base: seen.total, done: 0, planned: 0, real: true };
  if (!u) return null;
  const done = f.workouts.filter(w => w.data.day === d).reduce((n, w) => n + (w.data.kcal ? net(w.data.kcal, w.data.minutes, u.rest) : sessionKcal(w.data, f, u.rest)), 0);
  const planned = d < t ? 0 : f.ahead.filter(s => s.day === d).reduce((n, s) => n + sessionKcal(s, f, u.rest), 0);
  return { total: Math.max(u.base + done + planned, seen?.total ?? 0), soFar: seen?.total ?? null, base: u.base, done, planned, real: false };
};

/** Kilograms a week the weight goal asks for, held to what is sensible. */
export const weeklyAim = (f: Facts, t: Day): number => {
  const g = f.goal, kg = kgNow(f);
  if (!g || !kg || Math.abs(g.target - kg) < 0.2) return 0;
  const gap = g.target - kg, weeks = g.by && g.by > t ? daysBetween(t, g.by) / 7 : null;
  // Already at the bottom of the healthy range: no more off.
  if (gap < 0 && f.profile && kg / (f.profile.cm / 100) ** 2 <= 18.5) return 0;
  const want = weeks ? gap / weeks : gap < 0 ? -0.5 : 0.25;
  return Math.max(-1, Math.min(0.5, want));
};
export interface Need { kcal: number; burn: DayBurn; change: number; weekly: number; floored: boolean }
/** What to eat on a day: what it burns, less or more for the weight goal, and never less than resting. */
export const needFor = (f: Facts, d: Day, t: Day): Need | null => {
  const u = usual(f, t), burn = burnFor(f, d, t, u);
  if (!u || !burn) return null;
  const weekly = weeklyAim(f, t), want = burn.total + (weekly * KG) / 7, kcal = Math.round(Math.max(want, u.rest) / 10) * 10;
  return { kcal, burn, change: kcal - burn.total, weekly, floored: want < u.rest };
};

/** Days with enough written down to be the whole day's food. */
export const fullDays = (f: Facts, t: Day, n: number, rest: number) =>
  Array.from({ length: n }, (_, i) => addDays(t, -i - 1)).map(d => ({ day: d, eaten: totals(f.foods.filter(x => x.data.day === d)).kcal })).filter(x => x.eaten >= rest * 0.6);

export type Basis = 'scales' | 'food' | 'target';
export interface Forecast { basis: Basis; weekly: number; points: Point[]; why: string }
/** Where weight goes over the next weeks, by every method there is enough logged for. The surest comes first. */
export const forecasts = (f: Facts, t: Day, weeks = 12): Forecast[] => {
  const all = weightPoints(f.weights).filter(p => p.day <= t), now = smooth(all).at(-1)?.value;
  if (now === undefined) return [];
  const out: Forecast[] = [], days = Array.from({ length: weeks + 1 }, (_, i) => i * 7), u = usual(f, t);
  const at = (value: (d: number) => number) => days.map(d => ({ day: addDays(t, d), value: Math.round(value(d) * 10) / 10 }));
  /** An extra few calories a day every day. The change slows as the body that burns them gets smaller or bigger. */
  const drift = (kcal: number) => (d: number) => now + (kcal / PER_KG) * (1 - Math.exp((-PER_KG * d) / KG));
  const recent = all.filter(p => daysBetween(p.day, t) < 42), rate = recent.length && daysBetween(recent.at(-1)!.day, t) <= 14 ? slope(recent) : null;
  if (rate !== null) out.push({ basis: 'scales', weekly: rate, points: at(drift((rate * KG) / 7)), why: `From your last ${recent.length} weigh-ins.` });
  if (u) {
    const full = fullDays(f, t, 21, u.rest);
    if (full.length >= 5) {
      const gap = mean(full.map(x => x.eaten - burnFor(f, x.day, t, u)!.total));
      out.push({ basis: 'food', weekly: (gap * 7) / KG, points: at(drift(gap)), why: `From what you ate against what you burnt on ${full.length} days with food logged. You ${Math.abs(gap) < 50 ? 'ate about as much as you burnt' : `averaged ${Math.round(Math.abs(gap) / 10) * 10} kcal a day ${gap < 0 ? 'less' : 'more'} than you burnt`}.` });
    }
  }
  const aim = weeklyAim(f, t);
  if (aim && f.goal) {
    const need = needFor(f, t, t), weekly = need?.floored ? (need.change * 7) / KG : aim, goal = f.goal.target;
    if (Math.sign(weekly) === Math.sign(aim)) out.push({ basis: 'target', weekly, points: at(d => (aim < 0 ? Math.max(goal, now + (weekly * d) / 7) : Math.min(goal, now + (weekly * d) / 7))), why: 'If you eat to the daily calories worked out here.' });
  }
  return out;
};
/** The day a forecast reaches a weight, if it does. */
export const meets = (p: Point[], goal: number): Day | null => {
  const i = p.findIndex((x, n) => n > 0 && (p[0].value >= goal ? x.value <= goal : x.value >= goal));
  if (i < 1) return null;
  const a = p[i - 1], b = p[i];
  return addDays(a.day, Math.round(((goal - a.value) / (b.value - a.value || 1)) * daysBetween(a.day, b.day)));
};
/** Heart rate zones as parts of a highest rate. */
export const ZONES: [string, number][] = [['Very light', 0.5], ['Light', 0.6], ['Moderate', 0.7], ['Hard', 0.8], ['Maximum', 0.9]];
/** 208 less 0.7 times age (Tanaka and others, 2001), or the highest seen if that is more. */
export const topRate = (p: Profile | null, seen: number, t: Day) => (p ? Math.max(seen, Math.round(208 - 0.7 * (+t.slice(0, 4) - p.born))) : null);
