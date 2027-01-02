import { useEffect, useState } from 'preact/hooks';
import { definePage, getPage } from '../../core/registry';
import { Icon } from '../../core/icons';
import { Parts } from '../../core/Parts';
import { patchMany, type Rec } from '../../core/store';
import { reorder } from '../../core/order';
import { addDays, addMonths, fmtFull, fmtLong, fmtMonth, fmtShort, fmtWeekday, fromDay, monthStart, today, weekStart, type Day } from '../../core/dates';
import { clearFocus, go, route } from '../../core/nav';
import { CardName, Dialog, Empty, Field, openMenu, PageHead, Segmented, Tile, toast, toastDeleted, useSortable, type MenuItem, useCardView } from '../../core/ui';
import { sleeps, steps, workouts } from '../fitness/data';
import { placeName, placeOf } from '../goals/data';
import { addHabit, archivedHabits, autoText, dayIs, habits, habitsOn, habitWeek, historyOf, isDone, lastWeeks, liveHabits, planText, runOf, setHabit, share, sum, sweepHabits, weekDays, type DayIs, type Habit } from './data';
import { allTracks, changeText, keeping, setKeeping, toneOf, tracks, wordFor, type Track } from './keeping';
import { Editor } from './Editor';
import { dayMenu, HabitTicks } from './Ticks';
import './habits.css';

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const SAY: Record<DayIs, string> = { done: 'done', skip: 'skipped', missed: 'missed', open: 'not done yet', off: 'not done', later: 'still to come' };

const Cell = ({ r, day, label }: { r: Rec<Habit>; day: Day; label?: string }) => {
  const t = today.value, is = dayIs(r, day, t), auto = historyOf(r.id).auto.get(day);
  return (
    <button type="button" class={`hab-cell is-${is} ${day === t ? 'hab-now' : ''}`} disabled={is === 'later'} aria-pressed={is === 'done'} aria-label={`${r.data.title}, ${fmtLong(day)}: ${SAY[is]}`} title={is === 'done' && auto ? auto : undefined}
      onClick={() => setHabit(r, day, is !== 'done')} onContextMenu={e => { if (is !== 'later') openMenu(e, dayMenu(r, day), fmtLong(day)); }}>
      {label && is !== 'done' && is !== 'skip' ? <span>{label}</span> : is === 'done' ? <Icon of="check" size={16} /> : is === 'skip' ? <Icon of="minus" size={14} /> : null}
    </button>
  );
};
const Week = ({ r, week }: { r: Rec<Habit>; week: Day }) => <div class="hab-week">{weekDays(week).map(d => <Cell key={d} r={r} day={d} label={fmtWeekday(d)[0]} />)}</div>;

/* ---------- One habit ---------- */
const Detail = ({ r, edit, close }: { r: Rec<Habit>; edit: () => void; close: () => void }) => {
  const t = today.value, [month, setMonth] = useState(monthStart(t));
  const run = runOf(r, t), four = share(sum(lastWeeks(t, 4).map(w => habitWeek(r, w, t))));
  const end = addDays(addMonths(month, 1), -1), lead = (fromDay(month).getDay() + 6) % 7;
  const days = Array.from({ length: fromDay(end).getDate() }, (_, i) => addDays(month, i));
  const why = days.filter(d => isDone(r.id, d) && historyOf(r.id).auto.has(d)).slice(-4).reverse();
  return (
    <Dialog title={r.data.title} onClose={close}>
      <p class="muted">{planText(r.data.plan)}{r.data.auto && `. Ticks itself ${autoText(r.data.auto)}`}.{r.data.why && ` ${r.data.why}`}</p>
      <div class="hab-figures">
        <div><b class="figure">{run.now}</b><small>{run.unit}{run.now === 1 ? '' : 's'} in a row</small></div>
        <div><b class="figure">{run.best}</b><small>best</small></div>
        <div><b class="figure">{four === null ? '–' : `${Math.round(four * 100)}%`}</b><small>last 4 weeks</small></div>
      </div>
      <div class="hab-month-head"><button type="button" class="icon-btn" aria-label="Month before" onClick={() => setMonth(addMonths(month, -1))}><Icon of="left" /></button><h3 aria-live="polite">{fmtMonth(month)}</h3><button type="button" class="icon-btn" aria-label="Month after" disabled={month >= monthStart(t)} onClick={() => setMonth(addMonths(month, 1))}><Icon of="right" /></button></div>
      <div class="hab-month">{weekDays(weekStart(t)).map(d => <small key={d} aria-hidden="true">{fmtWeekday(d)[0]}</small>)}{Array.from({ length: lead }, (_, i) => <i key={`x${i}`} />)}{days.map(d => <Cell key={d} r={r} day={d} label={String(fromDay(d).getDate())} />)}</div>
      {why.length > 0 && <ul class="lines">{why.map(d => <li class="line" key={d}><Icon of="zap" size={14} /><span class="hab-grow">{historyOf(r.id).auto.get(d)}</span><small>{fmtShort(d)}</small></li>)}</ul>}
      <p class="muted">Counted from {fmtFull(r.data.start)}. Right click a day, or hold it on your phone, to skip it without breaking your streak.</p>
      <footer><button type="button" class="btn" onClick={edit}>Edit</button><button type="button" class="btn primary" onClick={close}>Done</button></footer>
    </Dialog>
  );
};

