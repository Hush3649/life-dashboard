/** The Compare tab, and the short version of it for Overview and Home. */
import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { fmtFull, fmtMonth, fmtShort, today } from '../../core/dates';
import { go } from '../../core/nav';
import { CardName, Empty, Segmented } from '../../core/ui';
import { Icon } from '../../core/icons';
import { Parts } from '../../core/Parts';
import { allCategories, entries, payPlan } from './data';
import { calledOf, compare, firstDay, inWords, trend, trendSays, verdict, type Against, type Change, type Comparison, type Metric, type Sums, type Verdict } from './compare';
import { money, pounds, type Pence } from './money';
import type { PeriodMode } from './pay';
import { Card, finding, importing, tab } from './parts';
import { StepChart } from './charts';

const AGAINST: { value: Against; label: string }[] = [{ value: 'last', label: 'Last one' }, { value: 'three', label: 'Three ago' }, { value: 'year', label: 'A year ago' }];
/** Pay is what sets the rhythm of the money, so pay periods come first. Months are there for bills. */
const mode = signal<PeriodMode>('pay');
const modeNow = (): PeriodMode => (payPlan() ? mode.value : 'month');
const ICONS = { better: 'trending-down', worse: 'trending-up' } as const, SAYS: Record<Verdict, string> = { better: 'Improving', worse: 'Slipping', same: 'Steady' };
/** A word as well as a colour, so it can be read without seeing either colour. */
const Mark = ({ is, up }: { is: Verdict; up?: boolean }) => <span class={`cmp-mark ${is}`}>{is !== 'same' && <Icon of={up === undefined ? ICONS[is] : up ? 'trending-up' : 'trending-down'} size={14} />}{SAYS[is]}</span>;
const more = (d: Pence) => (Math.abs(d) < 100 ? 'No change' : `${pounds(Math.abs(d))} ${d > 0 ? 'more' : 'less'}`);
const ROWS: { id: keyof Sums; name: string; /** Whether less of it is good news. Null when it is neither. */ less: boolean | null; note: string }[] = [
  { id: 'everyday', name: 'Everyday spending', less: true, note: 'What you choose from day to day' },
  { id: 'fixed', name: 'Bills and regular payments', less: null, note: 'Moves with the days they fall on' },
  { id: 'in', name: 'Money in', less: false, note: '' },
  { id: 'saved', name: 'Put into savings', less: false, note: 'What went in, less what came out' },
  { id: 'kept', name: 'In, less out', less: false, note: '' },
];
const seeShop = (name: string) => { finding.value = name; tab.value = 'expenses'; document.querySelector('main')?.scrollTo({ top: 0 }); };
const Why = ({ c, top }: { c: Change; top: Pence }) => (
  <li class="why">
    <p class="why-head"><b>{c.name}</b><span>{more(c.diff)}</span></p>
    <span class="track"><i class={c.diff > 0 ? 'up' : ''} style={{ width: `${Math.max(3, (Math.abs(c.diff) / top) * 100)}%` }} /></span>
    <ul>{c.reasons.slice(0, 3).map(r => <li key={r.key}><button type="button" onClick={() => seeShop(r.name)}><span>{r.name}<small class="block">{r.why}</small></span><small>{more(r.diff)}</small></button></li>)}</ul>
  </li>
);
const SHOWN = 4;
const WhyCard = ({ title, list, none }: { title: string; list: Change[]; none: string }) => {
  const [all, setAll] = useState(false), top = Math.max(1, ...list.map(c => Math.abs(c.diff)));
  return <Card title={title}>{list.length ? <ul class="whys">{list.slice(0, all ? 20 : SHOWN).map(c => <Why key={c.id} c={c} top={top} />)}</ul> : <p class="muted">{none}</p>}{list.length > SHOWN && !all && <button type="button" class="link" onClick={() => setAll(true)}>Show {list.length - SHOWN} more</button>}</Card>;
};
const Missing = ({ c, against }: { c: Comparison; against: Against }) => (
  <section class="card fin-card"><h2>Nothing to compare with yet</h2>
    <p>That needs payments from {fmtFull(c.then.from)}, and yours start on {fmtFull(c.missing!)}.{against !== 'last' && ' Try the last one, or add an older bank statement to fill the gap.'} Payments you already have are not added twice.</p>
    <p><button type="button" class="btn" onClick={() => { importing.value = true; }}>Import an older statement</button></p></section>
);
export const Compare = () => {
  const t = today.value, m = modeNow();
  const [back, setBack] = useState(0), [against, setAgainst] = useState<Against>('last'), [metric, setMetric] = useState<Metric>('everyday');
  if (!entries.value.length) return <Empty title="Nothing to compare yet"><p>Once there are payments here, this shows what changed from one pay period to the next, and why.</p><button type="button" class="btn primary" onClick={() => { importing.value = true; }}>Import a statement</button></Empty>;
  const c = compare(t, m, against, back), said = inWords(c, against, m), first = firstDay()!, one = m === 'pay' ? 'pay period' : 'month';
  const up = c.changes.filter(x => x.diff >= 500), down = c.changes.filter(x => x.diff <= -500);
  const row = ROWS.find(r => r.id === metric), steps = trend(t, m, metric), over = trendSays(steps, row ? row.less !== false : true, one);
  const names = [...ROWS.map(r => ({ id: r.id as Metric, name: r.name })), { id: 'out' as Metric, name: 'All spending' }], name = names.find(n => n.id === metric)?.name ?? allCategories().find(x => `cat:${x.id}` === metric)?.name ?? '';
  const thenName = c.day ? `${fmtShort(c.then.from)}, same ${c.day} ${c.day === 1 ? 'day' : 'days'}` : c.then.label;
  return (
    <>
      <div class="period cmp-pick">
        <button type="button" class="btn" aria-label="Earlier" disabled={c.now.from <= first} onClick={() => setBack(back + 1)}><Icon of="left" size={14} /></button>
        <h2>{c.now.label}</h2>
        <button type="button" class="btn" aria-label="Later" disabled={back === 0} onClick={() => setBack(back - 1)}><Icon of="right" size={14} /></button>
        <Segmented label="Compare with" value={against} options={AGAINST} set={setAgainst} />
        {payPlan() && <Segmented label="Show by" value={m} options={[{ value: 'pay', label: 'Pay period' }, { value: 'month', label: 'Month' }]} set={v => { mode.value = v; setBack(0); }} />}
      </div>
      <Parts page="finance:compare" list={[
        c.missing ? { id: 'answer', title: 'How you are doing', el: <Missing c={c} against={against} /> } : { id: 'answer', title: 'How you are doing', el: <section class="card fin-card">
          <p class="cmp-say"><Mark is={said.is} /><b>{said.text}</b></p>
          <table class="cmp-table"><thead><tr><th scope="col" /><th scope="col">{c.day ? `Day ${c.day} of ${c.days}` : c.now.label}</th><th scope="col">{thenName}</th><th scope="col">Change</th></tr></thead>
            <tbody>{ROWS.map(r => {
              const a = c.a[r.id], b = c.b[r.id], is = r.less === null ? 'same' : verdict(a, b, r.less);
              return <tr key={r.id}><th scope="row">{r.name}{r.note && <small class="block muted">{r.note}</small>}</th><td>{money(a)}</td><td class="muted">{money(b)}</td><td class={is}>{more(a - b)}</td></tr>;
            })}</tbody></table>
          <p class="muted small">{c.day ? `This ${one} is still running, so both sides stop at day ${c.day}. ` : ''}Everyday spending leaves out bills, debts and regular payments to people.</p>
        </section> },
        !c.missing && { id: 'why', title: 'Why it changed', head: true, el: <div class="cards">
          <WhyCard title="What went up" list={up} none="Nothing went up by more than £5." />
          <WhyCard title="What came down" list={down} none="Nothing came down by more than £5." />
        </div> },
        { id: 'time', title: 'Over time', el: <Card title="Over time" action={<select class="cmp-what" aria-label="What to follow" value={metric} onChange={e => setMetric(e.currentTarget.value as Metric)}><optgroup label="Totals">{names.map(n => <option key={n.id} value={n.id}>{n.name}</option>)}</optgroup><optgroup label="Categories">{allCategories().filter(x => x.kind === 'spend' && entries.value.some(e => e.cat === x.id)).map(x => <option key={x.id} value={`cat:${x.id}`}>{x.name}</option>)}</optgroup></select>}>
          {steps.length > 1 ? <>
            {over && <p class="cmp-say"><Mark is={over.is} up={row?.less === false ? over.is === 'better' : undefined} /><span>{over.text}</span></p>}
            <StepChart label={`${name}, for each ${one}`} bars={steps.map(s => ({ label: m === 'pay' ? fmtShort(s.from) : fmtMonth(s.from).slice(0, 3), full: s.label, value: s.value, faint: s.running }))} />
            <p class="muted small">{steps.at(-1)!.running ? 'The pale bar is still running. ' : ''}{steps.filter(s => !s.running).length > 1 ? 'The dashed line is the average of the whole ones. ' : ''}Payments start on {fmtFull(first)}, so part periods before the first whole one are left out.</p>
            <details class="done-list"><summary>Show as a table</summary><table><thead><tr><th>{m === 'pay' ? 'Pay period' : 'Month'}</th><th>{name}</th></tr></thead><tbody>{[...steps].reverse().map(s => <tr key={s.from}><td>{s.label}{s.running ? ', so far' : ''}</td><td>{money(s.value)}</td></tr>)}</tbody></table></details>
          </> : <p class="muted">There is one {one} of payments so far. This fills in as more go by, or <button type="button" class="link" onClick={() => { importing.value = true; }}>import an older statement</button>.</p>}
        </Card> },
      ]} />
    </>
  );
};
/** The latest comparison there is enough for: the running period, or the last whole one in its first days. */
const latest = () => {
  const t = today.value, m = modeNow(), now = compare(t, m, 'last');
  const c = now.day !== null && now.day < 4 ? compare(t, m, 'last', 1) : now;
  return c.missing ? (now.missing ? null : { c: now, m }) : { c, m };
};
/** The verdict and the three biggest reasons. */
export const CompareShort = () => {
  const l = entries.value.length ? latest() : null;
  if (!l) return <p class="muted">This needs two whole {modeNow() === 'pay' ? 'pay periods' : 'months'} of payments.</p>;
  const said = inWords(l.c, 'last', l.m), why = l.c.changes.filter(x => Math.abs(x.diff) >= 500 && x.id !== 'bills').slice(0, 3);
  return (
    <>
      <p class="cmp-say"><Mark is={said.is} /><span>{said.text}</span></p>
      {why.length > 0 && <ul class="cmp-short">{why.map(x => <li key={x.id}><span>{x.name}{x.reasons[0] && <small class="block muted">Mostly {x.reasons[0].name}</small>}</span><b>{more(x.diff)}</b></li>)}</ul>}
      <p class="muted small">{l.c.now.label}{l.c.day ? `, day ${l.c.day} of ${l.c.days}` : ''}, against {calledOf('last', l.m)}.</p>
    </>
  );
};
export const CompareCard = () => (
  <section class="card fin-card"><header><h2><CardName>Am I improving?</CardName></h2><button type="button" class="link" onClick={() => { tab.value = 'compare'; go('finance'); }}>Why</button></header><CompareShort /></section>
);
