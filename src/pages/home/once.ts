/** So that Home says each thing once: what the briefing already shows is left out of the other cards. */
import { brief } from '../../briefing/data';
import { today } from '../../core/dates';
import { setting } from '../../core/settings';
import { nextUp, taskParts, topFor } from '../../today/data';

/** cards.tsx says whether a card is on Home with its contents showing. Asked this way round, a card can use this without loading the whole page. */
let showing: (id: string) => boolean = () => false;
export const connectHome = (f: typeof showing) => { showing = f; };
const NONE: ReadonlySet<string> = new Set();
/** What the Next three card shows now. */
export const saidNext = (): ReadonlySet<string> => {
  if (!setting('homeOnce') || !showing('own:next')) return NONE;
  const { top, rest } = nextUp(today.value);
  return new Set([...top, ...rest].map(x => x.id));
};
/** The ids the briefing is showing now. Empty when it is not on Home, is only a heading, or things may repeat. */
export const saidAlready = (): ReadonlySet<string> => {
  const t = today.value;
  if (!setting('homeOnce') || !showing('own:briefing')) return NONE;
  const b = brief(t);
  return new Set([...b.shifts, ...b.events, ...b.bills, ...b.late, ...b.workouts].map(i => i.id).concat(topFor(t).map(x => x.id), taskParts(t).due.filter(r => r.data.due! <= t).slice(0, 5).map(r => r.id)));
};
