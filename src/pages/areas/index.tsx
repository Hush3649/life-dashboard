import { useEffect, useRef, useState } from 'preact/hooks';
import { definePage, type Answer } from '../../core/registry';
import { Icon } from '../../core/icons';
import { patchMany, type Rec } from '../../core/store';
import { reorder } from '../../core/order';
import { daysBetween, fmtFull, fmtShort, fmtStamp, relative, today, type Day } from '../../core/dates';
import { clearFocus, route } from '../../core/nav';
import { DaysLeft } from '../../core/DaysLeft';
import { readFile } from '../../core/files';
import { saveFile } from '../../core/download';
import { attempt, confirmBox, Dialog, Empty, Field, FileImage, openMenu, PageHead, Segmented, toast, toastDeleted, Toggle, type MenuItem, renameItem } from '../../core/ui';
import { allStops, goals, placeOf, progress, tasksAt } from '../goals/data';
import { GoalBoard } from '../goals/parts';
import { TaskList, useCarry } from '../goals/route';
import { PlaceTag } from '../goals/places';
import { openTodos, setDone, todos } from '../todo/data';
import { TaggedNotes } from '../notes/TagUI';
import { notesAboutRecs } from '../notes/tags';
import { ClipChips } from '../../pins/Pins';
import { HabitsFor } from '../habits/Ticks';
import { openSheet } from '../../pins/data';
import { addArea, areaFiles, areaNotes, areas, areaToAsk, attach, fmtSize, liveArea, pulses, pulsesOf, rate, sortedAreas, sweepAreas, type Area, type AreaFile, type AreaNote } from './data';
import { AREA_ICONS, areaIcon, STARTERS } from './icons';
import './style.css';

const icon = 'compass';

