/** Two small cards for the first tab: what to do next, and how the last run went. */
import { relative, today } from '../../core/dates';
import type { HomeCard } from '../../core/registry';
import { go } from '../../core/nav';
import { Icon } from '../../core/icons';
import { CardName } from '../../core/ui';
import { openSheet } from '../../pins/data';
import { nextUp, tickTop } from '../../today/data';
import { setDone } from '../todo/data';
import { byNewest, fmtMins, fmtNum, fmtPace, pace, workouts } from '../fitness/data';

const NextThree = () => {
  const t = today.value, { top, rest, more } = nextUp(t);
  return (
    <section class="card next-card"><h2><button type="button" onClick={() => go('todo')}><CardName>Next three</CardName></button></h2>
      <ul class="lines">
        {top.map(x => <li class="line" key={x.id} data-rec={x.id}><input type="checkbox" class="tick" aria-label={`Done: ${x.text}`} checked={false} onChange={() => tickTop(x, true)} />
          <button type="button" onClick={() => (x.kind === 'todo' ? openSheet({ do: 'edit', id: x.id }) : go('goals', x.id))}><span>{x.text}</span><small>Today's three</small></button></li>)}
        {rest.map(r => <li class="line" key={r.id} data-rec={r.id}><input type="checkbox" class="tick" aria-label={`Done: ${r.text}`} checked={false} onChange={() => setDone(r.id, true)} />
          <button type="button" onClick={() => openSheet({ do: 'edit', id: r.id })}><span>{r.text}</span>{r.due && <small class={r.due < t ? 'late' : ''}>{relative(r.due, t)}</small>}</button></li>)}
      </ul>
      {!top.length && !rest.length && <p class="muted">Nothing to do. Write something in the box and sort it into a task.</p>}
      {more > 0 && <button type="button" class="link" onClick={() => go('todo')}>{more} more to do</button>}
    </section>
  );
};
export const nextCard: HomeCard = { id: 'next', title: 'Next three', icon: 'todo', component: NextThree };

const LastRun = () => {
  const runs = workouts.all.filter(w => w.data.sport === 'run' && w.data.km).sort(byNewest), last = runs[0];
  if (!last) return null;
  const { data: w } = last, p = pace(w), before = runs.slice(1, 6).flatMap(r => pace(r.data) ?? []), usual = before.length >= 3 ? before.reduce((a, b) => a + b, 0) / before.length : null;
  const by = p && usual ? Math.round(usual - p) : 0;
  return (
    <section class="card run-card"><h2><button type="button" onClick={() => go('fitness', last.id)}><CardName>Last run</CardName></button><small>{relative(w.day, today.value)}</small></h2>
      <p class="run-facts"><b>{fmtNum(w.km!, 2)}<small> km</small></b>{w.minutes && <b>{fmtMins(w.minutes)}</b>}{p && <b>{fmtPace(p).replace(' /km', '')}<small> /km</small></b>}</p>
      {p && usual && <p class="muted small run-how">{Math.abs(by) < 3 ? 'About the same pace as your last few' : <><Icon of={by > 0 ? 'trending-up' : 'trending-down'} size={14} />{Math.abs(by)} seconds a km {by > 0 ? 'quicker' : 'slower'} than your {before.length} runs before it</>}</p>}
    </section>
  );
};
export const runCard: HomeCard = { id: 'run', title: 'Last run', icon: 'footprints', component: LastRun };
