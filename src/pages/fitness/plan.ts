/** Builds training plans from what has been logged, ticks sessions off, and suggests changes. No storage in here. */
import { addDays, daysBetween, weekStart, type Day } from '../../core/dates';
import type { Rec } from '../../core/store';
import type { Off } from './nights';
import { oneRep, pace, workingSets, type Aim, type Effort, type Plan, type PlannedExercise, type Session, type Sleep, type WorkSet, type Workout } from './data';

export const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const dowOf = (d: Day) => daysBetween(weekStart(d), d);
const r1 = (n: number) => Math.round(n * 2) / 2;
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };

/* ---------- What the log says ---------- */
export interface Facts {
  runs: number; weeklyKm: number; longestKm: number; easyPace: number | null;
  /** How many workouts fell on each weekday in the last eight weeks, Monday first. */
  weekdays: number[]; perWeek: number; exercises: Map<string, number>; usualTime: string | null;
}
export const learn = (list: readonly Rec<Workout>[], t: Day): Facts => {
  const recent = list.map(w => w.data).filter(w => w.day <= t && daysBetween(w.day, t) < 56);
  const runs = recent.filter(w => w.sport === 'run' && w.km);
  const weekdays = Array(7).fill(0) as number[];
  for (const w of recent) weekdays[dowOf(w.day)]++;
  const exercises = new Map<string, number>();
  for (const w of list) if (daysBetween(w.data.day, t) < 180) for (const e of w.data.exercises) exercises.set(e.name, (exercises.get(e.name) ?? 0) + 1);
  const span = recent.length ? Math.min(8, Math.max(1, Math.ceil((daysBetween(recent.map(w => w.day).sort()[0], t) + 1) / 7))) : 1;
  const hours = median(recent.flatMap(w => (w.time ? [+w.time.slice(0, 2)] : [])));
  return {
    runs: runs.length,
    weeklyKm: runs.filter(w => daysBetween(w.day, t) < 28).reduce((n, w) => n + w.km!, 0) / Math.min(4, span),
    longestKm: Math.max(0, ...runs.filter(w => daysBetween(w.day, t) < 42).map(w => w.km!)),
    easyPace: median(runs.flatMap(w => pace(w) ?? [])),
    weekdays, perWeek: recent.length / span, exercises, usualTime: hours === null ? null : `${String(hours).padStart(2, '0')}:00`,
  };
};
/** The weekdays already trained on most, filled up with well-spaced ones. */
export const suggestDays = (f: Facts, n: number): number[] => {
  const habit = f.weekdays.map((c, d) => ({ c, d })).filter(x => x.c >= 2).sort((a, b) => b.c - a.c).map(x => x.d);
  const spread = [[2], [1, 5], [0, 2, 5], [0, 1, 3, 5], [0, 1, 3, 4, 5], [0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6]][n - 1];
  return [...new Set([...habit, ...spread])].slice(0, n).sort((a, b) => a - b);
};

/* ---------- Running ---------- */
const GROW = 1.1;
/** The longest training run before a race. Long races are not run in full beforehand. */
export const peakLong = (km: number) => (km <= 12 ? km * 1.1 : 12 + (km - 12) * 0.6);
const taperWeeks = (km: number) => (km > 15 ? 2 : 1);
/** Long run for each week: up by a tenth, and every fourth week lighter. */
export const longRuns = (from: number, peak: number, build: number): number[] => {
  let top = Math.min(from, peak);
  return Array.from({ length: build }, (_, i) => {
    if (i % 4 === 3) return top * 0.8;
    if (i > 0) top = Math.min(peak, Math.max(top * GROW, top + 0.5));
    return top;
  });
};
const firstLong = (longest: number) => Math.max(2, longest);
/** Weeks until one run of this length is a sensible step. */
export const weeksToLong = (longest: number, km: number) => {
  for (let n = 1; n < 104; n++) if (longRuns(firstLong(longest), km, n).at(-1)! >= km - 0.01) return n;
  return 104;
};
export const weeksToRun = (longest: number, raceKm: number) => weeksToLong(longest, peakLong(raceKm)) + taperWeeks(raceKm);

interface Draft { dow: number; title: string; sport: Session['sport']; effort: Effort; note: string; km: number | null; minutes: number | null; exercises: PlannedExercise[] }
const runDraft = (dow: number, title: string, effort: Effort, km: number, note: string): Draft => ({ dow, title, sport: 'run', effort, km: Math.max(1, r1(km)), minutes: null, note, exercises: [] });
const fmtP = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
const longDay = (days: number[]) => (days.includes(6) ? 6 : days.includes(5) ? 5 : days.at(-1)!);

