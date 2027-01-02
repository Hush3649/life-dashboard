/** Pinned cards: the strip at the top of a page, the cards on Home, and what hangs on a task or milestone. */
import { useState } from 'preact/hooks';
import type { ComponentType } from 'preact';
import { getPage, kindInfo, titleOf, type HomeCard } from '../core/registry';
import { getRec, remove, type Rec } from '../core/store';
import { relative, today } from '../core/dates';
import { go, route } from '../core/nav';
import { DaysLeft } from '../core/DaysLeft';
import { Icon } from '../core/icons';
import { menuExtras, openMenu, toast, toastDeleted, type MenuItem } from '../core/ui';
import { quickNotes, writeQuick, type QuickNote } from '../pages/notes/data';
import { useAutosave } from '../pages/notes/parts';
import { addItems, items, itemsIn, setDone as tickItem, type List } from '../pages/lists/data';
import { setDone, setSubtask, type Todo } from '../pages/todo/data';
import { goals, part, placeName, placeOf, progress, setGoalDone, setMilestoneDone, tasksAt, type Milestone } from '../pages/goals/data';
import { snippet } from '../pages/notes/data';
import { notesAboutRecs } from '../pages/notes/tags';
import { clipsOn, IMPORTANT, isPinned, openSheet, pinnedTo, reminders, setPin, setReminderDone, SCREEN, sheets, type ClipType, type Reminder } from './data';
import { hexOf, PAPERS, paperClass, tintNameOf } from './paper';
import './pins.css';

const OURS = ['quick-note', 'list', 'reminder'];
const ICON: Record<string, string> = { 'quick-note': 'sticky', list: 'list', reminder: 'bell', todo: 'todo', milestone: 'flag', goal: 'target' };
export const CLIPS: { type: ClipType; label: string; icon: string }[] = [{ type: 'sticky', label: 'Sticky', icon: 'sticky' }, { type: 'checklist', label: 'Checklist', icon: 'list' }, { type: 'reminder', label: 'Reminder', icon: 'bell' }];
const pageOf = (r: Rec) => kindInfo(r.kind)?.page ?? 'home';
export const openPinned = (r: Rec) => (r.kind === 'reminder' || r.kind === 'todo' ? openSheet({ do: 'edit', id: r.id }) : (sheets.value = [], go(pageOf(r), r.id)));

/* ---------- Menus ---------- */
const pinItems = (id: string): MenuItem[] => {
  const page = route.peek().page, title = getPage(page)?.title ?? page;
  const mark = (p: string, label: string, undo: string, icon: string): MenuItem => { const up = isPinned(p, id); return { label: up ? undo : label, icon, run: () => setPin(p, id, !up) }; };
  const on = (p: string, name: string): MenuItem => {
    const up = isPinned(p, id);
    return { label: up ? `Unpin from ${name}` : `Pin to ${name}`, icon: 'pin', run: () => { setPin(p, id, !up); toast(up ? `Unpinned from ${name}` : `Pinned to ${name}`, { label: 'Undo', run: () => setPin(p, id, up) }); } };
  };
  return [...(page === 'home' ? [] : [on(page, `the top of ${title}`)]), on('home', 'Home'), mark(SCREEN, 'Stick on the screen', 'Take off the screen', 'sticky'), mark(IMPORTANT, 'Mark as important', 'No longer important', 'star')];
};
menuExtras(id => {
  const r = getRec(id), info = r && kindInfo(r.kind);
  if (!r || r.deletedAt || r.purged || !info || info.hidden) return [];
  const mine = OURS.includes(r.kind) ? [] : CLIPS.map(c => ({ label: `Add ${c.label.toLowerCase()}`, icon: c.icon, run: () => openSheet({ do: 'new', type: c.type, on: id, pin: true }) }));
  const about = notesAboutRecs(id).length;
  return [...mine, { label: about ? `Notes about this (${about})` : 'Write a note about this', icon: 'note', run: () => openSheet({ do: 'notes', id }) }, ...pinItems(id)];
});
export const menuFor = (r: Rec): MenuItem[] => [
  { label: 'Open', run: () => openPinned(r) },
  ...(r.kind === 'quick-note' ? [{ label: 'Colour', children: Object.keys(PAPERS).map(t => ({ label: t[0].toUpperCase() + t.slice(1), run: () => quickNotes.patch(r.id, { tint: t }) })) }] : []),
  ...(OURS.includes(r.kind) ? [{ label: 'Delete', danger: true, run: () => { remove(r.id); toastDeleted(kindInfo(r.kind)!.label, r.id); } }] : []),
];

