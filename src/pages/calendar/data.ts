import { collection } from '../../core/store';
import { addDays, daysBetween, occurrences, type Day, type Repeat } from '../../core/dates';
import type { DateItem } from '../../core/registry';

export interface CalEvent {
  title: string;
  day: Day;
  endDay: Day | null;
  time: string | null;
  endTime: string | null;
  notes: string;
  repeat: Repeat | null;
  /** Days before to remind, or null for none. */
  remind: number | null;
  /**
   * For the Google Calendar link. `pushToGoogle` is the person's choice for this event;
   * `external` marks a copy that came from, or has been sent to, another calendar.
   */
  pushToGoogle?: boolean;
  external?: { source: 'google'; id: string; calendar?: string; readOnly?: boolean } | null;
}
export const events = collection<CalEvent>('event');
export const blankEvent = (day: Day): CalEvent => ({ title: '', day, endDay: null, time: null, endTime: null, notes: '', repeat: null, remind: 0 });

export const eventDates = (from: Day, to: Day): DateItem[] =>
  events.all.flatMap(r => {
    const e = r.data;
    const length = e.endDay && e.endDay > e.day ? daysBetween(e.day, e.endDay) : 0;
    return occurrences(e.day, e.repeat, addDays(from, -length), to).map(day => ({
      id: r.id, title: e.title, day, endDay: length ? addDays(day, length) : undefined,
      time: e.time ?? undefined, endTime: e.endTime ?? undefined, note: e.notes || undefined, remind: e.remind === null ? undefined : [...new Set([0, e.remind])],
    }));
  });
