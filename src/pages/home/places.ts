/** The labels on the home banner. Every life area is a place, with what is waiting in it; the ferry is the next countdown and the lighthouse is the goals game. */
import { daysBetween, now, today } from '../../core/dates';
import { go } from '../../core/nav';
import { upcoming } from '../countdowns/data';
import { sortedAreas } from '../areas/data';
import { isPressing, nextEnding, openArea, owners, statusOf, waitingIn } from '../areas/due';
import { levelFor, totalXp } from '../goals/data';

export interface Place { id: string; name: string; status: string; open: () => void; /** An area's icon. */ kind?: string; /** Something is due there, so its light is on. */ lit?: boolean }
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export const areaPlaces = (): (Place & { kind: string; lit: boolean })[] => sortedAreas().map(a => {
  const w = waitingIn(a.id);
  return { id: a.id, name: a.data.name, status: statusOf(w), kind: a.data.icon, lit: isPressing(w), open: () => { openArea.value = a.id; } };
});
export const ferryPlace = (): Place => {
  const t = today.value, own = upcoming(now.value)[0], end = nextEnding(t);
  const days = (day: string) => { const n = daysBetween(t, day); return n ? plural(n, 'day') : 'today'; };
  if (own && (!end || own.s.day <= end.to)) return { id: 'ferry', name: own.r.data.title, status: days(own.s.day), open: () => go('countdowns', own.r.id) };
  return end ? { id: 'ferry', name: end.title, status: days(end.to), open: () => go(end.page.id, end.id) } : { id: 'ferry', name: 'Countdowns', status: 'add one', open: () => go('countdowns') };
};
export const lightPlace = (): Place => ({ id: 'light', name: 'Goals', status: `level ${levelFor(totalXp()).level}`, open: () => go('goals') });

/** The street has five doors. Three have lights of their own, so the areas with those pages get them. */
export const streetPlaces = (): { place: Place | null; light?: string }[] => {
  const list = areaPlaces(), of = (page: string) => list.find(p => p.id === owners.value.get(page)) ?? null;
  const home = of('maintenance'), money = of('finance'), fit = of('fitness');
  return [{ place: home, light: 'home' }, { place: money, light: 'money' }, { place: fit, light: 'fit' }, { place: list.find(p => ![home, money, fit].includes(p)) ?? null }, { place: ferryPlace() }];
};
