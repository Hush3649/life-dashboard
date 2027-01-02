import { Fragment } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { definePage } from '../../core/registry';
import { Icon } from '../../core/icons';
import { patchMany, type Rec } from '../../core/store';
import { byOrder, nextOrder, reorder, shuffled } from '../../core/order';
import { addDays, relative, today } from '../../core/dates';
import { clearFocus, route } from '../../core/nav';
import { saveFile, toCsv } from '../../core/download';
import { attempt, confirmBox, Dialog, Empty, Field, openMenu, PageHead, toast, toastDeleted, useSortable, type MenuItem } from '../../core/ui';
import { ClipChips } from '../../pins/Pins';
import { openSheet } from '../../pins/data';
import { PlaceTag } from '../goals/places';
import { liveArea, sortedAreas } from '../areas/data';
import { areaAt, isPressing, openArea, statusOf, waitingIn } from '../areas/due';
import { areaIcon } from '../areas/icons';
import { elsewhere, type Elsewhere } from './everything';
import { TaskEditor } from './Editor';
import { TasksCard } from '../../today/TasksCard';
import { dropTop, MOST, pickTop, topFor, typeTop } from '../../today/data';
import { addTodo, asText, lists, mostStuck, openTodos, setDone, setSubtask, stuckDays, todos, type Todo, type TodoList } from './data';

const ListEditor = ({ rec, close, made }: { rec?: Rec<TodoList>; close: () => void; made?: (id: string) => void }) => {
  const [name, setName] = useState(rec?.data.name ?? '');
  const save = (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (rec) lists.patch(rec.id, { name: name.trim() });
    else made?.(lists.add({ name: name.trim(), order: nextOrder(lists.all) }).id);
    close();
  };
  return (
    <Dialog title={rec ? 'Rename list' : 'New list'} onClose={close}>
      <form onSubmit={save}><Field label="Name"><input autofocus required value={name} onInput={e => setName(e.currentTarget.value)} /></Field>
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer></form>
    </Dialog>
  );
};

const copyText = (text: string) => void attempt(async () => { await navigator.clipboard.writeText(text); toast('Copied'); });
const removeTodo = (r: Rec<Todo>) => { todos.remove(r.id); toastDeleted('Task', r.id); };
const putIn = (r: Rec<Todo>, at: string | null) => {
  const was = r.data.at ?? null;
  todos.patch(r.id, { at });
  toast(at ? `Given to ${liveArea(at)?.data.name}` : 'Taken out of its area', { label: 'Undo', run: () => todos.patch(r.id, { at: was }) });
};
const rowMenu = (r: Rec<Todo>, edit: () => void): MenuItem[] => {
  const all = openTodos();
  const to = (i: number) => patchMany(reorder(all, r.id, i));
  return [
    { label: 'Copy', run: () => copyText(asText([r])) },
    { label: 'Edit', run: edit },
    { label: r.data.done ? 'Mark not done' : 'Mark done', run: () => setDone(r.id, !r.data.done) },
    {
      label: 'Move', children: [
        ...(r.data.done ? [] : [{ label: 'To the top', run: () => to(0) }, { label: 'To the bottom', run: () => to(all.length - 1) }]),
        ...[{ id: null as string | null, name: 'Tasks' }, ...[...lists.all].sort(byOrder).map(l => ({ id: l.id as string | null, name: l.data.name }))]
          .filter(l => l.id !== r.data.list).map(l => ({ label: `To ${l.name}`, run: () => todos.patch(r.id, { list: l.id }) })),
      ],
    },
    ...(r.data.done ? [] : [r.data.top === today.value ? { label: "Take off today's three", run: () => dropTop(r.id) } : { label: "Add to today's three", off: topFor(today.value).length >= MOST, run: () => { pickTop(r.id, today.value); } }]),
    ...(sortedAreas().length ? [{ label: 'Give to an area', children: [...sortedAreas().map(a => ({ label: a.data.name, icon: areaIcon(a.data.icon), off: r.data.at === a.id, run: () => putIn(r, a.id) })), ...(r.data.at ? [{ label: 'No area', line: true, run: () => putIn(r, null) }] : [])] }] : []),
    { label: 'Put on a goal or area', run: () => openSheet({ do: 'move', id: r.id }) },
    { label: 'Delete', danger: true, run: () => removeTodo(r) },
  ];
};

