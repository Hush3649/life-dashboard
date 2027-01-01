import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { addDays, today } from '../src/core/dates';
import { remove, wipeDevice } from '../src/core/store';
import { lastBalance, parseDate, readLines, readStatement } from '../src/pages/finance/csv';
import { money, parseMoney } from '../src/pages/finance/money';
import { bankHolidays, easter, nextExtra, payDates, payMonths, periodAt } from '../src/pages/finance/pay';
import { accounts, addTx, setFin, balanceOf, inBillsPots, isBillsPot, putBy, categoryOf, debts, entries, goals, guess, incomes, payDebt, debtLeft, goalSaved, planImport, remember, runImport, setCategory, shopKey, totals, txs } from '../src/pages/finance/data';
import { afterNextMonth, byCategory, everyday, flows, forecast, foundPay, foundSubs, goalPlan, NOTHING, payoff, priceChanges, safeToSpend } from '../src/pages/finance/sums';
import { advice, aimFor, goalFromCut, grow } from '../src/pages/finance/advice';
import { dayBudget, dayMoney, keepDay } from '../src/pages/finance/today';
import { challenges, saved, whole } from '../src/pages/finance/challenge';
import { addSub, answerUse, blankSub, endSub, guessSite, monthly, nextRenewal, onTrial, setPaid, subs, subDates, toAsk, unpaid, yearly } from '../src/pages/subscriptions/data';

beforeEach(async () => { await wipeDevice(); today.value = '2027-01-01'; });
const fourWeekly = { day: '2027-01-08', repeat: { every: 4, unit: 'week' as const }, workdays: true };
const MONZO = `Transaction ID,Date,Time,Type,Name,Emoji,Category,Amount,Currency,Local amount,Local currency,Notes and #tags,Address,Receipt,Description,Category split,Money Out,Money In
tx_1,01/12/2026,08:15:10,Card payment,Tesco,🍏,Groceries,-12.40,GBP,-12.40,GBP,,"1 High St, Town",,TESCO STORES 3297,,-12.40,
tx_2,02/12/2026,00:05:00,Pot transfer,Holiday,,Transfers,-50.00,GBP,-50.00,GBP,"two
lines",,,pot,,-50.00,
tx_3,03/12/2026,09:00:00,Faster payment,ACME LTD,,Income,1500.00,GBP,1500.00,GBP,,,,WAGES,,,1500.00
tx_4,03/12/2026,09:00:00,Card payment,Check,,General,0.00,GBP,0.00,GBP,,,,CHECK,,,
bad,not a date,,,,,,x,,,,,,,,,,`;
const load = (text: string, account: string) => { const plan = planImport(readLines(readStatement(text)).lines, account); return { plan, ids: runImport(plan, account, false) }; };
const account = (balance = 100000, balanceDay = '2026-11-30') => accounts.add({ name: 'Monzo', balance, balanceDay, type: 'everyday' });

