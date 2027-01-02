/** What opens over any page: a new sticky, checklist or reminder, the task editor, and "move to". Put once at the root of the app. */
import { useState } from 'preact/hooks';
import { getPage, titleOf } from '../core/registry';
import { getRec } from '../core/store';
import { addDays, today } from '../core/dates';
import { route } from '../core/nav';
import { Dialog, Field, Segmented, toast, toastDeleted, Toggle } from '../core/ui';
import { TaskEditor } from '../pages/todo/Editor';
import { PlaceSelect } from '../pages/goals/places';
import { milestones, moveStop, moveTask, placeName, placeOf } from '../pages/goals/data';
import { todos } from '../pages/todo/data';
import { addChecklist, addReminder, addSticky, reminders, SCREEN, setPin, sheets, closeSheet, TINTS, type ClipType, type Sheet } from './data';
import { TaggedNotes } from '../pages/notes/TagUI';
import { Clips, CLIPS } from './Pins';

type Close = { close: () => void };
const NewClip = ({ s, close }: { s: Sheet & { do: 'new' } } & Close) => {
  const page = route.peek().page, host = s.on ? getRec(s.on) : undefined;
  const [type, setType] = useState<ClipType>(s.type);
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [tint, setTint] = useState<string>(TINTS[0]);
  const [day, setDay] = useState(addDays(today.peek(), 1));
  const [time, setTime] = useState('');
  const [here, setHere] = useState(page !== 'home' && !!s.pin);
  const [home, setHome] = useState(page === 'home');
  const [screen, setScreen] = useState(false);
  const label = CLIPS.find(c => c.type === type)!.label;
  const empty = type === 'checklist' ? !name.trim() : !text.trim();
  const save = (e: Event) => {
    e.preventDefault();
    if (empty) return;
    const r = type === 'sticky' ? addSticky(text, s.on, tint) : type === 'checklist' ? addChecklist(name, text, s.on) : addReminder(text, day, time || null, s.on);
    if (here) setPin(page, r.id, true);
    if (home) setPin('home', r.id, true);
    if (screen) setPin(SCREEN, r.id, true);
    toast(`${label} added`);
    close();
  };
  return (
    <Dialog title={host ? `Add to ${titleOf(host)}` : 'Add to this page'} onClose={close}>
      <form onSubmit={save}>
        <Segmented<ClipType> label="What to add" value={type} set={setType} options={CLIPS.map(c => ({ value: c.type, label: c.label }))} />
        {type === 'checklist' && <Field label="Name"><input autofocus required value={name} onInput={e => setName(e.currentTarget.value)} /></Field>}
        {type === 'reminder'
          ? <Field label="Remind me to"><input autofocus required value={text} onInput={e => setText(e.currentTarget.value)} /></Field>
          : <Field label={type === 'sticky' ? 'Sticky' : 'Items'} hint={type === 'checklist' ? 'One on each line. You can add more later.' : undefined}><textarea autofocus={type === 'sticky'} rows={4} value={text} onInput={e => setText(e.currentTarget.value)} /></Field>}
        {type === 'sticky' && <div class="tint-pick" role="group" aria-label="Colour">{TINTS.map(t => <button type="button" key={t} aria-label={t} aria-pressed={tint === t} style={{ '--tint': `var(--${t})` }} onClick={() => setTint(t)} />)}</div>}
        {type === 'reminder' && <div class="row"><Field label="Day"><input type="date" required value={day} onInput={e => { if (e.currentTarget.value) setDay(e.currentTarget.value); }} /></Field><Field label="Time (optional)"><input type="time" value={time} onInput={e => setTime(e.currentTarget.value)} /></Field></div>}
        {page !== 'home' && <Toggle label={`Show at the top of ${getPage(page)?.title ?? 'this page'}`} on={here} set={setHere} />}
        <Toggle label="Show on Home" on={home} set={setHome} />
        <Toggle label="Stick on the screen" hint="It floats over every page, and you can drag it anywhere." on={screen} set={v => { setScreen(v); if (v) { setHere(false); setHome(false); } }} />
        {!here && !home && !screen && <p class="muted">{host ? `It stays with ${titleOf(host)}` : 'It is kept'}{type === 'sticky' ? ', and in Notes.' : type === 'checklist' ? ', and in Lists.' : ', and comes up in your inbox and calendar on the day.'}</p>}
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary" disabled={empty}>Add {label.toLowerCase()}</button></footer>
      </form>
    </Dialog>
  );
};
const ReminderEditor = ({ id, close }: { id: string } & Close) => {
  const rec = reminders.get(id);
  const [d, setD] = useState(rec?.data);
  if (!rec || !d) return null;
  const set = (x: Partial<typeof d>) => setD({ ...d, ...x });
  return (
    <Dialog title="Edit reminder" onClose={close}>
      <form onSubmit={e => { e.preventDefault(); if (!d.text.trim()) return; reminders.patch(id, { text: d.text.trim(), day: d.day, time: d.time, done: d.done }); close(); }}>
        <Field label="Remind me to"><input required value={d.text} onInput={e => set({ text: e.currentTarget.value })} /></Field>
        <div class="row"><Field label="Day"><input type="date" required value={d.day} onInput={e => set({ day: e.currentTarget.value || d.day })} /></Field><Field label="Time (optional)"><input type="time" value={d.time ?? ''} onInput={e => set({ time: e.currentTarget.value || null })} /></Field></div>
        <Toggle label="Done" on={d.done} set={done => set({ done })} />
        <footer><button type="button" class="btn danger" onClick={() => { reminders.remove(id); toastDeleted('Reminder', id); close(); }}>Delete</button><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};
const Move = ({ id, close }: { id: string } & Close) => {
  const r = getRec(id)!, stop = milestones.get(id);
  const now = stop ? stop.data.parent ?? stop.data.path ?? stop.data.goal : r.data.at ?? null;
  const [to, setTo] = useState<string | null>(placeOf(now) ? now : null);
  const save = (e: Event) => {
    e.preventDefault();
    if (to !== now) {
      if (!stop) moveTask(id, to);
      else if (to) moveStop(id, to);
      const p = placeOf(to);
      toast(p ? `Moved to ${placeName(p)}` : 'Taken off its path');
    }
    close();
  };
  return (
    <Dialog title={`Move ${titleOf(r)}`} onClose={close}>
      <form onSubmit={save}>
        <Field label={stop ? 'Put it on' : 'Belongs to'} hint={stop ? 'Everything inside it moves too.' : 'It stays in To do wherever it belongs.'}><PlaceSelect value={to} set={setTo} stop={stop?.id} /></Field>
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Move</button></footer>
      </form>
    </Dialog>
  );
};
const One = ({ s }: { s: Sheet }) => {
  const close = () => closeSheet(s);
  if (s.do === 'new') return <NewClip s={s} close={close} />;
  const r = getRec(s.id);
  if (!r || r.deletedAt || r.purged) return null;
  if (s.do === 'move') return <Move id={s.id} close={close} />;
  if (s.do === 'notes') return <Dialog title={titleOf(r)} onClose={close}><TaggedNotes id={s.id} /></Dialog>;
  if (s.do === 'clips') return <Dialog title={titleOf(r)} onClose={close}><Clips id={s.id} /></Dialog>;
  const task = todos.get(s.id);
  return task ? <TaskEditor rec={task} close={close} /> : <ReminderEditor id={s.id} close={close} />;
};
export const Sheets = () => <>{sheets.value.map((s, i) => <One key={i} s={s} />)}</>;