const Row = ({ r, sortable, edit, flash, under }: { /** The area whose heading it is under, which then goes without saying. */ under?: string; r: Rec<Todo>; sortable: boolean; edit: () => void; flash: boolean }) => {
  const d = r.data;
  const t = today.value;
  const left = d.subtasks.filter(s => !s.done).length;
  return (
    <li id={`rec-${r.id}`} class={`todo ${d.done ? 'done' : ''} ${flash ? 'flash' : ''}`} data-sort-id={sortable ? r.id : undefined} onContextMenu={e => openMenu(e, rowMenu(r, edit), d.text)}>
      {sortable && <span class="grip" data-grip aria-hidden="true"><Icon of="grip" size={14} /></span>}
      <input type="checkbox" class="tick" aria-label={`Done: ${d.text}`} checked={d.done} onChange={e => setDone(r.id, e.currentTarget.checked)} />
      <div class="todo-main">
        <button type="button" class="todo-text" onClick={edit}>{d.text}</button>
        <div class="meta">
            {d.due && <span class={!d.done && d.due < t ? 'late' : d.due === t ? 'now' : ''}>{relative(d.due, t)}</span>}
            {d.subtasks.length > 0 && <span>{d.subtasks.length - left} of {d.subtasks.length} steps</span>}
            {d.at !== under && <PlaceTag id={d.at} />}
            {d.notes && <span class="clip">{d.notes}</span>}
            <ClipChips id={r.id} />
        </div>
        {!d.done && left > 0 && <div class="steps">{d.subtasks.map(s => <label key={s.id}><input type="checkbox" checked={s.done} onChange={e => setSubtask(r.id, s.id, e.currentTarget.checked)} /><span>{s.text}</span></label>)}</div>}
      </div>
      <button type="button" class="icon-btn star" aria-label={`Star: ${d.text}`} aria-pressed={d.starred} onClick={() => todos.patch(r.id, { starred: !d.starred })}><Icon of={d.starred ? 'starred' : 'star'} size={16} /></button>
      <button type="button" class="icon-btn" aria-label={`More for ${d.text}`} onClick={e => openMenu(e, rowMenu(r, edit), d.text)}><Icon of="dots" size={16} /></button>
    </li>
  );
};

/** Something kept on another page, shown as a row of its own. */
const Other = ({ x }: { x: Elsewhere }) => {
  const t = today.value;
  return (
    <li class="todo other" data-rec={x.id}>
      <input type="checkbox" class="tick" aria-label={`Done: ${x.text}`} checked={false} onChange={e => { e.currentTarget.checked = false; x.tick(); }} />
      <div class="todo-main"><button type="button" class="todo-text" onClick={x.open}>{x.text}</button>
        <div class="meta">{x.day && <span class={x.day < t ? 'late' : x.day === t ? 'now' : ''}>{relative(x.day, t)}{x.time && ` at ${x.time}`}</span>}<span class="other-from">{x.from}</span></div></div>
    </li>
  );
};

