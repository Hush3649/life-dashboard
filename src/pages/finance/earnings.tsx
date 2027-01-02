import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { addDays, daysBetween, fmtFull, fmtLong, fmtMonth, fmtShort, fromDay, monthStart, relative, today, type Repeat } from '../../core/dates';
import { Empty, Field, toast, toastDeleted, Toggle } from '../../core/ui';
import { Icon } from '../../core/icons';
import { Parts } from '../../core/Parts';
import type { Rec } from '../../core/store';
import { emit } from '../../core/bus';
import { cycleName } from '../subscriptions/data';
import { debts, dismiss, entries, incomes, mainPay, sum, txs, type Income, type Tx } from './data';
import { foundPay } from './sums';
import { money, pounds, type Pence } from './money';
import { nextExtra, nextPay, payMonths } from './pay';
import { Debts } from './debt';
import { Amount, Card, FormDialog, MoneyField, Offer, RowTools, Stat } from './parts';

const CYCLES: [string, Repeat][] = [['Every 4 weeks', { every: 4, unit: 'week' }], ['Every 2 weeks', { every: 2, unit: 'week' }], ['Every week', { every: 1, unit: 'week' }], ['Every month', { every: 1, unit: 'month' }]];
const same = (a: Repeat | null, b: Repeat) => a?.every === b.every && a.unit === b.unit;
const removeIncome = (r: Rec<Income>) => { incomes.remove(r.id); toastDeleted(r.data.name, r.id); };
export const IncomeEditor = ({ rec, from, close }: { rec?: Rec<Income>; from?: Partial<Income>; close: () => void }) => {
  const [d, setD] = useState<Income>(rec?.data ?? { name: 'Pay', amount: 0, day: today.peek(), repeat: CYCLES[0][1], main: !mainPay(), workdays: true, shop: null, ...from });
  const [amount, setAmount] = useState<Pence | null>(d.amount || null);
  const set = (x: Partial<Income>) => setD({ ...d, ...x });
  const save = () => {
    if (!d.name.trim() || !amount || !d.day) return;
    const data = { ...d, name: d.name.trim(), amount };
    if (d.main) for (const r of incomes.all) if (r.data.main && r.id !== rec?.id) incomes.patch(r.id, { main: false });
    if (rec) incomes.patch(rec.id, data); else { incomes.add(data); emit('activity', { type: 'finance.pay-set' }); }
    close();
  };
  const next = d.day && nextPay(d, today.value);
  return (
    <FormDialog title={rec ? 'Edit income' : 'Add regular income'} close={close} save={save} remove={rec && (() => removeIncome(rec))}>
      <Field label="Name"><input required value={d.name} onInput={e => set({ name: e.currentTarget.value })} /></Field>
      <div class="row">
        <MoneyField label="Amount you take home" required value={amount} set={setAmount} />
        <Field label="How often"><select value={CYCLES.findIndex(([, r]) => same(d.repeat, r))} onChange={e => set({ repeat: CYCLES[+e.currentTarget.value][1] })}>{CYCLES.map(([n], i) => <option key={n} value={i}>{n}</option>)}</select></Field>
      </div>
      <Field label="Any pay day you know" hint={next ? `Next one: ${fmtLong(next)}` : undefined}><input type="date" required value={d.day} onInput={e => set({ day: e.currentTarget.value })} /></Field>
      <Toggle label="Paid early if it falls on a weekend or bank holiday" on={d.workdays} set={v => set({ workdays: v })} />
      <Toggle label="This is my main pay" hint="It sets your pay periods and the days to next pay." on={d.main} set={v => set({ main: v })} />
    </FormDialog>
  );
};

