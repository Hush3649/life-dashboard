import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, test } from 'vitest';
import { collection, getRec, remove, wipeDevice, type Rec } from '../src/core/store';
import { addDays, daysBetween, weekStart } from '../src/core/dates';
import { importHevy, parseHevy, parseWhen, statusOf } from '../src/pages/fitness/hevy';
import { isNight, offDays, offFrom, type Off } from '../src/pages/fitness/nights';
import { addRun } from '../src/briefing/data';
import { buildPlan, changeOf, clearOf, keepOff, learn, moveDays, restOf, toCome, longRuns, matchSessions, nextLoad, tipsFor, weeksToRun, type Ask } from '../src/pages/fitness/plan';
import { outlook, reachedOn, slope, type Log } from '../src/pages/fitness/goals';
import { encodeLine } from '../supabase/functions/links/fit.ts';
import { burnFor, forecasts, meets, needFor, resting, usual, weeklyAim, type Facts } from '../src/pages/fitness/energy';
import { decodeLine, inZones, paceAlong } from '../src/pages/fitness/track';
import { blankSession, blankWorkout } from '../src/pages/fitness/forms';
import { knownFoods, logSleep, logSteps, logWeight, minutesBetween, onDay, oneRep, parseFood, parseTime, perWeek, sleeps, steps, weights, workouts, type Goal, type Plan, type Session, type Workout } from '../src/pages/fitness/data';

beforeEach(wipeDevice);
const T = '2027-03-10'; // a Wednesday
let n = 0;
const rec = <D,>(data: D, id = `r${++n}`): Rec<D> => ({ id, kind: '', data, createdAt: n, updatedAt: n, deletedAt: null });
const work = (x: Partial<Workout>) => rec<Workout>({ title: '', sport: 'run', day: T, time: null, minutes: null, km: null, kcal: null, hr: null, notes: '', exercises: [], source: 'manual', ...x });
const run = (day: string, km: number, minutes = km * 6) => work({ day, km, minutes });
const lift = (day: string, name: string, kg: number, reps: number[]) => work({ day, sport: 'strength', exercises: [{ name, sets: reps.map(r => ({ kg, reps: r })) }] });
const sess = (x: Partial<Session>) => rec<Session>({ plan: 'p', week: 1, day: T, time: null, title: 'Run', sport: 'run', effort: 'steady', note: '', km: null, minutes: null, exercises: [], done: false, skipped: false, ...x });
const ask = (x: Partial<Ask>): Ask => ({ name: '', aim: 'run', start: '2027-03-08', end: null, weekdays: [1, 3, 6], time: null, raceKm: null, equipment: 'gym', ...x });

const HEAD = '"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"';
const CSV = `${HEAD}
"Push, heavy","5 Feb 2027, 18:02","5 Feb 2027, 19:05","Felt ""good""","Bench Press (Barbell)",,"",0,"warmup",40,10,,,
"Push, heavy","5 Feb 2027, 18:02","5 Feb 2027, 19:05","Felt ""good""","Bench Press (Barbell)",,"line one
line two",1,"normal",80,6,,,8
"Push, heavy","5 Feb 2027, 18:02","5 Feb 2027, 19:05","Felt ""good""","Plank",,"",0,"normal",,,,60,
"Jog","6 Feb 2027, 08:00","6 Feb 2027, 08:30","","Treadmill",,"",0,"normal",,,5.01,1800,
"Broken","nonsense","","","Squat",,"",0,"normal",1,1,,,`;