test('money is read in the ways banks write it', () => {
  for (const [s, p] of [['£1,234.50', 123450], ['-5', -500], ['(12.00)', -1200], ['20.00 DR', -2000], ['20.00 CR', 2000], ['1.234,56', 123456], ['12,50', 1250], ['1,234', 123400], ['−3.1', -310], ['', null], ['abc', null], ['1.2.3', null]] as const) expect(parseMoney(s), s).toBe(p);
  expect(money(-123450)).toBe('−£1,234.50');
  expect(money(-0)).toBe('£0.00');
});
test('dates are British', () => {
  for (const [s, d] of [['03/04/2027', '2027-04-03'], ['2027-04-03', '2027-04-03'], ['3 Apr 2027', '2027-04-03'], ['03-Apr-27', '2027-04-03'], ['03/04/27 10:11', '2027-04-03'], ['13/13/2027', null], ['31/02/2027', null]] as const) expect(parseDate(s), s).toBe(d);
});
test('statements from different banks', () => {
  const m = readStatement(MONZO);
  expect(m.bank).toBe('Monzo');
  const { lines, skipped } = readLines(m);
  expect(lines.map(l => [l.day, l.name, l.amount])).toEqual([['2026-12-01', 'Tesco', -1240], ['2026-12-02', 'Holiday', -5000], ['2026-12-03', 'ACME LTD', 150000]]);
  expect(skipped).toBe(1);
  const lloyds = readLines(readStatement('Transaction Date,Transaction Type,Sort Code,Account Number,Transaction Description,Debit Amount,Credit Amount,Balance\n05/12/2026,DEB,11-22-33,123,COSTA,3.50,,96.50\n04/12/2026,FPI,11-22-33,123,PAY,,100.00,100.00')).lines;
  expect(lloyds.map(l => l.amount)).toEqual([-350, 10000]);
  expect(lastBalance(lloyds)).toEqual({ day: '2026-12-05', balance: 9650 });
  const nationwide = readLines(readStatement('"Account Name:","Current"\n"Account Balance:","£10"\n\n"Date","Transaction type","Description","Paid out","Paid in","Balance"\n"05 Dec 2026","Visa","SHOP","£1,003.50","","£96.50"')).lines;
  expect(nationwide[0]).toMatchObject({ day: '2026-12-05', amount: -100350, name: 'SHOP' });
  const hsbc = readLines(readStatement('05/12/2026,GREGGS,-3.20\n06/12/2026,PAY,100.00')).lines;
  expect(hsbc.map(l => [l.name, l.amount])).toEqual([['GREGGS', -320], ['PAY', 10000]]);
});

test('bank holidays', () => {
  expect([2026, 2027, 2028].map(easter)).toEqual(['2026-04-05', '2027-03-28', '2028-04-16']);
  expect([...bankHolidays(2027)].sort()).toEqual(['2027-01-01', '2027-03-26', '2027-03-29', '2027-05-03', '2027-05-31', '2027-08-30', '2027-12-27', '2027-12-28']);
  expect([...bankHolidays(2026)].sort()).toEqual(['2026-01-01', '2026-04-03', '2026-04-06', '2026-05-04', '2026-05-25', '2026-08-31', '2026-12-25', '2026-12-28']);
  expect([...bankHolidays(2022)].filter(d => d > '2022-12')).toEqual(['2022-12-26', '2022-12-27']);
});
test('four-weekly pay: dates, bank holidays and the month with the 13th pay', () => {
  expect(payDates(fourWeekly, '2027-01-01', '2027-04-30')).toEqual(['2027-01-08', '2027-02-05', '2027-03-05', '2027-04-02', '2027-04-30']);
  // Good Friday 2027 is 26 March: paid the Thursday before.
  expect(payDates({ ...fourWeekly, day: '2027-02-26' }, '2027-03-01', '2027-03-31')).toEqual(['2027-03-25']);
  // Runs backwards from a later known pay day.
  expect(payDates({ ...fourWeekly, day: '2027-04-30' }, '2027-01-01', '2027-01-31')).toEqual(['2027-01-08']);
  const months = payMonths(fourWeekly, '2027-01-15', 12);
  expect(months.filter(m => m.extra).map(m => m.month)).toEqual(['2027-04-01']);
  expect(months.reduce((n, m) => n + m.days.length, 0)).toBe(13);
  expect(nextExtra(fourWeekly, '2027-05-01')!.month).toBe('2028-03-01');
  expect(payMonths({ ...fourWeekly, repeat: { every: 1, unit: 'month' } }, '2027-01-01', 12).some(m => m.extra)).toBe(false);
});
test('pay periods run from one pay day to the day before the next', () => {
  expect(periodAt('2027-02-04', 'pay', fourWeekly)).toMatchObject({ from: '2027-01-08', to: '2027-02-04' });
  expect(periodAt('2027-02-05', 'pay', fourWeekly)).toMatchObject({ from: '2027-02-05', to: '2027-03-04' });
  expect(periodAt('2027-02-05', 'pay', fourWeekly, 2)).toMatchObject({ from: '2026-12-11', to: '2027-01-07' });
  expect(periodAt('2027-02-05', 'month', fourWeekly, 2)).toMatchObject({ from: '2026-12-01', to: '2026-12-31', label: 'December 2026' });
});

