import { useState } from 'preact/hooks';
import { Icon } from '../../core/icons';
import type { Rec } from '../../core/store';
import { fmtWeekday, today } from '../../core/dates';
import { Dialog, Field, Segmented, toastDeleted } from '../../core/ui';
import { sortedAreas } from '../areas/data';
import { SPORTS, target, type Sport } from '../fitness/data';
import { openGoals, goals, quests } from '../goals/data';
import { addHabit, autoText, EVERY_DAY, habits, type Auto, type Habit, type Plan } from './data';

export const SYMBOLS: [string, string][] = [
  ['badge-check', 'Tick'], ['footprints', 'Steps'], ['dumbbell', 'Weights'], ['bike', 'Bike'], ['heart-pulse', 'Heart'], ['leaf', 'Calm'], ['moon', 'Moon'], ['bed', 'Bed'], ['sunrise', 'Morning'],
  ['utensils', 'Food'], ['book-open', 'Book'], ['note', 'Writing'], ['graduation-cap', 'Study'], ['music', 'Music'], ['palette', 'Art'], ['users', 'People'], ['home', 'Home'], ['coins', 'Money'], ['briefcase', 'Work'], ['paw-print', 'Paw'],
];
const AUTOS: Record<Auto['by'], string> = {
  workout: 'A workout is recorded', steps: 'You reach enough steps', sleep: 'You sleep long enough', note: 'You write a note or diary entry', tag: 'A note is tagged with this habit',
  task: 'A task for a goal or area is done', quest: 'A side quest is done', budget: 'You stay within the day\'s budget', food: 'Food is logged', weight: 'Your weight is logged',
};
const START: Record<Auto['by'], Auto> = {
  workout: { by: 'workout', sport: 'run', minutes: null, km: null }, steps: { by: 'steps', least: null }, sleep: { by: 'sleep', hours: null }, note: { by: 'note', type: 'diary' }, tag: { by: 'tag' },
  task: { by: 'task', at: null }, quest: { by: 'quest', id: null }, budget: { by: 'budget' }, food: { by: 'food' }, weight: { by: 'weight' },
};
/** Switch on together with picking tags on a note. */
const TAGS = false;
const num = (s: string) => (+s > 0 ? +s : null);