test('Hevy export', () => {
  const f = parseHevy(CSV);
  expect(f.badRows).toBe(1);
  expect(f.items).toHaveLength(2);
  const [a, b] = f.items.map(i => i.data);
  expect(a).toMatchObject({ title: 'Push, heavy', day: '2027-02-05', time: '18:02', minutes: 63, sport: 'strength', notes: 'Felt "good"' });
  expect(a.exercises.map(e => [e.name, e.sets.length])).toEqual([['Bench Press (Barbell)', 2], ['Plank', 1]]);
  expect(a.exercises[0].sets[0].warmup).toBe(true);
  expect(b).toMatchObject({ sport: 'run', km: 5.01, minutes: 30 });
  expect(importHevy(f)).toEqual({ added: 2, updated: 0 });
  expect(f.items.map(statusOf)).toEqual(['same', 'same']);
  // What was added here survives a changed file, and a deleted workout stays deleted.
  workouts.patch(f.items[0].id, { kcal: 300 });
  remove(f.items[1].id);
  const again = parseHevy(CSV.replace('80,6', '82.5,6'));
  expect(again.items.map(statusOf)).toEqual(['changed', 'deleted']);
  expect(importHevy(again)).toEqual({ added: 0, updated: 1 });
  expect(workouts.get(f.items[0].id)!.data).toMatchObject({ kcal: 300 });
  expect(workouts.all).toHaveLength(1);
  expect(getRec(f.items[0].id)!.dirty).toBe(1);
  expect(() => parseHevy('a,b\n1,2')).toThrow(/not a Hevy/);
  expect(parseHevy(CSV.replace('weight_kg', 'weight_lbs')).items[0].data.exercises[0].sets[1].kg).toBe(36.29);
  expect(parseWhen('Mar 28, 2025, 5:29 PM')).toMatchObject({ day: '2025-03-28', time: '17:29' });
  expect(parseWhen('2025-03-28 12:05:00')).toMatchObject({ day: '2025-03-28', time: '12:05' });
  expect(parseWhen('28 Mar 2025, 12:05 AM')).toMatchObject({ time: '00:05' });
});

test('daily values keep one record a day and never mix with examples', () => {
  logWeight(T, 80.04); logWeight(T, 79.6);
  expect(weights.all.map(w => w.data.kg)).toEqual([79.6]);
  expect(() => logWeight(T, 5)).toThrow();
  collection('fit-steps').add({ day: T, steps: 1, source: 'manual' }, 'example:x');
  logSteps(T, 9000);
  expect(steps.all.map(s => s.id)).toEqual([`steps:${T}`]);
  logSleep(T, { quality: 4 }); logSleep(T, { minutes: 450 });
  expect(onDay(sleeps.all, T)!.data).toMatchObject({ quality: 4, minutes: 450 });
  expect(minutesBetween('23:15', '07:00')).toBe(465);
  expect(parseTime('1:45:00')).toBe(6300);
  expect(parseTime('25:30')).toBe(1530);
  expect(parseTime('x')).toBe(null);
  expect(parseFood('Two eggs on toast 320 kcal')).toEqual({ name: 'Two eggs on toast', kcal: 320 });
  const food = (name: string, kcal: number) => rec({ day: T, meal: 'Lunch' as const, name, kcal, protein: null, carbs: null, fat: null });
  expect(knownFoods([food('Egg', 70), food('Rice', 200), food('egg', 80)]).map(f => f.kcal)).toEqual([80, 200]);
  expect(perWeek([run(T, 5), run('2027-03-07', 3), run('2026-01-01', 9)], T, 2, w => w.km!).map(w => w.value)).toEqual([3, 5]);
});

test('running plans grow gently, taper and say when a date is too soon', () => {
  const longs = longRuns(5, 30, 20);
  for (let i = 1; i < longs.length; i++) expect(longs[i]).toBeLessThanOrEqual(Math.max(...longs.slice(0, i)) * 1.101);
  const log = [0, 3, 7, 10, 14, 17, 21, 24].map(d => run(addDays(T, -d - 1), 6));
  const f = learn(log, T);
  expect(f.longestKm).toBe(6);
  expect(f.weeklyKm).toBe(12);
  const easy = buildPlan(ask({ raceKm: 10 }), f);
  expect(easy.realistic).toBe(true);
  expect(easy.weeks).toBe(weeksToRun(6, 10));
  expect(easy.sessions.at(-1)).toMatchObject({ effort: 'race', km: 10 });
  expect(easy.sessions.filter(s => s.effort === 'race')).toHaveLength(1);
  const tight = buildPlan(ask({ raceKm: 21.1, end: '2027-04-18' }), f);
  expect(tight.realistic).toBe(false);
  expect(tight.sessions.at(-1)!.day).toBe('2027-04-18');
  expect(tight.sessions.filter(s => daysBetween(s.day, '2027-04-18') === 1)).toHaveLength(0);
  expect(tight.notes.join()).toMatch(/tight/);
  // Weekly distance climbs by about a tenth at most.
  const week = (w: number) => easy.sessions.filter(s => s.week === w && s.effort !== 'race').reduce((a, s) => a + s.km!, 0);
  expect(week(1)).toBeLessThanOrEqual(12 * 1.1 + 1);
  // Nobody is asked to do intervals in their first weeks of running.
  const fresh = buildPlan(ask({ raceKm: 5 }), learn([], T));
  expect(fresh.sessions.some(s => s.effort === 'hard')).toBe(false);
  expect(fresh.sessions[0].km).toBeLessThanOrEqual(2);
  for (const p of [easy, tight, fresh]) for (const s of p.sessions) expect(s.day >= '2027-03-08' && s.day <= p.end).toBe(true);
});

