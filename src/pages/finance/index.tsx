import { useEffect, useState } from 'preact/hooks';
import { definePage, type CheckIn } from '../../core/registry';
import { Icon } from '../../core/icons';
import { allRecords, getRec, purge, type Rec } from '../../core/store';
import { addDays, daysBetween, fmtFull, fmtMonth, fmtShort, monthStart, occurrences, relative, today } from '../../core/dates';
import { clearFocus, go, route } from '../../core/nav';
import { CardName, Empty, PageHead, toast } from '../../core/ui';
import { EXAMPLE } from '../home/examples';
import { nextSubRenewals, debtDue, everyday, forecast, safeToSpend } from './sums';
import { accounts, addTx, anything, balanceOf, between, debtLeft, debts, entries, goals, goalSaved, incomes, mainAccount, mainPay, payDebt, payPlan, planned, putBy, setBalance, spendable, staleDays, type Account, type Category, type Debt, type Goal, type Income, type Move, type Planned, type Scenario, type Shop, type Tx } from './data';
import { midSentence, money, parseMoney, pounds } from './money';
import { nextExtra, payDates } from './pay';
import { addFinanceExamples } from './examples';
import { importing, tab, type TabId } from './parts';
import { ImportDialog } from './import';
import { AccountEditor, Overview } from './overview';
import { Earnings, openIncome } from './earnings';
import { Expenses, TxEditor } from './expenses';
import { Savings } from './savings';
import { SyncLine } from '../connections/line';
import { Plan } from './plan';
import { Compare, CompareCard } from './compare-view';
import { payMoves } from './split';
import { TodayCard } from './TodayCard';
import { financeAnswers } from './answers';
import './finance.css';

const TABS: [TabId, string][] = [['overview', 'Overview'], ['compare', 'Compare'], ['expenses', 'Spending'], ['savings', 'Save'], ['plan', 'Ahead'], ['earnings', 'Pay and debts']];
const TAB_OF: Record<string, TabId> = { 'fin-income': 'earnings', 'fin-transaction': 'expenses', 'fin-goal': 'savings', goal: 'savings', 'fin-debt': 'earnings', 'fin-planned': 'plan', 'fin-scenario': 'plan' };

const Page = () => {
  const [tx, setTx] = useState<Rec<Tx> | 'new' | null>(null);
  const [accOpen, setAccOpen] = useState<Rec<Account> | 'new' | null>(null);
  const focus = route.value.focus;
  useEffect(() => {
    if (!focus) return;
    clearFocus();
    const r = getRec(focus);
    if (!r || r.deletedAt || r.purged) return;
    tab.value = TAB_OF[r.kind] ?? 'overview';
    if (r.kind === 'fin-transaction') setTx(r as Rec<Tx>);
    else if (r.kind === 'fin-account') setAccOpen(r as Rec<Account>);
    else if (r.kind === 'fin-income') openIncome.value = r.id;
    else setTimeout(() => { const el = document.getElementById(`rec-${focus}`); el?.scrollIntoView({ block: 'center' }); el?.classList.add('flash'); }, 50);
  }, [focus]);
  const examples = anything() ? allRecords().filter(r => r.id.startsWith(EXAMPLE) && !r.purged && (r.kind.startsWith('fin-') || r.kind === 'subscription')) : [];
  const now = tab.value;
  return (
    <>
      <PageHead title="Finance">
        <button type="button" class="btn" onClick={() => setTx('new')}><Icon of="plus" size={12} />Payment</button>
        <button type="button" class="btn primary" onClick={() => { importing.value = true; }}>Import statement</button>
      </PageHead>
      <SyncLine service="monzo" />
      {examples.length > 0 && <p class="notice">This is made-up example data. <button type="button" class="link" onClick={() => { purge(...examples.map(r => r.id)); toast('Examples removed'); }}>Remove it</button></p>}
      <div class="fin-tabs" role="tablist" aria-label="Finance" onKeyDown={e => {
        const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (!d) return;
        const next = TABS.at((TABS.findIndex(x => x[0] === now) + d) % TABS.length)![0];
        tab.value = next;
        document.getElementById(`fin-${next}`)?.focus();
      }}>{TABS.map(([id, name]) => <button type="button" role="tab" id={`fin-${id}`} key={id} aria-selected={now === id} tabIndex={now === id ? 0 : -1} ref={el => { if (el && now === id) el.parentElement!.scrollLeft = el.offsetLeft - el.parentElement!.offsetLeft - 60; }} onClick={() => { tab.value = id; }}>{name}</button>)}</div>
      {now === 'overview' && (anything() ? <Overview /> : (
        <Empty title="Let's see where you stand"><p>Import a statement from Monzo or any other bank. Nothing leaves your own dashboard.</p>
          <p><button type="button" class="btn primary" onClick={() => { importing.value = true; }}>Import a statement</button> <button type="button" class="btn" onClick={() => setAccOpen('new')}>Type my balance</button> <button type="button" class="btn" onClick={addFinanceExamples}>Show me examples</button></p></Empty>
      ))}
      {now === 'compare' && <Compare />}
      {now === 'earnings' && <Earnings open={r => setTx(r ?? 'new')} />}
      {now === 'expenses' && <Expenses open={r => setTx(r ?? 'new')} />}
      {now === 'savings' && <Savings />}
      {now === 'plan' && <Plan />}
      {tx && <TxEditor rec={tx === 'new' ? undefined : tx} close={() => setTx(null)} />}
      {accOpen && <AccountEditor rec={accOpen === 'new' ? undefined : accOpen} close={() => setAccOpen(null)} />}
      {importing.value && <ImportDialog close={() => { importing.value = false; }} />}
    </>
  );
};

