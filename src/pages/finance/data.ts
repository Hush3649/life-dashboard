/** Everything the finance page saves. One record per thing, so two devices can change different things at once. */
import { computed } from '@preact/signals';
import { allRecords, applyRemote, collection, getRec, newId, put, remove, restore, type Rec } from '../../core/store';
import { addDays, daysBetween, toDay, today, type Day, type Repeat } from '../../core/dates';
import { emit } from '../../core/bus';
import { lastBalance, type Line } from './csv';
import type { Pence } from './money';
import type { PayPlan, PeriodMode } from './pay';

export interface Account {
  name: string;
  /** What was in it at the end of `balanceDay`. Later transactions are added to this. */
  balance: Pence;
  balanceDay: Day;
  /** Savings are counted in what the person has, but not in what is there to spend. */
  type: 'everyday' | 'savings' | 'bills';
  /** The person said this pot is savings, so it is not taken for a bills pot by itself. */
  keepApart?: boolean;
}
export interface Tx {
  day: Day;
  time: string;
  name: string;
  /** The bank's own wording. */
  text: string;
  /** Negative is money out. */
  amount: Pence;
  account: string;
  bankCategory: string;
  /** Set for this one only. Left null, the shop's remembered category is used. */
  category: string | null;
  notes: string;
  source: 'file' | 'typed' | 'bank';
  /** The import it came in with. */
  batch: string | null;
}
/** The remembered category and, if the person likes, a nicer name for one shop. */
export interface Shop { key: string; name: string; /** Empty when only the name was changed. */ category: string }
export interface Category { name: string; kind: Kind; /** A limit for each month, or null. */ budget: Pence | null }
export interface Income { name: string; amount: Pence; day: Day; repeat: Repeat | null; /** The main pay sets the pay periods. */ main: boolean; /** Paid early when the day is a weekend or bank holiday. */ workdays: boolean; /** As written on statements. */ shop: string | null }
export interface Goal { name: string; target: Pence; start: Pence; startDay: Day; by: Day | null; /** Put aside each pay day. */ regular: Pence; /** A pot or payee on statements whose transfers count. */ pot: string | null; /** The suggestion it was made from. */ from?: string }
export interface GoalEntry { goal: string; day: Day; amount: Pence; note: string }
export interface Debt { name: string; balance: Pence; balanceDay: Day; /** Yearly rate in percent. */ apr: number; minimum: Pence; /** A day it is due. It repeats monthly from here. */ due: Day; paidTo: Day | null }
export interface DebtPayment { debt: string; day: Day; amount: Pence; /** The due date it settled, and what was settled before, so deleting it makes that one due again. */ due?: Day; before?: Day | null }
/** A planned one-off or repeating item, such as a car service or a bonus. */
export interface Planned { name: string; amount: Pence; day: Day; repeat: Repeat | null }
export interface Scenario { name: string; payPct: number; everydayPct: number; monthly: Pence; once: Pence; onceDay: Day | null; cancel: string[] }
export interface FinSettings {
  period: PeriodMode;
  /** Usual spending a month outside bills, if the person wants to set it. */
  everyday: Pence | null;
  /** What to spend in a day, if the person wants to set it. */
  dayBudget: Pence | null;
  /** Kept back as a cushion when working out what is safe to spend. */
  cushion: Pence;
  debtOrder: 'rate' | 'small';
  debtExtra: Pence;
  logoKey: string;
  logosOnline: boolean;
  /** Where the money put aside each pay day goes, once the person has settled on it. */
  split: Split | null;
  /** What savings earn a year, in percent. */
  savingsRate: number;
}
/** `parts` are whole percentages that add up to 100, by the row they belong to. It counts from the pay day `since`. */
export interface Split { amount: Pence; parts: Record<string, number>; since: Day }
/** One line of the plan carried out. `period` is the pay day it belongs to. What it recorded elsewhere goes when it is taken back. */
export interface Move { period: Day; row: string; amount: Pence; day: Day; entry?: string; payment?: string; /** Kept for when the row has gone. */ name: string }