/* ---------- The list ---------- */
const archive = (r: Rec<Habit>) => { habits.patch(r.id, { archived: today.peek() }); toast(`${r.data.title} archived`, { label: 'Undo', run: () => habits.patch(r.id, { archived: null }) }); };
const habitMenu = (r: Rec<Habit>, open: () => void, edit: () => void): MenuItem[] => [
  { label: 'See its history', icon: 'calendar', run: open }, { label: 'Edit', icon: 'pencil', run: edit },
  { label: 'Archive', icon: 'inbox', run: () => archive(r) },
  { label: 'Delete', danger: true, run: () => { habits.remove(r.id); toastDeleted('Habit', r.id); } },
];
const Row = ({ r, week, open, edit, flash }: { r: Rec<Habit>; week: Day; open: () => void; edit: () => void; flash: boolean }) => {
  const t = today.value, run = runOf(r, t), s = habitWeek(r, week, t), d = r.data, p = placeOf(d.at);
  const items = () => habitMenu(r, open, edit);
  return (
    <li id={`rec-${r.id}`} class={`hab-row ${flash ? 'flash' : ''}`} data-sort-id={r.id} onContextMenu={e => openMenu(e, items(), d.title)}>
      <span class="grip" data-grip aria-hidden="true"><Icon of="grip" size={14} /></span>
      <Tile icon={d.icon} page="habits" />
      <button type="button" class="hab-name" onClick={open}><b>{d.title}</b><small>{d.auto && <Icon of="zap" size={12} />}{d.plan.on === 'week' ? `${s.kept} of ${d.plan.times} this week` : planText(d.plan)}{run.now > 1 && `, ${run.now} ${run.unit}s in a row`}{p && `, for ${placeName(p)}`}</small></button>
      <Week r={r} week={week} />
      <button type="button" class="icon-btn" aria-label={`More for ${d.title}`} onClick={e => openMenu(e, items(), d.title)}><Icon of="dots" size={16} /></button>
    </li>
  );
};

/** Starting points, with the ones that existing records can already tick first. */
const ideas = (): Partial<Habit>[] => {
  const ran = workouts.all.some(w => w.data.sport === 'run'), from = { start: addDays(weekStart(today.value), -21) };
  const list: Partial<Habit>[] = [
    ...(ran ? [{ title: 'Go for a run', icon: 'footprints', plan: { on: 'week' as const, times: 2 }, auto: { by: 'workout' as const, sport: 'run' as const, minutes: null, km: null }, ...from }] : []),
    ...(steps.all.length ? [{ title: 'Reach my steps', icon: 'activity', auto: { by: 'steps' as const, least: null }, ...from }] : []),
    { title: 'Write in the diary', icon: 'note', plan: { on: 'week', times: 3 }, auto: { by: 'note', type: 'any' } },
    ...(!sleeps.all.length ? [] : [{ title: 'A full night\'s sleep', icon: 'bed', auto: { by: 'sleep' as const, hours: null }, ...from }]),
    { title: 'Move a goal forward', icon: 'target', plan: { on: 'week', times: 3 }, auto: { by: 'task', at: null } },
    { title: 'Read ten pages', icon: 'book-open' }, { title: 'Drink enough water', icon: 'heart-pulse' }, { title: 'Phone away by ten', icon: 'moon' },
  ];
  const have = new Set(habits.all.map(r => r.data.title));
  return list.filter(i => !have.has(i.title!));
};