const PayYear = ({ pay, edit }: { pay: Rec<Income>; edit: () => void }) => {
  const t = today.value;
  const months = payMonths(pay.data, t, 13), extra = nextExtra(pay.data, t);
  const four = pay.data.repeat?.unit === 'week' && pay.data.repeat.every === 4;
  return (
    <Card title="Your year of pay days" action={<RowTools name={pay.data.name} edit={edit} remove={() => removeIncome(pay)} />}>
      {extra ? <p class="extra-note"><Icon of="starred" size={16} /><span><b>{fmtMonth(extra.month)}</b> is your {four ? '13th pay' : 'extra pay'} month: paid on {extra.days.map(fmtShort).join(' and ')}. {extra.month > monthStart(t) && `${Math.max(1, daysBetween(t, extra.month))} days away.`}</span></p> : <p class="muted">No month in the next year has an extra pay day.</p>}
      <ol class="pay-year">{months.map(m => (
        <li key={m.month} class={m.extra ? 'extra' : ''} aria-label={`${fmtMonth(m.month)}: ${m.days.map(d => fmtShort(d)).join(' and ') || 'no pay day'}${m.extra ? ', extra pay' : ''}`}>
          <b>{fmtMonth(m.month).slice(0, 3)}{m.month.endsWith('-01-01') ? ` ${m.month.slice(2, 4)}` : ''}</b>
          <span class="coins">{m.days.map(d => <i key={d} class={d < t ? 'gone' : ''}>{fromDay(d).getDate()}</i>)}</span>
          {m.extra && <small>{four ? '13th pay' : 'Extra'}</small>}
        </li>
      ))}</ol>
    </Card>
  );
};
/** Set to open the editor for an income from another tab, the calendar or search. */
export const openIncome = signal<string | null>(null);
export const Earnings = ({ open }: { open: (r?: Rec<Tx>) => void }) => {
  const t = today.value;
  const [edit, setEdit] = useState<Rec<Income> | Partial<Income> | null>(null);
  useEffect(() => { const r = openIncome.value && incomes.get(openIncome.value); openIncome.value = null; if (r) setEdit(r); }, [openIncome.value]);
  const pay = mainPay(), found = foundPay();
  const got = entries.value.filter(e => e.kind === 'income');
  const year = got.filter(e => e.day > addDays(t, -365));
  const next = pay && nextPay(pay.data, t), owe = { id: 'owe', title: 'What you owe', head: true, el: <Debts /> };
  return (
    <>
      {found.length > 0 && <ul class="offers">{found.slice(0, 3).map(f => <Offer key={f.id} title={`${f.name} pays you ${cycleName(f.repeat).toLowerCase()}`} body={f.same ? `This looks like ${f.same.data.name}, which you added yourself. Joining them keeps it as one income.` : `Found ${f.times} times on your statements, last ${money(f.amount)}.`} yes={f.same ? 'Join them' : 'Use this'} run={() => f.same ? (incomes.patch(f.same.id, { shop: f.key, amount: f.amount, day: f.day }), toast('Joined')) : setEdit({ name: f.name, amount: f.amount, day: f.day, repeat: f.repeat, shop: f.key })} no={() => dismiss(f.id)} />)}</ul>}
      {pay && next && <div class="stats">
        <Stat label="Next pay day" value={fmtShort(next)} note={relative(next, t) === fmtShort(next) ? `in ${daysBetween(t, next)} days` : relative(next, t)} />
        <Stat label="Expected" value={money(pay.data.amount)} note={pay.data.name} />
        {year.length > 0 && <Stat label="Earned in the last year" value={pounds(sum(year))} note="from your statements" />}
      </div>}
      <Parts page="finance:earnings" list={[
      debts.all.length > 0 && owe,
      pay && { id: 'year', title: 'Your year of pay days', el: <PayYear pay={pay} edit={() => setEdit(pay)} /> },
      { id: 'income', title: 'Money coming in', head: true, el: !incomes.all.length ? <Empty title="When do you get paid?"><p>Add your pay and the dashboard works out every pay day, including the month you are paid twice.</p><button type="button" class="btn primary" onClick={() => setEdit({})}>Add my pay</button></Empty> : (
        <div class="cards">
          <Card title="Regular income" action={<button type="button" class="link" onClick={() => setEdit({ name: '', main: false })}>Add</button>}>
            <ul class="lines">{incomes.all.map(r => <li class="line" key={r.id} id={`rec-${r.id}`}><button type="button" onClick={() => setEdit(r)}><span>{r.data.name}<small class="block">{r.data.repeat ? cycleName(r.data.repeat) : 'Once'}{r.id === pay?.id ? ', main pay' : ''}</small></span><b>{money(r.data.amount)}</b></button><RowTools name={r.data.name} edit={() => setEdit(r)} remove={() => removeIncome(r)} /></li>)}</ul>
          </Card>
          <Card title="Money received">
            <ul class="lines">{got.slice(0, 8).map(e => <li class="line" key={e.id}><button type="button" aria-label={`Edit ${e.shown}, ${money(e.amount)}`} onClick={() => open(txs.get(e.id))}><span>{e.shown}<small class="block">{fmtFull(e.day)}</small></span><Amount p={e.amount} /></button></li>)}</ul>
            {!got.length && <p class="muted">Income from your statements shows here.</p>}
          </Card>
        </div>
      ) },
      !debts.all.length && owe,
      ]} />
      {edit && <IncomeEditor rec={'kind' in edit ? (edit as Rec<Income>) : undefined} from={'kind' in edit ? undefined : (edit as Partial<Income>)} close={() => setEdit(null)} />}
    </>
  );
};
