/** Made-up data to try the page with. Every id starts with EXAMPLE, so the home page and this page can remove it all in one tap. */
import { addDays, daysBetween, today } from '../../core/dates';
import { allRecords, newId, purge } from '../../core/store';
import { EXAMPLE, putMany, type Food, type Goal, type Plan, type Session, type Sleep, type Steps, type Weight, type Workout } from './data';
import { buildPlan, learn } from './plan';

const many = <T>(kind: string, list: T[]) => { const items = list.map(data => ({ id: `${EXAMPLE}${newId()}`, data })); putMany(kind, items); return items; };
/** Repeatable wobble between -1 and 1. */
const wob = (n: number) => Math.sin(n * 12.9898) * Math.cos(n * 4.1414);
export const exampleRecords = () => allRecords().filter(r => r.id.startsWith(EXAMPLE) && r.kind.startsWith('fit-') && !r.purged);
export const removeExamples = () => purge(...exampleRecords().map(r => r.id));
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