const runWeek = (days: number[], long: number, weekly: number, f: Facts, week: number, calm: boolean): Draft[] => {
  const ld = longDay(days), rest = days.filter(d => d !== ld);
  const talk = f.easyPace ? `Around ${fmtP(f.easyPace * 1.03)} to ${fmtP(f.easyPace * 1.12)} per km, slow enough to chat.` : 'Slow enough to chat. Walk breaks are fine.';
  const gap = (d: number) => Math.min((d - ld + 7) % 7, (ld - d + 7) % 7);
  const hard = rest.length >= 2 && !calm && f.runs >= 4 ? [...rest].sort((a, b) => gap(b) - gap(a))[0] : null;
  const each = rest.length ? Math.min(long * 0.8, Math.max(1.5, (weekly - long) / rest.length)) : 0;
  return days.map(d => {
    if (d === ld) return runDraft(d, 'Long run', 'long', long, talk);
    if (d === hard) {
      return week % 2
        ? runDraft(d, 'Intervals', 'hard', each, `Warm up for 10 minutes, then ${Math.min(8, 4 + Math.floor(week / 3))} x 2 minutes fast with 2 minutes easy between. Cool down.`)
        : runDraft(d, 'Tempo run', 'hard', each, `Warm up for 10 minutes, then 15 to 20 minutes ${f.easyPace ? `around ${fmtP(f.easyPace * 0.93)} per km` : 'at a pace where you can only say a few words'}. Cool down.`);
    }
    return runDraft(d, 'Easy run', 'easy', each, talk);
  });
};

/* ---------- Strength ---------- */
export type Equipment = 'gym' | 'dumbbells' | 'none';
type Slot = { match: RegExp; big?: boolean } & Record<Equipment, string>;
/** Each slot takes an exercise already in the log when one fits. Names follow Hevy, so its history lines up. */
const S: Record<string, Slot> = {
  squat: { match: /squat|leg press/i, big: true, gym: 'Squat (Barbell)', dumbbells: 'Goblet Squat', none: 'Squat (Bodyweight)' },
  hinge: { match: /deadlift|hip thrust|good morning/i, big: true, gym: 'Romanian Deadlift (Barbell)', dumbbells: 'Romanian Deadlift (Dumbbell)', none: 'Glute Bridge' },
  press: { match: /bench press|chest press|push up/i, big: true, gym: 'Bench Press (Barbell)', dumbbells: 'Bench Press (Dumbbell)', none: 'Push Up' },
  row: { match: /\brow\b/i, big: true, gym: 'Bent Over Row (Barbell)', dumbbells: 'Dumbbell Row', none: 'Inverted Row' },
  overhead: { match: /(overhead|shoulder|military) press/i, big: true, gym: 'Overhead Press (Barbell)', dumbbells: 'Shoulder Press (Dumbbell)', none: 'Pike Pushup' },
  pull: { match: /pulldown|pull up|chin up/i, gym: 'Lat Pulldown (Cable)', dumbbells: 'Dumbbell Row', none: 'Pull Up' },
  legs: { match: /leg extension|lunge|split squat|step up/i, gym: 'Leg Extension (Machine)', dumbbells: 'Lunge (Dumbbell)', none: 'Lunge' },
  ham: { match: /leg curl/i, gym: 'Lying Leg Curl (Machine)', dumbbells: 'Single Leg Romanian Deadlift (Dumbbell)', none: 'Single Leg Glute Bridge' },
  side: { match: /lateral raise/i, gym: 'Lateral Raise (Dumbbell)', dumbbells: 'Lateral Raise (Dumbbell)', none: 'Pike Pushup' },
  curl: { match: /^(?!.*leg).*curl/i, gym: 'Bicep Curl (Dumbbell)', dumbbells: 'Bicep Curl (Dumbbell)', none: 'Chin Up' },
  tri: { match: /triceps|skullcrusher|\bdip\b/i, gym: 'Triceps Pushdown', dumbbells: 'Triceps Extension (Dumbbell)', none: 'Bench Dip' },
  calf: { match: /calf/i, gym: 'Standing Calf Raise (Machine)', dumbbells: 'Standing Calf Raise (Dumbbell)', none: 'Standing Calf Raise' },
};
const DAYS: Record<string, [string, string[]]> = {
  fullA: ['Full body A', ['squat', 'press', 'row', 'ham', 'side', 'tri']],
  fullB: ['Full body B', ['hinge', 'overhead', 'pull', 'legs', 'press', 'curl']],
  upperA: ['Upper A', ['press', 'row', 'overhead', 'pull', 'tri']],
  upperB: ['Upper B', ['overhead', 'pull', 'press', 'row', 'curl', 'side']],
  lowerA: ['Lower A', ['squat', 'hinge', 'legs', 'calf']],
  lowerB: ['Lower B', ['hinge', 'squat', 'ham', 'calf']],
  push: ['Push', ['press', 'overhead', 'side', 'tri']],
  pull: ['Pull', ['row', 'pull', 'curl']],
  legs: ['Legs', ['squat', 'hinge', 'legs', 'ham', 'calf']],
};
const split = (n: number): string[] =>
  n <= 3 ? ['fullA', 'fullB'] : n === 4 ? ['upperA', 'lowerA', 'upperB', 'lowerB'] : n === 5 ? ['upperA', 'lowerA', 'push', 'pull', 'legs'] : ['push', 'pull', 'legs'];