const AreaEditor = ({ rec, close }: { rec?: Rec<Area>; close: () => void }) => {
  const [d, setD] = useState({ name: rec?.data.name ?? '', icon: rec?.data.icon ?? 'star', vision: rec?.data.vision ?? '' });
  const set = (x: Partial<typeof d>) => setD({ ...d, ...x });
  return (
    <Dialog title={rec ? 'Edit area' : 'New area'} onClose={close}>
      <form onSubmit={e => { e.preventDefault(); if (!d.name.trim()) return; if (rec) areas.patch(rec.id, { ...d, name: d.name.trim() }); else addArea(d.name, d.icon, d.vision); close(); }}>
        <Field label="Name"><input autofocus required placeholder="Career, education, anything" value={d.name} onInput={e => set({ name: e.currentTarget.value })} /></Field>
        <fieldset><legend>Icon</legend><div class="icon-pick">{Object.entries(AREA_ICONS).map(([id, i]) => <button type="button" key={id} aria-label={i.label} title={i.label} aria-pressed={d.icon === id} onClick={() => set({ icon: id })}><Icon of={i.art} size={24} /></button>)}</div></fieldset>
        <Field label="What does good look like? (optional)"><textarea rows={3} value={d.vision} onInput={e => set({ vision: e.currentTarget.value })} /></Field>
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};
const removeArea = async (a: Rec<Area>) => {
  if (!(await confirmBox({ title: `Delete ${a.data.name}?`, body: 'Its notes and files go with it, and come back if you restore it within 30 days. Its goals stay on the goals page.', yes: 'Delete area', danger: true }))) return false;
  areas.remove(a.id);
  toastDeleted(a.data.name, a.id);
  return true;
};

/** For the middle of a sentence: days and months keep their capital. */
const when = (day: Day, t: Day) => relative(day, t).replace(/^(Today|Tomorrow|Yesterday)$/, w => w.toLowerCase());

/* ---------- How it feels ---------- */
const Rating = ({ a }: { a: Rec<Area> }) => {
  const last = pulsesOf(a.id).at(-1);
  return (
    <div class="feel">
      <div class="feel-pips" role="group" aria-label={`How ${a.data.name} feels, 1 to 5`}>{[1, 2, 3, 4, 5].map(n => <button type="button" key={n} class={last && n <= last.data.score ? 'on' : ''} aria-label={`${n} out of 5`} aria-pressed={last?.data.score === n} onClick={() => rate(a.id, n)}><i /></button>)}</div>
      <small>{last ? `${last.data.score} of 5, ${when(last.data.day, today.value)}` : 'Tap to say how it feels'}</small>
    </div>
  );
};
/** Every rating given, each of which can be changed or taken out. */
const Ratings = ({ a, close }: { a: Rec<Area>; close: () => void }) => (
  <Dialog title={`How ${a.data.name} has felt`} onClose={close}>
    <ul class="lines">{[...pulsesOf(a.id)].reverse().map(p => { const day = fmtFull(p.data.day); return (
      <li class="line" key={p.id}><span class="grow">{day}</span>
        <select class="feel-pick" aria-label={`Rating on ${day}`} value={p.data.score} onChange={e => pulses.patch(p.id, { score: +e.currentTarget.value })}>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} of 5</option>)}</select>
        <button type="button" class="icon-btn" aria-label={`Delete the rating on ${day}`} title="Delete" onClick={() => { pulses.remove(p.id); toastDeleted('Rating', p.id); }}><Icon of="trash" size={14} /></button></li>); })}</ul>
    {!pulsesOf(a.id).length && <p class="muted">No ratings left.</p>}
  </Dialog>
);
const FeelChart = ({ a }: { a: Rec<Area> }) => {
  const list = pulsesOf(a.id).slice(-30);
  if (list.length < 2) return null;
  const from = list[0].data.day, span = Math.max(1, daysBetween(from, list.at(-1)!.data.day));
  const x = (i: number) => (daysBetween(from, list[i].data.day) / span) * 100, y = (s: number) => ((5 - s) / 4) * 100;
  return (
    <section class="card feel-card">
      <h2>How it has felt</h2>
      <div class="feel-chart" role="group" aria-label="Ratings over time">
        {[1, 3, 5].map(s => <span key={s} class="feel-line" style={{ top: `${y(s)}%` }}><small>{s}</small></span>)}
        <div class="feel-plot">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points={list.map((p, i) => `${x(i)},${y(p.data.score)}`).join(' ')} vector-effect="non-scaling-stroke" /></svg>
          {list.map((p, i) => <i key={p.id} tabIndex={0} role="img" class={x(i) > 50 ? 'tip-left' : ''} style={{ left: `${x(i)}%`, top: `${y(p.data.score)}%` }} data-tip={`${fmtShort(p.data.day)}: ${p.data.score} of 5`} aria-label={`${fmtShort(p.data.day)}: ${p.data.score} of 5`} />)}
        </div>
      </div>
      <p class="bar-ends feel-ends"><small>{fmtShort(from)}</small><small>{fmtShort(list.at(-1)!.data.day)}</small></p>
    </section>
  );
};

