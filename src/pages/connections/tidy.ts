/** One thing recorded in two places becomes one record. Pure, so it can be tested. */
import { daysBetween } from '../../core/dates';
import type { Rec } from '../../core/store';
import type { Tx } from '../finance/data';
import type { Workout } from '../fitness/data';

/** Payments typed in before the bank sent the same one. Typed afterwards, it is taken to be a second, separate payment. */
export const typedTwins = (list: readonly Rec<Tx>[]): { bank: Rec<Tx>; typed: Rec<Tx> }[] => {
  const typed = list.filter(r => r.data.source === 'typed' && !r.id.startsWith('example:'));
  if (!typed.length) return [];
  const bank = list.filter(r => r.data.source === 'bank'), used = new Set<string>();
  return typed.flatMap(t => {
    const gap = (b: Rec<Tx>) => Math.abs(daysBetween(b.data.day, t.data.day));
    const hit = bank.filter(b => !used.has(b.id) && b.data.amount === t.data.amount && b.data.account === t.data.account && b.createdAt > t.createdAt && gap(b) <= 3).sort((a, b) => gap(a) - gap(b))[0];
    if (!hit) return [];
    used.add(hit.id);
    return [{ bank: hit, typed: t }];
  });
};
const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
/** A gym session on both the watch and Hevy. Hevy knows the sets, so its record is the one to keep. */
export const gymTwins = (list: readonly Rec<Workout>[]): { hevy: Rec<Workout>; watch: Rec<Workout> }[] => {
  const hevy = list.filter(r => r.data.source === 'hevy'), used = new Set<string>();
  return list.filter(r => r.id.startsWith('garmin:') && r.data.sport === 'strength').flatMap(watch => {
    const near = (h: Rec<Workout>) => (h.data.time && watch.data.time ? Math.abs(mins(h.data.time) - mins(watch.data.time)) : 0);
    const hit = hevy.filter(h => !used.has(h.id) && h.data.day === watch.data.day && near(h) <= 90).sort((a, b) => near(a) - near(b))[0];
    if (!hit) return [];
    used.add(hit.id);
    return [{ hevy: hit, watch }];
  });
};