type Sort = 'area' | 'mine' | 'due' | 'stuck';
const Page = () => {
  const [view, setView] = useState<string>('all');
  const [sort, setSort] = useState<Sort>('area');
  const [text, setText] = useState('');
  const [due, setDue] = useState('');
  const [area, setArea] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [listEdit, setListEdit] = useState<Rec<TodoList> | 'new' | null>(null);
  const [flash, setFlash] = useState('');
  const t = today.value;
  const shownLists = [...lists.all].sort(byOrder);
  const known = new Set(shownLists.map(l => l.id));
  const listOf = (r: Rec<Todo>) => (r.data.list && known.has(r.data.list) ? r.data.list : null);
  const inView = (r: Rec<Todo>) => view === 'all' || view === 'everything' || (view === 'starred' ? r.data.starred : view === 'main' ? listOf(r) === null : listOf(r) === view);
  const open = openTodos().filter(inView);
  const shown = sort === 'mine' || sort === 'area' ? open : [...open].sort(sort === 'due' ? (a, b) => (a.data.due ?? '9').localeCompare(b.data.due ?? '9') : (a, b) => a.data.movedAt - b.data.movedAt);
  const done = todos.all.filter(r => r.data.done && inView(r)).sort((a, b) => (b.data.doneAt ?? 0) - (a.data.doneAt ?? 0));
  const stuck = mostStuck(open, t);

  useEffect(() => { if (view !== 'all' && view !== 'everything' && view !== 'starred' && view !== 'main' && !known.has(view)) setView('all'); });
  const focus = route.value.focus;
  const jump = (id: string) => {
    setFlash(id);
    setTimeout(() => document.getElementById(`rec-${id}`)?.scrollIntoView({ block: 'center' }), 30);
    setTimeout(() => setFlash(''), 1800);
  };
  useEffect(() => {
    if (!focus) return;
    clearFocus();
    if (!todos.get(focus)) return;
    setView('all');
    jump(focus);
  }, [focus]);

  const all = sortedAreas(), grouped = sort === 'area' && all.length > 0;
  const others = view === 'everything' ? elsewhere() : [];
  const groups: { id: string; tasks: Rec<Todo>[]; others: Elsewhere[] }[] = !grouped ? [] : [...all.map(a => a.id), ''].map(id => ({ id, tasks: open.filter(r => (areaAt(r.data.at) ?? '') === id), others: others.filter(x => (x.area ?? '') === id) }));
  const place = all.some(a => a.id === area) ? area : '';

  const ref = useSortable((id, l, i) => {
    const to = l === 'todo' ? null : l.slice(5), moved = todos.get(id);
    if (to !== null && moved && (areaAt(moved.data.at) ?? '') !== to) putIn(moved, to || null);
    // Positions are worked out in the full list, so tasks hidden by the filter stay where they are.
    const all = openTodos(), rest = all.filter(inView).filter(r => r.id !== id && (to === null || (areaAt(r.data.at) ?? '') === to));
    const next = rest[i], prev = rest[i - 1];
    const others = all.filter(r => r.id !== id);
    patchMany(reorder(all, id, next ? others.indexOf(next) : prev ? others.indexOf(prev) + 1 : 0));
  });
  const add = (e: Event) => {
    e.preventDefault();
    if (!text.trim()) return;
    addTodo(text, { due: due || null, list: known.has(view) ? view : null, starred: view === 'starred', at: place || null });
    setText('');
    setDue('');
  };
  const shuffle = () => {
    const before = open.map(r => ({ id: r.id, data: { order: r.data.order } }));
    const slots = before.map(b => b.data.order);
    patchMany(shuffled(open).map((r, i) => ({ id: r.id, data: { order: slots[i] } })));
    if (!grouped) setSort('mine');
    toast('Shuffled', { label: 'Undo', run: () => patchMany(before) });
  };
  const exportAs = (kind: 'csv' | 'txt') => attempt(async () => {
    const all = [...open, ...done];
    if (kind === 'txt') return saveFile(`todo-${t}.txt`, asText(all));
    return saveFile(`todo-${t}.csv`, toCsv([['Task', 'Done', 'Due', 'Starred', 'List', 'Subtasks', 'Notes', 'Added'], ...all.map(r => [
      r.data.text, r.data.done ? 'Yes' : 'No', r.data.due, r.data.starred ? 'Yes' : 'No', shownLists.find(l => l.id === r.data.list)?.data.name ?? 'Tasks',
      r.data.subtasks.map(s => `${s.done ? '[x]' : '[ ]'} ${s.text}`).join('; '), r.data.notes, new Date(r.createdAt).toISOString().slice(0, 10)])]), 'text/csv');
  });
  const clearDone = async () => {
    const ids = done.map(r => r.id);
    if (await confirmBox({ title: `Delete ${ids.length} done ${ids.length === 1 ? 'task' : 'tasks'}?`, body: 'They stay in recently deleted for 30 days.', yes: 'Delete', danger: true })) { todos.remove(...ids); toastDeleted('Done tasks', ...ids); }
  };
  const removeList = async (l: Rec<TodoList>) => {
    if (await confirmBox({ title: `Delete the list ${l.data.name}?`, body: 'Its tasks move to Tasks. Restoring the list puts them back.', yes: 'Delete list', danger: true })) { lists.remove(l.id); toastDeleted('List', l.id); }
  };
  const Chip = ({ id, name, l }: { id: string; name: string; l?: Rec<TodoList> }) => (
    <button type="button" class="chip" aria-pressed={view === id} onClick={() => setView(id)}
      onContextMenu={l && (e => openMenu(e, [{ label: 'Rename', run: () => setListEdit(l) }, { label: 'Delete', danger: true, run: () => void removeList(l) }], name))}>{name}</button>
  );
  const current = shownLists.find(l => l.id === view);
  const editRec = editing ? todos.get(editing) : undefined;
  return (
    <>
      <PageHead title="To do">
        <button type="button" class="btn" disabled={open.length < 2} onClick={shuffle}><Icon of="shuffle" size={14} />Shuffle</button>
        <button type="button" class="btn" disabled={!open.length && !done.length} onClick={e => openMenu(e, [
          { label: 'Spreadsheet (CSV)', run: () => void exportAs('csv') }, { label: 'Text file', run: () => void exportAs('txt') }, { label: 'Copy as text', run: () => copyText(asText([...open, ...done])) },
        ], 'Export this view')}><Icon of="save" size={14} />Export</button>
      </PageHead>
      <form class="add-bar" onSubmit={add}>
        <input aria-label="New task" placeholder="What needs doing?" value={text} onInput={e => setText(e.currentTarget.value)} />
        <input type="date" aria-label="Due date" value={due} onInput={e => setDue(e.currentTarget.value)} />
        {all.length > 0 && <select aria-label="Life area" value={place} onChange={e => setArea(e.currentTarget.value)}><option value="">No area</option>{all.map(a => <option key={a.id} value={a.id}>{a.data.name}</option>)}</select>}
        <button class="btn primary">Add</button>
      </form>
      <div class="filters">
        <div class="chips">
          <Chip id="all" name="All tasks" /><Chip id="everything" name="Everything" /><Chip id="starred" name="Starred" />{shownLists.length > 0 && <Chip id="main" name="Tasks" />}
          {shownLists.map(l => <Chip key={l.id} id={l.id} name={l.data.name} l={l} />)}
          <button type="button" class="chip new" onClick={() => setListEdit('new')}><Icon of="plus" size={10} />List</button>
          {current && <button type="button" class="chip new" aria-label={`Options for ${current.data.name}`} onClick={e => openMenu(e, [{ label: 'Rename', run: () => setListEdit(current) }, { label: 'Delete', danger: true, run: () => void removeList(current) }], current.data.name)}><Icon of="dots" size={12} /></button>}
        </div>
        <select aria-label="Sort by" value={sort === 'area' && !grouped ? 'mine' : sort} onChange={e => setSort(e.currentTarget.value as Sort)}>{all.length > 0 && <option value="area">Life area</option>}<option value="mine">My order</option><option value="due">Due date</option><option value="stuck">Stuck longest</option></select>
      </div>
      {stuck && <button type="button" class="stuck" onClick={() => jump(stuck.id)}><Icon of="clock" /><span><b>{stuck.data.text}</b> has been stuck the longest: {stuckDays(stuck, t)} days.</span></button>}
      {view === 'everything' && <p class="muted">Your tasks, with the next milestone of each goal, reminders, home jobs due within two weeks, and lines not ticked in your notes from the last month.</p>}
      <div class="todo-groups" ref={ref}>
        {grouped ? groups.map(g => {
          const a = liveArea(g.id), n = g.tasks.length + g.others.length, w = a && waitingIn(a.id);
          // An empty area still shows, as somewhere to drop a task, unless a filter is on.
          if (!n && (!a || (view !== 'all' && view !== 'everything') || !shown.length)) return null;
          return (
            <section key={g.id} class={`todo-group ${n ? '' : 'bare'}`} aria-label={a?.data.name ?? 'No area'}>
              <h2>{a && w ? <button type="button" onClick={() => { openArea.value = a.id; }}><Icon of={areaIcon(a.data.icon)} size={18} />{a.data.name}<small class={isPressing(w) ? 'now' : ''}>{statusOf(w)}</small></button> : <>No area<small>Drag one onto an area, or right click it</small></>}</h2>
              <ul class="todos" data-sort-list={`area:${g.id}`}>{g.tasks.map(r => <Row key={r.id} r={r} under={g.id} sortable edit={() => setEditing(r.id)} flash={flash === r.id} />)}</ul>
              {g.others.length > 0 && <ul class="todos">{g.others.map(x => <Other key={x.key} x={x} />)}</ul>}
            </section>
          );
        }) : <ul class="todos" data-sort-list="todo">
          {sort === 'due' && others.length > 0
            ? [...shown.map(r => ({ day: r.data.due, r, x: null as Elsewhere | null })), ...others.map(x => ({ day: x.day, r: null, x }))].sort((a, b) => (a.day ?? '9').localeCompare(b.day ?? '9')).map(i => i.r ? <Row key={i.r.id} r={i.r} sortable={false} edit={() => setEditing(i.r!.id)} flash={flash === i.r.id} /> : <Other key={i.x!.key} x={i.x!} />)
            : <Fragment>{shown.map(r => <Row key={r.id} r={r} sortable={sort === 'mine' || sort === 'area'} edit={() => setEditing(r.id)} flash={flash === r.id} />)}{others.map(x => <Other key={x.key} x={x} />)}</Fragment>}
        </ul>}
      </div>
      {!shown.length && !others.length && <Empty title={done.length ? 'All done here' : 'Nothing to do yet'}><p>Add a task above. Right click it, or hold it on your phone, for more choices.</p></Empty>}
      {done.length > 0 && (
        <details class="done-list" open={done.some(r => r.id === flash) || undefined}><summary>Done ({done.length})</summary>
          <ul class="todos">{done.slice(0, 200).map(r => <Row key={r.id} r={r} sortable={false} edit={() => setEditing(r.id)} flash={flash === r.id} />)}</ul>
          <button type="button" class="link" onClick={() => void clearDone()}>Delete all done tasks</button>
        </details>
      )}
      {editRec && <TaskEditor key={editRec.id} rec={editRec} close={() => setEditing(null)} />}
      {listEdit && <ListEditor rec={listEdit === 'new' ? undefined : listEdit} made={setView} close={() => setListEdit(null)} />}
    </>
  );
};