const List = ({ edit }: { edit: (r: Rec<Habit> | Partial<Habit>) => void }) => {
  const t = today.value, now = weekStart(t), [week, setWeek] = useState(now), [open, setOpen] = useState<string | null>(null), [flash, setFlash] = useState('');
  const focus = route.value.focus;
  useEffect(() => { if (focus && habits.get(focus)) { setOpen(focus); setFlash(focus); clearFocus(); } }, [focus]);
  const list = liveHabits(), old = archivedHabits(), openRec = open ? habits.all.find(r => r.id === open) : undefined;
  const ref = useSortable((id, _l, i) => patchMany(reorder(liveHabits(), id, i)));
  const todays = habitsOn(t).filter(r => r.data.plan.on === 'days' || isDone(r.id, t)), done = todays.filter(r => isDone(r.id, t)).length, more = ideas().slice(0, list.length ? 4 : 8);
  return (
    <>
      <Parts page="habits" list={[
      list.length > 0 && { id: 'week', title: 'Your week', el: <section class="card hab-card">
        <header class="hab-head"><h2>{week === now ? 'This week' : `${fmtShort(week)} to ${fmtShort(addDays(week, 6))}`}</h2>
          {week === now && todays.length > 0 && <span class="muted">{done} of {todays.length} done today</span>}
          <button type="button" class="icon-btn" aria-label="Week before" onClick={() => setWeek(addDays(week, -7))}><Icon of="left" /></button>
          <button type="button" class="icon-btn" aria-label="Week after" disabled={week >= now} onClick={() => setWeek(addDays(week, 7))}><Icon of="right" /></button>
        </header>
        <ul class="hab-list" ref={ref} data-sort-list="habits">{list.map(r => <Row key={r.id} r={r} week={week} open={() => setOpen(r.id)} edit={() => edit(r)} flash={flash === r.id} />)}</ul>
      </section> },
      !list.length && { id: 'none', title: 'No habits yet', el: <Empty title="No habits yet"><p>Pick one to start with, or add your own. Some tick themselves.</p></Empty> },
      more.length > 0 && { id: 'ideas', title: 'Habits you could add', el: <section class="card hab-card"><h2>{list.length ? 'You could add' : 'Good ones to start with'}</h2>
        <div class="hab-ideas">{more.map(i => <button type="button" key={i.title} onClick={() => { const r = addHabit(i.title!, i); toast(`${i.title} added`, { label: 'Change it', run: () => edit(r) }); }}><Tile icon={i.icon!} page="habits" /><span><b>{i.title}</b><small>{planText(i.plan ?? { on: 'days', days: [0, 1, 2, 3, 4, 5, 6] })}{i.auto && `, ticks itself ${autoText(i.auto)}`}</small></span><Icon of="plus" size={16} /></button>)}</div></section> },
      ]} />
      {old.length > 0 && <details class="done-list"><summary>Archived ({old.length})</summary><ul class="lines">{old.map(r => <li class="line" key={r.id} data-rec={r.id}><Icon of={r.data.icon} size={16} /><button type="button" onClick={() => setOpen(r.id)}><span>{r.data.title}</span><small>since {fmtShort(r.data.archived!)}</small></button><button type="button" class="link" aria-label={`Bring back ${r.data.title}`} onClick={() => habits.patch(r.id, { archived: null })}>Bring back</button></li>)}</ul></details>}
      {openRec && <Detail key={openRec.id} r={openRec} close={() => setOpen(null)} edit={() => { setOpen(null); edit(openRec); }} />}
    </>
  );
};

