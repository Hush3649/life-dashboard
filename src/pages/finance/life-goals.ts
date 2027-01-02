/** Goals from the Goals page that are about money: those in the life area Finance belongs to, and any filled by a pot or a savings goal. */
import type { Day } from '../../core/dates';
import { goalsFor } from '../goals/Glance';
import { accounts, balanceOf, goals, goalSaved } from './data';
import type { Pence } from './money';

export interface MoneyGoal {
  id: string; title: string;
  /** Null until an amount is set. */
  target: Pence | null; saved: Pence | null;
  by: Day | null;
  /** The account that fills it. */
  pot: string | null;
  /** The savings goal that fills it. The two are one thing, so show only one of them. */
  saving: string | null;
}
/** Only goals that are not done. */
export const moneyGoals = (): MoneyGoal[] => goalsFor('finance').map(({ id, data: d }) => {
  const m = d.measure, base = { id, title: d.title, by: d.target, target: null, saved: null, pot: null, saving: null };
  const pot = m?.by === 'pot' && accounts.all.find(a => a.id === m.id), saving = m?.by === 'saving' && goals.all.find(s => s.id === m.id);
  if (pot) return { ...base, target: m.target, saved: balanceOf(pot), pot: pot.id };
  if (saving) return { ...base, by: d.target ?? saving.data.by, target: saving.data.target, saved: goalSaved(saving), saving: saving.id };
  return base;
});
/** "Build a £1,500 cushion" already says how much. */
export const sumIn = (title: string): Pence => { const m = title.match(/£\s?([\d,]+(?:\.\d{1,2})?)(k\b)?/i); return m ? Math.round(Number(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1) * 100) || 0 : 0; };
