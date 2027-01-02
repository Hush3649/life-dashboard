/** The evening look back: what got done today, a line for the diary, and the first task for tomorrow. */
import { addDays, weekStart, type Day } from '../core/dates';
import { setting } from '../core/settings';
import { didIn, type Did } from '../pages/review/data';
import { fmtNum, workouts } from '../pages/fitness/data';
import { habitsOn, historyOf, isDone } from '../pages/habits/data';
import { topFor } from './data';

/** From six in the evening until midnight. */
export const EVENING = 18;
/** Everything ticked off or trained on a day. A habit the app ticked by itself is left out, because what ticked it is here already. */
export const didOn = (day: Day): Did[] => [
  ...workouts.all.filter(w => w.data.day === day).map(w => ({ id: w.id, title: w.data.km ? `${w.data.title}, ${fmtNum(w.data.km, 1)} km` : w.data.title, day, page: 'fitness' })),
  ...didIn(weekStart(day)).filter(d => d.day === day),
  ...habitsOn(day).filter(h => isDone(h.id, day) && !historyOf(h.id).auto.has(day)).map(h => ({ id: h.id, title: h.data.title, day, page: 'habits' })),
];
export const firstTomorrow = (t: Day) => topFor(addDays(t, 1))[0];
export const lookBackNow = (t: Day, hour: number) => hour >= EVENING && setting('eveningDone') !== t;