/* ---------- What each kind looks like ---------- */
const Sticky = ({ r }: { r: Rec<QuickNote> }) => {
  const { waiting, change } = useAutosave(d => writeQuick(r.id, { text: d.text }));
  return <textarea class="pin-text" aria-label="Sticky" placeholder="Write something" rows={3} value={waiting.text ?? r.data.text} onInput={e => change({ text: e.currentTarget.value })} />;
};
const Ticks = ({ list, set }: { list: { id: string; text: string; done: boolean }[]; set: (id: string, done: boolean) => void }) =>
  <div class="pin-ticks">{list.map(i => <label key={i.id}><input type="checkbox" checked={i.done} onChange={e => set(i.id, e.currentTarget.checked)} /><span>{i.text}</span></label>)}</div>;
const Checklist = ({ r }: { r: Rec<List> }) => {
  const [text, setText] = useState('');
  const all = itemsIn(r.id);
  return (
    <>
      <p class="pin-title"><b>{r.data.name}</b>{all.length > 0 && <small>{all.filter(i => i.data.done).length} of {all.length}</small>}</p>
      <Ticks list={all.map(i => ({ id: i.id, text: i.data.text, done: i.data.done }))} set={(id, done) => { const i = items.get(id); if (i) tickItem(i, done); }} />
      <form onSubmit={e => { e.preventDefault(); if (text.trim()) { addItems(r.id, [{ text: text.trim(), done: false }]); setText(''); } }}><input class="pin-add" aria-label={`Add to ${r.data.name}`} placeholder="Add an item" value={text} onInput={e => setText(e.currentTarget.value)} /></form>
    </>
  );
};
const Tick = ({ text, done, set, press, children }: { text: string; done: boolean; set: (v: boolean) => void; press: () => void; children?: preact.ComponentChildren }) => (
  <div class={`pin-tick ${done ? 'done' : ''}`}><input type="checkbox" aria-label={`Done: ${text}`} checked={done} onChange={e => set(e.currentTarget.checked)} /><div><button type="button" onClick={press}>{text}</button><p class="meta">{children}</p></div></div>
);
const Bar = ({ at }: { at: number }) => <div class="progress" role="img" aria-label={`${Math.round(at * 100)}% done`}><i style={{ width: `${at * 100}%` }} /></div>;
export const Body = ({ r }: { r: Rec }) => {
  const t = today.value;
  if (r.kind === 'quick-note') return <Sticky r={r} />;
  if (r.kind === 'list') return <Checklist r={r} />;
  if (r.kind === 'reminder') {
    const d = r.data as Reminder;
    return <Tick text={d.text} done={d.done} set={v => setReminderDone(r.id, v)} press={() => openPinned(r)}><span class={!d.done && d.day < t ? 'late' : d.day === t ? 'now' : ''}>{relative(d.day, t)}{d.time && ` at ${d.time}`}</span></Tick>;
  }
  if (r.kind === 'todo') {
    const d = r.data as Todo;
    return <><Tick text={d.text} done={d.done} set={v => setDone(r.id, v)} press={() => openPinned(r)}>{d.due && <span class={!d.done && d.due < t ? 'late' : d.due === t ? 'now' : ''}>{relative(d.due, t)}</span>}<ClipChips id={r.id} /></Tick>{d.subtasks.length > 0 && <Ticks list={d.subtasks} set={(s, v) => setSubtask(r.id, s, v)} />}</>;
  }
  if (r.kind === 'milestone') {
    const d = r.data as Milestone;
    return <><Tick text={d.title} done={d.done} set={v => setMilestoneDone(r.id, v)} press={() => openPinned(r)}>{d.due && <DaysLeft to={d.due} small />}</Tick><Bar at={part(r)} /><Ticks list={tasksAt(r.id).map(x => ({ id: x.id, text: x.data.text, done: x.data.done }))} set={setDone} /></>;
  }
  const g = goals.get(r.id);
  if (g) return <><Tick text={g.data.title} done={g.data.done} set={v => setGoalDone(r.id, v)} press={() => openPinned(r)}>{g.data.target && <DaysLeft to={g.data.target} small />}</Tick><Bar at={progress(g)} /></>;
  return <p class="pin-title"><button type="button" onClick={() => openPinned(r)}><b>{titleOf(r)}</b></button>{r.kind === 'note' && <small class="pin-peek">{snippet(r.data.parts)}</small>}</p>;
};
/** What a clip belongs to, so a pinned sticky still says which task it is about. */
const hostOf = (r: Rec): Rec | undefined => {
  const id = OURS.includes(r.kind) ? r.data.on : undefined, host = id ? getRec(id) : undefined;
  return host && !host.deletedAt && !host.purged ? host : undefined;
};
const Foot = ({ r, page }: { r: Rec; page?: string }) => {
  const host = hostOf(r), at = placeOf(r.data.at);
  return (
    <footer class="pin-foot"><Icon of={ICON[r.kind] ?? 'bookmark'} size={14} />
      {host ? <button type="button" class="clip" onClick={() => openPinned(host)}>{titleOf(host)}</button> : at ? <span class="clip">{placeName(at)}</span> : <span class="clip">{kindInfo(r.kind)?.label}</span>}
      {page && <button type="button" class="icon-btn" aria-label={`Unpin ${titleOf(r)}`} title="Unpin" onClick={() => { setPin(page, r.id, false); toast('Unpinned', { label: 'Undo', run: () => setPin(page, r.id, true) }); }}><Icon of="close" size={14} /></button>}
      <button type="button" class="icon-btn" aria-label={`More for ${titleOf(r)}`} onClick={e => openMenu(e, menuFor(r), titleOf(r))}><Icon of="dots" size={16} /></button>
    </footer>
  );
};
/** Draws again when the record changes: reading the kind's list is what the redraw hangs on. */
export const useLive = (id: string): Rec | undefined => {
  const kind = getRec(id)?.kind;
  void (kind === 'quick-note' ? quickNotes.all : kind === 'reminder' ? reminders.all : kind === 'goal' ? goals.all : null);
  const r = getRec(id);
  return r && !r.deletedAt && !r.purged ? r : undefined;
};
export const tintOf = (r: Rec) => (r.kind === 'quick-note' ? hexOf(tintNameOf(r)) : `var(--${r.kind === 'reminder' ? 'red' : r.kind === 'list' ? 'teal' : r.kind === 'todo' ? 'blue' : 'orange'})`);
export const PinCard = ({ id, page, card }: { id: string; page?: string; card?: boolean }) => {
  const r = useLive(id);
  if (!r) return null;
  return <section class={`pin-card ${card ? 'card' : ''} ${r.kind === 'quick-note' ? `sticky-pin ${paperClass(tintNameOf(r))}` : ''}`} data-rec={id} style={{ '--tint': tintOf(r) }} onContextMenu={e => openMenu(e, menuFor(r), titleOf(r))}><Body r={r} /><Foot r={r} page={page} /></section>;
};

