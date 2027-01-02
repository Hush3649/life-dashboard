import { collection, newId, type Rec } from '../../core/store';
import { byOrder, nextOrder, type Ordered } from '../../core/order';
import { daysBetween, toDay, type Day } from '../../core/dates';
import { emit } from '../../core/bus';

export interface Subtask { id: string; text: string; done: boolean }
export interface Todo extends Ordered {
  text: string;
  notes: string;
  done: boolean;
  doneAt: number | null;
  starred: boolean;
  due: Day | null;
  /** A todo-list id, or null for the main list. */
  list: string | null;
  /** The goal, path, milestone or life area it belongs to. Older tasks have none. */
  at?: string | null;
  /** The day it was picked as one of today's three. See src/today. */
  top?: Day | null;
  subtasks: Subtask[];
  /** When it last moved forward: added, or a step was ticked. */
  movedAt: number;
}
export interface TodoList extends Ordered { name: string }
export const todos = collection<Todo>('todo');
export const lists = collection<TodoList>('todo-list');

export const addTodo = (text: string, more: Partial<Todo> = {}, id?: string) =>
  todos.add({ text: text.trim(), notes: '', done: false, doneAt: null, starred: false, due: null, list: null, subtasks: [], movedAt: Date.now(), order: nextOrder(todos.all), ...more }, id);
export const setDone = (id: string, done: boolean) => {
  const r = todos.get(id);
  if (!r || r.data.done === done) return;
  todos.patch(id, { done, doneAt: done ? Date.now() : null, movedAt: Date.now() });
  if (done) emit('activity', { type: 'todo.done', label: r.data.text });
};
export const setSubtask = (id: string, sub: string, done: boolean) => {
  const r = todos.get(id);
  if (!r) return;
  todos.patch(id, { subtasks: r.data.subtasks.map(s => (s.id === sub ? { ...s, done } : s)), movedAt: done ? Date.now() : r.data.movedAt });
  if (done) emit('activity', { type: 'todo.step' });
};
export const newSubtask = (text: string): Subtask => ({ id: newId(), text: text.trim(), done: false });
export const openTodos = () => todos.all.filter(r => !r.data.done).sort(byOrder);
export const stuckDays = (r: Rec<Todo>, today: Day) => daysBetween(toDay(new Date(r.data.movedAt)), today);
/** The open task that has gone longest without moving, once that is at least three days. */
export const mostStuck = (list: readonly Rec<Todo>[], today: Day) => {
  const r = list.filter(x => !x.data.done).sort((a, b) => a.data.movedAt - b.data.movedAt)[0];
  return r && stuckDays(r, today) >= 3 ? r : null;
};
export const asText = (list: readonly Rec<Todo>[]) =>
  list.map(({ data: d }) => [`[${d.done ? 'x' : ' '}] ${d.text}${d.due ? ` (due ${d.due})` : ''}`, ...d.subtasks.map(s => `    [${s.done ? 'x' : ' '}] ${s.text}`)].join('\n')).join('\n');
