import { linkOn } from '../connections/data';
import { useState } from 'preact/hooks';
import { emit } from '../../core/bus';
import { addDays, daysBetween, fmtFull, fmtShort, relative, today, type Day } from '../../core/dates';
import { Icon } from '../../core/icons';
import { newId, patchMany, purge, type Rec } from '../../core/store';
import { attempt, Dialog, Field, Segmented, toast, toastDeleted, Toggle } from '../../core/ui';
import {
  autoKcal, exerciseNames, fmtMins, fmtNum, fmtSecs, foods, goals, knownFoods, logSleep, logSteps, logWeight, MEALS, minutesBetween, onDay, parseTime, plans, putMany, sessions, setTarget, sleeps, SPORTS, steps, target, weights, workouts,
  type Aim, type Exercise, type Food, type Goal, type GoalType, type Meal, type Plan, type PlannedExercise, type Session, type Sport, type Targets, type Workout,
} from './data';
import { importHevy, parseHevy, statusOf, type Found } from './hevy';
import { currentValue, outlook } from './goals';
import { log, matches, noticeTicks } from './live';
import { offDays } from './nights';
import { buildPlan, changeOf, clearOf, DOW, keepOff, learn, moveDays, restOf, suggestDays, toCome, type Ask, type Equipment } from './plan';