/* ---------- Notes ---------- */
const NoteEditor = ({ rec, area, close }: { rec?: Rec<AreaNote>; area: string; close: () => void }) => {
  const [d, setD] = useState<AreaNote>(rec?.data ?? { area, title: '', text: '', pinned: false });
  const set = (x: Partial<AreaNote>) => setD({ ...d, ...x });
  const empty = !d.title.trim() && !d.text.trim();
  return (
    <Dialog title={rec ? 'Edit note' : 'New note'} onClose={close} wide>
      <form onSubmit={e => { e.preventDefault(); if (empty) return; if (rec) areaNotes.patch(rec.id, { title: d.title.trim(), text: d.text, pinned: d.pinned }); else areaNotes.add({ ...d, title: d.title.trim() }); close(); }}>
        <Field label="Title"><input autofocus value={d.title} onInput={e => set({ title: e.currentTarget.value })} /></Field>
        <Field label="Note"><textarea rows={12} value={d.text} onInput={e => set({ text: e.currentTarget.value })} /></Field>
        <Toggle label="Keep at the top" on={d.pinned} set={pinned => set({ pinned })} />
        <footer>
          {rec && <button type="button" class="btn danger" onClick={() => { areaNotes.remove(rec.id); toastDeleted('Note', rec.id); close(); }}>Delete</button>}
          <button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary" disabled={empty}>Save</button>
        </footer>
      </form>
    </Dialog>
  );
};
const Notes = ({ area, focus }: { area: string; focus: string | null }) => {
  const [editing, setEditing] = useState<string | 'new' | null>(focus);
  useEffect(() => { if (focus) setEditing(focus); }, [focus]);
  const list = areaNotes.all.filter(n => n.data.area === area).sort((a, b) => Number(b.data.pinned) - Number(a.data.pinned) || b.updatedAt - a.updatedAt);
  const rec = editing && editing !== 'new' ? areaNotes.get(editing) : undefined;
  const menu = (n: Rec<AreaNote>): MenuItem[] => [
    { label: 'Edit', run: () => setEditing(n.id) },
    renameItem(n.data.title, title => areaNotes.patch(n.id, { title })),
    { label: n.data.pinned ? 'Unpin' : 'Keep at the top', run: () => areaNotes.patch(n.id, { pinned: !n.data.pinned }) },
    { label: 'Move to', off: areas.all.length < 2, children: sortedAreas().filter(a => a.id !== area).map(a => ({ label: a.data.name, run: () => { areaNotes.patch(n.id, { area: a.id }); toast(`Moved to ${a.data.name}`, { label: 'Undo', run: () => areaNotes.patch(n.id, { area }) }); } })) },
    { label: 'Delete', danger: true, run: () => { areaNotes.remove(n.id); toastDeleted('Note', n.id); } },
  ];
  return (
    <section class="goal-board">
      <div class="board-head"><h2>Notes</h2><button type="button" class="btn primary" onClick={() => setEditing('new')}><Icon of="plus" size={12} />Note</button></div>
      <ul class="area-notes">{list.map(n => (
        <li key={n.id} data-rec={n.id} onContextMenu={e => openMenu(e, menu(n), n.data.title || 'Note')}><button type="button" onClick={() => setEditing(n.id)}>
          <b>{n.data.pinned && <Icon of="starred" size={12} />}{n.data.title || 'Untitled'}</b><p>{n.data.text}</p><small>{fmtStamp(n.updatedAt)}</small>
        </button></li>
      ))}</ul>
      {!list.length && <Empty title="No notes yet"><p>Thoughts, research, things people told you.</p></Empty>}
      {(editing === 'new' || rec) && <NoteEditor key={editing} rec={rec} area={area} close={() => setEditing(null)} />}
    </section>
  );
};

