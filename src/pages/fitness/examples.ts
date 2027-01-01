/** Made-up data to try the page with. Every id starts with EXAMPLE, so the home page and this page can remove it all in one tap. */
import { encodeLine } from '../../../supabase/functions/links/fit';
import { addDays, daysBetween, today } from '../../core/dates';
import { allRecords, newId, purge } from '../../core/store';
import { EXAMPLE, putMany, type Burn, type Food, type Goal, type Plan, type Session, type Sleep, type Steps, type Track, type Weight, type Workout } from './data';
import { buildPlan, learn } from './plan';

const many = <T>(kind: string, list: T[]) => { const items = list.map(data => ({ id: `${EXAMPLE}${newId()}`, data })); putMany(kind, items); return items; };
/** Repeatable wobble between -1 and 1. */
const wob = (n: number) => Math.sin(n * 12.9898) * Math.cos(n * 4.1414);
export const exampleRecords = () => allRecords().filter(r => (r.id.startsWith(EXAMPLE) || r.id.startsWith(`track:${EXAMPLE}`)) && r.kind.startsWith('fit-') && !r.purged);
export const removeExamples = () => purge(...exampleRecords().map(r => r.id));
/** A made-up loop of Hyde Park, London. */
const exampleTrack = (km: number, secs: number): Track => {
  const N = 240, i = Array.from({ length: N + 1 }, (_, k) => k), turn = (k: number) => (k / N) * 2 * Math.PI * Math.max(1, Math.round(km / 4.2));
  const shape = i.map((k): [number, number] => { const a = turn(k), r = 1 + 0.16 * Math.sin(3 * a) + 0.03 * wob(k % 17); return [51.5078 + 0.0034 * r * Math.sin(a), -0.1672 + 0.0098 * r * Math.cos(a)]; });
  let t = 0;
  const step = i.map(k => (k ? 1 + 0.09 * Math.sin(k / 23) + 0.05 * wob(k) : 0)), all = step.reduce((a, b) => a + b, 0), times = step.map(x => Math.round((t += (x / all) * secs)));
  const hr = i.map(k => Math.round(112 + 42 * (1 - Math.exp(-k / 14)) + 7 * Math.sin(k / 19) + 2 * wob(k + 2))), alt = i.map(k => Math.round((18 + 7 * Math.sin(turn(k)) + 0.4 * wob(k)) * 10) / 10);
  const at = (m: number) => times[Math.min(N, Math.round((m / (km * 1000)) * N))];
  return {
    line: encodeLine(shape), t: times, d: i.map(k => Math.round((k / N) * km * 1000)), alt, hr, moving: Math.round(secs), up: 24, down: 24, hrMax: Math.max(...hr), cadence: 164,
    splits: Array.from({ length: Math.ceil(km - 0.1) }, (_, n) => { const to = Math.min(km, n + 1); return { km: Math.round((to - n) * 1000) / 1000, secs: at(to * 1000) - at(n * 1000), up: Math.round(4 * wob(n + 4)), hr: 148 + n * 2 }; }),
    best: Object.fromEntries([400, 1000, 1609, 5000].filter(m => m <= km * 1000).map(m => [m, Math.round((secs / km) * (m / 1000) * (m < 2000 ? 0.94 : 0.99))])),
  };
};
export const addExamples = () => {
  const t = today.peek();
  const back = (n: number) => addDays(t, -n);
  const range = (n: number) => Array.from({ length: n }, (_, i) => n - 1 - i);
  many<Weight>('fit-weight', range(70).filter(n => n % 3 !== 1).map(n => ({ day: back(n), kg: Math.round((81 + n * 0.045 + wob(n) * 0.6) * 10) / 10, source: 'manual' })));
  many<Steps>('fit-steps', range(30).map(n => ({ day: back(n), steps: Math.round((n ? 8200 : 5100) + wob(n + 3) * (n ? 3400 : 0)), source: 'manual' })));
  many<Sleep>('fit-sleep', range(21).map(n => { const m = Math.round(435 + wob(n + 9) * 75); return { day: back(n), bed: null, wake: null, minutes: m, quality: m > 470 ? 5 : m > 430 ? 4 : m > 395 ? 3 : 2, notes: '', source: 'manual' }; }));
  const base = { time: '18:00', kcal: null, hr: null, notes: '', source: 'manual' as const };
  const ex = (name: string, kg: number, reps: number[]) => ({ name, sets: reps.map(r => ({ kg, reps: r })) });
  const list: Workout[] = range(56).flatMap((n): Workout[] => {
    const up = (55 - n) / 7, dow = (daysBetween('2024-01-01', back(n)) % 7 + 7) % 7;
    if (dow === 1 || dow === 5) { const km = Math.round((3.5 + up * 0.35 + (dow === 5 ? 1.6 : 0)) * 10) / 10; return [{ ...base, title: dow === 5 ? 'Long run' : 'Easy run', sport: 'run', day: back(n), km, minutes: km * (6.3 - up * 0.05), kcal: Math.round(km * 72), hr: 148, exercises: [] }]; }
    if (dow === 3) { const k = Math.floor(up / 2) * 2.5; return [{ ...base, title: 'Full body', sport: 'strength', day: back(n), km: null, minutes: 52, kcal: 290, exercises: [ex('Squat (Barbell)', 70 + k, [8, 8, 7]), ex('Bench Press (Barbell)', 55 + k, [8, 7, 6]), ex('Bent Over Row (Barbell)', 50 + k, [10, 10, 9])] }]; }
    return [];
  });
  const saved = many('fit-workout', list);
  many<Burn>('fit-burn', range(30).map(n => { const extra = list.filter(w => w.day === back(n)).reduce((k, w) => k + (w.kcal ?? 0), 0), active = Math.round((n ? 520 : 210) + wob(n + 5) * 160 + extra); return { day: back(n), resting: n ? 1750 : 1020, active, total: (n ? 1750 : 1020) + active, source: 'garmin' }; }));
  const runs = saved.filter(w => w.data.sport === 'run').slice(-4);
  putMany('fit-track', runs.map(r => ({ id: `track:${r.id}`, data: exampleTrack(r.data.km!, r.data.minutes! * 60) })));
  many<Food>('fit-food', range(7).flatMap(n => [
    { day: back(n), meal: 'Breakfast' as const, name: 'Porridge and banana', kcal: 380, protein: 12, carbs: 68, fat: 7 },
    { day: back(n), meal: 'Lunch' as const, name: n % 2 ? 'Chicken wrap' : 'Lentil soup and bread', kcal: n % 2 ? 540 : 430, protein: n % 2 ? 36 : 21, carbs: 52, fat: 14 },
    ...(n ? [{ day: back(n), meal: 'Dinner' as const, name: n % 3 ? 'Salmon, rice and greens' : 'Veg curry', kcal: n % 3 ? 680 : 720, protein: n % 3 ? 42 : 24, carbs: 74, fat: 24 }, { day: back(n), meal: 'Snacks' as const, name: 'Yoghurt and nuts', kcal: 260, protein: 15, carbs: 18, fat: 14 }] : []),
  ]));
  many<Goal>('fit-goal', [
    { title: 'Weigh 78 kg', type: 'weight', target: 78, start: 84, startDay: back(69), by: null, doneDay: null },
    { title: 'Run 10 km', type: 'distance', target: 10, start: 3.5, startDay: back(55), by: addDays(t, 60), doneDay: null },
  ]);
  const start = back(10);
  const recs = saved.map(s => ({ ...s, kind: 'fit-workout', createdAt: 0, updatedAt: 0, deletedAt: null }));
  const built = buildPlan({ name: 'First 10K', aim: 'mixed', start, end: null, weekdays: [1, 3, 5], time: '18:00', raceKm: 10, equipment: 'gym' }, learn(recs, start));
  const [plan] = many<Plan>('fit-plan', [{ name: 'First 10K', aim: 'mixed', start, end: built.end, raceKm: 10, fixedEnd: false, weekdays: [1, 3, 5], time: '18:00', onCalendar: true, remind: true, notes: built.notes }]);
  many<Session>('fit-session', built.sessions.map(s => ({ ...s, plan: plan.id })));
};
