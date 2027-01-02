import { useEffect, useMemo, useState } from 'preact/hooks';
import { definePage, type Answer } from '../../core/registry';
import { Icon } from '../../core/icons';
import type { Rec } from '../../core/store';
import { addMonths, fmtFull, today } from '../../core/dates';
import { clearFocus, route } from '../../core/nav';
import { Offers } from '../../offers/Offers';
import { bucketOffers, noBucket } from '../../offers/data';
import { DaysLeft } from '../../core/DaysLeft';
import { attempt, Dialog, Empty, Field, openMenu, PageHead, Segmented, toast, toastDeleted, type MenuItem, renameItem } from '../../core/ui';
import { blankItem, bucket, categories, changeCategory, findAlike, importWarnings, PRIORITIES, readImport, setStage, STAGES, type Bucket, type Priority, type Stage } from './data';
import './style.css';

const icon = 'mountain';
const PRIORITY = { high: 'High', medium: 'Medium', low: 'Low' };

const Editor = ({ rec, stage, close }: { rec?: Rec<Bucket>; stage: Stage; close: () => void }) => {
  const [d, setD] = useState<Bucket>(rec?.data ?? { ...blankItem(), stage });
  const set = (x: Partial<Bucket>) => setD({ ...d, ...x });
  const twin = d.title.trim() && d.title !== rec?.data.title ? findAlike(d.title, rec?.id) : undefined;
  const save = (e: Event) => {
    e.preventDefault();
    if (!d.title.trim()) return;
    const clean = { ...d, title: d.title.trim(), category: d.category.trim(), place: d.place.trim(), achievedOn: d.stage === 'achieved' ? (d.achievedOn ?? today.peek()) : null };
    if (rec) { const { stage: to, achievedOn, ...rest } = clean; bucket.patch(rec.id, rest); setStage(rec.id, to); if (achievedOn) bucket.patch(rec.id, { achievedOn }); }
    else bucket.add(clean);
    close();
  };
  return (
    <Dialog title={rec ? 'Edit bucket list goal' : 'New bucket list goal'} onClose={close}>
      <form onSubmit={save}>
        <Field label="Goal"><input autofocus required value={d.title} onInput={e => set({ title: e.currentTarget.value })} /></Field>
        {twin && <p class="notice">This looks like "{twin.data.title}", which is already on your list. You can still save it.</p>}
        <fieldset><legend>Stage</legend><Segmented label="Stage" value={d.stage} options={STAGES} set={stage => set({ stage })} /></fieldset>
        <div class="row">
          <Field label="Category"><input list="bucket-categories" placeholder="Travel, skills..." value={d.category} onInput={e => set({ category: e.currentTarget.value })} /></Field>
          <Field label="Place"><input value={d.place} onInput={e => set({ place: e.currentTarget.value })} /></Field>
        </div>
        <datalist id="bucket-categories">{categories().map(c => <option key={c} value={c} />)}</datalist>
        <div class="row">
          <Field label="Target date"><input type="date" value={d.target ?? ''} onInput={e => set({ target: e.currentTarget.value || null })} /></Field>
          <Field label="Priority"><select value={d.priority} onChange={e => set({ priority: e.currentTarget.value as Priority })}>{PRIORITIES.map(p => <option key={p} value={p}>{PRIORITY[p]}</option>)}</select></Field>
          {d.stage === 'achieved' && <Field label="Achieved on"><input type="date" value={d.achievedOn ?? today.value} onInput={e => set({ achievedOn: e.currentTarget.value || null })} /></Field>}
        </div>
        <Field label="Notes"><textarea rows={3} value={d.notes} onInput={e => set({ notes: e.currentTarget.value })} /></Field>
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};

const Importer = ({ close }: { close: () => void }) => {
  const [text, setText] = useState('');
  const [flipped, setFlipped] = useState<ReadonlySet<number>>(new Set());
  const rows = useMemo(() => readImport(text).slice(0, 1000), [text]);
  const warnings = useMemo(() => importWarnings(rows), [rows]);
  // Likely duplicates start unticked. Ticking or unticking a row flips it from that start.
  const on = (i: number) => (warnings[i] === null) !== flipped.has(i);
  const chosen = rows.filter((_, i) => on(i)), twins = warnings.filter(Boolean).length;
  const change = (s: string) => { setText(s); setFlipped(new Set()); };
  const run = () => {
    for (const r of chosen) bucket.add(r);
    toast(`Added ${chosen.length} ${chosen.length === 1 ? 'goal' : 'goals'}`);
    close();
  };
  return (
    <Dialog title="Import many" onClose={close} wide>
      <Field label="One goal per line, or a table with headings" hint="Headings it knows: title, category, date, priority, place, notes, stage.">
        <textarea autofocus rows={6} placeholder={'See the northern lights\nLearn to surf'} value={text} onInput={e => change(e.currentTarget.value)} />
      </Field>
      <label class="btn file-btn">Choose a CSV or text file<input type="file" accept=".csv,.tsv,.txt,text/*" onChange={e => { const f = e.currentTarget.files?.[0]; if (f) void attempt(async () => change(await f.text())); }} /></label>
      {twins > 0 && <p class="notice">{twins === 1 ? '1 looks like a duplicate, so it is' : `${twins} look like duplicates, so they are`} not ticked. Tick any you want anyway.</p>}
      {rows.length > 0 && (
        <ul class="import-rows">{rows.map((r, i) => (
          <li key={i}><label><input type="checkbox" checked={on(i)} onChange={() => setFlipped(f => { const n = new Set(f); if (!n.delete(i)) n.add(i); return n; })} />
            <span>{r.title}<small class={warnings[i] ? 'twin' : ''}>{warnings[i] ?? [r.category, r.place, r.target && fmtFull(r.target)].filter(Boolean).join(', ')}</small></span></label></li>
        ))}</ul>
      )}
      <footer><button type="button" class="btn" onClick={close}>Cancel</button><button type="button" class="btn primary" disabled={!chosen.length} onClick={run}>Add {chosen.length || ''}</button></footer>
    </Dialog>
  );
};

const itemMenu = (r: Rec<Bucket>, edit: () => void): MenuItem[] => [
  { label: 'Edit', run: edit },
  ...STAGES.filter(s => s.value !== r.data.stage).map(s => ({ label: `Move to ${s.label.toLowerCase()}`, run: () => setStage(r.id, s.value) })),
  { label: 'Delete', danger: true, run: () => { bucket.remove(r.id); toastDeleted('Goal', r.id); } },
];
const Item = ({ r, edit, flash }: { r: Rec<Bucket>; edit: () => void; flash: boolean }) => {
  const d = r.data, at = STAGES.findIndex(s => s.value === d.stage);
  const menu = (e: MouseEvent) => openMenu(e, itemMenu(r, edit), d.title);
  const next = STAGES[at + 1];
  return (
    <li id={`rec-${r.id}`} class={`bucket ${d.stage} ${flash ? 'flash' : ''}`} onContextMenu={menu}>
      <div class="bucket-top"><small>{d.category || 'No category'}</small><button type="button" class="icon-btn" aria-label={`More for ${d.title}`} onClick={menu}><Icon of="dots" size={16} /></button></div>
      <button type="button" class="bucket-title" onClick={edit}>{d.title}</button>
      <p class="meta">
        {d.place && <span>{d.place}</span>}
        {d.stage === 'achieved' ? d.achievedOn && <span>{fmtFull(d.achievedOn)}</span> : d.target && <><span>{fmtFull(d.target)}</span><DaysLeft to={d.target} small /></>}
        {d.stage !== 'achieved' && d.priority !== 'medium' && <span>{PRIORITY[d.priority]} priority</span>}
      </p>
      {d.notes && <p class="bucket-notes">{d.notes}</p>}
      <div class="bucket-stage">
        <span class="goal-parts" aria-hidden="true">{STAGES.map((s, i) => <i key={s.value}><b style={{ width: i <= at ? '100%' : 0 }} /></i>)}</span>
        <small>{STAGES[at].label}</small>
        {next && <button type="button" class="btn" aria-label={`Move ${d.title} to ${next.label.toLowerCase()}`} onClick={() => setStage(r.id, next.value)}>{next.value === 'motion' ? 'Start' : 'Achieved'}</button>}
      </div>
    </li>
  );
};

type Sort = 'priority' | 'target' | 'new' | 'az';
const SORTS: Record<Sort, (a: Rec<Bucket>, b: Rec<Bucket>) => number> = {
  priority: (a, b) => PRIORITIES.indexOf(a.data.priority) - PRIORITIES.indexOf(b.data.priority) || a.createdAt - b.createdAt,
  target: (a, b) => (a.data.target ?? '9').localeCompare(b.data.target ?? '9'),
  new: (a, b) => b.createdAt - a.createdAt,
  az: (a, b) => a.data.title.localeCompare(b.data.title),
};
const VIEW_KEY = 'bucket-view';
const Page = () => {
  const [stage, setStageView] = useState<Stage | 'all'>('all');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState<Sort>('priority');
  const [view, setView] = useState<'grid' | 'list'>(() => (localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'));
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [importing, setImporting] = useState(false);
  const [flash, setFlash] = useState('');
  const focus = route.value.focus;
  useEffect(() => {
    if (!focus) return;
    clearFocus();
    if (!bucket.get(focus)) return;
    setStageView('all');
    setCategory('');
    setFlash(focus);
    setTimeout(() => document.getElementById(`rec-${focus}`)?.scrollIntoView({ block: 'center' }), 30);
    setTimeout(() => setFlash(''), 1800);
  }, [focus]);
  const cats = categories(), [empty] = useState(noBucket);
  const cat = cats.includes(category) ? category : '';
  const inCat = bucket.all.filter(r => !cat || r.data.category === cat);
  // Achieved ones sink to the end when everything is shown.
  const shown = inCat.filter(r => stage === 'all' || r.data.stage === stage).sort((a, b) => Number(a.data.stage === 'achieved') - Number(b.data.stage === 'achieved') || SORTS[sort](a, b));
  const rec = editing && editing !== 'new' ? bucket.get(editing) : undefined;
  const look = (v: 'grid' | 'list') => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* only a convenience */ } };
  return (
    <>
      <PageHead title="Bucket list">
        <button type="button" class="btn" onClick={() => setImporting(true)}>Import many</button>
        <button type="button" class="btn primary" onClick={() => setEditing('new')}><Icon of="plus" size={12} />Goal</button>
      </PageHead>
      <div class="chips">
        {[{ value: 'all' as const, label: 'All' }, ...STAGES].map(s => <button type="button" class="chip" key={s.value} aria-pressed={stage === s.value} onClick={() => setStageView(s.value)}>{s.label} <small>{s.value === 'all' ? inCat.length : inCat.filter(r => r.data.stage === s.value).length}</small></button>)}
      </div>
      <div class="bucket-tools">
        {cats.length > 0 && <select aria-label="Category" value={cat} onChange={e => setCategory(e.currentTarget.value)}><option value="">Every category</option>{cats.map(c => <option key={c} value={c}>{c}</option>)}</select>}
        {cat && <button type="button" class="icon-btn" aria-label={`Options for ${cat}`} title="Rename or delete this category" onClick={e => openMenu(e, [
          renameItem(cat, name => { const undo = changeCategory(cat, name); setCategory(name); toast(`${cat} is now ${name}`, { label: 'Undo', run: undo }); }, { title: 'Rename this category' }),
          { label: 'Delete category', danger: true, run: () => { const undo = changeCategory(cat, ''); toast(`${cat} deleted. Its goals stay`, { label: 'Undo', run: undo }); } },
        ], cat)}><Icon of="dots" size={16} /></button>}
        <select aria-label="Sort by" value={sort} onChange={e => setSort(e.currentTarget.value as Sort)}><option value="priority">Priority</option><option value="target">Target date</option><option value="new">Newest</option><option value="az">A to Z</option></select>
        <Segmented label="View" value={view} set={look} options={[{ value: 'grid', label: 'Grid' }, { value: 'list', label: 'List' }]} />
      </div>
      <ul class={`buckets ${view}`}>{shown.map(r => <Item key={r.id} r={r} edit={() => setEditing(r.id)} flash={flash === r.id} />)}</ul>
      {empty && <Offers title="Found in your goals" list={bucketOffers()} add={o => {
        const r = bucket.add({ ...blankItem(), ...o.data, stage: 'motion' });
        toast(`${o.name} is on your bucket list`, { label: 'Undo', run: () => bucket.remove(r.id) });
      }} />}
      {!shown.length && <Empty title={bucket.all.length ? 'Nothing here yet' : 'What do you want to do in your life?'}>{!bucket.all.length && <p>Add one thing, or paste in a whole list.</p>}</Empty>}
      {(editing === 'new' || rec) && <Editor key={editing} rec={rec} stage={stage === 'all' ? 'dreaming' : stage} close={() => setEditing(null)} />}
      {importing && <Importer close={() => setImporting(false)} />}
    </>
  );
};

export default definePage({
  id: 'bucket', title: 'Bucket list', icon, group: 'grow', position: 3, keywords: 'dreams wishes life goals travel', component: Page,
  kinds: { 'bucket-item': { label: 'Bucket list goal', title: (d: Bucket) => d.title, text: (d: Bucket) => `${d.category} ${d.place} ${d.notes}` } },
  dates: (from, to) => bucket.all.filter(r => r.data.target && r.data.target >= from && r.data.target <= to).map(r => ({
    id: r.id, title: r.data.title, day: r.data.target!, note: r.data.place || 'Bucket list', done: r.data.stage === 'achieved', remind: [0, 30], toggle: () => setStage(r.id, r.data.stage === 'achieved' ? 'motion' : 'achieved'),
  })),
  checkins: () => {
    const t = today.value;
    const due = bucket.all.filter(r => r.data.stage !== 'achieved' && r.data.target && r.data.target < t).sort(SORTS.target)[0];
    return due ? [{
      id: `bucket:${due.id}`, question: `Did "${due.data.title}" happen?`, weight: 6,
      input: { type: 'choice' as const, options: [{ label: 'Yes', value: 'yes' }, { label: 'Give it three months', value: 'later' }, { label: 'Not yet', value: 'no' }] },
      save: (a: Answer) => { if (a === 'yes') setStage(due.id, 'achieved'); if (a === 'later') bucket.patch(due.id, { target: addMonths(t, 3) }); },
    }] : [];
  },
  quickAdd: [{ label: 'Add to bucket list', run: text => { bucket.add(blankItem(text.trim())); } }],
});
