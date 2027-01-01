import { useEffect, useState } from 'preact/hooks';
import { definePage, type Answer } from '../../core/registry';
import { Icon } from '../../core/icons';
import { patchMany, type Rec } from '../../core/store';
import { reorder } from '../../core/order';
import { addDays, daysBetween, fmtFull, fmtShort, today, weekStart, type Day } from '../../core/dates';
import { clearFocus, go, route } from '../../core/nav';
import { CardName, confirmBox, Dialog, Empty, Field, openMenu, PageHead, toastDeleted, useSortable, type MenuItem } from '../../core/ui';
import { addNotTodo, addSlip, lastBadge, nextBadge, notTodos, slips, slipsOf, sortedNotTodos, streakOf, sweepNotTodos, type NotTodo } from './data';
import './style.css';

const icon = 'ban';
const plural = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

const Editor = ({ rec, close }: { rec?: Rec<NotTodo>; close: () => void }) => {
  const [d, setD] = useState({ title: rec?.data.title ?? '', why: rec?.data.why ?? '', start: rec?.data.start ?? today.peek() });
  const set = (x: Partial<typeof d>) => setD({ ...d, ...x });
  return (
    <Dialog title={rec ? 'Edit' : 'Something to stop'} onClose={close}>
      <form onSubmit={e => { e.preventDefault(); if (!d.title.trim()) return; if (rec) notTodos.patch(rec.id, { ...d, title: d.title.trim() }); else addNotTodo(d.title, { why: d.why, start: d.start }); close(); }}>
        <Field label="I want to stop"><input autofocus required placeholder="Scrolling in bed" value={d.title} onInput={e => set({ title: e.currentTarget.value })} /></Field>
        <Field label="Why, or what to do instead (optional)"><input value={d.why} onInput={e => set({ why: e.currentTarget.value })} /></Field>
        <Field label="Clean since"><input type="date" required max={today.value} value={d.start} onInput={e => { const v = e.currentTarget.value; if (v && v <= today.peek()) set({ start: v }); }} /></Field>
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};
const EarlierSlip = ({ rec, close }: { rec: Rec<NotTodo>; close: () => void }) => {
  const [day, setDay] = useState(rec.data.start < today.peek() ? addDays(today.peek(), -1) : today.peek());
  const ok = day >= rec.data.start && day <= today.value;
  return (
    <Dialog title="Which day did you slip?" onClose={close}>
      <form onSubmit={e => { e.preventDefault(); if (ok) { addSlip(rec, day); close(); } }}>
        <Field label="Day" hint="Your count restarts from that day."><input type="date" required min={rec.data.start} max={today.value} value={day} onInput={e => setDay(e.currentTarget.value)} /></Field>
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary" disabled={!ok}>Save</button></footer>
      </form>
    </Dialog>
  );
};
/** Every slip so far, for putting right one logged by mistake or on the wrong day. */
const Slips = ({ rec, add, close }: { rec: Rec<NotTodo>; add: () => void; close: () => void }) => {
  const t = today.value, list = slips.all.filter(s => s.data.habit === rec.id).sort((a, b) => b.data.day.localeCompare(a.data.day));
  return (
    <Dialog title={`Slips: ${rec.data.title}`} onClose={close}>
      <ul class="lines">{list.map(s => (
        <li class="line" key={s.id}><input type="date" aria-label={`Slipped on ${fmtFull(s.data.day)}`} required min={rec.data.start} max={t} value={s.data.day} onChange={e => { const day = e.currentTarget.value; if (day && day >= rec.data.start && day <= t) slips.patch(s.id, { day }); else e.currentTarget.value = s.data.day; }} />
          <button type="button" class="icon-btn" aria-label={`Delete the slip on ${fmtFull(s.data.day)}`} title="Delete" onClick={() => { slips.remove(s.id); toastDeleted('Slip', s.id); }}><Icon of="trash" size={14} /></button></li>
      ))}</ul>
      <p class="muted">{list.length ? 'Changing or deleting one works your streak out again.' : 'No slips logged.'}</p>
      <footer><button type="button" class="btn" onClick={add}>Add one</button><button type="button" class="btn primary" onClick={close}>Done</button></footer>
    </Dialog>
  );
};
const askSlip = async (r: Rec<NotTodo>) => {
  const { days, best } = streakOf(r, today.peek());
  if (await confirmBox({ title: `Did you slip on "${r.data.title}"?`, body: `${days ? `Your ${plural(days)} clean ${days === 1 ? 'goes' : 'go'} back to zero.` : 'Your count stays at zero.'} Your best streak of ${plural(best)} is kept.`, yes: 'Yes, I slipped', danger: true })) addSlip(r);
};

const WEEKS = 16;
/** One square per day, one column per week, Monday at the top. */
const Grid = ({ r, t }: { r: Rec<NotTodo>; t: Day }) => {
  const from = addDays(weekStart(t), -7 * (WEEKS - 1));
  const bad = new Set(slipsOf(r.id));
  const count = [...bad].filter(d => d >= from).length;
  return (
    <div class="clean-grid" role="img" aria-label={`Last ${WEEKS} weeks: slipped on ${plural(count)}`}>
      {Array.from({ length: daysBetween(from, t) + 1 }, (_, i) => {
        const d = addDays(from, i), state = d < r.data.start ? 'before' : bad.has(d) ? 'slip' : 'clean';
        return <i key={d} class={state} title={`${fmtShort(d)}${state === 'before' ? '' : state === 'slip' ? ': slipped' : ': clean'}`} />;
      })}
    </div>
  );
};
const Row = ({ r, edit, earlier, look, flash, sortable }: { r: Rec<NotTodo>; edit: () => void; earlier: () => void; look: () => void; flash: boolean; sortable: boolean }) => {
  const t = today.value, { days, best, since } = streakOf(r, t), next = nextBadge(days), prev = lastBadge(days);
  const on = Math.floor(((days - prev) / (next - prev)) * 10);
  const items: MenuItem[] = [
    { label: 'Edit', run: edit },
    { label: 'I slipped on another day', run: earlier },
    { label: 'Change my slips', off: !slipsOf(r.id).length, run: look },
    { label: 'Delete', danger: true, run: () => { notTodos.remove(r.id); toastDeleted('Not-to-do', r.id); } },
  ];
  return (
    <li id={`rec-${r.id}`} class={`habit ${flash ? 'flash' : ''}`} data-sort-id={sortable ? r.id : undefined} onContextMenu={e => openMenu(e, items, r.data.title)}>
      <div class="habit-count"><b>{days}</b><small>clean {days === 1 ? 'day' : 'days'}</small></div>
      <div class="habit-main">
        <div class="habit-title">{sortable && <span class="grip" data-grip aria-hidden="true"><Icon of="grip" size={14} /></span>}<button type="button" onClick={edit}>{r.data.title}</button></div>
        {r.data.why && <p class="muted">{r.data.why}</p>}
        <p class="meta"><span>Best {plural(best)}</span><span>Since {fmtFull(since)}</span></p>
        <div class="habit-next"><div class="meter" role="img" aria-label={`${days} of ${next} days`}>{Array.from({ length: 10 }, (_, i) => <i key={i} class={i < on ? 'on' : ''} />)}</div><small>{next - days} to the {next}-day mark</small></div>
      </div>
      <Grid r={r} t={t} />
      <div class="habit-actions"><button type="button" class="btn" aria-label={`I slipped: ${r.data.title}`} onClick={() => void askSlip(r)}>I slipped</button><button type="button" class="icon-btn" aria-label={`More for ${r.data.title}`} onClick={e => openMenu(e, items, r.data.title)}><Icon of="dots" size={16} /></button></div>
    </li>
  );
};

const Page = () => {
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [earlier, setEarlier] = useState<string | null>(null), [looking, setLooking] = useState<string | null>(null);
  const [flash, setFlash] = useState('');
  const list = sortedNotTodos();
  const focus = route.value.focus;
  useEffect(sweepNotTodos, []);
  useEffect(() => {
    if (!focus) return;
    clearFocus();
    if (!notTodos.get(focus)) return;
    setFlash(focus);
    setTimeout(() => document.getElementById(`rec-${focus}`)?.scrollIntoView({ block: 'center' }), 30);
    setTimeout(() => setFlash(''), 1800);
  }, [focus]);
  const ref = useSortable((id, _l, i) => patchMany(reorder(sortedNotTodos(), id, i)));
  const rec = editing && editing !== 'new' ? notTodos.get(editing) : undefined;
  const looked = looking ? notTodos.get(looking) : undefined;
  const slipping = earlier ? notTodos.get(earlier) : undefined;
  return (
    <>
      <PageHead title="Not to do"><button type="button" class="btn primary" onClick={() => setEditing('new')}><Icon of="plus" size={12} />Something to stop</button></PageHead>
      <ul class="habits" ref={ref} data-sort-list="not-todo">{list.map(r => <Row key={r.id} r={r} edit={() => setEditing(r.id)} earlier={() => setEarlier(r.id)} look={() => setLooking(r.id)} flash={flash === r.id} sortable={list.length > 1} />)}</ul>
      {list.length > 0 && <p class="legend"><span><i class="k-day clean" />Clean day</span><span><i class="k-day slip" />Slipped</span></p>}
      {!list.length && <Empty title="Nothing to stop yet"><p>Name something you want to do less of. It counts the clean days for you.</p></Empty>}
      {(editing === 'new' || rec) && <Editor key={editing} rec={rec} close={() => setEditing(null)} />}
      {slipping && <EarlierSlip key={slipping.id} rec={slipping} close={() => setEarlier(null)} />}
      {looked && <Slips rec={looked} add={() => { setLooking(null); setEarlier(looked.id); }} close={() => setLooking(null)} />}
    </>
  );
};
const Widget = () => {
  const t = today.value, list = sortedNotTodos();
  if (!list.length) return null;
  return (
    <section class="card mini">
      <h2><CardName>Clean days</CardName></h2>
      <ul>{list.slice(0, 5).map(r => <li key={r.id}><button type="button" onClick={() => go('not-todo', r.id)}><span>{r.data.title}</span><b>{streakOf(r, t).days}</b></button></li>)}</ul>
    </section>
  );
};

export default definePage({
  id: 'not-todo', title: 'Not to do', icon, group: 'grow', position: 2, keywords: 'stop quit habits clean days streak slipped', component: Page, widget: Widget,
  kinds: {
    'not-todo': { label: 'Not-to-do', title: (d: NotTodo) => d.title, text: (d: NotTodo) => d.why },
    'not-todo-slip': { label: 'Slip', title: () => 'Slip', hidden: true },
  },
  // A short-lived inbox line when a streak reaches a mark worth noticing.
  notices: () => sortedNotTodos().flatMap(r => {
    const { days, since } = streakOf(r, today.value), mark = lastBadge(days);
    return mark >= 3 && days - mark < 3 ? [{ key: `${r.id}:${since}:${mark}`, title: `${mark} clean days: ${r.data.title}`, since: addDays(since, mark), recordId: r.id }] : [];
  }),
  // One question a day, taking turns through the list.
  checkins: () => {
    const t = today.value, list = sortedNotTodos().filter(r => r.data.start < t && !slipsOf(r.id).includes(t));
    const r = list[daysBetween('2027-01-01', t) % list.length];
    return r ? [{
      id: 'clean', question: `Still clear of "${r.data.title}"?`, weight: 8,
      input: { type: 'choice' as const, options: [{ label: 'Yes, still clean', value: 'yes' }, { label: 'I slipped', value: 'slip' }] },
      save: (a: Answer) => { if (a === 'slip') addSlip(r); },
    }] : [];
  },
  quickAdd: [{ label: 'Add something to stop', run: text => { addNotTodo(text); } }],
});