/* ---------- Files ---------- */
const download = (f: AreaFile) => void attempt(async () => {
  const b = await readFile(f.file);
  if (!b) throw new Error('That file is not on this device yet. Connect to the internet and try again.');
  await saveFile(f.name, b, f.type || 'application/octet-stream');
});
const Renamer = ({ rec, close }: { rec: Rec<AreaFile>; close: () => void }) => {
  const [name, setName] = useState(rec.data.name);
  return <Dialog title="Rename file" onClose={close}><form onSubmit={e => { e.preventDefault(); if (name.trim()) { areaFiles.patch(rec.id, { name: name.trim() }); close(); } }}><Field label="Name"><input autofocus required value={name} onInput={e => setName(e.currentTarget.value)} /></Field><footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer></form></Dialog>;
};
const Files = ({ area, focus }: { area: string; focus: string | null }) => {
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = areaFiles.all.filter(f => f.data.area === area).sort((a, b) => b.createdAt - a.createdAt);
  const take = async (picked: FileList | null | undefined) => {
    if (!picked?.length) return;
    const all = [...picked];
    setBusy(true);
    let n = 0;
    for (const f of all) if (await attempt(() => attach(area, f))) n++;
    setBusy(false);
    if (input.current) input.current.value = '';
    if (n) toast(n === 1 ? 'File added' : `${n} files added`);
  };
  const rec = naming ? areaFiles.get(naming) : undefined;
  return (
    <section class={`goal-board area-drop ${over ? 'over' : ''}`}
      onDragOver={e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); setOver(true); } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
      onDrop={e => { e.preventDefault(); setOver(false); void take(e.dataTransfer?.files); }}>
      <div class="board-head"><h2>Files</h2><label class="btn primary file-btn"><Icon of="plus" size={12} />{busy ? 'Adding' : 'Files'}<input ref={input} type="file" multiple aria-label="Add files" disabled={busy} onChange={e => void take(e.currentTarget.files)} /></label></div>
      <ul class="area-files">{list.map(f => {
        const items: MenuItem[] = [{ label: 'Download', run: () => download(f.data) }, { label: 'Rename', run: () => setNaming(f.id) }, { label: 'Delete', danger: true, run: () => { areaFiles.remove(f.id); toastDeleted('File', f.id); } }];
        return (
          <li key={f.id} class={focus === f.id ? 'flash' : ''} onContextMenu={e => openMenu(e, items, f.data.name)}>
            <span class="thumb">{f.data.type.startsWith('image/') ? <FileImage id={f.data.file} alt="" /> : <b>{(/\.([a-z\d]{1,4})$/i.exec(f.data.name)?.[1] ?? 'file').toUpperCase()}</b>}</span>
            <button type="button" class="file-name" onClick={() => download(f.data)}><span>{f.data.name}</span><small>{fmtSize(f.data.size)}, added {fmtStamp(f.createdAt)}</small></button>
            <button type="button" class="icon-btn" aria-label={`More for ${f.data.name}`} onClick={e => openMenu(e, items, f.data.name)}><Icon of="dots" size={16} /></button>
          </li>
        );
      })}</ul>
      {!list.length && <Empty title="No files yet"><p>Add documents, certificates or pictures, up to 50 MB each. You can also drop them here.</p></Empty>}
      {rec && <Renamer key={rec.id} rec={rec} close={() => setNaming(null)} />}
    </section>
  );
};

/* ---------- Tasks ---------- */
/** Open tasks on this area's goals, soonest first. */
const tasksIn = (area: string) => openTodos().map(r => ({ r, p: placeOf(r.data.at) })).filter(x => x.p?.goal?.data.area === area).sort((a, b) => (a.r.data.due ?? '9').localeCompare(b.r.data.due ?? '9'));
const Tasks = ({ a }: { a: Rec<Area> }) => {
  const ref = useCarry(), t = today.value, list = tasksIn(a.id);
  return (
    <section class="goal-board" ref={ref}>
      <div class="board-head"><h2>Tasks</h2></div>
      <div class="card"><TaskList at={a.id} name={a.data.name} title={`Just for ${a.data.name}`} /></div>
      {list.length > 0 && <div class="card"><h3>On its goals</h3><ul>{list.map(({ r }) => (
        <li key={r.id} class="path-task" data-rec={r.id} onContextMenu={e => openMenu(e, [{ label: 'Edit', run: () => openSheet({ do: 'edit', id: r.id }) }, { label: 'Move to', run: () => openSheet({ do: 'move', id: r.id }) }, { label: 'Delete', danger: true, run: () => { todos.remove(r.id); toastDeleted('Task', r.id); } }], r.data.text)}>
          <input type="checkbox" class="tick" aria-label={`Done: ${r.data.text}`} checked={false} onChange={() => setDone(r.id, true)} />
          <div class="todo-main"><button type="button" class="todo-text" onClick={() => openSheet({ do: 'edit', id: r.id })}>{r.data.text}</button><div class="meta">{r.data.due && <span class={r.data.due < t ? 'late' : ''}>{relative(r.data.due, t)}</span>}<PlaceTag id={r.data.at} /><ClipChips id={r.id} /></div></div>
        </li>
      ))}</ul></div>}
    </section>
  );
};