/* ---------- Where they show ---------- */
/** Above the page. Home has cards of its own instead. */
export const PinStrip = ({ page }: { page: string }) => {
  const ids = page === 'home' ? [] : pinnedTo(page);
  return ids.length ? <section class="pin-strip" aria-label="Pinned here">{ids.map(id => <PinCard key={id} id={id} page={page} />)}</section> : null;
};
const made = new Map<string, ComponentType>();
/** One component for each record, kept, so a card being typed in is never drawn from scratch. */
const cardFor = (id: string) => { let c = made.get(id); if (!c) made.set(id, (c = () => <PinCard id={id} card />)); return c; };
export const homePins = (): HomeCard[] => pinnedTo('home').map(id => { const r = getRec(id)!; return { id, title: titleOf(r), icon: ICON[r.kind] ?? 'bookmark', component: cardFor(id), remove: () => setPin('home', id, false) }; });

/** Full size, inside a milestone or an editor. */
export const Clips = ({ id, add = true }: { id: string; add?: boolean }) => {
  const list = clipsOn(id);
  return (
    <div class="pin-area">
      {list.length > 0 && <div class="pin-grid">{list.map(r => <PinCard key={r.id} id={r.id} />)}</div>}
      {add && <div class="pin-adds">{CLIPS.map(c => <button type="button" class="chip" key={c.type} onClick={() => openSheet({ do: 'new', type: c.type, on: id })}><Icon of={c.icon} size={14} />{c.label}</button>)}</div>}
    </div>
  );
};
/** One line for a row: what hangs on it. Tapping opens them. */
export const ClipChips = ({ id }: { id: string }) => {
  const list = clipsOn(id);
  if (!list.length) return null;
  const next = list.filter(r => r.kind === 'reminder' && !r.data.done).map(r => r.data.day as string).sort()[0];
  const ticks = list.filter(r => r.kind === 'list').flatMap(r => itemsIn(r.id));
  const notes = list.filter(r => r.kind === 'quick-note').length;
  return (
    <button type="button" class="clip-chips" aria-label={`Stickies, checklists and reminders on ${titleOf(getRec(id)!)}`} onClick={() => openSheet({ do: 'clips', id })}>
      {notes > 0 && <span><Icon of="sticky" size={13} />{notes}</span>}
      {list.some(r => r.kind === 'list') && <span><Icon of="list" size={13} />{ticks.filter(i => i.data.done).length}/{ticks.length}</span>}
      {next ? <span class={next <= today.value ? 'now' : ''}><Icon of="bell" size={13} />{relative(next, today.value)}</span> : list.some(r => r.kind === 'reminder') && <span><Icon of="bell" size={13} />Done</span>}
    </button>
  );
};
/** Reminders are not on a page of their own, so they are found here too. */
export const openReminders = () => reminders.all.filter(r => !r.data.done).sort((a, b) => a.data.day.localeCompare(b.data.day) || (a.data.time ?? '').localeCompare(b.data.time ?? ''));
