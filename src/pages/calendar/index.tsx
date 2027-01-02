import './style.css';
import { useEffect, useState } from 'preact/hooks';
import { allPages, definePage } from '../../core/registry';
import { Icon } from '../../core/icons';
import { byDay, datesBetween, type FeedItem } from '../../core/feed';
import { addDays, addMonths, daysBetween, describeRepeat, fmtLong, fmtMonth, fmtShort, fmtWeekday, fromDay, monthStart, relative, today, weekStart, type Day } from '../../core/dates';
import { clearFocus, go, route } from '../../core/nav';
import { setSetting, setting } from '../../core/settings';
import { attempt, confirmBox, Dialog, Empty, Field, openMenu, PageHead, RepeatField, Segmented, Tile, toastDeleted, Toggle } from '../../core/ui';
import { adding } from '../../shell/adding';
import { linkOn, showCalendar } from '../connections/data';
import { Offers } from '../../offers/Offers';
import { calendarOffers } from '../../offers/data';
import { blankEvent, eventDates, events, googleDates, googleEvents, type CalEvent, type GoogleEvent } from './data';
import { GoogleEditor } from './Google';
import { Peek } from './Peek';
import { TYPES, typeOf, type Type } from './types';

type View = 'month' | 'week' | 'timeline';
const EventEditor = ({ id, start, close }: { id?: string; start: CalEvent; close: () => void }) => {
  const [d, setD] = useState<CalEvent>(start);
  const [error, setError] = useState('');
  const set = (x: Partial<CalEvent>) => setD({ ...d, ...x });
  const save = (e: Event) => {
    e.preventDefault();
    if (!d.title.trim()) return;
    if (d.endDay && d.endDay < d.day) return setError('The last day is before the first day.');
    if (d.time && d.endTime && !d.endDay && d.endTime < d.time) return setError('It ends before it starts.');
    const data = { ...d, title: d.title.trim(), endDay: d.endDay === d.day ? null : d.endDay, endTime: d.time ? d.endTime : null };
    if (id) events.patch(id, data);
    else events.add(data);
    close();
  };
  return (
    <Dialog title={id ? 'Edit event' : 'New event'} onClose={close}>
      <form onSubmit={save}>
        <Field label="Title"><input autofocus={!id} required value={d.title} onInput={e => set({ title: e.currentTarget.value })} /></Field>
        <div class="row">
          <Field label="Date"><input type="date" required value={d.day} onInput={e => e.currentTarget.value && set({ day: e.currentTarget.value })} /></Field>
          <Field label="Last day (optional)"><input type="date" value={d.endDay ?? ''} min={d.day} onInput={e => set({ endDay: e.currentTarget.value || null })} /></Field>
        </div>
        <div class="row">
          <Field label="Starts (optional)"><input type="time" value={d.time ?? ''} onInput={e => set({ time: e.currentTarget.value || null })} /></Field>
          {d.time && <Field label="Ends (optional)"><input type="time" value={d.endTime ?? ''} onInput={e => set({ endTime: e.currentTarget.value || null })} /></Field>}
        </div>
        <RepeatField value={d.repeat} set={repeat => set({ repeat })} />
        <Field label="Remind me"><select value={d.remind === null ? '' : String(d.remind)} onChange={e => set({ remind: e.currentTarget.value === '' ? null : +e.currentTarget.value })}>
          <option value="">Never</option><option value="0">On the day</option><option value="1">The day before</option><option value="3">3 days before</option><option value="7">A week before</option></select></Field>
        <Field label="Notes"><textarea rows={3} value={d.notes} onInput={e => set({ notes: e.currentTarget.value })} /></Field>
        {linkOn('google') && <Toggle label="Also in Google Calendar" hint="In its own calendar there, called Life dashboard" on={!!d.pushToGoogle} set={pushToGoogle => set({ pushToGoogle })} />}
        {error && <p class="error" role="alert">{error}</p>}
        <footer>
          {id && <button type="button" class="btn danger" onClick={async () => {
            if (d.repeat && !(await confirmBox({ title: 'Delete every repeat of this event?', yes: 'Delete all', danger: true }))) return;
            events.remove(id); toastDeleted('Event', id); close();
          }}>Delete</button>}
          <button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button>
        </footer>
      </form>
    </Dialog>
  );
};

