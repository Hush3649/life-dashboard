/** The short summary the desktop orb shows. It is worked out here, because only the pages know how their dates repeat. */
import { addDays, today, type Day } from '../core/dates';
import { byDay, datesBetween } from '../core/feed';
import { night } from '../core/nights';
import { setting } from '../core/settings';
import { getRec } from '../core/store';
import { titleOf } from '../core/registry';
import { creatureName } from '../creature/state';
import { IMPORTANT, pinnedTo } from '../pins/data';
import { quickNotes } from '../pages/notes/data';
import { toBuy } from '../pages/shopping/data';
import { openTodos } from '../pages/todo/data';
import { kindInfo } from '../core/registry';
import { deskCards, type DeskCard } from './desk';

/** t: what it says. p, d, id: the page, day and id that find it again. tick: it can be done from the orb. must: it stays until done. */
export interface Line { t: string; p: string; d: string; id: string; tick?: boolean; done?: boolean }
export interface DayLine extends Line { on: Day; at?: string; must?: boolean }
export interface Glance { v: 1; cat: string; night: string; accent: string; calm: boolean; days: DayLine[]; tasks: (Line & { due?: Day })[]; shopping: Line[]; keep: Line[]; cards: DeskCard[] }

const short = (s: string, n = 160) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
/** Two weeks, so that the orb still knows the day when the dashboard has not been opened for a while. */
const AHEAD = 13, BEHIND = 31;
export const glance = (): Glance => {
  const t = today.value, to = addDays(t, AHEAD);
  const line = (i: ReturnType<typeof datesBetween>[number], on: Day): DayLine => ({
    t: short(i.title), p: i.page.id, d: i.day, id: i.id, on, ...(i.time && on === i.day && { at: i.time }), ...(i.toggle && { tick: true }), ...(i.done && { done: true }), ...(i.mustDo && { must: true }),
  });
  const late = datesBetween(addDays(t, -BEHIND), addDays(t, -1)).filter(i => i.mustDo && !i.done).slice(-20).map(i => line(i, i.day));
  const coming = [...byDay(datesBetween(addDays(t, -BEHIND), to), t, to)].sort(([a], [b]) => a.localeCompare(b)).flatMap(([on, list]) => list.map(i => line(i, on)));
  const all: Glance = {
    v: 1, cat: creatureName(), night: night() === 'storm' ? 'rain' : night(), accent: setting('accent'), calm: setting('reduceMotion'),
    days: [...late, ...coming].slice(0, 150),
    tasks: openTodos().slice(0, 40).map(r => ({ t: short(r.data.text), p: 'todo', d: '', id: r.id, tick: true, ...(r.data.due && { due: r.data.due }) })),
    shopping: toBuy().slice(0, 60).map(r => ({ t: short(r.data.text), p: 'shopping', d: '', id: r.id, tick: true })),
    keep: pinnedTo(IMPORTANT).slice(0, 20).map(id => ({ t: short(quickNotes.get(id)?.data.text ?? titleOf(getRec(id)!), 400), p: kindInfo(getRec(id)!.kind)?.page ?? 'notes', d: '', id })),
    cards: deskCards(),
  };
  // The server takes 60,000 bytes. The days furthest off go first.
  while (all.days.length && new Blob([JSON.stringify(all)]).size > 55_000) all.days.splice(-20);
  return all;
};
