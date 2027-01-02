import { useState } from 'preact/hooks';
import { addDays, daysBetween, fmtFull, fmtMonth, fmtShort, today } from '../../core/dates';
import { Empty, Field, openMenu, toast, toastDeleted } from '../../core/ui';
import { Icon } from '../../core/icons';
import { Parts } from '../../core/Parts';
import type { Rec } from '../../core/store';
import { emit } from '../../core/bus';
import { accounts, entries, goalEntries, goals, goalSaved, mainPay, payPlan, putBy, type Goal } from './data';
import { goalPlan } from './sums';
import { money, pounds, type Pence } from './money';
import { nextExtra } from './pay';
import { Blocks, Card, FormDialog, MoneyField, MoneyLog, Stat } from './parts';
import { LineChart } from './charts';
import { useAdvice } from './advise';
import { goals as lifeGoals, type Goal as LifeGoal } from '../goals/data';
import { filledBySaving, nextFor } from '../goals/Glance';
import { moneyGoals } from './life-goals';
import { go } from '../../core/nav';

/** "Build a £1,500 cushion" already says how much. */
const sumIn = (title: string): Pence => { const m = title.match(/£\s?([\d,]+(?:\.\d{1,2})?)(k\b)?/i); return m ? Math.round(Number(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1) * 100) || 0 : 0; };