const fits = (name: string, eq: Equipment) => (eq === 'gym' ? true : eq === 'none' ? !/barbell|dumbbell|machine|cable|smith|kettlebell/i.test(name) : !/barbell|machine|cable|smith/i.test(name));
export const pickExercise = (slot: string, f: Facts, eq: Equipment) =>
  [...f.exercises].filter(([n]) => S[slot].match.test(n) && fits(n, eq)).sort((a, b) => b[1] - a[1])[0]?.[0] ?? S[slot][eq];
const strengthDay = (key: string, aim: Aim, n: number, f: Facts, eq: Equipment, light: boolean): Omit<Draft, 'dow'> => {
  const [title, slots] = DAYS[key];
  const seen = new Set<string>();
  const exercises = slots.flatMap(s => {
    const name = pickExercise(s, f, eq);
    if (seen.has(name)) return [];
    seen.add(name);
    const heavy = aim === 'strength' && S[s].big && eq !== 'none';
    const sets = light ? 2 : aim === 'muscle' && n <= 2 ? 4 : 3;
    const [lo, hi] = heavy ? [3, 6] : eq === 'none' ? [8, 20] : S[s].big ? [6, 10] : [10, 15];
    return [{ name, sets, lo, hi }];
  });
  return { title: light ? `${title}, lighter week` : title, sport: 'strength', effort: light ? 'easy' : 'steady', note: light ? 'Same weights, fewer sets. Leave feeling fresh.' : '', km: null, minutes: null, exercises };
};

/** Two weekdays for strength beside a running plan: none the run already uses, and kept off the day before a long or hard run. */
export const besideDays = (runDays: readonly number[], coming: readonly Session[], n = 2): number[] => {
  const tired = new Set(coming.filter(s => s.sport === 'run' && tough(s)).map(s => (dowOf(s.day) + 6) % 7)), free = [0, 1, 2, 3, 4, 5, 6].filter(d => !runDays.includes(d));
  const gap = (a: number, b: number) => Math.min((a - b + 7) % 7, (b - a + 7) % 7);
  const sets = n === 1 || free.length < 2 ? free.map(d => [d]) : free.flatMap((a, i) => free.slice(i + 1).map(b => [a, b]));
  const cost = (l: number[]) => l.filter(d => tired.has(d)).length * 3 + (l.length > 1 && gap(l[0], l[1]) < 2 ? 2 : 0);
  return sets.sort((a, b) => cost(a) - cost(b))[0] ?? [];
};

/* ---------- The plan ---------- */
export interface Ask { name: string; aim: Aim; start: Day; end: Day | null; weekdays: number[]; time: string | null; raceKm: number | null; equipment: Equipment }
export interface Built { weeks: number; end: Day; sessions: Session[]; notes: string[]; realistic: boolean; earliest: Day | null }