const Widget = () => {
  if (!anything()) return null;
  const t = today.value, safe = safeToSpend(t), soon = nextSubRenewals(t, 7).slice(0, 3);
  const plan = payPlan(), extra = plan && nextExtra(plan, t);
  return (
    <section class="card fin-card">
      <header><h2><CardName>Money</CardName></h2><button type="button" class="link" onClick={() => { tab.value = 'overview'; go('finance'); }}>Open</button></header>
      {safe && accounts.all.length ? <><p class={`hero ${safe.total < 0 ? 'bad' : ''}`}>{money(safe.total)}</p><p class="muted">safe to spend until pay day, {midSentence(relative(safe.pay, t))}</p></> : <><p class="hero">{money(spendable())}</p><p class="muted">in your account</p></>}
      {extra && extra.month === monthStart(t) && <p class="extra-note"><Icon of="starred" size={16} /><span>This month has an extra pay day.</span></p>}
      {soon.length > 0 && <ul class="lines">{soon.map(({ rec, day }) => <li class="line" key={rec.id}><button type="button" onClick={() => go('subscriptions', rec.id)}><span>{rec.data.name}</span><small>{money(rec.data.price)}, {midSentence(relative(day, t))}</small></button></li>)}</ul>}
    </section>
  );
};
/** "12.50 lunch" or "lunch 12.50" typed into search or the calendar. */
export const quickPayment = (text: string, day = today.peek()) => {
  const m = text.match(/^(.*?)\s*£?(\d+(?:[.,]\d{1,2})?)\s*(.*)$/);
  const amount = m && parseMoney(m[2]), name = m && `${m[1]} ${m[3]}`.replace(/£/g, '').trim();
  if (!amount || !name) { toast('Write a name and an amount, such as "lunch 6.50"'); return; }
  addTx({ name, amount: -amount, day, account: mainAccount()?.id ?? '' });
};

