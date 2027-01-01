import { useEffect, useState } from 'preact/hooks';
import { definePage } from '../../core/registry';
import { icons, Icon } from '../../core/icons';
import { patchMany, type Rec } from '../../core/store';
import { byOrder, nextOrder, reorder, shuffled } from '../../core/order';
import { addDays, relative, today } from '../../core/dates';
import { clearFocus, route } from '../../core/nav';
import { saveFile, toCsv } from '../../core/download';
import { attempt, confirmBox, Dialog, Empty, Field, openMenu, PageHead, toast, toastDeleted, Toggle, useSortable, type MenuItem } from '../../core/ui';
import { addTodo, asText, lists, mostStuck, newSubtask, openTodos, setDone, setSubtask, stuckDays, todos, type Todo, type TodoList } from './data';

const Editor = ({ rec, close }: { rec: Rec<Todo>; close: () => void }) => {
  const [d, setD] = useState<Todo>(rec.data);
  const [step, setStep] = useState('');
  const set = (x: Partial<Todo>) => setD({ ...d, ...x });
  const withStep = () => (step.trim() ? [...d.subtasks, newSubtask(step)] : d.subtasks);
  const save = (e: Event) => {
    e.preventDefault();
    if (!d.text.trim()) return;
    todos.patch(rec.id, { text: d.text.trim(), notes: d.notes, due: d.due, list: d.list, starred: d.starred, subtasks: withStep().filter(s => s.text.trim()) });
    close();
  };
  return (
    <Dialog title="Edit task" onClose={close}>
      <form onSubmit={save}>
        <Field label="Task"><input required value={d.text} onInput={e => set({ text: e.currentTarget.value })} /></Field>
        <div class="row">
          <Field label="Due"><input type="date" value={d.due ?? ''} onInput={e => set({ due: e.currentTarget.value || null })} /></Field>
          <Field label="List"><select value={d.list ?? ''} onChange={e => set({ list: e.currentTarget.value || null })}><option value="">Tasks</option>{[...lists.all].sort(byOrder).map(l => <option key={l.id} value={l.id}>{l.data.name}</option>)}</select></Field>
        </div>
        <fieldset><legend>Subtasks</legend>
          {d.subtasks.map(s => (
            <div class="step" key={s.id}>
              <input type="checkbox" aria-label={`Done: ${s.text}`} checked={s.done} onChange={e => set({ subtasks: d.subtasks.map(x => (x.id === s.id ? { ...x, done: e.currentTarget.checked } : x)) })} />
              <input aria-label="Subtask" value={s.text} onInput={e => set({ subtasks: d.subtasks.map(x => (x.id === s.id ? { ...x, text: e.currentTarget.value } : x)) })} />
              <button type="button" class="icon-btn" aria-label={`Remove ${s.text}`} onClick={() => set({ subtasks: d.subtasks.filter(x => x.id !== s.id) })}><Icon of="close" size={14} /></button>
            </div>
          ))}
          <div class="step"><Icon of="plus" size={14} />
            <input aria-label="Add a subtask" placeholder="Add a subtask" value={step} onInput={e => setStep(e.currentTarget.value)}
              onKeyDown={e => { if (e.key === 'Enter' && step.trim()) { e.preventDefault(); set({ subtasks: withStep() }); setStep(''); } }} />
          </div>
        </fieldset>
        <Field label="Notes"><textarea rows={3} value={d.notes} onInput={e => set({ notes: e.currentTarget.value })} /></Field>
        <Toggle label="Starred" on={d.starred} set={v => set({ starred: v })} />
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};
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
    { label: 'Delete', danger: true, run: () => removeTodo(r) },
  ];
};

const Row = ({ r, sortable, edit, flash }: { r: Rec<Todo>; sortable: boolean; edit: () => void; flash: boolean }) => {
  const d = r.data;
  const t = today.value;
  const left = d.subtasks.filter(s => !s.done).length;
  return (
    <li id={`rec-${r.id}`} class={`todo ${d.done ? 'done' : ''} ${flash ? 'flash' : ''}`} data-sort-id={sortable ? r.id : undefined} onContextMenu={e => openMenu(e, rowMenu(r, edit), d.text)}>
      {sortable && <span class="grip" data-grip aria-hidden="true"><Icon of="grip" size={14} /></span>}
      <input type="checkbox" class="tick" aria-label={`Done: ${d.text}`} checked={d.done} onChange={e => setDone(r.id, e.currentTarget.checked)} />
      <div class="todo-main">
        <button type="button" class="todo-text" onClick={edit}>{d.text}</button>
        {(d.due || d.subtasks.length > 0 || d.notes) && (
          <p class="meta">
            {d.due && <span class={!d.done && d.due < t ? 'late' : d.due === t ? 'now' : ''}>{relative(d.due, t)}</span>}
            {d.subtasks.length > 0 && <span>{d.subtasks.length - left} of {d.subtasks.length} steps</span>}
            {d.notes && <span class="clip">{d.notes}</span>}
          </p>
        )}
        {!d.done && left > 0 && <div class="steps">{d.subtasks.map(s => <label key={s.id}><input type="checkbox" checked={s.done} onChange={e => setSubtask(r.id, s.id, e.currentTarget.checked)} /><span>{s.text}</span></label>)}</div>}
      </div>
      <button type="button" class="icon-btn star" aria-label={`Star: ${d.text}`} aria-pressed={d.starred} onClick={() => todos.patch(r.id, { starred: !d.starred })}><Icon of={d.starred ? 'starred' : 'star'} size={16} /></button>
      <button type="button" class="icon-btn" aria-label={`More for ${d.text}`} onClick={e => openMenu(e, rowMenu(r, edit), d.text)}><Icon of="dots" size={16} /></button>
    </li>
  );
};

