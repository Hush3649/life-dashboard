import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import './style.css';
import { DaysLeft, timeGone } from '../../core/DaysLeft';
import { allPages, definePage } from '../../core/registry';
import { Icon } from '../../core/icons';
import { Offers } from '../../offers/Offers';
import { countdownOffers } from '../../offers/data';
import { useJump } from '../../core/focus';
import { addDays, daysBetween, describeRepeat, fmtFull, fmtLong, now, relativeIn, toDay, today, type Day } from '../../core/dates';
import { go } from '../../core/nav';
import { setSetting, setting } from '../../core/settings';
import { saveFile, toCsv } from '../../core/download';
import type { Rec } from '../../core/store';
import { CardName, attempt, Tile, confirmBox, Dialog, Empty, Field, openMenu, PageHead, RepeatField, Segmented, toast, toastDeleted, type MenuItem } from '../../core/ui';
import { asText, blankCountdown, countdownDates, countdowns, exportRows, history, saveCountdown, startOf, timeLeft, upcoming, type Countdown, type State } from './data';

const icon = 'hourglass';

/** Ticks every second, but only while a timer is on screen. */
const second = signal(Date.now());
const useSeconds = () => {
  useEffect(() => {
    const beat = () => { second.value = Date.now(); };
    beat();
    const t = setInterval(beat, 1000);
    return () => clearInterval(t);
  }, []);
  return second.value;
};
const two = (n: number) => String(n).padStart(2, '0');
const Timer = ({ s }: { s: State }) => {
  const left = timeLeft(useSeconds(), s.target);
  if (s.here || s.target <= second.value) return <p class="cd-here">It is here!</p>;
  const parts: [string, string][] = [[String(left.days), left.days === 1 ? 'day' : 'days'], [two(left.hours), 'hrs'], [two(left.minutes), 'min'], [two(left.seconds), 'sec']];
  return <div class="cd-timer" role="timer" aria-label={`${left.days} days, ${left.hours} hours and ${left.minutes} minutes left`}>{parts.map(([n, u]) => <span key={u} aria-hidden="true"><b>{n}</b><small>{u}</small></span>)}</div>;
};
const Bar = ({ value }: { value: number }) => {
  const pct = Math.floor(value * 100);
  return <div class="cd-bar" role="progressbar" aria-label="Time gone by" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} title={`${pct}% of the wait is over`}><i style={{ width: `${pct}%` }} /></div>;
};

const Editor = ({ id, start, close }: { id?: string; start: Countdown; close: () => void }) => {
  const [d, setD] = useState(start);
  const [error, setError] = useState('');
  const set = (x: Partial<Countdown>) => { setD({ ...d, ...x }); setError(''); };
  const over = !!d.day && !d.repeat && startOf(d.day, d.time) < Date.now() && d.day < today.value;
  const save = (e: Event) => {
    e.preventDefault();
    if (!d.title.trim()) return;
    if (d.repeat?.until && d.repeat.until < d.day) return setError('It stops repeating before the first date.');
    const data = { ...d, title: d.title.trim(), notes: d.notes.trim() };
    if (id) saveCountdown(id, data, Date.now());
    else countdowns.add(data);
    close();
  };
  return (
    <Dialog title={id ? 'Edit countdown' : 'New countdown'} onClose={close}>
      <form onSubmit={save}>
        <Field label="Title"><input autofocus={!id} required placeholder="What are you waiting for?" value={d.title} onInput={e => set({ title: e.currentTarget.value })} /></Field>
        <div class="row">
          <Field label="Date"><input type="date" required value={d.day} onInput={e => set({ day: e.currentTarget.value })} /></Field>
          <Field label="Time (optional)"><input type="time" value={d.time ?? ''} onInput={e => set({ time: e.currentTarget.value || null })} /></Field>
        </div>
        {over && <p class="muted">That date has passed, so it will go straight to your history.</p>}
        <RepeatField value={d.repeat} set={repeat => set({ repeat })} />
        <div class="row">
          <Field label="Progress bar starts"><input type="date" required value={d.from} onInput={e => e.currentTarget.value && set({ from: e.currentTarget.value })} /></Field>
          <Field label="Remind me"><select value={d.remind === null ? '' : String(d.remind)} onChange={e => set({ remind: e.currentTarget.value === '' ? null : +e.currentTarget.value })}>
            <option value="">Never</option><option value="0">On the day</option><option value="1">The day before</option><option value="3">3 days before</option><option value="7">A week before</option><option value="30">30 days before</option></select></Field>
        </div>
        <Field label="Notes"><textarea rows={3} value={d.notes} onInput={e => set({ notes: e.currentTarget.value })} /></Field>
        {error && <p class="error" role="alert">{error}</p>}
        <footer>
          {id && <button type="button" class="btn danger" onClick={async () => { if (await removeCountdown(id)) close(); }}>Delete</button>}
          <button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button>
        </footer>
      </form>
    </Dialog>
  );
};
const removeCountdown = async (id: string) => {
  const r = countdowns.get(id);
  if (!r) return true;
  if (r.data.repeat && !(await confirmBox({ title: `Delete ${r.data.title}?`, body: 'This deletes every repeat and its history.', yes: 'Delete', danger: true }))) return false;
  countdowns.remove(id);
  toastDeleted('Countdown', id);
  return true;
};