const ICON = 'wallet';
export default definePage({
  id: 'finance', title: 'Finance', icon: ICON, group: 'money', position: 1, component: Page, widget: Widget,
  homeCards: () => [
    ...(accounts.all.length && payPlan() ? [{ id: 'today', title: 'To spend today', icon: 'wallet' as const, component: TodayCard }] : []),
    ...(entries.value.length ? [{ id: 'compare', title: 'Am I improving?', icon: 'chart-line' as const, component: CompareCard }] : []),
  ],
  keywords: 'money bank monzo statement import budget spending pay wage salary earnings expenses savings debt forecast what if compare over time improving split buffer',
  kinds: {
    'fin-transaction': { label: 'Payment', title: (d: Tx) => `${d.name} ${money(d.amount)}`, text: (d: Tx) => `${d.text} ${d.notes}` },
    'fin-account': { label: 'Account', title: (d: Account) => d.name },
    'fin-income': { label: 'Income', title: (d: Income) => d.name },
    'fin-goal': { label: 'Savings goal', title: (d: Goal) => d.name },
    'fin-debt': { label: 'Debt', title: (d: Debt) => d.name },
    'fin-planned': { label: 'Planned payment', title: (d: Planned) => d.name },
    'fin-scenario': { label: 'What if', title: (d: Scenario) => d.name },
    'fin-category': { label: 'Category', title: (d: Category) => d.name, hidden: true },
    'fin-shop': { label: 'Remembered shop', title: (d: Shop) => d.name, hidden: true },
    'fin-goal-entry': { label: 'Saving', title: d => money(d.amount), hidden: true },
    'fin-debt-payment': { label: 'Debt payment', title: d => money(d.amount), hidden: true },
    'fin-move': { label: 'Money moved', title: (d: Move) => `${d.name} ${money(d.amount)}`, hidden: true },
    'fin-dismissed': { label: 'Dismissed suggestion', title: d => d.key, hidden: true },
    'fin-day': { label: 'Daily budget', title: () => 'Daily budget', hidden: true },
    'fin-setting': { label: 'Finance setting', title: () => 'Finance setting', hidden: true },
  },
  dates: (from, to) => {
    const plan = payPlan(), extra = plan && nextExtra(plan, from);
    return [
      ...incomes.all.flatMap(r => payDates(r.data, from, to).map(day => ({ id: r.id, title: `Pay day: ${r.data.name}`, day, note: money(r.data.amount), ...(r.id === mainPay()?.id && extra?.days.at(-1) === day ? { title: `Extra pay day: ${r.data.name}` } : {}) }))),
      ...debts.all.filter(d => debtLeft(d) > 0).flatMap(d => debtDue({ ...d.data, paidTo: null }, from < d.data.balanceDay ? d.data.balanceDay : from, to).map(day => {
        const done = !!d.data.paidTo && day <= d.data.paidTo;
        return { id: d.id, title: `${d.data.name} payment ${money(d.data.minimum)}`, day, remind: [0, 3], mustDo: true, done, toggle: done ? undefined : () => payDebt(d, Math.min(debtLeft(d), d.data.minimum), today.peek(), day) };
      })),
      ...planned.all.flatMap(r => occurrences(r.data.day, r.data.repeat, from, to).map(day => ({ id: r.id, title: r.data.amount ? `${r.data.name} ${money(Math.abs(r.data.amount))}` : r.data.name, day, remind: [0, 7] }))),
      ...goals.all.filter(g => g.data.by && g.data.by >= from && g.data.by <= to).map(g => ({ id: g.id, title: `Savings goal: ${g.data.name}`, day: g.data.by!, done: goalSaved(g) >= g.data.target })),
    ];
  },
  notices: () => {
    if (!accounts.all.length) return [];
    const t = today.value, plan = payPlan(), extra = plan && nextExtra(plan, t), stale = staleDays();
    const f = forecast(t, 30), low = spendable() >= 0 && f.low.balance + putBy() < 0 ? f.points.find(p => p.balance < 0)! : null;
    const due = payMoves(t), toMove = due?.started && due.left > 0 && daysBetween(due.period, t) <= 7 ? due : null;
    const lead = extra && addDays(extra.month, -14);
    return [
      // One line a month: the day it is expected moves a little with every payment.
      ...(low ? [{ key: `low:${monthStart(t)}`, title: `Your balance may run out around ${fmtShort(low.day)}`, body: everyday() ? 'Going by your bills and usual spending' : 'Going by your bills', since: t }] : []),
      ...(toMove ? [{ key: `moves:${toMove.period}`, title: `Pay day: ${money(toMove.left)} to move, as you planned`, body: toMove.list.filter(m => !m.rec && !m.bank).map(m => `${m.name} ${money(m.amount)}`).join(', '), since: toMove.period }] : []),
      ...(extra && lead! <= t ? [{ key: `extra:${extra.month}`, title: `${fmtMonth(extra.month)} has an extra pay day`, body: `You are paid on ${extra.days.map(fmtShort).join(' and ')}. Decide what it is for.`, since: lead! }] : []),
      ...(stale !== null && stale > 30 ? [{ key: `stale:${addDays(t, -stale)}`, title: 'Import your latest bank statement', body: `The last payment here is from ${fmtFull(addDays(t, -stale))}`, since: addDays(t, 30 - stale) }] : []),
    ];
  },
  checkins: () => {
    const t = today.value, out: CheckIn[] = [], pay = mainPay(), main = mainAccount(), stale = staleDays();
    if (pay) {
      const day = payDates(pay.data, addDays(t, -3), t).at(-1);
      const arrived = day && between(addDays(day, -3), t).some(e => e.kind === 'income' && e.amount > pay.data.amount * 0.4);
      if (day && !arrived) out.push({
        id: `pay:${day}`, question: day === t ? 'Pay day! How much came in?' : `You were due to be paid on ${fmtShort(day)}. How much came in?`, weight: 19,
        input: { type: 'number', unit: 'pounds', placeholder: (pay.data.amount / 100).toFixed(2) },
        save: a => { const p = Math.round(+a * 100); if (p > 0) addTx({ name: pay.data.name, amount: p, day, category: 'income', account: main?.id ?? '' }); },
      });
    }
    for (const d of debts.all) {
      const due = debtLeft(d) > 0 && debtDue(d.data, d.data.balanceDay > addDays(t, -60) ? d.data.balanceDay : addDays(t, -60), t)[0];
      if (due) out.push({ id: `debt:${d.id}:${due}`, question: `Did you make the ${d.data.name} payment of ${money(Math.min(debtLeft(d), d.data.minimum))}?`, weight: 17, input: { type: 'choice', options: [{ label: 'Yes, paid', value: 'yes' }, { label: 'Not yet', value: 'no' }] }, save: a => { if (a === 'yes') payDebt(d, Math.min(debtLeft(d), d.data.minimum), t, due); } });
    }
    if (main && stale !== null && stale >= 10) out.push({
      id: 'balance', question: `What is in ${main.data.name} right now? It was ${pounds(balanceOf(main))} ${daysBetween(addDays(t, -stale), t)} days ago.`, weight: 8,
      input: { type: 'number', unit: 'pounds' }, save: a => setBalance(main.id, Math.round(+a * 100)),
    });
    return out;
  },
  answers: financeAnswers,
  quickAdd: [{ label: 'Add payment', run: text => quickPayment(text) }],
  addOnDay: { label: 'Planned payment', run: (title, day) => {
    const m = title.match(/£?(\d+(?:\.\d{1,2})?)/), amount = m ? parseMoney(m[1]) ?? 0 : 0;
    planned.add({ name: title.replace(m?.[0] ?? '', '').trim() || title, amount: -amount, day, repeat: null });
  } },
});