test('importing twice adds nothing, and deleted lines stay deleted unless asked for', () => {
  const a = account();
  expect(load(MONZO, a.id).ids).toHaveLength(3);
  expect(load(MONZO, a.id).plan).toMatchObject({ fresh: [], have: 3 });
  expect(balanceOf(accounts.get(a.id)!)).toBe(100000 - 1240 - 5000 + 150000);
  expect(totals(entries.value)).toEqual({ in: 150000, out: 1240, saved: 5000 });
  remove('tx:tx_1');
  const again = planImport(readLines(readStatement(MONZO)).lines, a.id);
  expect(again).toMatchObject({ fresh: [], have: 2, deleted: [{ id: 'tx:tx_1' }] });
  runImport(again, a.id, true);
  expect(txs.all).toHaveLength(3);
});
test('two equal payments on one day both count, and overlapping files do not double them', () => {
  const a = account();
  const day = 'Date,Description,Amount\n05/12/2026,BUS 12,-1.75\n05/12/2026,BUS 12,-1.75\n';
  load(day, a.id);
  load(`${day}06/12/2026,BUS 12,-1.75\n`, a.id);
  expect(txs.all).toHaveLength(3);
});
test('a typed payment is swapped for the one on the statement', () => {
  const a = account();
  const typed = addTx({ name: 'lunch', amount: -1240, account: a.id, day: '2026-11-30', category: 'gifts', notes: 'for Sam' });
  load(MONZO, a.id);
  expect(txs.get(typed.id)).toBeUndefined();
  expect(txs.get('tx:tx_1')!.data).toMatchObject({ category: 'gifts', notes: 'for Sam' });
});
test('shops are remembered', () => {
  expect(shopKey('TESCO STORES 3297')).toBe(shopKey('Tesco Stores 6021'));
  expect(shopKey('O2')).toBe('o2');
  expect(shopKey('12345')).toBe('12345');
  const a = account();
  const one = addTx({ name: 'CORNER SHOP 0012', amount: -500, account: a.id }), two = addTx({ name: 'Corner Shop 0099', amount: -700, account: a.id });
  expect(categoryOf(one.data)).toBe('general');
  setCategory(one, 'groceries', true);
  expect(entries.value.map(t => t.cat)).toEqual(['groceries', 'groceries']);
  setCategory(two, 'gifts', false);
  expect(entries.value.map(t => t.cat).sort()).toEqual(['gifts', 'groceries']);
  remember('acme', 'Acme', 'income');
  expect(categoryOf({ ...one.data, name: 'ACME LTD' })).toBe('income');
  expect(guess({ name: 'Refund', text: '', amount: 500, bankCategory: 'Shopping' })).toBe('shopping');
});

