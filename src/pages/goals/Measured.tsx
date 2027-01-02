/** Choosing what fills a goal or milestone, and showing where it has got to. */
import { Icon } from '../../core/icons';
import { go } from '../../core/nav';
import { Field } from '../../core/ui';
import { goals as savings } from '../finance/data';
import { MoneyField } from '../finance/parts';
import { goals as fitGoals, plans, SPORTS } from '../fitness/data';
import { liveHabits } from '../habits/data';
import type { Measure } from './data';
import { keyOf, pots, reading, startMeasure } from './measure';

const Group = ({ name, by, list }: { name: string; by: string; list: { id: string; name: string }[] }) => (list.length ? <optgroup label={name}>{list.map(x => <option key={x.id} value={`${by}:${x.id}`}>{x.name}</option>)}</optgroup> : null);
export const MeasureField = ({ value, set }: { value: Measure | null | undefined; set: (m: Measure | null) => void }) => {
  const m = value, num = (label: string, now: number, put: (n: number) => void, max = 9999) => <Field label={label}><input type="number" inputMode="numeric" required min={1} max={max} value={now || ''} onInput={e => put(Math.round(+e.currentTarget.value) || 0)} /></Field>;
  const from = m && 'from' in m && <Field label="Counting from"><input type="date" required value={m.from} onInput={e => set({ ...m, from: e.currentTarget.value })} /></Field>;
  return (
    <>
      <Field label="Fills by itself from" hint={m ? undefined : 'Pick something real, such as a pot or a training plan, and it moves without you ticking anything.'}>
        <select value={keyOf(m)} onChange={e => set(startMeasure(e.currentTarget.value))}>
          <option value="">Its milestones and tasks</option>
          {m && !reading(m) && <option value={keyOf(m)}>Something that was deleted</option>}
          <Group name="Pots and savings accounts" by="pot" list={pots().map(a => ({ id: a.id, name: a.data.name }))} />
          <Group name="Savings goals" by="saving" list={savings.all.map(g => ({ id: g.id, name: g.data.name }))} />
          <Group name="Training plans" by="plan" list={plans.all.map(p => ({ id: p.id, name: p.data.name }))} />
          <Group name="Fitness goals" by="fit" list={fitGoals.all.map(g => ({ id: g.id, name: g.data.title }))} />
          <Group name="Habits" by="habit" list={liveHabits().map(h => ({ id: h.id, name: h.data.title }))} />
          <optgroup label="Counting"><option value="workouts:">Workouts each week</option><option value="protein:">Protein each day</option></optgroup>
        </select>
      </Field>
      {m?.by === 'pot' && <MoneyField key={m.id} label="How much it needs to hold" required value={m.target || null} set={v => set({ ...m, target: v ?? 0 })} />}
      {m?.by === 'habit' && <div class="row">{num('Days to do it on', m.times, times => set({ ...m, times }))}{from}</div>}
      {m?.by === 'workouts' && <><div class="row"><Field label="Sport"><select value={m.sport} onChange={e => set({ ...m, sport: e.currentTarget.value })}><option value="any">Any workout</option>{Object.entries(SPORTS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Field>{num('Times a week', m.aWeek, aWeek => set({ ...m, aWeek }), 21)}</div><div class="row">{num('For how many weeks', m.weeks, weeks => set({ ...m, weeks }), 520)}{from}</div></>}
      {m?.by === 'protein' && <><div class="row">{num('Grams a day', m.least, least => set({ ...m, least }), 999)}{num('On how many days', m.times, times => set({ ...m, times }))}</div>{from}</>}
    </>
  );
};
export const MeasureLine = ({ m }: { m: Measure | null | undefined }) => {
  const r = m && reading(m);
  if (!m) return null;
  return r ? <p class="measured"><Icon of="activity" size={14} /><button type="button" class="link-quiet" onClick={() => go(r.page, r.id)}>{r.text}</button></p> : <p class="measured">What filled this was deleted. Edit it to pick something else.</p>;
};