test('strength and mixed plans', () => {
  const f = learn([lift(addDays(T, -2), 'Incline Bench Press (Dumbbell)', 30, [8])], T);
  const p = buildPlan(ask({ aim: 'muscle', weekdays: [0, 1, 3, 5] }), f);
  expect(p.weeks).toBe(12);
  expect(p.sessions).toHaveLength(48);
  expect(p.sessions[0].exercises[0].name).toBe('Incline Bench Press (Dumbbell)');
  for (const s of p.sessions) expect(new Set(s.exercises.map(e => e.name)).size).toBe(s.exercises.length);
  expect(p.sessions.find(s => s.week === 6)!.exercises[0].sets).toBe(2);
  expect(buildPlan(ask({ aim: 'strength', weekdays: [0] }), f).sessions[0].exercises[0]).toMatchObject({ lo: 3, hi: 6 });
  const mixed = buildPlan(ask({ aim: 'mixed', weekdays: [0, 2, 4, 6] }), f);
  expect(new Set(mixed.sessions.map(s => s.sport))).toEqual(new Set(['run', 'strength']));
  for (const s of buildPlan(ask({ aim: 'muscle', equipment: 'none' }), f).sessions) for (const e of s.exercises) expect(e.name).not.toMatch(/Barbell|Dumbbell|Machine|Cable/);
});

test('workouts tick sessions off', () => {
  const mon = weekStart(T);
  const a = sess({ day: mon, km: 5 }), b = sess({ day: addDays(mon, 2), km: 5 }), long = sess({ day: addDays(mon, 6), km: 12 });
  const all = [a, b, long];
  expect(matchSessions(all, [run(mon, 5)]).has(a.id)).toBe(true);
  // One run ticks one session, and the exact day is preferred.
  const m = matchSessions(all, [run(addDays(mon, 2), 5)]);
  expect([...m.keys()]).toEqual([b.id]);
  expect([...matchSessions(all, [run(addDays(mon, 3), 5)]).keys()]).toEqual([b.id]);
  expect(matchSessions(all, [run(addDays(mon, 6), 4)]).size).toBe(0);
  expect(matchSessions([sess({ day: mon })], [run(addDays(mon, -1), 5)]).size).toBe(0);
  expect(matchSessions([sess({ day: mon, sport: 'strength' })], [run(mon, 5)]).size).toBe(0);
  expect(matchSessions([sess({ day: mon, noMatch: true })], [run(mon, 5)]).size).toBe(0);
});

test('weights to lift follow what was lifted', () => {
  const e = { name: 'Squat (Barbell)', sets: 3, lo: 6, hi: 10 };
  const at = (kg: number, reps: number[], d = -2) => lift(addDays(T, d), 'Squat (Barbell)', kg, reps);
  expect(nextLoad(e, []).kg).toBe(null);
  expect(nextLoad(e, [at(80, [10, 10, 10])]).kg).toBe(82.5);
  expect(nextLoad(e, [at(80, [10, 8, 7])]).kg).toBe(80);
  expect(nextLoad(e, [at(80, [6, 5, 5]), at(80, [5, 5, 5], -5)]).kg).toBe(72.5);
  expect(nextLoad(e, [at(100, [3, 3])]).kg).toBe(80);
  expect(oneRep({ kg: 100, reps: 1 })).toBe(100);
  expect(oneRep({ kg: 50, reps: 20 })).toBe(0);
});

