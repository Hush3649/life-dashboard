/** The morning briefing: one card with what today holds. */
import './style.css';
import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { HomeCard } from '../core/registry';
import { fmtShort, now, relativeIn, today } from '../core/dates';
import type { FeedItem } from '../core/feed';
import { go } from '../core/nav';
import { restore } from '../core/store';
import { setDone } from '../pages/todo/data';
import { CardName, Dialog, Field, Tile, toast, Toggle } from '../core/ui';
import { WeatherIcon } from '../weather/art';
import { TodayThree } from '../today/TodayThree';
import { taskParts } from '../today/data';
import { deg } from '../weather';
import { current, describe, isToday, online, outlook, useForecast } from '../weather/data';
import { addRun, asRun, brief, changeRun, dropRun, hoursOn, runs, type Run } from './data';

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

const ShiftDialog = ({ close }: { close: () => void }) => {
  const fresh = (): Run => ({ name: '', first: today.peek(), start: '09:00', end: '17:00', days: 1, every: null });
  const [r, setR] = useState<Run>(fresh), [changing, setChanging] = useState<string | null>(null);
  const set = (x: Partial<Run>) => setR({ ...r, ...x });
  const whole = (v: string, max: number) => Math.max(1, Math.min(max, Math.floor(+v) || 1));
  const off = r.every ? r.every - r.days : 0;
  const have = runs(), stop = () => { setChanging(null); setR(fresh()); };
  const save = (e: Event) => {
    e.preventDefault();
    const old = have.find(x => x.group === changing);
    if (old) { toast('Shifts changed', { label: 'Undo', run: changeRun(old.group, old.list, r) }); return stop(); }
    const added = addRun(r);
    toast(r.every ? 'Shifts added to your calendar' : `${many(added.length, 'shift')} added to your calendar`, { label: 'Undo', run: () => { dropRun(added); } });
    close();
  };
  return (
    <Dialog title="Your shifts" onClose={close}>
      {have.length > 0 && <ul class="lines brief-runs">{have.map(({ group, list }) => { const e = list[0].data; return (
        <li class="line" key={group}><div><b>{e.title}</b><small>{e.time} to {e.endTime}, {many(list.length, 'day')} {e.repeat ? `in every ${e.repeat.every}` : `from ${fmtShort(e.day)}`}</small></div>
          <button type="button" class="btn" aria-label={`Edit ${e.title}`} aria-pressed={changing === group} onClick={() => { setChanging(group); setR(asRun(list)); }}>Edit</button>
          <button type="button" class="btn" aria-label={`Delete ${e.title}`} onClick={() => { if (changing === group) stop(); const ids = dropRun(list); toast('Shifts moved to recently deleted', { label: 'Undo', run: () => restore(...ids) }); }}>Delete</button></li>); })}</ul>}
      <form onSubmit={save} class="brief-form">
        <h3>{changing ? 'Change these shifts' : 'Add shifts'}</h3>
        <Field label="Name"><input value={r.name} placeholder="Shift" onInput={e => set({ name: e.currentTarget.value })} /></Field>
        <div class="row"><Field label="Starts"><input type="time" required value={r.start} onInput={e => set({ start: e.currentTarget.value })} /></Field><Field label="Ends"><input type="time" required value={r.end} onInput={e => set({ end: e.currentTarget.value })} /></Field></div>
        <div class="row"><Field label="First day"><input type="date" required value={r.first} onInput={e => set({ first: e.currentTarget.value })} /></Field>
          <Field label="Days in a row"><input type="number" min={1} max={14} required value={r.days} onInput={e => { const days = whole(e.currentTarget.value, 14); set({ days, every: r.every && Math.max(r.every, days) }); }} /></Field></div>
        <Toggle label="Comes round again" hint="For a pattern, such as 4 on and 4 off" on={!!r.every} set={v => set({ every: v ? Math.max(7, r.days) : null })} />
        {r.every && <Field label="Full pattern, in days" hint={`${many(r.days, 'day')} of this shift, then ${many(off, 'day')} without it. For a mix, add each kind of shift on its own.`}><input type="number" min={r.days} max={84} required value={r.every} onChange={e => set({ every: Math.max(r.days, whole(e.currentTarget.value, 84)) })} /></Field>}
        <footer><button type="button" class="btn" onClick={changing ? stop : close}>{changing ? 'Cancel' : 'Close'}</button><button class="btn primary">{changing ? 'Save' : 'Add'}</button></footer>
      </form>
    </Dialog>
  );
};