type Sort = 'mine' | 'due' | 'stuck';
const Page = () => {
  const [view, setView] = useState<string>('all');
  const [sort, setSort] = useState<Sort>('mine');
  const [text, setText] = useState('');
  const [due, setDue] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [listEdit, setListEdit] = useState<Rec<TodoList> | 'new' | null>(null);
  const [flash, setFlash] = useState('');
  const t = today.value;
  const shownLists = [...lists.all].sort(byOrder);
  const known = new Set(shownLists.map(l => l.id));
  const listOf = (r: Rec<Todo>) => (r.data.list && known.has(r.data.list) ? r.data.list : null);
  const inView = (r: Rec<Todo>) => view === 'all' || (view === 'starred' ? r.data.starred : view === 'main' ? listOf(r) === null : listOf(r) === view);
  const open = openTodos().filter(inView);
  const shown = sort === 'mine' ? open : [...open].sort(sort === 'due' ? (a, b) => (a.data.due ?? '9').localeCompare(b.data.due ?? '9') : (a, b) => a.data.movedAt - b.data.movedAt);
  const done = todos.all.filter(r => r.data.done && inView(r)).sort((a, b) => (b.data.doneAt ?? 0) - (a.data.doneAt ?? 0));
  const stuck = mostStuck(open, t);

  useEffect(() => { if (view !== 'all' && view !== 'starred' && view !== 'main' && !known.has(view)) setView('all'); });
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

  const ref = useSortable((id, _l, i) => {
    // Positions are worked out in the full list, so tasks hidden by the filter stay where they are.
    const all = openTodos(), rest = openTodos().filter(inView).filter(r => r.id !== id);
    const next = rest[i], prev = rest[i - 1];
    const others = all.filter(r => r.id !== id);
    patchMany(reorder(all, id, next ? others.indexOf(next) : prev ? others.indexOf(prev) + 1 : 0));
  });
  const add = (e: Event) => {
    e.preventDefault();
    if (!text.trim()) return;
    addTodo(text, { due: due || null, list: known.has(view) ? view : null, starred: view === 'starred' });
    setText('');
    setDue('');
  };
  const shuffle = () => {
    const before = open.map(r => ({ id: r.id, data: { order: r.data.order } }));
    const slots = before.map(b => b.data.order);
    patchMany(shuffled(open).map((r, i) => ({ id: r.id, data: { order: slots[i] } })));
    setSort('mine');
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
        <button class="btn primary">Add</button>
      </form>
      <div class="filters">
        <div class="chips">
          <Chip id="all" name="All" /><Chip id="starred" name="Starred" />{shownLists.length > 0 && <Chip id="main" name="Tasks" />}
          {shownLists.map(l => <Chip key={l.id} id={l.id} name={l.data.name} l={l} />)}
          <button type="button" class="chip new" onClick={() => setListEdit('new')}><Icon of="plus" size={10} />List</button>
          {current && <button type="button" class="chip new" aria-label={`Options for ${current.data.name}`} onClick={e => openMenu(e, [{ label: 'Rename', run: () => setListEdit(current) }, { label: 'Delete', danger: true, run: () => void removeList(current) }], current.data.name)}><Icon of="dots" size={12} /></button>}
        </div>
        <select aria-label="Sort by" value={sort} onChange={e => setSort(e.currentTarget.value as Sort)}><option value="mine">My order</option><option value="due">Due date</option><option value="stuck">Stuck longest</option></select>
      </div>
      {stuck && <button type="button" class="stuck" onClick={() => jump(stuck.id)}><Icon of="clock" /><span><b>{stuck.data.text}</b> has been stuck the longest: {stuckDays(stuck, t)} days.</span></button>}
      <ul class="todos" ref={ref} data-sort-list="todo">
        {shown.map(r => <Row key={r.id} r={r} sortable={sort === 'mine'} edit={() => setEditing(r.id)} flash={flash === r.id} />)}
      </ul>
      {!shown.length && <Empty title={done.length ? 'All done here' : 'Nothing to do yet'}><p>Add a task above. Right click it, or hold it on your phone, for more choices.</p></Empty>}
      {done.length > 0 && (
        <details class="done-list" open={done.some(r => r.id === flash) || undefined}><summary>Done ({done.length})</summary>
          <ul class="todos">{done.slice(0, 200).map(r => <Row key={r.id} r={r} sortable={false} edit={() => setEditing(r.id)} flash={flash === r.id} />)}</ul>
          <button type="button" class="link" onClick={() => void clearDone()}>Delete all done tasks</button>
        </details>
      )}
      {editRec && <Editor key={editRec.id} rec={editRec} close={() => setEditing(null)} />}
      {listEdit && <ListEditor rec={listEdit === 'new' ? undefined : listEdit} made={setView} close={() => setListEdit(null)} />}
    </>
  );
};

export default definePage({
  id: 'todo', title: 'To do', icon: icons.todo, group: 'plan', position: 1, keywords: 'tasks todo list jobs', component: Page,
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
      { id: 'focus', question: 'What is the one thing you want done today?', weight: 10, input: { type: 'text' as const, placeholder: 'One thing' }, save: a => { addTodo(String(a), { due: t, starred: true }); } },
    ];
  },
  quickAdd: [{ label: 'Add task', run: text => { addTodo(text); } }],
  addOnDay: { label: 'Task', run: (title, day) => { addTodo(title, { due: day }); } },
});
