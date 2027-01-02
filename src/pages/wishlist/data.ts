import { goals, goalSaved } from '../finance/data';
import { collection, type Rec } from '../../core/store';
import { byOrder, nextOrder, type Ordered } from '../../core/order';
import { emit } from '../../core/bus';
import { daysBetween, toDay, type Day } from '../../core/dates';

export type Priority = 1 | 2 | 3;
export const PRIORITY: Record<Priority, string> = { 1: 'Must have', 2: 'Would like', 3: 'Someday' };
export interface Wish extends Ordered {
  name: string;
  /** In pence, or null when it is not known. */
  price: number | null;
  priority: Priority;
  link: string;
  notes: string;
  bought: boolean;
  boughtAt: number | null;
  /** When he last said he still wants it. */
  keptAt: number | null;
}
export const wishes = collection<Wish>('wish');
export const blankWish = (): Omit<Wish, 'order'> => ({ name: '', price: null, priority: 2, link: '', notes: '', bought: false, boughtAt: null, keptAt: null });
export const addWish = (name: string, more: Partial<Wish> = {}) => wishes.add({ ...blankWish(), order: nextOrder(wishes.all), ...more, name: name.trim() });
export const setBought = (id: string, bought: boolean) => {
  const r = wishes.get(id);
  if (!r || r.data.bought === bought) return;
  wishes.patch(id, { bought, boughtAt: bought ? Date.now() : null });
  if (bought) emit('activity', { type: 'wishlist.bought', label: r.data.name });
};
export const wanted = () => wishes.all.filter(r => !r.data.bought).sort(byOrder);
export const boughtOnes = () => wishes.all.filter(r => r.data.bought).sort((a, b) => (b.data.boughtAt ?? 0) - (a.data.boughtAt ?? 0));

/** "£1,299.99" to 129999. Empty is null; anything that is not an amount is undefined. */
export const parsePrice = (s: string): number | null | undefined => {
  const t = s.replace(/[£\s]/g, '');
  if (!t) return null;
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(t)) return undefined;
  return Math.round(Number(t.replaceAll(',', '')) * 100);
};
const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
const whole = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 });
export const money = (pence: number) => (pence % 100 ? gbp : whole).format(pence / 100);
export const total = (list: readonly Rec<Wish>[]) => ({ sum: list.reduce((n, r) => n + (r.data.price ?? 0), 0), unpriced: list.filter(r => r.data.price === null).length });

/** Something that has sat here for a month without being looked at again. */
export const gatheringDust = (today: Day) =>
  wanted().filter(r => daysBetween(toDay(new Date(r.data.keptAt ?? r.createdAt)), today) >= 30).sort((a, b) => (a.data.keptAt ?? a.createdAt) - (b.data.keptAt ?? b.createdAt))[0];

/** The savings goal made from a wish. */
export const savingFor = (id: string) => goals.all.find(g => g.data.from === `wish:${id}`);
export const saveFor = (r: Rec<Wish>, t: Day) => (r.data.price ? savingFor(r.id) ?? goals.add({ name: r.data.name, target: r.data.price, start: 0, startDay: t, by: null, regular: 0, pot: null, from: `wish:${r.id}` }) : undefined);
export const savedText = (id: string) => { const g = savingFor(id); return g && `${money(goalSaved(g))} of ${money(g.data.target)} saved`; };
