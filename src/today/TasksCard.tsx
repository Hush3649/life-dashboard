/** The To do card on Home: today's three, then what is due, starred, and still without a date. */
import './style.css';
import { relative, today } from '../core/dates';
import type { Rec } from '../core/store';
import { go } from '../core/nav';
import { CardName } from '../core/ui';
import { openSheet } from '../pins/data';
import { setDone, type Todo } from '../pages/todo/data';
import { taskParts, topFor } from './data';
import { TodayThree } from './TodayThree';
import { saidAlready } from '../pages/home/once';

const SHOWN = 4;
const Part = ({ name, list }: { name: string; list: Rec<Todo>[] }) => {
  const t = today.value;
  return list.length ? <>
    <h3>{name}<small>{list.length}</small></h3>
    <ul class="lines">{list.slice(0, SHOWN).map(r => (
      <li class="line" key={r.id} data-rec={r.id}><input type="checkbox" class="tick" aria-label={`Done: ${r.data.text}`} checked={false} onChange={() => setDone(r.id, true)} />
        <button type="button" onClick={() => openSheet({ do: 'edit', id: r.id })}><span>{r.data.text}</span>{r.data.due && <small class={r.data.due < t ? 'late' : ''}>{relative(r.data.due, t)}</small>}</button></li>))}</ul>
    {list.length > SHOWN && <button type="button" class="link" onClick={() => go('todo')}>{list.length - SHOWN} more</button>}
  </> : null;
};
export const TasksCard = () => {
  const p = taskParts(today.value), said = saidAlready(), due = p.due.filter(r => !said.has(r.id)), inBrief = topFor(today.value).some(x => said.has(x.id)) || due.length < p.due.length, none = !p.due.length && !p.starred.length && !p.undated.length && !topFor(today.value).length;
  return (
    <section class="card tasks-card">
      <h2><button type="button" onClick={() => go('todo')}><CardName>To do</CardName></button></h2>
      {none && !p.later ? <p class="muted">Nothing to do. Add a task and it shows here.</p> : inBrief ? <p class="muted">What today needs is in the briefing.</p> : <TodayThree quiet />}
      <Part name="Due this week" list={due} /><Part name="Starred" list={p.starred} /><Part name="No date yet" list={p.undated} />
    </section>
  );
};