type Edit = { id?: string; start: Countdown };
const when = (r: Rec<Countdown>, day: Day) => `${fmtLong(day)}${day.slice(0, 4) === today.value.slice(0, 4) ? '' : ` ${day.slice(0, 4)}`}${r.data.time ? ` at ${r.data.time}` : ''}`;
const Page = () => {
  const [looking, setPast] = useState(false);
  const view = looking ? 'history' : setting('countdownView');
  /** Grid or list is remembered, here and on his other devices. */
  const setView = (v: 'grid' | 'list' | 'history') => { setPast(v === 'history'); if (v !== 'history') setSetting('countdownView', v); };
  const [edit, setEdit] = useState<Edit | null>(null);
  const at = now.value;
  const list = upcoming(at);
  const past = history(at), [empty] = useState(!countdowns.all.length);
  const { flash } = useJump(id => {
    if (!countdowns.get(id)) return null;
    if (upcoming(Date.now()).some(x => x.r.id === id)) setPast(false); else setPast(true);
    return id;
  });
  const menu = (r: Rec<Countdown>, again = false): MenuItem[] => [
    ...(again && !r.data.repeat ? [{ label: 'Count down again', run: () => setEdit({ start: { ...r.data, day: '', from: today.value, past: [], reviewed: null } }) }] : []),
    { label: 'Edit', run: () => setEdit({ id: r.id, start: r.data }) },
    { label: 'Delete', danger: true, run: () => void removeCountdown(r.id) },
  ];
  const ends = allPages().flatMap(page => (page.endings?.() ?? []).map(e => ({ ...e, page }))).sort((a, b) => a.to.localeCompare(b.to));
  const fresh = () => setEdit({ start: blankCountdown(today.value) });
  return (
    <>
      <PageHead title="Countdowns">
        <button type="button" class="btn" disabled={!countdowns.all.length} onClick={e => openMenu(e, [
          { label: 'Spreadsheet (CSV)', run: () => void attempt(() => saveFile(`countdowns-${today.value}.csv`, toCsv(exportRows(Date.now())), 'text/csv')) },
          { label: 'Copy as text', off: !list.length, run: () => void attempt(async () => { await navigator.clipboard.writeText(asText(Date.now())); toast('Copied'); }) },
        ], 'Export countdowns')}><Icon of="save" size={14} />Export</button>
        <button type="button" class="btn primary" onClick={fresh}><Icon of="plus" size={12} />New countdown</button>
      </PageHead>
      <Segmented label="View" value={view} set={setView} options={[{ value: 'grid', label: 'Grid' }, { value: 'list', label: 'List' }, { value: 'history', label: `History${past.length ? ` ${past.length}` : ''}` }]} />
      {view !== 'history' && list.length > 0 && (
        <ul class={view === 'grid' ? 'cd-grid' : 'cd-list'}>
          {list.map(({ r, s }) => (
            <li key={r.id} id={`rec-${r.id}`} class={`cd ${s.here ? 'here' : ''} ${flash === r.id ? 'flash' : ''}`} onContextMenu={e => openMenu(e, menu(r), r.data.title)}>
              <div class="cd-head">
                <button type="button" class="cd-title" onClick={() => setEdit({ id: r.id, start: r.data })}>{r.data.title}</button>
                <button type="button" class="icon-btn" aria-label={`More for ${r.data.title}`} onClick={e => openMenu(e, menu(r), r.data.title)}><Icon of="dots" size={16} /></button>
              </div>
              <Timer s={s} />
              <Bar value={s.progress} />
              <p class="cd-when">{when(r, s.day)}{r.data.repeat && <span>{describeRepeat(r.data.repeat)}</span>}</p>
              {r.data.notes && <p class="cd-notes">{r.data.notes}</p>}
            </li>
          ))}
        </ul>
      )}
      {view !== 'history' && empty && <Offers title="Found in your calendar" list={countdownOffers(today.value)} add={o => {
        const r = countdowns.add({ ...blankCountdown(today.value), ...o.data });
        toast(`Counting down to ${o.name}`, { label: 'Undo', run: () => countdowns.remove(r.id) });
      }} />}
      {view === 'grid' && ends.length > 0 && (
        <section class="cd-goals"><h2>Goals and plans</h2>
          <ul class="cd-grid">{ends.map(e => (
            <li key={e.id} class="cd">
              <div class="cd-head"><button type="button" class="cd-title" onClick={() => go(e.page.id, e.id)}>{e.title}</button><Tile icon={e.page.icon} page={e.page.id} /></div>
              {e.to < today.value ? <p class="cd-here cd-over"><DaysLeft to={e.to} small /></p> : <Timer s={{ day: e.to, target: startOf(addDays(e.to, 1), null), here: false, progress: 0 }} />}
              <Bar value={timeGone(e.from, e.to, today.value)} />
              <p class="cd-when">{fmtFull(e.to)}<span>{e.page.title}</span></p>
            </li>
          ))}</ul>
        </section>
      )}
      {view === 'list' && ends.length > 0 && <section class="card"><h2>Goals and plans</h2><ul class="cd-ends">{ends.map(e => <li key={e.id}><button type="button" onClick={() => go(e.page.id, e.id)}><Tile icon={e.page.icon} page={e.page.id} /><span>{e.title}<small>{fmtFull(e.to)}</small></span><DaysLeft to={e.to} from={e.from} /></button></li>)}</ul></section>}
      {view !== 'history' && !list.length && !ends.length && <Empty title="Nothing to count down to"><p>A trip, a birthday, a race. Add a date and watch it get closer.</p><button type="button" class="btn primary" onClick={fresh}>New countdown</button></Empty>}
      {view === 'history' && (past.length ? (
        <ul class="cd-past">
          {past.slice(0, 200).map(({ r, day }, i) => (
            <li key={`${r.id}${day}`} id={past.findIndex(p => p.r.id === r.id) === i ? `rec-${r.id}` : undefined} class={flash === r.id ? 'flash' : ''} onContextMenu={e => openMenu(e, menu(r, true), r.data.title)}>
              <div><b>{r.data.title}</b><small>{fmtFull(day)}{daysBetween(day, today.value) < 60 && `, ${relativeIn(day, today.value)}`}</small>{r.data.notes && <p class="cd-notes">{r.data.notes}</p>}</div>
              <button type="button" class="icon-btn" aria-label={`More for ${r.data.title}, ${fmtFull(day)}`} onClick={e => openMenu(e, menu(r, true), r.data.title)}><Icon of="dots" size={16} /></button>
            </li>
          ))}
        </ul>
      ) : <Empty title="No history yet"><p>Countdowns move here once their day has passed.</p></Empty>)}
      {edit && <Editor key={edit.id ?? 'new'} id={edit.id} start={edit.start} close={() => setEdit(null)} />}
    </>
  );
};

