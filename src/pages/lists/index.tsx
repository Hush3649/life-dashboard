import { useEffect, useState } from 'preact/hooks';
import { definePage } from '../../core/registry';
import { Icon } from '../../core/icons';
import { getRec, patchMany, restore, type Rec } from '../../core/store';
import { byOrder, nextOrder, reorder, shuffled } from '../../core/order';
import { clearFocus, go, route } from '../../core/nav';
import { saveFile } from '../../core/download';
import { attempt, Dialog, Empty, Field, openMenu, PageHead, Segmented, toast, toastDeleted, useSortable, type MenuItem } from '../../core/ui';
import { addTodo } from '../todo/data';
import { addItems, addList, asText, copyList, items, itemsIn, lists, setDone, splitLines, sweep, untickAll, type Item, type List, type ListStyle } from './data';
import { addMedia, media, SHELVES, type Media, type Shelf } from './shelves/data';
import { findMedia } from './shelves/find';
import { shelfCards, shelfName, ShelfView } from './shelves/Shelf';
import './lists.css';

const ICON = 'list';

const copyText = (text: string) => void attempt(async () => { await navigator.clipboard.writeText(text); toast('Copied'); });
const sorted = () => [...lists.all].sort(byOrder);

const ListEditor = ({ rec, close, made }: { rec?: Rec<List>; close: () => void; made: (id: string) => void }) => {
  const [name, setName] = useState(rec?.data.name ?? '');
  const [style, setStyle] = useState<ListStyle>(rec?.data.style ?? 'ticks');
  const [text, setText] = useState('');
  const save = (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (rec) lists.patch(rec.id, { name: name.trim(), style });
    else {
      const l = addList(name, style);
      addItems(l.id, splitLines(text));
      made(l.id);
    }
    close();
  };
  return (
    <Dialog title={rec ? 'Edit list' : 'New list'} onClose={close}>
      <form onSubmit={save}>
        <Field label="Name"><input autofocus required value={name} placeholder="Films to watch, packing, gift ideas" onInput={e => setName(e.currentTarget.value)} /></Field>
        <Segmented<ListStyle> label="Style" value={style} set={setStyle} options={[{ value: 'ticks', label: 'Tick boxes' }, { value: 'bullets', label: 'Bullets' }, { value: 'numbers', label: 'Numbered' }]} />
        {!rec && <Field label="Items (optional)" hint="One on each line. You can paste a list."><textarea rows={4} value={text} onInput={e => setText(e.currentTarget.value)} /></Field>}
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">{rec ? 'Save' : 'Make list'}</button></footer>
      </form>
    </Dialog>
  );
};
const ItemEditor = ({ rec, close }: { rec: Rec<Item>; close: () => void }) => {
  const [text, setText] = useState(rec.data.text);
  const [note, setNote] = useState(rec.data.note);
  return (
    <Dialog title="Edit item" onClose={close}>
      <form onSubmit={e => { e.preventDefault(); if (text.trim()) { items.patch(rec.id, { text: text.trim(), note: note.trim() }); close(); } }}>
        <Field label="Item"><input required value={text} onInput={e => setText(e.currentTarget.value)} /></Field>
        <Field label="Note"><textarea rows={3} value={note} onInput={e => setNote(e.currentTarget.value)} /></Field>
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};

const Detail = ({ l, flash, edit, back, open }: { l: Rec<List>; flash: string; edit: () => void; back: () => void; open: (id: string) => void }) => {
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const all = itemsIn(l.id);
  const ticks = l.data.style === 'ticks';
  const todo = ticks ? all.filter(r => !r.data.done) : all;
  const done = ticks ? all.filter(r => r.data.done) : [];
  const ref = useSortable((id, _l, i) => {
    const full = itemsIn(l.id), others = full.filter(r => r.id !== id), rest = todo.filter(r => r.id !== id);
    const next = rest[i], prev = rest[i - 1];
    patchMany(reorder(full, id, next ? others.indexOf(next) : prev ? others.indexOf(prev) + 1 : 0));
  });
  const removeItem = (r: Rec<Item>) => { items.remove(r.id); toastDeleted('Item', r.id); };
  const menu = (r: Rec<Item>): MenuItem[] => [
    { label: 'Copy', run: () => copyText(r.data.text) },
    { label: 'Edit', run: () => setEditing(r.id) },
    ...(ticks ? [{ label: r.data.done ? 'Untick' : 'Tick off', run: () => setDone(r, !r.data.done) }] : []),
    { label: 'Move', off: lists.all.length < 2 && all.length < 2, children: [
      { label: 'To the top', run: () => patchMany(reorder(itemsIn(l.id), r.id, 0)) },
      ...sorted().filter(x => x.id !== l.id).map(x => ({ label: `To ${x.data.name}`, run: () => items.patch(r.id, { list: x.id, order: nextOrder(itemsIn(x.id)) }) })),
    ] },
    { label: 'Add to my to-do list', run: () => { addTodo(r.data.text, { notes: r.data.note }); toast('Added to your to-do list'); } },
    { label: 'Delete', danger: true, run: () => removeItem(r) },
  ];
  const listMenu: MenuItem[] = [
    { label: 'Name and style', run: edit },
    { label: 'Duplicate', run: () => open(copyList(l).id) },
    { label: 'Shuffle', off: todo.length < 2, run: () => {
      const before = todo.map(r => ({ id: r.id, data: { order: r.data.order } }));
      patchMany(shuffled(todo).map((r, i) => ({ id: r.id, data: { order: before[i].data.order } })));
      toast('Shuffled', { label: 'Undo', run: () => patchMany(before) });
    } },
    { label: 'Untick everything', off: !done.length, run: () => { const ids = done.map(r => r.id); untickAll(l.id); toast('All unticked', { label: 'Undo', run: () => patchMany(ids.map(id => ({ id, data: { done: true } }))) }); } },
    { label: 'Copy as text', run: () => copyText(asText(l)) },
    { label: 'Save as a file', run: () => void attempt(() => saveFile(`${l.data.name.replace(/[\\/:*?"<>|]/g, '-')}.txt`, asText(l))) },
    { label: 'Delete list', danger: true, run: () => { lists.remove(l.id); toastDeleted('List', l.id); back(); } },
  ];
  const add = (t: string) => { addItems(l.id, splitLines(t)); setText(''); };
  const row = (r: Rec<Item>, sortable: boolean, n: number) => (
    <li key={r.id} id={`rec-${r.id}`} class={`todo ${ticks && r.data.done ? 'done' : ''} ${flash === r.id ? 'flash' : ''}`} data-sort-id={sortable ? r.id : undefined} onContextMenu={e => openMenu(e, menu(r), r.data.text)}>
      {sortable && <span class="grip" data-grip aria-hidden="true"><Icon of="grip" size={14} /></span>}
      {ticks ? <input type="checkbox" class="tick" aria-label={`Done: ${r.data.text}`} checked={r.data.done} onChange={e => setDone(r, e.currentTarget.checked)} /> : <span class="mark">{l.data.style === 'numbers' ? `${n}.` : '■'}</span>}
      <div class="todo-main"><button type="button" class="todo-text" onClick={() => setEditing(r.id)}>{r.data.text}</button>{r.data.note && <p class="meta"><span class="clip">{r.data.note}</span></p>}</div>
      <button type="button" class="icon-btn" aria-label={`More for ${r.data.text}`} onClick={e => openMenu(e, menu(r), r.data.text)}><Icon of="dots" size={16} /></button>
    </li>
  );
  const rec = editing ? items.get(editing) : undefined;
  return (
    <section class="list-detail">
      <header>
        <button type="button" class="icon-btn list-back" aria-label="All lists" onClick={back}><Icon of="left" /></button>
        <h2>{l.data.name}</h2>
        {ticks && all.length > 0 && <small>{done.length} of {all.length}</small>}
        <button type="button" class="icon-btn star" aria-label="Show on the home page" title="Show on the home page" aria-pressed={l.data.starred} onClick={() => lists.patch(l.id, { starred: !l.data.starred })}><Icon of={l.data.starred ? 'starred' : 'star'} size={16} /></button>
        <button type="button" class="icon-btn" aria-label={`More for the list ${l.data.name}`} onClick={e => openMenu(e, listMenu, l.data.name)}><Icon of="dots" size={16} /></button>
      </header>
      <form class="add-bar" onSubmit={e => { e.preventDefault(); add(text); }}>
        <input aria-label="New item" placeholder="Add an item, or paste several lines" value={text} onInput={e => setText(e.currentTarget.value)}
          onPaste={e => { const t = e.clipboardData?.getData('text') ?? ''; if (t.trim().includes('\n') && !text) { e.preventDefault(); add(t); toast(`Added ${splitLines(t).length} items`); } }} />
        <button class="btn primary">Add</button>
      </form>
      <ul class="todos" ref={ref} data-sort-list="items">{todo.map((r, i) => row(r, true, i + 1))}</ul>
      {!all.length && <Empty title="Nothing on this list yet" />}
      {ticks && all.length > 0 && !todo.length && <p class="notice">Everything is ticked off.</p>}
      {done.length > 0 && (
        <details class="done-list" open><summary>Ticked off ({done.length})</summary>
          <ul class="todos">{done.map(r => row(r, false, 0))}</ul>
          <button type="button" class="link" onClick={() => { const ids = done.map(r => r.id); items.remove(...ids); toastDeleted('Ticked items', ...ids); }}>Clear ticked items</button>
        </details>
      )}
      {rec && <ItemEditor key={rec.id} rec={rec} close={() => setEditing(null)} />}
    </section>
  );
};

const phone = () => innerWidth <= 720;
const Plain = ({ focus }: { focus: string | null }) => {
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState<string | 'new' | null>(null);
  const [flash, setFlash] = useState('');
  const all = sorted();
  const l = all.find(x => x.id === open);
  const shown = l ?? (phone() ? undefined : all[0]);
  // On a phone the list covers the page, so the back button should return to all lists.
  const show = (id: string) => {
    if (phone() && !history.state?.list) history.pushState({ list: true }, '', '#lists');
    setOpen(id);
  };
  const back = () => { if (history.state?.list) history.back(); else setOpen(null); };
  useEffect(() => {
    sweep();
    const pop = () => { if (!history.state?.list) setOpen(null); };
    addEventListener('popstate', pop);
    return () => removeEventListener('popstate', pop);
  }, []);
  useEffect(() => {
    if (!focus) return;
    if (lists.get(focus)) return show(focus);
    const item = items.get(focus);
    if (!item) return;
    if (!lists.get(item.data.list)) {
      const gone = getRec(item.data.list);
      if (gone && !gone.purged) toast(`That is on "${gone.data.name}", which you deleted`, { label: 'Restore', run: () => { restore(gone.id); show(gone.id); } });
      return;
    }
    show(item.data.list);
    setFlash(focus);
    setTimeout(() => document.getElementById(`rec-${focus}`)?.scrollIntoView({ block: 'center' }), 30);
    setTimeout(() => setFlash(''), 1800);
  }, [focus]);
  const ref = useSortable((id, _l, i) => patchMany(reorder(sorted(), id, i)));
  const indexMenu = (x: Rec<List>): MenuItem[] => [
    { label: 'Name and style', run: () => setEdit(x.id) },
    { label: x.data.starred ? 'Take off the home page' : 'Show on the home page', run: () => lists.patch(x.id, { starred: !x.data.starred }) },
    { label: 'Duplicate', run: () => show(copyList(x).id) },
    { label: 'Delete list', danger: true, run: () => { lists.remove(x.id); toastDeleted('List', x.id); } },
  ];
  const counts = new Map<string, [number, number]>();
  for (const r of items.all) { const c = counts.get(r.data.list) ?? [0, 0]; counts.set(r.data.list, [c[0] + 1, c[1] + +r.data.done]); }
  return (
    <>
      <div class="buttons"><button type="button" class="btn primary" onClick={() => setEdit('new')}><Icon of="plus" size={14} />New list</button></div>
      <div class={`list-split ${l ? 'open' : ''}`}>
        <ul class="list-index" ref={ref} data-sort-list="lists">{all.map(x => {
          const [n, d] = counts.get(x.id) ?? [0, 0];
          return (
            <li key={x.id} data-rec={x.id} data-sort-id={x.id} class={x.id === shown?.id ? 'on' : ''} onContextMenu={e => openMenu(e, indexMenu(x), x.data.name)}>
              <span class="grip" data-grip aria-hidden="true"><Icon of="grip" size={14} /></span>
              <button type="button" aria-current={x.id === shown?.id || undefined} onClick={() => show(x.id)}>
                <span><b>{x.data.name}</b><small>{x.data.style === 'ticks' && n ? `${d} of ${n}` : n === 1 ? '1 item' : `${n} items`}</small></span>
                {x.data.style === 'ticks' && n > 0 && <span class="list-bar"><i style={{ width: `${(d / n) * 100}%` }} /></span>}
              </button>
            </li>
          );
        })}</ul>
        {shown && <Detail key={shown.id} l={shown} flash={flash} edit={() => setEdit(shown.id)} back={back} open={show} />}
      </div>
      {!all.length && <Empty title="Make your first list"><p>Films to watch, things to pack, gift ideas. Paste several lines at once and each becomes an item.</p></Empty>}
      {edit && <ListEditor rec={edit === 'new' ? undefined : lists.get(edit)} made={show} close={() => setEdit(null)} />}
    </>
  );
};

type Tab = 'lists' | Shelf;
/** Coming back to the page opens the shelf that was open last. */
let lastTab: Tab = 'lists';
const Page = () => {
  const [tab, setTab] = useState(lastTab);
  lastTab = tab;
  // What search or another page asked for. Counted, so asking for the same thing twice opens it twice.
  const [asked, setAsked] = useState<{ id: string | null; n: number }>({ id: null, n: 0 });
  const focus = route.value.focus;
  useEffect(() => {
    if (!focus) return;
    clearFocus();
    const shelf = SHELVES.find(t => focus === `shelf:${t}`);
    const m = media.get(focus);
    setTab(shelf ?? m?.data.type ?? 'lists');
    setAsked(a => ({ id: shelf ? null : focus, n: a.n + 1 }));
  }, [focus]);
  const pick = (t: Tab) => { setTab(t); setAsked(a => ({ id: null, n: a.n })); };
  return (
    <>
      <PageHead title="Lists" />
      <Segmented<Tab> label="Kind of list" value={tab} set={pick} options={[{ value: 'lists', label: 'Lists' }, ...SHELVES.map(t => ({ value: t, label: shelfName(t) }))]} />
      {tab === 'lists' ? <Plain key={`lists${asked.n}`} focus={asked.id} /> : <ShelfView key={`${tab}${asked.n}`} type={tab} focus={asked.id} />}
    </>
  );
};

/** From search: saved at once, then the cover is looked up. */
const addQuick = (type: Shelf, text: string) => {
  const r = addMedia(type, { title: text, status: 'want' });
  if (r.isNew) void findMedia(type, text).then(([f]) => { if (f && media.get(r.id)?.data.title === text.trim()) media.patch(r.id, { title: f.title, by: f.by, year: f.year, cover: f.cover, ref: f.ref }); }).catch(() => {});
};

export default definePage({
  id: 'lists', title: 'Lists', icon: ICON, group: 'mind', position: 2, keywords: 'checklist packing ideas collections books films movies tv music albums vinyl cd dvd blu-ray vhs reading watchlist shelf', component: Page,
  kinds: {
    list: { label: 'List', title: (d: List) => d.name },
    // Items outlive a deleted list so that restoring it is complete. Until then they say where they are.
    'list-item': { label: 'List item', title: (d: Item) => (lists.get(d.list) ? d.text : `${d.text} (on a deleted list)`), text: (d: Item) => d.note },
    media: { label: 'Collection', title: (d: Media) => d.title, text: (d: Media) => `${d.by} ${d.year ?? ''} ${d.formats.join(' ')} ${d.notes}` },
    'media-shelf': { label: 'Shelf', title: () => '', hidden: true },
  },
  quickAdd: [{ label: 'New list', run: t => { addList(t); } }, { label: 'Add film to watch', run: t => addQuick('film', t) }, { label: 'Add book to read', run: t => addQuick('book', t) }],
  homeCards: shelfCards,
  widget: () => {
    const starred = sorted().filter(l => l.data.starred);
    return starred.length ? <>{starred.map(l => {
      const next = itemsIn(l.id).filter(r => l.data.style !== 'ticks' || !r.data.done);
      return (
        <section class="card" key={l.id}><h2>{l.data.name}</h2>
          {next.length ? <ul class="lines">{next.slice(0, 5).map(r => <li class="line" key={r.id}>{l.data.style === 'ticks' && <input type="checkbox" aria-label={`Done: ${r.data.text}`} checked={false} onChange={() => setDone(r, true)} />}<button type="button" onClick={() => go('lists', r.id)}><span>{r.data.text}</span></button></li>)}</ul> : <p class="muted">Nothing left on this list.</p>}
          <button type="button" class="link" onClick={() => go('lists', l.id)}>{next.length > 5 ? `${next.length - 5} more` : 'Open list'}</button>
        </section>
      );
    })}</> : null;
  },
});