type Open = (it: FeedItem) => void;
const Line = ({ it, open }: { it: FeedItem; open: Open }) => (
  <li class={`line ${it.done ? 'done' : ''}`} data-type={typeOf(it)} data-rec={it.id}>
    {it.toggle ? <input type="checkbox" class="tick" aria-label={`Done: ${it.title}`} checked={!!it.done} onChange={it.toggle} /> : <Tile page={it.page.id} icon={it.page.icon} size={16} />}
    <button type="button" onClick={() => open(it)}>
      <span>{it.title}</span>
      <small>{[it.time && `${it.time}${it.endTime ? ` to ${it.endTime}` : ''}`, it.endDay && `${fmtShort(it.day)} to ${fmtShort(it.endDay)}`, TYPES[typeOf(it)]].filter(Boolean).join(', ')}</small>
    </button>
  </li>
);
const DayPanel = ({ day, items, open, newEvent }: { day: Day; items: FeedItem[]; open: Open; newEvent: (title: string) => void }) => {
  const adders = allPages().filter(p => p.addOnDay);
  const [text, setText] = useState('');
  const [what, setWhat] = useState('event');
  const add = (e: Event) => {
    e.preventDefault();
    if (!text.trim()) return;
    if (what === 'event') events.add({ ...blankEvent(day), title: text.trim() });
    else adders.find(p => p.id === what)?.addOnDay!.run(text.trim(), day);
    setText('');
  };
  return (
    <section class="day-panel card" aria-live="polite">
      <h2>{fmtLong(day)}</h2>
      {items.length ? <ul class="lines">{items.map(it => <Line key={`${it.page.id}${it.id}${it.day}`} it={it} open={open} />)}</ul> : <p class="muted">Nothing on this day.</p>}
      <form class="day-add" onSubmit={add}>
        <input aria-label={`Add to ${fmtLong(day)}`} placeholder="Add something" value={text} onInput={e => setText(e.currentTarget.value)} />
        <select aria-label="Kind" value={what} onChange={e => setWhat(e.currentTarget.value)}><option value="event">Event</option>{adders.map(p => <option key={p.id} value={p.id}>{p.addOnDay!.label}</option>)}</select>
        <button class="btn primary">Add</button>
      </form>
      <button type="button" class="link" onClick={() => newEvent(text)}>Add an event with a time, repeat or reminder</button>
    </section>
  );
};