export const buildPlan = (a: Ask, f: Facts): Built => {
  const days = [...a.weekdays].sort((x, y) => x - y);
  const notes: string[] = [];
  const first = weekStart(a.start);
  const running = a.aim === 'run' || (a.aim === 'mixed' && days.length > 1);
  const race = running ? a.raceKm : null;
  const need = race ? weeksToRun(f.longestKm, race) : null;
  const weeks = Math.min(52, a.end ? Math.max(1, Math.ceil((daysBetween(first, a.end) + 1) / 7)) : need ?? (a.aim === 'run' ? 8 : 12));
  const end = a.end ?? addDays(first, 7 * weeks - 1);
  const earliest = need ? addDays(first, 7 * need - 1) : null;
  const realistic = !need || weeks >= need;

  const runDays = a.aim === 'run' ? days : running ? [longDay(days), ...days.filter(d => d !== longDay(days)).filter((_, i) => i % 2 === 1)].sort((x, y) => x - y) : [];
  const gymDays = a.aim === 'run' ? [] : days.filter(d => !runDays.includes(d));
  const taper = race ? Math.min(taperWeeks(race), weeks - 1) : 0;
  const from = firstLong(f.longestKm);
  const longs = running ? longRuns(from, race ? peakLong(race) : from * 1.8, weeks - taper) : [];
  const share = [1, 0.6, 0.45, 0.38, 0.33, 0.3, 0.3][Math.max(0, runDays.length - 1)];

  const sessions: Session[] = [];
  let gym = 0;
  for (let w = 0; w < weeks; w++) {
    const tapering = race && w >= weeks - taper;
    const drafts: Draft[] = [];
    if (running) {
      const left = weeks - w;
      const long = tapering ? Math.max(...longs) * (left === 1 ? 0.4 : 0.6) : longs[w];
      // Weekly distance also climbs by about a tenth, so a few big weeks are never invented from one long run.
      const weekly = Math.min(long / share, Math.max(f.weeklyKm, 4) * GROW ** (w + 1));
      drafts.push(...runWeek(runDays, long, Math.max(weekly, long), f, w, !!tapering || w === 0));
    }
    const light = w % 6 === 5 && weeks > 6;
    for (const d of gymDays) { const keys = split(gymDays.length); drafts.push({ dow: d, ...strengthDay(keys[gym++ % keys.length], a.aim, gymDays.length, f, a.equipment, light) }); }
    for (const { dow, ...d } of drafts) {
      const day = addDays(first, 7 * w + dow);
      if (day < a.start || (race && a.end ? day >= end : day > end)) continue;
      if (race && a.end && daysBetween(day, end) < 2) continue; // rest before the day itself
      sessions.push({ plan: '', week: w + 1, day, time: a.time, done: false, skipped: false, ...d });
    }
  }
  // The day itself. With no date chosen, it replaces the last long run.
  if (race) {
    const at = a.end ?? sessions.filter(s => s.effort === 'long').at(-1)?.day ?? end;
    const keep = sessions.filter(s => s.day < at && (s.sport !== 'strength' || daysBetween(s.day, at) >= 2));
    sessions.splice(0, sessions.length, ...keep, { plan: '', week: weeks, day: at, time: a.time, title: a.name.trim() || `${race} km day`, sport: 'run', effort: 'race', note: 'Start slower than feels right. You have done the work.', km: race, minutes: null, exercises: [], done: false, skipped: false });
  }
  sessions.sort((x, y) => x.day.localeCompare(y.day));

  if (running) {
    notes.push(f.runs ? `Starts from your log: longest recent run ${r1(f.longestKm)} km, about ${r1(f.weeklyKm)} km a week.` : 'You have no runs logged yet, so this starts gently at 2 km.');
    if (race && !realistic) notes.push(`This date is tight. Adding about 10% a week, your longest run would reach ${r1(Math.max(...longs))} km before it, where ${r1(peakLong(race))} km is a good base for ${race} km.`);
    else if (race) notes.push(`Your longest run builds to ${r1(Math.max(...longs))} km, then eases off before the day.`);
  }
  if (gymDays.length) {
    const own = sessions.flatMap(s => s.exercises).filter(e => f.exercises.has(e.name));
    notes.push(own.length ? `Uses ${new Set(own.map(e => e.name)).size} exercises you already do. Weights come from your last sessions.` : 'No exercises logged yet, so start light. Weights will be suggested once you log a session.');
    if (gymDays.length === 1) notes.push('Two strength days a week works better than one, if you can find another.');
    if (weeks > 6) notes.push('Every sixth week is lighter, to recover.');
  }
  if (days.length === 7) notes.push('Leave at least one day free. Rest is when you get fitter.');
  return { weeks, end, sessions, notes, realistic, earliest };
};

/* ---------- Changing a plan under way ---------- */
export type Change = 'none' | 'move' | 'rebuild';
type Shape = Pick<Ask, 'aim' | 'start' | 'end' | 'weekdays' | 'raceKm' | 'equipment'>;
/** Whether a change only moves sessions to other days, or needs the rest of the plan worked out again. */
export const changeOf = (a: Shape, b: Shape): Change =>
  a.aim !== b.aim || a.start !== b.start || a.end !== b.end || a.raceKm !== b.raceKm || a.equipment !== b.equipment || a.weekdays.length !== b.weekdays.length ? 'rebuild' : a.weekdays.some(d => !b.weekdays.includes(d)) ? 'move' : 'none';
/** Still to come: not done, not skipped, and not in the past. */
export const toCome = (mine: readonly Rec<Session>[], m: Map<string, unknown>, t: Day) => mine.filter(s => s.data.day >= t && !s.data.skipped && !isDone(s, m));
/** First usual day to first new day, second to second, in the same week. The event, and anything that would land in the past, stays put. */
export const moveDays = (coming: readonly Rec<Session>[], from: number[], to: number[], t: Day): { id: string; data: Partial<Session> }[] => {
  const a = [...from].sort((x, y) => x - y), b = [...to].sort((x, y) => x - y);
  return coming.flatMap(s => {
    const k = a.indexOf(dowOf(s.data.day)), day = k < 0 ? s.data.day : addDays(weekStart(s.data.day), b[k]);
    return s.data.effort === 'race' || day === s.data.day || day < t ? [] : [{ id: s.id, data: { day } }];
  });
};
/** The rest of a plan from today, or from its start if that is later, leaving out days already trained on. */
export const restOf = (a: Ask, f: Facts, began: Day, done: readonly Day[], t: Day): Built => {
  const start = a.start > t ? a.start : t, built = buildPlan({ ...a, start }, f), skip = Math.round(daysBetween(weekStart(began < start ? began : start), weekStart(start)) / 7);
  return { ...built, sessions: built.sessions.filter(s => !done.includes(s.day)).map(s => ({ ...s, week: s.week + skip })) };
};

