/** What Finance knows when a question is typed into search. */
import { ended, spanText, type Ask, type Reply, type Span } from '../../core/ask';
import { addDays, daysBetween, fmtFull, fmtShort, monthStart } from '../../core/dates';
import { go } from '../../core/nav';
import { allCategories, accounts, balanceOf, between, debtLeft, debts, entries, goals, goalSaved, inBillsPots, mainPay, payPlan, putBy, spendable, type Entry } from './data';
import { midSentence, money } from './money';
import { nextPay } from './pay';
import { finding, tab, type TabId } from './parts';
import { safeToSpend, spare } from './sums';
import { compare, inWords } from './compare';
import { active, monthly, total } from '../subscriptions/data';

const SPEND = ['spen', 'cost', 'paid out', 'bought', 'money out'];
const open = (to: TabId) => () => { tab.value = to; go('finance'); };
const times = (n: number) => `${n} payment${n === 1 ? '' : 's'}`;
const low = (s: string) => s.toLowerCase().replace(/[’']/g, '');
/** Every word starts a word of the name. Short ones have to be the whole word, so "MOT" does not find a moth. */
const named = (words: string[], name: string) => { const all = low(name).split(/[^a-z0-9&]+/); return words.length > 0 && words.every(w => all.some(x => (w.length > 3 ? x.startsWith(w) : x === w) || (w.length > 3 && w.endsWith('s') && x === w.slice(0, -1)))); };

export const financeAnswers = (q: Ask): Reply[] => {
  const out: Reply[] = [], t = q.today, asked = q.has(...SPEND) && !q.has('safe', 'can', 'afford', 'left');
  const span: Span = ended(q.span ?? (asked ? { from: monthStart(t), to: t, label: 'this month' } : { from: addDays(t, -364), to: t, label: 'in the last year' }), t);
  const spent = (key: string, name: string, list: Entry[], run = open('expenses')) => {
    const sum = -list.reduce((n, e) => n + e.amount, 0), from = list.reduce((d, e) => (e.day < d ? e.day : d), span.to), days = daysBetween(name === 'spent' ? span.from : from, span.to) + 1;
    out.push(!list.length ? { key, title: `Nothing ${name === 'spent' ? name : `spent ${name}`} ${span.label}`, why: spanText(span), run } : { key, title: `${money(sum)} ${name} ${span.label}`, why: `${times(list.length)}, ${spanText(span)}${days > 45 ? `, about ${money(Math.round((sum / days) * 30.4))} a month` : ''}`, run });
  };
  if (entries.value.length) {
    const spends = between(span.from, span.to).filter(e => e.kind === 'spend'), words = q.without(...SPEND, 'money', 'buy');
    if (asked && !words.length) spent('spent', 'spent', spends);
    if (words.join('').length > 2 && !q.has('when')) {
      const cat = allCategories().find(c => c.kind === 'spend' && named(words, c.name));
      if (cat) spent(`cat:${cat.id}`, `on ${midSentence(cat.name).replace(/^./, c => c.toLowerCase())}`, spends.filter(e => e.cat === cat.id));
      const at = spends.filter(e => named(words, e.shown) || named(words, e.name));
      if (at.length) {
        const names = new Set(at.map(e => e.shown)), one = names.size === 1 ? at[0] : null, last = at.reduce((a, b) => (b.day > a.day ? b : a));
        spent('shop', `at ${one ? one.shown : `${names.size} places called "${words.join(' ')}"`}`, at, one ? () => { open('expenses')(); finding.value = one.shown; } : undefined);
        out.at(-1)!.why += `. Last on ${fmtShort(last.day)}`;
      } else if (asked && !cat) out.push({ key: 'none', title: `Nothing spent on "${words.join(' ')}" ${span.label}`, why: 'Going by shop and category names', run: open('expenses') });
    }
    if (q.has('earn', 'income', 'wage', 'salary', 'money in', 'get paid', 'was i paid', 'paid in')) {
      const s = ended(q.span ?? { from: addDays(t, -364), to: t, label: 'in the last year' }, t), list = between(s.from, s.to).filter(e => e.kind === 'income');
      if (list.length) out.push({ key: 'earned', title: `${money(list.reduce((n, e) => n + e.amount, 0))} came in ${s.label}`, why: `${times(list.length)}, ${spanText(s)}`, run: open('earnings') });
    }
  }
  if (q.has('improv', 'compar', 'doing better', 'spending more', 'spending less') && !q.has('run', 'sleep', 'weight', 'fitness')) {
    const mode = payPlan() ? 'pay' : 'month', c = compare(t, mode, 'last');
    if (!c.missing) { const most = c.changes[0]; out.push({ key: 'compare', title: inWords(c, 'last', mode).text, why: most ? `Biggest change: ${most.name}, ${money(Math.abs(most.diff))} ${most.diff > 0 ? 'more' : 'less'}` : 'Nothing much changed', run: open('compare') }); }
  }
  const plan = payPlan(), next = plan && nextPay(plan, t);
  if (next && q.has('pay day', 'payday', 'next pay', 'paid next', 'get paid', 'am i paid')) out.push({ key: 'payday', title: `Next pay day: ${fmtFull(next)}`, why: `${daysBetween(t, next) === 0 ? 'Today' : `In ${daysBetween(t, next)} days`}, about ${money(mainPay()!.data.amount)}`, run: open('earnings') });
  if (accounts.all.length) {
    const safe = safeToSpend(t), free = spare(t);
    if (free && q.has('spare')) out.push({ key: 'spare', title: free.left < 0 ? `${money(-free.left)} short before pay day` : `${money(free.left)} spare`, why: `Until ${fmtShort(free.pay)}, after bills and about ${money(free.usual)} of everyday spending`, run: open('overview') });
    if (safe && q.has('safe', 'afford', 'left to spend', 'can i spend')) out.push({ key: 'safe', title: `${money(safe.total)} safe to spend`, why: `Until ${fmtShort(safe.pay)}, about ${money(safe.perDay)} a day`, run: open('overview') });
    if (q.has('balance', 'in my account', 'in the bank', 'money do i have', 'money have i')) out.push({ key: 'balance', title: `${money(spendable())} in your account`, why: `${money(putBy())} more is saved${inBillsPots() ? `, and ${money(inBillsPots())} is set aside for bills` : ''}`, run: open('overview') });
    if (q.has('savings', 'saved')) out.push({ key: 'saved', title: `${money(putBy())} saved`, why: 'In your pots and savings accounts, bills money left out', run: open('savings') });
    const left = q.without('balance', 'pot', 'account', 'much', 'saved', 'savings');
    for (const a of accounts.all.filter(a => q.has('pot', 'account', 'balance', 'saved', 'how much') && named(left, a.data.name)).slice(0, 2)) out.push({ key: `acc:${a.id}`, title: `${money(balanceOf(a))} in ${a.data.name}`, why: a.data.type === 'everyday' ? 'Everyday account' : 'Pot or savings account', run: () => go('finance', a.id) });
    for (const g of goals.all.filter(g => named(left, g.data.name)).slice(0, 2)) out.push({ key: `goal:${g.id}`, title: `${money(goalSaved(g))} of ${money(g.data.target)} saved for ${g.data.name}`, why: `${money(Math.max(0, g.data.target - goalSaved(g)))} to go`, run: () => go('finance', g.id) });
  }
  if (debts.all.length && q.has('owe', 'debt')) out.push({ key: 'owe', title: `${money(debts.all.reduce((n, d) => n + debtLeft(d), 0))} owed in total`, why: debts.all.filter(d => debtLeft(d) > 0).map(d => `${d.data.name} ${money(debtLeft(d))}`).join(', '), run: open('earnings') });
  if (q.has('subscription', 'bills')) {
    const type = q.has('bills') ? 'bill' : 'sub', list = active().filter(r => r.data.type === type);
    if (list.length) out.push({ key: 'subs', title: `${money(total(list, monthly))} a month on ${type === 'bill' ? 'bills' : 'subscriptions'}`, why: `${list.length} of them, ${money(total(list, monthly) * 12)} a year`, run: () => go('subscriptions') });
  }
  return out;
};
