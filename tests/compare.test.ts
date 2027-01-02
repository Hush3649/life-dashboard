import { describe, expect, it } from 'vitest';
import type { Rec } from '../src/core/store';
import { addDays } from '../src/core/dates';
import { against, beats, blocks, changeIn, liftsAgainst, measures, sentence, similar, standouts, type Air, type All, type Around } from '../src/pages/fitness/compare';
import { readHours } from '../src/pages/fitness/air';
import { besideDays, tipsFor } from '../src/pages/fitness/plan';
import type { Plan, Session, Track, Workout } from '../src/pages/fitness/data';

const T = '2027-03-10'; // a Wednesday
let n = 0;
const rec = <D,>(data: D, id = `r${++n}`): Rec<D> => ({ id, kind: '', data, createdAt: n, updatedAt: n, deletedAt: null });
const work = (x: Partial<Workout>) => rec<Workout>({ title: 'Run', sport: 'run', day: T, time: '09:30', minutes: null, km: null, kcal: null, hr: null, notes: '', exercises: [], source: 'manual', ...x });
const run = (day: string, km: number, perKm: number, hr: number | null = 150) => work({ day, km, minutes: (km * perKm) / 60, hr });
const lift = (day: string, kg: number, reps = 5) => work({ day, sport: 'strength', title: 'Gym', exercises: [{ name: 'Squat', sets: [{ kg, reps }] }] });
const track = (secs: number[], line = 'x'): Track => ({ line, t: [0], d: null, alt: null, hr: null, best: {}, moving: 0, up: 20, down: 20, hrMax: null, cadence: 160, splits: secs.map(s => ({ km: 1, secs: s, up: 0, hr: 150 })) }) as Track;
const around = (list: Rec<Workout>[], more: Partial<Around> = {}): Around => ({ workouts: list, sleeps: [], weights: [], track: () => null, air: () => null, ...more });

describe('one run against others', () => {
  const old = [run('2027-02-01', 5, 380), run('2027-02-08', 5.2, 380), run('2027-02-15', 10, 400), run('2027-04-01', 5, 300)], mine = run('2027-03-01', 5, 350);
  it('takes only earlier runs of about the same length', () => {
    expect(similar(mine, around([...old, mine])).map(r => r.id)).toEqual([old[1].id, old[0].id]);
    expect(against(run('2027-01-01', 5, 350), around(old))).toBe(null);
  });
  it('prefers the same ground when there are two, and says so when there are not', () => {
    const a = run('2027-02-20', 5, 360), list = [...old, a], out = new Set([a.id, mine.id]);
    const around1 = around(list, { track: w => track([350, 350, 350], out.has(w.id) ? 'x' : '') });
    expect(similar(mine, around1)).toHaveLength(3);
    const indoor = around(old, { track: w => track([350, 350, 350], w.id === mine.id ? 'x' : '') });
    expect(against(mine, indoor)!.clues.map(c => c.text).join()).toMatch(/outdoors/);
  });
  it('gives the pace, the heartbeats and the splits side by side', () => {
    const a = against(mine, around(old, { track: w => track(w.id === mine.id ? [340, 350, 360] : [380, 380, 380]) }))!;
    expect(Math.round(a.by)).toBe(30);
    expect(beats(mine.data)).toBe(875);
    expect(a.rows.map(r => [r.name, r.good])).toEqual([['Pace', true], ['Heart rate', null], ['Heartbeats a km', true], ['Steps a minute', null], ['Climb, roughly', null]]);
    expect(a.splits.map(s => [s.km, s.now, s.then])).toEqual([[1, 340, 380], [2, 350, 380], [3, 360, 380]]);
  });
  it('finds what was different, and which way each would push', () => {
    const sleep = (day: string, minutes: number) => rec({ day, minutes, bed: null, wake: null, quality: null, notes: '', source: 'manual' as const });
    const air = (w: Rec<Workout>): Air => (w.id === mine.id ? { temp: 10, wind: 20, rain: 2 } : { temp: 24, wind: 5, rain: 0 });
    const a = against(mine, around([...old, run('2027-02-25', 9, 400)], {
      sleeps: [sleep('2027-03-01', 480), sleep('2027-02-01', 360), sleep('2027-02-08', 380)], air,
      weights: [rec({ day: '2027-03-01', kg: 79, source: 'manual' as const }), rec({ day: '2027-02-01', kg: 82, source: 'manual' as const })],
    }))!;
    const say = (push: string) => a.clues.filter(c => c.push === push).map(c => c.text).join(' ');
    expect(say('quicker')).toMatch(/slept 8h.*29 km in the four weeks.*lighter.*10°C, against 24°C/);
    expect(say('slower')).toBe('The wind was 20 mph, against 5 mph. It was raining.');
  });
  it('says nothing about what was not logged', () => { expect(against(mine, around(old.slice(0, 2)))!.clues.every(c => /four weeks|first workout/.test(c.text))).toBe(true); });
  it('reads the weather by the hour, gaps and all', () => {
    expect(readHours({ hourly: { time: ['a', 'b'], temperature_2m: [3, null], wind_speed_10m: [9, 9], precipitation: [0.2, 0] } })).toEqual([{ temp: 3, wind: 9, rain: 0.2 }, null]);
    expect(() => readHours({ error: true })).toThrow();
  });
  it('sets each lift against the last time and the best before', () => {
    const now = lift(T, 100, 1), l = [lift('2027-03-01', 90, 1), lift('2027-02-01', 95, 1), now, lift('2027-04-01', 200, 1)];
    expect(liftsAgainst(now, l)).toEqual([{ name: 'Squat', now: 100, last: 90, lastDay: '2027-03-01', best: 95 }]);
  });
});