test('plan suggestions', () => {
  const mon = weekStart(T);
  const plan = rec<Plan>({ name: 'P', aim: 'run', start: addDays(mon, -28), end: addDays(mon, 27), raceKm: null, fixedEnd: false, weekdays: [0, 3], time: null, onCalendar: true, remind: true, notes: [] }, 'p');
  const tips = (s: Rec<Session>[], l: Rec<Workout>[] = [], sl: Rec<any>[] = []) => tipsFor(plan, s, matchSessions(s, l), l, sl, T);
  const missed = sess({ day: mon });
  expect(tips([missed])[0]).toMatchObject({ key: `move:${missed.id}`, changes: [{ data: { day: T } }] });
  expect(tips([missed, sess({ day: T })])[0].changes[0].data.day).toBe(addDays(T, 1));
  const bad = [sess({ day: addDays(mon, -7) }), sess({ day: addDays(mon, -4) }), sess({ day: addDays(mon, 4) })];
  const hold = tips(bad).find(x => x.key.startsWith('hold'))!;
  expect(hold.changes).toHaveLength(3);
  plan.data.fixedEnd = true;
  expect(tips(bad).some(x => x.key.startsWith('trim'))).toBe(true);
  const hard = sess({ effort: 'hard', km: 10 });
  expect(tips([hard], [], [rec({ day: T, minutes: 300, quality: 3 })])[0].changes[0].data.km).toBe(7);
  expect(tips([hard], [], [rec({ day: T, minutes: 420, quality: 3 })])).toEqual([]);
  // Mondays never happen, Tuesdays do.
  const habit = [1, 2, 3, 4].flatMap(w => [sess({ day: addDays(mon, -7 * w) }), sess({ day: addDays(mon, 3 - 7 * w), done: true })]).concat(sess({ day: addDays(mon, 7) }));
  const tue = [1, 2, 3, 4].map(w => run(addDays(mon, 1 - 7 * w), 4));
  plan.data.reviewed = mon;
  expect(tips(habit, tue).at(-1)).toMatchObject({ title: 'Swap Mon for Tue?', changes: [{ data: { day: addDays(mon, 8) } }] });
});

test('goals: reached, and realistic dates', () => {
  const log = (x: Partial<Log>): Log => ({ workouts: [], weights: [], steps: [], sleeps: [], ...x });
  const goal = (x: Partial<Goal>): Goal => ({ title: '', type: 'weight', target: 75, start: 80, startDay: addDays(T, -30), by: null, doneDay: null, ...x });
  const w = (d: number, kg: number) => rec({ day: addDays(T, d), kg, source: 'manual' as const });
  expect(reachedOn(goal({}), log({ weights: [w(-9, 76), w(-5, 74.9), w(-1, 76)] }), T)).toBe(addDays(T, -5));
  expect(reachedOn(goal({ target: 85 }), log({ weights: [w(-9, 84)] }), T)).toBe(null);
  // A target that was met before the goal was set does not count.
  expect(reachedOn(goal({}), log({ weights: [w(-40, 70), w(-1, 80)] }), T)).toBe(null);
  const squat = goal({ type: 'lift', exercise: 'Squat', target: 100, start: 90 });
  expect(reachedOn(squat, log({ workouts: [lift(T, 'Squat', 97.5, [5])] }), T)).toBe(null); // an estimate is not a lift
  expect(reachedOn(squat, log({ workouts: [lift(T, 'squat', 100, [1])] }), T)).toBe(T);
  const five = goal({ type: 'pace', km: 5, target: 1500, start: 1600 });
  expect(reachedOn(five, log({ workouts: [run(T, 4, 15)] }), T)).toBe(null);
  expect(reachedOn(five, log({ workouts: [run(T, 5.02, 25)] }), T)).toBe(T);
  const losing = Array.from({ length: 15 }, (_, i) => w(-28 + 2 * i, 82 - i * 0.1));
  expect(slope(losing.map(r => ({ day: r.data.day, value: r.data.kg })))).toBeCloseTo(-0.35);
  const soon = outlook(goal({ by: addDays(T, 14) }), log({ weights: losing }), T);
  expect(soon.tone).toBe('warn');
  expect(outlook(goal({ by: addDays(T, 300) }), log({ weights: losing }), T).tone).toBe('good');
  const avg = goal({ type: 'steps', target: 8000, start: null });
  expect(reachedOn(avg, log({ steps: [1, 2, 3, 4, 5].map(d => rec({ day: addDays(T, -d), steps: 9000, source: 'manual' as const })) }), T)).toBe(T);
  expect(reachedOn(avg, log({ steps: [1, 2].map(d => rec({ day: addDays(T, -d), steps: 9000, source: 'manual' as const })) }), T)).toBe(null);
});