export const accounts = collection<Account>('fin-account');
export const txs = collection<Tx>('fin-transaction');
export const shops = collection<Shop>('fin-shop');
export const categories = collection<Category>('fin-category');
export const incomes = collection<Income>('fin-income');
export const goals = collection<Goal>('fin-goal');
export const goalEntries = collection<GoalEntry>('fin-goal-entry');
export const debts = collection<Debt>('fin-debt');
export const debtPayments = collection<DebtPayment>('fin-debt-payment');
export const planned = collection<Planned>('fin-planned');
export const moves = collection<Move>('fin-move');
export const scenarios = collection<Scenario>('fin-scenario');
/** Suggestions the person has turned down. */
export const dismissed = collection<{ key: string }>('fin-dismissed');
const settings = collection<{ value: unknown }>('fin-setting');

const DEFAULTS: FinSettings = { period: 'month', everyday: null, dayBudget: null, cushion: 0, debtOrder: 'rate', debtExtra: 0, logoKey: '', logosOnline: true, split: null, savingsRate: 0 };
export const fin = <K extends keyof FinSettings>(key: K): FinSettings[K] => {
  settings.all;
  return (settings.get(`fin-setting:${key}`)?.data.value as FinSettings[K]) ?? DEFAULTS[key];
};
export const setFin = <K extends keyof FinSettings>(key: K, value: FinSettings[K]) => { put('fin-setting', `fin-setting:${key}`, { value }); };
export const isDismissed = (key: string) => dismissed.all.some(r => r.data.key === key);
export const dismiss = (key: string) => dismissed.add({ key }, `dismissed:${key}`.slice(0, 200));

/* ---------- Categories ---------- */
/** spend and income are counted. move is money going between a person's own places, so it is neither. */
export type Kind = 'spend' | 'income' | 'move';
const BUILT_IN: Record<string, [string, Kind]> = {
  groceries: ['Groceries', 'spend'], eating_out: ['Eating out', 'spend'], transport: ['Transport', 'spend'], bills: ['Bills and home', 'spend'], shopping: ['Shopping', 'spend'],
  entertainment: ['Entertainment', 'spend'], health: ['Health and fitness', 'spend'], personal_care: ['Personal care', 'spend'], holidays: ['Holidays', 'spend'], family: ['Family', 'spend'], gifts: ['Gifts', 'spend'], charity: ['Charity', 'spend'],
  cash: ['Cash', 'spend'], finances: ['Fees and debts', 'spend'], general: ['Everything else', 'spend'],
  income: ['Income', 'income'], savings: ['Savings', 'move'], transfers: ['Transfers', 'move'],
};
export interface Cat { id: string; name: string; kind: Kind; budget: Pence | null; own: boolean }
export const allCategories = (): Cat[] => {
  const mine = categories.all;
  const at = (id: string) => mine.find(r => r.id === `category:${id}`)?.data;
  return [
    ...Object.entries(BUILT_IN).map(([id, [name, kind]]) => ({ id, name: at(id)?.name || name, kind, budget: at(id)?.budget ?? null, own: false })),
    ...mine.filter(r => !(r.id.replace('category:', '') in BUILT_IN)).map(r => ({ id: r.id.replace('category:', ''), name: r.data.name, kind: r.data.kind, budget: r.data.budget, own: true })),
  ];
};
/** What a category that comes with the app was first called. */
export const firstCatName = (id: string) => BUILT_IN[id]?.[0];
const catMap = computed(() => new Map(allCategories().map(c => [c.id, c])));
/** A deleted category falls back to Everything else. */
export const cat = (id: string): Cat => catMap.value.get(id) ?? catMap.value.get('general')!;
export const setBudget = (c: Cat, budget: Pence | null) => { categories.add({ name: c.name, kind: c.kind, budget }, `category:${c.id}`); };
export const addCategory = (name: string, kind: Kind = 'spend') => { const id = newId(); categories.add({ name: name.trim(), kind, budget: null }, `category:${id}`); return id; };

