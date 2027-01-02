/** Goal cards with their path, the timeline, and the editors. Used by the goals page and by each life area. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { Icon } from '../../core/icons';
import { patchMany, restore, type Rec } from '../../core/store';
import { reorder } from '../../core/order';
import { addMonths, daysBetween, fmtFull, fmtShort, monthStart, today, type Day } from '../../core/dates';
import { go } from '../../core/nav';
import { DaysLeft } from '../../core/DaysLeft';
import { Dialog, Empty, Field, openMenu, Segmented, toast, toastDeleted, useSortable, type MenuItem, renameItem } from '../../core/ui';
import { liveArea, sortedAreas } from '../areas/data';
import { TaggedNotes } from '../notes/TagUI';
import { ClipChips, Clips } from '../../pins/Pins';
import { HabitsFor } from '../habits/Ticks';
import { addGoal, addPath, allStops, GOAL_XP, goals, milestones, moveWithin, newStep, openGoals, paths, pathsOf, placeOf, progress, setGoalDone, setMilestoneDone, settled, tasksAt, type Goal, type Measure, type Milestone, type Path } from './data';
import { Route, TaskList, useCarry } from './route';
import { Glance, nextFor, readyToFinish } from './Glance';
import { MeasureField, MeasureLine } from './Measured';
import { keepHabit, likely, ready as measureReady, startMeasure } from './measure';
import './style.css';

const pct = (n: number) => `${Math.round(n * 100)}%`;

/* ---------- Editors ---------- */
export const GoalEditor = ({ rec, area, close, measure }: { rec?: Rec<Goal>; area?: string; close: () => void; /** One that was offered, ready to check. */ measure?: Measure | null }) => {
  const [d, setD] = useState({ title: rec?.data.title ?? '', why: rec?.data.why ?? '', area: liveArea(rec?.data.area ?? null)?.id ?? area ?? null, start: rec?.data.start ?? today.peek(), target: rec?.data.target ?? null, measure: measure ?? rec?.data.measure });
  const set = (x: Partial<typeof d>) => setD({ ...d, ...x });
  const backwards = !!d.target && d.target < d.start;
  const save = (e: Event) => {
    e.preventDefault();
    if (!d.title.trim() || backwards || !measureReady(d.measure)) return;
    if (rec) goals.patch(rec.id, { ...d, title: d.title.trim() });
    keepHabit(d.measure, rec?.id ?? addGoal(d.title, d).id);
    close();
  };
  return (
    <Dialog title={rec ? 'Edit goal' : 'New big goal'} onClose={close}>
      <form onSubmit={save}>
        <Field label="Goal"><input autofocus required value={d.title} onInput={e => set({ title: e.currentTarget.value })} /></Field>
        <Field label="Why it matters (optional)"><textarea rows={2} value={d.why} onInput={e => set({ why: e.currentTarget.value })} /></Field>
        <div class="row">
          <Field label="Start"><input type="date" required value={d.start} onInput={e => set({ start: e.currentTarget.value || d.start })} /></Field>
          <Field label="Target date (optional)"><input type="date" value={d.target ?? ''} onInput={e => set({ target: e.currentTarget.value || null })} /></Field>
        </div>
        {backwards && <p class="error">The target date is before the start.</p>}
        {sortedAreas().length > 0 && <Field label="Area of life"><select value={d.area ?? ''} onChange={e => set({ area: e.currentTarget.value || null })}><option value="">None</option>{sortedAreas().map(a => <option key={a.id} value={a.id}>{a.data.name}</option>)}</select></Field>}
        <MeasureField value={d.measure} set={measure => set({ measure })} />
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};

const MilestoneEditor = ({ rec, close }: { rec: Rec<Milestone>; close: () => void }) => {
  const [d, setD] = useState(rec.data);
  const [step, setStepText] = useState('');
  const set = (x: Partial<Milestone>) => setD({ ...d, ...x });
  const withStep = () => (step.trim() ? [...d.steps, newStep(step)] : d.steps);
  const save = (e: Event) => {
    e.preventDefault();
    if (!d.title.trim() || !measureReady(d.measure)) return;
    const steps = withStep().filter(s => s.text.trim());
    milestones.patch(rec.id, { title: d.title.trim(), due: d.due, notes: d.notes, steps, ...(d.measure === undefined ? {} : { measure: d.measure }) });
    keepHabit(d.measure, rec.data.goal);
    const changed = JSON.stringify(steps) !== JSON.stringify(rec.data.steps);
    if (changed && steps.length) setMilestoneDone(rec.id, settled(milestones.get(rec.id)!));
    close();
  };
  return (
    <Dialog title="Edit milestone" onClose={close}>
      <form onSubmit={save}>
        <Field label="Milestone"><input required value={d.title} onInput={e => set({ title: e.currentTarget.value })} /></Field>
        <Field label="Due (optional)"><input type="date" value={d.due ?? ''} onInput={e => set({ due: e.currentTarget.value || null })} /></Field>
        <MeasureField value={d.measure} set={measure => set({ measure })} />
        <fieldset><legend>Steps</legend>
          {d.steps.map(s => {
            const edit = (x: Partial<typeof s>) => set({ steps: d.steps.map(o => (o.id === s.id ? { ...o, ...x } : o)) });
            return (
              <div class="step" key={s.id}>
                <input type="checkbox" aria-label={`Done: ${s.text}`} checked={s.done} onChange={e => edit({ done: e.currentTarget.checked })} />
                <input aria-label="Step" value={s.text} onInput={e => edit({ text: e.currentTarget.value })} />
                <button type="button" class="icon-btn" aria-label={`Remove ${s.text}`} onClick={() => set({ steps: d.steps.filter(o => o.id !== s.id) })}><Icon of="close" size={14} /></button>
              </div>
            );
          })}
          <div class="step"><Icon of="plus" size={14} />
            <input aria-label="Add a step" placeholder="Add a step" value={step} onInput={e => setStepText(e.currentTarget.value)}
              onKeyDown={e => { if (e.key === 'Enter' && step.trim()) { e.preventDefault(); set({ steps: withStep() }); setStepText(''); } }} />
          </div>
        </fieldset>
        <Field label="Notes"><textarea rows={3} value={d.notes} onInput={e => set({ notes: e.currentTarget.value })} /></Field>
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};

/* ---------- Path ---------- */
const PathNamer = ({ goal, rec, close }: { goal: string; rec?: Rec<Path>; close: () => void }) => {
  const [name, setName] = useState(rec?.data.name ?? '');
  const save = (e: Event) => { e.preventDefault(); if (!name.trim()) return; if (rec) paths.patch(rec.id, { name: name.trim() }); else addPath(goal, name); close(); };
  return <Dialog title={rec ? 'Rename path' : 'Another path'} onClose={close}><form onSubmit={save}><Field label="Name" hint={rec ? undefined : 'A second way to reach the goal, or a part of it that runs alongside.'}><input autofocus required value={name} onInput={e => setName(e.currentTarget.value)} /></Field><footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer></form></Dialog>;
};
/** Everything under a goal: its paths, and the tasks and notes that belong to the whole of it. */
const Paths = ({ g, show, edit }: { g: Rec<Goal>; show?: readonly string[]; edit: (id: string) => void }) => {
  const ref = useCarry();
  const [naming, setNaming] = useState<string | 'new' | null>(null);
  const main = g.data.mainPath || 'Main path', mainMenu: MenuItem[] = [renameItem(main, mainPath => goals.patch(g.id, { mainPath }), { title: 'Rename path', first: 'Main path' })];
  const more = pathsOf(g.id), rec = naming && naming !== 'new' ? paths.get(naming) : undefined;
  return (
    // Dragging a task in here must not also drag the goal.
    <div class="path-box" ref={ref} onPointerDown={e => e.stopPropagation()} onKeyDown={e => { if (e.altKey) e.stopPropagation(); }}>
      {more.length > 0 && <div class="path-name" onContextMenu={e => openMenu(e, mainMenu, main)}><h3>{main}</h3><button type="button" class="icon-btn" aria-label={`More for ${main}`} onClick={e => openMenu(e, mainMenu, main)}><Icon of="dots" size={16} /></button></div>}
      <Route g={g} show={show} edit={edit} />
      {more.map((p, i) => {
        const items: MenuItem[] = [
          { label: 'Rename', run: () => setNaming(p.id) },
          { label: 'Move up', off: i === 0, run: () => patchMany(reorder(more, p.id, i - 1)) }, { label: 'Move down', off: i === more.length - 1, run: () => patchMany(reorder(more, p.id, i + 1)) },
          { label: 'Delete path', danger: true, run: () => { paths.remove(p.id); toast('Path deleted. Its milestones are on the main path', { label: 'Undo', run: () => restore(p.id) }); } },
        ];
        return (
          <section key={p.id} class="path-more" data-tint={i % 4}>
            <div class="path-name" data-rec={p.id} data-drop={p.id} onContextMenu={e => openMenu(e, items, p.data.name)}><h3>{p.data.name}</h3><button type="button" class="icon-btn" aria-label={`More for ${p.data.name}`} onClick={e => openMenu(e, items, p.data.name)}><Icon of="dots" size={16} /></button></div>
            <Route g={g} path={p.id} show={show} edit={edit} />
            {tasksAt(p.id).length > 0 && <TaskList at={p.id} name={p.data.name} title="Tasks for this path" />}
          </section>
        );
      })}
      <div class="path-whole">
        <TaskList at={g.id} name={g.data.title} title="Tasks for the whole goal" />
        <TaggedNotes id={g.id} quiet />
        <div class="stop-extras"><Clips id={g.id} /><button type="button" class="chip" onClick={() => setNaming('new')}><Icon of="route" size={14} />Another path</button></div>
      </div>
      {(naming === 'new' || rec) && <PathNamer key={naming} goal={g.id} rec={rec} close={() => setNaming(null)} />}
    </div>
  );
};

/** Closed, a goal is one line. Everything else about it waits until it is opened. */
const GoalCard = ({ g, open, flip, edit, editStop, sortable, flash, inArea, show, offer }: { offer: (m: Measure | null) => void; show?: readonly string[]; g: Rec<Goal>; open: boolean; flip: () => void; edit: () => void; editStop: (id: string) => void; sortable: boolean; flash: boolean; /** Its area is already plain from where it is shown. */ inArea: boolean }) => {
  const d = g.data, t = today.value, stops = allStops(g.id), area = liveArea(d.area), next = nextFor(g);
  const guess = open ? likely(g) : null;
  const items: MenuItem[] = [
    { label: 'Edit', run: edit },
    { label: d.done ? 'Mark not done' : 'Mark done', run: () => setGoalDone(g.id, !d.done) },
    { label: 'Delete', danger: true, run: () => { goals.remove(g.id); toastDeleted('Goal', g.id); } },
  ];
  return (
    <li id={`rec-${g.id}`} class={`big-goal ${d.done ? 'done' : ''} ${open ? 'open' : ''} ${flash ? 'flash' : ''}`} data-sort-id={sortable ? g.id : undefined}>
      <div class="goal-head" data-drop={g.id} onContextMenu={e => openMenu(e, items, d.title)}>
        {sortable && <span class="grip" data-grip aria-hidden="true"><Icon of="grip" size={14} /></span>}
        <button type="button" class="goal-open path-flip" aria-expanded={open} onClick={flip}>
          <Glance at={progress(g)} title={d.title} line={open && d.measure ? '' : next.text} late={next.late} tag={inArea ? undefined : area?.data.name} to={d.done ? null : d.target} />
          <Icon of={open ? 'down' : 'right'} size={14} />
        </button>
        <button type="button" class="icon-btn" aria-label={`More for ${d.title}`} onClick={e => openMenu(e, items, d.title)}><Icon of="dots" size={16} /></button>
      </div>
      {open && <div class="goal-inside">
        <div class="goal-facts">
          <label><input type="checkbox" class="tick" aria-label={`Done: ${d.title}`} checked={d.done} onChange={e => setGoalDone(g.id, e.currentTarget.checked)} />Done, +{GOAL_XP} XP</label>
          {stops.length > 0 && <span>{stops.filter(m => m.data.done).length} of {stops.length} {stops.length === 1 ? 'milestone' : 'milestones'}</span>}
          {!d.done && d.target && <span>{d.target < t ? 'Was due' : 'By'} {d.target.slice(0, 4) === t.slice(0, 4) ? fmtShort(d.target) : fmtFull(d.target)}</span>}
          {area && !inArea && <button type="button" class="link-quiet" onClick={() => go('areas', area.id)}>{area.data.name}</button>}
          <ClipChips id={g.id} />
          <button type="button" class="link" onClick={edit}>Edit goal</button>
        </div>
        {d.why && <p class="goal-why">{d.why}</p>}
        {!d.done && <HabitsFor id={g.id} />}
        {!d.done && <MeasureLine m={d.measure} />}
        {guess && <p class="measured offer"><span>Fill this from {guess.name}?</span><button type="button" class="btn" onClick={() => offer(startMeasure(guess.key))}>Yes</button><button type="button" class="btn" onClick={() => goals.patch(g.id, { measure: null })}>No</button></p>}
        <Paths g={g} show={show} edit={editStop} />
        {readyToFinish(g) && <p class="ready"><span>{stops.length ? 'Every milestone is done.' : 'You have got there.'}</span><button type="button" class="btn primary" onClick={() => setGoalDone(g.id, true)}>Finish this goal, +{GOAL_XP} XP</button></p>}
      </div>}
    </li>
  );
};

/** The area whose goals are shown on the Goals page. It is kept while the app is open. */
const ALL = 'all', NONE = 'none';
const picked = signal(ALL);
const Tabs = ({ now, list }: { now: string; list: { id: string; name: string; n: number }[] }) => {
  const row = useRef<HTMLDivElement>(null);
  const key = (e: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key], to = by && list[list.findIndex(x => x.id === now) + by];
    if (!to) return;
    e.preventDefault(); picked.value = to.id;
    requestAnimationFrame(() => row.current?.querySelector<HTMLElement>('[aria-selected=true]')?.focus());
  };
  useEffect(() => { const box = row.current, el = box?.querySelector<HTMLElement>('[aria-selected=true]'); if (box && el) box.scrollLeft = el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2; }, [now]);
  return <div class="goal-tabs" role="tablist" aria-label="Goals by area" ref={row} onKeyDown={key}>{list.map(x => <button type="button" role="tab" key={x.id} aria-selected={x.id === now} tabIndex={x.id === now ? 0 : -1} onClick={() => { picked.value = x.id; }}>{x.name} <small>{x.n}</small></button>)}</div>;
};

/* ---------- Timeline ---------- */
export const Timeline = ({ list, pick }: { list: readonly Rec<Goal>[]; pick: (id: string) => void }) => {
  const t = today.value;
  const rows = list.map(g => {
    const path = allStops(g.id).filter(m => m.data.due);
    const ends = [g.data.target, ...path.map(m => m.data.due)].filter((x): x is Day => !!x).sort();
    return { g, path, from: [g.data.start, ...ends].sort()[0], to: ends.at(-1) ?? null };
  });
  const dated = rows.filter(r => r.to), undated = rows.filter(r => !r.to);
  if (!dated.length) return <Empty title="No dates to draw yet"><p>Give a goal a target date, or a milestone a due date, and it appears here.</p></Empty>;
  const from = monthStart([t, ...dated.map(r => r.from)].sort()[0]);
  const to = addMonths(monthStart([t, ...dated.map(r => r.to!)].sort().at(-1)!), 1);
  const span = daysBetween(from, to);
  const x = (d: Day) => `${(daysBetween(from, d) / span) * 100}%`;
  const count = Math.round(span / 30.4);
  const every = count <= 14 ? 1 : count <= 42 ? 3 : 12;
  const marks: Day[] = [];
  for (let d = from; d < to; d = addMonths(d, every)) marks.push(d);
  return (
    <div class="card gantt-card">
      <div class="gantt-scroll" tabIndex={0} role="group" aria-label="Timeline of goals">
        <div class="gantt" style={{ minWidth: `${Math.max(1, marks.length) * 64}px` }}>
          <div class="gantt-scale" aria-hidden="true">{marks.map((m, i) => <span key={m} style={{ left: x(m) }}>{new Intl.DateTimeFormat('en-GB', every === 12 ? { year: 'numeric' } : i === 0 || m.slice(5, 7) === '01' ? { month: 'short', year: '2-digit' } : { month: 'short' }).format(new Date(`${m}T12:00`))}</span>)}</div>
          <div class="gantt-body">
            {marks.map(m => <i key={m} class="gantt-line" style={{ left: x(m) }} />)}
            <i class="gantt-line now" style={{ left: x(t) }}><em>Today</em></i>
            {dated.map(({ g, path, from: a, to: b }) => (
              <div class="gantt-row" key={g.id}>
                <button type="button" class="gantt-name" onClick={() => pick(g.id)}>{g.data.title} <small>{pct(progress(g))}{g.data.target && !g.data.done && <>, <DaysLeft to={g.data.target} small /></>}</small></button>
                <div class="gantt-lane">
                  <div class="gantt-bar" style={{ left: x(a), width: `max(8px, ${(daysBetween(a, b!) / span) * 100}%)` }}><b style={{ width: pct(progress(g)) }} /></div>
                  {path.map(m => {
                    const late = !m.data.done && m.data.due! < t;
                    const tip = `${m.data.title}, ${fmtShort(m.data.due!)}${m.data.done ? ', done' : late ? ', late' : ''}`;
                    return <button type="button" key={m.id} class={`gantt-stop ${m.data.done ? 'done' : late ? 'late' : ''} ${daysBetween(from, m.data.due!) > span / 2 ? 'tip-left' : ''}`} style={{ left: x(m.data.due!) }} data-tip={tip} aria-label={tip} onClick={() => pick(m.id)} />;
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <p class="legend"><span><i class="k done" />Done</span><span><i class="k" />To come</span><span><i class="k late" />Late</span></p>
      {undated.length > 0 && <p class="muted">No dates yet: {undated.map(r => r.g.data.title).join(', ')}</p>}
    </div>
  );
};

/* ---------- The whole list ---------- */
export const GoalBoard = ({ area, focus, heading }: { area?: string; focus?: string | null; heading: string }) => {
  const [view, setView] = useState<'path' | 'time'>('path');
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [stop, setStop] = useState<string | null>(null);
  const [offered, setOffered] = useState<Measure | null>(null);
  const [flash, setFlash] = useState('');
  const [shown, setShown] = useState<readonly string[]>();
  const groupOf = (g: Rec<Goal>) => liveArea(g.data.area)?.id ?? NONE;
  const tabs = area ? [] : [{ id: ALL, name: 'All', n: openGoals().length }, ...[...sortedAreas().map(a => ({ id: a.id, name: a.data.name })), { id: NONE, name: 'No area' }].map(x => ({ ...x, n: openGoals().filter(g => groupOf(g) === x.id).length })).filter(x => x.n)];
  const tab = tabs.some(x => x.id === picked.value) ? picked.value : ALL;
  const mine = (g: Rec<Goal>) => (area ? g.data.area === area : tab === ALL || groupOf(g) === tab);
  const open = openGoals().filter(mine);
  const done = goals.all.filter(g => g.data.done && mine(g)).sort((a, b) => (b.data.doneAt ?? 0) - (a.data.doneAt ?? 0));
  /** Opens a goal, or the goal a milestone or path is part of, down to that milestone. */
  const show = (to: string) => {
    const place = placeOf(to), id = place?.goal?.id ?? to;
    setView('path');
    if (place?.goal && picked.peek() !== ALL && groupOf(place.goal) !== picked.peek()) picked.value = ALL;
    setShown(place?.stops.map(m => m.id));
    setOpened(o => new Set(o).add(id));
    setFlash(id);
    setTimeout(() => (document.querySelector(`.stop-panel[data-rec="${CSS.escape(to)}"]`) ?? document.getElementById(`rec-${id}`))?.scrollIntoView({ block: place?.stops.length ? 'start' : 'center' }), 60);
    setTimeout(() => setFlash(''), 1800);
  };
  useEffect(() => { if (focus) show(focus); }, [focus]);
  const ref = useSortable((id, _l, i) => moveWithin(openGoals(), openGoals().filter(mine), id, i));
  const flip = (id: string) => setOpened(o => { const n = new Set(o); if (!n.delete(id)) n.add(id); return n; });
  const card = (g: Rec<Goal>) => <GoalCard key={g.id} g={g} open={opened.has(g.id)} flip={() => flip(g.id)} edit={() => { setOffered(null); setEditing(g.id); }} offer={m => { if (!measureReady(m)) { setOffered(m); setEditing(g.id); } else goals.patch(g.id, { measure: m }); }} editStop={setStop} sortable={!g.data.done && open.length > 1} flash={flash === g.id} inArea={!!area || tab !== ALL} show={shown} />;
  const editRec = editing && editing !== 'new' ? goals.get(editing) : undefined;
  const stopRec = stop ? milestones.get(stop) : undefined;
  return (
    <section class="goal-board">
      <div class="board-head">
        <h2>{heading}</h2>
        <div class="actions">
          <Segmented label="Show goals as" value={view} set={setView} options={[{ value: 'path', label: 'Paths' }, { value: 'time', label: 'Timeline' }]} />
          <button type="button" class="btn primary" onClick={() => setEditing('new')}><Icon of="plus" size={12} />Goal</button>
        </div>
      </div>
      {tabs.length > 2 && <Tabs now={tab} list={tabs} />}
      {view === 'time' && <Timeline list={[...open, ...done.slice(0, 20)]} pick={show} />}
      <ul class="goals" ref={ref} data-sort-list="goals" hidden={view !== 'path'}>{open.map(card)}</ul>
      {view === 'path' && !open.length && <Empty title={done.length ? 'Every goal is finished' : 'No big goals yet'}><p>Pick something you want, then break the way there into milestones.</p></Empty>}
      {view === 'path' && done.length > 0 && <details class="done-list" open={done.some(g => g.id === flash) || undefined}><summary>Finished ({done.length})</summary><ul class="goals">{done.map(card)}</ul></details>}
      {(editing === 'new' || editRec) && <GoalEditor key={editing} rec={editRec} area={area ?? (tab === ALL || tab === NONE ? undefined : tab)} measure={offered} close={() => { setEditing(null); setOffered(null); }} />}
      {stopRec && <MilestoneEditor key={stopRec.id} rec={stopRec} close={() => setStop(null)} />}
    </section>
  );
};