describe('calories and forecasts', () => {
  const me = { cm: 180, born: +T.slice(0, 4) - 30, sex: 'male' as const, life: 'light' as const };
  const burn = (n: number, total = 2400, active = 600) => rec({ day: addDays(T, -n), total, resting: 1800, active, source: 'garmin' as const });
  const weigh = (n: number, kg: number) => rec({ day: addDays(T, -n), kg, source: 'manual' as const });
  const facts = (x: Partial<Facts>): Facts => ({ profile: me, burns: [], workouts: [], foods: [], weights: [weigh(1, 80)], ahead: [], goal: null, ...x });
  const goal = (target: number, by: string | null = null): Goal => ({ title: '', type: 'weight', target, start: 80, startDay: T, by, doneDay: null });
  const run = (n: number, km: number, kcal: number) => rec({ ...blankWorkout(addDays(T, -n)), km, minutes: km * 6, kcal });
  it('works out resting calories, and uses the watch once it has five days', () => {
    expect(resting(me, 80, T)).toBe(800 + 1125 - 150 + 5);
    expect(usual(facts({}), T)).toMatchObject({ from: 'sums', base: 1780 * 1.4 });
    expect(usual(facts({ profile: null }), T)).toBe(null);
    const days = [1, 2, 3, 4, 5].map(n => burn(n));
    expect(usual(facts({ burns: days }), T)).toMatchObject({ from: 'watch', base: 2400, days: 5 });
    // A day with the watch off, and a day with a run in it, do not change what an ordinary day is.
    const u = usual(facts({ burns: [...days, burn(6, 1800, 0), burn(7, 2900, 1100)], workouts: [run(7, 7, 550)] }), T)!;
    expect([u.days, u.base]).toEqual([6, 2400]);
  });
  it('expects more on a day with a run planned, from past runs, and never less than already burnt', () => {
    const f = facts({ burns: [1, 2, 3, 4, 5].map(n => burn(n)), workouts: [run(3, 5, 400), run(9, 10, 800)], ahead: [{ ...blankSession(T), km: 5 }] });
    const b = burnFor(f, T, T)!;
    expect(b.planned).toBeCloseTo(400 - (30 * 1780) / 1440, 0);
    expect(b.total).toBeCloseTo(b.base + b.planned, 5);
    expect(burnFor({ ...f, burns: [...f.burns, burn(0, 3500, 1700)] }, T, T)!.total).toBe(3500);
    expect(burnFor(f, addDays(T, -1), T)).toMatchObject({ total: 2400, real: true });
  });
  it('sets what to eat from the weight goal, safely', () => {
    const burns = [1, 2, 3, 4, 5].map(n => burn(n));
    expect(needFor(facts({ burns }), T, T)!.kcal).toBe(2400);
    expect(needFor(facts({ burns, goal: goal(76) }), T, T)).toMatchObject({ kcal: 1850, floored: false, weekly: -0.5 });
    // Ten kilos in three weeks is not on offer, and nobody is told to eat less than they burn lying down.
    expect(needFor(facts({ burns, goal: goal(70, addDays(T, 21)) }), T, T)).toMatchObject({ kcal: 1780, floored: true, weekly: -1 });
    expect(weeklyAim(facts({ weights: [weigh(1, 59)], goal: goal(55) }), T)).toBe(0);
  });
  it('forecasts from weigh-ins, from food, and from keeping to the target', () => {
    const down = [0, 7, 14, 21, 28].map(n => weigh(n, 80 + n * 0.07));
    const [a] = forecasts(facts({ weights: down }), T, 12);
    expect([a.basis, a.weekly]).toEqual(['scales', expect.closeTo(-0.49, 2)]);
    expect(a.points.at(-1)!.value).toBeGreaterThan(a.points[0].value - 0.49 * 12); // it slows down
    const foods = [1, 2, 3, 4, 5, 6].map(n => rec({ day: addDays(T, -n), meal: 'Lunch' as const, name: 'x', kcal: 1900, protein: null, carbs: null, fat: null }));
    const all = forecasts(facts({ foods, burns: [1, 2, 3, 4, 5, 6].map(n => burn(n)), goal: goal(78) }), T, 12);
    expect(all.map(x => x.basis)).toEqual(['food', 'target']);
    expect(all[0].weekly).toBeCloseTo((-500 * 7) / 7700, 2);
    expect(all[1].points.at(-1)!.value).toBe(78);
    expect(meets(all[1].points, 78)).toBe(addDays(T, 28));
    expect(forecasts(facts({}), T)).toEqual([]);
  });
});

