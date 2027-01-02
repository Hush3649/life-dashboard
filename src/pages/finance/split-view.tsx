/** Where the money should go: sliders, what each choice leads to, and what to move on pay day. */
import { signal } from '@preact/signals';
import { fmtFull, fmtMonth, fmtShort, today, type Day } from '../../core/dates';
import { Field, toast } from '../../core/ui';
import type { Part } from '../../core/Parts';
import { advice } from './advice';
import { debtLeft, debts, fin, payPlan, setFin } from './data';
import { money, pounds, type Pence } from './money';
import { Card, MoneyField, Stat, tab } from './parts';
import { applySplit, choices, nextPayDay, outcome, payMoves, places, slide, tickMove, tidy, untickMove, type Outcome, type Row, type Shares } from './split';

/** What is being tried out. Null follows what is in use, or the suggestion. */
const draft = signal<{ amount: Pence; parts: Shares } | null>(null);
const unitOf = () => (payPlan() ? 'pay day' : 'month');
/** Shows a section of the tab being opened. */
export const showPart = (id: string) => setTimeout(() => document.querySelector(`[data-part="${id}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60);
const when = (d: Day | null) => (d ? fmtMonth(d) : 'Not in 30 years');
const Slide = ({ r, n, each, done, set }: { r: Row; n: number; each: Pence; done: Day | null; set: (n: number) => void }) => {
  const late = !!(r.by && (!done || done > r.by)), dear = r.id === 'debt' ? Math.max(0, ...debts.all.filter(d => debtLeft(d) > 0).map(d => d.data.apr)) : 0, rate = fin('savingsRate');
  return (
    <li class="split-row">
      <p class="split-name"><b>{r.name}</b><small>{r.id === 'debt' ? `${money(r.target!)} owed` : r.target === null ? 'No end, for whatever comes' : `${money(r.have)} of ${money(r.target)}`}</small></p>
      <label class="split-slide"><input type="range" aria-label={`${r.name}, share of the money`} min={0} max={100} step={5} value={n} aria-valuetext={`${n}%, ${money(each)}`} onInput={e => set(+e.currentTarget.value)} /><output>{n}%</output></label>
      <p class="split-gets"><b>{money(each)}</b><small class={late ? 'late' : ''}>{r.target === null ? `next ${unitOf()}` : `${r.id === 'debt' ? 'Clear' : 'Full'}: ${when(done)}${late ? `, after ${fmtShort(r.by!)}` : ''}`}</small></p>
      {r.regular > 0 && r.target !== null && <p class="muted small split-note">{money(r.regular)} of that is the regular amount you already set.</p>}
      {dear > 0 && <p class="muted small split-note">£100 paid early saves about {pounds(dear * 100)} a year in interest.{rate > 0 ? ` In savings it would earn ${pounds(rate * 100)}.` : ''}</p>}
    </li>
  );
};
const same = (a: Shares, b: Shares) => Object.keys({ ...a, ...b }).every(k => (a[k] ?? 0) === (b[k] ?? 0));
const lastGoal = (o: Outcome, rows: Row[]) => { const l = rows.filter(r => r.id.startsWith('goal:')).map(r => o.done[r.id]); return l.length ? (l.some(d => !d) ? null : l.sort().at(-1)!) : undefined; };

const SplitCards = () => {
  const t = today.value, { rows, need } = places(t), used = fin('split'), opts = choices(rows), a = advice(t, 'steady'), can = a?.each ?? 0;
  const amount = draft.value?.amount ?? used?.amount ?? can, parts = tidy(draft.value?.parts ?? used?.parts ?? opts[0].parts, rows), unit = unitOf();
  const o = outcome(t, rows, amount, parts), set = (x: Partial<{ amount: Pence; parts: Shares }>) => { draft.value = { amount, parts, ...x }; };
  const saved = !!used && used.amount === amount && same(tidy(used.parts, rows), parts), from = nextPayDay(t), hasDebt = rows.some(r => r.id === 'debt'), hasBuffer = rows.some(r => r.id === 'buffer'), hasGoals = rows.some(r => r.id.startsWith('goal:'));
  const results = opts.map(c => ({ c, o: outcome(t, rows, amount, c.parts) }));
  const keep = () => { const undo = applySplit(t, amount, parts); draft.value = null; toast(`In your forecast from ${fmtShort(fin('split')!.since)}`, { label: 'Undo', run: undo }); };
  const stop = () => { setFin('split', null); draft.value = null; toast('Plan stopped', { label: 'Undo', run: () => setFin('split', used) }); };
  return (
    <div class="stack">
      <section class="card fin-card split">
        <div class="split-top"><MoneyField label={`To put aside each ${unit}`} value={amount || null} set={p => set({ amount: Math.max(0, p ?? 0) })} hint={can > 0 ? `About ${pounds(can)} looks possible if you trim as above.` : 'Nothing is spare yet, so this is only to try things out.'} />
          <div class="chips" role="group" aria-label="Starting points">{opts.map(c => <button type="button" class="chip" key={c.id} aria-pressed={same(c.parts, parts)} onClick={() => set({ parts: c.parts })}>{c.name}</button>)}</div></div>
        <ul class="split-rows">{rows.map(r => <Slide key={r.id} r={r} n={parts[r.id] ?? 0} each={o.each[r.id] ?? 0} done={o.done[r.id]} set={n => set({ parts: slide(parts, r.id, n) })} />)}</ul>
        {need.length > 0 && <p class="notice">{need.map(g => g.title).join(', ')} {need.length === 1 ? 'needs an amount' : 'need amounts'} before money can go to {need.length === 1 ? 'it' : 'them'}. <button type="button" class="link" onClick={() => showPart('goals')}>Set {need.length === 1 ? 'it' : 'them'}</button></p>}
        <div class="stats">
          <Stat label="Put by in a year" value={pounds(o.year)} note={o.earned > 0 ? `and about ${pounds(o.earned)} interest` : undefined} />
          {hasBuffer && <Stat label="Buffer full" value={when(o.done.buffer)} />}
          {o.debt && <Stat label="Debt free" value={o.debt.day ? when(o.debt.day) : 'Not at this rate'} note={o.debt.less === null ? undefined : o.debt.less > 0 ? `${money(o.debt.less)} less interest` : `${money(o.debt.interest)} interest to pay`} />}
        </div>
        <p class="muted small">When one is full, its share moves on to the others.{!hasDebt && <> You have no debts here. If you add one, it joins in with its interest. <button type="button" class="link" onClick={() => { tab.value = 'earnings'; }}>Add a debt</button></>}</p>
        <div class="buttons"><button type="button" class="btn primary" disabled={saved || !amount} onClick={keep}>{saved ? 'In use' : used ? 'Change to this' : 'Use this plan'}</button>{used && <button type="button" class="btn" onClick={stop}>Stop using it</button>}{draft.value && !saved && used && <button type="button" class="btn" onClick={() => { draft.value = null; }}>Back to mine</button>}</div>
        <p class="muted small">{saved ? `It counts in your forecast, and Overview lists what to move each ${unit}.` : `Using it sets the money aside in your forecast from ${fmtFull(from)} and lists what to move each ${unit}.`} It never moves anything in your bank.</p>
      </section>
      {amount > 0 && opts.length > 1 && <Card title="The choices side by side">
        <div class="table-x"><table><thead><tr><th scope="col">With {money(amount)} each {unit}</th>{hasBuffer && <th scope="col">Buffer full</th>}{hasDebt && <><th scope="col">Debt free</th><th scope="col">Interest</th></>}{hasGoals && <th scope="col">All goals done</th>}<th scope="col">Put by in a year</th></tr></thead>
          <tbody>{results.map(({ c, o }) => { const g = lastGoal(o, rows); return <tr key={c.id}><th scope="row"><button type="button" class="link" onClick={() => set({ parts: c.parts })}>{c.name}</button><small class="block muted">{c.why}</small></th>{hasBuffer && <td>{when(o.done.buffer)}</td>}{hasDebt && <><td>{o.debt?.day ? when(o.debt.day) : 'Not at this rate'}</td><td>{o.debt ? (o.debt.day ? money(o.debt.interest) : 'Keeps growing') : ''}</td></>}{hasGoals && <td>{when(g ?? null)}</td>}<td>{pounds(o.year)}</td></tr>; })}</tbody></table></div>
        <details><summary>Interest on savings</summary><Field label="What your savings earn a year (%)" hint="Used to compare saving with paying off a debt."><input inputMode="decimal" value={fin('savingsRate') || ''} placeholder="0" onChange={e => setFin('savingsRate', Math.max(0, Math.min(20, +e.currentTarget.value || 0)))} /></Field></details>
        <p class="muted small">This does the sums. Which matters most is up to you.</p>
      </Card>}
    </div>
  );
};
export const splitPart = (): Part => ({ id: 'split', title: 'Where should it go?', head: true, el: <SplitCards /> });

/** What to move on pay day, ticked off as it is done. Without a plan, it offers to make one. */
export const MovesCard = ({ open }: { open: () => void }) => {
  const t = today.value, m = payMoves(t);
  if (!m) { const a = advice(t, 'steady'); return <Card title="Where it should go" action={<button type="button" class="link" onClick={open}>Decide</button>}><p>{a && a.each > 0 ? <>Share out the {money(a.each)} you could save each {a.unit} between {places(t).rows.slice(0, 3).map(r => r.name).join(', ')}.</> : 'Try an amount, and see when each goal would be done.'}</p><button type="button" class="btn self-start" onClick={open}>Share it out</button></Card>; }
  const done = m.started && m.left === 0;
  return (
    <Card title={m.started ? `To move for ${fmtShort(m.period)}` : `From ${fmtShort(m.period)}`} action={<button type="button" class="link" onClick={open}>Change</button>}>
      <ul class="moves">{m.list.map(x => <li key={x.row}>{m.started ? <label><input type="checkbox" checked={!!x.rec || x.bank} disabled={x.bank} onChange={() => { if (x.rec) { const back = untickMove(x.rec); toast('Put back', { label: 'Undo', run: back }); } else { const r = tickMove(t, m.period, x); toast(`${money(x.amount)} to ${x.name} noted`, { label: 'Undo', run: () => untickMove(r) }); } }} /><span>{x.name}{x.bank && <small class="block muted">Seen in your payments</small>}</span><b>{money(x.amount)}</b></label> : <p><span>{x.name}</span><b>{money(x.amount)}</b></p>}</li>)}</ul>
      <p class="muted small">{done ? 'All moved. Well done.' : m.started ? 'Move it in your bank, then tick it here.' : `This is what to move on your next ${unitOf()}.`}</p>
    </Card>
  );
};
/** Where money could be saved, biggest first, with the way to what it should be used for. */
export const SaveShort = ({ open }: { open: () => void }) => {
  const a = advice(today.value, 'steady');
  return (
    <Card title="Where you can save" action={<button type="button" class="link" onClick={open}>All of it</button>}>
      {a ? <>{a.trim > 0 ? <p><b class="hero-sm">{pounds(a.trim)}</b> <span class="muted">a month, by spending like your quieter weeks</span></p> : <p class="muted">Your everyday spending is steady, so nothing stands out to trim.</p>}
        <ul class="cmp-short">{a.cuts.slice(0, 3).map(c => <li key={c.id}><span>{c.name}{c.shops[0] && <small class="block muted">Mostly {c.shops[0].name}</small>}</span><b>{pounds(c.save)}</b></li>)}</ul>
        {a.free < 0 && <p class="muted small">The first {pounds(-a.free)} only closes the gap between what comes in and goes out.</p>}</> : <p class="muted">This needs your pay and four weeks of payments.</p>}
    </Card>
  );
};