/* ---------- Night shifts ---------- */
const WEIGHT: Record<Effort, number> = { race: 0, long: 1, hard: 2, steady: 3, easy: 4 };
const tough = (s: Session) => s.effort === 'long' || s.effort === 'hard';
/**
 * A day for each session that keeps off the given days: the nearest free one in the same week, or null when the week has none.
 * A long run takes an easy run's day before it is dropped. The event never moves, and the day before it stays clear.
 */
export const keepOff = (list: readonly Session[], off: Off, busy: Iterable<Day>, from: Day): (Day | null)[] => {
  const out: (Day | null)[] = list.map(s => s.day);
  const clash = list.map((s, i) => ({ s, i })).filter(x => off.has(x.s.day) && x.s.effort !== 'race');
  const moving = new Set(clash.map(x => x.i)), taken = new Set([...busy, ...list.filter((_, i) => !moving.has(i)).map(s => s.day)]);
  const races = list.filter(s => s.effort === 'race').map(s => s.day);
  const near = (d: Day, i: number) => list.some((o, j) => j !== i && tough(o) && out[j] !== null && !(moving.has(j) && off.has(out[j]!)) && Math.abs(daysBetween(d, out[j]!)) === 1);
  for (const { s, i } of clash.sort((a, b) => WEIGHT[a.s.effort] - WEIGHT[b.s.effort] || a.s.day.localeCompare(b.s.day))) {
    const monday = weekStart(s.day), score = (d: Day) => Math.abs(daysBetween(s.day, d)) + (tough(s) && near(d, i) ? 1.5 : 0);
    const day = DOW.map((_, n) => addDays(monday, n)).filter(d => d >= from && !off.has(d) && !taken.has(d) && !races.some(r => d >= addDays(r, -1))).sort((a, b) => score(a) - score(b) || a.localeCompare(b))[0];
    const give = day || s.effort !== 'long' ? -1 : list.findIndex((o, j) => o.effort === 'easy' && o.sport === s.sport && out[j] !== null && !off.has(out[j]!) && weekStart(o.day) === monday);
    if (give >= 0) { out[i] = out[give]; out[give] = null; } else { out[i] = day ?? null; if (day) taken.add(day); }
  }
  return out;
};
/** A new plan with its sessions kept off those days, and a note of what that changed. */
export const clearOf = (b: Built, off: Off, busy: Iterable<Day>, from: Day): Built => {
  const days = keepOff(b.sessions, off, busy, from), lost = days.filter(d => d === null).length, moved = days.filter((d, i) => d !== null && d !== b.sessions[i].day).length;
  const race = b.sessions.find(s => s.effort === 'race' && off.has(s.day));
  if (!lost && !moved && !race) return b;
  const n = (k: number) => `${k} ${k === 1 ? 'session' : 'sessions'}`;
  return {
    ...b, sessions: b.sessions.flatMap((s, i) => (days[i] ? [{ ...s, day: days[i]! }] : [])).sort((x, y) => x.day.localeCompare(y.day)),
    notes: [...b.notes,
      ...(moved || lost ? [`Keeps your night shifts and the rest day after them free${moved ? `, so ${n(moved)} moved to another day` : ''}${lost ? `${moved ? ' and' : ', so'} ${n(lost)} ${lost === 1 ? 'was' : 'were'} left out where the week had no free day` : ''}.`] : []),
      ...(race ? ['The event itself falls on a night shift or the rest day after one.'] : [])],
  };
};

/* ---------- Ticking off ---------- */
/**
 * Which workout completes which session. Same sport; the same day first, then up to two days either side in the same week.
 * A run has to cover at least 70% of the planned distance. Each workout completes one session.
 */