describe('a route', () => {
  it('reads back what the server wrote', () => {
    const p: [number, number][] = [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453], [-33.9, 151.2]];
    expect(decodeLine(encodeLine(p))).toEqual(p);
  });
  it('works out pace along the way and time in each heart rate zone', () => {
    const t = [0, 10, 20, 30, 40, 50, 60, 70, 80], d = [0, 30, 60, 90, 120, 120, 120, 120, 120];
    const p = paceAlong(t, d);
    expect(p[1]).toBeCloseTo(333, 0);
    expect(p[7]).toBe(null);
    expect(inZones([0, 10, 30, 60], [90, 110, 150, 185], 200)).toEqual([10, 0, 20, 0, 30]);
  });
});

describe('changing a plan under way', () => {
  const a = ask({ start: '2027-02-22', end: '2027-05-30', raceKm: 10 });
  it('knows what needs rebuilding', () => {
    expect(changeOf(a, { ...a, weekdays: [3, 1, 6] })).toBe('none');
    expect(changeOf(a, { ...a, weekdays: [0, 3, 6] })).toBe('move');
    expect(changeOf(a, { ...a, weekdays: [1, 3] })).toBe('rebuild');
    expect(changeOf(a, { ...a, end: null })).toBe('rebuild');
  });
  it('moves sessions to the new days of the same week, never into the past, and leaves the event alone', () => {
    const l = [sess({ day: '2027-03-11' }), sess({ day: '2027-03-16' }), sess({ day: '2027-03-18', effort: 'race' }), sess({ day: '2027-03-19' })];
    // T is a Wednesday. Thursday to Monday would be in the past this week.
    expect(moveDays(l, [1, 3], [0, 0 + 2], T)).toEqual([{ id: l[0].id, data: { day: '2027-03-10' } }, { id: l[1].id, data: { day: '2027-03-15' } }]);
    expect(moveDays([sess({ day: '2027-03-11' })], [3], [0], T)).toEqual([]);
  });
  it('works out the rest again from today, keeping week numbers and days already done', () => {
    const r = restOf({ ...a, end: '2027-04-25' }, learn([], T), a.start, ['2027-03-11'], T);
    expect(r.sessions.every(s => s.day >= T && s.day <= '2027-04-25' && s.day !== '2027-03-11')).toBe(true);
    expect(r.sessions[0]).toMatchObject({ day: '2027-03-14', week: 3 });
    expect(r.sessions.at(-1)).toMatchObject({ day: '2027-04-25', effort: 'race' });
  });
  it('counts only what is still to come', () => {
    const l = [sess({ day: '2027-03-09' }), sess({ day: T, done: true }), sess({ day: T, skipped: true }), sess({ day: '2027-03-12' })];
    expect(toCome(l, new Map(), T)).toEqual([l[3]]);
  });
});