type Close = { close: () => void };
const num = (s: string): number | null => (s.trim() && Number.isFinite(+s) ? +s : null);
const str = (n: number | null | undefined) => (n == null ? '' : String(n));
const Foot = ({ close, yes = 'Save', remove }: { close: () => void; yes?: string; remove?: () => void }) => (
  <footer>{remove && <button type="button" class="btn danger" onClick={remove}>Delete</button>}<button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">{yes}</button></footer>
);
const Num = ({ label, value, set, hint, ...x }: { label: string; value: string; set: (s: string) => void; hint?: string; min?: number; max?: number; step?: number | 'any'; required?: boolean; autofocus?: boolean }) => (
  <Field label={label} hint={hint}><input type="number" inputMode="decimal" step="any" {...x} value={value} onInput={e => set(e.currentTarget.value)} /></Field>
);
const SportField = ({ value, set }: { value: Sport; set: (s: Sport) => void }) => (
  <Field label="Type"><select value={value} onChange={e => set(e.currentTarget.value as Sport)}>{Object.entries(SPORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
);

/* ---------- Workout ---------- */
export const blankWorkout = (day: Day): Workout => ({ title: '', sport: 'run', day, time: null, minutes: null, km: null, kcal: null, hr: null, notes: '', exercises: [], source: 'manual' });
interface Draft { kg: string; reps: string; warmup?: boolean; km?: number | null; secs?: number | null }
export const WorkoutForm = ({ rec, start, close }: { rec?: Rec<Workout>; start: Workout } & Close) => {
  const [d, setD] = useState(start);
  const [time, setTime] = useState(start.minutes ? fmtSecs(start.minutes * 60) : '');
  const [n, setN] = useState({ km: str(start.km), kcal: str(start.kcal), hr: str(start.hr) });
  const [ex, setEx] = useState<{ id: string; name: string; sets: Draft[] }[]>(start.exercises.map(e => ({ id: newId(), name: e.name, sets: e.sets.map(s => ({ ...s, kg: str(s.kg), reps: str(s.reps) })) })));
  const set = (x: Partial<Workout>) => setD({ ...d, ...x });
  const setSet = (i: number, j: number, x: Partial<Draft>) => setEx(ex.map((e, a) => (a === i ? { ...e, sets: e.sets.map((s, b) => (b === j ? { ...s, ...x } : s)) } : e)));
  const far = ['run', 'walk', 'cycle', 'swim'].includes(d.sport);
  const secs = parseTime(time);
  const save = (e: Event) => {
    e.preventDefault();
    void attempt(() => {
      if (time.trim() && secs === null) throw new Error('Write the time as 45, 25:30 or 1:45:00');
      const exercises: Exercise[] = ex.filter(x => x.name.trim()).map(x => ({ name: x.name.trim(), sets: x.sets.filter(s => s.kg || s.reps || s.km || s.secs).map(s => ({ kg: num(s.kg), reps: num(s.reps), ...(s.km ? { km: s.km } : {}), ...(s.secs ? { secs: s.secs } : {}), ...(s.warmup ? { warmup: true } : {}) })) }));
      const data: Workout = { ...d, title: d.title.trim() || SPORTS[d.sport], minutes: secs ? secs / 60 : null, km: far ? num(n.km) : rec ? d.km : null, kcal: num(n.kcal), hr: num(n.hr), exercises };
      const ticked = noticeTicks(() => { if (rec) workouts.patch(rec.id, rec.data.source === 'garmin' ? { ...data, source: 'manual' } : data); else workouts.add(data); });
      if (!rec) emit('activity', { type: 'fitness.workout', label: data.title });
      if (ticked.length) toast(`Ticked off your plan: ${ticked.map(s => s.data.title).join(', ')}`);
      close();
    });
  };
  return (
    <Dialog title={rec ? 'Edit workout' : 'Log a workout'} onClose={close} wide={d.sport === 'strength'}>
      <form onSubmit={save}>
        <div class="row"><SportField value={d.sport} set={sport => { set({ sport }); if (sport === 'strength' && !ex.length) setEx([{ id: newId(), name: '', sets: [{ kg: '', reps: '' }] }]); }} />
          <Field label="Name (optional)"><input value={d.title} placeholder={SPORTS[d.sport]} onInput={e => set({ title: e.currentTarget.value })} /></Field></div>
        <div class="row"><Field label="Date"><input type="date" required max={today.value} value={d.day} onInput={e => set({ day: e.currentTarget.value })} /></Field>
          <Field label="Started at (optional)"><input type="time" value={d.time ?? ''} onInput={e => set({ time: e.currentTarget.value || null })} /></Field></div>
        <div class="row">
          {far && <Num label="Distance (km)" value={n.km} set={km => setN({ ...n, km })} min={0} max={500} />}
          <Field label="Time taken"><input value={time} placeholder="45 or 25:30" onInput={e => setTime(e.currentTarget.value)} /></Field>
          <Num label="Calories burned" value={n.kcal} set={kcal => setN({ ...n, kcal })} min={0} max={10000} />
          <Num label="Average heart rate" value={n.hr} set={hr => setN({ ...n, hr })} min={30} max={230} />
        </div>
        {d.sport === 'strength' && (
          <fieldset><legend>Exercises</legend>
            <datalist id="fit-exercises">{exerciseNames(workouts.all).slice(0, 80).map(x => <option key={x} value={x} />)}</datalist>
            {ex.map((x, i) => (
              <div class="fit-ex" key={x.id}>
                <div class="step"><input aria-label="Exercise" list="fit-exercises" placeholder="Exercise, such as Squat (Barbell)" value={x.name} onInput={e => setEx(ex.map((y, a) => (a === i ? { ...y, name: e.currentTarget.value } : y)))} />
                  <button type="button" class="icon-btn" aria-label={`Remove ${x.name || 'exercise'}`} onClick={() => setEx(ex.filter(y => y !== x))}><Icon of="close" size={14} /></button></div>
                {x.sets.map((s, j) => (
                  <div class="fit-set" key={j}><small>{s.warmup ? 'Warm-up' : `Set ${x.sets.slice(0, j + 1).filter(y => !y.warmup).length}`}</small>
                    <input type="number" inputMode="decimal" step="any" min={0} max={1000} aria-label={`Weight in kg, set ${j + 1}`} placeholder="kg" value={s.kg} onInput={e => setSet(i, j, { kg: e.currentTarget.value })} />
                    <span>×</span>
                    <input type="number" inputMode="numeric" min={0} max={1000} aria-label={`Reps, set ${j + 1}`} placeholder="reps" value={s.reps} onInput={e => setSet(i, j, { reps: e.currentTarget.value })} />
                    <button type="button" class="icon-btn" aria-label={`Remove set ${j + 1}`} onClick={() => setEx(ex.map((y, a) => (a === i ? { ...y, sets: y.sets.filter((_, b) => b !== j) } : y)))}><Icon of="close" size={12} /></button></div>
                ))}
                <button type="button" class="link" onClick={() => setEx(ex.map((y, a) => (a === i ? { ...y, sets: [...y.sets, { kg: y.sets.at(-1)?.kg ?? '', reps: y.sets.at(-1)?.reps ?? '' }] } : y)))}>Add a set</button>
              </div>
            ))}
            <button type="button" class="btn" onClick={() => setEx([...ex, { id: newId(), name: '', sets: [{ kg: '', reps: '' }] }])}><Icon of="plus" size={12} />Add an exercise</button>
          </fieldset>
        )}
        <Field label="Notes"><textarea rows={2} value={d.notes} onInput={e => set({ notes: e.currentTarget.value })} /></Field>
        <Foot close={close} remove={rec && (() => { workouts.remove(rec.id); toastDeleted('Workout', rec.id); close(); })} />
      </form>
    </Dialog>
  );
};

/* ---------- Food ---------- */
export const FoodForm = ({ rec, day, meal, close }: { rec?: Rec<Food>; day: Day; meal: Meal } & Close) => {
  const o = rec?.data;
  const [d, setD] = useState({ name: o?.name ?? '', meal: o?.meal ?? meal, kcal: str(o?.kcal), protein: str(o?.protein), carbs: str(o?.carbs), fat: str(o?.fat) });
  const set = (x: Partial<typeof d>) => setD({ ...d, ...x });
  const known = knownFoods(foods.all);
  const typed = (name: string) => {
    const k = known.find(f => f.name.toLowerCase() === name.trim().toLowerCase());
    set({ name, ...(k && !d.kcal ? { kcal: str(k.kcal), protein: str(k.protein), carbs: str(k.carbs), fat: str(k.fat) } : {}) });
  };
  const save = (e: Event) => {
    e.preventDefault();
    if (!d.name.trim()) return;
    const data: Food = { day, meal: d.meal, name: d.name.trim(), kcal: num(d.kcal) ?? 0, protein: num(d.protein), carbs: num(d.carbs), fat: num(d.fat) };
    if (rec) foods.patch(rec.id, data); else { foods.add(data); emit('activity', { type: 'fitness.food' }); }
    close();
  };
  return (
    <Dialog title={rec ? 'Edit food' : 'Add food'} onClose={close}>
      <form onSubmit={save}>
        <datalist id="fit-foods">{known.slice(0, 200).map(f => <option key={f.name} value={f.name} />)}</datalist>
        <Field label="What did you eat?" hint="Foods you have logged before fill in their own numbers."><input required autofocus list="fit-foods" value={d.name} onInput={e => typed(e.currentTarget.value)} /></Field>
        <div class="row"><Field label="Meal"><select value={d.meal} onChange={e => set({ meal: e.currentTarget.value as Meal })}>{MEALS.map(m => <option key={m}>{m}</option>)}</select></Field>
          <Num label="Calories" required min={0} max={20000} value={d.kcal} set={kcal => set({ kcal })} /></div>
        <div class="row fit-three"><Num label="Protein (g)" min={0} max={1000} value={d.protein} set={protein => set({ protein })} /><Num label="Carbs (g)" min={0} max={2000} value={d.carbs} set={carbs => set({ carbs })} /><Num label="Fat (g)" min={0} max={1000} value={d.fat} set={fat => set({ fat })} /></div>
        <Foot close={close} remove={rec && (() => { foods.remove(rec.id); toastDeleted('Food', rec.id); close(); })} />
      </form>
    </Dialog>
  );
};

/* ---------- Weight, steps, sleep ---------- */
export const DayForm = ({ what, day: start, close }: { what: 'weight' | 'steps'; day: Day } & Close) => {
  const read = (day: Day) => str(what === 'weight' ? onDay(weights.all, day)?.data.kg : onDay(steps.all, day)?.data.steps);
  const [day, setDay] = useState(start);
  const [v, setV] = useState(read(start));
  const old = what === 'weight' ? onDay(weights.all, day) : onDay(steps.all, day);
  const save = (e: Event) => { e.preventDefault(); void attempt(() => { (what === 'weight' ? logWeight : logSteps)(day, +v); close(); }); };
  return (
    <Dialog title={what === 'weight' ? 'Log your weight' : 'Log your steps'} onClose={close}>
      <form onSubmit={save}>
        <div class="row"><Num label={what === 'weight' ? 'Weight (kg)' : 'Steps'} required autofocus value={v} set={setV} />
          <Field label="Date"><input type="date" required max={today.value} value={day} onInput={e => { setDay(e.currentTarget.value); setV(read(e.currentTarget.value)); }} /></Field></div>
        <Foot close={close} remove={old && (() => { (what === 'weight' ? weights : steps).remove(old.id); toastDeleted(what === 'weight' ? 'Weight' : 'Steps', old.id); close(); })} />
      </form>
    </Dialog>
  );
};
export const QUALITY = ['', 'Awful', 'Poor', 'Okay', 'Good', 'Great'];
export const SleepForm = ({ day: start, close }: { day: Day } & Close) => {
  const read = (day: Day) => { const o = onDay(sleeps.all, day)?.data; return { bed: o?.bed ?? '', wake: o?.wake ?? '', hours: o?.minutes ? str(Math.round(o.minutes / 6) / 10) : '', quality: o?.quality ?? null, notes: o?.notes ?? '' }; };
  const [day, setDay] = useState(start);
  const [d, setD] = useState(read(start));
  const old = onDay(sleeps.all, day);
  const times = (x: Partial<typeof d>) => { const n = { ...d, ...x }; setD(n.bed && n.wake ? { ...n, hours: str(Math.round(minutesBetween(n.bed, n.wake) / 6) / 10) } : n); };
  const save = (e: Event) => {
    e.preventDefault();
    void attempt(() => {
      if (!d.hours && !d.quality) throw new Error('Add the hours or how it felt');
      // Exact when both times are there; the hours box rounds.
      const exact = d.bed && d.wake ? minutesBetween(d.bed, d.wake) : null;
      const typed = num(d.hours);
      const minutes = typed === null ? null : exact !== null && Math.abs(exact / 60 - typed) < 0.06 ? exact : Math.round(typed * 60);
      logSleep(day, { bed: d.bed || null, wake: d.wake || null, minutes, quality: d.quality, notes: d.notes.trim() });
      close();
    });
  };
  return (
    <Dialog title="Log your sleep" onClose={close}>
      <form onSubmit={save}>
        <Field label="The morning you woke up"><input type="date" required max={today.value} value={day} onInput={e => { setDay(e.currentTarget.value); setD(read(e.currentTarget.value)); }} /></Field>
        <div class="row fit-three"><Field label="Went to bed"><input type="time" value={d.bed} onInput={e => times({ bed: e.currentTarget.value })} /></Field>
          <Field label="Woke up"><input type="time" value={d.wake} onInput={e => times({ wake: e.currentTarget.value })} /></Field>
          <Num label="Hours asleep" min={0} max={24} value={d.hours} set={hours => setD({ ...d, hours })} /></div>
        {linkOn('garmin') && <p class="muted small">{old?.data.source === 'garmin' ? 'From your watch. If you change the hours, yours are kept.' : old?.data.fixed ? 'You corrected the watch, so these hours stay.' : 'When your watch sends its hours, they replace these. How it felt stays.'}</p>}
        <fieldset><legend>How was it?</legend><div class="fit-quality">{[1, 2, 3, 4, 5].map(q => <button type="button" class="btn" key={q} aria-pressed={d.quality === q} onClick={() => setD({ ...d, quality: d.quality === q ? null : q })}>{QUALITY[q]}</button>)}</div></fieldset>
        <Field label="Notes"><textarea rows={2} value={d.notes} placeholder="Late coffee, noisy street, strange dream" onInput={e => setD({ ...d, notes: e.currentTarget.value })} /></Field>
        <Foot close={close} remove={old && (() => { sleeps.remove(old.id); toastDeleted('Sleep', old.id); close(); })} />
      </form>
    </Dialog>
  );
};

/* ---------- Targets ---------- */
export const TargetForm = ({ close }: Close) => {
  const keys: [keyof Targets, string, number, number][] = [['steps', 'Steps a day', 500, 100000], ['kcal', 'Calories a day', 800, 10000], ['protein', 'Protein a day (g)', 10, 500], ['sleep', 'Hours of sleep', 3, 14], ['workouts', 'Workouts a week', 1, 21]];
  const [auto, setAuto] = useState(autoKcal());
  const [d, setD] = useState(() => Object.fromEntries(keys.map(([k]) => [k, str(target(k))])) as Record<keyof Targets, string>);
  return (
    <Dialog title="Your targets" onClose={close}>
      <form onSubmit={e => { e.preventDefault(); for (const [k] of keys) if (k !== 'kcal' && +d[k] !== target(k)) setTarget(k, +d[k]); if (auto !== autoKcal() || (!auto && +d.kcal !== target('kcal'))) setTarget('kcal', auto ? 0 : +d.kcal); close(); }}>
        <p class="muted">These fill the rings.</p>
        <Toggle label="Work out my calories each day" hint="From what you burn, your plan and your weight goal." on={auto} set={setAuto} />
        <div class="row">{keys.filter(([k]) => k !== 'kcal' || !auto).map(([k, label, min, max]) => <Num key={k} label={label} required min={min} max={max} value={d[k]} set={v => setD({ ...d, [k]: v })} />)}</div>
        <Foot close={close} />
      </form>
    </Dialog>
  );
};

/* ---------- Hevy ---------- */
export const ImportForm = ({ close }: Close) => {
  const [f, setF] = useState<Found | null>(null);
  const count = (s: string) => f!.items.filter(i => statusOf(i) === s).length;
  const days = f?.items.map(i => i.data.day).sort() ?? [];
  const run = () => void attempt(() => {
    let r = { added: 0, updated: 0 };
    const ticked = noticeTicks(() => { r = importHevy(f!); });
    toast(`${r.added} ${r.added === 1 ? 'workout' : 'workouts'} added${r.updated ? `, ${r.updated} updated` : ''}${ticked.length ? `, ${ticked.length} ticked off your plan` : ''}`);
    if (r.added) emit('activity', { type: 'fitness.import' });
    close();
  });
  return (
    <Dialog title="Import from Hevy" onClose={close}>
      {!f ? (
        <>
          <p>In the Hevy app, open your profile, then Settings, then Export & Import Data, and export your workouts. Then choose that file here.</p>
          <p class="muted">Import again whenever you like. Workouts already here are not added twice.</p>
          <Field label="Hevy workouts file"><input type="file" accept=".csv,text/csv" onChange={e => { const file = e.currentTarget.files?.[0]; if (file) void attempt(async () => { const x = parseHevy(await file.text()); if (!x.items.length) throw new Error('There are no workouts in this file'); setF(x); }); }} /></Field>
          <footer><button type="button" class="btn" onClick={close}>Cancel</button></footer>
        </>
      ) : (
        <>
          <p><b>{f.items.length} {f.items.length === 1 ? 'workout' : 'workouts'}</b> from {fmtFull(days[0])} to {fmtFull(days.at(-1)!)}.</p>
          <ul class="fit-facts">
            <li>{count('new')} new</li>
            {count('changed') > 0 && <li>{count('changed')} changed in Hevy since last time</li>}
            {count('same') > 0 && <li>{count('same')} already here</li>}
            {count('deleted') > 0 && <li>{count('deleted')} you deleted here, left out</li>}
            {f.badRows > 0 && <li>{f.badRows} {f.badRows === 1 ? 'row' : 'rows'} could not be read, left out</li>}
          </ul>
          <footer><button type="button" class="btn" onClick={() => setF(null)}>Choose another file</button><button type="button" class="btn primary" disabled={!count('new') && !count('changed')} onClick={run}>Import</button></footer>
        </>
      )}
    </Dialog>
  );
};

/* ---------- Goal ---------- */
const GOAL_TYPES: Record<GoalType, string> = { weight: 'Reach a weight', lift: 'Lift a weight', distance: 'Run a distance', pace: 'Run a distance in a time', workouts: 'Do a number of workouts', steps: 'Average steps a day', sleep: 'Average hours of sleep' };
export const GoalForm = ({ rec, close }: { rec?: Rec<Goal> } & Close) => {
  const o = rec?.data, t = today.value;
  const [d, setD] = useState({ type: o?.type ?? ('weight' as GoalType), target: o ? (o.type === 'pace' ? fmtSecs(o.target) : str(o.target)) : '', by: o?.by ?? '', exercise: o?.exercise ?? '', km: str(o?.km ?? 5), title: o?.title ?? '' });
  const set = (x: Partial<typeof d>) => setD({ ...d, ...x });
  const value = d.type === 'pace' ? parseTime(d.target) : num(d.target);
  const make = (): Goal | null => {
    if (!value || value <= 0 || (d.type === 'lift' && !d.exercise.trim()) || (d.type === 'pace' && !(num(d.km)! > 0))) return null;
    const auto = { weight: `Weigh ${value} kg`, lift: `${d.exercise.trim()}: ${value} kg`, distance: `Run ${value} km`, pace: `Run ${d.km} km in ${fmtSecs(value)}`, workouts: `Do ${value} workouts`, steps: `Average ${fmtNum(value)} steps`, sleep: `Average ${value} hours of sleep` }[d.type];
    const g: Goal = { title: d.title.trim() || auto, type: d.type, target: d.type === 'workouts' ? Math.round(value) : value, start: null, startDay: o?.startDay ?? t, by: d.by || null, doneDay: null, ...(d.type === 'lift' ? { exercise: d.exercise.trim() } : {}), ...(d.type === 'pace' ? { km: +d.km } : {}) };
    const same = o && o.type === g.type && o.exercise === g.exercise && o.km === g.km;
    return { ...g, start: same ? o.start : g.type === 'workouts' ? 0 : currentValue(g, log(), t), doneDay: same && o.target === g.target ? o.doneDay : null };
  };
  const g = make();
  const view = g && outlook(g, log(), t);
  const save = (e: Event) => {
    e.preventDefault();
    void attempt(() => {
      if (!g) throw new Error(d.type === 'pace' ? 'Write the time as 25:30 or 1:45:00' : 'Fill in the target');
      if (g.type === 'weight' && g.start === null) throw new Error('Log your weight once first, so there is a starting point');
      if (rec) goals.patch(rec.id, g); else goals.add(g);
      close();
    });
  };
  return (
    <Dialog title={rec ? 'Edit goal' : 'New goal'} onClose={close}>
      <form onSubmit={save}>
        <Field label="I want to"><select value={d.type} onChange={e => set({ type: e.currentTarget.value as GoalType, target: '' })}>{Object.entries(GOAL_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        {d.type === 'lift' && <Field label="Exercise"><input required list="fit-goal-ex" value={d.exercise} onInput={e => set({ exercise: e.currentTarget.value })} /><datalist id="fit-goal-ex">{exerciseNames(workouts.all).map(x => <option key={x} value={x} />)}</datalist></Field>}
        <div class="row">
          {d.type === 'pace' && <Num label="Distance (km)" required min={0.1} max={500} value={d.km} set={km => set({ km })} />}
          {d.type === 'pace' ? <Field label="In a time of"><input required placeholder="25:00" value={d.target} onInput={e => set({ target: e.currentTarget.value })} /></Field>
            : <Num label={{ weight: 'Weight (kg)', lift: 'Weight (kg)', distance: 'Distance (km)', workouts: 'How many', steps: 'Steps a day', sleep: 'Hours a night' }[d.type]} required min={0.1} max={200000} value={d.target} set={v => set({ target: v })} />}
          <Field label="By (optional)"><input type="date" min={t} value={d.by} onInput={e => set({ by: e.currentTarget.value })} /></Field>
        </div>
        <Field label="Name (optional)"><input value={d.title} placeholder={g?.title} onInput={e => set({ title: e.currentTarget.value })} /></Field>
        {view && <div class={`notice ${view.tone === 'warn' ? 'fit-warn' : ''}`}><p>{view.text}</p>{view.tone === 'warn' && view.by && <button type="button" class="link" onClick={() => set({ by: view.by! })}>Use {fmtFull(view.by)}</button>}</div>}
        <Foot close={close} remove={rec && (() => { goals.remove(rec.id); toastDeleted('Goal', rec.id); close(); })} />
      </form>
    </Dialog>
  );
};

/* ---------- Plan ---------- */
const AIMS: { value: Aim; label: string }[] = [{ value: 'muscle', label: 'Build muscle' }, { value: 'strength', label: 'Get stronger' }, { value: 'run', label: 'Run better' }, { value: 'mixed', label: 'Strength and running' }];
const RACES: [string, string][] = [['', 'No set distance'], ['5', '5 km'], ['10', '10 km'], ['21.1', 'Half marathon'], ['42.2', 'Marathon'], ['own', 'Another distance']];
export const PlanForm = ({ rec, preset, close, made }: { rec?: Rec<Plan>; preset?: { aim: Aim; km?: number; end?: Day | null; name?: string; weekdays?: number[]; /** What the days were chosen around. */ beside?: string }; made: () => void } & Close) => {
  const t = today.value;
  const facts = learn(workouts.all, t);
  const habit = Math.max(2, Math.min(5, Math.round(facts.perWeek) || 3));
  const o = rec?.data, began = !!o && o.start <= t;
  const presetKm = (o?.raceKm ?? preset?.km) ? (RACES.some(r => r[0] === String(o?.raceKm ?? preset?.km)) ? String(o?.raceKm ?? preset?.km) : 'own') : '';
  const [d, setD] = useState(() => (o
    ? { name: o.name, aim: o.aim, start: o.start, end: o.fixedEnd ? o.end : '', weekdays: [...o.weekdays], time: o.time ?? '', race: presetKm, own: str(o.raceKm), equipment: o.equipment ?? ('gym' as Equipment), onCalendar: o.onCalendar, remind: o.remind }
    : { name: preset?.name ?? '', aim: preset?.aim ?? ('mixed' as Aim), start: t, end: preset?.end ?? '', weekdays: preset?.weekdays ?? suggestDays(facts, habit), time: facts.usualTime ?? '', race: presetKm, own: str(preset?.km), equipment: 'gym' as Equipment, onCalendar: true, remind: true }));
  const set = (x: Partial<typeof d>) => setD({ ...d, ...x });
  const running = d.aim === 'run' || d.aim === 'mixed';
  const raceKm = running ? (d.race === 'own' ? num(d.own) : num(d.race)) : null;
  const change = o ? changeOf({ aim: o.aim, start: o.start, end: o.fixedEnd ? o.end : null, weekdays: o.weekdays, raceKm: o.raceKm, equipment: o.equipment ?? 'gym' }, { aim: d.aim, start: d.start, end: d.end || null, weekdays: d.weekdays, raceKm, equipment: d.equipment }) : 'rebuild';
  const mine = rec ? sessions.all.filter(s => s.data.plan === rec.id) : [], coming = toCome(mine, matches(), t);
  const from = began || d.start < t ? t : d.start;
  const badEnd = !!d.end && change === 'rebuild' && daysBetween(from, d.end) < 7;
  const ok = d.weekdays.length > 0 && !badEnd && !!d.start && !(raceKm !== null && (raceKm < 1 || raceKm > 200));
  const ask: Ask = { name: d.name, aim: d.aim, start: d.start, end: d.end || null, weekdays: d.weekdays, time: d.time || null, raceKm, equipment: d.equipment };
  const kept = mine.filter(s => !coming.includes(s) && !s.data.skipped);
  const off = offDays(from || t, addDays(from || t, 372));
  const built = !ok || change !== 'rebuild' ? null : clearOf(o ? restOf(ask, facts, o.start, kept.map(s => s.data.day), t) : buildPlan(ask, facts), off, kept.map(s => s.data.day), from);
  const firstWeek = built?.sessions.slice(0, d.weekdays.length) ?? [];
  const ready = ok && (change !== 'rebuild' || !!built?.sessions.length);
  const saveEdit = (name: string) => {
    const before = { ...o! }, was = coming.map(s => ({ id: s.id, data: { ...s.data } })), time = d.time || null;
    const last = built?.sessions.at(-1)?.day;
    plans.patch(rec!.id, { name, aim: d.aim, start: d.start, weekdays: d.weekdays, time, raceKm, equipment: d.equipment, onCalendar: d.onCalendar, remind: d.remind, fixedEnd: !!d.end, ...(built ? { end: last! > built.end ? last! : built.end, notes: built.notes } : {}) });
    const undoPlan = () => patchMany([{ id: rec!.id, data: before as unknown as Record<string, unknown> }]);
    if (built) {
      purge(...was.map(s => s.id));
      const added = built.sessions.map(s => ({ id: newId(), data: { ...s, plan: rec!.id } }));
      putMany('fit-session', added);
      toast('Plan changed', { label: 'Undo', run: () => { purge(...added.map(s => s.id)); putMany('fit-session', was.map(s => ({ data: s.data }))); undoPlan(); } });
    } else {
      const moves = new Map(change === 'move' ? moveDays(coming, o!.weekdays, d.weekdays, t).map(m => [m.id, m.data]) : []);
      if (change === 'move') keepOff(coming.map(s => ({ ...s.data, ...moves.get(s.id) })), off, kept.map(s => s.data.day), t).forEach((day, i) => { moves.set(coming[i].id, day ? { day } : { skipped: true }); });
      // A session given its own time or title by hand keeps it.
      const edits = coming.map(s => ({ id: s.id, data: { ...moves.get(s.id), ...(s.data.time === o!.time ? { time } : {}), ...(s.data.effort === 'race' && s.data.title === o!.name ? { title: name } : {}) } }));
      if (edits.length) patchMany(edits);
      toast('Plan changed', { label: 'Undo', run: () => { if (was.length) patchMany(was); undoPlan(); } });
    }
    close();
  };
  const save = (e: Event) => {
    e.preventDefault();
    if (!ready) return;
    const name = d.name.trim() || o?.name || (raceKm ? `${RACES.find(r => r[0] === d.race && r[0] !== 'own')?.[1] ?? `${raceKm} km`} plan` : { muscle: 'Build muscle', strength: 'Get stronger', run: 'Run better', mixed: 'Strength and running' }[d.aim]);
    if (rec && o) { saveEdit(name); return; }
    if (!built) return;
    const plan = plans.add({ name, aim: d.aim, start: d.start, end: built.sessions.at(-1)!.day > built.end ? built.sessions.at(-1)!.day : built.end, raceKm, fixedEnd: !!d.end, weekdays: d.weekdays, time: d.time || null, onCalendar: d.onCalendar, remind: d.remind, notes: built.notes, equipment: d.equipment });
    putMany('fit-session', built.sessions.map(s => ({ data: { ...s, plan: plan.id } })));
    emit('activity', { type: 'fitness.plan', label: name });
    toast(`Plan made: ${built.sessions.length} sessions`);
    close();
    made();
  };
  return (
    <Dialog title={rec ? 'Edit training plan' : 'New training plan'} onClose={close} wide>
      <form onSubmit={save}>
        {rec && <Field label="Name"><input required value={d.name} onInput={e => set({ name: e.currentTarget.value })} /></Field>}
        <Segmented label="What for" value={d.aim} options={AIMS} set={aim => set({ aim })} />
        <div class="row">
          {running && <Field label="Training for"><select value={d.race} onChange={e => set({ race: e.currentTarget.value })}>{RACES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>}
          {running && d.race === 'own' && <Num label="Distance (km)" required min={1} max={200} value={d.own} set={own => set({ own })} />}
          {!rec && <Field label="Name (optional)"><input value={d.name} placeholder="Summer 10K, or holiday shape" onInput={e => set({ name: e.currentTarget.value })} /></Field>}
          {d.aim !== 'run' && <Field label="Equipment"><select value={d.equipment} onChange={e => set({ equipment: e.currentTarget.value as Equipment })}><option value="gym">Full gym</option><option value="dumbbells">Dumbbells</option><option value="none">None</option></select></Field>}
        </div>
        <fieldset><legend>Which days?</legend>
          <div class="fit-dow">{DOW.map((n, i) => <button type="button" class="btn" key={n} aria-pressed={d.weekdays.includes(i)} onClick={() => set({ weekdays: d.weekdays.includes(i) ? d.weekdays.filter(x => x !== i) : [...d.weekdays, i].sort((a, b) => a - b) })}>{n}</button>)}</div>
          <small>{rec ? 'Tap a day to add it or take it out.' : preset?.beside ? `Chosen to miss the runs in ${preset.beside}, and the day before a long or hard one. It stops before the last week, so you start the event fresh.` : facts.perWeek ? `You have been training about ${fmtNum(facts.perWeek, 1)} times a week, so these start from your usual days.` : 'Pick the days you can usually manage.'}</small>
        </fieldset>
        <div class="row">
          {!began && <Field label="Start"><input type="date" required min={t} value={d.start} onInput={e => set({ start: e.currentTarget.value })} /></Field>}
          <Field label={raceKm ? 'Date of the event (optional)' : 'Finish by (optional)'}><input type="date" min={change === 'rebuild' ? addDays(from || t, 7) : undefined} value={d.end} onInput={e => set({ end: e.currentTarget.value })} /></Field>
          <Field label="Time of day (optional)"><input type="time" value={d.time} onInput={e => set({ time: e.currentTarget.value })} /></Field>
        </div>
        <Toggle label="Put sessions on my calendar" on={d.onCalendar} set={onCalendar => set({ onCalendar })} />
        <Toggle label="Remind me on the day" on={d.remind} set={remind => set({ remind })} />
        {badEnd && <p class="error">Choose a finish at least a week {began ? 'from today' : 'after the start'}.</p>}
        {rec && change === 'move' && d.weekdays.length > 0 && <div class="notice"><p>The sessions still to come move to your new days.</p></div>}
        {rec && built && <p class="muted">{kept.length > 0 ? `What you have done stays. ` : ''}The {coming.length} {coming.length === 1 ? 'session' : 'sessions'} still to come are replaced by a new set, including any you changed by hand.</p>}
        {built && (
          <div class={`notice ${built.realistic ? '' : 'fit-warn'}`}>
            <p><b>{built.weeks} {built.weeks === 1 ? 'week' : 'weeks'}, {built.sessions.length} sessions, finishing {fmtFull(built.sessions.at(-1)?.day ?? built.end)}.</b></p>
            {built.notes.map(n => <p key={n}>{n}</p>)}
            {!built.realistic && built.earliest && <button type="button" class="link" onClick={() => set({ end: built.earliest! })}>Use {fmtFull(built.earliest)} instead</button>}
            <ul class="fit-facts">{firstWeek.map(s => <li key={s.day + s.title}>{relative(s.day, t)}: {s.title}{s.km ? `, ${s.km} km` : s.exercises.length ? `, ${s.exercises.length} exercises` : ''}</li>)}</ul>
          </div>
        )}
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary" disabled={!ready}>{rec ? 'Save' : 'Make this plan'}</button></footer>
      </form>
    </Dialog>
  );
};

/* ---------- One session ---------- */
export const blankSession = (day: Day, plan = ''): Session => ({ plan, week: 0, day, time: null, title: '', sport: 'run', effort: 'steady', note: '', km: null, minutes: null, exercises: [], done: false, skipped: false });
/** "Run 5k tomorrow" typed on the calendar: picks the sport and the distance out of the words. */
export const sessionFrom = (title: string, day: Day): Session => {
  const sport = ([[/\b(run|jog|park ?run)/i, 'run'], [/\b(walk|hike)/i, 'walk'], [/\b(cycle|ride|bike|spin)/i, 'cycle'], [/\bswim/i, 'swim'], [/\b(gym|lift|weights|push|pull|legs|upper|lower)\b/i, 'strength'], [/\b(football|tennis|squash|climb|yoga|badminton|five-a-side)/i, 'sport']] as [RegExp, Sport][]).find(x => x[0].test(title))?.[1] ?? 'other';
  const km = title.match(/(\d+(?:\.\d+)?)\s*(?:k|km)\b/i);
  return { ...blankSession(day), title, sport, km: km ? +km[1] : null };
};
export const SessionForm = ({ rec, start, close }: { rec?: Rec<Session>; start: Session } & Close) => {
  const [d, setD] = useState(start);
  const offHere = d.day ? offDays(d.day, d.day).get(d.day) : undefined;
  const [n, setN] = useState({ km: str(start.km), minutes: str(start.minutes) });
  const [ex, setEx] = useState<PlannedExercise[]>(start.exercises);
  const set = (x: Partial<Session>) => setD({ ...d, ...x });
  const edit = (i: number, x: Partial<PlannedExercise>) => setEx(ex.map((e, j) => (j === i ? { ...e, ...x } : e)));
  const save = (e: Event) => {
    e.preventDefault();
    const data = { ...d, title: d.title.trim() || SPORTS[d.sport], km: num(n.km), minutes: num(n.minutes), exercises: ex.filter(x => x.name.trim()).map(x => ({ ...x, hi: Math.max(x.lo, x.hi) })) };
    if (rec) sessions.patch(rec.id, data); else sessions.add(data);
    close();
  };
  return (
    <Dialog title={rec ? 'Edit session' : 'Plan a workout'} onClose={close} wide={ex.length > 0}>
      <form onSubmit={save}>
        <div class="row"><SportField value={d.sport} set={sport => set({ sport })} /><Field label="Name"><input value={d.title} placeholder={SPORTS[d.sport]} onInput={e => set({ title: e.currentTarget.value })} /></Field></div>
        <div class="row"><Field label="Date"><input type="date" required value={d.day} onInput={e => set({ day: e.currentTarget.value })} /></Field><Field label="Time (optional)"><input type="time" value={d.time ?? ''} onInput={e => set({ time: e.currentTarget.value || null })} /></Field></div>
        {offHere && <div class="notice"><p>{offHere === 'night' ? 'You have a night shift that day.' : 'That is your rest day after a night shift.'}</p></div>}
        {d.sport !== 'strength' && <div class="row"><Num label="Distance (km)" min={0} max={500} value={n.km} set={km => setN({ ...n, km })} /><Num label="Minutes" min={0} max={1440} value={n.minutes} set={minutes => setN({ ...n, minutes })} /></div>}
        {d.sport === 'strength' && <fieldset><legend>Exercises</legend>
          {ex.map((x, i) => (
            <div class="fit-plan-ex" key={i}><input aria-label="Exercise" value={x.name} onInput={e => edit(i, { name: e.currentTarget.value })} />
              {(['sets', 'lo', 'hi'] as const).map(k => <label key={k}><small>{{ sets: 'Sets', lo: 'Reps from', hi: 'to' }[k]}</small><input type="number" min={1} max={100} value={x[k]} onInput={e => edit(i, { [k]: Math.max(1, Math.floor(+e.currentTarget.value) || 1) })} /></label>)}
              <button type="button" class="icon-btn" aria-label={`Remove ${x.name || 'exercise'}`} onClick={() => setEx(ex.filter((_, j) => j !== i))}><Icon of="close" size={14} /></button></div>
          ))}
          <button type="button" class="btn" onClick={() => setEx([...ex, { name: '', sets: 3, lo: 8, hi: 12 }])}><Icon of="plus" size={12} />Add an exercise</button></fieldset>}
        <Field label="Notes"><textarea rows={2} value={d.note} onInput={e => set({ note: e.currentTarget.value })} /></Field>
        <Foot close={close} remove={rec && (() => { sessions.remove(rec.id); toastDeleted('Session', rec.id); close(); })} />
      </form>
    </Dialog>
  );
};
export const sessionLine = (s: Session) => [s.km && `${fmtNum(s.km, 1)} km`, s.minutes && fmtMins(s.minutes), s.exercises.length && `${s.exercises.length} exercises`].filter(Boolean).join(', ') || fmtShort(s.day);