describe('a month against another', () => {
  const all = (x: Partial<All>): All => ({ workouts: [], steps: [], sleeps: [], weights: [], burns: [], foods: [], aimKg: null, ...x });
  const walked = (from: number, days: number, each: number) => Array.from({ length: days }, (_, i) => rec({ day: addDays(T, -from - i), steps: each, source: 'manual' as const }));
  const pick = (a: All, id: string) => measures(a, T).find(m => m.id === id)!;
  it('says better, worse or the same', () => {
    const m = pick(all({ steps: [...walked(1, 20, 9000), ...walked(30, 20, 7000), ...walked(366, 20, 8900)] }), 'steps');
    expect(sentence(changeIn(m, T, 'month'), 'month')).toBe('Better than the four weeks before: 9,000 a day, against 7,000 a day.');
    expect(changeIn(m, T, 'year').verdict).toBe('same');
    expect(sentence(changeIn(m, T, 'quarter'), 'quarter')).toBe('Too little was logged three months ago to compare.');
  });
  it('needs a week of days on each side', () => { expect(changeIn(pick(all({ steps: [...walked(1, 20, 9000), ...walked(30, 6, 7000)] }), 'steps'), T, 'month').verdict).toBe('unknown'); });
  it('knows a slower pace is worse, and a quiet month is a real nought', () => {
    const a = all({ workouts: [run('2027-03-01', 5, 400), run('2027-03-05', 5, 400), run('2027-02-01', 5, 350), run('2027-02-05', 5, 350)] });
    expect(changeIn(pick(a, 'pace'), T, 'month').verdict).toBe('worse');
    const b = all({ workouts: [run('2027-02-01', 5, 350), run('2027-02-05', 5, 350), run('2026-12-01', 5, 350)] });
    expect(changeIn(pick(b, 'km'), T, 'month')).toMatchObject({ now: 0, then: 2.5, verdict: 'worse' });
  });
  it('judges weight only by the goal', () => {
    const w = (d: number, kg: number) => rec({ day: addDays(T, -d), kg, source: 'manual' as const }), weights = [w(1, 80), w(8, 80), w(30, 82), w(37, 82)];
    expect(changeIn(pick(all({ weights }), 'weight'), T, 'month').verdict).toBe('down');
    expect(changeIn(pick(all({ weights, aimKg: 76 }), 'weight'), T, 'month').verdict).toBe('better');
    expect(changeIn(pick(all({ weights, aimKg: 88 }), 'weight'), T, 'month').verdict).toBe('worse');
  });
  it('leaves out what was never logged, and puts the biggest change first', () => {
    const a = all({ steps: [...walked(1, 20, 9000), ...walked(30, 20, 7000)], workouts: [lift('2027-03-01', 103), lift('2027-02-02', 100), lift('2027-01-02', 100)] });
    const l = measures(a, T).map(m => changeIn(m, T, 'month'));
    expect(l.map(c => c.m.id)).not.toContain('sleep');
    expect(standouts(l, 2)[0].m.id).toBe('steps');
    expect(blocks(pick(a, 'steps'), T).map(p => p.value)).toEqual([7000, 9000]);
  });
});

describe('plans that adjust', () => {
  const sess = (x: Partial<Session>) => rec<Session>({ plan: 'p', week: 1, day: T, time: null, title: 'Easy run', sport: 'run', effort: 'easy', note: '', km: 5, minutes: null, exercises: [], done: false, skipped: false, ...x });
  const plan = rec<Plan>({ name: 'P', aim: 'run', start: '2027-03-01', end: '2027-06-10', raceKm: 21, fixedEnd: true, weekdays: [0, 2, 5], time: null, onCalendar: false, remind: false, notes: [] }, 'p');
  it('keeps strength off running days and the day before a hard or long run', () => {
    expect(besideDays([0, 2, 5], [sess({ day: '2027-03-10', effort: 'hard' }).data, sess({ day: '2027-03-13', effort: 'long' }).data])).toEqual([3, 6]);
    expect(besideDays([0, 1, 2, 3, 4, 5, 6], [])).toEqual([]);
  });
  it('adds a little after a week that went past the plan, once', () => {
    const was = [sess({ day: '2027-03-01' }), sess({ day: '2027-03-03' })], now = [sess({ day: '2027-03-11' }), sess({ day: '2027-03-13', effort: 'long', km: 6 })], did = was.map(s => run(s.data.day, 6, 400));
    const ask = (p = plan, list = did) => tipsFor(p, [...was, ...now], new Map(was.map((s, i) => [s.id, list[i]])), list, [], T);
    expect(ask()).toMatchObject([{ title: 'Add a little this week?', changes: [{ id: now[0].id, data: { km: 6 } }] }]);
    expect(ask({ ...plan, data: { ...plan.data, reviewed: '2027-03-08' } })).toEqual([]);
    expect(ask(plan, was.map(s => run(s.data.day, 5, 400)))).toEqual([]);
  });
  it('asks for slower easy runs when the heart says they are not easy', () => {
    const done = sess({ day: '2027-03-08' }), next = sess({ day: '2027-03-11' }), ask = (hr: number) => tipsFor(plan, [done, next], new Map([[done.id, run('2027-03-08', 5, 360, hr)]]), [], [], T, new Map(), 185);
    expect(ask(165)).toMatchObject([{ title: 'Slow your easy runs down?', changes: [{ id: next.id, data: { note: expect.stringMatching(/^Around 6:29 to 6:54/) } }] }]);
    expect(ask(140)).toEqual([]);
  });
});