const addPay = () => incomes.add({ name: 'Pay', amount: 160000, ...fourWeekly, main: true, shop: null });
test('what is left after next month, and what is safe to spend', () => {
  account(50000, '2026-12-31');
  addPay();
  addSub({ name: 'Netflix', price: 1000, day: '2027-01-05' });
  addSub({ name: 'Rent', type: 'bill', price: 60000, day: '2027-01-20' });
  addSub({ name: 'Gone', price: 9999, day: '2027-01-06', ended: '2026-12-01' });
  const r = afterNextMonth('2027-01-01');
  expect(r).toMatchObject({ end: '2027-02-28', now: 50000, coming: 320000, billsNow: -61000, billsNext: -61000, usual: -0, left: 248000 });
  expect(safeToSpend('2027-01-01')).toMatchObject({ pay: '2027-01-08', days: 7, total: 49000, perDay: 7000 });
  const f = forecast('2027-01-01', 30);
  expect(f.points.find(p => p.day === '2027-01-08')!.balance).toBe(209000);
  expect(f.end).toBe(149000);
  expect(forecast('2027-01-01', 30, { ...NOTHING, payPct: -50, once: -10000, onceDay: '2027-01-10' }).end).toBe(149000 - 80000 - 10000);
});
test('a payment already on the statement is not forecast again', () => {
  const a = account(50000, '2026-12-30');
  addSub({ name: 'Netflix', price: 1000, day: '2027-01-02' });
  expect(flows('2027-01-01', '2027-01-10')).toHaveLength(1);
  addTx({ name: 'NETFLIX.COM', amount: -1000, account: a.id, day: '2026-12-31' });
  expect(flows('2027-01-01', '2027-01-10')).toHaveLength(0);
});
test('everyday spending leaves out bills, and sets the usual for each category', () => {
  const a = account();
  const rows = ['Date,Description,Amount'];
  for (let i = 0; i < 28; i++) rows.push(`${String(i + 1).padStart(2, '0')}/12/2026,TESCO 123,-10.00`);
  rows.push('10/12/2026,NETFLIX,-9.99');
  load(rows.join('\n'), a.id);
  addSub({ name: 'Netflix', price: 999, day: '2027-01-10' });
  expect(everyday()).toMatchObject({ perDay: 1000, days: 28 });
  today.value = '2027-01-10';
  addTx({ name: 'Tesco', amount: -20000, account: a.id, day: '2027-01-05' });
  expect(byCategory('2027-01-10', 'month')[0]).toMatchObject({ id: 'groceries', spent: 20000, usual: 10000 });
});
test('regular payments and pay are found on statements', () => {
  const a = account();
  const rows = ['Date,Description,Amount'];
  for (const d of ['05/10/2026', '05/11/2026', '05/12/2026']) rows.push(`${d},GYMBOX,-25.00`, `${d},APPLE.COM/BILL,-0.99`);
  for (const d of ['18/10/2026', '18/11/2026', '18/12/2026']) rows.push(`${d},APPLE.COM/BILL,-8.99`);
  for (const d of ['18/09/2026', '16/10/2026', '13/11/2026', '11/12/2026']) rows.push(`${d},ACME LTD,${d[0] === '1' ? '1600.00' : '1400'}`);
  for (const d of ['02/12/2026', '07/12/2026', '20/12/2026']) rows.push(`${d},CORNER SHOP,-5.00`);
  load(rows.join('\n'), a.id);
  expect(foundSubs().map(f => [f.key, f.amount, f.repeat])).toEqual([['gymbox', -2500, { every: 1, unit: 'month' }], ['apple bill', -899, { every: 1, unit: 'month' }], ['apple bill', -99, { every: 1, unit: 'month' }]]);
  expect(foundPay()).toMatchObject([{ key: 'acme', amount: 160000, repeat: { every: 4, unit: 'week' }, day: '2026-12-11' }]);
  addSub({ name: 'Gym', price: 2000, shop: 'gymbox', day: '2027-01-05' });
  expect(foundSubs()).toHaveLength(2);
  expect(priceChanges()).toMatchObject([{ price: 2500 }]);
});

