/** Thoughts saved from the one box, and what becomes of them. Sorting one never changes its words: the note stays, and remembers what it was made into. */
import { addDays, toDay, today } from '../core/dates';
import { remove, type Rec } from '../core/store';
import { addQuick, appendDiary, quickNotes, type QuickNote } from '../pages/notes/data';
import { addGoal } from '../pages/goals/data';
import { dayIn, guess, nameOf, readThought, restOf, type Place } from './guess';
import { fileThought, type Filed } from './file';

export type Thought = Rec<QuickNote>;
/** Goes straight to the pile. It counts as a quick note everywhere else, and keeps out of the inbox's own list. */
export const saveThought = (text: string) => addQuick(text, { sort: true, read: true, cleared: true });
/** "Tomorrow" in a thought means the day after it was written, however late it is sorted. */
const wroteOn = (r: Thought) => toDay(new Date(r.createdAt));
const clock = (ms: number) => new Date(ms).toTimeString().slice(0, 5);
/** Oldest first, so nothing waits for ever. */
export const toSort = (): Thought[] => quickNotes.all.filter(r => r.data.sort).sort((a, b) => a.createdAt - b.createdAt);
/** How many have waited a week or more. */
export const waitingLong = () => toSort().filter(r => toDay(new Date(r.createdAt)) <= addDays(today.value, -7)).length;

export type Into = 'todo' | 'plan' | 'diary' | 'note';
/** What the words sound like. Only ever a suggestion. */
export const soundsLike = (r: Thought): Place => guess(r.data.text, wroteOn(r));

/** Marks a thought as sorted. Returns the way back to the pile. */
export const settle = (id: string, made: QuickNote['made'] = null): (() => void) => {
  const was = quickNotes.get(id)?.data;
  quickNotes.patch(id, { sort: false, made, ...(made && { tags: [...new Set([...(was?.tags ?? []), ...(made.page === 'goals' ? [made.id] : [])])] }) });
  return () => quickNotes.patch(id, { sort: true, made: null, tags: was?.tags ?? [] });
};
export const sortInto = (r: Thought, into: Into): { said: string; undo: () => void } => {
  const { text } = r.data, t = readThought(text);
  if (into === 'note') return { said: 'Kept as a note', undo: settle(r.id) };
  if (into === 'diary') {
    const day = wroteOn(r), back = appendDiary(day, `${clock(r.createdAt)} ${text}`), undo = settle(r.id);
    return { said: day === today.peek() ? "Added to today's diary" : 'Added to the diary for the day you wrote it', undo: () => { back?.(); undo(); } };
  }
  let made: Filed;
  if (into === 'plan') made = { page: 'goals', id: addGoal(nameOf(t), { why: [restOf(t), t.link].filter(Boolean).join('\n') }).id, said: 'Made into a plan, on the Goals page' };
  else {
    // A day named in the words becomes the due date, as in quick capture.
    const day = dayIn(t.words, wroteOn(r));
    made = fileThought([day?.words ?? t.words, t.link].filter(Boolean).join('\n'), 'todo', { due: day?.day ?? null });
  }
  const undo = settle(r.id, { page: made.page, id: made.id });
  return { said: made.said, undo: () => { remove(made.id); undo(); } };
};