describe('night shifts', () => {
  const night = (day: string, more = {}) => ({ title: 'Night shift', day, endDay: addDays(day, 1), time: '19:00', endTime: '07:00', ...more });
  const off: Off = offFrom([night('2027-03-11'), night('2027-03-12')]); // Thursday and Friday
  it('tells nights from other shifts', () => {
    expect(isNight(night(T, { title: 'Work' }))).toBe(true);
    expect(isNight({ title: 'Work', day: T, time: '00:00', endTime: '08:00' })).toBe(true);
    expect(isNight(night(T, { title: 'Late shift', time: '14:00', endTime: '00:30' }))).toBe(false);
    expect(isNight({ title: 'Early shift', day: T, time: '06:00', endTime: '14:00' })).toBe(false);
    expect(isNight(night(T, { title: 'On call', time: '09:00', endTime: '09:00' }))).toBe(false);
  });
  it('keeps a run of nights and the day it finishes free', () => {
    expect([...off]).toEqual([['2027-03-11', 'night'], ['2027-03-12', 'night'], ['2027-03-13', 'rest']]);
    expect([...offFrom([{ title: 'Nights', day: '2027-03-11', endDay: '2027-03-12' }])]).toEqual([...off]);
    expect([...offFrom([{ title: 'Work', day: T, time: '00:00', endTime: '08:00' }])]).toEqual([[T, 'rest']]);
  });
  it('reads shifts from the calendar, repeats included', () => {
    addRun({ name: 'Night shift', first: '2027-03-01', start: '20:00', end: '08:00', days: 2, every: 8 });
    addRun({ name: 'Day shift', first: '2027-03-05', start: '08:00', end: '20:00', days: 2, every: 8 });
    expect([...offDays(T, '2027-03-16').keys()].filter(d => d >= T).sort()).toEqual(['2027-03-10', '2027-03-11']);
  });
  it('moves to the nearest free day of the week, and drops the easy run before the long one', () => {
    expect(keepOff([sess({ day: '2027-03-11', effort: 'hard' }).data], off, [T], T)).toEqual(['2027-03-14']);
    expect(keepOff([sess({ day: '2027-03-13', effort: 'long' }), sess({ day: '2027-03-14', effort: 'easy' })].map(s => s.data), off, [T], T)).toEqual(['2027-03-14', null]);
    expect(keepOff([sess({ day: '2027-03-12' }).data], off, [T, '2027-03-14'], T)).toEqual([null]);
  });
  it('builds a plan around a shift pattern', () => {
    const all = offFrom(Array.from({ length: 12 }, (_, i) => night(addDays('2027-03-08', i * 8))));
    const b = clearOf(buildPlan(ask({ end: '2027-05-16', raceKm: 10 }), learn([], T)), all, [], '2027-03-08');
    expect(b.sessions.filter(s => all.has(s.day) && s.effort !== 'race')).toEqual([]);
    expect(new Set(b.sessions.map(s => s.day)).size).toBe(b.sessions.length);
    expect(b.notes.join()).toMatch(/Keeps your night shifts/);
  });
  it('offers to move sessions when shifts turn up later, once', () => {
    const plan = rec<Plan>({ name: 'P', aim: 'run', start: T, end: '2027-04-10', raceKm: null, fixedEnd: false, weekdays: [3], time: null, onCalendar: false, remind: false, notes: [] }, 'p');
    const l = [sess({ day: '2027-03-11', title: 'Easy run' })], tips = (p: Rec<Plan>) => tipsFor(p, l, new Map(), [], [], T, off);
    expect(tips(plan)).toMatchObject([{ title: 'Move Easy run clear of your night shift?', why: 'It would go from Thu 11 to Wed 10.', changes: [{ id: l[0].id, data: { day: T } }] }]);
    expect(tips({ ...plan, data: { ...plan.data, aside: [tips(plan)[0].key] } })).toEqual([]);
  });
});