test('subscriptions: totals, renewals and the question', () => {
  const s = addSub({ name: 'Music', price: 1000, day: '2027-01-03' });
  const four = { ...blankSub(), price: 1000, repeat: { every: 4, unit: 'week' as const } };
  expect([yearly(s.data), monthly(s.data), yearly(four)]).toEqual([12000, 1000, 13000]);
  expect(nextRenewal(s.data, '2027-01-04')).toBe('2027-02-03');
  expect(nextRenewal({ ...four, repeat: { every: 2, unit: 'year' }, day: '2027-01-01' }, '2027-01-02')).toBe('2029-01-01');
  expect(toAsk('2027-01-01')).toHaveLength(1);
  answerUse(s.id, '2027-01-03', 'yes');
  expect(toAsk('2027-01-01')).toHaveLength(0);
  expect(toAsk('2027-02-01')).toHaveLength(1);
  answerUse(s.id, '2027-02-03', 'no');
  expect(toAsk('2027-03-02')).toHaveLength(0);
  endSub(s.id);
  expect(subDates('2027-01-01', '2027-12-31')).toHaveLength(0);
  expect(guessSite('Netflix Premium')).toBe('netflix.com');
  expect(guessSite("Aaron's gym")).toBe('');
});
test('bills paid by hand stay due until ticked', () => {
  const b = addSub({ name: 'Window cleaner', type: 'bill', price: 1500, day: '2027-01-02', auto: false });
  expect(unpaid(b.data, '2027-02-10')).toEqual(['2027-01-02', '2027-02-02']);
  setPaid(b.id, '2027-01-02', true);
  expect(unpaid(subs.get(b.id)!.data, '2027-02-10')).toEqual(['2027-02-02']);
  expect(subDates('2027-01-01', '2027-02-28').map(d => d.done)).toEqual([true, false]);
  setPaid(b.id, '2027-01-02', false);
  expect(unpaid(subs.get(b.id)!.data, '2027-01-10')).toEqual(['2027-01-02']);
});

test('pay typed in and the same pay from the bank count once', () => {
  const a = account(0, '2026-12-01');
  addPay();
  addTx({ name: 'Pay', amount: 160000, account: a.id, day: '2026-12-11', category: 'income', notes: 'mine' });
  const bank = (id: string, day: string, amount: number) => txs.add({ day, time: '', name: 'ACME LTD', text: '', amount, account: a.id, bankCategory: 'income', category: null, notes: '', source: 'bank', batch: null }, id);
  bank('tx:b1', '2026-12-11', 160000);
  expect(balanceOf(accounts.get(a.id)!)).toBe(160000);
  expect(totals(entries.value).in).toBe(160000);
  expect(entries.value[0].notes).toBe('mine');
  // A second equal payment from the bank is a real one.
  bank('tx:b2', '2026-12-12', 160000);
  expect(totals(entries.value).in).toBe(320000);
  remove('tx:b2');
  // The employer's name differs from "Pay" and so does the amount, but this pay has arrived and is not still to come.
  bank('tx:b3', '2027-01-08', 168000);
  expect(flows('2027-01-08', '2027-02-04').filter(f => f.kind === 'pay')).toHaveLength(0);
  // It is offered as the same income, not as another one.
  bank('tx:b4', '2026-11-13', 161000);
  expect(foundPay()).toMatchObject([{ key: 'acme', same: { data: { name: 'Pay' } } }]);
});
test('goals and debts', () => {
  addPay();
  const a = account();
  const g = goals.add({ name: 'Trip', target: 100000, start: 10000, startDay: '2026-12-01', by: '2027-04-30', regular: 20000, pot: 'holiday' });
  load(MONZO, a.id);
  expect(goalSaved(g)).toBe(15000);
  expect(goalPlan(g.data, 15000, '2027-01-01')).toMatchObject({ left: 85000, unit: 'pay day', need: 17000, done: '2027-04-30', late: false });
  expect(goalPlan({ ...g.data, regular: 10000 }, 15000, '2027-01-01').late).toBe(true);
  const d = debts.add({ name: 'Card', balance: 10000, balanceDay: '2027-01-01', apr: 0, minimum: 5000, due: '2027-01-15', paidTo: null });
  payDebt(d, 4000, '2027-01-01');
  expect(debtLeft(d)).toBe(6000);
  const two = [{ id: 'a', name: 'a', balance: 100000, apr: 30, minimum: 3000 }, { id: 'b', name: 'b', balance: 20000, apr: 5, minimum: 2000 }];
  const rate = payoff(two, 5000, 'rate'), small = payoff(two, 5000, 'small');
  expect(rate.interest).toBeLessThan(small.interest);
  expect(small.cleared.b).toBeLessThan(rate.cleared.b);
  expect(rate.line.at(-1)).toBe(0);
  expect(payoff([{ ...two[0], minimum: 1000 }], 0, 'rate').months).toBeNull();
});

