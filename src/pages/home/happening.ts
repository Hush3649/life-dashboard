/** What the line on Home says about today's calendar. No drawing here, so it can be tested on its own. */
import type { DateItem } from '../../core/registry';
import type { Day } from '../../core/dates';

export interface Happening { id: string; title: string; /** "at 09:30", "on now, until 10:00" or "all day". */ when: string; /** Minutes until it starts: 0 or less once it is on, and nothing for a whole day. */ left: number | null; item: DateItem }
const minutes = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const inWords = (n: number) => (n <= 1 ? 'in a minute' : n < 60 ? `in ${n} minutes` : 'in an hour');

/** What is on or still to come on day `t`, `at` minutes after midnight. Something with no end is taken to last an hour. */
export const happenings = (items: readonly DateItem[], t: Day, at: number): Happening[] => items.flatMap(item => {
  const last = item.endDay ?? item.day;
  if (item.done || item.day > t || last < t) return [];
  const starts = item.day === t && item.time ? minutes(item.time) : null;
  // An end earlier than the start on the same day means that it runs past midnight.
  const overnight = !!item.time && !!item.endTime && last === item.day && item.endTime < item.time;
  const ends = last > t || overnight ? null : item.endTime ? minutes(item.endTime) : starts !== null ? starts + 60 : null;
  if (ends !== null && ends <= at) return [];
  const until = ends !== null && item.endTime ? `, until ${item.endTime}` : '';
  const left = starts !== null ? starts - at : item.time && last === t && item.endTime ? 0 : null;
  return [{ id: `${item.id}|${item.day}`, title: item.title, left, item, when: left === null ? 'all day' : left <= 0 ? `on now${until}` : left <= 60 ? `${inWords(left)}, at ${item.time}` : `at ${item.time}` }];
}).sort((a, b) => (a.left ?? 1e4) - (b.left ?? 1e4));
