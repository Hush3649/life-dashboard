/** Ticks for one day's habits. Used inside notes, and anywhere else a day is shown. */
import { Icon } from '../../core/icons';
import { go } from '../../core/nav';
import type { Rec } from '../../core/store';
import { fmtShort, today, type Day } from '../../core/dates';
import { openMenu, type MenuItem } from '../../core/ui';
import { habitsAt, habitsOn, historyOf, isDone, runOf, setHabit, setMark, type Habit } from './data';
import './habits.css';

export const dayMenu = (r: Rec<Habit>, day: Day): MenuItem[] => {
  const h = historyOf(r.id), done = h.done.has(day), skip = h.skip.has(day);
  return [
    { label: done ? 'Mark not done' : 'Mark done', icon: done ? 'close' : 'check', run: () => setHabit(r, day, !done) },
    skip ? { label: 'Do not skip', run: () => setMark(r.id, day, 'none') } : { label: 'Skip this day', icon: 'right', run: () => setMark(r.id, day, 'skip') },
    { label: 'Open habit', icon: 'arrow-up-right', run: () => go('habits', r.id) },
  ];
};
/** Draws nothing when there are no habits for that day. */
export const HabitTicks = ({ day, quiet }: { day: Day; /** Symbols only. */ quiet?: boolean }) => {
  const list = habitsOn(day);
  if (!list.length) return null;
  return (
    <div class={`hab-ticks ${quiet ? 'quiet' : ''}`} role="group" aria-label={day === today.value ? 'Habits today' : `Habits on ${fmtShort(day)}`}>
      {list.map(r => { const done = isDone(r.id, day), why = historyOf(r.id).auto.get(day); return (
        <button type="button" key={r.id} class={`hab-tick ${historyOf(r.id).skip.has(day) ? 'passed' : ''}`} aria-pressed={done} title={quiet ? r.data.title : done && why ? `Ticked by: ${why}` : undefined} aria-label={r.data.title}
          onClick={() => setHabit(r, day, !done)} onContextMenu={e => openMenu(e, dayMenu(r, day), r.data.title)}>
          <Icon of={done ? 'check' : r.data.icon} size={16} />{!quiet && <span>{r.data.title}</span>}
        </button>); })}
    </div>
  );
};
/** The habits that help a goal or life area, with today's ticks. */
export const HabitsFor = ({ id }: { id: string }) => {
  const t = today.value, list = habitsAt(id);
  if (!list.length) return null;
  return (
    <div class="hab-ticks" role="group" aria-label="Habits that help">
      {list.map(r => { const done = isDone(r.id, t), run = runOf(r, t); return (
        <button type="button" key={r.id} class="hab-tick" aria-pressed={done} aria-label={`${r.data.title}, today`} onClick={() => setHabit(r, t, !done)} onContextMenu={e => openMenu(e, dayMenu(r, t), r.data.title)}>
          <Icon of={done ? 'check' : r.data.icon} size={16} /><span>{r.data.title}</span>{run.now > 1 && <small>{run.now} {run.unit}s</small>}
        </button>); })}
    </div>
  );
};
