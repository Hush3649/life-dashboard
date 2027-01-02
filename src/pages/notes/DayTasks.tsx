/** The day's real tasks inside its note: the same records as To do, so ticking, adding and editing here is doing it there. */
import { useState } from 'preact/hooks';
import { relative, toDay, today, type Day } from '../../core/dates';
import { addTodo, setDone, todos } from '../todo/data';
import { PlaceTag } from '../goals/places';
import { topFor } from '../../today/data';
import { openSheet } from '../../pins/data';

/** Besides the day's three: done that day, due that day, and for today anything late or starred as well. */
export const tasksOn = (day: Day, t: Day) => todos.all
  .filter(({ data: d }) => d.top !== day && (d.done ? !!d.doneAt && toDay(new Date(d.doneAt)) === day : d.due === day || (day === t && ((!!d.due && d.due < t) || d.starred))))
  .sort((a, b) => +a.data.done - +b.data.done || +b.data.starred - +a.data.starred || (a.data.due ?? '9').localeCompare(b.data.due ?? '9') || a.data.order - b.data.order);

export const DayTasks = ({ day }: { day: Day }) => {
  const [text, setText] = useState('');
  const t = today.value, list = tasksOn(day, t);
  const add = () => { if (text.trim()) { addTodo(text, { due: day }); setText(''); } };
  return (
    <div class="day-tasks">
      {list.length > 0 && <ul>{list.map(({ id, data: d }) => (
        <li key={id} data-rec={id} class={d.done ? 'done' : ''}>
          <input type="checkbox" aria-label={`Done: ${d.text}`} checked={d.done} onChange={e => setDone(id, e.currentTarget.checked)} />
          <button type="button" onClick={() => openSheet({ do: 'edit', id })}>{d.text}</button>
          {!d.done && d.due && d.due < t && <small class="late">{relative(d.due, t)}</small>}<PlaceTag id={d.at} />
        </li>
      ))}</ul>}
      {day >= t ? <input aria-label="Add a task for today" placeholder="Add a task for today" value={text} onInput={e => setText(e.currentTarget.value)} onBlur={add} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
        : !list.length && <p class="muted">{topFor(day).length ? 'Nothing else' : 'No tasks'} due or done that day.</p>}
    </div>
  );
};
