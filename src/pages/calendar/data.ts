import { collection } from '../../core/store';
import { addDays, daysBetween, occurrences, type Day, type Repeat } from '../../core/dates';
import type { DateItem } from '../../core/registry';
import { setting } from '../../core/settings';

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
  /** The person's choice to have this event in Google Calendar too. See pages/connections. */
  pushToGoogle?: boolean;
  /** Added as a shift at work, and which run of shifts it belongs to. See src/briefing. */
  shift?: string;
}
/** A copy of an event in Google Calendar, kept in step by supabase/functions/links. A repeating one is a single record. */
export interface GoogleEvent {
  title: string; notes: string; place: string; link: string;
  cal: string; calName: string; colour: string;
  /** `on` names one date of a repeating event to Google. */
  at: [day: Day, time: string | null, endDay: Day | null, endTime: string | null, on?: string][];
  /** Google's own id, and what may be done to it from here. Missing until the server has read it again. */
  gid?: string; series?: boolean; can?: 'edit' | 'delete' | null; guests?: boolean;
}
export const googleEvents = collection<GoogleEvent>('google-event');
export const googleDates = (from: Day, to: Day): DateItem[] =>
  googleEvents.all.flatMap(r => r.data.at.filter(([day, , end]) => day <= to && (end ?? day) >= from).map(([day, time, endDay, endTime]) => ({
    id: r.id, title: r.data.title, day, endDay: endDay ?? undefined, time: time ?? undefined, endTime: endTime ?? undefined, note: r.data.notes || undefined,
  })));
export const events = collection<CalEvent>('event');
export const blankEvent = (day: Day): CalEvent => ({ title: '', day, endDay: null, time: null, endTime: null, notes: '', repeat: null, remind: 0, pushToGoogle: setting('googleNewEvents') });

export const eventDates = (from: Day, to: Day): DateItem[] =>
  events.all.flatMap(r => {
    const e = r.data;
    const length = e.endDay && e.endDay > e.day ? daysBetween(e.day, e.endDay) : 0;
    return occurrences(e.day, e.repeat, addDays(from, -length), to).map(day => ({
      id: r.id, title: e.title, day, endDay: length ? addDays(day, length) : undefined,
      time: e.time ?? undefined, endTime: e.endTime ?? undefined, note: e.notes || undefined, remind: e.remind === null ? undefined : [...new Set([0, e.remind])],
    }));
  });