const BANK_NAMES: Record<string, string> = {
  'eating out': 'eating_out', 'personal care': 'personal_care', 'food & drink': 'eating_out', 'bills and services': 'bills', 'bills & services': 'bills', home: 'bills', lifestyle: 'entertainment', holiday: 'holidays', travel: 'transport', expenses: 'general', fitness: 'health', wellbeing: 'health', 'health & beauty': 'health', medical: 'health', payments: 'general', saving: 'savings', 'pot transfer': 'savings',
};
const fromBank = (s: string): string | null => {
  const k = s.toLowerCase().replaceAll('_', ' ').trim();
  const id = BANK_NAMES[k] ?? k.replaceAll(' ', '_');
  return id in BUILT_IN ? id : null;
};
/** For banks that do not say what a payment was. */
const GUESSES: [RegExp, string][] = [
  [/\b(tesco|sainsbury|asda|aldi|lidl|morrisons|waitrose|ocado|iceland|co ?op|spar|budgens|farmfoods|m and s food)/, 'groceries'],
  [/\b(mcdonald|kfc|burger|pizza|nando|greggs|costa|starbucks|pret|subway|deliveroo|just ?eat|uber ?eats|cafe|coffee|restaurant|bakery|pub|wetherspoon|takeaway|kebab)/, 'eating_out'],
  [/\b(uber|trainline|tfl|railway|rail|stagecoach|arriva|shell|esso|texaco|petrol|parking|ringgo|bolt|dvla|mot)\b/, 'transport'],
  [/\b(council|water|energy|electric|gas|octopus|british gas|edf|broadband|virgin media|vodafone|giffgaff|tv licen|insurance|rent|mortgage|landlord)/, 'bills'],
  [/\b(netflix|spotify|disney|cinema|odeon|vue|steam|playstation|xbox|nintendo|ticketmaster|youtube|audible)/, 'entertainment'],
  [/\b(gym|puregym|boots|pharmacy|dentist|optician|physio|hevy|strava)/, 'health'],
  [/\b(amazon|amznmktplace|amzn|ebay|argos|ikea|asos|primark|next|zara|currys|etsy|vinted|john lewis|b and m|wilko)/, 'shopping'],
  [/\b(atm|cash ?machine|cash withdrawal)/, 'cash'],
  [/\b(barber|hairdress|salon)/, 'personal_care'],
  [/\b(hotel|airbnb|booking|easyjet|ryanair|jet2|british airways)/, 'holidays'],
];
const NOISE = /\b(card payment to|card payment|direct debit( payment)?( to)?|standing order( to)?|faster payments? (receipt|payment)|bank transfer (to|from)|payment to|contactless|visa|dd|so|fpi|fpo|ltd|limited|plc)\b/g;
/** One name for a shop, whatever branch number, date or reference the bank adds: "TESCO STORES 3297" and "Tesco Stores 6021" are the same. */
export const shopKey = (name: string): string => {
  const low = name.toLowerCase().replaceAll('&', ' and ');
  const s = low.replace(/\.(co\.uk|com|net|org|io|tv)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ')
    .split(' ').filter(w => w && !(/\d/.test(w) && (w.length >= 4 || /^\d{2,}$/.test(w)))).join(' ').replace(NOISE, ' ').replace(/\s+/g, ' ').trim();
  return s || low.replace(/\s+/g, ' ').trim();
};
const shopMap = computed(() => new Map(shops.all.map(r => [r.data.key, r.data])));
export const shopOf = (key: string) => shopMap.value.get(key);
/** What the category would be if nobody had chosen one. */
export const guess = (t: Pick<Tx, 'name' | 'text' | 'amount' | 'bankCategory'>): string => {
  const bank = fromBank(t.bankCategory);
  if (bank && bank !== 'general') return bank;
  const words = shopKey(t.name);
  const hit = GUESSES.find(([re]) => re.test(words));
  return hit ? hit[1] : t.amount > 0 && !bank ? 'income' : 'general';
};
export const categoryOf = (t: Tx): string => t.category ?? (shopOf(shopKey(t.name))?.category || guess(t));
export const remember = (key: string, name: string, category: string) => { shops.add({ key, name, category }, `shop:${key}`.slice(0, 200)); };
/** A nicer name for a shop or person, on every payment to them. Empty puts the bank's own wording back. */
export const renameShop = (key: string, name: string) => remember(key, name.trim(), shopOf(key)?.category ?? '');
/** Changing one payment normally teaches the shop, which also fixes its past and future payments. */
export const setCategory = (r: Rec<Tx>, category: string, wholeShop: boolean) => {
  if (!wholeShop) return txs.patch(r.id, { category });
  const key = shopKey(r.data.name);
  remember(key, shopOf(key)?.name ?? r.data.name, category);
  if (r.data.category !== null) txs.patch(r.id, { category: null });
};

/**
 * Typed payments that the bank has since sent as well, each with the bank's copy. Only one of a pair may count, or money
 * noted by hand, such as pay from the daily card, would be added twice once the live link brings it in.
 */
const twins = computed(() => {
  const typed = txs.all.filter(r => r.data.source === 'typed'), out = new Map<string, Rec<Tx>>();
  if (!typed.length) return out;
  const real = new Map<Pence, Rec<Tx>[]>();
  for (const r of txs.all) if (r.data.source !== 'typed') real.set(r.data.amount, [...(real.get(r.data.amount) ?? []), r]);
  const used = new Set<string>();
  for (const r of typed) {
    const gap = (x: Rec<Tx>) => Math.abs(daysBetween(x.data.day, r.data.day));
    const hit = (real.get(r.data.amount) ?? []).filter(x => !used.has(x.id) && (!r.data.account || x.data.account === r.data.account) && gap(x) <= 3).sort((a, b) => gap(a) - gap(b))[0];
    if (hit) { used.add(hit.id); out.set(r.id, hit); }
  }
  return out;
});
/* ---------- Transactions, newest first, with their category worked out once ---------- */
export interface Entry extends Tx { id: string; cat: string; kind: Kind; key: string; shown: string }
export const entries = computed<Entry[]>(() => {
  const typed = new Map([...twins.value].map(([id, real]) => [real.id, txs.get(id)?.data]));
  return txs.all.filter(r => !twins.value.has(r.id)).map(r => {
    const mine = typed.get(r.id), key = shopKey(r.data.name), c = cat(r.data.category ?? mine?.category ?? categoryOf(r.data));
    return { ...r.data, notes: r.data.notes || (mine?.notes ?? ''), id: r.id, key, cat: c.id, kind: c.kind, shown: shopOf(key)?.name || r.data.name };
  }).sort((a, b) => b.day.localeCompare(a.day) || b.time.localeCompare(a.time));
});
export const between = (from: Day, to: Day) => entries.value.filter(t => t.day >= from && t.day <= to);
export const sum = (list: Entry[]) => list.reduce((n, t) => n + t.amount, 0);
export interface Totals { in: Pence; out: Pence; saved: Pence }
export const totals = (list: Entry[]): Totals => ({
  in: sum(list.filter(t => t.kind === 'income')),
  out: -sum(list.filter(t => t.kind === 'spend')),
  saved: -sum(list.filter(t => t.cat === 'savings')),
});
export const addTx = (d: Partial<Tx> & { name: string; amount: Pence; account: string }, id?: string) => {
  const r = txs.add({ day: today.peek(), time: '', text: '', bankCategory: '', category: null, notes: '', source: 'typed', batch: null, ...d }, id);
  emit('activity', { type: 'finance.add', label: d.name });
  return r;
};

/* ---------- Accounts ---------- */
const sinceAnchor = computed(() => {
  const anchor = new Map(accounts.all.map(a => [a.id, a.data.balanceDay]));
  const out = new Map<string, { sum: Pence; last: Day }>();
  for (const { id, data: t } of txs.all) {
    if (twins.value.has(id)) continue;
    const from = anchor.get(t.account);
    if (from === undefined || t.day <= from) continue;
    const o = out.get(t.account) ?? { sum: 0, last: from };
    out.set(t.account, { sum: o.sum + t.amount, last: t.day > o.last ? t.day : o.last });
  }
  return out;
});
export const balanceOf = (a: Rec<Account>): Pence => a.data.balance + (sinceAnchor.value.get(a.id)?.sum ?? 0);
/** The last day the balance is known for. */
export const knownTo = (a: Rec<Account>): Day => sinceAnchor.value.get(a.id)?.last ?? a.data.balanceDay;
export const spendable = (): Pence => accounts.all.filter(a => a.data.type === 'everyday').reduce((n, a) => n + balanceOf(a), 0);
/**
 * Payments covered by a pot, each with the pot's name. Monzo moves the exact amount into the main account just before the
 * bill is taken, the same day or the day before.
 */
const potPaid = computed(() => {
  const out = new Map<string, string>(), used = new Set<string>();
  const names = new Map(accounts.all.filter(a => a.data.type !== 'everyday').map(a => [shopKey(a.data.name), a.id]));
  if (!names.size) return out;
  const moves = entries.value.filter(t => t.amount > 0 && t.cat === 'savings' && names.has(t.key));
  for (const t of entries.value) {
    if (t.amount >= 0 || t.kind !== 'spend') continue;
    const from = moves.find(m => !used.has(m.id) && m.account === t.account && m.amount === -t.amount && daysBetween(m.day, t.day) >= 0 && daysBetween(m.day, t.day) <= 1);
    if (from) { used.add(from.id); out.set(t.id, from.key); }
  }
  return out;
});
/** Pots that pay bills: those marked so, and savings pots that have covered three or more payments exactly. */
const billsPotIds = computed(() => {
  const times = new Map<string, number>();
  for (const key of potPaid.value.values()) times.set(key, (times.get(key) ?? 0) + 1);
  return new Set(accounts.all.filter(a => a.data.type === 'bills' || (a.data.type === 'savings' && !a.data.keepApart && (times.get(shopKey(a.data.name)) ?? 0) >= 3)).map(a => a.id));
});
export const isBillsPot = (a: Rec<Account>) => billsPotIds.value.has(a.id);
export const billsPots = () => accounts.all.filter(isBillsPot);
export const inBillsPots = (): Pence => billsPots().reduce((n, a) => n + balanceOf(a), 0);
export const fromBillsPot = (txId: string) => { const key = potPaid.value.get(txId); return key !== undefined && billsPots().some(a => shopKey(a.data.name) === key); };
export const putBy = (): Pence => accounts.all.filter(a => a.data.type !== 'everyday' && !isBillsPot(a)).reduce((n, a) => n + balanceOf(a), 0);
/** Put by, without the pots that pay bills: what went in less what came out. */
export const putAside = (list: Entry[]): Pence => { const bills = new Set(billsPots().map(a => shopKey(a.data.name))); return -sum(list.filter(t => t.cat === 'savings' && !bills.has(t.key))); };
export const setBalance = (id: string, balance: Pence, day = today.peek()) => accounts.patch(id, { balance, balanceDay: day });
export const everydayAccounts = () => accounts.all.filter(a => a.data.type === 'everyday');
export const mainAccount = () => [...everydayAccounts()].sort((a, b) => a.createdAt - b.createdAt)[0] ?? accounts.all[0];
export const staleDays = (): number | null => { const a = mainAccount(); return a ? daysBetween(knownTo(a), today.value) : null; };

/* ---------- Pay ---------- */
export const mainPay = (): Rec<Income> | undefined => incomes.all.find(r => r.data.main && r.data.repeat) ?? incomes.all.find(r => r.data.repeat);
export const payPlan = (): PayPlan | null => mainPay()?.data ?? null;

/* ---------- Goals and debts ---------- */
export const goalSaved = (g: Rec<Goal>): Pence =>
  g.data.start + goalEntries.all.filter(e => e.data.goal === g.id).reduce((n, e) => n + e.data.amount, 0) +
  (g.data.pot ? -entries.value.filter(t => t.key === g.data.pot && t.day > g.data.startDay).reduce((n, t) => n + t.amount, 0) : 0);
export const debtLeft = (d: Rec<Debt>): Pence => Math.max(0, d.data.balance - debtPayments.all.filter(p => p.data.debt === d.id && p.data.day > d.data.balanceDay).reduce((n, p) => n + p.data.amount, 0));
/** Payments made on the day the balance was written down count as already in it, so new ones are kept a day later. */
export const payDebt = (d: Rec<Debt>, amount: Pence, day: Day, due?: Day) => {
  const r = debtPayments.add({ debt: d.id, day: day <= d.data.balanceDay ? addDays(d.data.balanceDay, 1) : day, amount, ...(due && { due, before: d.data.paidTo }) });
  if (due) debts.patch(d.id, { paidTo: due });
  emit('activity', { type: debtLeft(d) === 0 ? 'debt.cleared' : 'debt.paid', label: d.data.name });
  return r;
};

/** Takes a payment out again. When it had settled the latest due date, that one is due again. Returns the way back. */
export const removeDebtPayment = (id: string) => {
  const p = debtPayments.get(id), d = p && debts.get(p.data.debt), was = d?.data.paidTo ?? null;
  const undue = !!d && !!p?.data.due && was === p.data.due;
  debtPayments.remove(id);
  if (undue) debts.patch(d.id, { paidTo: p!.data.before ?? null });
  return () => { restore(id); if (undue) debts.patch(d.id, { paidTo: was }); };
};

/* ---------- Statement import ---------- */
const hash = (s: string) => {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(36) + (a >>> 0).toString(36);
};
/**
 * The same line always gets the same id, on any device and from any overlapping file, so nothing is ever counted twice.
 * Two equal payments on one day are told apart by their place among the equals.
 */
export const lineIds = (lines: Line[], account: string): string[] => {
  const seen = new Map<string, number>();
  return lines.map(l => {
    if (l.bankId) return `tx:${l.bankId}`.slice(0, 200);
    const base = `${l.day}|${l.amount}|${shopKey(l.name)}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return `tx:${account}:${hash(`${base}|${n}`)}`;
  });
};
export interface ImportPlan { fresh: { id: string; line: Line; replaces?: Rec<Tx> }[]; have: number; deleted: { id: string; line: Line }[] }
export const planImport = (lines: Line[], account: string): ImportPlan => {
  const plan: ImportPlan = { fresh: [], have: 0, deleted: [] };
  const typed = txs.all.filter(r => r.data.source === 'typed' && r.data.account === account);
  const used = new Set<string>();
  const ids = lineIds(lines, account);
  const inFile = new Set<string>();
  lines.forEach((line, i) => {
    const id = ids[i], old = getRec(id);
    if (inFile.has(id)) return;
    inFile.add(id);
    if (old && !old.purged) { if (old.deletedAt) plan.deleted.push({ id, line }); else plan.have++; return; }
    const replaces = typed.filter(r => !used.has(r.id) && r.data.amount === line.amount && Math.abs(daysBetween(r.data.day, line.day)) <= 3)
      .sort((a, b) => Math.abs(daysBetween(a.data.day, line.day)) - Math.abs(daysBetween(b.data.day, line.day)))[0];
    if (replaces) used.add(replaces.id);
    plan.fresh.push({ id, line, replaces });
  });
  return plan;
};
/** Saved in one go: a year of payments one at a time would redraw the page for each. */
export const runImport = (plan: ImportPlan, account: string, bringBack: boolean): string[] => {
  const batch = `${Date.now()}`, now = Date.now();
  const make = ({ id, line, replaces }: ImportPlan['fresh'][number]): Rec<Tx> => ({
    id, kind: 'fin-transaction', createdAt: now, updatedAt: Math.max(now, (getRec(id)?.updatedAt ?? 0) + 1), deletedAt: null, dirty: 1,
    data: {
      day: line.day, time: line.time, name: line.name, text: line.text, amount: line.amount, account, bankCategory: /\bpot\b/i.test(line.type) ? 'savings' : line.bankCategory || line.type,
      category: replaces?.data.category ?? null, notes: [line.notes, replaces?.data.notes].filter(Boolean).join(' · '), source: 'file', batch,
    },
  });
  const all = [...plan.fresh, ...(bringBack ? plan.deleted : [])].map(make);
  applyRemote(all);
  remove(...plan.fresh.flatMap(f => (f.replaces ? [f.replaces.id] : [])));
  emit('changed', undefined);
  emit('activity', { type: 'finance.import', label: String(all.length) });
  return all.map(r => r.id);
};
/** Uses the balance printed in the file, when it is newer than the one we have. */
export const balanceFromFile = (lines: Line[], account: Rec<Account>) => {
  const b = lastBalance(lines);
  return b && b.day >= account.data.balanceDay ? b : null;
};
export const importsDone = () => {
  const m = new Map<string, { batch: string; count: number; from: Day; to: Day; ids: string[] }>();
  for (const r of txs.all) {
    const b = r.data.batch;
    if (!b) continue;
    const o = m.get(b) ?? { batch: b, count: 0, from: r.data.day, to: r.data.day, ids: [] };
    o.count++; o.ids.push(r.id);
    if (r.data.day < o.from) o.from = r.data.day;
    if (r.data.day > o.to) o.to = r.data.day;
    m.set(b, o);
  }
  return [...m.values()].sort((a, b) => +b.batch - +a.batch);
};
export const importedOn = (batch: string) => toDay(new Date(+batch));
export const anything = () => accounts.all.length + txs.all.length + incomes.all.length + goals.all.length + debts.all.length > 0;
export const finRecords = () => allRecords().filter(r => !r.deletedAt && !r.purged && (r.kind.startsWith('fin-') || r.kind === 'subscription'));
