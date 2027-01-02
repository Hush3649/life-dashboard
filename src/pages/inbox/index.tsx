import { useEffect, useState } from 'preact/hooks';
import { definePage, getPage } from '../../core/registry';
import { Icon } from '../../core/icons';
import { patchMany, restore, type Rec } from '../../core/store';
import { inboxReminders, setNotice, type InboxItem } from '../../core/feed';
import { addDays, fmtStamp, relative, toDay, today, type Day } from '../../core/dates';
import { clearFocus, go, route } from '../../core/nav';
import { CardName, confirmBox, Empty, openMenu, type MenuItem, PageHead, Segmented, Tile, toast } from '../../core/ui';
import { SortSection } from '../../capture/Pile';
import { addTodo } from '../todo/data';
import { homePins } from '../../pins/Pins';
import { addReminder, openSheet, reminders, setReminderDone, type Reminder } from '../../pins/data';
import { addQuick as addNote, quickNotes as notes, type QuickNote } from '../notes/data';

const liveNotes = () => notes.all.filter(r => !r.data.cleared).filter(r => !r.data.snoozedUntil || r.data.snoozedUntil <= today.value);

type Entry = { type: 'note'; rec: Rec<QuickNote>; read: boolean; since: Day; key: string; at: number } | { type: 'reminder'; item: InboxItem; read: boolean; since: Day; key: string; at: number };
const entries = (): Entry[] => [
  ...inboxReminders().map(item => ({ type: 'reminder' as const, item, read: item.read, since: item.since, key: item.key, at: 0 })),
  ...liveNotes().map(rec => ({ type: 'note' as const, rec, read: rec.data.read, since: toDay(new Date(rec.createdAt)), key: rec.id, at: rec.createdAt })),
].sort((a, b) => b.since.localeCompare(a.since) || b.at - a.at);
const unread = () => entries().filter(e => !e.read).length;

const split = (list: Entry[]) => ({ keys: list.filter(e => e.type === 'reminder').map(e => e.key), ids: list.filter(e => e.type === 'note').map(e => e.key) });
const setRead = (list: Entry[], read: boolean) => {
  const { keys, ids } = split(list);
  setNotice(keys, { read });
  ids.forEach(id => notes.patch(id, { read }));
};
const snooze = (e: Entry, days: number) => {
  const until = addDays(today.peek(), days);
  const set = (v: Day | null) => (e.type === 'note' ? notes.patch(e.key, { snoozedUntil: v }) : setNotice([e.key], { snoozedUntil: v }));
  set(until);
  toast(`Back ${relative(until, today.peek()).toLowerCase().replace(/^(mon|tues|wednes|thurs|fri|satur|sun)day$/, d => `on ${d[0].toUpperCase()}${d.slice(1)}`)}`, { label: 'Undo', run: () => set(null) });
};
const drop = (list: Entry[], label: string) => {
  const { keys, ids } = split(list);
  setNotice(keys, { dismissed: true });
  notes.remove(...ids);
  toast(`${label} deleted`, { label: 'Undo', run: () => { setNotice(keys, { dismissed: false }); restore(...ids); } });
};

/** Empties the inbox. Quick notes only leave the inbox: they stay on the Notes page. */
const clearAll = (list: Entry[]) => {
  const { keys, ids } = split(list);
  const set = (gone: boolean) => { setNotice(keys, { dismissed: gone }); patchMany(ids.map(id => ({ id, data: { cleared: gone } }))); };
  set(true);
  toast('Inbox cleared', { label: 'Undo', run: () => set(false) });
};