export const matchSessions = (sessions: readonly Rec<Session>[], list: readonly Rec<Workout>[]): Map<string, Rec<Workout>> => {
  const out = new Map<string, Rec<Workout>>();
  const open = sessions.filter(s => !s.data.skipped && !s.data.noMatch).sort((a, b) => a.data.day.localeCompare(b.data.day) || (b.data.km ?? 0) - (a.data.km ?? 0));
  const byDay = new Map<Day, Rec<Workout>[]>();
  for (const w of list) byDay.set(w.data.day, [...(byDay.get(w.data.day) ?? []), w]);
  const used = new Set<string>();
  const fitsIn = (s: Session, w: Workout, near: boolean) => {
    if (w.sport !== s.sport) return false;
    if (s.km && w.km && w.km < s.km * 0.7) return false;
    if (near && s.exercises.length && w.exercises.length) return s.exercises.some(e => w.exercises.some(x => x.name.toLowerCase() === e.name.toLowerCase()));
    return true;
  };
  for (const offset of [0, -1, 1, -2, 2]) {
    for (const s of open) {
      if (out.has(s.id) || (offset && s.data.done)) continue;
      const day = addDays(s.data.day, offset);
      if (weekStart(day) !== weekStart(s.data.day) || (offset && s.data.effort === 'race')) continue;
      const w = (byDay.get(day) ?? []).find(x => !used.has(x.id) && fitsIn(s.data, x.data, offset !== 0));
      if (w) { out.set(s.id, w); used.add(w.id); }
    }
  }
  return out;
};

/* ---------- What to lift next ---------- */
export interface Load { kg: number | null; text: string }
const roundKg = (kg: number) => (kg >= 20 ? Math.round(kg / 2.5) * 2.5 : Math.round(kg));
export const lastSets = (list: readonly Rec<Workout>[], name: string, n = 2): WorkSet[][] =>
  [...list].filter(w => w.data.exercises.some(e => e.name.toLowerCase() === name.toLowerCase()))
    .sort((a, b) => b.data.day.localeCompare(a.data.day) || (b.data.time ?? '').localeCompare(a.data.time ?? '')).slice(0, n)
    .map(w => w.data.exercises.filter(e => e.name.toLowerCase() === name.toLowerCase()).flatMap(workingSets));
/** Add weight once every set reaches the top of the range, hold while inside it, drop a tenth after two sessions below it. */
export const nextLoad = (e: PlannedExercise, list: readonly Rec<Workout>[]): Load => {
  const [last, before] = lastSets(list, e.name);
  const read = (sets?: WorkSet[]) => {
    const kg = Math.max(0, ...(sets ?? []).map(s => s.kg ?? 0));
    const reps = (sets ?? []).filter(s => (s.kg ?? 0) === kg && s.reps).map(s => s.reps!);
    return reps.length ? { kg, lo: Math.min(...reps), hi: Math.max(...reps) } : null;
  };
  const a = read(last), b = read(before);
  if (!a) return { kg: null, text: 'New to your log. Pick a weight that leaves 2 or 3 reps in hand.' };
  if (!a.kg) return { kg: null, text: a.lo >= e.hi ? `Last time ${a.lo} reps. Slow it down or try a harder version.` : `Last time ${a.lo} to ${a.hi} reps. Try for one more.` };
  if (a.hi < e.lo - 2 || a.lo > e.hi + 3) {
    const max = Math.max(...last.map(oneRep), a.kg);
    return { kg: roundKg(max / (1 + (e.hi + 1) / 30)), text: `Worked out from ${a.kg} kg × ${a.hi} last time.` };
  }
  if (a.lo >= e.hi) return { kg: roundKg(a.kg) + (a.kg >= 20 ? 2.5 : 1), text: `You hit ${a.lo} reps at ${a.kg} kg, so go up.` };
  if (a.lo < e.lo && b && b.kg >= a.kg && b.lo < e.lo) return { kg: roundKg(a.kg * 0.9), text: `Two hard sessions at ${a.kg} kg. Drop a little and build back.` };
  return { kg: a.kg, text: `Last time ${a.kg} kg × ${a.lo === a.hi ? a.lo : `${a.lo} to ${a.hi}`}. Same weight, one more rep.` };
};

/* ---------- Suggestions from how it is going ---------- */
export interface Tip { key: string; title: string; why: string; yes: string; changes: { id: string; data: Partial<Session> }[]; planData?: Partial<Plan> }
export const isDone = (s: Rec<Session>, m: Map<string, unknown>) => s.data.done || m.has(s.id);

