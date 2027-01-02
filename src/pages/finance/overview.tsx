import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { daysBetween, fmtFull, fmtMonth, fmtShort, relative, today } from '../../core/dates';
import { go } from '../../core/nav';
import { confirmBox, Field, Segmented, toastDeleted } from '../../core/ui';
import { Icon } from '../../core/icons';
import { Parts } from '../../core/Parts';
import type { Rec } from '../../core/store';
import { accounts, balanceOf, between, entries, fin, goals, goalSaved, importsDone, inBillsPots, isBillsPot, knownTo, mainPay, putBy, setFin, spendable, staleDays, totals, txs, payPlan, type Account } from './data';
import { afterNextMonth, byCategory, everyday, forecast, history, nextSubRenewals, safeToSpend, spare, tips } from './sums';
import { money, pounds, type Pence } from './money';
import { payDates, periodAt } from './pay';
import { Card, FormDialog, importing, MoneyField, RowTools, tab, type TabId } from './parts';
import { Glance } from '../goals/Glance';
import { moneyGoals } from './life-goals';
import { openIncome } from './earnings';
import { CompareShort } from './compare-view';
import { MovesCard, SaveShort, showPart } from './split-view';
import { BalanceChart, InOutChart } from './charts';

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
    <Card title="Left after next month's bills" class="left-after" action={<b class={`ov-sum ${left < 0 ? 'bad' : ''}`}>{money(left)}</b>}>
      <dl class="sum">{rows.filter(([, v], i) => v !== 0 || i === 0).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{money(v)}</dd></div>)}<div class="total"><dt>Left on {fmtShort(r.end)}</dt><dd>{money(left)}</dd></div></dl>
      {r.bills.length > 0 ? <details><summary>Bills counted ({r.bills.length})</summary><dl class="sum">{r.bills.map(f => <div key={f.id + f.day}><dt>{f.name}, {fmtShort(f.day)}{f.pot ? ', from your bills pot' : ''}</dt><dd>{money(f.amount)}</dd></div>)}</dl></details> : <p class="notice">No bills are known yet, so none are taken off. <button type="button" class="link" onClick={() => go('subscriptions')}>Add them</button></p>}
      <p class="muted small">{e ? 'Everyday spending is a guess from your recent payments. ' : 'Everyday spending is not taken off until there are two weeks of statements. '}Regular bills are found from your payments. <button type="button" class="link" onClick={() => go('subscriptions')}>Check them</button></p>
    </Card>
  );
};
const Fig = ({ label, value, note, bad, main }: { label: string; value: string; note?: ComponentChildren; bad?: boolean; main?: boolean }) => (
  <div class={`ov-fig ${main ? 'main' : ''} ${bad ? 'bad' : ''}`}><span>{label}</span><b>{value}</b>{note && <small>{note}</small>}</div>
);
const SPAN = 60;
export const Overview = () => {
  const t = today.value;
  const [editing, setEditing] = useState<Rec<Account> | 'new' | null>(null);
  const plan = payPlan(), mode = fin('period');
  const safe = safeToSpend(t), free = spare(t), f = forecast(t, SPAN), e = everyday();
  const current = periodAt(t, mode, plan), period = between(current.from, current.to).length ? current : periodAt(t, mode, plan, 1), now = totals(between(period.from, period.to));
  const past = history(t, mode, 12), said = tips(t), soon = nextSubRenewals(t, 14).slice(0, 5);
  const stale = staleDays();
  const pays = plan ? payDates(plan, t, f.points.at(-1)!.day) : [];
  const empty = accounts.all.filter(a => a.data.type !== 'everyday' && Math.abs(balanceOf(a)) < 100), rank = (a: Rec<Account>) => (a.data.type === 'everyday' ? 0 : isBillsPot(a) ? 1 : 2);
  const shownAccounts = accounts.all.filter(a => !empty.includes(a)).sort((a, b) => rank(a) - rank(b) || balanceOf(b) - balanceOf(a));
  const row = (a: Rec<Account>) => <li class="line" key={a.id}><button type="button" title={`Up to ${fmtShort(knownTo(a))}`} onClick={() => setEditing(a)}><span>{a.data.name}{isBillsPot(a) ? <small class="tag">Bills</small> : a.data.type === 'everyday' && <small class="tag">Everyday</small>}</span><b>{money(balanceOf(a))}</b></button><RowTools name={a.data.name} edit={() => setEditing(a)} remove={() => void removeAccount(a)} /></li>;
  const after = accounts.all.length ? afterNextMonth(t) : null, hasBalance = accounts.all.length > 0;
  const cats = byCategory(t, mode, period.from === current.from ? 0 : 1).filter(c => c.spent > 0).slice(0, 5), most = Math.max(1, ...cats.map(c => c.spent));
  const saving = [
    ...goals.all.filter(g => goalSaved(g) < g.data.target).map(g => ({ id: g.id, title: g.data.name, at: Math.max(0, goalSaved(g) / g.data.target), line: `${money(goalSaved(g))} of ${money(g.data.target)}`, to: g.data.by })),
    ...moneyGoals().filter(g => !g.saving && !(g.target && (g.saved ?? 0) >= g.target)).map(g => ({ id: g.id, title: g.title, at: g.target ? Math.max(0, (g.saved ?? 0) / g.target) : 0, line: g.target ? `${money(g.saved ?? 0)} of ${money(g.target)}` : 'No amount set yet', to: g.by })),
  ];
  const open = (id: TabId) => { tab.value = id; document.querySelector('main')?.scrollTo({ top: 0 }); };
  return (
    <>
      <section class="card ov-top" aria-label="Right now">
        {!hasBalance ? <div class="ov-fig"><span>In your account</span><button type="button" class="btn" onClick={() => setEditing('new')}>Add my balance</button></div> : free ? <Fig main label={free.left < 0 ? `Short before ${fmtShort(free.pay)}` : `Spare until ${fmtShort(free.pay)}`} value={money(Math.abs(free.left))} bad={free.left < 0} note={free.total < 0 ? 'Bills before pay day need more than you have' : `${money(free.total)} after bills, less about ${pounds(free.usual)} of everyday spending${free.left < 0 && putBy() >= -free.left ? `. Your ${pounds(putBy())} of savings would cover it` : ''}`} /> : safe ? <Fig main label={`Safe to spend until ${fmtShort(safe.pay)}`} value={money(safe.total)} bad={safe.total < 0} note={safe.total === 0 ? 'Nothing spare before pay day' : safe.total > 0 ? `about ${pounds(safe.perDay)} a day for ${safe.days} ${safe.days === 1 ? 'day' : 'days'}` : 'Bills before pay day need more than you have'} />
          : <div class="ov-fig"><span>Safe to spend</span><button type="button" class="btn" onClick={() => open('earnings')}>Set my pay day</button></div>}
        {hasBalance && <Fig label="In your account" value={money(spendable())} bad={spendable() < 0} note={[inBillsPots() ? `${money(inBillsPots())} for bills` : '', putBy() ? `${money(putBy())} saved` : ''].filter(Boolean).join(', ')} />}
        {safe && <Fig label="Next pay day" value={fmtShort(safe.pay)} note={<>{safe.days === 1 ? 'Tomorrow' : `in ${safe.days} days`}, {money(mainPay()!.data.amount)} <button type="button" class="link" onClick={() => { openIncome.value = mainPay()!.id; tab.value = 'earnings'; }}>Change</button></>} />}
        {after && <Fig label="Left after next month's bills" value={money(after.leftAfterUsual)} bad={after.leftAfterUsual < 0} note={`on ${fmtShort(after.end)}`} />}
      </section>
      {stale !== null && stale > 7 && <p class="notice">Your balance was last updated {stale} days ago, so these numbers may be off. <button type="button" class="link" onClick={() => { importing.value = true; }}>Import a statement</button>{importsDone().length === 0 && accounts.all[0] && <> or <button type="button" class="link" onClick={() => setEditing(accounts.all[0])}>type the balance</button></>}</p>}
      <Parts page="finance:overview" list={[
      said.length > 0 && { id: 'tips', title: 'Worth knowing', el: <ul class="tips ov-tips">{said.map(s => <li key={s.id}><button type="button" onClick={() => (s.page ? go(s.page) : (tab.value = (s.tab ?? 'overview') as TabId))}><Icon of="right" size={12} /><span>{s.text}</span></button></li>)}</ul> },

      entries.value.length > 0 && { id: 'power', title: 'How you are doing', head: true, el: <div class="ov-row">
        <Card title="Am I improving?" action={<button type="button" class="link" onClick={() => open('compare')}>Why</button>}><CompareShort /></Card>
        <SaveShort open={() => open('savings')} />
        <MovesCard open={() => { open('savings'); showPart('split'); }} />
      </div> },

      saving.length > 0 && { id: 'goals', title: 'What you are saving for', head: true, action: <button type="button" class="link" onClick={() => open('savings')}>See them all</button>, el: <section class="card goals-here"><ul>{saving.slice(0, 6).map(g => <li key={g.id}><button type="button" class="goal-open" onClick={() => go('finance', g.id)}><Glance at={g.at} title={g.title} line={g.line} to={g.to} /></button></li>)}</ul></section> },

      { id: 'soon', title: 'Coming up', head: true, el: <div class="ov-row">
        {soon.length > 0 && <Card title="Going out soon" action={<button type="button" class="link" onClick={() => go('subscriptions')}>All</button>}>
          <ul class="lines">{soon.map(({ rec, day }) => <li class="line" key={rec.id}><button type="button" onClick={() => go('subscriptions', rec.id)}><span>{rec.data.name}</span><small>{relative(day, t)}</small><b>{money(rec.data.price)}</b></button></li>)}</ul>
        </Card>}
        <Card title="Next 60 days" class="ov-wide" action={<button type="button" class="link" onClick={() => open('plan')}>Plan ahead</button>}>
          <BalanceChart height={170} label="Expected balance for the next 60 days" from={t} lines={[{ name: 'Balance', points: f.points.map(p => p.balance) }]} marks={pays.map(d => ({ at: daysBetween(t, d), name: 'Pay day' })).filter(m => m.at <= SPAN)} />
          <p class="muted small">Lowest: {money(f.low.balance)} on {fmtShort(f.low.day)}. Circles are pay days. {inBillsPots() ? 'Your bills pot is counted in. ' : ''}{e ? `Counts about ${pounds(e.perDay * 7)} a week of everyday spending${e.set ? ', as you set it' : ''}.` : 'Everyday spending is not included until there are two weeks of statements.'}</p>
        </Card>
      </div> },

      { id: 'period', title: period.label, head: true, action: plan && <Segmented label="Show by" value={mode} options={[{ value: 'month', label: 'Month' }, { value: 'pay', label: 'Pay period' }]} set={m => setFin('period', m)} />, el: <div class="ov-row">
        <Card title="In and out">
          <dl class="sum"><div><dt>Money in</dt><dd>{money(now.in)}</dd></div><div><dt>Money out</dt><dd>{money(now.out)}</dd></div>{now.saved !== 0 && <div><dt>Moved to savings</dt><dd>{money(now.saved)}</dd></div>}<div class="total"><dt>Difference</dt><dd>{money(now.in - now.out)}</dd></div></dl>
        </Card>
        <Card title="Where it went" class="ov-wide" action={<button type="button" class="link" onClick={() => open('expenses')}>All spending</button>}>
          {cats.length ? <ul class="ov-cats">{cats.map(c => <li key={c.id}><span>{c.name}</span><span class="track"><i style={{ width: `${(c.spent / most) * 100}%` }} /></span><b>{money(c.spent)}</b></li>)}</ul> : <p class="muted">Nothing spent in this time.</p>}
        </Card>
      </div> },

      { id: 'accounts', title: 'Accounts and pots', head: true, action: <button type="button" class="link" onClick={() => setEditing('new')}>Add</button>, el: <section class="card fin-card ov-slim">
        <ul class="ov-accounts">{shownAccounts.map(row)}</ul>
        {empty.length > 0 && <details><summary>{empty.length} {empty.length === 1 ? 'pot' : 'pots'} with under £1</summary><ul class="ov-accounts">{empty.map(row)}</ul></details>}
        {!accounts.all.length && <p class="muted">Add an account, or import a statement and one is made for you.</p>}
      </section> },

      { id: 'detail', title: 'The detail', head: true, el: <div class="ov-row">
        <LeftAfter />
        {past.length > 1 && <Card title="Month by month" class="ov-wide">
          <InOutChart bars={past.map(p => ({ label: mode === 'pay' ? fmtShort(p.from) : fmtMonth(p.from).slice(0, 3), full: p.label, in: p.in, out: p.out }))} />
          <details class="done-list"><summary>Show as a table</summary><table><thead><tr><th>{mode === 'pay' ? 'Pay period' : 'Month'}</th><th>In</th><th>Out</th><th>Difference</th></tr></thead><tbody>{[...past].reverse().map(p => <tr key={p.from}><td>{p.label}</td><td>{money(p.in)}</td><td>{money(p.out)}</td><td>{money(p.in - p.out)}</td></tr>)}</tbody></table></details>
        </Card>}
      </div> },
      ]} />
      {entries.value.length > 0 && <p class="muted small">Newest payment: {fmtFull(entries.value[0].day)}.</p>}
      {editing && <AccountEditor rec={editing === 'new' ? undefined : editing} close={() => setEditing(null)} />}
    </>
  );
};