test('bills seen on statements are taken off before they are added to Subscriptions', () => {
  today.value = '2027-01-01';
  const a = account(1855, '2026-12-31');
  addPay();
  const pay = (name: string, amount: number, days: string[], bankCategory: string) => days.forEach(day => addTx({ name, amount, day, bankCategory, account: a.id, source: 'bank' }));
  accounts.patch(a.id, { balanceDay: '2027-01-01' });
  pay('Acme Lettings', -90000, ['2026-11-01', '2026-12-01', '2027-01-01'], 'general');
  pay('Town Council', -10000, ['2026-11-16', '2026-12-16'], 'bills');
  pay('Same Cafe', -1000, ['2026-11-16', '2026-12-16'], 'eating_out');
  const r = afterNextMonth('2027-01-01');
  expect(r.bills.map(f => [f.name, f.day, f.amount])).toEqual([['Town Council', '2027-01-16', -10000], ['Acme Lettings', '2027-02-01', -90000], ['Town Council', '2027-02-16', -10000]]);
  expect(r.left).toBe(1855 + 320000 - 110000);
  // Rent is not also counted as everyday spending.
  expect(everyday()!.perDay * everyday()!.days).toBeCloseTo(2000);
  addSub({ name: 'Rent', type: 'bill', price: 90000, day: '2027-02-01', shop: 'acme lettings' });
  expect(afterNextMonth('2027-01-01').left).toBe(r.left);
});

test('bills paid from a pot come out of the pot, not the money to spend', () => {
  today.value = '2027-01-02';
  const a = account(5000, '2027-01-02');
  addPay();
  const pot = accounts.add({ name: 'Bills', balance: 12000, balanceDay: '2027-01-02', type: 'savings' });
  const save = accounts.add({ name: 'Holiday', balance: 30000, balanceDay: '2027-01-02', type: 'savings' });
  const line = (name: string, amount: number, day: string, bankCategory: string) => addTx({ name, amount, day, bankCategory, account: a.id, source: 'bank' });
  for (const [moved, taken] of [['2026-10-04', '2026-10-05'], ['2026-11-05', '2026-11-05'], ['2026-12-04', '2026-12-05']]) { line('Bills', 11000, moved, 'savings'); line('Town Council', -11000, taken, 'bills'); }
  line('Holiday', 2000, '2026-12-05', 'savings'); line('Cafe', -2000, '2026-12-05', 'eating_out');
  expect([isBillsPot(pot), isBillsPot(save), inBillsPots(), putBy()]).toEqual([true, false, 12000, 30000]);
  expect(flows('2027-01-02', '2027-01-07')).toMatchObject([{ name: 'Town Council', day: '2027-01-05', pot: true }]);
  expect(safeToSpend('2027-01-02')!.total).toBe(5000);
  accounts.patch(pot.id, { balance: 10000 });
  expect(safeToSpend('2027-01-02')!.total).toBe(4000);
  expect(afterNextMonth('2027-01-02')).toMatchObject({ now: 5000, pot: 10000, left: 15000 + 320000 - 22000 });
  accounts.patch(pot.id, { keepApart: true });
  expect(safeToSpend('2027-01-02')!.total).toBe(-6000);
});

