import { jobs, type Job } from '../src/pages/maintenance/data';
/** A yearly home job due on a day. */
export const blankJob = (title: string, due: string): Job => ({ title, every: 1, unit: 'year', fixed: false, anchor: due, due, dueFor: null, notes: '', remind: null });
export const jobsReady = (...list: Job[]) => list.forEach(j => jobs.add(j));
