/** Comparisons on the page: one workout against earlier ones, and a month against another. The sums are in compare.ts. */
import { useEffect, useState } from 'preact/hooks';
import { fmtShort, today } from '../../core/dates';
import { Icon } from '../../core/icons';
import { go } from '../../core/nav';
import { revision, type Rec } from '../../core/store';
import { CardName, Empty, Segmented } from '../../core/ui';
import { setting } from '../../core/settings';
import { airAt, wantAir } from './air';
import { LineChart } from './charts';
import { against, AGO, blocks, changeIn, liftsAgainst, measures, sentence, similar, standouts, WORD, type Ago, type Change, type Clue } from './compare';
import { burns, fmtNum, foods, fmtSecs, goals, sleeps, steps, trackOf, tracks, weights, workouts, type Workout } from './data';

const gap = (s: number) => (s < 60 ? `${Math.round(s)} seconds` : `${fmtSecs(s)} minutes`);
const Clues = ({ title, list }: { title: string; list: Clue[] }) => (list.length ? <><h4>{title}</h4><ul class="fit-clues">{list.map(c => <li key={c.text}><Icon of={c.push === 'quicker' ? 'trending-up' : 'trending-down'} size={15} />{c.text}</li>)}</ul></> : null);
/** Under a run: how it went against earlier ones of about the same length, and what was different. */
export const RunAgainst = ({ w, open }: { w: Rec<Workout>; open: (id: string) => void }) => {
  const near = { workouts: workouts.all, track: trackOf }, list = similar(w, near);
  useEffect(() => { void wantAir([w, ...list].filter(r => trackOf(r)?.line)); }, [w.id, list.length, tracks.all.length]);
  const a = against(w, { ...near, sleeps: sleeps.all, weights: weights.all, air: airAt });
  if (w.data.sport !== 'run') return null;
  if (!a) return <section class="card"><h3>Against similar runs</h3><p class="muted">No earlier run is close to this distance yet. The next one like it will be compared with this.</p></section>;
  const n = a.runs.length, same = Math.abs(a.by) < 3, quicker = a.by > 0, way = quicker ? 'quicker' : 'slower';
  const withIt = same ? [] : a.clues.filter(c => c.push === way), against_ = same ? [] : a.clues.filter(c => c.push !== way);
  return (
    <section class="card fit-against">
      <h3>Against {n === 1 ? 'your last run like it' : `your last ${n} runs like it`}</h3>
      <p class="fit-say">{same ? 'About the same pace.' : <><b class={quicker ? 'up' : 'down'}>{gap(Math.abs(a.by))} a km {way}</b>{n === 1 && ', though that is one run to go on'}</>}</p>
      {a.fitter !== null && <p>{a.fitter ? 'It took fewer heartbeats for each kilometre, which usually means you are getting fitter.' : 'It took more heartbeats for each kilometre, so it was harder work than usual.'}</p>}
      <div class="fit-two">
        <table class="fit-vs"><thead><tr><th><span class="sr-only">Measure</span></th><th>This run</th><th>{n === 1 ? 'That run' : 'Usually'}</th></tr></thead>
          <tbody>{a.rows.map(r => <tr key={r.name}><th scope="row">{r.name}</th><td class={r.good === null ? '' : r.good ? 'up' : 'down'}>{r.now}{r.good !== null && <span class="sr-only">{r.good ? ', better' : ', worse'}</span>}</td><td>{r.then}</td></tr>)}</tbody></table>
        {a.splits.some(s => s.then !== null) && <table class="fit-vs"><thead><tr><th>Km</th><th>This run</th><th>{n === 1 ? 'That run' : 'Usually'}</th></tr></thead>
          <tbody>{a.splits.map(s => <tr key={s.km}><th scope="row">{s.km}</th><td class={s.then === null || Math.abs(s.now - s.then) < 3 ? '' : s.now < s.then ? 'up' : 'down'}>{fmtSecs(s.now)}</td><td>{s.then === null ? '–' : fmtSecs(s.then)}</td></tr>)}</tbody></table>}
      </div>
      {same ? <Clues title="What was different" list={a.clues} /> : <><Clues title={`Likely why it was ${way}`} list={withIt} /><Clues title="What was working the other way" list={against_} /></>}
      <p class="muted small">{a.clues.length ? 'These are clues from what you have logged, and not proof.' : 'Nothing logged stands out as a reason.'}{a.clues.some(c => /°C|wind|rain/.test(c.text)) && <> Weather is for {setting('weatherPlace').name}, from <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>.</>}</p>
      <details class="fit-table"><summary>Runs compared with</summary><ul class="lines">{a.runs.map(r => <li class="line" key={r.id}><button type="button" onClick={() => open(r.id)}><span>{r.data.title}</span><small>{fmtShort(r.data.day)} {r.data.day.slice(0, 4)}, {fmtNum(r.data.km!, 2)} km</small></button></li>)}</ul></details>
    </section>
  );
};
/** Under a gym session: each lift against the last time. */
export const LiftsAgainst = ({ w }: { w: Rec<Workout> }) => {
  const rows = liftsAgainst(w, workouts.all), kg = (n: number | null) => (n === null ? '–' : `${fmtNum(n, 1)} kg`);
  if (!rows.some(r => r.last !== null)) return null;
  return (
    <section class="card fit-against"><h3>Against the last time</h3><p class="muted">The most you could lift once, estimated from your sets.</p>
      <table class="fit-vs"><thead><tr><th>Exercise</th><th>This time</th><th>Last time</th><th>Best before</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.name}><th scope="row">{r.name}{r.best !== null && r.now > r.best + 0.05 && <small class="fit-pb">Best yet</small>}</th><td class={r.last === null || Math.abs(r.now - r.last) < 0.5 ? '' : r.now > r.last ? 'up' : 'down'}>{kg(r.now)}</td><td>{kg(r.last)}</td><td>{kg(r.best)}</td></tr>)}</tbody></table>
    </section>
  );
};