const AutoFields = ({ a, set }: { a: Auto; set: (a: Auto) => void }) => {
  if (a.by === 'workout') return (
    <div class="row">
      <Field label="Which"><select value={a.sport} onChange={e => set({ ...a, sport: e.currentTarget.value as Sport | 'any' })}><option value="any">Any workout</option>{Object.entries(SPORTS).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></Field>
      <Field label="At least (km)"><input type="number" min={0} step="any" placeholder="Any" value={a.km ?? ''} onInput={e => set({ ...a, km: num(e.currentTarget.value) })} /></Field>
      <Field label="At least (minutes)"><input type="number" min={0} placeholder="Any" value={a.minutes ?? ''} onInput={e => set({ ...a, minutes: num(e.currentTarget.value) })} /></Field>
    </div>
  );
  if (a.by === 'steps') return <Field label="Steps" hint="Left empty, it follows your step target in Fitness."><input type="number" min={1} placeholder={String(target('steps'))} value={a.least ?? ''} onInput={e => set({ ...a, least: num(e.currentTarget.value) })} /></Field>;
  if (a.by === 'sleep') return <Field label="Hours" hint="Left empty, it follows your sleep target in Fitness."><input type="number" min={1} max={24} step="any" placeholder={String(target('sleep'))} value={a.hours ?? ''} onInput={e => set({ ...a, hours: num(e.currentTarget.value) })} /></Field>;
  if (a.by === 'note') return <Field label="Which"><select value={a.type} onChange={e => set({ ...a, type: e.currentTarget.value as 'any' })}><option value="diary">Diary entry</option><option value="daily">Daily note</option><option value="any">Either</option></select></Field>;
  if (a.by === 'task') return <Field label="Tasks and milestones for"><Places value={a.at} none="Anything" set={at => set({ ...a, at })} /></Field>;
  if (a.by === 'quest') return <Field label="Which"><select value={a.id ?? ''} onChange={e => set({ ...a, id: e.currentTarget.value || null })}><option value="">Any side quest</option>{quests.all.filter(q => q.data.every !== 'once' || q.id === a.id).map(q => <option key={q.id} value={q.id}>{q.data.title}</option>)}</select></Field>;
  return null;
};
const Places = ({ value, none, set }: { value: string | null; none: string; set: (id: string | null) => void }) => {
  const open = openGoals(), old = value && !open.some(g => g.id === value) ? goals.all.find(g => g.id === value) : undefined;
  return (
    <select value={value ?? ''} onChange={e => set(e.currentTarget.value || null)}>
      <option value="">{none}</option>
      {sortedAreas().length > 0 && <optgroup label="Life areas">{sortedAreas().map(a => <option key={a.id} value={a.id}>{a.data.name}</option>)}</optgroup>}
      {(open.length > 0 || old) && <optgroup label="Goals">{[...open, ...(old ? [old] : [])].map(g => <option key={g.id} value={g.id}>{g.data.title}</option>)}</optgroup>}
    </select>
  );
};

export const Editor = ({ rec, first, close }: { rec?: Rec<Habit>; first?: Partial<Habit>; close: () => void }) => {
  const [d, setD] = useState(() => { const f = { ...first, ...rec?.data }; return { title: f.title ?? '', why: f.why ?? '', icon: f.icon ?? 'badge-check', plan: f.plan ?? EVERY_DAY, auto: f.auto ?? null, at: f.at ?? null, start: f.start ?? today.peek() }; });
  const set = (x: Partial<typeof d>) => setD(o => ({ ...o, ...x }));
  const plan: Plan = d.plan, ok = !!d.title.trim() && (plan.on === 'week' || plan.days.length > 0);
  const save = (e: Event) => {
    e.preventDefault();
    if (!ok) return;
    if (rec) habits.patch(rec.id, { ...d, title: d.title.trim() }); else addHabit(d.title, d);
    close();
  };
  return (
    <Dialog title={rec ? 'Edit habit' : 'New habit'} onClose={close}>
      <form onSubmit={save}>
        <Field label="Habit"><input autofocus required placeholder="Read before bed" value={d.title} onInput={e => set({ title: e.currentTarget.value })} /></Field>
        <div class="field"><span>How often</span>
          <Segmented label="How often" value={plan.on} options={[{ value: 'days', label: 'On set days' }, { value: 'week', label: 'Times a week' }]} set={on => set({ plan: on === 'days' ? EVERY_DAY : { on: 'week', times: 3 } })} />
          {plan.on === 'days'
            ? <div class="hab-days" role="group" aria-label="Days">{[0, 1, 2, 3, 4, 5, 6].map(i => { const on = plan.days.includes(i), name = fmtWeekday(`2024-01-0${i + 1}`); return <button type="button" key={i} aria-pressed={on} onClick={() => set({ plan: { on: 'days', days: on ? plan.days.filter(x => x !== i) : [...plan.days, i].sort() } })}>{name}</button>; })}</div>
            : <div class="hab-days" role="group" aria-label="Times a week">{[1, 2, 3, 4, 5, 6].map(n => <button type="button" key={n} aria-pressed={plan.times === n} aria-label={`${n} a week`} onClick={() => set({ plan: { on: 'week', times: n } })}>{n}</button>)}</div>}
        </div>
        <Field label="Ticks itself when" hint={d.auto ? `Ticked ${autoText(d.auto)}. You can still tick or untick any day.` : undefined}>
          <select value={d.auto?.by ?? ''} onChange={e => { const by = e.currentTarget.value as Auto['by'] | ''; set({ auto: by ? START[by] : null }); }}><option value="">Never, I tick it</option>{Object.entries(AUTOS).filter(([v]) => v !== 'tag' || TAGS).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
        </Field>
        {d.auto && <AutoFields a={d.auto} set={auto => set({ auto })} />}
        <div class="row">
          <Field label="Helps (optional)"><Places value={d.at} none="Nothing in particular" set={at => set({ at })} /></Field>
          <Field label="Count from" hint={d.auto ? 'An earlier day counts what is already recorded.' : undefined}><input type="date" required max={today.value} value={d.start} onInput={e => { const v = e.currentTarget.value; if (v && v <= today.peek()) set({ start: v }); }} /></Field>
        </div>
        <Field label="Why it matters (optional)"><input value={d.why} onInput={e => set({ why: e.currentTarget.value })} /></Field>
        <div class="field"><span>Symbol</span><div class="hab-symbols" role="group" aria-label="Symbol">{SYMBOLS.map(([i, name]) => <button type="button" key={i} aria-label={name} title={name} aria-pressed={d.icon === i} onClick={() => set({ icon: i })}><Icon of={i} /></button>)}</div></div>
        <footer>
          {rec && <button type="button" class="btn danger" onClick={() => { habits.remove(rec.id); toastDeleted('Habit', rec.id); close(); }}>Delete</button>}
          <button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary" disabled={!ok}>Save</button>
        </footer>
      </form>
    </Dialog>
  );
};