export const tipsFor = (plan: Rec<Plan>, all: readonly Rec<Session>[], m: Map<string, Rec<Workout>>, list: readonly Rec<Workout>[], sleeps: readonly Rec<Sleep>[], t: Day, off: Off = new Map(), top: number | null = null): Tip[] => {
  const mine = all.filter(s => s.data.plan === plan.id).sort((a, b) => a.data.day.localeCompare(b.data.day));
  const open = (s: Rec<Session>) => !isDone(s, m) && !s.data.skipped;
  const ahead = mine.filter(s => s.data.day >= t && open(s));
  const out: Tip[] = [];
  const monday = weekStart(t);

  // Night shifts added since the plan was made. Sessions left where they are once are not asked about again.
  const left = new Set((plan.data.aside ?? []).filter(k => k.startsWith('nights:')).flatMap(k => k.slice(7).split(',')));
  const clash = ahead.filter(s => off.has(s.data.day) && s.data.effort !== 'race' && !left.has(s.id));
  if (clash.length) {
    const group = ahead.filter(s => !left.has(s.id)), inside = new Set(group.map(s => s.id));
    const busy = [...all.filter(s => !inside.has(s.id) && !s.data.skipped).map(s => s.data.day), ...list.map(w => w.data.day)];
    const days = keepOff(group.map(s => s.data), off, busy, t);
    const changes = group.flatMap((s, i) => (days[i] === s.data.day ? [] : [{ id: s.id, data: days[i] ? { day: days[i]! } : { skipped: true } }]));
    const one = clash.length === 1 ? clash[0] : null, to = one && changes.find(c => c.id === one.id)!.data.day;
    const lost = changes.filter(c => c.data.skipped).length, moved = changes.length - lost, many = (k: number) => `${k} ${k === 1 ? 'session' : 'sessions'}`;
    const on = (d: Day) => `${DOW[dowOf(d)]} ${+d.slice(8)}`;
    const verb = moved ? 'Move' : 'Skip';
    out.push({
      key: `nights:${clash.map(s => s.id).join(',')}`, title: one ? `${verb} ${one.data.title} ${moved ? 'clear of' : 'around'} your night shift?` : `${verb} ${clash.length} sessions ${moved ? 'clear of' : 'around'} your night shifts?`,
      why: to ? `It would go from ${on(one.data.day)} to ${on(to)}.${lost ? ' It takes the place of an easy run, which would be skipped.' : ''}`
        : moved ? `${many(moved)} would move to another day that week.${lost ? ` ${many(lost)} would be skipped, as there is no free day left.` : ''}` : 'There is no other free day that week.',
      yes: `${verb} ${one ? 'it' : 'them'}`, changes,
    });
  }

  // A short or poor night before something hard.
  const now = ahead.find(s => s.data.day === t && s.data.effort !== 'easy' && s.data.effort !== 'race');
  const night = sleeps.filter(s => s.data.day === t).sort((a, b) => b.updatedAt - a.updatedAt)[0]?.data;
  if (now && night && ((night.minutes ?? 999) < 330 || (night.quality ?? 5) <= 1)) {
    const d = now.data;
    out.push({
      key: `easy:${now.id}`, title: `Make today's ${d.title.toLowerCase()} easier?`, why: night.minutes !== null && night.minutes < 330 ? `You slept ${Math.floor(night.minutes / 60)}h ${night.minutes % 60}m.` : 'You rated last night as poor.', yes: 'Make it easier',
      changes: [{ id: now.id, data: { effort: 'easy', note: 'Easier today after a poor night. Keep it relaxed.', km: d.km ? Math.max(1, r1(d.km * 0.7)) : null, exercises: d.exercises.map(e => ({ ...e, sets: Math.max(1, e.sets - 1) })) } }],
    });
  }

  // Last week fell short: hold the week, or trim the next one when the date is fixed.
  const was = mine.filter(s => s.data.day >= addDays(monday, -7) && s.data.day < monday && !s.data.skipped);
  const got = was.filter(s => isDone(s, m)).length;
  const held = plan.data.reviewed === monday;
  if (!held && was.length >= 2 && got / was.length <= 0.5 && ahead.length) {
    const why = `You did ${got} of ${was.length} sessions last week.`;
    if (plan.data.fixedEnd) {
      const week = ahead.filter(s => s.data.day < addDays(monday, 7) && s.data.effort !== 'race');
      if (week.length) out.push({ key: `trim:${plan.id}:${monday}`, title: 'Ease this week?', why, yes: 'Trim this week', planData: { reviewed: monday }, changes: week.map(s => ({ id: s.id, data: { km: s.data.km ? Math.max(1, r1(s.data.km * 0.8)) : null, exercises: s.data.exercises.map(e => ({ ...e, sets: Math.max(2, e.sets - 1) })) } })) });
    } else {
      // Open sessions from last week come along, so nothing in the build is jumped over.
      const move = mine.filter(s => s.data.day >= addDays(monday, -7) && open(s));
      out.push({ key: `hold:${plan.id}:${monday}`, title: 'Move the plan back a week?', why, yes: 'Move it back', planData: { reviewed: monday, end: addDays(plan.data.end, 7) }, changes: move.map(s => ({ id: s.id, data: { day: addDays(s.data.day, 7), week: s.data.week + 1 } })) });
    }
  }

  // Everything done last week and then some: a little more on this week's easy runs, which leaves the long run's build alone.
  const ran = was.filter(s => s.data.sport === 'run' && s.data.km), planned = ran.reduce((n, s) => n + s.data.km!, 0);
  const actual = list.filter(w => w.data.sport === 'run' && w.data.day >= addDays(monday, -7) && w.data.day < monday).reduce((n, w) => n + (w.data.km ?? 0), 0);
  const runsNow = mine.filter(s => s.data.sport === 'run' && s.data.km && !s.data.skipped && s.data.day >= monday && s.data.day < addDays(monday, 7)), easy = runsNow.filter(s => s.data.effort === 'easy' && s.data.day >= t && open(s));
  const week = runsNow.reduce((n, s) => n + s.data.km!, 0), more = easy.map(s => ({ s, km: r1(s.data.km! * 1.15) })).filter(x => x.km > x.s.data.km!), extra = more.reduce((n, x) => n + x.km - x.s.data.km!, 0);
  if (!held && ran.length >= 2 && ran.every(s => isDone(s, m)) && actual >= planned * 1.1 && more.length && week + extra <= actual * 1.1 && daysBetween(t, plan.data.end) > 21) {
    out.push({
      key: `more:${plan.id}:${monday}`, title: 'Add a little this week?', why: `You did every run last week, and ${r1(actual)} km where ${r1(planned)} was planned. This adds ${r1(extra)} km to your easy running.`, yes: 'Add it', planData: { reviewed: monday },
      changes: more.map(x => ({ id: x.s.id, data: { km: x.km } })),
    });
  }

  // Easy runs that are not easy on the heart. Said once for each run.
  const calm = mine.filter(s => s.data.sport === 'run' && (s.data.effort === 'easy' || s.data.effort === 'long') && m.get(s.id)?.data.hr && daysBetween(s.data.day, t) <= 10).at(-1), did = calm && m.get(calm.id)!.data;
  const next = ahead.filter(s => s.data.sport === 'run' && (s.data.effort === 'easy' || s.data.effort === 'long') && daysBetween(t, s.data.day) <= 10);
  if (did && top && did.hr! > top * 0.82 && pace(did) && next.length) {
    const slower = `Around ${fmtP(pace(did)! * 1.08)} to ${fmtP(pace(did)! * 1.15)} per km. Your last one was quick for an easy run, so keep it slow enough to chat.`;
    out.push({ key: `slow:${calm.id}`, title: 'Slow your easy runs down?', why: `${did.title} averaged ${did.hr} bpm, about ${Math.round((did.hr! / top) * 100)}% of your highest. Easy runs build more when they stay easy.`, yes: 'Slow them down', changes: next.map(s => ({ id: s.id, data: { note: slower } })) });
  }

  // One missed session this week: the next free day.
  const missed = mine.filter(s => s.data.day >= monday && s.data.day < t && open(s)).at(-1);
  if (missed) {
    const busy = new Set([...all.filter(s => !s.data.skipped).map(s => s.data.day), ...list.map(w => w.data.day), ...off.keys()]);
    let day = t;
    while (busy.has(day) && day <= addDays(monday, 6)) day = addDays(day, 1);
    if (day <= addDays(monday, 6)) out.push({ key: `move:${missed.id}`, title: `Move ${missed.data.title} to ${day === t ? 'today' : DOW[dowOf(day)]}?`, why: `It was planned for ${DOW[dowOf(missed.data.day)]} and is not logged.`, yes: 'Move it', changes: [{ id: missed.id, data: { day } }] });
  }

  // A weekday that keeps being missed, while another one without a session gets used.
  if (!out.length) {
    const since = addDays(t, -28);
    const past = mine.filter(s => s.data.day >= since && s.data.day < monday && !s.data.skipped);
    const count = learn(list.filter(w => w.data.day >= since), t).weekdays;
    const miss = DOW.map((_, d) => past.filter(s => dowOf(s.data.day) === d)).map((l, d) => ({ d, n: l.length, bad: l.filter(s => !isDone(s, m) || dowOf(m.get(s.id)?.data.day ?? s.data.day) !== d).length })).filter(x => x.n >= 3 && x.bad >= 3).sort((a, b) => b.bad - a.bad)[0];
    const free = count.map((c, d) => ({ c, d })).filter(x => x.c >= 2 && !plan.data.weekdays.includes(x.d)).sort((a, b) => b.c - a.c)[0];
    if (miss && free) {
      out.push({
        key: `shift:${plan.id}:${miss.d}:${free.d}`, title: `Swap ${DOW[miss.d]} for ${DOW[free.d]}?`, why: `In the last four weeks you trained on ${free.c} ${DOW[free.d]}s, and ${miss.bad} of ${miss.n} ${DOW[miss.d]} sessions did not happen that day.`, yes: 'Swap the day',
        planData: { weekdays: plan.data.weekdays.map(d => (d === miss.d ? free.d : d)).sort((a, b) => a - b) },
        changes: ahead.filter(s => dowOf(s.data.day) === miss.d && s.data.effort !== 'race' && addDays(weekStart(s.data.day), free.d) >= t && !off.has(addDays(weekStart(s.data.day), free.d))).map(s => ({ id: s.id, data: { day: addDays(weekStart(s.data.day), free.d) } })),
      });
    }
  }
  return out.filter(x => !plan.data.aside?.includes(x.key));
};
