/** Today's three, drawn the same on Home, in the briefing and in the daily note. */
import './style.css';
import { useState } from 'preact/hooks';
import { today, type Day } from '../core/dates';
import { Icon } from '../core/icons';
import { go } from '../core/nav';
import { openMenu } from '../core/ui';
import { openSheet } from '../pins/data';
import { dropTop, MOST, tickTop, topFor, topIdeas, typeTop, type Top } from './data';

/** Leave out `day` for today. A day gone by shows what was picked and cannot be added to. `bare` leaves out the heading. `quiet` waits for a tap before it suggests anything. */
export const TodayThree = ({ day = today.value, bare, quiet }: { day?: Day; bare?: boolean; quiet?: boolean }) => {
  const [text, setText] = useState(''), [asking, setAsking] = useState(false);
  const list = topFor(day), past = day < today.value, room = !past && list.length < MOST;
  if (past && !list.length) return null;
  const ideas = room && (asking || (!list.length && !quiet)) ? topIdeas(day) : [];
  const open = (t: Top) => (t.kind === 'todo' ? openSheet({ do: 'edit', id: t.id }) : go('goals', t.id));
  const items = (t: Top) => [{ label: 'Open', icon: 'arrow-up-right', run: () => open(t) }, { label: t.done ? 'Mark not done' : 'Mark done', icon: 'check', run: () => tickTop(t, !t.done) }, { label: "Take off today's three", icon: 'minus', run: () => dropTop(t.id) }];
  const add = (e: Event) => { e.preventDefault(); if (typeTop(text, day)) { setText(''); setAsking(false); } };
  return (
    <div class="three">
      {!bare && <h3>{day === today.value ? "Today's three" : 'The three for this day'}{list.length > 0 && <small>{list.filter(t => t.done).length} of {list.length} done</small>}</h3>}
      {list.length > 0 && <ol>{list.map(t => (
        <li key={t.id} data-rec={t.id} class={t.done ? 'done' : ''} onContextMenu={e => openMenu(e, items(t), t.text)}>
          <input type="checkbox" class="tick" aria-label={`Done: ${t.text}`} checked={t.done} onChange={e => tickTop(t, e.currentTarget.checked)} />
          <button type="button" class="three-name" onClick={() => open(t)}>{t.text}</button>
          <button type="button" class="icon-btn" aria-label={`Take ${t.text} off the three`} title="Take off. The task stays" onClick={() => dropTop(t.id)}><Icon of="close" size={14} /></button>
        </li>))}</ol>}
      {room && (asking || (!list.length && !quiet) ? <>
        {!list.length && <p class="muted small">What are the three things that matter most? Pick from your tasks or type one.</p>}
        {ideas.length > 0 && <ul class="three-ideas">{ideas.map(i => <li key={i.key}><button type="button" aria-label={`Pick ${i.text}`} onClick={() => { i.pick(day); setAsking(false); }}><Icon of="plus" size={14} /><span>{i.text}</span><small>{i.why}</small></button></li>)}</ul>}
        <form class="add-bar" onSubmit={add}><input aria-label="Add to today's three" placeholder="Something else" value={text} onInput={e => setText(e.currentTarget.value)} /><button class="btn">Add</button></form>
      </> : <button type="button" class="link" onClick={() => setAsking(true)}>{['Pick what matters most today', 'Pick two more', 'Pick one more'][list.length]}</button>)}
    </div>
  );
};