/* ---------- Pages ---------- */
type Tab = 'path' | 'tasks' | 'notes' | 'files';
const AreaView = ({ a, start, back }: { a: Rec<Area>; start: { tab: Tab; id: string | null }; back: () => void }) => {
  const [tab, setTab] = useState<Tab>(start.tab);
  const [editing, setEditing] = useState(false), [ratings, setRatings] = useState(false);
  useEffect(() => { setTab(start.tab); }, [start]);
  const count = (l: readonly Rec<{ area: string | null }>[]) => l.filter(r => r.data.area === a.id).length;
  const mine = goals.all.filter(g => g.data.area === a.id);
  const tasks = tasksIn(a.id).length + tasksAt(a.id).filter(x => !x.data.done).length;
  return (
    <>
      <div><button type="button" class="link back" onClick={back}><Icon of="left" size={12} />All areas</button></div>
      <header class="page-head">
        <h1 class="area-h1"><Icon of={areaIcon(a.data.icon)} size={30} />{a.data.name}</h1>
        <div class="actions"><button type="button" class="btn" onClick={() => setEditing(true)}>Edit</button><button type="button" class="icon-btn" aria-label={`More for ${a.data.name}`} onClick={e => openMenu(e, [{ label: 'Delete area', danger: true, run: () => void removeArea(a).then(gone => { if (gone) back(); }) }], a.data.name)}><Icon of="dots" size={16} /></button></div>
      </header>
      {a.data.vision && <p class="vision">{a.data.vision}</p>}
      <HabitsFor id={a.id} />
      <div class="area-stats">
        <div class="card"><h2>How does it feel now?</h2><Rating a={a} />{pulsesOf(a.id).length > 0 && <button type="button" class="link" onClick={() => setRatings(true)}>Earlier ratings</button>}</div>
        <FeelChart a={a} />
      </div>
      <Segmented label="Show" value={tab} set={setTab} options={[{ value: 'path', label: `Goals ${mine.length || ''}` }, { value: 'tasks', label: `Tasks ${tasks || ''}` }, { value: 'notes', label: `Notes ${count(areaNotes.all) + notesAboutRecs(a.id).length || ''}` }, { value: 'files', label: `Files ${count(areaFiles.all) || ''}` }]} />
      {tab === 'path' && <GoalBoard area={a.id} heading="Goals and milestones" />}
      {tab === 'tasks' && <Tasks a={a} />}
      {tab === 'notes' && <><Notes area={a.id} focus={start.id} /><TaggedNotes id={a.id} heading={`Tagged ${a.data.name}`} /></>}
      {tab === 'files' && <Files area={a.id} focus={start.id} />}
      {editing && <AreaEditor rec={a} close={() => setEditing(false)} />}
      {ratings && <Ratings a={a} close={() => setRatings(false)} />}
    </>
  );
};
const AreaCard = ({ a, i, n, open }: { a: Rec<Area>; i: number; n: number; open: () => void }) => {
  const t = today.value;
  const mine = goals.all.filter(g => g.data.area === a.id), live = mine.filter(g => !g.data.done);
  const next = live.flatMap(g => allStops(g.id)).filter(m => !m.data.done && m.data.due).sort((x, y) => x.data.due!.localeCompare(y.data.due!))[0];
  const all = sortedAreas();
  const [editing, setEditing] = useState(false);
  const menu = (e: MouseEvent) => openMenu(e, [
    { label: 'Edit', run: () => setEditing(true) },
    { label: 'Move earlier', off: i === 0, run: () => patchMany(reorder(all, a.id, i - 1)) }, { label: 'Move later', off: i === n - 1, run: () => patchMany(reorder(all, a.id, i + 1)) },
    { label: 'Delete', danger: true, run: () => void removeArea(a) },
  ], a.data.name);
  return (
    <li class="area" data-rec={a.id} onContextMenu={menu}>
      <div class="area-head"><button type="button" class="area-name" onClick={open}><Icon of={areaIcon(a.data.icon)} size={24} /><span>{a.data.name}</span></button><button type="button" class="icon-btn" aria-label={`More for ${a.data.name}`} onClick={menu}><Icon of="dots" size={16} /></button></div>
      <Rating a={a} />
      <ul class="area-goals">{live.slice(0, 3).map(g => <li key={g.id}><span>{g.data.title}{g.data.target && <small><DaysLeft to={g.data.target} small /></small>}</span><div class="goal-parts" role="img" aria-label={`${Math.round(progress(g) * 100)}% of the way`}><i><b style={{ width: `${progress(g) * 100}%` }} /></i></div></li>)}</ul>
      <p class="area-foot"><small>{next ? <>Next: {next.data.title}, <span class={next.data.due! < t ? 'late' : ''}>{when(next.data.due!, t)}</span></> : live.length ? `${live.length} open ${live.length === 1 ? 'goal' : 'goals'}` : mine.length ? 'Every goal finished' : 'No goals yet'}</small></p>
      {editing && <AreaEditor rec={a} close={() => setEditing(false)} />}
    </li>
  );
};
const Page = () => {
  const [at, setAt] = useState<{ area: string; tab: Tab; id: string | null } | null>(null);
  const [adding, setAdding] = useState(false);
  const focus = route.value.focus;
  const list = sortedAreas();
  const unused = STARTERS.filter(([name]) => !list.some(a => a.data.name.toLowerCase() === name.toLowerCase()));
  useEffect(sweepAreas, []);
  useEffect(() => {
    if (!focus) return;
    clearFocus();
    const note = areaNotes.get(focus), file = areaFiles.get(focus);
    const area = note?.data.area ?? file?.data.area ?? focus;
    if (liveArea(area)) setAt({ area, tab: note ? 'notes' : file ? 'files' : 'path', id: note || file ? focus : null });
    else if (note || file) toast('That belongs to an area you deleted');
  }, [focus]);
  const a = at && liveArea(at.area);
  if (a) return <AreaView key={a.id} a={a} start={at} back={() => setAt(null)} />;
  return (
    <>
      <PageHead title="Areas of my life"><button type="button" class="btn primary" onClick={() => setAdding(true)}><Icon of="plus" size={12} />Area</button></PageHead>
      {!list.length && <Empty title="Split life into parts you can plan"><p>Each area holds its own goals, milestones, notes and files. Start with one of these, or name your own.</p></Empty>}
      <ul class="areas">{list.map((x, i) => <AreaCard key={x.id} a={x} i={i} n={list.length} open={() => setAt({ area: x.id, tab: 'path', id: null })} />)}</ul>
      {list.length < 4 && <div class="chips" role="group" aria-label="Suggested areas">{unused.map(([name, i]) => <button type="button" class="chip new" key={name} onClick={() => addArea(name, i)}><Icon of={areaIcon(i)} size={14} />{name}</button>)}</div>}
      {adding && <AreaEditor close={() => setAdding(false)} />}
    </>
  );
};

export default definePage({
  id: 'areas', title: 'Life areas', icon, group: 'grow', position: 2, keywords: 'areas of my life career education path plan timeline milestones files notes', component: Page,
  kinds: {
    area: { label: 'Life area', title: (d: Area) => d.name, text: (d: Area) => d.vision },
    'area-note': { label: 'Area note', title: (d: AreaNote) => d.title || d.text.slice(0, 60), text: (d: AreaNote) => d.text },
    'area-file': { label: 'Area file', title: (d: AreaFile) => d.name },
    'area-pulse': { label: 'Rating', title: () => 'Rating', hidden: true },
  },
  checkins: () => {
    const a = areaToAsk(today.value);
    return a ? [{ id: 'feel', question: `How does ${a.data.name} feel at the moment?`, weight: 4, input: { type: 'rating' as const, low: 'Struggling', high: 'Thriving' }, save: (n: Answer) => rate(a.id, +n) }] : [];
  },
  quickAdd: [{ label: 'Add life area', run: text => { addArea(text); } }],
});