const changes = (ago: Ago): Change[] => {
  const t = today.value, goal = goals.all.find(g => g.data.type === 'weight' && !g.data.doneDay);
  return measures({ workouts: workouts.all, steps: steps.all, sleeps: sleeps.all, weights: weights.all, burns: burns.all, foods: foods.all, aimKg: goal?.data.target ?? null }, t).map(m => changeIn(m, t, ago));
};
/** An arrow up is an improvement, even where a smaller number is the better one. */
const rising = (c: Change) => c.verdict === 'better' || c.verdict === 'up';
const Mark = ({ c }: { c: Change }) => <span class={`fit-mark ${c.verdict}`}>{(c.verdict === 'better' || c.verdict === 'worse' || c.verdict === 'up' || c.verdict === 'down') && <Icon of={rising(c) ? 'trending-up' : 'trending-down'} size={13} />}{WORD[c.verdict]}</span>;
const AGOS = (Object.keys(AGO) as Ago[]).map(value => ({ value, label: AGO[value].label }));
export const CompareTab = () => {
  const [ago, setAgo] = useState<Ago>('month'), [shown, setShown] = useState('');
  revision.value;
  const t = today.value, list = changes(ago), top = standouts(list, 3);
  if (!list.length) return <Empty title="Nothing to compare yet"><p>Once there are a few weeks of workouts, steps or sleep, this shows what is better and what is worse.</p></Empty>;
  const known = list.filter(c => c.verdict !== 'unknown').length;
  return (
    <>
      <div class="fit-compare-head"><p class="muted">Your last four weeks against</p><Segmented label="Compare with" value={ago} options={AGOS} set={setAgo} /></div>
      <section class="card fit-top"><h2>What stands out</h2>
        {top.length ? <ul>{top.map(c => <li key={c.m.id} class={c.verdict}><Icon of={rising(c) ? 'trending-up' : 'trending-down'} /><p><b>{c.m.name}</b>{sentence(c, ago)}</p></li>)}</ul>
          : <p class="muted">{known ? `Nothing has moved much since ${AGO[ago].text}.` : `Too little was logged ${ago === 'month' ? 'in the four weeks before' : AGO[ago].text} to compare anything.`}</p>}</section>
      <div class="fit-groups">{(['Running', 'Strength', 'Every day'] as const).map(g => {
        const mine = list.filter(c => c.m.group === g), l = [...mine.filter(c => c.verdict !== 'unknown'), ...mine.filter(c => c.verdict === 'unknown')];
        return l.length > 0 && (
          <section class="card" key={g}><h2>{g}</h2>
            <ul class="fit-changes">{l.map(c => {
              const on = shown === c.m.id, points = on ? blocks(c.m, t) : [];
              return <li key={c.m.id}><button type="button" aria-expanded={on} onClick={() => setShown(on ? '' : c.m.id)}><span>{c.m.name}</span><Mark c={c} /><small>{c.now === null ? 'Too little logged lately' : c.m.show(c.now)}{c.now !== null && c.then !== null && `, was ${c.m.show(c.then)}`}</small></button>
                {on && <div class="fit-more"><p>{sentence(c, ago)}</p>{c.m.note && <p class="muted">{c.m.note}</p>}{points.length > 1 ? <LineChart name={c.m.name} dots={points} show={c.m.show} axis={n => c.m.show(n).replace(/ .*/, '')} /> : <p class="muted">There is one month to show so far.</p>}{points.length > 1 && <p class="muted small">Each point is four weeks, over the past year.</p>}</div>}</li>;
            })}</ul></section>
        );
      })}</div>
    </>
  );
};
/** For Home: the three biggest changes on last month. */
const ChangesCard = () => {
  revision.value;
  const top = standouts(changes('month'), 3);
  return (
    <section class="card fit-changed"><div class="fit-head"><h2><CardName>What changed</CardName></h2><button type="button" class="link" aria-label="Open what changed" onClick={() => go('fitness', 'compare')}>Open</button></div>
      {top.length ? <ul>{top.map(c => <li key={c.m.id}><span>{c.m.name}</span><Mark c={c} /><small>{c.m.show(c.now!)}, was {c.m.show(c.then!)}</small></li>)}</ul> : <p class="muted">Nothing has moved much since the four weeks before.</p>}
      <p class="muted small">The last four weeks against the four before</p></section>
  );
};
export const changedCard = { id: 'changed', title: 'What changed', icon: 'chart-line', component: ChangesCard };
export const anyChanges = () => changes('month').some(c => c.verdict !== 'unknown');
