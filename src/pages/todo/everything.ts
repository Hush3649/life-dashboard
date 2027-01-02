/** Things to do that are kept on other pages. To do can show them beside its own tasks; each stays where it is, and ticking it here ticks it there. */
import { addDays, today, type Day } from '../../core/dates';
import { go } from '../../core/nav';
import { toast } from '../../core/ui';
import { openSheet, reminders, setReminderDone } from '../../pins/data';
import { areas } from '../areas/data';
import { areaAt, owners } from '../areas/due';
import { milestones, openGoals, pathOf, pathsOf, setMilestoneDone } from '../goals/data';
import { allJobs, logs, markDone } from '../maintenance/data';
import { notes, quickNotes, TYPE_NAMES, writeNote, writeQuick, type Check, type Parts } from '../notes/data';
import { isPageArchived } from '../../core/settings';
import { placeOf } from '../goals/data';
import { todos } from './data';

export interface Elsewhere { /** Unique, as one note holds many lines. */ key: string; /** The record it is in. */ id: string; text: string; day: Day | null; time?: string | null; from: string; page: string; area: string | null; tick: () => void; open: () => void }
/** Home jobs come up this many days before they are due. */
const JOBS_AHEAD = 14;
/** Unticked lines in daily notes and the diary are left behind after this many days. */
const NOTES_BACK = 30;
const done = (undo: () => void) => toast('Done', { label: 'Undo', run: undo });

const inNotes = (): Elsewhere[] => {
  const since = addDays(today.value, -NOTES_BACK);
  const lines = (id: string, parts: Parts | undefined, tags: string[] | undefined, from: string, save: (parts: Parts) => void, read: () => Parts | undefined): Elsewhere[] =>
    Object.entries(parts ?? {}).flatMap(([part, v]) => !Array.isArray(v) ? [] : v.filter(c => !c.done && c.text.trim()).map(c => {
      const set = (on: boolean) => { const now = read()?.[part]; if (Array.isArray(now)) save({ [part]: (now as Check[]).map(x => (x.id === c.id ? { ...x, done: on } : x)) }); };
      return { key: `${id}:${part}:${c.id}`, id, text: c.text, day: null, from, page: 'notes', area: tags?.map(x => areaAt(x)).find(Boolean) ?? null, tick: () => { set(true); done(() => set(false)); }, open: () => go('notes', id) };
    }));
  return [
    ...notes.all.filter(r => r.data.day >= since).sort((a, b) => b.data.day.localeCompare(a.data.day)).flatMap(r => lines(r.id, r.data.parts, r.data.tags, r.data.title || TYPE_NAMES[r.data.type], p => writeNote(r.id, r.data.type, r.data.day, { parts: p }), () => notes.get(r.id)?.data.parts)),
    ...quickNotes.all.flatMap(r => lines(r.id, r.data.parts, r.data.tags, 'Quick note', p => writeQuick(r.id, { parts: p }), () => quickNotes.get(r.id)?.data.parts)),
  ];
};
export const elsewhere = (): Elsewhere[] => {
  const t = today.value, on = (page: string) => !isPageArchived(page), live = (id: string | null | undefined) => (id && areas.all.some(a => a.id === id) ? id : null);
  return [
    ...(on('goals') ? openGoals() : []).flatMap(g => {
      // The next stop on the main path, or on the first other path that has one.
      const stops = pathOf(g.id).filter(m => !m.data.done), paths: (string | null)[] = [null, ...pathsOf(g.id).map(p => p.id)];
      const m = paths.map(p => stops.find(s => (placeOf(s.id)?.path?.id ?? null) === p)).find(Boolean);
      return m ? [{ key: m.id, id: m.id, text: m.data.title, day: m.data.due, from: `Next for ${g.data.title}`, page: 'goals', area: live(g.data.area), tick: () => { setMilestoneDone(m.id, true); done(() => setMilestoneDone(m.id, false)); }, open: () => go('goals', milestones.get(m.id) ? m.id : g.id) }] : [];
    }),
    ...reminders.all.filter(r => !r.data.done).map(r => ({ key: r.id, id: r.id, text: r.data.text, day: r.data.day, time: r.data.time, from: 'Reminder', page: 'inbox', area: areaAt(r.data.on) ?? areaAt(todos.get(r.data.on ?? '')?.data.at), tick: () => { setReminderDone(r.id, true); done(() => setReminderDone(r.id, false)); }, open: () => openSheet({ do: 'edit', id: r.id }) })),
    ...(on('maintenance') ? allJobs(t) : []).filter(j => j.left <= JOBS_AHEAD).map(j => ({ key: j.r.id, id: j.r.id, text: j.r.data.title, day: j.due, from: 'Home job', page: 'maintenance', area: owners.value.get('maintenance') ?? null, tick: () => { const log = markDone(j.r.id, t); if (log) done(() => logs.remove(log)); }, open: () => go('maintenance', j.r.id) })),
    ...(on('notes') ? inNotes() : []),
  ].sort((a, b) => (a.day ?? '9').localeCompare(b.day ?? '9'));
};
