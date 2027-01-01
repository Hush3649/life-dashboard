/** What he burns, what to eat, and where his weight is heading. */
import { useState } from 'preact/hooks';
import { addDays, daysBetween, fmtFull, today } from '../../core/dates';
import { attempt, Dialog, Field, Photo, Segmented } from '../../core/ui';
import { EnergyChart, LineChart } from './charts';
import { autoKcal, fmtNum, foodsOn, goals, logWeight, profile, setProfile, totals, weights, type Life, type Profile } from './data';
import { burnFor, forecasts, kgNow, LIFE, meets, needFor, resting, sessionKcal, usual, type Basis } from './energy';
import { smooth, weightPoints } from './goals';
import { facts, kcalFor } from './live';

const k = (n: number) => fmtNum(Math.round(n / 10) * 10);
export const ProfileForm = ({ close }: { close: () => void }) => {
  const p = profile(), t = today.value, kg0 = kgNow(facts(t)), year = +t.slice(0, 4);
  const inches = p ? Math.round(p.cm / 2.54) : 0;
  const [d, setD] = useState({ units: 'ft' as 'ft' | 'cm', ft: p ? String(Math.floor(inches / 12)) : '', inch: p ? String(inches % 12) : '', cm: p ? String(Math.round(p.cm)) : '', born: p ? String(p.born) : '', sex: p?.sex ?? '', life: p?.life ?? ('light' as Life), kg: kg0 ? String(kg0) : '' });
  const set = (x: Partial<typeof d>) => setD({ ...d, ...x });
  const cm = d.units === 'cm' ? +d.cm : Math.round((+d.ft * 12 + (+d.inch || 0)) * 2.54 * 10) / 10;
  const made: Profile | null = cm >= 120 && cm <= 230 && +d.born > year - 110 && +d.born <= year - 13 ? { cm, born: +d.born, sex: d.sex, life: d.life } : null;
  const save = (e: Event) => {
    e.preventDefault();
    void attempt(() => {
      if (!made) throw new Error(cm >= 120 && cm <= 230 ? 'Check the year you were born' : 'Check your height');
      if (+d.kg !== kg0) logWeight(t, +d.kg);
      setProfile(made);
      close();
    });
  };
  const units = (u: 'ft' | 'cm') => { const i = Math.round(+d.cm / 2.54); set(u === 'cm' ? { units: u, cm: +d.ft ? String(Math.round(cm)) : d.cm } : { units: u, ...(+d.cm ? { ft: String(Math.floor(i / 12)), inch: String(i % 12) } : {}) }); };
  return (
    <Dialog title="About you" onClose={close}>
      <form onSubmit={save}>
        <p class="muted">Used to work out your calories and heart rate zones. It stays in your own dashboard.</p>
        <Segmented label="Height in" value={d.units} options={[{ value: 'ft', label: 'Feet' }, { value: 'cm', label: 'Centimetres' }]} set={units} />
        <div class="row">
          {d.units === 'ft' ? <><Field label="Height (feet)"><input type="number" inputMode="numeric" required min={4} max={7} value={d.ft} onInput={e => set({ ft: e.currentTarget.value })} /></Field><Field label="and inches"><input type="number" inputMode="decimal" step="any" min={0} max={11.9} value={d.inch} onInput={e => set({ inch: e.currentTarget.value })} /></Field></>
            : <Field label="Height (cm)"><input type="number" inputMode="decimal" step="any" required min={120} max={230} value={d.cm} onInput={e => set({ cm: e.currentTarget.value })} /></Field>}
          <Field label="Weight today (kg)"><input type="number" inputMode="decimal" step="any" required min={25} max={350} value={d.kg} onInput={e => set({ kg: e.currentTarget.value })} /></Field>
        </div>
        <div class="row"><Field label="Year you were born"><input type="number" inputMode="numeric" required min={year - 110} max={year - 13} value={d.born} onInput={e => set({ born: e.currentTarget.value })} /></Field>
          <Field label="Sex" hint="The calorie sum uses a different number for each."><select value={d.sex} onChange={e => set({ sex: e.currentTarget.value as Profile['sex'] })}><option value="">Rather not say</option><option value="male">Male</option><option value="female">Female</option></select></Field></div>
        <Field label="A usual day, without exercise" hint="Only used until your watch has measured enough days."><select value={d.life} onChange={e => set({ life: e.currentTarget.value as Life })}>{Object.entries(LIFE).map(([v, [l]]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        {made && +d.kg > 24 && <div class="notice"><p>At complete rest you burn about {k(resting(made, +d.kg, t))} calories a day.</p></div>}
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};

/** Today in numbers, and how they were worked out. */
export const EnergyCard = ({ about, eat }: { about: () => void; eat?: () => void }) => {
  const t = today.value, f = facts(t), u = usual(f, t), need = needFor(f, t, t);
  if (!u || !need) return (
    <section class="card fit-ask"><Photo of="fruit" /><h2>How many calories do you need?</h2><p class="muted">Add your height, weight and age, and this works out what you burn, what to eat, and where your weight is heading.</p><button type="button" class="btn primary" onClick={about}>Add my details</button></section>
  );
  const eaten = totals(foodsOn(t)).kcal, goal = kcalFor(t), b = need.burn, left = goal - eaten;
  const planned = f.ahead.filter(s => s.day === t);
  return (
    <section class="card fit-energy"><Photo of="fruit" />
      <div class="fit-head"><h2>Calories today</h2><button type="button" class="link" onClick={about}>{f.profile ? 'About you' : 'Add my details'}</button></div>
      <div class="fit-stats">
        <p><small>Expected to burn</small><b>{k(b.total)}</b></p>
        <p><small>Burnt so far</small><b>{b.soFar === null ? '–' : fmtNum(b.soFar)}</b></p>
        <p><small>{autoKcal() ? 'To eat' : 'Your target'}</small><b>{fmtNum(goal)}</b></p>
        <p><small>{left < 0 ? 'Over by' : 'Left to eat'}</small><b>{fmtNum(Math.abs(left))}</b></p>
      </div>
      <span class="progress" role="img" aria-label={`Eaten ${fmtNum(eaten)} of ${fmtNum(goal)}`} style={{ '--tint': 'var(--fit-eaten)' }}><i style={{ width: `${Math.min(100, (eaten / goal) * 100)}%` }} /></span>
      <p class="muted">{u.from === 'watch' ? `A day without exercise burns you about ${k(u.base)}, measured by your watch over ${u.days} days.` : `A day without exercise should burn about ${k(u.base)}, worked out from your details until your watch has measured five days.`}
        {b.done > 0 && ` Today's exercise added about ${k(b.done)}.`}{planned.length > 0 && ` ${planned.map(s => s.title).join(' and ')} should add about ${k(planned.reduce((n, s) => n + sessionKcal(s, f, u.rest), 0))}.`}
        {autoKcal() && (need.floored ? ' To stay healthy, the amount to eat never goes below what you burn at rest.' : need.weekly ? ` Eating ${k(Math.abs(need.change))} ${need.change < 0 ? 'less' : 'more'} than you burn heads for your goal at ${fmtNum(Math.abs(need.weekly), 2)} kg a week.` : ' Eating that keeps your weight where it is.')}</p>
      {eat && !eaten && <button type="button" class="btn" onClick={eat}>Log what you have eaten</button>}
    </section>
  );
};

export const EnergyDays = () => {
  const t = today.value, f = facts(t), u = usual(f, t);
  const days = Array.from({ length: 21 }, (_, i) => addDays(t, i - 13)).map(day => {
    const b = burnFor(f, day, t, u), list = foodsOn(day);
    // A past day the watch has nothing for is left out rather than guessed.
    return { day, burnt: b && (b.real || day >= t) ? b.total : null, expected: day >= t, eaten: list.length ? totals(list).kcal : null };
  });
  if (!days.some(d => d.burnt || d.eaten)) return null;
  const week = days.filter(d => d.day >= t).slice(0, 7), sum = week.reduce((n, d) => n + (d.burnt ?? 0), 0);
  const both = days.filter(d => d.day < t && d.burnt && d.eaten), gap = both.length ? both.reduce((n, d) => n + d.eaten! - d.burnt!, 0) / both.length : 0;
  return (
    <section class="card"><h2>Burnt and eaten</h2>
      <p class="muted">{sum > 0 && `The next seven days should burn about ${k(sum)}, or ${k(sum / 7)} a day, counting what is in your plan. `}{both.length > 0 && `On the ${both.length} ${both.length === 1 ? 'day' : 'days'} with both, you ate ${k(Math.abs(gap))} ${gap < 0 ? 'less' : 'more'} than you burnt${both.length > 1 ? ' on average' : ''}.`}</p>
      <EnergyChart days={days} today={t} /></section>
  );
};

const BASIS: Record<Basis, string> = { scales: 'Weigh-ins', food: 'Food and burn', target: 'If I keep to it' };
const WEEKS = [['6', '6 weeks'], ['13', '3 months'], ['26', '6 months']] as const;
export const WeightForecast = ({ about }: { about: () => void }) => {
  const t = today.value, f = facts(t);
  const [weeks, setWeeks] = useState('13');
  const [pick, setPick] = useState<Basis | null>(null);
  const all = forecasts(f, t, +weeks), it = all.find(x => x.basis === pick) ?? all[0];
  const aim = goals.all.find(g => g.data.type === 'weight' && !g.data.doneDay)?.data;
  if (!it) return (
    <section class="card fit-ask"><Photo of="peak" /><h2>Weight forecast</h2><p class="muted">{!weights.all.length ? 'Log your weight once to start.' : 'This needs one of these: four weigh-ins over ten days, five days with your food logged, or a weight goal.'}</p>
      {!f.profile && <button type="button" class="btn" onClick={about}>Add my details</button>}</section>
  );
  const past = weightPoints(weights.all).filter(p => daysBetween(p.day, t) <= Math.max(42, +weeks * 7)), end = it.points.at(-1)!, hit = aim && meets(it.points, aim.target);
  const dots = past.length ? past : weightPoints(weights.all).slice(-1);
  return (
    <section class="card"><div class="fit-head"><h2>Weight forecast</h2><div class="chips fit-wrap">{WEEKS.map(([v, l]) => <button type="button" class="chip" key={v} aria-pressed={weeks === v} onClick={() => setWeeks(v)}>{l}</button>)}</div></div>
      {all.length > 1 && <Segmented label="Forecast from" value={it.basis} options={all.map(x => ({ value: x.basis, label: BASIS[x.basis] }))} set={setPick} />}
      <p class="fit-big"><b class="figure">{fmtNum(end.value, 1)} kg</b> <span class="muted">by {fmtFull(end.day)}</span></p>
      <p class="muted">{it.why} {Math.abs(it.weekly) < 0.05 ? 'Your weight is holding steady.' : `That is about ${fmtNum(Math.abs(it.weekly), 2)} kg ${it.weekly < 0 ? 'down' : 'up'} a week to begin with.`}{aim && (hit ? ` You would reach ${fmtNum(aim.target, 1)} kg around ${fmtFull(hit)}.` : Math.abs(it.points[0].value - aim.target) > 0.2 ? ` At this rate ${fmtNum(aim.target, 1)} kg takes longer than this.` : '')}</p>
      <LineChart name="Weight" dots={dots} line={smooth(dots)} ahead={it.points} goal={aim ? { value: aim.target, label: `Goal ${fmtNum(aim.target, 1)} kg` } : undefined} show={x => `${fmtNum(x, 1)} kg`} />
      <p class="muted">A forecast, not a promise. Day to day, weight swings a kilogram or so with water.</p></section>
  );
};