const Block = ({ icon, tint, name, children, big }: { icon: string; tint: string; name: string; children: ComponentChildren; big?: boolean }) => (
  <section class={`brief-block ${big ? 'big' : ''}`}><Tile icon={icon} tint={`var(--${tint})`} /><div><h3>{name}</h3>{children}</div></section>
);
const open = (i: FeedItem) => (i.open ? i.open() : go(i.page.id, i.id));
const Row = ({ i, note }: { i: FeedItem; note?: string }) => (
  <li data-rec={i.id} class={i.done ? 'done' : ''}>
    {i.toggle && <input type="checkbox" class="tick" aria-label={`Done: ${i.title}`} checked={!!i.done} onChange={i.toggle} />}
    <button type="button" onClick={() => open(i)}><span>{i.title}</span>{note && <small>{note}</small>}</button>
  </li>
);
const Next = ({ i, t }: { i: FeedItem | null; t: string }) => (i ? <p class="brief-next">Next: <button type="button" onClick={() => open(i)}>{i.title}</button>, {relativeIn(i.day, t)}{i.time && ` at ${i.time}`}</p> : null);

const Briefing = () => {
  const t = today.value, at = now.value;
  const [editing, setEditing] = useState(false);
  const { place, forecast: f } = useForecast();
  const is = f && current(f, at), sky = is && describe(is.code, is.day), day = f?.days.find(d => isToday(d, at, place.zone));
  const b = brief(t), known = b.shifts.length > 0 || !!b.nextShift;
  const parts = taskParts(t), dues = parts.due.filter(r => r.data.due! <= t), rest = parts.due.length + parts.starred.length + parts.undated.length + parts.later - Math.min(5, dues.length);
  const key = (i: FeedItem) => `${i.page.id}${i.id}${i.day}`;
  return (<>
    <section class="card brief">
      <h2><CardName>{new Date(at).getHours() < 12 ? 'Morning briefing' : "Today's briefing"}</CardName></h2>
      <div class="brief-grid">
        <Block icon="briefcase" tint="blue" name="Shift" big>
          {b.shifts.map(i => <button type="button" class="brief-lead" key={key(i)} data-rec={i.id} onClick={() => open(i)}><b>{i.title}</b><span>{hoursOn(i, t)}</span></button>)}
          {!b.shifts.length && known && <><p class="brief-lead"><b>Day off</b></p><Next i={b.nextShift} t={t} /></>}
          {!known && <p class="brief-none">No shifts in your calendar yet.</p>}
          <button type="button" class="link" onClick={() => setEditing(true)}>{known ? 'Edit shifts' : 'Add shifts'}</button>
        </Block>
        <Block icon="cloud-sun" tint="teal" name={`Weather in ${place.name}`} big>
          {is && sky && f ? <><p class="brief-lead brief-sky"><WeatherIcon sort={sky.sort} day={is.day} size={34} /><b>{deg(is.temp)}</b><span>{sky.text}</span></p>
            <p class="brief-next">{[outlook(f, at, place.zone), day && `high ${deg(day.high)}, low ${deg(day.low)}`].filter(Boolean).join('. ').replace('. h', '. H')}</p></>
            : <p class="brief-none">{online ? 'No forecast right now.' : 'This copy does not fetch the weather.'}</p>}
        </Block>
        <section class="brief-block brief-tasks"><Tile page="todo" icon="todo" /><div><TodayThree quiet />
          {dues.length > 0 && <ul>{dues.slice(0, 5).map(r => <li key={r.id} data-rec={r.id}><input type="checkbox" class="tick" aria-label={`Done: ${r.data.text}`} checked={false} onChange={() => setDone(r.id, true)} /><button type="button" onClick={() => go('todo', r.id)}><span>{r.data.text}</span><small>{r.data.due === t ? 'due today' : `was due ${relativeIn(r.data.due!, t)}`}</small></button></li>)}</ul>}
          {rest > 0 && <button type="button" class="link" onClick={() => go('todo')}>{dues.length ? 'And ' : ''}{many(rest, 'other open task')}</button>}</div></section>
        <Block icon="calendar" tint="red" name="Events">
          {b.events.length ? <ul>{b.events.map(i => <Row key={key(i)} i={i} note={hoursOn(i, t)} />)}</ul> : <p class="brief-none">Nothing on today</p>}
        </Block>
        <Block icon="receipt" tint="green" name="Bills">
          {b.bills.length + b.late.length > 0 && <ul>{b.late.map(i => <Row key={key(i)} i={i} note={`was due ${relativeIn(i.day, t)}`} />)}{b.bills.map(i => <Row key={key(i)} i={i} note={i.toggle && !i.done ? 'to pay today' : i.done ? 'paid' : 'goes out today'} />)}</ul>}
          {!b.bills.length && <>{!b.late.length && <p class="brief-none">Nothing due today</p>}<Next i={b.nextBill} t={t} /></>}
        </Block>
        <Block icon="dumbbell" tint="orange" name="Workout">
          {b.workouts.length ? <ul>{b.workouts.map(i => <Row key={key(i)} i={i} note={i.time} />)}</ul> : <><p class="brief-none">None planned today</p><Next i={b.nextWorkout} t={t} /></>}
        </Block>
      </div>
    </section>
    {editing && <ShiftDialog close={() => setEditing(false)} />}
  </>);
};
export const briefingCard: HomeCard = { id: 'briefing', title: 'Morning briefing', icon: 'sunrise', component: Briefing, size: 2 };
