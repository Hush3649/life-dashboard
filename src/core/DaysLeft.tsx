/** A small live countdown for anything with an end date. The end date itself counts as a full day. */
import { addDays, daysBetween, fmtFull, fromDay, now, today, type Day } from './dates';
import './days-left.css';

export interface Left { n: number; words: string; state: 'far' | 'near' | 'today' | 'over' }
export const daysLeft = (to: Day, t: Day, at: number): Left => {
  const n = daysBetween(t, to);
  const words = (k: number, one: string, rest: string) => `${one}${k === 1 ? '' : 's'} ${rest}`;
  if (n < 0) return { n: -n, words: words(-n, 'day', 'over'), state: 'over' };
  if (n > 0) return { n, words: words(n, 'day', 'to go'), state: n <= 7 ? 'near' : 'far' };
  const midnight = fromDay(addDays(t, 1)).setHours(0, 0, 0, 0);
  const minutes = Math.max(1, Math.ceil((midnight - at) / 6e4));
  const hours = Math.floor(minutes / 60);
  return hours ? { n: hours, words: words(hours, 'hour', 'left'), state: 'today' } : { n: minutes, words: words(minutes, 'minute', 'left'), state: 'today' };
};
/** How much of the time between two days has gone, 0 to 1. */
export const timeGone = (from: Day, to: Day, t: Day) => (t >= to ? 1 : t <= from ? 0 : daysBetween(from, t) / daysBetween(from, to));

/** Give `from` as well to show how much of the time has gone. `small` is one line of text. */
export const DaysLeft = ({ to, from, small }: { to: Day; from?: Day; small?: boolean }) => {
  const t = today.value, { n, words, state } = daysLeft(to, t, now.value);
  if (small) return <span class={`days-left small ${state}`} title={fmtFull(to)}>{n} {words}</span>;
  const gone = from ? timeGone(from, to, t) : null;
  return (
    <div class={`days-left ${state}`} title={`${fmtFull(to)}${gone === null ? '' : `, ${Math.round(gone * 100)}% of the time gone`}`}>
      <b>{n.toLocaleString('en-GB')}</b><small>{words}</small>
      {gone !== null && <i aria-hidden="true"><em style={{ width: `${gone * 100}%` }} /></i>}
    </div>
  );
};