export default definePage({
  id: 'countdowns', title: 'Countdowns', icon, group: 'grow', position: 20, keywords: 'timer days until birthday holiday event', component: Page,
  kinds: { countdown: { label: 'Countdown', title: (d: Countdown) => d.title, text: (d: Countdown) => d.notes } },
  dates: countdownDates,
  addOnDay: { label: 'Countdown', run: (title, day) => { countdowns.add({ ...blankCountdown(today.peek()), title, day }); } },
  checkins: () => {
    const t = today.value;
    const last = history(now.value).find(({ r, day }) => day < t && daysBetween(day, t) <= 3 && r.data.reviewed !== day && r.data.repeat?.unit !== 'day');
    if (!last) return [];
    const { r, day } = last;
    return [{
      id: `after:${r.id}:${day}`, question: `How did "${r.data.title}" go?`, weight: 8, input: { type: 'text', placeholder: 'A line to remember it by' },
      save: a => countdowns.patch(r.id, { reviewed: day, notes: [countdowns.get(r.id)?.data.notes, `${fmtFull(day)}: ${a}`].filter(Boolean).join('\n') }),
    }];
  },
  widget: () => {
    const at = now.value;
    const next = upcoming(at).slice(0, 4);
    if (!next.length) return null;
    return (
      <section class="card"><h2><CardName>Countdowns</CardName></h2>
        <ul class="mini">{next.map(({ r, s }) => {
          const n = daysBetween(toDay(new Date(at)), s.day);
          return <li key={r.id}><button type="button" onClick={() => go('countdowns', r.id)}><b class="cd-chip">{s.here ? 'Now' : n <= 0 ? 'Today' : n}</b><span>{r.data.title}</span><small>{s.here ? '' : n <= 0 ? r.data.time : n === 1 ? 'day' : 'days'}</small></button></li>;
        })}</ul>
      </section>
    );
  },
});
