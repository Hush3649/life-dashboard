import { collection, type Rec } from '../../core/store';
import { addDays, daysBetween, nth, type Day, type Repeat, type Unit } from '../../core/dates';
import type { DateItem } from '../../core/registry';
import { emit } from '../../core/bus';

export interface Job {
  title: string;
  every: number;
  unit: Unit;
  /** true: always on the same dates (a yearly MOT). false: counted from when it was last done (a filter). */
  fixed: boolean;
  /** The first date of a fixed series. */
  anchor: Day;
  /** A due date set by hand. It holds until the job is next done, which is what `dueFor` records. */
  due: Day;
  /** The latest log id when `due` was set, or null if there was none. */
  dueFor: string | null;
  notes: string;
  /** Days before to remind, or null for none. */
  remind: number | null;
}
/** One time a job was done. Its own record, so two devices can both add to the history. */
export interface JobLog {
  job: string;
  /** Kept here so the entry has a name in search and recently deleted. */
  title: string;
  day: Day;
  /** When it had been due. */
  due: Day;
  note: string;
}
export const jobs = collection<Job>('maintenance');
export const logs = collection<JobLog>('maintenance-log');

/** Newest first. */
export const logsOf = (id: string) => logs.all.filter(l => l.data.job === id).sort((a, b) => b.data.day.localeCompare(a.data.day) || b.createdAt - a.createdAt);

/** Worked out from the history every time, so undoing or deleting an entry puts the date right by itself. */
export const nextDue = (j: Job, latest: Rec<JobLog> | undefined): Day => {
  if ((latest?.id ?? null) === j.dueFor || !latest) return j.due;
  const r: Repeat = { every: j.every, unit: j.unit };
  if (!j.fixed) return nth(latest.data.day, r, 1);
  const after = latest.data.due > latest.data.day ? latest.data.due : latest.data.day;
  const size = { day: 1, week: 7, month: 31, year: 366 }[j.unit] * Math.max(1, j.every);
  let n = Math.max(0, Math.floor(daysBetween(j.anchor, after) / size) - 1);
  while (nth(j.anchor, r, n) <= after) n++;
  return nth(j.anchor, r, n);
};

export type Stage = 'overdue' | 'soon' | 'later';
export interface JobState { r: Rec<Job>; due: Day; left: number; stage: Stage; history: Rec<JobLog>[]; /** 0 just done, 1 due. */ used: number }
const length = (j: Job) => ({ day: 1, week: 7, month: 30, year: 365 })[j.unit] * Math.max(1, j.every);
/** "Soon" is two weeks, or half the gap for things done more often than monthly. */
export const soonDays = (j: Job) => Math.min(14, Math.floor(length(j) / 2));
export const stateOf = (r: Rec<Job>, today: Day): JobState => {
  const history = logsOf(r.id);
  const due = nextDue(r.data, history[0]);
  const left = daysBetween(today, due);
  const from = history[0]?.data.day ?? addDays(due, -length(r.data));
  const span = daysBetween(from, due);
  return { r, due, left, history, stage: left < 0 ? 'overdue' : left <= soonDays(r.data) ? 'soon' : 'later', used: left <= 0 || span <= 0 ? 1 : Math.max(0, Math.min(1, daysBetween(from, today) / span)) };
};
export const allJobs = (today: Day) => jobs.all.map(r => stateOf(r, today)).sort((a, b) => a.due.localeCompare(b.due) || a.r.data.title.localeCompare(b.r.data.title));

export const markDone = (id: string, day: Day, note = ''): string | null => {
  const r = jobs.get(id);
  if (!r) return null;
  const made = logs.add({ job: id, title: r.data.title, day, due: nextDue(r.data, logsOf(id)[0]), note: note.trim() });
  emit('activity', { type: 'maintenance.done', label: r.data.title });
  return made.id;
};
/** Moves only the next date. A fixed job goes back to its usual dates after that. */
export const putOff = (id: string, to: Day) => jobs.patch(id, { due: to, dueFor: logsOf(id)[0]?.id ?? null });

/** The usual gap between times it was done, in days, once there are enough to say. */
export const usualGap = (history: readonly Rec<JobLog>[]) =>
  history.length < 3 ? null : Math.round(daysBetween(history.at(-1)!.data.day, history[0].data.day) / (history.length - 1));

export const jobDates = (from: Day, to: Day, today: Day, undo: (log: string) => void): DateItem[] => [
  ...jobs.all.flatMap(r => {
    const s = stateOf(r, today);
    return s.due < from || s.due > to ? [] : [{
      id: r.id, title: r.data.title, day: s.due, note: r.data.notes || undefined, mustDo: true,
      remind: r.data.remind === null ? undefined : [...new Set([0, r.data.remind])], toggle: () => { markDone(r.id, today); },
    }];
  }),
  ...logs.all.filter(l => l.data.day >= from && l.data.day <= to && jobs.get(l.data.job)).map(l => ({ id: l.id, title: l.data.title, day: l.data.day, note: l.data.note || undefined, done: true, toggle: () => undo(l.id) })),
];