test('the penny challenge is found in pot transfers, starts again, and is in the forecast', () => {
  today.value = '2027-01-01';
  const a = account(100000, '2027-01-01');
  const put = (name: string, day: string, pence: number) => addTx({ name, amount: -pence, day, bankCategory: 'savings', account: a.id, source: 'bank' });
  for (let i = 0; i < 20; i++) { put('Saving Challenge (2026)', addDays('2027-01-01', -i), 354 - i); put('Savings', addDays('2026-12-31', -i), 365 - i); put('Savings', addDays('2026-12-31', -i), 40); put('Bills', addDays('2027-01-01', -i), (i * 37) % 99 + 1); }
  put('Savings', '2027-01-01', 1); put('Savings', '2027-01-01', 40); put('Saving Challenge (2027)', '2027-01-01', 1);
  const c = challenges('2027-01-01');
  expect(c.map(x => [x.name, x.today, x.end])).toEqual([['Saving Challenge (2026)', 354, '2027-01-12'], ['Savings', 1, '2027-12-31'], ['Saving Challenge (2027)', 1, '2027-12-31']]);
  expect([saved(c[0]), whole(c[1])]).toEqual([62835, 66795]);
  expect(flows('2027-01-01', '2027-01-03').map(f => f.amount)).toEqual([-2, -2, -355, -3, -3, -356]);
  expect(grow('2027-01-01', 0, 0).at(-1)).toBe(2 * (66795 - 1) + 66795 - 62835);
  expect(challenges('2027-01-10')).toEqual([]);
});
test('what could be saved comes from the quieter weeks, and a trim becomes a goal', () => {
  today.value = '2027-01-01';
  const a = account(100000, '2026-12-31');
  addPay();
  const spend = (name: string, pounds: number, back: number, bankCategory: string) => addTx({ name, amount: -pounds * 100, day: addDays('2026-12-31', -back), bankCategory, account: a.id, source: 'bank' });
  for (let w = 0; w < 12; w++) { spend('Town Grocer', 40, w * 7, 'groceries'); spend('Noodle Bar', w % 2 ? 10 : 50, w * 7 + 1, 'eating_out'); if (w !== 5) spend('Sam Example', 30, w * 7 + 2, 'general'); }
  for (const b of [0, 30, 61]) spend('Acme Lettings', 800, b, 'bills');
  spend('Big Coat Shop', 200, 9, 'shopping');
  spend('Noodle Bar', 1, 83, 'eating_out');
  expect(aimFor([50, 10, 50, 10], 'steady', 'eating_out')).toBe(10.5); // never under 35% of usual
  expect(aimFor([50, 10, 50, 10], 'easy', 'eating_out')).toBe(20);
  const r = advice('2027-01-01', 'steady')!;
  expect(r.income).toBe(Math.round(160000 * 13 / 12));
  expect(r.bills).toBe(80000);
  expect(r.steady).toBe(Math.round(33000 / 12 * 52 / 12));
  expect(r.oneOffs).toBe(Math.round(20000 / 12 * 52 / 12));
  expect(r.cuts.map(c => c.name)).toEqual(['Eating out']);
  const freeBefore = r.free, undo = goalFromCut('2027-01-01', r.cuts[0], r);
  const g = goals.all[0].data;
  expect(g).toMatchObject({ name: 'Less on eating out', regular: Math.round(r.cuts[0].save * 12 / 13 / 100) * 100 });
  expect(g.target).toBe(g.regular * 13);
  const next = advice('2027-01-01', 'steady')!;
  expect(next.cuts[0].goal).toBe(true);
  expect(next.free).toBeLessThan(freeBefore);
  undo();
  expect(goals.all.length).toBe(0);
});