const GoalEditor = ({ rec, life, close }: { rec?: Rec<Goal>; /** The goal from the Goals page this is the money for. */ life?: Rec<LifeGoal>; close: () => void }) => {
  const [d, setD] = useState<Goal>(rec?.data ?? { name: life?.data.title ?? '', target: life ? sumIn(life.data.title) : 0, start: 0, startDay: today.peek(), by: life?.data.target ?? null, regular: 0, pot: null });
  const [target, setTarget] = useState<Pence | null>(d.target || null), [start, setStart] = useState<Pence | null>(d.start || null), [regular, setRegular] = useState<Pence | null>(d.regular || null);
  const set = (x: Partial<Goal>) => setD({ ...d, ...x });
  const pots = [...new Map(entries.value.filter(e => e.kind === 'move').map(e => [e.key, e.shown])).entries()];
  const plan = target ? goalPlan({ target, by: d.by, regular: regular ?? 0 }, rec ? goalSaved(rec) - rec.data.start + (start ?? 0) : start ?? 0, today.value) : null;
  const unit = payPlan() ? 'pay day' : 'month';
  const save = () => {
    if (!d.name.trim() || !target) return;
    const data = { ...d, name: d.name.trim(), target, start: start ?? 0, regular: regular ?? 0 };
    if (rec) goals.patch(rec.id, data);
    else { const made = goals.add(data); if (life) lifeGoals.patch(life.id, { measure: { by: 'saving', id: made.id } }); }
    close();
  };
  return (
    <FormDialog title={rec ? 'Edit goal' : life ? 'How much do you need?' : 'New savings goal'} close={close} save={save} remove={rec && (() => { goals.remove(rec.id); toastDeleted('Goal', rec.id); })}>
      <Field label="What for?"><input required autofocus={!rec} value={d.name} placeholder="A week in the Lakes" onInput={e => set({ name: e.currentTarget.value })} /></Field>
      <div class="row"><MoneyField label="Target" required value={target} set={setTarget} /><MoneyField label={rec ? 'Saved at the start' : 'Saved so far'} value={start} set={setStart} /></div>
      <div class="row">
        <Field label="Ready by (optional)"><input type="date" value={d.by ?? ''} onInput={e => set({ by: e.currentTarget.value || null })} /></Field>
        <MoneyField label={`Put aside each ${unit}`} value={regular} set={setRegular} hint={plan?.need ? `${money(plan.need)} each ${unit} gets you there in time.` : plan?.done ? `Done around ${fmtMonth(plan.done)}.` : undefined} />
      </div>
      {pots.length > 0 && <Field label="Count transfers to" hint="Money moved to this pot or account on your statements is added by itself."><select value={d.pot ?? ''} onChange={e => set({ pot: e.currentTarget.value || null, ...(rec ? {} : { startDay: today.peek() }) })}><option value="">Nothing, I will add it myself</option>{pots.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Field>}
    </FormDialog>
  );
};
const AddTo = ({ rec, close }: { rec: Rec<Goal>; close: () => void }) => {
  const [amount, setAmount] = useState<Pence | null>(rec.data.regular || null);
  const [day, setDay] = useState(today.peek());
  const [out, setOut] = useState(false);
  const save = () => {
    if (!amount) return;
    const before = goalSaved(rec);
    goalEntries.add({ goal: rec.id, day, amount: out ? -amount : amount, note: '' });
    const after = goalSaved(rec);
    const reached = before < rec.data.target && after >= rec.data.target;
    emit('activity', { type: reached ? 'saving.reached' : out ? 'saving.taken' : 'saving.added', label: rec.data.name });
    if (reached) toast(`${rec.data.name} is fully saved. Well done.`);
    close();
  };
  return (
    <FormDialog title={rec.data.name} close={close} save={save} yes={out ? 'Take out' : 'Add'}>
      <div class="row"><MoneyField label="Amount" required value={amount} set={setAmount} /><Field label="Date"><input type="date" required value={day} onInput={e => setDay(e.currentTarget.value)} /></Field></div>
      <label class="toggle"><span>I am taking money out</span><input type="checkbox" role="switch" checked={out} onChange={e => setOut(e.currentTarget.checked)} /></label>
    </FormDialog>
  );
};
const Entries = ({ rec, edit, close }: { rec: Rec<Goal>; edit: () => void; close: () => void }) => {
  const rows = goalEntries.all.filter(e => e.data.goal === rec.id).map(e => ({ id: e.id, day: e.data.day, amount: e.data.amount, note: e.data.note })).sort((a, b) => b.day.localeCompare(a.day));
  return (
    <MoneyLog title={`Added to ${rec.data.name}`} rows={rows} both save={(id, d) => goalEntries.patch(id, d)} remove={id => { goalEntries.remove(id); toastDeleted('Entry', id); }} close={close}>
      {!rows.length && <p class="muted">Nothing added by hand yet.</p>}
      <p class="muted small">{rec.data.start > 0 && <>It started with {money(rec.data.start)}. <button type="button" class="link" onClick={() => { close(); edit(); }}>Change that</button> </>}{rec.data.pot && 'Transfers from your bank are counted as well, and change with your payments.'}</p>
    </MoneyLog>
  );
};
export const Savings = () => {
  const t = today.value, more = useAdvice();
  const [edit, setEdit] = useState<string | 'new' | null>(null), [adding, setAdding] = useState<string | null>(null), [looking, setLooking] = useState<string | null>(null), [pricing, setPricing] = useState<string | null>(null);
  const list = [...goals.all].sort((a, b) => a.createdAt - b.createdAt);
  const mine = moneyGoals().filter(x => !x.saving), inPots = mine.filter(x => x.pot), lifeRec = pricing ? lifeGoals.get(pricing) : undefined;
  const plan = payPlan(), extra = plan && nextExtra(plan, t), pay = mainPay();
  const open = list.filter(g => goalSaved(g) < g.data.target);
  // Savings over the last year, month by month, from the goals and everything added to them.
  const moves = list.flatMap(g => [{ day: g.data.startDay, amount: g.data.start }, ...goalEntries.all.filter(e => e.data.goal === g.id).map(e => e.data), ...(g.data.pot ? entries.value.filter(x => x.key === g.data.pot && x.day > g.data.startDay).map(x => ({ day: x.day, amount: -x.amount })) : [])]);
  const weeks = [...Array(53).keys()].map(i => addDays(t, (i - 52) * 7));
  const first = moves.reduce((m, x) => (x.day < m ? x.day : m), t), shown = weeks.filter(w => w >= addDays(first, -7));
  const editRec = edit && edit !== 'new' ? goals.get(edit) : undefined, addRec = adding ? goals.get(adding) : undefined, lookRec = looking ? goals.get(looking) : undefined;
  return (
    <>
      {list.length + inPots.length > 0 && <div class="stats">
        <Stat label="Saved towards goals" value={money(list.reduce((n, g) => n + goalSaved(g), 0) + inPots.reduce((n, x) => n + (x.saved ?? 0), 0))} note={`of ${pounds(list.reduce((n, g) => n + g.data.target, 0) + inPots.reduce((n, x) => n + (x.target ?? 0), 0))}`} />
        {putBy() !== 0 && <Stat label="In savings accounts" value={money(putBy())} />}
        {open.some(g => g.data.regular) && <Stat label={`Set aside each ${plan ? 'pay day' : 'month'}`} value={money(open.reduce((n, g) => n + g.data.regular, 0))} />}
      </div>}
      <Parts page="finance:savings" list={[
      { id: 'goals', title: 'Your savings goals', head: true, action: list.length + mine.length > 0 && <button type="button" class="link" onClick={() => setEdit('new')}>New goal</button>, el: <>
      {extra && pay && open[0] && <p class="notice">Your extra pay in {fmtMonth(extra.month)} is about {money(pay.data.amount)}. On its own it would {pay.data.amount >= open[0].data.target - goalSaved(open[0]) ? 'finish' : 'move on'} {open[0].data.name}{pay.data.amount < open[0].data.target - goalSaved(open[0]) && ` by ${Math.round((pay.data.amount / open[0].data.target) * 100)}%`}.</p>}
      <div class="cards">{list.map(g => {
        const saved = goalSaved(g), p = goalPlan(g.data, saved, t), part = saved / g.data.target, full = saved >= g.data.target;
        const menu = (e: MouseEvent) => openMenu(e, [{ label: 'Edit', run: () => setEdit(g.id) }, { label: 'What I have added', run: () => setLooking(g.id) }, { label: 'Delete', danger: true, run: () => { goals.remove(g.id); toastDeleted('Goal', g.id); } }], g.data.name);
        return (
          <section class={`card goal ${full ? 'full' : ''}`} key={g.id} id={`rec-${g.id}`} onContextMenu={menu}>
            <header><h2><button type="button" onClick={() => setEdit(g.id)}>{g.data.name}</button></h2><button type="button" class="icon-btn" aria-label={`More for ${g.data.name}`} onClick={menu}><Icon of="dots" size={16} /></button></header>
            <p class="goal-sum"><b>{money(saved)}</b> <span class="muted">of {money(g.data.target)}</span></p>
            <Blocks part={part} label={`${Math.floor(part * 100)}% saved`} />
            <p class="muted small">{full ? 'Fully saved.' : <>{Math.floor(part * 100)}%. {p.done ? `On course for ${fmtMonth(p.done)}` : 'Set a regular amount to see when it will be ready'}{g.data.by ? `, wanted by ${fmtFull(g.data.by)}` : ''}.{!full && g.data.by && g.data.by >= t ? ` ${daysBetween(t, g.data.by)} days to go.` : ''}{p.need && (p.late || !p.done) ? <b class="late"> Needs {money(p.need)} each {p.unit}.</b> : ''}</>}</p>
            <div class="buttons">{!full && <button type="button" class="btn" onClick={() => setAdding(g.id)}><Icon of="plus" size={12} />Add money</button>}{goalEntries.all.some(e => e.data.goal === g.id) && <button type="button" class="btn" onClick={() => setLooking(g.id)}>History</button>}{filledBySaving(g.id) && <button type="button" class="btn" onClick={() => go('goals', filledBySaving(g.id)!.id)}>See its path</button>}</div>
          </section>
        );
      })}{mine.map(({ id, saved, target, pot, by: until }) => {
        const g = lifeGoals.get(id)!, part = target ? Math.max(0, (saved ?? 0) / target) : 0, open = () => go('goals', id);
        const menu = (e: MouseEvent) => openMenu(e, [{ label: 'Open on the Goals page', run: open }, ...(pot ? [] : [{ label: 'Set an amount', run: () => setPricing(g.id) }])], g.data.title);
        return (
          <section class={`card goal ${part >= 1 ? 'full' : ''}`} key={g.id} id={`rec-${g.id}`} onContextMenu={menu}>
            <header><h2><button type="button" onClick={open}>{g.data.title}</button></h2><button type="button" class="icon-btn" aria-label={`More for ${g.data.title}`} onClick={menu}><Icon of="dots" size={16} /></button></header>
            {pot ? <><p class="goal-sum"><b>{money(saved ?? 0)}</b> <span class="muted">of {money(target ?? 0)}</span></p><Blocks part={part} label={`${Math.floor(part * 100)}% saved`} /></> : <p class="muted">No amount set yet, so its savings can't be followed.</p>}
            <p class="muted small">{pot ? `${part >= 1 ? 'Fully saved' : `${Math.floor(part * 100)}%`}, in ${accounts.get(pot)?.data.name}.` : `${nextFor(g).text}.`}{until && until >= t ? ` ${daysBetween(t, until)} days to go.` : ''}</p>
            <div class="buttons">{!pot && <button type="button" class="btn primary" onClick={() => setPricing(g.id)}>Set an amount</button>}<button type="button" class="btn" onClick={open}>See its path</button></div>
          </section>
        );
      })}</div>
      {!list.length && !mine.length && <Empty title="Nothing to save for yet"><p>Set a target and a date, and see what each pay day needs to put in.</p><button type="button" class="btn primary" onClick={() => setEdit('new')}>New savings goal</button></Empty>}</> },
      ...more,
      shown.length > 3 && { id: 'time', title: 'Saved over time', el: <Card title="Saved over time"><LineChart label="Total saved, week by week" lines={[{ name: 'Saved', points: shown.map(w => moves.filter(m => m.day <= w).reduce((n, m) => n + m.amount, 0)) }]} x={i => fmtShort(shown[i])} xFull={i => fmtFull(shown[i])} /></Card> },
      ]} />
      {(edit === 'new' || editRec) && <GoalEditor rec={editRec} close={() => setEdit(null)} />}
      {lifeRec && <GoalEditor key={lifeRec.id} life={lifeRec} close={() => setPricing(null)} />}
      {lookRec && <Entries rec={lookRec} edit={() => setEdit(lookRec.id)} close={() => setLooking(null)} />}
      {addRec && <AddTo rec={addRec} close={() => setAdding(null)} />}
    </>
  );
};
