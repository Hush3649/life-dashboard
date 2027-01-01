import { addDays, today } from '../../core/dates';
import { newId } from '../../core/store';
import { blankEvent, events } from '../calendar/data';
import { newSubtask, todos } from '../todo/data';
import { quickLinks } from '../../shell/QuickLinks';

/** Example records have ids that start like this, so they can be removed again in one tap. */
export const EXAMPLE = 'example:';
const id = () => `${EXAMPLE}${newId()}`;
export const addExamples = () => {
  const t = today.peek();
  const ago = (n: number) => Date.now() - n * 864e5;
  const base = { notes: '', done: false, doneAt: null, starred: false, due: null, list: null, subtasks: [], movedAt: Date.now() };
  const add = (order: number, text: string, more = {}) => todos.add({ ...base, order, text, ...more }, id());
  add(1, 'Book the car in for its MOT', { due: t, starred: true });
  add(2, 'Plan the week of runs', { due: addDays(t, 1), subtasks: [{ ...newSubtask('Pick three days'), done: true }, newSubtask('Choose a long route'), newSubtask('Charge the watch')] });
  add(3, 'Reply to the letting agent', { due: addDays(t, -2) });
  add(4, 'Sort the loft', { movedAt: ago(23) });
  add(5, 'Cook something new', { done: true, doneAt: Date.now(), due: t });
  const event = (title: string, day: string, more = {}) => events.add({ ...blankEvent(day), title, ...more }, id());
  event('Dentist', addDays(t, 1), { time: '09:30', endTime: '10:00', remind: 1 });
  event('Five-a-side', addDays(t, 3), { time: '19:00', repeat: { every: 1, unit: 'week' } });
  event('Weekend away', addDays(t, 9), { endDay: addDays(t, 11), remind: 3 });
  quickLinks.add({ title: 'Google Calendar', url: 'https://calendar.google.com/', order: 1 }, id());
};
