/** Made-up data, so the pages can be looked at before there is any real data. Ids start with the shared example mark. */
import { addDays, addMonths, daysBetween, fromDay, today } from '../../core/dates';
import { applyRemote, newId, type Rec } from '../../core/store';
import { emit } from '../../core/bus';
import { EXAMPLE } from '../home/examples';
import { addSub } from '../subscriptions/data';
import { accounts, debts, goalEntries, goals, incomes, planned, type Tx } from './data';
import { payDates } from './pay';

const id = () => `${EXAMPLE}${newId()}`;
export const addFinanceExamples = () => {
  const t = today.peek(), start = addDays(t, -170), yesterday = addDays(t, -1);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const account = accounts.add({ name: 'Current account', balance: 62000, balanceDay: addDays(start, -1), type: 'everyday' }, id()).id;
  accounts.add({ name: 'Rainy day', balance: 145000, balanceDay: t, type: 'savings' }, id());
  const pay = { name: 'Northgate Supplies', amount: 168000, day: addDays(t, 9 - ((fromDay(addDays(t, 9)).getDay() + 2) % 7)), repeat: { every: 4, unit: 'week' as const }, workdays: true };
  incomes.add({ ...pay, main: true, shop: 'northgate supplies' }, id());
  const list: Partial<Tx>[] = [];
  const add = (day: string, name: string, amount: number, bankCategory: string) => { if (day >= start && day <= yesterday) list.push({ day, name, amount, bankCategory }); };
  for (const d of payDates(pay, start, yesterday)) { add(d, pay.name, pay.amount + Math.round(random() * 8000 - 4000), 'Income'); add(d, 'Rainy day pot', -12000, 'Savings'); }
  for (let i = 0; i <= daysBetween(start, yesterday); i++) {
    const d = addDays(start, i), dow = fromDay(d).getDay(), recent = daysBetween(d, t) < 12;
    if (dow === 6) add(d, 'Fern & Field Grocers', -Math.round(4200 + random() * 2600), 'Groceries');
    if (dow === 3) add(d, 'Corner Pantry', -Math.round(700 + random() * 900), 'Groceries');
    if (dow >= 1 && dow <= 5 && random() < 0.5) add(d, 'City Buses', -350, 'Transport');
    if (dow === 5 || (recent && dow === 2)) add(d, 'Noodle Lantern', -Math.round(1300 + random() * 1600), 'Eating out');
    if (random() < 0.28) add(d, 'Moth & Bean Coffee', -Math.round(310 + random() * 300), 'Eating out');
    if (random() < 0.06) add(d, 'Paper Crane Books', -Math.round(900 + random() * 2200), 'Shopping');
    if (random() < 0.03) add(d, 'Pixel Arcade', -1500, 'Entertainment');
  }
  const regular: [string, number, number, string, 'sub' | 'bill', string][] = [['Rent', 64000, 12, 'bills', 'bill', 'Standing order'], ['Council tax', 13200, 18, 'bills', 'bill', 'Direct debit'], ['Energy', 9400, 23, 'bills', 'bill', 'Direct debit'], ['Netflix', 1099, 2, 'entertainment', 'sub', 'Debit card'], ['Spotify', 1199, 15, 'entertainment', 'sub', 'Debit card'], ['Gym', 2499, 6, 'health', 'sub', 'Direct debit']];
  for (const [name, price, inDays, category, type, method] of regular) {
    const next = addDays(t, inDays);
    for (let n = 1; n < 7; n++) add(addMonths(next, -n), name, -(name === 'Netflix' && n === 1 ? 1299 : price), { bills: 'Bills', entertainment: 'Entertainment', health: 'Health' }[category]!);
    addSub({ name, price, day: next, category, type, method, usedAt: null }, id());
  }
  addSub({ name: 'Window cleaner', price: 1200, day: addDays(t, -1), repeat: { every: 4, unit: 'week' }, category: 'bills', type: 'bill', method: 'Cash', auto: false, paidTo: addDays(t, -2) }, id());
  addSub({ name: 'Cloud storage', price: 7999, day: addDays(t, 40), repeat: { every: 1, unit: 'year' }, category: 'general', method: 'PayPal', remind: 14 }, id());
  for (let n = 1; n < 5; n++) add(addMonths(addDays(t, 9), -n), 'Headspace', -999, 'Health');
  const now = Date.now();
  applyRemote(list.map((d): Rec<Tx> => ({ id: id(), kind: 'fin-transaction', createdAt: now, updatedAt: now, deletedAt: null, dirty: 1, data: { time: '', text: '', category: null, notes: '', source: 'file', batch: null, account, ...d } as Tx })));
  const trip = goals.add({ name: 'Week in the Lakes', target: 90000, start: 15000, startDay: addDays(t, -120), by: addDays(t, 190), regular: 7500, pot: null }, id()).id;
  for (const n of [92, 64, 36, 8]) goalEntries.add({ goal: trip, day: addDays(t, -n), amount: 7500, note: '' }, id());
  goals.add({ name: 'New laptop', target: 110000, start: 22000, startDay: addDays(t, -60), by: addDays(t, 120), regular: 5000, pot: null }, id());
  debts.add({ name: 'Credit card', balance: 124000, balanceDay: addDays(t, -20), apr: 23.9, minimum: 6000, due: addDays(t, 11), paidTo: yesterday }, id());
  debts.add({ name: 'Sofa', balance: 48000, balanceDay: addDays(t, -20), apr: 0, minimum: 4000, due: addDays(t, 20), paidTo: yesterday }, id());
  planned.add({ name: 'Car service', amount: -24000, day: addDays(t, 47), repeat: null }, id());
  emit('changed', undefined);
};