export default definePage({
  id: 'todo', title: 'To do', icon: 'todo', group: 'today', position: 1, keywords: 'tasks todo list jobs', component: Page, widget: TasksCard,
  kinds: {
    todo: { label: 'Task', title: (d: Todo) => d.text, text: (d: Todo) => `${d.notes} ${d.subtasks.map(s => s.text).join(' ')}` },
    'todo-list': { label: 'Task list', title: (d: TodoList) => d.name },
  },
  badge: () => openTodos().filter(r => r.data.due && r.data.due <= today.value).length,
  dates: (from, to) => todos.all.filter(r => r.data.due && r.data.due >= from && r.data.due <= to).map(r => ({
    id: r.id, title: r.data.text, day: r.data.due!, note: r.data.notes, done: r.data.done, mustDo: true, remind: [0, 1], toggle: () => setDone(r.id, !r.data.done),
  })),
  checkins: () => {
    const t = today.value;
    const open = openTodos();
    const due = open.filter(r => r.data.due && r.data.due <= t).sort((a, b) => a.data.due!.localeCompare(b.data.due!))[0];
    const stuck = mostStuck(open, t);
    return [
      ...(due ? [{
        id: `due:${due.id}`, question: `Did you finish "${due.data.text}"?`, weight: 20,
        input: { type: 'choice' as const, options: [{ label: 'Yes, done', value: 'done' }, { label: 'Move to tomorrow', value: 'later' }, { label: 'Still on it', value: 'no' }] },
        save: (a: string | number) => { if (a === 'done') setDone(due.id, true); if (a === 'later') todos.patch(due.id, { due: addDays(t, 1) }); },
      }] : []),
      ...(stuck && stuck.id !== due?.id && stuckDays(stuck, t) >= 7 ? [{
        id: `stuck:${stuck.id}`, question: `"${stuck.data.text}" has not moved for ${stuckDays(stuck, t)} days. What now?`, weight: 5,
        input: { type: 'choice' as const, options: [{ label: 'Do it today', value: 'today' }, { label: 'Keep it', value: 'keep' }, { label: 'Let it go', value: 'drop' }] },
        save: (a: string | number) => {
          if (a === 'today') todos.patch(stuck.id, { due: t, starred: true });
          if (a === 'keep') todos.patch(stuck.id, { movedAt: Date.now() });
          if (a === 'drop') removeTodo(stuck);
        },
      }] : []),
      // Answering it picks the first of today's three, so there is nothing to ask once one is there.
      ...(topFor(t).length ? [] : [{ id: 'focus', question: 'What is the one thing you want done today?', weight: 10, input: { type: 'text' as const, placeholder: 'One thing' }, save: (a: string | number) => { typeTop(String(a), t); } }]),
    ];
  },
  quickAdd: [{ label: 'Add task', run: text => { addTodo(text); } }],
  addOnDay: { label: 'Task', run: (title, day) => { addTodo(title, { due: day }); } },
});
