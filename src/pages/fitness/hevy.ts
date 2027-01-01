/** Reads the workouts.csv that Hevy makes under Settings > Export & Import Data. One row is one set. */
import { getRec } from '../../core/store';
import { isDay, toDay, type Day } from '../../core/dates';
import { putMany, type Exercise, type Workout } from './data';

export const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(x => x !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some(x => x !== '')) rows.push(row);
  return rows;
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** "28 Mar 2025, 17:29", "Mar 28, 2025, 5:29 PM" or "2025-03-28 17:29:00". Read as written, with no time zone shift. */
export const parseWhen = (s: string): { day: Day; time: string; at: number } | null => {
  const clock = s.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]m)?/i);
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const dmy = s.match(/^(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})/i);
  const mdy = s.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/i);
  const [y, m, d] = iso ? [+iso[1], +iso[2], +iso[3]] : dmy ? [+dmy[3], MONTHS.indexOf(dmy[2].toLowerCase()) + 1, +dmy[1]] : mdy ? [+mdy[3], MONTHS.indexOf(mdy[1].toLowerCase()) + 1, +mdy[2]] : [0, 0, 0];
  if (!y || !m || !clock) return null;
  const h = (+clock[1] % (clock[3] ? 12 : 24)) + (clock[3]?.toLowerCase() === 'pm' ? 12 : 0);
  const at = new Date(y, m - 1, d, h, +clock[2]);
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = `${y}-${pad(m)}-${pad(d)}`;
  return isDay(day) && toDay(at) === day ? { day, time: `${pad(h)}:${clock[2]}`, at: at.getTime() } : null;
};

const CARDIO: [RegExp, Workout['sport']][] = [[/\b(run|running|treadmill)\b/i, 'run'], [/\b(walk|walking|hiking)\b/i, 'walk'], [/\b(cycling|bike|spinning)\b/i, 'cycle'], [/\bswim/i, 'swim']];
const guessSport = (ex: Exercise[]): Workout['sport'] => {
  const kinds = ex.map(e => CARDIO.find(c => c[0].test(e.name))?.[1]);
  return kinds.length && kinds.every(k => k && k === kinds[0]) ? kinds[0]! : 'strength';
};

export interface Found { items: { id: string; data: Workout }[]; badRows: number }
export const parseHevy = (text: string): Found => {
  const [head = [], ...rows] = parseCsv(text);
  const col = new Map(head.map((h, i) => [h.trim().toLowerCase(), i]));
  if (!['start_time', 'exercise_title'].every(c => col.has(c))) throw new Error('This is not a Hevy workout export. In Hevy, choose the workouts file under Export & Import Data.');
  const num = (r: string[], c: string) => { const v = (r[col.get(c) ?? -1] ?? '').trim(); return v !== '' && Number.isFinite(+v) ? +v : null; };
  const str = (r: string[], c: string) => (r[col.get(c) ?? -1] ?? '').trim();
  const found = new Map<string, { data: Workout; last: string }>();
  let badRows = 0;
  for (const r of rows) {
    const start = parseWhen(str(r, 'start_time')), name = str(r, 'exercise_title');
    if (!start || !name) { badRows++; continue; }
    const title = str(r, 'title') || 'Workout';
    const id = `hevy:${start.day}T${start.time}:${title.toLowerCase()}`;
    let w = found.get(id);
    if (!w) {
      const end = parseWhen(str(r, 'end_time'));
      const mins = end ? Math.round((end.at - start.at) / 60000) : 0;
      found.set(id, (w = { last: '', data: { title, sport: 'strength', day: start.day, time: start.time, minutes: mins > 0 && mins < 1440 ? mins : null, km: null, kcal: null, hr: null, notes: str(r, 'description'), exercises: [], source: 'hevy' } }));
    }
    // The same exercise can come back later in a workout; only neighbouring rows belong together.
    if (w.last !== name || (num(r, 'set_index') === 0 && w.data.exercises.at(-1)!.sets.length > 0)) w.data.exercises.push({ name, sets: [] });
    w.last = name;
    const lbs = num(r, 'weight_lbs'), miles = num(r, 'distance_miles');
    const round = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);
    w.data.exercises.at(-1)!.sets.push({
      kg: round(num(r, 'weight_kg') ?? (lbs === null ? null : lbs * 0.45359237)), reps: num(r, 'reps'),
      km: round(num(r, 'distance_km') ?? (miles === null ? null : miles * 1.609344)), secs: num(r, 'duration_seconds'),
      ...(/warm/i.test(str(r, 'set_type')) ? { warmup: true } : {}),
    });
  }
  return {
    badRows,
    items: [...found].map(([id, { data }]) => {
      const sport = guessSport(data.exercises);
      const km = data.exercises.flatMap(e => e.sets).reduce((t, s) => t + (s.km ?? 0), 0);
      return { id, data: { ...data, sport, km: sport !== 'strength' && km ? Math.round(km * 100) / 100 : null } };
    }),
  };
};

export type Status = 'new' | 'same' | 'changed' | 'deleted';
/** Importing again only adds what is missing. A workout deleted here stays deleted. */
export const statusOf = (i: Found['items'][number]): Status => {
  const old = getRec(i.id);
  if (!old) return 'new';
  if (old.deletedAt || old.purged) return 'deleted';
  return JSON.stringify(old.data.exercises) === JSON.stringify(i.data.exercises) ? 'same' : 'changed';
};
export const importHevy = (f: Found) => {
  const fresh = f.items.filter(i => statusOf(i) === 'new');
  // What was added here by hand, such as notes or calories, is kept.
  const changed = f.items.filter(i => statusOf(i) === 'changed').map(i => ({ id: i.id, data: { ...getRec(i.id)!.data, exercises: i.data.exercises } as Workout }));
  putMany('fit-workout', [...fresh, ...changed]);
  return { added: fresh.length, updated: changed.length };
};
