/** Days kept free of training because of night shifts: each night worked, and the day it finishes on, which is for rest. */
import { soundsLikeShift } from '../../briefing/data';
import { addDays, type Day } from '../../core/dates';
import type { DateItem } from '../../core/registry';
import { eventDates, events, googleDates } from '../calendar/data';

export type Off = Map<Day, 'night' | 'rest'>;
type Shift = Pick<DateItem, 'title' | 'day' | 'endDay' | 'time' | 'endTime'>;
/** At work at three in the morning, or called a night. A late finish at midnight or one is not a night, and nor is being on call. */
const through = (s: Shift) => !!s.time && !!s.endTime && !/\bon[ -]call\b/i.test(s.title) && (s.time <= '03:00' ? s.endTime > '03:00' : !!s.endDay && s.endDay > s.day && s.endTime >= '03:00');
export const isNight = (s: Shift) => /\bnights?\b/i.test(s.title) || through(s);
export const offFrom = (shifts: readonly Shift[]): Off => {
  const out: Off = new Map();
  for (const s of shifts.filter(isNight)) {
    const last = s.endDay ?? s.day;
    // With no finishing time, or one that is missing its date, the last night ends the morning after.
    const off = s.time && (s.time <= '03:00' || (s.endTime && last > s.day)) ? last : addDays(last, 1);
    for (let d = s.day; d < off; d = addDays(d, 1)) out.set(d, 'night');
    if (out.get(off) !== 'night') out.set(off, 'rest');
  }
  return out;
};
/** Shifts come from the calendar: those added on the briefing card, and events whose title says so. */
export const offDays = (from: Day, to: Day): Off =>
  offFrom([...eventDates(addDays(from, -2), to), ...googleDates(addDays(from, -2), to)].filter(i => events.get(i.id)?.data.shift || soundsLikeShift(i.title)));
