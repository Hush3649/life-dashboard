/** One run against earlier ones like it, and any measure against an earlier month. No storage in here. */
import { addDays, daysBetween, type Day } from '../../core/dates';
import type { Rec } from '../../core/store';
import { bestOneRep, byNewest, exerciseNames, fmtMins, fmtNum, fmtPace, pace, totals, volume, type Burn, type Food, type Sleep, type Steps, type Track, type Weight, type Workout } from './data';
import type { Point } from './goals';

const mean = (l: readonly number[]) => l.reduce((a, b) => a + b, 0) / l.length;
const meanOf = (l: readonly (number | null | undefined)[]): number | null => { const x = l.filter((v): v is number => v != null); return x.length ? mean(x) : null; };

/* ---------- One run ---------- */
/** Heartbeats spent on each kilometre. Fewer at the same pace means fitter, so it stands in for the VO2 max the watch does not share. */
export const beats = (w: Workout): number | null => { const p = pace(w); return p && w.hr ? (p / 60) * w.hr : null; };
export interface Air { temp: number; wind: number; rain: number }
export interface Around {
  workouts: readonly Rec<Workout>[]; sleeps: readonly Rec<Sleep>[]; weights: readonly Rec<Weight>[];
  track: (w: Rec<Workout>) => Track | null; air: (w: Rec<Workout>) => Air | null;
}
/** Earlier runs within a fifth of the distance, newest first. Those on the same sort of ground are used alone once there are two. */
export const similar = (w: Rec<Workout>, a: Pick<Around, 'workouts' | 'track'>): Rec<Workout>[] => {
  const km = w.data.km, near = Math.max(0.5, (km ?? 0) * 0.2);
  if (!km || !pace(w.data)) return [];
  const list = a.workouts.filter(r => r.id !== w.id && r.data.sport === w.data.sport && pace(r.data) && Math.abs(r.data.km! - km) <= near && byNewest(w, r) < 0);
  const out = (r: Rec<Workout>) => { const t = a.track(r); return t ? !!t.line : null; }, same = list.filter(r => out(r) === out(w));
  return (same.length >= 2 ? same : list).sort(byNewest).slice(0, 5);
};
export interface Row { name: string; now: string; then: string; /** More than nothing is better. */ good: boolean | null }
export interface Clue { text: string; /** Which way it would be expected to push the pace. */ push: 'quicker' | 'slower' }
export interface Against { runs: Rec<Workout>[]; by: number; rows: Row[]; splits: { km: number; now: number; then: number | null }[]; clues: Clue[]; /** Fewer or more heartbeats a kilometre than usual, when the gap is too big to be chance. */ fitter: boolean | null }

const nightBefore = (a: Around, d: Day) => a.sleeps.filter(s => s.data.day === d && s.data.minutes).sort((x, y) => y.updatedAt - x.updatedAt)[0]?.data.minutes ?? null;
const kmBefore = (a: Around, d: Day) => a.workouts.filter(r => r.data.sport === 'run' && r.data.day < d && daysBetween(r.data.day, d) <= 28).reduce((n, r) => n + (r.data.km ?? 0), 0);
const kgAt = (a: Around, d: Day) => { const w = a.weights.filter(x => Math.abs(daysBetween(x.data.day, d)) <= 21).sort((x, y) => Math.abs(daysBetween(x.data.day, d)) - Math.abs(daysBetween(y.data.day, d)))[0]; return w?.data.kg ?? null; };
const restBefore = (a: Around, w: Rec<Workout>) => { const last = a.workouts.filter(r => r.id !== w.id && byNewest(w, r) < 0).sort(byNewest)[0]; return last ? daysBetween(last.data.day, w.data.day) : null; };