test('price rises are spotted on the due day, and not from other buys or bills that vary', () => {
  today.value = '2027-01-20';
  const a = account(100000, '2027-01-20');
  const buy = (name: string, pence: number, ...days: string[]) => days.forEach(day => addTx({ name, amount: -pence, day, account: a.id, source: 'bank', bankCategory: 'entertainment' }));
  buy('Netflix', 1099, '2026-11-10', '2026-12-10'); buy('Netflix', 1799, '2027-01-10'); // up by more than half
  buy('Bookshop', 899, '2026-12-05', '2027-01-05'); buy('Bookshop', 1050, '2027-01-16'); // just a book
  buy('Phone Co', 1200, '2026-11-14', '2026-12-14'); buy('Phone Co', 1350, '2027-01-14');
  buy('Energy', 7643, '2026-11-16'); buy('Energy', 6419, '2026-12-16'); buy('Energy', 7000, '2027-01-16');
  const n = addSub({ name: 'Netflix', price: 1099, day: '2026-11-10' });
  addSub({ name: 'Bookshop', price: 899, day: '2026-12-05' });
  addSub({ name: 'Phone Co', type: 'bill', price: 1200, day: '2026-11-14' });
  addSub({ name: 'Energy', type: 'bill', price: 6419, day: '2026-11-16' });
  expect(priceChanges().map(c => [c.rec.data.name, c.price])).toEqual([['Netflix', 1799], ['Phone Co', 1350]]);
  subs.patch(n.id, { price: 1799, was: [{ price: 1099, until: '2027-01-10' }] });
  expect(priceChanges().map(c => c.rec.data.name)).toEqual(['Phone Co']);
});
test('a free trial warns in time, asks, and is charged only from its end', () => {
  today.value = '2027-01-20';
  const r = addSub({ name: 'Film Club', price: 999, day: '2027-01-27', trialEnds: '2027-01-27', remind: null });
  expect(onTrial(r.data, '2027-01-20')).toBe(true);
  expect(subDates('2027-01-01', '2027-02-28').map(d => [d.title, d.day, d.remind])).toEqual([['Film Club free trial ends, then £9.99 monthly', '2027-01-27', [0, 1, 3]], ['Film Club £9.99', '2027-02-27', undefined]]);
  expect(flows('2027-01-20', '2027-02-28').filter(f => f.id === r.id).map(f => f.day)).toEqual(['2027-01-27', '2027-02-27']);
  expect(toAsk('2027-01-23')).toEqual([]);
  expect(toAsk('2027-01-24')).toMatchObject([{ day: '2027-01-27' }]);
  expect(onTrial(r.data, '2027-01-28')).toBe(false);
});

test('the daily budget leaves out bills, holds still while you spend, and takes the lower of usual and affordable', () => {
  today.value = '2027-01-29'; // pay on 5 Feb: seven days
  const a = account(90000, '2027-01-28');
  addPay();
  addSub({ name: 'Rent', type: 'bill', price: 20000, day: '2027-02-01' });
  const buy = (name: string, pence: number, day: string, bankCategory = 'eating_out') => addTx({ name, amount: -pence, day, bankCategory, account: a.id, source: 'bank' });
  expect(dayBudget('2027-01-29')).toMatchObject({ budget: 10000, spent: 0, left: 10000, usual: null });
  buy('Noodle Bar', 1250, '2027-01-29');
  buy('Rent', 20000, '2027-01-29', 'bills'); // paid early, and not part of the day
  expect(dayBudget('2027-01-29')).toMatchObject({ budget: 10000, spent: 1250, left: 8750 });
  setFin('dayBudget', 1000);
  expect(dayBudget('2027-01-29')).toMatchObject({ budget: 1000, left: -250, own: true });
  keepDay('2027-01-29', 1000);
  today.value = '2027-01-30';
  expect(dayMoney('2027-01-29')).toEqual({ budget: 1000, spent: 1250 });
  expect(dayMoney('2027-01-27')).toBeNull();
  setFin('dayBudget', null);
  for (let i = 0; i < 35; i++) buy('Noodle Bar', 700, addDays('2027-01-30', -i));
  const usual = dayBudget('2027-01-30')!;
  expect(usual.budget).toBe(Math.floor(usual.usual! / 100) * 100);
  expect(usual.budget).toBeLessThan(usual.afford);
  accounts.patch(a.id, { balance: 24000 }); // almost nothing until pay, with savings behind it
  accounts.add({ name: 'Rainy day', balance: 50000, balanceDay: '2027-01-30', type: 'savings' });
  const lean = dayBudget('2027-01-30')!;
  expect([lean.budget > lean.afford, lean.budget <= usual.budget, lean.fromSavings > 0]).toEqual([true, true, true]);
  today.value = '2027-02-05'; // pay day, before it lands
  expect(dayBudget('2027-02-05')!.afford).toBeGreaterThan(4000);
});
