/** A goal in one quiet line: how far, what it is, and the one thing that comes next. Used wherever a goal is listed closed. */
import type { ComponentChildren } from 'preact';
import { fmtFull, fmtShort, today, type Day } from '../../core/dates';
import { DaysLeft } from '../../core/DaysLeft';
import { getPage } from '../../core/registry';
import { go } from '../../core/nav';
import type { Rec } from '../../core/store';
import { owners } from '../areas/due';
import { doneDay, filled, goals, openGoals, pathOf, progress, tasksAt, type Goal, type Measure } from './data';
import { reading } from './measure';
import './style.css';

const pct = (n: number) => `${Math.round(n * 100)}%`;
/** Nothing is left to do but tick it off. */
export const readyToFinish = (g: Rec<Goal>) => {
  const path = pathOf(g.id), real = filled(g.data.measure);
  return !g.data.done && (real === null ? path.length > 0 : real >= 1) && path.every(m => m.data.done);
};
/** What to say under a goal's name. One thing only. */
export const nextFor = (g: Rec<Goal>): { text: string; late?: boolean } => {
  if (g.data.done) return { text: g.data.doneAt ? `Finished ${fmtFull(doneDay(g.data.doneAt)!)}` : 'Finished' };
  if (readyToFinish(g)) return { text: 'Ready to finish' };
  const real = g.data.measure && reading(g.data.measure);
  // Its own name is already above the line.
  if (real) return { text: real.text.replace(` for ${g.data.title}`, '') };
  const stop = pathOf(g.id).find(m => !m.data.done);
  if (stop) return { text: `Next: ${stop.data.title}${stop.data.due ? `, by ${fmtShort(stop.data.due)}` : ''}`, late: !!stop.data.due && stop.data.due < today.value };
  const task = tasksAt(g.id).find(t => !t.data.done);
  return { text: task ? `Next: ${task.data.text}` : 'No steps yet' };
};

export const Ring = ({ at }: { at: number }) => (
  <span class={`goal-ring ${at >= 1 ? 'full' : ''}`} role="img" aria-label={`${pct(at)} of the way`}>
    <svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19" /><circle cx="22" cy="22" r="19" pathLength={100} stroke-dasharray={`${at * 100} 100`} class={at > 0 ? 'on' : 'none'} /></svg>
    <b aria-hidden="true">{pct(at)}</b>
  </span>
);
export const Glance = ({ at, title, line, late, tag, to }: { at: number; title: string; line: ComponentChildren; late?: boolean; tag?: string; to?: Day | null }) => (
  <>
    <Ring at={at} />
    <span class="goal-say"><b class="goal-title">{title}</b><small class={late ? 'late' : ''}>{tag && <em>{tag}</em>}<span>{line}</span></small></span>
    {to && <DaysLeft to={to} small />}
  </>
);

/** What a page can measure, so that a goal filled from it shows there whichever area it is in. */
const FROM: Record<string, Measure['by'][]> = { finance: ['pot', 'saving'], fitness: ['plan', 'fit', 'workouts', 'protein'] };
/** Open goals that belong on a page: those of the life area the page is part of, and those the page fills. */
export const goalsFor = (page: string): Rec<Goal>[] => {
  const area = owners.value.get(page);
  return openGoals().filter(g => (area && g.data.area === area) || (g.data.measure && FROM[page]?.includes(g.data.measure.by)));
};
/** Those goals as a card of lines, each of which opens its path. Draws nothing without any. */
export const GoalsHere = ({ page }: { page: string }) => {
  const list = goalsFor(page);
  if (!list.length) return null;
  return (
    <section class="card goals-here" aria-label={`Goals for ${getPage(page)?.title ?? 'this page'}`}>
      <header><h2>On your Goals page</h2><button type="button" class="link" onClick={() => go('goals')}>All goals</button></header>
      <ul>{list.map(g => { const n = nextFor(g); return <li key={g.id}><button type="button" class="goal-open" onClick={() => go('goals', g.id)}><Glance at={progress(g)} title={g.data.title} line={n.text} late={n.late} to={g.data.target} /></button></li>; })}</ul>
    </section>
  );
};
/** The goal on the Goals page that a savings goal fills. */
export const filledBySaving = (id: string) => goals.all.find(g => g.data.measure?.by === 'saving' && g.data.measure.id === id);
