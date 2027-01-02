import './style.css';
import { useState } from 'preact/hooks';
import { addDays, now, today } from '../core/dates';
import type { HomeCard } from '../core/registry';
import { getPage } from '../core/registry';
import { setSetting } from '../core/settings';
import { Icon } from '../core/icons';
import { go } from '../core/nav';
import { CardName, toast } from '../core/ui';
import { appendDiary } from '../pages/notes/data';
import { dropTop, topIdeas, typeTop } from './data';
import { didOn, firstTomorrow, lookBackNow } from './evening';

const SHOWN = 4;
/** Three short parts, each of which can be left. It is gone once finished, and by morning either way. */
const Evening = () => {
  const t = today.value, [line, setLine] = useState(''), [kept, setKept] = useState(''), [task, setTask] = useState('');
  if (!lookBackNow(t, new Date(now.value).getHours())) return null;
  const did = didOn(t), next = addDays(t, 1), first = firstTomorrow(t);
  const write = () => {
    const text = line.trim();
    if (!text) return;
    const undo = appendDiary(t, text);
    setLine(''); setKept(text);
    toast("Added to today's diary", undo ? { label: 'Undo', run: () => { undo(); setKept(''); setLine(text); } } : undefined);
  };
  const choose = (e: Event) => { e.preventDefault(); if (typeTop(task, next)) setTask(''); };
  // What was typed and not yet saved is saved too, so finishing never loses a line.
  const finish = () => { write(); if (task.trim() && !first) typeTop(task, next); setSetting('eveningDone', t); toast('Done for today', { label: 'Undo', run: () => setSetting('eveningDone', '') }); };
  return (
    <section class="card evening-card">
      <h2><CardName>Look back on today</CardName></h2>
      <h3>What you did{did.length > 0 && <small>{did.length}</small>}</h3>
      {did.length ? <ul class="evening-did">{did.slice(0, SHOWN).map(d => <li key={d.id}><button type="button" onClick={() => go(d.page, d.id)}><Icon of={getPage(d.page)?.icon ?? 'check'} size={14} /><span>{d.title}</span></button></li>)}{did.length > SHOWN && <li class="muted">and {did.length - SHOWN} more</li>}</ul>
        : <p class="muted small">Nothing ticked off today, and that's fine.</p>}
      <h3>One line for the diary</h3>
      {kept && <p class="evening-kept"><Icon of="check" size={14} /><span>{kept}</span></p>}
      <form class="add-bar" onSubmit={e => { e.preventDefault(); write(); }}><input aria-label="One line for the diary" placeholder={kept ? 'Another line' : 'How was it?'} value={line} onInput={e => setLine(e.currentTarget.value)} />{line.trim() && <button class="btn">Save</button>}</form>
      <h3>First thing tomorrow</h3>
      {first ? <p class="evening-kept"><Icon of="check" size={14} /><span>{first.text}</span><button type="button" class="icon-btn" aria-label={`Choose something other than ${first.text}`} title="Choose another. The task stays" onClick={() => dropTop(first.id)}><Icon of="close" size={14} /></button></p> : <div class="three">
        <ul class="three-ideas">{topIdeas(next, 2, t).map(i => <li key={i.key}><button type="button" aria-label={`Start tomorrow with ${i.text}`} onClick={() => i.pick(next)}><Icon of="plus" size={14} /><span>{i.text}</span><small>{i.why}</small></button></li>)}</ul>
        <form class="add-bar" onSubmit={choose}><input aria-label="First thing tomorrow" placeholder="Something else" value={task} onInput={e => setTask(e.currentTarget.value)} />{task.trim() && <button class="btn">Add</button>}</form>
      </div>}
      <button type="button" class="btn evening-end" onClick={finish}>Done for today</button>
    </section>
  );
};
export const eveningCard: HomeCard = { id: 'evening', title: 'Look back on today', icon: 'book-open', component: Evening };