const Row = ({ e }: { e: Entry }) => {
  const title = e.type === 'note' ? e.rec.data.text : e.item.title;
  const open = () => {
    if (!e.read) setRead([e], true);
    if (e.type === 'note') return go('notes', e.key);
    (e.item.open ?? (() => go(e.item.page.id, e.item.recordId)))();
  };
  const toTask = () => { addTodo(title); notes.remove(e.key); toast('Moved to your to-do list'); };
  const menu: MenuItem[] = [
    e.type === 'reminder' ? { label: 'Open', icon: 'arrow-up-right', run: open } : { label: 'Edit', icon: 'pencil', run: open },
    { label: e.read ? 'Mark unread' : 'Mark read', icon: 'check', run: () => setRead([e], !e.read) },
    ...(e.type === 'note' ? [{ label: 'Turn into a task', icon: 'todo', run: toTask }] : []),
    { label: 'Snooze', icon: 'clock', children: [{ label: '1 day', run: () => snooze(e, 1) }, { label: '3 days', run: () => snooze(e, 3) }, { label: '1 week', run: () => snooze(e, 7) }] },
    { label: 'Delete', icon: 'trash', danger: true, line: true, run: () => drop([e], e.type === 'note' ? 'Note' : 'Reminder') },
  ];
  return (
    <li class={`mail ${e.read ? 'read' : ''}`} id={`rec-${e.key}`} onContextMenu={x => openMenu(x, menu, title)}>
      <Tile page={e.type === 'note' ? 'notes' : e.item.page.id} icon={e.type === 'note' ? 'note' : e.item.page.icon} />
      <button type="button" class="mail-main" onClick={open}>
        <span class="mail-title">{title}</span>
        <small>{e.type === 'note' ? `Note, ${fmtStamp(e.rec.createdAt)}` : `${e.item.page.title}${e.item.body ? `, ${e.item.body[0].toLowerCase()}${e.item.body.slice(1)}` : ''}`}</small>
      </button>
      <div class="mail-actions">
        <button type="button" class="icon-btn" aria-label={e.read ? `Mark unread: ${title}` : `Mark read: ${title}`} title={e.read ? 'Mark unread' : 'Mark read'} onClick={() => setRead([e], !e.read)}><Icon of={e.read ? 'inbox' : 'check'} size={16} /></button>
        <button type="button" class="icon-btn" aria-label={`Snooze: ${title}`} title="Snooze" onClick={x => openMenu(x, [{ label: '1 day', run: () => snooze(e, 1) }, { label: '3 days', run: () => snooze(e, 3) }, { label: '1 week', run: () => snooze(e, 7) }], 'Snooze for')}><Icon of="clock" size={16} /></button>
        {e.type === 'note' && <button type="button" class="icon-btn" aria-label={`Turn into a task: ${title}`} title="Turn into a task" onClick={toTask}><Icon of="todo" size={16} /></button>}
        <button type="button" class="icon-btn mail-more" aria-label={`More for ${title}`} onClick={x => openMenu(x, menu, title)}><Icon of="dots" size={16} /></button>
        <button type="button" class="icon-btn" aria-label={`Delete: ${title}`} title="Delete" onClick={() => drop([e], e.type === 'note' ? 'Note' : 'Reminder')}><Icon of="trash" size={16} /></button>
      </div>
    </li>
  );
};
const Page = () => {
  const [text, setText] = useState('');
  const [show, setShow] = useState<'all' | 'unread'>('all');
  const all = entries();
  // What was unread on arrival stays put when it is read, so the list does not jump under a finger.
  const [kept] = useState(() => new Set(all.filter(e => !e.read).map(e => e.key)));
  const shown = show === 'unread' ? all.filter(e => !e.read) : all;
  const fresh = shown.filter(e => !e.read || kept.has(e.key)), old = shown.filter(e => !fresh.includes(e));
  const focus = route.value.focus;
  useEffect(() => {
    if (!focus) return;
    clearFocus();
    if (reminders.get(focus)) return openSheet({ do: 'edit', id: focus });
    setTimeout(() => document.getElementById(`rec-${focus}`)?.scrollIntoView({ block: 'center' }), 30);
  }, [focus]);
  return (
    <>
      <PageHead title="Inbox">
        <button type="button" class="btn" disabled={!all.some(e => !e.read)} onClick={() => setRead(all.filter(e => !e.read), true)}><Icon of="check" size={14} />Mark all read</button>
        <button type="button" class="btn" disabled={!all.length} onClick={async () => {
          if (await confirmBox({ title: `Clear all ${all.length}?`, body: 'Your quick notes stay on the Notes page. The tasks and events behind your reminders are not touched.', yes: 'Clear all', danger: true })) clearAll(all);
        }}><Icon of="trash" size={14} />Clear all</button>
      </PageHead>
      <form class="add-bar" onSubmit={e => { e.preventDefault(); if (text.trim()) { addNote(text); setText(''); } }}>
        <input aria-label="Quick note" placeholder="Jot something down" value={text} onInput={e => setText(e.currentTarget.value)} /><button class="btn primary">Save note</button>
      </form>
      <SortSection title="Thoughts to sort" />
      <Segmented label="Show" value={show} set={setShow} options={[{ value: 'all', label: `All ${all.length}` }, { value: 'unread', label: `Unread ${all.filter(e => !e.read).length}` }]} />
      {[fresh, old].map((l, i) => l.length > 0 && <section class="mail-group" key={i} aria-label={i ? 'Read' : 'Not read yet'}>
        <h2>{i ? 'Read' : 'Not read yet'}<span>{l.length}</span></h2><ul class="mails">{l.map(e => <Row key={e.key} e={e} />)}</ul>
      </section>)}
      {!shown.length && <Empty title="You are all caught up"><p>Reminders from every page land here, next to your quick notes.</p></Empty>}
    </>
  );
};
export default definePage({
  id: 'inbox', title: 'Inbox', icon: 'inbox', group: 'today', position: 3, keywords: 'reminders notifications notes', component: Page, badge: unread,
  kinds: { 'notice-state': { label: 'Reminder', title: () => '', hidden: true }, checkin: { label: 'Check-in', title: () => '', hidden: true }, reminder: { label: 'Reminder', title: (d: Reminder) => d.text }, pin: { label: 'Pin', title: () => '', hidden: true } },
  dates: (from, to) => reminders.all.filter(r => r.data.day >= from && r.data.day <= to).map(r => ({
    id: r.id, title: r.data.text, day: r.data.day, time: r.data.time ?? undefined, done: r.data.done, mustDo: true, remind: [0], toggle: () => setReminderDone(r.id, !r.data.done), open: () => openSheet({ do: 'edit', id: r.id }),
  })),
  homeCards: homePins,
  addOnDay: { label: 'Reminder', run: (title, day) => { addReminder(title, day); } },
  quickAdd: [{ label: 'Save note', run: t => { addNote(t); } }],
  widget: () => {
    const list = entries().filter(e => !e.read).slice(0, 4);
    return (
      <section class="card"><h2><CardName>Inbox</CardName></h2>
        {list.length ? <ul class="mini">{list.map(e => <li key={e.key}><button type="button" onClick={() => (e.type === 'note' ? go('inbox', e.key) : go(e.item.page.id, e.item.recordId))}><Tile page={e.type === 'note' ? 'notes' : e.item.page.id} icon={e.type === 'note' ? 'note' : getPage(e.item.page.id)!.icon} size={16} /><span>{e.type === 'note' ? e.rec.data.text : e.item.title}</span><small>{e.type === 'note' ? '' : e.item.body}</small></button></li>)}</ul> : <p class="muted">Nothing unread.</p>}
      </section>
    );
  },
});