const Page = () => {
  const t = today.value;
  const [view, setView] = useState<View>('month');
  const [day, setDay] = useState<Day>(t);
  const [edit, setEdit] = useState<{ id?: string; start: CalEvent } | null>(null);
  const [seen, setSeen] = useState<{ e: GoogleEvent; day: Day } | null>(null);
  const [peek, setPeek] = useState<FeedItem | null>(null);
  const [ahead, setAhead] = useState(60);
  const [turning, setTurning] = useState(false);
  const hidden = setting('calendarHidden'), off = setting('calendarTypesOff') as Type[];
  const sources = allPages().filter(p => p.dates);
  const focus = route.value.focus;
  const editEvent = (id: string, on: Day) => { const r = events.get(id), g = googleEvents.get(id); if (r) setEdit({ id, start: r.data }); else if (g) setSeen({ e: g.data, day: on }); };
  const open: Open = it => (it.page.id === 'calendar' ? editEvent(it.id, it.day) : setPeek(it));
  useEffect(() => {
    if (!focus) return;
    clearFocus();
    const r = events.get(focus);
    const g = googleEvents.get(focus);
    if (r) setDay(r.data.repeat ? t : r.data.day);
    if (g) setDay((g.data.at.find(w => w[0] >= t) ?? g.data.at.at(-1)!)[0]);
    editEvent(focus, t);
  }, [focus]);

  const from = view === 'month' ? weekStart(monthStart(day)) : view === 'week' ? weekStart(day) : t;
  const to = view === 'month' ? addDays(from, 41) : view === 'week' ? addDays(from, 6) : addDays(t, ahead);
  const seenHere = datesBetween(addDays(from, -366), to).filter(i => !hidden.includes(i.page.id) && (i.endDay ?? i.day) >= from);
  const types = (Object.keys(TYPES) as Type[]).filter(k => off.includes(k) || seenHere.some(i => typeOf(i) === k));
  const map = byDay(seenHere.filter(i => !off.includes(typeOf(i))), from, to);
  const late = view === 'timeline' ? datesBetween(addDays(t, -366), addDays(t, -1)).filter(i => i.mustDo && !i.done && !hidden.includes(i.page.id) && !off.includes(typeOf(i))) : [];
  const step = (n: number) => setDay(view === 'month' ? addMonths(day, n) : addDays(day, 7 * n));
  const days = Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i));
  const keys = (e: KeyboardEvent) => {
    const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!n || e.altKey || !(e.target as Element).closest('[data-day]')) return;
    e.preventDefault();
    const next = addDays(day, n);
    setDay(next);
    setTimeout(() => document.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus(), 0);
  };
  const ticked = (it: FeedItem) => (it.toggle ? [{ label: it.done ? 'Mark not done' : 'Mark done', icon: 'check', run: it.toggle }] : []);
  const itemMenu = (e: MouseEvent, it: FeedItem) => openMenu(e, [{ label: 'Open', icon: 'pencil', run: () => open(it) }, ...ticked(it), ...(it.page.id === 'calendar' ? [] : [{ label: `Show in ${it.page.title}`, icon: 'arrow-up-right', run: () => (it.open ? it.open() : go(it.page.id, it.id)) }])], it.title);
  const dayMenu = (e: MouseEvent, d: Day) => openMenu(e, [
    { label: 'New event', icon: 'plus', run: () => setEdit({ start: blankEvent(d) }) },
    ...allPages().filter(p => p.addOnDay).map(p => ({ label: `New ${p.addOnDay!.label.toLowerCase()}`, icon: p.icon, run: () => { adding.value = { label: `${p.addOnDay!.label} on ${fmtShort(d)}`, run: text => p.addOnDay!.run(text, d) }; } })),
    { label: 'Show this day', icon: 'calendar', line: true, run: () => setDay(d) },
  ], fmtLong(d));
  const Cell = ({ d }: { d: Day }) => {
    const items = map.get(d) ?? [];
    const room = view === 'month' ? 3 : 12;
    return (
      <div key={d} class={`cell ${d === t ? 'today' : ''} ${d === day ? 'picked' : ''} ${view === 'month' && d.slice(0, 7) !== day.slice(0, 7) ? 'out' : ''}`} onContextMenu={e => dayMenu(e, d)}>
        <button type="button" class="cell-day" data-day={d} tabIndex={d === day ? 0 : -1} aria-pressed={d === day} aria-label={`${fmtLong(d)}, ${items.length || 'no'} ${items.length === 1 ? 'item' : 'items'}`} onClick={() => setDay(d)} onDblClick={() => setEdit({ start: blankEvent(d) })}>
          <b>{view === 'week' && <i>{fmtWeekday(d)}</i>}{fromDay(d).getDate()}</b></button>
        {/* Tab goes to the day, whose items are listed beside the month. These are for the mouse and for touch. */}
        {items.slice(0, room).map(i => <button type="button" tabIndex={-1} class={`pip ${i.done ? 'done' : ''}`} data-type={typeOf(i)} title={`${i.title} (${TYPES[typeOf(i)]})`} key={`${i.page.id}${i.id}${i.day}`} data-rec={i.id} onContextMenu={e => itemMenu(e, i)} onClick={() => { if (view === 'week' || d.slice(0, 7) === day.slice(0, 7)) setDay(d); open(i); }}>{i.time && <em>{i.time}</em>}{i.title}</button>)}
        {items.length > room && <span class="pip more">{items.length - room} more</span>}
      </div>
    );
  };
  return (
    <>
      <PageHead title="Calendar">
        <Segmented label="View" value={view} set={setView} options={[{ value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }, { value: 'timeline', label: 'Timeline' }]} />
        <button type="button" class="btn primary" onClick={() => setEdit({ start: blankEvent(view === 'timeline' ? t : day) })}><Icon of="plus" size={14} />Event</button>
      </PageHead>
      <Offers title="Google calendars not shown here" yes="Show" busy={turning} list={calendarOffers()} add={o => {
        setTurning(true);
        void attempt(() => showCalendar(o.data, true)).finally(() => setTurning(false));
      }} />
      <div class="cal-nav">
        {view !== 'timeline' && <>
          <button type="button" class="icon-btn" aria-label="Earlier" onClick={() => step(-1)}><Icon of="left" /></button>
          <h2>{view === 'month' ? fmtMonth(day) : `${fmtShort(from)} to ${fmtShort(to)}`}</h2>
          <button type="button" class="icon-btn" aria-label="Later" onClick={() => step(1)}><Icon of="right" /></button>
          <button type="button" class="btn" disabled={day === t} onClick={() => setDay(t)}>Today</button>
        </>}
        {view === 'timeline' && <h2>What is coming up</h2>}
        {sources.length > 1 && <button type="button" class="btn" onClick={e => openMenu(e, sources.map(p => ({ label: `${hidden.includes(p.id) ? 'Show' : 'Hide'} ${p.title}`, run: () => setSetting('calendarHidden', hidden.includes(p.id) ? hidden.filter(x => x !== p.id) : [...hidden, p.id]) })), 'Show dates from')}>{hidden.length ? 'Some hidden' : 'Showing all'}</button>}
      </div>
      {types.length > 1 && <div class="type-key" role="group" aria-label="Show or hide by colour">{types.map(k => (
        <button type="button" key={k} data-type={k} aria-pressed={!off.includes(k)} onClick={() => setSetting('calendarTypesOff', off.includes(k) ? off.filter(x => x !== k) : [...off, k])}><i />{TYPES[k]}</button>
      ))}</div>}
      {view !== 'timeline' ? (
        <div class="cal-split">
          <div class={`grid-${view}`} onKeyDown={keys}>
            {view === 'month' && days.slice(0, 7).map(d => <span class="dow" key={d}>{fmtWeekday(d)}</span>)}
            {days.map(d => Cell({ d }))}
          </div>
          <DayPanel key={day} day={day} items={map.get(day) ?? []} open={open} newEvent={title => setEdit({ start: { ...blankEvent(day), title } })} />
        </div>
      ) : (
        <div class="timeline">
          {late.length > 0 && <section class="late"><h3>Overdue</h3><ul class="lines">{late.map(it => <Line key={`${it.page.id}${it.id}${it.day}`} it={it} open={open} />)}</ul></section>}
          {days.filter(d => map.has(d)).map(d => (
            <section key={d} class={d === t ? 'today' : ''}><h3>{relative(d, t)} {relative(d, t) !== fmtShort(d) && <small>{fmtShort(d)}</small>}</h3><ul class="lines">{map.get(d)!.map(it => <Line key={`${it.page.id}${it.id}${it.day}`} it={it} open={open} />)}</ul></section>
          ))}
          {!map.size && !late.length && <Empty title="Nothing coming up" />}
          <button type="button" class="link" onClick={() => setAhead(ahead + 90)}>Look further than {fmtShort(to)}</button>
        </div>
      )}
      {peek && <Peek it={peek} close={() => setPeek(null)} />}
      {seen && <GoogleEditor e={seen.e} day={seen.day} close={() => setSeen(null)} />}
      {edit && <EventEditor id={edit.id} start={edit.start} close={() => setEdit(null)} />}
    </>
  );
};
export default definePage({
  id: 'calendar', title: 'Calendar', icon: 'calendar', group: 'today', position: 2, keywords: 'events dates schedule month week timeline', component: Page,
  kinds: { event: { label: 'Event', title: (d: CalEvent) => d.title, text: (d: CalEvent) => `${d.notes} ${d.day} ${describeRepeat(d.repeat)}` }, 'google-event': { label: 'Google event', title: (d: GoogleEvent) => d.title, text: (d: GoogleEvent) => `${d.notes} ${d.place}` } },
  dates: (from, to) => [...eventDates(from, to), ...googleDates(from, to)],
  checkins: () => {
    const next = eventDates(addDays(today.value, 1), addDays(today.value, 1))[0];
    return next ? [{
      id: `tomorrow:${next.id}`, question: `Tomorrow: ${next.title}. Anything to get ready?`, weight: 8, input: { type: 'text' as const, placeholder: 'Becomes a task for today' },
      save: a => allPages().find(p => p.id === 'todo')?.addOnDay?.run(String(a), today.peek()),
    }] : [];
  },
  quickAdd: [{ label: 'Add event today', run: text => { events.add({ ...blankEvent(today.peek()), title: text }); } }],
});
