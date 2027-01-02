/** What fills a goal or milestone by itself: a pot, a savings goal, a training plan, a fitness goal, workouts, a habit or food. */
import { today, weekStart, type Day } from '../../core/dates';
import type { Rec } from '../../core/store';
import { accounts, balanceOf, goals as savings, goalSaved } from '../finance/data';
import { money } from '../finance/money';
import { foods, fmtNum, goals as fitGoals, plans, SPORTS, workouts, type Sport } from '../fitness/data';
import { currentValue, progress as fitProgress, show } from '../fitness/goals';
import { liveSessions, log, sessionDone } from '../fitness/live';
import { habits, historyOf } from '../habits/data';
import { connectMeasures, type Goal, type Measure } from './data';

export interface Reading { at: number; text: string; page: string; id?: string }
const cap = (n: number) => Math.max(0, Math.min(1, n));
const find = <T,>(list: readonly Rec<T>[], id: string) => list.find(r => r.id === id);
const many = (n: number, one: string) => `${fmtNum(n)} ${one}${n === 1 ? '' : 's'}`;
export const pots = () => accounts.all.filter(a => a.data.type !== 'everyday');
/** Null once the thing it reads is deleted. */
export const reading = (m: Measure): Reading | null => {
  const t = today.value;
  switch (m.by) {
    case 'pot': { const a = find(accounts.all, m.id); if (!a) return null; const have = balanceOf(a); return { at: m.target ? cap(have / m.target) : 0, text: `${money(have)} of ${money(m.target)} in ${a.data.name}`, page: 'finance' }; }
    case 'saving': { const g = find(savings.all, m.id); if (!g) return null; const have = goalSaved(g); return { at: cap(have / g.data.target), text: `${money(have)} of ${money(g.data.target)} saved for ${g.data.name}`, page: 'finance', id: g.id }; }
    case 'plan': {
      const p = find(plans.all, m.id);
      if (!p) return null;
      const all = liveSessions().filter(s => s.data.plan === m.id && !s.data.skipped), done = all.filter(sessionDone).length;
      return { at: all.length ? done / all.length : 0, text: `${done} of ${many(all.length, 'session')} done in ${p.data.name}`, page: 'fitness', id: p.id };
    }
    case 'fit': { const g = find(fitGoals.all, m.id); if (!g) return null; const now = currentValue(g.data, log(), t); return { at: fitProgress(g.data, now), text: `${now === null ? 'Nothing logged' : show(g.data.type, now)}, aiming for ${show(g.data.type, g.data.target)}`, page: 'fitness', id: g.id }; }
    case 'habit': { const h = find(habits.all, m.id); if (!h) return null; const n = [...historyOf(h.id).done].filter(d => d >= m.from && d <= t).length; return { at: cap(n / m.times), text: `${h.data.title} on ${fmtNum(n)} of ${many(m.times, 'day')}`, page: 'habits', id: h.id }; }
    case 'workouts': {
      const by = new Map<Day, number>();
      for (const { data: w } of workouts.all) if (w.day >= m.from && w.day <= t && (m.sport === 'any' || w.sport === m.sport)) by.set(weekStart(w.day), (by.get(weekStart(w.day)) ?? 0) + 1);
      const good = [...by.values()].filter(n => n >= m.aWeek).length;
      return { at: cap(good / m.weeks), text: `${fmtNum(good)} of ${many(m.weeks, 'week')} with ${m.sport === 'any' ? many(m.aWeek, 'workout') : `${m.aWeek} × ${SPORTS[m.sport as Sport]?.toLowerCase() ?? m.sport}`}. ${fmtNum(by.get(weekStart(t)) ?? 0)} so far this week`, page: 'fitness' };
    }
    case 'protein': {
      const by = new Map<Day, number>();
      for (const { data: f } of foods.all) if (f.day >= m.from && f.day <= t) by.set(f.day, (by.get(f.day) ?? 0) + (f.protein ?? 0));
      const good = [...by.values()].filter(n => n >= m.least).length;
      return { at: cap(good / m.times), text: `${fmtNum(good)} of ${many(m.times, 'day')} with ${fmtNum(m.least)}g of protein. ${fmtNum(by.get(t) ?? 0)}g so far today`, page: 'fitness' };
    }
  }
};
connectMeasures(m => reading(m)?.at ?? null);

/** A new measure for a choice in the list, such as "pot:abc". */
export const startMeasure = (key: string): Measure | null => {
  const cut = key.indexOf(':'), by = key.slice(0, cut), id = key.slice(cut + 1), from = today.peek();
  switch (by) {
    case 'pot': return { by, id, target: 0 };
    case 'saving': case 'plan': case 'fit': return { by, id };
    case 'habit': return { by, id, times: 30, from };
    case 'workouts': return { by, sport: 'any', aWeek: 3, weeks: 8, from };
    case 'protein': return { by, least: 160, times: 30, from };
    default: return null;
  }
};
export const keyOf = (m: Measure | null | undefined) => (m ? `${m.by}:${'id' in m ? m.id : ''}` : '');
export const ready = (m: Measure | null | undefined) => !m || (m.by === 'pot' ? m.target > 0 : m.by === 'habit' || m.by === 'protein' ? m.times > 0 && !!m.from : m.by === 'workouts' ? m.weeks > 0 && m.aWeek > 0 && !!m.from : true);

const DULL = new Set('the and for with from into your have this that goal plan save saving savings pot money fund get'.split(' '));
const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => (w.length > 2 || /\d/.test(w)) && !DULL.has(w));
/** How alike two names are, 0 to 1, by the words they share. */
const alike = (a: string[], b: string[]) => { const n = a.filter(w => b.includes(w)).length; return n ? n / new Set([...a, ...b]).size : 0; };
/** Something that looks like the same thing as this goal: a plan ending the same day, or the closest name. */
export const likely = (g: Rec<Goal>): { key: string; name: string } | null => {
  if (g.data.done || g.data.measure !== undefined) return null;
  const mine = words(g.data.title);
  const all = [
    ...plans.all.filter(p => p.data.end >= today.value).map(p => ({ key: `plan:${p.id}`, name: p.data.name, n: alike(mine, words(p.data.name)) + (p.data.end === g.data.target && alike(mine, words(p.data.name)) ? 1 : 0) })),
    ...savings.all.map(s => ({ key: `saving:${s.id}`, name: s.data.name, n: alike(mine, words(s.data.name)) })),
    ...pots().map(a => ({ key: `pot:${a.id}`, name: a.data.name, n: alike(mine, words(a.data.name)) })),
  ].filter(x => x.n > 0).sort((a, b) => b.n - a.n);
  return all[0] ?? null;
};
export const keepHabit = (m: Measure | null | undefined, goal: string) => { if (m?.by === 'habit' && habits.get(m.id)?.data.at === null) habits.patch(m.id, { at: goal }); };
