/** One life area at a glance, over any page: what is due, its tasks, and a box to add one. It opens from the island and from the line on the area's pages. */
import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../../core/icons';
import { go, route } from '../../core/nav';
import { relative, relativeIn, today, type Day } from '../../core/dates';
import type { FeedItem } from '../../core/feed';
import type { Rec } from '../../core/store';
import { Dialog, Tile, toast } from '../../core/ui';
import { openSheet } from '../../pins/data';
import { addTodo, setDone, todos, type Todo } from '../todo/data';
import { PlaceTag } from '../goals/places';
import { liveArea } from './data';
import { isPressing, openArea, owners, pagesOf, statusOf, waitingIn } from './due';
import { areaIcon } from './icons';
import './style.css';

const shut = () => { openArea.value = null; };
export const PageLinks = ({ id, bare }: { id: string; bare?: boolean }) => (
  <>{pagesOf(id).map(p => <button type="button" key={p.id} class={bare ? 'area-page bare' : 'area-page'} aria-label={p.title} title={p.title} onClick={() => { shut(); go(p.id); }}><Tile page={p.id} icon={p.icon} size={15} />{!bare && <span>{p.title}</span>}</button>)}</>
);

export const AddTask = ({ id, name }: { id: string; name: string }) => {
  const [text, setText] = useState(''), [due, setDue] = useState<Day>('');
  return (
    <form class="add-bar" onSubmit={e => { e.preventDefault(); if (!text.trim()) return; addTodo(text, { at: id, due: due || null }); setText(''); setDue(''); }}>
      <input aria-label={`New task for ${name}`} placeholder="Add a task" value={text} onInput={e => setText(e.currentTarget.value)} />
      <input type="date" aria-label="Due date" value={due} onInput={e => setDue(e.currentTarget.value)} />
      <button class="btn primary">Add</button>
    </form>
  );
};
const openItem = (it: FeedItem) => { if (it.page.id === 'todo') return openSheet({ do: 'edit', id: it.id }); shut(); it.open ? it.open() : go(it.page.id, it.id); };
const Item = ({ it }: { it: FeedItem }) => {
  const t = today.value;
  return (
    <li class="line">
      {it.toggle ? <input type="checkbox" class="tick" aria-label={`Done: ${it.title}`} checked={false} onChange={it.toggle} /> : <Tile page={it.page.id} icon={it.page.icon} size={15} />}
      <button type="button" onClick={() => openItem(it)}><span>{it.title}</span><small class={it.day < t && it.mustDo ? 'late' : ''}>{relative(it.day, t)}{it.time ? ` at ${it.time}` : ''}{it.page.id !== 'todo' && `, ${it.page.title}`}</small></button>
    </li>
  );
};
const Task = ({ r }: { r: Rec<Todo> }) => (
  <li class="line" data-rec={r.id}>
    <input type="checkbox" class="tick" aria-label={`Done: ${r.data.text}`} checked={false} onChange={() => { setDone(r.id, true); toast('Done', { label: 'Undo', run: () => setDone(r.id, false) }); }} />
    <button type="button" onClick={() => openSheet({ do: 'edit', id: r.id })}><span>{r.data.text}</span>{r.data.due && <small>{relative(r.data.due, today.value)}</small>}</button>
    {r.data.at !== openArea.value && <PlaceTag id={r.data.at} />}
  </li>
);
export const AreaPanel = () => {
  const a = liveArea(openArea.value), at = route.value;
  useEffect(() => shut, [at.page]);
  if (!a) return null;
  const w = waitingIn(a.id), dated = [...w.late, ...w.today, ...w.soon], shown = new Set(dated.map(i => i.id)), rest = w.tasks.filter(r => !shown.has(r.id) && todos.get(r.id));
  return (
    <Dialog title={a.data.name} onClose={shut}>
      <div class="area-panel">
        {dated.length > 0 && <section><h3>Due and coming up</h3><ul class="lines">{dated.map(it => <Item key={`${it.page.id}:${it.id}`} it={it} />)}</ul></section>}
        {rest.length > 0 && <section><h3>{dated.length ? 'Other tasks' : 'Tasks'}</h3><ul class="lines">{rest.map(r => <Task key={r.id} r={r} />)}</ul></section>}
        {!dated.length && !rest.length && <p class="muted">Nothing is waiting here.</p>}
        <AddTask id={a.id} name={a.data.name} />
        {pagesOf(a.id).length > 0 && <div class="area-belongs"><PageLinks id={a.id} /></div>}
      </div>
      <footer><button type="button" class="btn" onClick={() => { shut(); go('areas', a.id); }}><Icon of={areaIcon(a.data.icon)} size={14} />Goals, notes and files</button></footer>
    </Dialog>
  );
};
/** One line at the top of a page that belongs to an area. The page shows its own dates, so this names only the tasks and goals. */
export const AreaLine = ({ page }: { page: string }) => {
  const a = liveArea(owners.value.get(page) ?? null);
  if (!a) return null;
  const w = waitingIn(a.id), t = today.value;
  const near = [...w.late, ...w.today, ...w.soon].filter(i => ['todo', 'goals', 'inbox'].includes(i.page.id)), first = near[0] ?? null;
  const ids = new Set([...near.map(i => i.id), ...w.tasks.map(r => r.id)]), more = ids.size - 1;
  return (
    <button type="button" class="area-line" onClick={() => { openArea.value = a.id; }} aria-label={`${a.data.name}: ${statusOf(w)}. Show its tasks`}>
      <Icon of={areaIcon(a.data.icon)} size={16} /><b>{a.data.name}</b>
      <span>{first ? <>{first.title}, <i class={isPressing({ ...w, late: [], today: [first].filter(i => i.day <= t) }) ? 'now' : ''}>{relativeIn(first.day, t)}</i></> : w.tasks[0] ? w.tasks[0].data.text : 'No tasks. Add one'}{more > 0 && ` and ${more} more`}</span>
      <Icon of="right" size={12} />
    </button>
  );
};
