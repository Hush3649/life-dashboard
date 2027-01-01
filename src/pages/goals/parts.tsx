/** Goal cards with their path, the timeline, and the editors. Used by the goals page and by each life area. */
import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../../core/icons';
import { patchMany, type Rec } from '../../core/store';
import { reorder } from '../../core/order';
import { addMonths, daysBetween, fmtFull, fmtShort, monthStart, relative, today, type Day } from '../../core/dates';
import { go } from '../../core/nav';
import { DaysLeft } from '../../core/DaysLeft';
import { Dialog, Empty, Field, openMenu, Segmented, toastDeleted, useSortable, type MenuItem } from '../../core/ui';
import { liveArea, sortedAreas } from '../areas/data';
import { addGoal, addMilestone, doneDay, GOAL_XP, goals, milestones, moveWithin, newStep, openGoals, part, pathOf, progress, setGoalDone, setMilestoneDone, setStep, type Goal, type Milestone } from './data';
import './style.css';

const pct = (n: number) => `${Math.round(n * 100)}%`;

/* ---------- Editors ---------- */
export const GoalEditor = ({ rec, area, close }: { rec?: Rec<Goal>; area?: string; close: () => void }) => {
  const [d, setD] = useState({ title: rec?.data.title ?? '', why: rec?.data.why ?? '', area: liveArea(rec?.data.area ?? null)?.id ?? area ?? null, start: rec?.data.start ?? today.peek(), target: rec?.data.target ?? null });
  const set = (x: Partial<typeof d>) => setD({ ...d, ...x });
  const backwards = !!d.target && d.target < d.start;
  const save = (e: Event) => {
    e.preventDefault();
    if (!d.title.trim() || backwards) return;
    if (rec) goals.patch(rec.id, { ...d, title: d.title.trim() });
    else addGoal(d.title, d);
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
    if (!d.title.trim()) return;
    const steps = withStep().filter(s => s.text.trim());
    milestones.patch(rec.id, { title: d.title.trim(), due: d.due, notes: d.notes, steps });
    const changed = JSON.stringify(steps) !== JSON.stringify(rec.data.steps);
    if (changed && steps.length) setMilestoneDone(rec.id, steps.every(s => s.done));
    close();
  };
  return (
    <Dialog title="Edit milestone" onClose={close}>
      <form onSubmit={save}>
        <Field label="Milestone"><input required value={d.title} onInput={e => set({ title: e.currentTarget.value })} /></Field>
        <Field label="Due (optional)"><input type="date" value={d.due ?? ''} onInput={e => set({ due: e.currentTarget.value || null })} /></Field>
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
const Path = ({ g, edit }: { g: Rec<Goal>; edit: (id: string) => void }) => {
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const path = pathOf(g.id);
  const t = today.value;
  const now = path.find(m => !m.data.done)?.id;
  const add = (e: Event) => {
    e.preventDefault();
    if (!title.trim()) return;
    addMilestone(g.id, title, due || null);
    setTitle('');
    setDue('');
  };
  const menuFor = (m: Rec<Milestone>, i: number): MenuItem[] => [
    { label: 'Edit, steps and notes', run: () => edit(m.id) },
    { label: m.data.done ? 'Mark not done' : 'Mark done', run: () => setMilestoneDone(m.id, !m.data.done) },
    { label: 'Move up', off: i === 0, run: () => patchMany(reorder(path, m.id, i - 1)) },
    { label: 'Move down', off: i === path.length - 1, run: () => patchMany(reorder(path, m.id, i + 1)) },
    { label: 'Delete', danger: true, run: () => { milestones.remove(m.id); toastDeleted('Milestone', m.id); } },
  ];
  return (
    <div class="path-box" data-no-drag>
      {path.length > 0 && (
        <ol class="path">
          {path.map((m, i) => {
            const d = m.data;
            return (
              <li key={m.id} class={`stop ${d.done ? 'done' : m.id === now ? 'here' : ''}`} onContextMenu={e => openMenu(e, menuFor(m, i), d.title)}>
                <input type="checkbox" class="tick" aria-label={`Done: ${d.title}`} checked={d.done} onChange={e => setMilestoneDone(m.id, e.currentTarget.checked)} />
                <div class="stop-main">
                  <button type="button" class="todo-text" onClick={() => edit(m.id)}>{d.title}</button>
                  {(d.due || d.steps.length > 0 || d.notes) && <p class="meta">
                    {d.due && <span class={!d.done && d.due < t ? 'late' : ''}>{relative(d.due, t)}</span>}
                    {d.due && m.id === now && d.due >= t && <DaysLeft to={d.due} small />}
                    {d.steps.length > 0 && <span>{d.steps.filter(s => s.done).length} of {d.steps.length} steps</span>}
                    {d.notes && <span class="clip">{d.notes}</span>}
                  </p>}
                  {!d.done && d.steps.length > 0 && <div class="steps">{d.steps.map(s => <label key={s.id}><input type="checkbox" checked={s.done} onChange={e => setStep(m.id, s.id, e.currentTarget.checked)} /><span>{s.text}</span></label>)}</div>}
                </div>
                <button type="button" class="icon-btn" aria-label={`More for ${d.title}`} onClick={e => openMenu(e, menuFor(m, i), d.title)}><Icon of="dots" size={16} /></button>
              </li>
            );
          })}
        </ol>
      )}
      <form class="add-bar" onSubmit={add}>
        <input aria-label={`New milestone for ${g.data.title}`} placeholder={path.length ? 'Next milestone' : 'First milestone on the way'} value={title} onInput={e => setTitle(e.currentTarget.value)} />
        <input type="date" aria-label="Milestone due date" value={due} onInput={e => setDue(e.currentTarget.value)} />
        <button class="btn">Add</button>
      </form>
    </div>
  );
};

const GoalCard = ({ g, open, flip, edit, editStop, sortable, flash, inArea }: { g: Rec<Goal>; open: boolean; flip: () => void; edit: () => void; editStop: (id: string) => void; sortable: boolean; flash: boolean; inArea: boolean }) => {
  const d = g.data, t = today.value, path = pathOf(g.id), at = progress(g, path);
  const area = liveArea(d.area);
  const ready = !d.done && path.length > 0 && path.every(m => m.data.done);
  const items: MenuItem[] = [
    { label: 'Edit', run: edit },
    { label: d.done ? 'Mark not done' : 'Mark done', run: () => setGoalDone(g.id, !d.done) },
    { label: 'Delete', danger: true, run: () => { goals.remove(g.id); toastDeleted('Goal', g.id); } },
  ];
  return (
    <li id={`rec-${g.id}`} class={`big-goal ${d.done ? 'done' : ''} ${flash ? 'flash' : ''}`} data-sort-id={sortable ? g.id : undefined}>
      <div class="goal-head" onContextMenu={e => openMenu(e, items, d.title)}>
        {sortable && <span class="grip" data-grip aria-hidden="true"><Icon of="grip" size={14} /></span>}
        <input type="checkbox" class="tick" aria-label={`Done: ${d.title}`} checked={d.done} onChange={e => setGoalDone(g.id, e.currentTarget.checked)} />
        <div class="todo-main">
          <button type="button" class="todo-text goal-title" onClick={edit}>{d.title}</button>
          <p class="meta">
            {area && !inArea && <button type="button" class="link-quiet" onClick={() => go('areas', area.id)}>{area.data.name}</button>}
            {d.done ? <span>Finished {d.doneAt ? fmtFull(doneDay(d.doneAt)!) : ''}</span> : d.target && <span>{d.target < t ? 'Was due' : 'By'} {d.target.slice(0, 4) === t.slice(0, 4) ? fmtShort(d.target) : fmtFull(d.target)}</span>}
            <span>{GOAL_XP} XP</span>
            {d.why && <span class="clip">{d.why}</span>}
          </p>
        </div>
        {!d.done && d.target && <DaysLeft to={d.target} from={d.start} />}
        <button type="button" class="icon-btn" aria-label={`More for ${d.title}`} onClick={e => openMenu(e, items, d.title)}><Icon of="dots" size={16} /></button>
      </div>
      <div class="goal-track">
        {path.length > 0 && <div class="goal-parts" role="img" aria-label={`${pct(at)} of the way`}>{path.map(m => <i key={m.id}><b style={{ width: pct(d.done ? 1 : part(m.data)) }} /></i>)}</div>}
        <button type="button" class="path-flip" aria-expanded={open} onClick={flip}><span>{path.length ? `${path.filter(m => m.data.done).length} of ${path.length} milestones, ${pct(at)}` : 'Plan the path'}</span><Icon of={open ? 'down' : 'right'} size={12} /></button>
      </div>
      {open && <Path g={g} edit={editStop} />}
      {ready && <p class="ready"><span>Every milestone is done.</span><button type="button" class="btn primary" onClick={() => setGoalDone(g.id, true)}>Finish this goal, +{GOAL_XP} XP</button></p>}
    </li>
  );
};

/* ---------- Timeline ---------- */
export const Timeline = ({ list, pick }: { list: readonly Rec<Goal>[]; pick: (id: string) => void }) => {
  const t = today.value;
  const rows = list.map(g => {
    const path = pathOf(g.id).filter(m => m.data.due);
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
                    return <button type="button" key={m.id} class={`gantt-stop ${m.data.done ? 'done' : late ? 'late' : ''} ${daysBetween(from, m.data.due!) > span / 2 ? 'tip-left' : ''}`} style={{ left: x(m.data.due!) }} data-tip={tip} aria-label={tip} onClick={() => pick(g.id)} />;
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
  const [flash, setFlash] = useState('');
  const mine = (g: Rec<Goal>) => !area || g.data.area === area;
  const open = openGoals().filter(mine);
  const done = goals.all.filter(g => g.data.done && mine(g)).sort((a, b) => (b.data.doneAt ?? 0) - (a.data.doneAt ?? 0));
  const show = (id: string) => {
    setView('path');
    setOpened(o => new Set(o).add(id));
    setFlash(id);
    setTimeout(() => document.getElementById(`rec-${id}`)?.scrollIntoView({ block: 'center' }), 30);
    setTimeout(() => setFlash(''), 1800);
  };
  useEffect(() => { if (focus) show(focus); }, [focus]);
  const ref = useSortable((id, _l, i) => moveWithin(openGoals(), openGoals().filter(mine), id, i));
  const flip = (id: string) => setOpened(o => { const n = new Set(o); if (!n.delete(id)) n.add(id); return n; });
  const card = (g: Rec<Goal>) => <GoalCard key={g.id} g={g} open={opened.has(g.id)} flip={() => flip(g.id)} edit={() => setEditing(g.id)} editStop={setStop} sortable={!g.data.done && open.length > 1} flash={flash === g.id} inArea={!!area} />;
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
      {view === 'time' && <Timeline list={[...open, ...done.slice(0, 20)]} pick={show} />}
      <ul class="goals" ref={ref} data-sort-list="goals" hidden={view !== 'path'}>{open.map(card)}</ul>
      {view === 'path' && !open.length && <Empty title={done.length ? 'Every goal is finished' : 'No big goals yet'}><p>Pick something you want, then break the way there into milestones.</p></Empty>}
      {view === 'path' && done.length > 0 && <details class="done-list" open={done.some(g => g.id === flash) || undefined}><summary>Finished ({done.length})</summary><ul class="goals">{done.map(card)}</ul></details>}
      {(editing === 'new' || editRec) && <GoalEditor key={editing} rec={editRec} area={area} close={() => setEditing(null)} />}
      {stopRec && <MilestoneEditor key={stopRec.id} rec={stopRec} close={() => setStop(null)} />}
    </section>
  );
};
