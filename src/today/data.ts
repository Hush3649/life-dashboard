/**
 * Today's three: the few things that matter most on a day. They are not records of their own. A task or a milestone is one
 * of them while its `top` is that day, so ticking it anywhere ticks it everywhere.
 */
import { addDays, relative, weekStart, type Day } from '../core/dates';
import type { Rec } from '../core/store';
import { byOrder } from '../core/order';
import { addTodo, openTodos, setDone, todos } from '../pages/todo/data';
import { goals, milestones, placeOf, setMilestoneDone } from '../pages/goals/data';
import { priorities, prioritiesFor, priorityDone } from '../pages/review/data';

export const MOST = 3;
export interface Top { id: string; kind: 'todo' | 'milestone'; text: string; done: boolean; at: string | null }
const ofTask = (r: (typeof todos.all)[number]): Top => ({ id: r.id, kind: 'todo', text: r.data.text, done: r.data.done, at: r.data.at ?? null });
const ofStop = (r: (typeof milestones.all)[number]): Top => ({ id: r.id, kind: 'milestone', text: r.data.title, done: r.data.done, at: r.data.goal });
const live = (id: string) => { const p = placeOf(id); return !!p?.goal && !p.goal.data.done && p.stops.slice(0, -1).every(s => !s.data.done); };
export const topFor = (day: Day): Top[] => [
  ...todos.all.filter(r => r.data.top === day).sort(byOrder).map(ofTask),
  ...milestones.all.filter(r => r.data.top === day && placeOf(r.id)).sort(byOrder).map(ofStop),
];
/** Says no once there are three. */
export const pickTop = (id: string, day: Day): boolean => {
  const now = topFor(day);
  if (now.some(t => t.id === id)) return true;
  if (now.length >= MOST) return false;
  if (todos.get(id)) todos.patch(id, { top: day }); else if (milestones.get(id)) milestones.patch(id, { top: day }); else return false;
  return true;
};
export const dropTop = (id: string) => { if (todos.get(id)) todos.patch(id, { top: null }); else if (milestones.get(id)) milestones.patch(id, { top: null }); };
/** Typing a task that is open already picks that one, so nothing is listed twice. */
export const typeTop = (typed: string, day: Day): boolean => {
  const text = typed.trim(), same = openTodos().find(r => r.data.text.trim().toLowerCase() === text.toLowerCase());
  if (!text || (topFor(day).length >= MOST && same?.data.top !== day)) return false;
  return pickTop((same ?? addTodo(text)).id, day);
};
export const tickTop = (t: Top, done: boolean) => (t.kind === 'todo' ? setDone : setMilestoneDone)(t.id, done);

export interface Idea { key: string; text: string; why: string; pick: (day: Day) => void }
/** What could be one of the three: yesterday's left over, this week's priorities, what is due, what is starred, then what has waited longest. `said` is the day the reasons are worded for, when that is not the day itself. */
export const topIdeas = (day: Day, count = 4, said = day): Idea[] => {
  const mine = new Set(topFor(day).map(t => t.id)), seen = new Set<string>(), out: Idea[] = [];
  const add = (id: string, text: string, why: string, pick = (d: Day) => { pickTop(id, d); }) => {
    if (out.length >= count || mine.has(id) || seen.has(id) || !text.trim()) return;
    seen.add(id);
    out.push({ key: id, text, why, pick });
  };
  for (const t of topFor(addDays(day, -1))) if (!t.done) add(t.id, t.text, said === day ? "Yesterday's three" : "From today's three");
  for (const p of prioritiesFor(weekStart(day))) {
    if (priorityDone(p.data)) continue;
    const from = p.data.from && (todos.get(p.data.from) ?? milestones.get(p.data.from)) ? p.data.from : null;
    // A priority that was only typed becomes a task when it is picked, and the two are ticked together from then on.
    add(from ?? p.id, p.data.text, "This week's priority", d => { const id = from ?? addTodo(p.data.text).id; if (!from) priorities.patch(p.id, { from: id }); pickTop(id, d); });
  }
  const open = openTodos();
  for (const r of open.filter(x => x.data.due && x.data.due <= day).sort((a, b) => a.data.due!.localeCompare(b.data.due!))) add(r.id, r.data.text, r.data.due! >= said ? `Due ${relative(r.data.due!, said).toLowerCase()}` : `Was due ${relative(r.data.due!, said).toLowerCase()}`);
  for (const r of milestones.all.filter(x => !x.data.done && x.data.due && x.data.due <= day && live(x.id))) add(r.id, r.data.title, goals.get(r.data.goal)!.data.title);
  for (const r of open.filter(x => x.data.starred)) add(r.id, r.data.text, 'Starred');
  for (const r of [...open].sort((a, b) => a.data.movedAt - b.data.movedAt)) add(r.id, r.data.text, r.data.due ? relative(r.data.due, said) : 'No date yet');
  return out;
};

/* ---------- Tasks for the home card and the briefing ---------- */
type Task = (typeof todos.all)[number];
/** Each open task once: late or due within a week, then starred, then without a date. Today's three are left out. */
export const taskParts = (t: Day): { due: Rec<Task['data']>[]; starred: Rec<Task['data']>[]; undated: Rec<Task['data']>[]; later: number } => {
  const open = openTodos().filter(r => r.data.top !== t), week = addDays(t, 7);
  const due = open.filter(r => r.data.due && r.data.due <= week).sort((a, b) => a.data.due!.localeCompare(b.data.due!));
  const starred = open.filter(r => r.data.starred && !due.includes(r)), undated = open.filter(r => !r.data.due && !r.data.starred);
  return { due, starred, undated, later: open.length - due.length - starred.length - undated.length };
};

/* ---------- The next three ---------- */
export const NEXT = 3;
/** Today's three first, then what is due, starred, and has no date yet. Ticking one off lets the next move up. */
export const nextUp = (t: string): { top: Top[]; rest: { id: string; text: string; due: string | null }[]; more: number } => {
  const top = topFor(t).filter(x => !x.done), p = taskParts(t), all = [...p.due, ...p.starred, ...p.undated].map(r => ({ id: r.id, text: r.data.text, due: r.data.due }));
  const rest = all.slice(0, Math.max(0, NEXT - top.length));
  return { top: top.slice(0, NEXT), rest, more: all.length + p.later - rest.length };
};
