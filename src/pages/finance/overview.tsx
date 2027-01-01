import { useState } from 'preact/hooks';
import { daysBetween, fmtFull, fmtMonth, fmtShort, relative, today } from '../../core/dates';
import { go } from '../../core/nav';
import { confirmBox, Field, Segmented, toastDeleted } from '../../core/ui';
import { Icon } from '../../core/icons';
import type { Rec } from '../../core/store';
import { accounts, balanceOf, between, entries, fin, importsDone, inBillsPots, isBillsPot, knownTo, mainPay, putBy, setFin, spendable, staleDays, totals, txs, payPlan, type Account } from './data';
import { afterNextMonth, everyday, forecast, history, nextSubRenewals, safeToSpend, tips } from './sums';
import { money, pounds, type Pence } from './money';
import { payDates, periodAt } from './pay';
import { Card, FormDialog, importing, MoneyField, RowTools, Stat, tab, type TabId } from './parts';
import { openIncome } from './earnings';
import { BalanceChart, InOutChart } from './charts';
import { savePitch } from './advise';
import { Logo } from '../subscriptions/logo';

const removeAccount = async (rec: Rec<Account>) => {
  const mine = txs.all.filter(r => r.data.account === rec.id).map(r => r.id);
  if (!(await confirmBox({ title: `Delete ${rec.data.name}?`, body: mine.length ? `Its ${mine.length} payments go too. Everything stays in recently deleted for 30 days.` : 'It stays in recently deleted for 30 days.', yes: 'Delete', danger: true }))) return;
  accounts.remove(rec.id, ...mine);
  toastDeleted('Account', rec.id, ...mine);
};
export const AccountEditor = ({ rec, close }: { rec?: Rec<Account>; close: () => void }) => {
  const [name, setName] = useState(rec?.data.name ?? '');
  const [type, setType] = useState<Account['type']>(rec ? (isBillsPot(rec) ? 'bills' : rec.data.type) : 'everyday');
  const start = rec ? balanceOf(rec) : null;
  const [balance, setBalance] = useState<Pence | null>(start);
  const save = () => {
    if (!name.trim() || balance === null) return;
    const now = { balance, balanceDay: today.peek() };
    if (rec) accounts.patch(rec.id, { name: name.trim(), type, keepApart: type === 'savings', ...(balance !== start ? now : {}) });
    else accounts.add({ name: name.trim(), type, ...now });
    close();
  };
  return (
    <FormDialog title={rec ? 'Edit account' : 'New account'} close={close} save={save} remove={rec && (() => void removeAccount(rec))}>
      <Field label="Name"><input required autofocus value={name} placeholder="Monzo" onInput={e => setName(e.currentTarget.value)} /></Field>
      <MoneyField label="Balance right now" required value={balance} set={setBalance} hint="Payments after today are added to or taken from this." />
      <Field label="Used for"><select value={type} onChange={e => setType(e.currentTarget.value as Account['type'])}><option value="everyday">Everyday spending</option><option value="bills">Bills are paid from it</option><option value="savings">Savings, kept apart</option></select></Field>
    </FormDialog>
  );
};