export const against = (w: Rec<Workout>, a: Around): Against | null => {
  const runs = similar(w, a), p = pace(w.data);
  if (!runs.length || !p) return null;
  const mine = a.track(w), theirs = runs.map(a.track), then = mean(runs.map(r => pace(r.data)!)), by = then - p;
  const rows: Row[] = [{ name: 'Pace', now: fmtPace(p), then: fmtPace(then), good: Math.abs(by) < 3 ? null : by > 0 }];
  const row = (name: string, now: number | null | undefined, was: number | null, show: (n: number) => string, close: number, better?: 'up' | 'down') => {
    if (now == null || was === null) return;
    rows.push({ name, now: show(now), then: show(was), good: !better || Math.abs(now - was) < close ? null : better === 'up' ? now > was : now < was });
  };
  const hr = meanOf(runs.map(r => r.data.hr)), eff = meanOf(runs.map(r => beats(r.data)));
  row('Heart rate', w.data.hr, hr, n => `${Math.round(n)} bpm`, 0);
  row('Heartbeats a km', beats(w.data), eff, n => fmtNum(n), 15, 'down');
  row('Steps a minute', mine?.cadence, meanOf(theirs.map(t => t?.cadence)), n => fmtNum(n), 0);
  // The watch works height out from GPS, which wanders, so this is shown and never given as a reason.
  if (mine?.line) row('Climb, roughly', mine.up, meanOf(theirs.map(t => (t?.line ? t.up : null))), n => `${fmtNum(n)} m`, 0);

  const whole = (t: Track | null) => (t?.splits ?? []).filter(s => s.km > 0.95);
  const splits = whole(mine).map((s, i) => ({ km: i + 1, now: s.secs / s.km, then: meanOf(theirs.map(t => { const x = whole(t)[i]; return x ? x.secs / x.km : null; })) }));

  const clues: Clue[] = [], clue = (push: boolean, text: string) => clues.push({ push: push ? 'quicker' : 'slower', text });
  const d = w.data.day, days = runs.map(r => r.data.day);
  const slept = nightBefore(a, d), sleptThen = meanOf(days.map(x => nightBefore(a, x)));
  if (slept !== null && sleptThen !== null && Math.abs(slept - sleptThen) >= 40) clue(slept > sleptThen, `You slept ${fmtMins(slept)} the night before, against ${fmtMins(sleptThen)}.`);
  const ran = kmBefore(a, d), ranThen = mean(days.map(x => kmBefore(a, x)));
  if (Math.abs(ran - ranThen) >= 4 && Math.abs(ran - ranThen) >= ranThen * 0.25) clue(ran > ranThen, `You had run ${fmtNum(ran)} km in the four weeks before, against ${fmtNum(ranThen)} km.`);
  const kg = kgAt(a, d), kgThen = meanOf(days.map(x => kgAt(a, x)));
  if (kg !== null && kgThen !== null && Math.abs(kg - kgThen) >= 1) clue(kg < kgThen, `You were about ${fmtNum(Math.abs(kg - kgThen), 1)} kg ${kg < kgThen ? 'lighter' : 'heavier'}.`);
  if (w.data.hr && hr && Math.abs(w.data.hr - hr) >= 5) clue(w.data.hr > hr, `You pushed ${w.data.hr > hr ? 'harder' : 'less hard'}: your heart beat ${Math.round(Math.abs(w.data.hr - hr))} a minute ${w.data.hr > hr ? 'faster' : 'slower'}.`);
  const rest = restBefore(a, w);
  if (rest !== null && rest <= 0) clue(false, 'You had already trained that day.');
  else if (rest !== null && rest >= 14) clue(false, `It was your first workout in ${rest} days.`);
  const air = a.air(w), airs = runs.map(a.air), temp = meanOf(airs.map(x => x?.temp)), wind = meanOf(airs.map(x => x?.wind));
  if (air && temp !== null && Math.abs(air.temp - temp) >= 6 && Math.max(air.temp, temp) >= 17) clue(air.temp < temp, `It was ${Math.round(air.temp)}°C, against ${Math.round(temp)}°C.`);
  if (air && wind !== null && Math.abs(air.wind - wind) >= 8) clue(air.wind < wind, `The wind was ${Math.round(air.wind)} mph, against ${Math.round(wind)} mph.`);
  if (air && air.rain >= 1) clue(false, 'It was raining.');
  if (splits.length >= 3) { const rest = mean(splits.slice(1).map(s => s.now)), gap = rest - splits[0].now; if (gap >= 20) clue(false, `You set off quickly: the first kilometre was ${Math.round(gap)} seconds quicker than the rest.`); }
  if (mine && theirs.every(t => t) && theirs.every(t => !!t!.line !== !!mine.line)) clue(!mine.line, mine.line ? 'This one was outdoors. The others have no route, so they look like a treadmill.' : 'This one has no route, so it looks like a treadmill. The others were outdoors.');
  const b = beats(w.data), fitter = b && eff && Math.abs(b - eff) >= eff * 0.05 ? b < eff : null;
  return { runs, by, rows, splits, clues, fitter };
};

