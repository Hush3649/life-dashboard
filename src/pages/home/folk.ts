/** What each of the people on the home picture stands for, and what they say when tapped. They never tell anyone off. */
import { addDays, fmtShort, relativeIn, today } from '../../core/dates';
import { creatureName } from '../../creature/state';
import { toSort } from '../../capture/sort';
import { entries, goalEntries } from '../finance/data';
import { money } from '../finance/money';
import { workouts } from '../fitness/data';
import { liveSessions, sessionDone } from '../fitness/live';
import { doneDay, goals, milestones, openGoals, pathOf, placeOf, progress } from '../goals/data';
import { habitsOn, isDone } from '../habits/data';
import { todos } from '../todo/data';
import { areaAt } from '../areas/due';
import type { Site } from './island';
import type { Facts, Who } from './people';

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const WEEKS = 28;

/** Money moved into savings over the last four weeks, and when last. */
export const putByLately = () => {
  const from = addDays(today.value, -WEEKS + 1), t = today.value;
  const list = [...entries.value.filter(e => e.cat === 'savings').map(e => ({ day: e.day, amount: -e.amount })), ...goalEntries.all.map(e => ({ day: e.data.day, amount: e.data.amount }))].filter(e => e.day >= from && e.day <= t);
  return { sum: list.reduce((n, e) => n + e.amount, 0), last: list.filter(e => e.amount > 0).map(e => e.day).sort().at(-1) ?? null };
};
/** The goal on the building site: the first open one with milestones, or else the first. */
export const goalBuilt = () => { const open = openGoals(); return open.find(g => pathOf(g.id).length) ?? open[0] ?? null; };
const FLOORS = 6;
export const siteNow = (): Site | null => {
  const g = goalBuilt();
  if (!g) return null;
  const stops = pathOf(g.id), n = stops.length, done = stops.filter(m => m.data.done).length;
  return !n ? { floors: 4, done: Math.floor(progress(g) * 4) } : n <= FLOORS ? { floors: n, done } : { floors: FLOORS, done: Math.floor((done / n) * FLOORS) };
};
const reachedToday = () => goals.all.filter(g => g.data.done && doneDay(g.data.doneAt) === today.value);
const trainingToday = () => { const t = today.value, planned = liveSessions().filter(s => s.data.day === t && !s.data.skipped); return { planned, left: planned.filter(s => !sessionDone(s)), did: workouts.all.filter(w => w.data.day === t) }; };
export const facts = (): Facts => {
  const t = trainingToday(), put = putByLately();
  return { caught: put.sum > 0 && !!put.last, training: t.planned.length + t.did.length > 0, thoughts: toSort().length, building: !!goalBuilt(), party: reachedToday().length > 0 };
};
/** How far each area's garden has grown, by what was finished there: tasks count one, milestones three, goals ten. */
export const gardens = () => {
  const out = new Map<string, number>(), add = (id: string | null | undefined, n: number) => { if (id) out.set(id, (out.get(id) ?? 0) + n); };
  for (const r of todos.all) if (r.data.done) add(areaAt(r.data.at), 1);
  for (const r of milestones.all) if (r.data.done) add(placeOf(r.id)?.goal?.data.area, 3);
  for (const r of goals.all) if (r.data.done) add(r.data.area, 10);
  return new Map([...out].map(([id, n]) => [id, grownBy(n)]));
};
export const grownBy = (n: number) => [1, 5, 15, 40].filter(x => n >= x).length;

export interface Words { name: string; text: string; page: string; focus?: string; link: string }
export const wordsOf = (who: Who): Words => {
  const t = today.value;
  switch (who) {
    case 'fisher': {
      const p = putByLately();
      return { name: 'The fisherman', page: 'finance', link: 'Open Finance', text: p.sum > 0 && p.last ? `${money(p.sum)} put by in the last four weeks, the latest ${p.last === t ? 'today' : `on ${fmtShort(p.last)}`}. A good catch.` : 'Quiet water. When you put some money by, I land a catch.' };
    }
    case 'runner': {
      const { planned, left, did } = trainingToday(), coming = liveSessions().filter(s => s.data.day > t && !s.data.skipped && !sessionDone(s)).sort((a, b) => a.data.day.localeCompare(b.data.day))[0];
      const text = left.length ? `${left[0].data.title} is on today. I am warming up the road for you.` : did.length || planned.length ? 'Today’s training is done. One more lap, for the joy of it.' : coming ? `A rest day. ${coming.data.title} is next, ${relativeIn(coming.data.day, t)}.` : 'Nothing planned. I run on the days you train.';
      return { name: 'The runner', page: 'fitness', link: 'Open Fitness', text };
    }
    case 'postie': { const n = toSort().length; return { name: 'The postie', page: 'inbox', link: 'Open the inbox', text: n ? `${plural(n, 'thought')} in my bag to sort, whenever you have a minute.` : 'My bag is empty. Every thought you had is sorted.' }; }
    case 'builder': {
      const g = goalBuilt();
      if (!g) return { name: 'The builder', page: 'goals', link: 'Open Goals', text: 'A plot with nothing on it yet. Set a goal, and I put up a floor for every milestone.' };
      const stops = pathOf(g.id), done = stops.filter(m => m.data.done).length, then = stops.find(m => !m.data.done);
      return { name: 'The builder', page: 'goals', focus: g.id, link: 'Open the goal', text: stops.length ? `${g.data.title}: ${done} of ${plural(stops.length, 'milestone')} built.${then ? ` Next up, ${then.data.title}.` : ' Ready for the roof.'}` : `${g.data.title} is ${Math.round(progress(g) * 100)}% there. Give it milestones, and each one is a floor.` };
    }
    case 'gardener': {
      const list = habitsOn(t), done = list.filter(h => isDone(h.id, t)).length;
      return { name: 'The gardener', page: 'habits', link: 'Open Habits', text: `${list.length ? `${done} of ${plural(list.length, 'habit')} watered today. ` : ''}Gardens grow beside a place as you finish things there.${creatureName() ? ` I also see that ${creatureName()} is fed.` : ''}` };
    }
    case 'keeper': {
      const got = reachedToday()[0], n = goals.all.filter(g => g.data.done).length;
      return { name: 'The lighthouse keeper', page: 'goals', link: 'Open Goals', text: got ? `You reached ${got.data.title} today. The lamp burns gold tonight.` : n ? `${plural(n, 'goal')} reached so far. The next one lights the lamp gold, with fireworks.` : 'I keep the lamp lit. Reach a goal, and it burns gold with fireworks.' };
    }
  }
};