/* ---------- Keeping up ---------- */
const pct = (n: number) => `${Math.round(n * 100)}%`;
const iconOf = (x: Track) => ({ habits: 'badge-check', writing: 'note', plan: 'route', steps: 'footprints', sleep: 'bed', priorities: 'flag' })[x.id] ?? getPage(x.page)!.icon;
/** Eight small bars, one a week. A week with nothing to keep is left out, not drawn as zero. */
const Bars = ({ x }: { x: Track }) => (
  <div class="keep-bars" role="img" aria-label={`${x.name}, week by week: ${x.weeks.map(w => `${fmtShort(w.week)} ${w.aimed ? `${w.kept} of ${w.aimed}` : 'nothing'}`).join(', ')}`}>
    {x.weeks.map((w, i) => <span key={w.week} class={w.aimed ? '' : 'none'} title={`Week of ${fmtShort(w.week)}: ${w.aimed ? `${w.kept} of ${w.aimed}` : 'nothing to keep'}`}><i style={{ height: w.aimed ? `${Math.max(6, (w.kept / w.aimed) * 100)}%` : 0 }} class={i > 3 ? 'late' : ''} /></span>)}
  </div>
);
/** The one sentence that says how it is going. */
const summary = (list: Track[]) => {
  const on = list.filter(x => x.now !== null).sort((a, b) => b.now! - a.now!), good = on.filter(x => x.now! >= 0.8).length, last = on.at(-1);
  if (!last) return 'Not enough to go on yet. Give it a few days.';
  const drop = on.filter(x => x.before !== null && x.before - x.now! >= 0.15).sort((a, b) => (b.before! - b.now!) - (a.before! - a.now!))[0];
  const rest = last.now! >= 0.8 ? 'Everything is where you want it.' : drop ? `${drop.name} has dropped the most.` : `${last.name} could do with the most care.`;
  return `On top of ${good} of ${on.length}. ${rest}`;
};
const AimBox = ({ x, close }: { x: Track; close: () => void }) => {
  const [v, setV] = useState(String(x.edit!.value)), ok = +v > 0 && +v <= x.edit!.max;
  return <Dialog title={x.name} onClose={close}><form onSubmit={e => { e.preventDefault(); if (ok) { x.edit!.set(+v); close(); } }}><Field label={x.edit!.label}><input type="number" autofocus required min={x.id === 'sleep' ? 0.5 : 1} max={x.edit!.max} step={x.id === 'sleep' ? 0.25 : 1} value={v} onInput={e => setV(e.currentTarget.value)} /></Field><footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary" disabled={!ok}>Save</button></footer></form></Dialog>;
};
const Keeping = () => {
  const t = today.value, all = allTracks(t), off = keeping().hidden, list = all.filter(x => !off.includes(x.id)), hidden = all.filter(x => off.includes(x.id));
  const [aim, setAim] = useState<string | null>(null), aimed = all.find(x => x.id === aim);
  const menu = (x: Track): MenuItem[] => [
    { label: `Open ${getPage(x.page)!.title}`, icon: 'arrow-up-right', run: () => go(x.page) },
    ...(x.edit ? [{ label: 'Change the aim', icon: 'target', run: () => setAim(x.id) }] : []),
    { label: 'Leave this out', icon: 'minus', run: () => { setKeeping({ hidden: [...off, x.id] }); toast(`${x.name} left out`, { label: 'Undo', run: () => setKeeping({ hidden: off }) }); } },
  ];
  if (!all.length) return <Empty title="Nothing to measure yet"><p>Habits, notes, workouts, sleep and tasks show here once there are some.</p></Empty>;
  return (
    <>
      <section class="card hab-card"><p class="keep-say">{summary(list)}</p><p class="muted">Each figure covers the last four weeks. The bars go back eight.</p></section>
      <ul class="keep-grid">{list.map(x => (
        <li class="card keep-item" key={x.id} style={{ '--keep': x.now === null ? undefined : `var(--${toneOf(x.now)})` }} onContextMenu={e => openMenu(e, menu(x), x.name)}>
          <header class="hab-head"><Tile icon={iconOf(x)} page={x.page} /><div class="hab-grow"><h2>{x.name}</h2><small>{x.aim}</small></div><button type="button" class="icon-btn" aria-label={`More for ${x.name}`} onClick={e => openMenu(e, menu(x), x.name)}><Icon of="dots" size={16} /></button></header>
          <p class="figure">{x.now === null ? '–' : pct(x.now)}<small>{x.now === null ? 'Nothing in the last four weeks' : <><b class={`keep-word ${toneOf(x.now)}`}>{wordFor(x.now)}</b>{changeText(x) && ` · ${changeText(x)}`}</>}</small></p>
          <Bars x={x} />
        </li>))}</ul>
      {hidden.length > 0 && <div class="buttons"><span class="muted">Left out:</span>{hidden.map(x => <button type="button" class="chip new" key={x.id} onClick={() => setKeeping({ hidden: off.filter(i => i !== x.id) })}><Icon of="plus" size={10} />{x.name}</button>)}</div>}
      {aimed?.edit && <AimBox key={aimed.id} x={aimed} close={() => setAim(null)} />}
    </>
  );
};

