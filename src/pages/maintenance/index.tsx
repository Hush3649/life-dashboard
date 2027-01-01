import { useState } from 'preact/hooks';
import './style.css';
import { definePage } from '../../core/registry';
import { Icon } from '../../core/icons';
import { useJump } from '../../core/focus';
import { addDays, describeRepeat, fmtFull, isDay, relative, today, type Day, type Unit } from '../../core/dates';
import type { Rec } from '../../core/store';
import { Dialog, Empty, Field, openMenu, PageHead, Segmented, toast, toastDeleted, Toggle, type MenuItem } from '../../core/ui';
import { allJobs, jobDates, jobs, logs, logsOf, markDone, nextDue, putOff, stateOf, usualGap, type Job, type JobLog, type JobState } from './data';

const icon = 'wrench';

const blank = (t: Day): Job => ({ title: '', every: 3, unit: 'month', fixed: false, anchor: t, due: t, dueFor: null, notes: '', remind: 0 });
const IDEAS: [string, number, Unit][] = [['Change the water filter', 3, 'month'], ['Dentist check-up', 6, 'month'], ['Test the smoke alarms', 1, 'month'], ['Boiler service', 1, 'year'], ['Eye test', 2, 'year'], ['Wash the bedding', 2, 'week']];

const Editor = ({ rec, start, close }: { rec?: Rec<Job>; start: Job; close: () => void }) => {
  const latest = rec && logsOf(rec.id)[0];
  const shownDue = rec ? nextDue(rec.data, latest) : start.due;
  const [d, setD] = useState<Job>({ ...start, due: shownDue });
  const [every, setEvery] = useState(String(start.every));
  const [dueSet, setDueSet] = useState(!rec);
  const set = (x: Partial<Job>) => setD({ ...d, ...x });
  const n = Math.max(1, Math.min(999, Math.floor(+every) || 1));
  // Changing how often moves the next date with it, unless the date was typed in.
  const changed = !!rec && (n !== rec.data.every || d.unit !== rec.data.unit);
  const due = dueSet || !latest || !changed ? d.due : nextDue({ ...rec!.data, every: n, unit: d.unit, dueFor: null }, latest);
  const save = (e: Event) => {
    e.preventDefault();
    if (!d.title.trim()) return;
    const moved = !rec || due !== shownDue || (d.fixed && !rec.data.fixed);
    const data = { title: d.title.trim(), every: n, unit: d.unit, fixed: d.fixed, notes: d.notes.trim(), remind: d.remind, ...(moved ? { due, anchor: due, dueFor: latest?.id ?? null } : {}) };
    if (rec) jobs.patch(rec.id, data);
    else jobs.add({ ...d, ...data });
    close();
  };
  return (
    <Dialog title={rec ? 'Edit repeat job' : 'New repeat job'} onClose={close}>
      <form onSubmit={save}>
        <Field label="What needs doing?"><input autofocus={!rec} required value={d.title} onInput={e => set({ title: e.currentTarget.value })} /></Field>
        <div class="row">
          <Field label="Every"><input type="number" inputMode="numeric" min={1} max={999} required value={every} onInput={e => setEvery(e.currentTarget.value)} /></Field>
          <Field label="Days, weeks, months or years"><select value={d.unit} onChange={e => set({ unit: e.currentTarget.value as Unit })}>{(['day', 'week', 'month', 'year'] as const).map(u => <option key={u} value={u}>{n === 1 ? u : `${u}s`}</option>)}</select></Field>
        </div>
        <div class="row">
          <Field label="Next due"><input type="date" required value={due} onInput={e => { if (isDay(e.currentTarget.value)) { setDueSet(true); set({ due: e.currentTarget.value }); } }} /></Field>
          <Field label="Remind me"><select value={d.remind === null ? '' : String(d.remind)} onChange={e => set({ remind: e.currentTarget.value === '' ? null : +e.currentTarget.value })}>
            <option value="">Never</option><option value="0">On the day</option><option value="1">The day before</option><option value="3">3 days before</option><option value="7">A week before</option><option value="30">30 days before</option></select></Field>
        </div>
        <Toggle label="Keep to fixed dates" hint="On for an MOT or a service. Off for a filter, where the next one counts from when you last did it." on={d.fixed} set={fixed => set({ fixed })} />
        <Field label="Notes"><textarea rows={3} placeholder="Part number, phone number, where the spares are" value={d.notes} onInput={e => set({ notes: e.currentTarget.value })} /></Field>
        <footer>
          {rec && <button type="button" class="btn danger" onClick={() => { removeJob(rec); close(); }}>Delete</button>}
          <button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button>
        </footer>
      </form>
    </Dialog>
  );
};
const removeJob = (r: Rec<Job>) => { jobs.remove(r.id); toastDeleted(r.data.title, r.id); };
const removeLog = (id: string) => { logs.remove(id); toastDeleted('History entry', id); };
const doneToday = (r: Rec<Job>) => {
  const id = markDone(r.id, today.peek());
  if (id) toast(`Done. Next one ${relative(stateOf(r, today.peek()).due, today.peek()).replace(/^To/, 't')}`, { label: 'Undo', run: () => logs.remove(id) });
};