/* ---------- One gym session ---------- */
export interface LiftRow { name: string; now: number; last: number | null; lastDay: Day | null; best: number | null }
/** Each exercise's estimated best against the last time it was done, and against the best before that day. */
export const liftsAgainst = (w: Rec<Workout>, list: readonly Rec<Workout>[]): LiftRow[] => {
  const before = list.filter(r => r.id !== w.id && r.data.exercises.length && byNewest(w, r) < 0).sort(byNewest);
  return [...new Set(w.data.exercises.map(e => e.name))].flatMap(name => {
    const now = bestOneRep(w.data, name);
    if (!now) return [];
    const past = before.flatMap(r => { const v = bestOneRep(r.data, name); return v ? [{ v, day: r.data.day }] : []; });
    return [{ name, now, last: past[0]?.v ?? null, lastDay: past[0]?.day ?? null, best: past.length ? Math.max(...past.map(x => x.v)) : null }];
  });
};

/* ---------- One month against another ---------- */
export const WINDOW = 28;
export type Ago = 'month' | 'quarter' | 'year';
/** Whole weeks, so each side has the same number of weekends. */
export const AGO: Record<Ago, { back: number; label: string; text: string }> = {
  month: { back: 28, label: 'Last month', text: 'the four weeks before' }, quarter: { back: 84, label: '3 months ago', text: 'three months ago' }, year: { back: 364, label: 'Last year', text: 'this time last year' },
};
export interface All { workouts: readonly Rec<Workout>[]; steps: readonly Rec<Steps>[]; sleeps: readonly Rec<Sleep>[]; weights: readonly Rec<Weight>[]; burns: readonly Rec<Burn>[]; foods: readonly Rec<Food>[]; /** Kilograms wanted, if there is a weight goal. */ aimKg: number | null }
export interface Measure {
  id: string; name: string; group: 'Running' | 'Strength' | 'Every day';
  /** Which way is better. With none, a change is only said to be up or down. */
  better: 'up' | 'down' | null;
  /** A smaller part of the value than this counts as no change. */
  close: number;
  show: (n: number) => string; note?: string;
  /** The value over those days, or null when there is too little to go on. */
  over: (from: Day, to: Day) => number | null;
}
const inside = <T extends { day: Day }>(l: readonly Rec<T>[], from: Day, to: Day) => l.filter(r => r.data.day >= from && r.data.day <= to);
/** One value a day, the latest edit counting. */
const daily = <T extends { day: Day }>(l: readonly Rec<T>[], from: Day, to: Day, value: (d: T) => number | null, least: number) => {
  const m = new Map<Day, number>();
  for (const r of [...inside(l, from, to)].sort((a, b) => a.updatedAt - b.updatedAt)) { const v = value(r.data); if (v !== null) m.set(r.data.day, v); }
  return m.size >= least ? mean([...m.values()]) : null;
};
export const measures = (a: All, t: Day): Measure[] => {
  const of = (sport: Workout['sport'] | null, from: Day, to: Day) => inside(a.workouts, from, to).map(r => r.data).filter(w => !sport || w.sport === sport);
  // Nothing in a month is a real nought only once there was something logged before it.
  const began = (sport: Workout['sport'] | null) => a.workouts.filter(r => !sport || r.data.sport === sport).reduce((d, r) => (r.data.day < d ? r.data.day : d), '9999');
  const count = (sport: Workout['sport'] | null, value: (w: Workout) => number) => (from: Day, to: Day) => (began(sport) <= from || of(sport, from, to).length ? of(sport, from, to).reduce((n, w) => n + value(w), 0) / (WINDOW / 7) : null);
  const runs = (from: Day, to: Day) => of('run', from, to).filter(w => pace(w));
  const lifts = exerciseNames(a.workouts.filter(r => daysBetween(r.data.day, t) < 400)).filter(n => a.workouts.filter(r => bestOneRep(r.data, n)).length > 2).slice(0, 5);
  const kg = a.aimKg, now = daily(a.weights, addDays(t, 1 - WINDOW), t, d => d.kg, 1);
  const list: Measure[] = [
    { id: 'pace', name: 'Average pace', group: 'Running', better: 'down', close: 0.015, show: fmtPace, over: (f, e) => { const r = runs(f, e); return r.length > 1 ? (r.reduce((n, w) => n + w.minutes!, 0) * 60) / r.reduce((n, w) => n + w.km!, 0) : null; } },
    { id: 'beats', name: 'Running fitness, estimated', group: 'Running', better: 'down', close: 0.02, show: n => `${fmtNum(n)} beats a km`, note: 'Heartbeats for each kilometre, from your pace and heart rate. Fewer is fitter. Hills, heat and a tired day push it up.', over: (f, e) => { const r = runs(f, e).filter(w => w.hr), k = r.reduce((n, w) => n + w.km!, 0); return r.length > 1 ? r.reduce((n, w) => n + beats(w)! * w.km!, 0) / k : null; } },
    { id: 'km', name: 'Distance run', group: 'Running', better: 'up', close: 0.08, show: n => `${fmtNum(n, 1)} km a week`, over: count('run', w => w.km ?? 0) },
    { id: 'long', name: 'Longest run', group: 'Running', better: 'up', close: 0.04, show: n => `${fmtNum(n, 1)} km`, over: (f, e) => Math.max(0, ...of('run', f, e).map(w => w.km ?? 0)) || null },
    { id: 'lifted', name: 'Weight lifted', group: 'Strength', better: 'up', close: 0.08, show: n => `${fmtNum(n)} kg a week`, over: count('strength', volume) },
    { id: 'gym', name: 'Strength sessions', group: 'Strength', better: 'up', close: 0.1, show: n => `${fmtNum(n, 1)} a week`, over: count('strength', () => 1) },
    ...lifts.map((n): Measure => ({ id: `lift:${n}`, name: n, group: 'Strength', better: 'up', close: 0.02, show: v => `${fmtNum(v, 1)} kg`, note: 'The most you could lift once, estimated from your sets.', over: (f, e) => Math.max(0, ...of(null, f, e).map(w => bestOneRep(w, n))) || null })),
    { id: 'workouts', name: 'Workouts', group: 'Every day', better: 'up', close: 0.1, show: n => `${fmtNum(n, 1)} a week`, over: count(null, () => 1) },
    { id: 'steps', name: 'Steps', group: 'Every day', better: 'up', close: 0.05, show: n => `${fmtNum(n)} a day`, over: (f, e) => daily(a.steps.filter(s => s.data.day < t), f, e, d => d.steps, 7) },
    { id: 'sleep', name: 'Sleep', group: 'Every day', better: 'up', close: 0.03, show: n => `${fmtMins(n)} a night`, over: (f, e) => daily(a.sleeps, f, e, d => d.minutes || null, 7) },
    { id: 'active', name: 'Calories from moving', group: 'Every day', better: 'up', close: 0.06, show: n => `${fmtNum(n)} a day`, over: (f, e) => daily(a.burns.filter(s => s.data.day < t), f, e, d => (d.active >= 50 ? d.active : null), 7) },
    { id: 'eaten', name: 'Calories eaten', group: 'Every day', better: null, close: 0.05, show: n => `${fmtNum(n)} a day`, over: (f, e) => { const by = new Map<Day, Rec<Food>[]>(); for (const x of inside(a.foods, f, e)) by.set(x.data.day, [...(by.get(x.data.day) ?? []), x]); by.delete(t); return by.size >= 7 ? mean([...by.values()].map(l => totals(l).kcal)) : null; } },
    { id: 'weight', name: 'Weight', group: 'Every day', better: kg === null || now === null || Math.abs(kg - now) < 0.5 ? null : kg < now ? 'down' : 'up', close: 0.006, show: n => `${fmtNum(n, 1)} kg`, over: (f, e) => daily(a.weights, f, e, d => d.kg, 2) },
  ];
  // Only what has ever had enough to show.
  return list.filter(m => Array.from({ length: 14 }, (_, i) => m.over(...span(t, i * WINDOW))).some(v => v));
};
const span = (t: Day, back: number): [Day, Day] => [addDays(t, 1 - WINDOW - back), addDays(t, -back)];
export type Verdict = 'better' | 'worse' | 'same' | 'up' | 'down' | 'unknown';
export interface Change { m: Measure; now: number | null; then: number | null; verdict: Verdict; /** How big it is, as a part of the earlier value. */ part: number }
export const changeIn = (m: Measure, t: Day, ago: Ago): Change => {
  const now = m.over(...span(t, 0)), then = m.over(...span(t, AGO[ago].back));
  if (now === null || then === null) return { m, now, then, verdict: 'unknown', part: 0 };
  if (!now && !then) return { m, now, then, verdict: 'unknown', part: 0 };
  const part = then ? (now - then) / then : now ? 1 : 0;
  const verdict: Verdict = Math.abs(part) < m.close ? 'same' : !m.better ? (part > 0 ? 'up' : 'down') : part > 0 === (m.better === 'up') ? 'better' : 'worse';
  return { m, now, then, verdict, part };
};
export const WORD: Record<Verdict, string> = { better: 'Better', worse: 'Worse', same: 'About the same', up: 'Up', down: 'Down', unknown: 'Too little data' };
/** The same in a full sentence. */
export const sentence = (c: Change, ago: Ago): string => {
  const { m, now, then, verdict } = c, when = AGO[ago].text;
  if (verdict === 'unknown' && now === 0 && then === 0) return `None in the last four weeks, and none ${ago === 'month' ? 'in the four weeks before' : when}.`;
  if (verdict === 'unknown') return now === null && then === null ? `Too little logged to compare with ${when}.` : now === null ? 'Too little logged in the last four weeks to compare.' : `Too little was logged ${ago === 'month' ? 'in the four weeks before' : when} to compare.`;
  const say = { better: 'Better than', worse: 'Worse than', same: 'About the same as', up: 'Up on', down: 'Down on' }[verdict];
  return `${say} ${when}: ${m.show(now!)}, against ${m.show(then!)}.`;
};
/** The changes worth saying first: the biggest for their kind, one for each measure that moved. */
export const standouts = (list: readonly Change[], n: number): Change[] =>
  list.filter(c => c.verdict === 'better' || c.verdict === 'worse').sort((a, b) => Math.min(6, Math.abs(b.part) / b.m.close) - Math.min(6, Math.abs(a.part) / a.m.close)).slice(0, n);
/** A year of four-week blocks, each on its last day, oldest first. */
export const blocks = (m: Measure, t: Day): Point[] =>
  Array.from({ length: 14 }, (_, i) => 13 - i).flatMap(i => { const s = span(t, i * WINDOW), v = m.over(...s); return v === null ? [] : [{ day: s[1], value: v }]; });
