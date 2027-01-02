import { useState } from 'preact/hooks';
import { addDays, addMonths, daysBetween, fmtFull, fmtMonth, monthStart, relative, today, type Day } from '../../core/dates';
import { Empty, Field, openMenu, Segmented, toast, toastDeleted } from '../../core/ui';
import { Icon } from '../../core/icons';
import type { Rec } from '../../core/store';
import { debtLeft, debtPayments, debts, fin, payDebt, removeDebtPayment, setFin, type Debt as DebtData } from './data';
import { debtDue, payoff } from './sums';
import { midSentence, money, pounds, type Pence } from './money';
import { Blocks, Card, FormDialog, MoneyField, MoneyLog, Stat } from './parts';
import { LineChart } from './charts';

const span = (m: number) => (m < 12 ? `${m} ${m === 1 ? 'month' : 'months'}` : `${Math.floor(m / 12)} ${m < 24 ? 'year' : 'years'}${m % 12 ? ` ${m % 12} ${m % 12 === 1 ? 'month' : 'months'}` : ''}`);
const DebtEditor = ({ rec, close }: { rec?: Rec<DebtData>; close: () => void }) => {
  const left = rec ? debtLeft(rec) : null;
  const [d, setD] = useState<DebtData>(rec?.data ?? { name: '', balance: 0, balanceDay: today.peek(), apr: 0, minimum: 0, due: addDays(today.peek(), 7), paidTo: addDays(today.peek(), -1) });
  const [balance, setBalance] = useState<Pence | null>(left), [minimum, setMin] = useState<Pence | null>(d.minimum || null), [apr, setApr] = useState(d.apr ? String(d.apr) : '');
  const save = () => {
    if (!d.name.trim() || balance === null || minimum === null || !d.due) return;
    const data = { ...d, name: d.name.trim(), minimum, apr: Math.max(0, Math.min(1000, +apr || 0)) };
    // A new balance is a fresh start: payments before today are already in it.
    if (!rec) debts.add({ ...data, balance }); else debts.patch(rec.id, { ...data, ...(balance !== left ? { balance, balanceDay: today.peek() } : {}) });
    close();
  };
  return (
    <FormDialog title={rec ? 'Edit debt' : 'New debt'} close={close} save={save} remove={rec && (() => { debts.remove(rec.id); toastDeleted('Debt', rec.id); })}>
      <Field label="Name"><input required autofocus={!rec} value={d.name} placeholder="Credit card" onInput={e => setD({ ...d, name: e.currentTarget.value })} /></Field>
      <div class="row"><MoneyField label="Owed now" required value={balance} set={setBalance} hint={rec ? 'Update it when a new statement adds interest.' : undefined} /><Field label="Interest a year (APR %)"><input inputMode="decimal" pattern="[0-9]*\.?[0-9]*" title="A number, such as 21.9" value={apr} placeholder="0" onInput={e => setApr(e.currentTarget.value)} /></Field></div>
      <div class="row"><MoneyField label="Monthly payment" required value={minimum} set={setMin} /><Field label="Next due"><input type="date" required value={d.due} onInput={e => setD({ ...d, due: e.currentTarget.value })} /></Field></div>
      <p class="muted small">The monthly payment is already in your forecast, so do not add it as a bill too.</p>
    </FormDialog>
  );
};
const PayIn = ({ rec, due, close }: { rec: Rec<DebtData>; due: Day | null; close: () => void }) => {
  const [amount, setAmount] = useState<Pence | null>(Math.min(rec.data.minimum, debtLeft(rec)));
  const [day, setDay] = useState(today.peek());
  const save = () => {
    if (!amount) return;
    payDebt(rec, amount, day, due && daysBetween(day, due) <= 14 && amount >= Math.min(rec.data.minimum, debtLeft(rec)) ? due : undefined);
    if (debtLeft(rec) === 0) toast(`${rec.data.name} is paid off. That is a big one.`);
    close();
  };
  return <FormDialog title={`Pay ${rec.data.name}`} close={close} save={save} yes="Save payment"><div class="row"><MoneyField label="Amount" required value={amount} set={setAmount} /><Field label="Date"><input type="date" required value={day} onInput={e => setDay(e.currentTarget.value)} /></Field></div></FormDialog>;
};
const Paid = ({ rec, close }: { rec: Rec<DebtData>; close: () => void }) => {
  const from = rec.data.balanceDay;
  const rows = debtPayments.all.filter(p => p.data.debt === rec.id).map(p => ({ id: p.id, day: p.data.day, amount: p.data.amount, note: p.data.day <= from ? 'Already in the balance you typed' : '' })).sort((a, b) => b.day.localeCompare(a.day));
  return (
    <MoneyLog title={`Paid off ${rec.data.name}`} rows={rows} close={close}
      save={(id, d) => debtPayments.patch(id, { ...d, day: debtPayments.get(id)!.data.day > from && d.day <= from ? addDays(from, 1) : d.day })}
      remove={id => { const back = removeDebtPayment(id); toast('Payment moved to recently deleted', { label: 'Undo', run: back }); }}>
      {!rows.length && <p class="muted">No payments recorded yet.</p>}
    </MoneyLog>
  );
};
export const Debts = () => {
  const t = today.value;
  const [edit, setEdit] = useState<string | 'new' | null>(null), [paying, setPaying] = useState<string | null>(null), [looking, setLooking] = useState<string | null>(null);
  const list = [...debts.all].sort((a, b) => a.createdAt - b.createdAt), owed = list.map(d => ({ id: d.id, name: d.data.name, balance: debtLeft(d), apr: d.data.apr, minimum: d.data.minimum }));
  const order = fin('debtOrder'), extra = fin('debtExtra'), total = owed.reduce((n, d) => n + d.balance, 0);
  const plan = payoff(owed, extra, order), plain = payoff(owed, 0, order);
  const when = (m: number) => fmtMonth(addMonths(monthStart(t), m));
  const nextDue = (d: Rec<DebtData>) => debtDue(d.data, addDays(t, -60) > d.data.balanceDay ? addDays(t, -60) : d.data.balanceDay, addDays(t, 40))[0] ?? null;
  const editRec = edit && edit !== 'new' ? debts.get(edit) : undefined, payRec = paying ? debts.get(paying) : undefined, lookRec = looking ? debts.get(looking) : undefined;
  const upTo = Math.max(plan.line.length, Math.min(plain.line.length, 121));
  const pad = (l: number[]) => [...l, ...Array(Math.max(0, upTo - l.length)).fill(0)].slice(0, upTo);
  if (!list.length) return <><Empty title="No debts here"><p>Add a card, loan or anything you owe to see when it will be gone and what paying a little more would save.</p><button type="button" class="btn primary" onClick={() => setEdit('new')}>Add a debt</button></Empty>{edit && <DebtEditor close={() => setEdit(null)} />}</>;
  return (
    <>
      <div class="stats">
        <Stat label="Owed in total" value={money(total)} />
        {total > 0 && <Stat label="Clear by" value={plan.months === null ? 'Never' : when(plan.months)} note={plan.months === null ? 'Payments do not cover the interest' : `in ${span(plan.months)}`} tone={plan.months === null ? 'bad' : undefined} />}
        {plan.months !== null && plan.interest > 0 && <Stat label="Interest still to pay" value={money(plan.interest)} />}
      </div>
      <div class="cards">{list.map(d => {
        const left = debtLeft(d), due = left ? nextDue(d) : null, m = plan.cleared[d.id];
        const menu = (e: MouseEvent) => openMenu(e, [{ label: 'Edit', run: () => setEdit(d.id) }, { label: 'Payments so far', run: () => setLooking(d.id) }, { label: 'Delete', danger: true, run: () => { debts.remove(d.id); toastDeleted('Debt', d.id); } }], d.data.name);
        return (
          <section class="card goal" key={d.id} id={`rec-${d.id}`} onContextMenu={menu}>
            <header><h2><button type="button" onClick={() => setEdit(d.id)}>{d.data.name}</button></h2><button type="button" class="icon-btn" aria-label={`More for ${d.data.name}`} onClick={menu}><Icon of="dots" size={16} /></button></header>
            <p class="goal-sum"><b>{money(left)}</b> <span class="muted">{left ? `left, ${d.data.apr}% a year` : 'Paid off'}</span></p>
            <Blocks part={d.data.balance ? 1 - left / d.data.balance : 1} label={`${d.data.balance ? Math.floor((1 - left / d.data.balance) * 100) : 100}% paid since ${fmtFull(d.data.balanceDay)}`} />
            <p class="muted small">{left ? <>{m ? `Clear in ${when(m)}. ` : ''}{due && <span class={due < t ? 'late' : ''}>{money(Math.min(left, d.data.minimum))} due {midSentence(relative(due, t))}.</span>}</> : 'Nothing left to pay.'}</p>
            <div class="buttons">{left > 0 && <button type="button" class="btn" onClick={() => setPaying(d.id)}>Record a payment</button>}{debtPayments.all.some(p => p.data.debt === d.id) && <button type="button" class="btn" onClick={() => setLooking(d.id)}>History</button>}</div>
          </section>
        );
      })}</div>
      <button type="button" class="btn self-start" onClick={() => setEdit('new')}><Icon of="plus" size={12} />Add a debt</button>
      {total > 0 && <Card title="Pay it off sooner">
        <div class="row">
          <MoneyField label="Extra each month" value={extra || null} set={p => setFin('debtExtra', Math.max(0, p ?? 0))} />
          {owed.length > 1 && <div class="field pay-first"><span>Pay extra on</span><Segmented label="Pay extra on" value={order} options={[{ value: 'rate', label: 'Most interest' }, { value: 'small', label: 'Smallest debt' }]} set={v => setFin('debtOrder', v)} /></div>}
        </div>
        {extra > 0 && plan.months !== null && <p>{plain.months === null ? <>With {money(extra)} more a month it does get cleared, by <b>{when(plan.months)}</b>.</> : <>Done <b>{plain.months - plan.months ? `${span(plain.months - plan.months)} sooner` : 'at the same time'}</b>, and <b>{money(plain.interest - plan.interest)}</b> less interest.</>}</p>}
        {owed.length > 1 && <p class="muted small">{order === 'rate' ? 'Highest interest first costs the least.' : 'Smallest first gives you a finished debt sooner, and usually costs a little more.'}</p>}
        <LineChart label="What is owed each month" stepped={false} lines={[{ name: extra ? `With ${pounds(extra)} more` : 'Owed', points: pad(plan.line) }, ...(extra ? [{ name: 'As it is', points: pad(plain.line) }] : [])]} x={m => { const d = addMonths(monthStart(t), m); return fmtMonth(d).slice(0, 3) + ` ${d.slice(2, 4)}`; }} xFull={when} />
      </Card>}
      {(edit === 'new' || editRec) && <DebtEditor rec={editRec} close={() => setEdit(null)} />}
      {lookRec && <Paid rec={lookRec} close={() => setLooking(null)} />}
      {payRec && <PayIn rec={payRec} due={nextDue(payRec)} close={() => setPaying(null)} />}
    </>
  );
};