/** Add or look back over the times one job was done. */
const HistoryDialog = ({ r, close }: { r: Rec<Job>; close: () => void }) => {
  const t = today.value;
  const [day, setDay] = useState(t);
  const [note, setNote] = useState('');
  const s = stateOf(r, t);
  const gap = usualGap(s.history);
  return (
    <Dialog title={r.data.title} onClose={close}>
      <p class="muted">{describeRepeat(r.data)}. Next due {fmtFull(s.due)}.{gap !== null && ` You usually do it every ${gap} days.`}</p>
      <form onSubmit={e => { e.preventDefault(); if (isDay(day) && day <= t) { markDone(r.id, day, note); setNote(''); setDay(t); toast('Added to the history'); } }}>
        <div class="row">
          <Field label="Done on"><input type="date" required max={t} value={day} onInput={e => setDay(e.currentTarget.value)} /></Field>
          <Field label="Note (optional)"><input value={note} onInput={e => setNote(e.currentTarget.value)} /></Field>
        </div>
        <button class="btn primary mt-log">Log it</button>
      </form>
      {s.history.length ? <LogList list={s.history} /> : <p class="muted">Not done yet. You can add earlier dates too.</p>}
    </Dialog>
  );
};
const LogEditor = ({ l, close }: { l: Rec<JobLog>; close: () => void }) => {
  const [day, setDay] = useState(l.data.day), [note, setNote] = useState(l.data.note), t = today.value;
  return (
    <Dialog title="Change this entry" onClose={close}>
      <form onSubmit={e => { e.preventDefault(); if (isDay(day) && day <= t) { logs.patch(l.id, { day, note: note.trim() }); close(); } }}>
        <div class="row">
          <Field label="Done on"><input type="date" required max={t} value={day} onInput={e => setDay(e.currentTarget.value)} /></Field>
          <Field label="Note (optional)"><input value={note} onInput={e => setNote(e.currentTarget.value)} /></Field>
        </div>
        <footer><button type="button" class="btn danger" onClick={() => { removeLog(l.id); close(); }}>Delete</button><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};
const LogList = ({ list, names, flash, open }: { list: Rec<JobLog>[]; names?: boolean; flash?: string; open?: (job: string) => void }) => {
  const [edit, setEdit] = useState<Rec<JobLog> | null>(null);
  return (
  <>{edit && <LogEditor key={edit.id} l={edit} close={() => setEdit(null)} />}
  <ul class="mt-logs">
    {list.slice(0, 300).map(l => {
      const title = jobs.get(l.data.job)?.data.title ?? l.data.title;
      return (
        <li key={l.id} id={names ? `rec-${l.id}` : undefined} class={flash === l.id ? 'flash' : ''}>
          <div>{names && <button type="button" class="mt-title" onClick={() => open?.(l.data.job)}>{title}</button>}<span class={names ? 'muted' : ''}>{fmtFull(l.data.day)}</span>{l.data.note && <small>{l.data.note}</small>}</div>
          <button type="button" class="icon-btn" aria-label={`Edit ${title}, ${fmtFull(l.data.day)}`} title="Edit" onClick={() => setEdit(l)}><Icon of="pencil" size={14} /></button>
          <button type="button" class="icon-btn" aria-label={`Delete ${title}, ${fmtFull(l.data.day)}`} title="Delete" onClick={() => removeLog(l.id)}><Icon of="trash" size={14} /></button>
        </li>
      );
    })}
  </ul></>
  );
};

const dueText = (s: JobState, t: Day) => (s.left < 0 ? `${-s.left} ${s.left === -1 ? 'day' : 'days'} overdue` : s.left === 0 ? 'Due today' : s.left === 1 ? 'Due tomorrow' : s.left < 7 ? `Due ${relative(s.due, t)}` : s.left <= 60 ? `Due in ${s.left} days` : `Due ${fmtFull(s.due)}`);
const Page = () => {
  const t = today.value;
  const [view, setView] = useState<'due' | 'history'>('due');
  const [edit, setEdit] = useState<{ rec?: Rec<Job>; start: Job } | null>(null);
  const [look, setLook] = useState<string | null>(null);
  const { flash } = useJump(id => {
    if (jobs.get(id)) { setView('due'); return id; }
    if (logs.get(id)) { setView('history'); return id; }
    return null;
  });
  const all = allJobs(t);
  const history = logs.all.filter(l => jobs.get(l.data.job)).sort((a, b) => b.data.day.localeCompare(a.data.day) || b.createdAt - a.createdAt);
  const menu = (s: JobState): MenuItem[] => [
    { label: 'Done today', run: () => doneToday(s.r) },
    { label: 'History and earlier dates', run: () => setLook(s.r.id) },
    { label: 'Put off', children: [['1 week', 7], ['2 weeks', 14], ['1 month', 30]].map(([label, n]) => ({ label: `${label}`, run: () => { const base = s.due > t ? s.due : t; putOff(s.r.id, addDays(base, +n)); } })) },
    { label: 'Edit', run: () => setEdit({ rec: s.r, start: s.r.data }) },
    { label: 'Delete', danger: true, run: () => removeJob(s.r) },
  ];
  const group = (title: string, list: JobState[]) => list.length > 0 && (
    <section class="mt-group" key={title}>
      <h2>{title} <small>{list.length}</small></h2>
      <ul>
        {list.map(s => (
          <li key={s.r.id} id={`rec-${s.r.id}`} class={`mt ${s.stage} ${flash === s.r.id ? 'flash' : ''}`} onContextMenu={e => openMenu(e, menu(s), s.r.data.title)}>
            <div class="mt-main">
              <button type="button" class="mt-title" onClick={() => setLook(s.r.id)}>{s.r.data.title}</button>
              <p class="mt-due">{dueText(s, t)}</p>
              <p class="meta"><span>{describeRepeat(s.r.data)}</span><span>{s.history[0] ? `Last done ${relative(s.history[0].data.day, t).replace(/^(T|Y)/, c => c.toLowerCase())}` : 'Not done yet'}</span>{s.r.data.notes && <span class="clip">{s.r.data.notes}</span>}</p>
            </div>
            <div class="mt-bar" aria-hidden="true"><i style={{ width: `${Math.round(s.used * 100)}%` }} /></div>
            <button type="button" class="btn" aria-label={`Done: ${s.r.data.title}`} onClick={() => doneToday(s.r)}><Icon of="check" size={14} />Done</button>
            <button type="button" class="icon-btn" aria-label={`More for ${s.r.data.title}`} onClick={e => openMenu(e, menu(s), s.r.data.title)}><Icon of="dots" size={16} /></button>
          </li>
        ))}
      </ul>
    </section>
  );
  const looking = look ? jobs.get(look) : undefined;
  return (
    <>
      <PageHead title="Maintenance"><button type="button" class="btn primary" onClick={() => setEdit({ start: blank(t) })}><Icon of="plus" size={12} />New job</button></PageHead>
      <Segmented label="View" value={view} set={setView} options={[{ value: 'due', label: 'What is due' }, { value: 'history', label: 'History' }]} />
      {view === 'due' && <>{group('Overdue', all.filter(s => s.stage === 'overdue'))}{group('Due soon', all.filter(s => s.stage === 'soon'))}{group('Later', all.filter(s => s.stage === 'later'))}</>}
      {view === 'due' && all.length > 0 && all.every(s => s.stage === 'later') && <p class="muted">Nothing needs doing right now.</p>}
      {view === 'due' && !all.length && (
        <Empty title="Things that come round again"><p>Filters, check-ups, services. Say how often, and this keeps track. Start with one of these:</p>
          <div class="mt-ideas">{IDEAS.map(([title, every, unit]) => <button type="button" class="chip" key={title} onClick={() => setEdit({ start: { ...blank(t), title, every, unit } })}>{title}</button>)}</div></Empty>
      )}
      {view === 'history' && (history.length ? <LogList list={history} names flash={flash} open={setLook} /> : <Empty title="No history yet"><p>Each time you mark a job done, the date is kept here.</p></Empty>)}
      {looking && <HistoryDialog r={looking} close={() => setLook(null)} />}
      {edit && <Editor key={edit.rec?.id ?? 'new'} rec={edit.rec} start={edit.start} close={() => setEdit(null)} />}
    </>
  );
};

export default definePage({
  id: 'maintenance', title: 'Maintenance', icon, group: 'home', position: 10, keywords: 'repeat recurring filter dentist service chores', component: Page,
  kinds: {
    maintenance: { label: 'Repeat job', title: (d: Job) => d.title, text: (d: Job) => d.notes },
    'maintenance-log': { label: 'Job history', title: (d: JobLog) => (d.day ? `${d.title}, done ${fmtFull(d.day)}` : ''), text: (d: JobLog) => d.note },
  },
  badge: () => allJobs(today.value).filter(s => s.left <= 0).length,
  dates: (from, to) => jobDates(from, to, today.value, removeLog),
  addOnDay: { label: 'Repeat job, every 3 months', run: (title, day) => { jobs.add({ ...blank(day), title }); } },
  checkins: () => {
    const t = today.value;
    const s = allJobs(t).find(x => x.left <= 0);
    if (!s) return [];
    return [{
      id: `due:${s.r.id}`, question: `Have you done "${s.r.data.title}"?`, weight: 15,
      input: { type: 'choice', options: [{ label: 'Yes, today', value: 'done' }, { label: 'Yesterday', value: 'yesterday' }, { label: 'Put off a week', value: 'later' }] },
      save: a => {
        if (a === 'done') markDone(s.r.id, t);
        if (a === 'yesterday') markDone(s.r.id, addDays(t, -1));
        if (a === 'later') putOff(s.r.id, addDays(t, 7));
      },
    }];
  },
});
