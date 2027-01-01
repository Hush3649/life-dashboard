import { allRecords, collection, getRec, purge, remove, type Rec } from '../../core/store';
import { byOrder, nextOrder, type Ordered } from '../../core/order';
import { daysBetween, today, type Day } from '../../core/dates';
import { emit } from '../../core/bus';
import { toast } from '../../core/ui';

export interface NotTodo extends Ordered { title: string; /** What to do instead, or why. */ why: string; start: Day }
/** Each slip is its own record. Streaks are always worked out from them, so an undo puts everything back. */
export interface Slip { habit: string; day: Day }
export const notTodos = collection<NotTodo>('not-todo');
export const slips = collection<Slip>('not-todo-slip');
export const BADGES = [1, 3, 7, 14, 30, 60, 90, 180, 365];
/** The next badge. After a year, every further year. */
export const nextBadge = (n: number) => BADGES.find(b => b > n) ?? (Math.floor(n / 365) + 1) * 365;
export const lastBadge = (n: number) => (n >= 365 ? Math.floor(n / 365) * 365 : BADGES.filter(b => b <= n).at(-1) ?? 0);

export interface Streak { days: number; best: number; since: Day }
export const streak = (start: Day, slipDays: readonly Day[], t: Day): Streak => {
  const marks = [start, ...slipDays.filter(d => d >= start && d <= t).sort()];
  const since = marks.at(-1)!;
  const runs = marks.map((d, i) => Math.max(0, daysBetween(d, marks[i + 1] ?? t)));
  return { days: runs.at(-1)!, best: Math.max(...runs), since };
};
export const slipsOf = (id: string) => slips.all.filter(s => s.data.habit === id).map(s => s.data.day);
export const streakOf = (r: Rec<NotTodo>, t: Day) => streak(r.data.start, slipsOf(r.id), t);
export const sortedNotTodos = () => [...notTodos.all].sort(byOrder);
export const addNotTodo = (title: string, more: Partial<NotTodo> = {}) => notTodos.add({ title: title.trim(), why: '', start: today.peek(), order: nextOrder(notTodos.all), ...more });
export const addSlip = (r: Rec<NotTodo>, day: Day = today.peek()) => {
  const s = slips.add({ habit: r.id, day });
  const { days, best } = streakOf(r, today.peek());
  emit('activity', { type: 'nottodo.slipped', label: r.data.title });
  toast(`Logged. ${days === 0 ? 'A fresh start from today' : `${days} clean ${days === 1 ? 'day' : 'days'} since then`}${best ? `, best still ${best}` : ''}.`, { label: 'Undo', run: () => remove(s.id) });
};
export const sweepNotTodos = () => purge(...allRecords().filter(r => r.kind === 'not-todo-slip' && !r.purged && getRec(r.data.habit)?.purged).map(r => r.id));