const LeftAfter = () => {
  const r = afterNextMonth(today.value);
  if (!accounts.all.length) return <Card title="Left after next month's bills"><p class="muted">Connect Monzo, import a statement or add your balance, and this works out what will be left.</p></Card>;
  // Each pay day gets its own line: two pays added together read as if the pay itself were wrong.
  const e = everyday(), left = r.leftAfterUsual, next = fmtMonth(r.next).split(' ')[0];
  const rows: [string, Pence][] = [['In your account now', r.now], ['In your bills pot', r.pot], ...r.pays.map((f): [string, Pence] => [`${f.name}, ${fmtShort(f.day)}`, f.amount]), ['Bills and subscriptions left this month', r.billsNow], [`Bills and subscriptions in ${next}`, r.billsNext], ['Debts, savings and plans', r.other], [`Everyday spending, about ${pounds((e?.perDay ?? 0) * 7)} a week`, r.usual]];
  return (
    <Card title="Left after next month's bills" class="left-after">
      <p class={`hero ${left < 0 ? 'bad' : ''}`}>{money(left)}</p>
      <dl class="sum">{rows.filter(([, v], i) => v !== 0 || i === 0).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{money(v)}</dd></div>)}<div class="total"><dt>Left on {fmtShort(r.end)}</dt><dd>{money(left)}</dd></div></dl>
      {r.bills.length > 0 ? <details><summary>Bills counted ({r.bills.length})</summary><dl class="sum">{r.bills.map(f => <div key={f.id + f.day}><dt>{f.name}, {fmtShort(f.day)}{f.pot ? ', from your bills pot' : ''}</dt><dd>{money(f.amount)}</dd></div>)}</dl></details> : <p class="notice">No bills are known yet, so none are taken off. <button type="button" class="link" onClick={() => go('subscriptions')}>Add them</button></p>}
      <p class="muted small">{e ? 'Everyday spending is a guess from your recent payments. ' : 'Everyday spending is not taken off until there are two weeks of statements. '}Regular bills are found from your payments. <button type="button" class="link" onClick={() => go('subscriptions')}>Check them</button></p>
    </Card>
  );
};
/** The way in to the other tabs: each says what it answers, with the figure as it is now. */
const Ways = ({ items }: { items: [TabId, string, string][] }) => <nav class="ways" aria-label="Finance sections">{items.map(([id, name, now]) => <button type="button" key={id} onClick={() => { tab.value = id; document.querySelector('main')?.scrollTo({ top: 0 }); }}><b>{name}</b><small>{now}</small></button>)}</nav>;
const SPAN = 60;
export const Overview = () => {
  const t = today.value;
  const [editing, setEditing] = useState<Rec<Account> | 'new' | null>(null);
  const plan = payPlan(), mode = fin('period');
  const safe = safeToSpend(t), f = forecast(t, SPAN), e = everyday();
  const current = periodAt(t, mode, plan), period = between(current.from, current.to).length ? current : periodAt(t, mode, plan, 1), now = totals(between(period.from, period.to));
  const past = history(t, mode, 12), said = tips(t), soon = nextSubRenewals(t, 14).slice(0, 5);
  const stale = staleDays();
  const pays = plan ? payDates(plan, t, f.points.at(-1)!.day) : [];
  const empty = accounts.all.filter(a => a.data.type !== 'everyday' && Math.abs(balanceOf(a)) < 100), shownAccounts = accounts.all.filter(a => !empty.includes(a));
  const row = (a: Rec<Account>) => <li class="line" key={a.id}><button type="button" onClick={() => setEditing(a)}><span>{a.data.name}<small class="block">{isBillsPot(a) ? 'Pays your bills, ' : a.data.type === 'savings' ? 'Savings, ' : ''}up to {fmtShort(knownTo(a))}</small></span><b>{money(balanceOf(a))}</b></button><RowTools name={a.data.name} edit={() => setEditing(a)} remove={() => void removeAccount(a)} /></li>;
  return (
    <>
      <div class="stats">
        {!accounts.all.length ? <div class="stat"><span>In your account</span><button type="button" class="btn" onClick={() => setEditing('new')}>Add my balance</button></div> : <Stat label="In your account" value={money(spendable())} note={[inBillsPots() ? `${money(inBillsPots())} in your bills pot` : '', putBy() ? `${money(putBy())} in savings` : ''].filter(Boolean).join(', ').replace(/^/, 'and ').replace(/^and $/, '') || undefined} tone={spendable() < 0 ? 'bad' : undefined} />}
        {safe && !accounts.all.length ? <div class="stat"><span>Safe to spend</span><small>Needs your balance first</small></div> : safe ? <Stat label={`Safe to spend until ${fmtShort(safe.pay)}`} value={money(safe.total)} note={safe.total === 0 ? 'Nothing spare before pay day' : safe.total > 0 ? `about ${pounds(safe.perDay)} a day for ${safe.days} ${safe.days === 1 ? 'day' : 'days'}` : 'Bills before pay day need more than you have'} tone={safe.total < 0 ? 'bad' : undefined} />
          : <div class="stat"><span>Safe to spend</span><button type="button" class="btn" onClick={() => { tab.value = 'earnings'; }}>Set my pay day</button></div>}
        {safe && <Stat label="Next pay day" value={fmtShort(safe.pay)} note={<>{safe.days === 1 ? 'Tomorrow' : `in ${safe.days} days`}, {money(mainPay()!.data.amount)} <button type="button" class="link" onClick={() => { openIncome.value = mainPay()!.id; tab.value = 'earnings'; }}>Change</button></>} />}
      </div>
      {stale !== null && stale > 7 && <p class="notice">Your balance was last updated {stale} days ago, so these numbers may be off. <button type="button" class="link" onClick={() => { importing.value = true; }}>Import a statement</button>{importsDone().length === 0 && accounts.all[0] && <> or <button type="button" class="link" onClick={() => setEditing(accounts.all[0])}>type the balance</button></>}</p>}
      {said.length > 0 && <ul class="tips">{said.map(s => <li key={s.id}><button type="button" onClick={() => (s.page ? go(s.page) : (tab.value = (s.tab ?? 'overview') as TabId))}><Icon of="right" size={12} /><span>{s.text}</span></button></li>)}</ul>}
      <Ways items={[['expenses', 'Where is it going?', `${pounds(now.out)} out in ${period.label}`], ['savings', 'How much could I save?', savePitch(t)], ['plan', 'What is coming?', `Lowest point ${pounds(f.low.balance)} on ${fmtShort(f.low.day)}`]]} />
      <div class="cards">
        <LeftAfter />
        <Card title="Next 60 days" action={<button type="button" class="link" onClick={() => { tab.value = 'plan'; }}>Plan ahead</button>}>
          <BalanceChart label="Expected balance for the next 60 days" from={t} lines={[{ name: 'Balance', points: f.points.map(p => p.balance) }]} marks={pays.map(d => ({ at: daysBetween(t, d), name: 'Pay day' })).filter(m => m.at <= SPAN)} />
          <p class="muted small">Circles are pay days. {inBillsPots() ? 'Your bills pot is counted in. ' : ''}Lowest point: {money(f.low.balance)} on {fmtShort(f.low.day)}. {e ? `Includes everyday spending of about ${pounds(e.perDay * 7)} a week${e.set ? ', as you set it' : ''}.` : 'Everyday spending is not included until there are two weeks of statements.'}</p>
        </Card>
      </div>
      <div class="cards">
        <Card title={period.label} action={plan && <Segmented label="Show by" value={mode} options={[{ value: 'month', label: 'Month' }, { value: 'pay', label: 'Pay period' }]} set={m => setFin('period', m)} />}>
          <dl class="sum"><div><dt>Money in</dt><dd>{money(now.in)}</dd></div><div><dt>Money out</dt><dd>{money(now.out)}</dd></div>{now.saved !== 0 && <div><dt>Moved to savings</dt><dd>{money(now.saved)}</dd></div>}<div class="total"><dt>Difference</dt><dd>{money(now.in - now.out)}</dd></div></dl>
          <button type="button" class="link" onClick={() => { tab.value = 'expenses'; }}>See where it went</button>
        </Card>
        <Card title="Accounts" action={<button type="button" class="link" onClick={() => setEditing('new')}>Add</button>}>
          <ul class="lines">{shownAccounts.map(row)}</ul>
          {empty.length > 0 && <details><summary>{empty.length} {empty.length === 1 ? 'pot' : 'pots'} with under £1</summary><ul class="lines">{empty.map(row)}</ul></details>}
          {!accounts.all.length && <p class="muted">Add an account, or import a statement and one is made for you.</p>}
        </Card>
        {soon.length > 0 && <Card title="Going out soon" action={<button type="button" class="link" onClick={() => go('subscriptions')}>All</button>}>
          <ul class="lines">{soon.map(({ rec, day }) => <li class="line" key={rec.id}><Logo s={rec.data} size={28} /><button type="button" onClick={() => go('subscriptions', rec.id)}><span>{rec.data.name}<small class="block">{relative(day, t)}</small></span><b>{money(rec.data.price)}</b></button></li>)}</ul>
        </Card>}
      </div>
      {past.length > 1 && <Card title="In and out">
        <InOutChart bars={past.map(p => ({ label: mode === 'pay' ? fmtShort(p.from) : fmtMonth(p.from).slice(0, 3), full: p.label, in: p.in, out: p.out }))} />
        <details class="done-list"><summary>Show as a table</summary><table><thead><tr><th>{mode === 'pay' ? 'Pay period' : 'Month'}</th><th>In</th><th>Out</th><th>Difference</th></tr></thead><tbody>{[...past].reverse().map(p => <tr key={p.from}><td>{p.label}</td><td>{money(p.in)}</td><td>{money(p.out)}</td><td>{money(p.in - p.out)}</td></tr>)}</tbody></table></details>
      </Card>}
      {entries.value.length > 0 && <p class="muted small">Newest payment: {fmtFull(entries.value[0].day)}.</p>}
      {editing && <AccountEditor rec={editing === 'new' ? undefined : editing} close={() => setEditing(null)} />}
    </>
  );
};