/* ---------- Page and cards ---------- */
type Tab = 'habits' | 'keeping';
const Page = () => {
  const [tab, setTab] = useState<Tab>(route.peek().focus === 'keeping' ? 'keeping' : 'habits'), [editing, setEditing] = useState<Rec<Habit> | Partial<Habit> | null>(null);
  const focus = route.value.focus;
  useEffect(sweepHabits, []);
  useEffect(() => { if (focus === 'keeping') { setTab('keeping'); clearFocus(); } else if (focus) setTab('habits'); }, [focus]);
  const rec = editing && 'kind' in editing ? habits.get((editing as Rec<Habit>).id) : undefined;
  return (
    <>
      <PageHead title="Habits"><button type="button" class="btn primary" onClick={() => setEditing({})}><Icon of="plus" size={14} />Habit</button></PageHead>
      <Segmented label="Show" value={tab} set={setTab} options={[{ value: 'habits', label: 'Habits' }, { value: 'keeping', label: 'Keeping up' }]} />
      {tab === 'habits' ? <List edit={setEditing} /> : <Keeping />}
      {editing && <Editor key={rec?.id ?? 'new'} rec={rec} first={rec ? undefined : (editing as Partial<Habit>)} close={() => setEditing(null)} />}
    </>
  );
};

export type HabitView = 'list' | 'week' | 'ticks';
export const HabitCard = ({ view = 'list' }: { view?: HabitView }) => {
  const t = today.value, all = liveHabits(), list = habitsOn(t);
  if (!all.length) return null;
  const count = list.filter(r => r.data.plan.on === 'days' || isDone(r.id, t)), done = count.filter(r => isDone(r.id, t)).length;
  return (
    <section class="card hab-card">
      <header class="hab-head"><h2><CardName>Habits</CardName></h2>{count.length > 0 && <span class="muted">{done} of {count.length}</span>}<button type="button" class="link" aria-label="Open habits" onClick={() => go('habits')}>Open</button></header>
      {!list.length && view !== 'week' && <p class="muted">None meant for today.</p>}
      {view === 'ticks' && <HabitTicks day={t} quiet />}
      {view === 'week' && <ul class="hab-mini">{all.map(r => <li key={r.id} data-rec={r.id}><button type="button" class="hab-name" onClick={() => go('habits', r.id)}>{r.data.title}</button><Week r={r} week={weekStart(t)} /></li>)}</ul>}
      {view === 'list' && <ul class="lines">{list.map(r => { const is = isDone(r.id, t), run = runOf(r, t), s = habitWeek(r, weekStart(t), t); return (
        <li class={`line ${is ? 'done' : ''}`} key={r.id} data-rec={r.id} onContextMenu={e => openMenu(e, dayMenu(r, t), r.data.title)}>
          <input type="checkbox" class="tick" aria-label={`Done: ${r.data.title}`} checked={is} onChange={e => setHabit(r, t, e.currentTarget.checked)} />
          <button type="button" onClick={() => go('habits', r.id)}><span>{r.data.title}</span><small>{is && historyOf(r.id).auto.has(t) ? 'Ticked itself' : r.data.plan.on === 'week' ? `${s.kept} of ${r.data.plan.times}` : run.now > 1 ? many(run.now, run.unit) : ''}</small></button>
        </li>); })}</ul>}
    </section>
  );
};
const Widget = () => <HabitCard view={(useCardView() || 'list') as HabitView} />;
const KeepingCard = () => {
  const list = tracks(today.value).filter(x => x.now !== null);
  return (
    <section class="card hab-card">
      <header class="hab-head"><h2><CardName>Keeping up</CardName></h2><button type="button" class="link" aria-label="Open keeping up" onClick={() => go('habits', 'keeping')}>Open</button></header>
      <ul class="keep-lines">{list.map(x => <li key={x.id} style={{ '--tint': `var(--${toneOf(x.now!)})` }}><span>{x.name}</span><small>{wordFor(x.now!)}</small><b>{pct(x.now!)}</b><span class="progress"><i style={{ width: pct(x.now!) }} /></span></li>)}</ul>
    </section>
  );
};

export default definePage({
  id: 'habits', title: 'Habits', icon: 'badge-check', group: 'grow', position: 2, keywords: 'habit tracker streak routine keeping up progress consistency', component: Page, widget: Widget, views: [{ id: 'week', label: 'This week' }, { id: 'ticks', label: 'Ticks only' }],
  kinds: {
    habit: { label: 'Habit', title: (d: Habit) => d.title, text: (d: Habit) => d.why },
    'habit-mark': { label: 'Habit tick', title: () => 'Habit tick', hidden: true },
    keeping: { label: 'Keeping up', title: () => 'Keeping up', hidden: true },
  },
  homeCards: () => (tracks(today.value).some(x => x.now !== null) ? [{ id: 'keeping', title: 'Keeping up', icon: 'chart-line', component: KeepingCard }] : []),
  quickAdd: [{ label: 'Add habit', run: text => { addHabit(text); } }],
});
