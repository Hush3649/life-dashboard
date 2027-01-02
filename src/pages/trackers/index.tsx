import { useEffect, useState } from 'preact/hooks';
import { definePage } from '../../core/registry';
import { Icon } from '../../core/icons';
import { clearFocus, go, route } from '../../core/nav';
import { patchMany, type Rec } from '../../core/store';
import { reorder } from '../../core/order';
import { addDays, fmtFull, fmtShort, relative, today, weekStart, type Day } from '../../core/dates';
import { lastDays } from '../../core/ask';
import { saveFile, toCsv } from '../../core/download';
import { attempt, CardName, Dialog, Empty, Field, openMenu, PageHead, Segmented, Tile, toast, toastDeleted, Toggle, useSortable, type MenuItem } from '../../core/ui';
import { parseMoney } from '../finance/money';
import { BarChart, LineChart } from '../fitness/charts';
import { SYMBOLS } from '../habits/Editor';
import { addTracker, byDay, entries, entriesOf, KINDS, lastThirty, latestText, readValue, say, sayEntry, sorted, summary, sweep, toRows, trackerAnswers, trackers, write, writeAndSay, type Entry, type Kind, type Tracker } from './data';
import './trackers.css';

/* ---------- Writing one down ---------- */
const Write = ({ r, day, done }: { r: Rec<Tracker>; day?: Day; done?: () => void }) => {
  const d = r.data, [text, setText] = useState(''), [wrong, setWrong] = useState(false);
  const save = (e: { value: number | null; text: string }) => { writeAndSay(r, e, day); setText(''); setWrong(false); done?.(); };
  const on = entriesOf(r.id).filter(e => e.data.day === (day ?? today.value)).at(-1)?.data.value ?? null;
  if (d.kind === 'yesno') return <div class="trk-picks" role="group" aria-label={d.name}>{[1, 0].map(v => <button type="button" key={v} aria-pressed={on === v} onClick={() => save({ value: v, text: '' })}>{v ? 'Yes' : 'No'}</button>)}</div>;
  if (d.kind === 'score') return <div class="trk-picks" role="group" aria-label={`${d.name}, out of ${d.top}`}>{Array.from({ length: d.top }, (_, i) => i + 1).map(v => <button type="button" key={v} aria-pressed={on === v} onClick={() => save({ value: v, text: '' })}>{v}</button>)}</div>;
  return (
    <form class="trk-write" onSubmit={e => { e.preventDefault(); const v = readValue(d, text); if (v) save(v); else setWrong(!!text.trim()); }}>
      <input aria-label={`${d.name}${d.unit ? `, ${d.unit}` : ''}`} aria-invalid={wrong} inputMode={d.kind === 'words' ? 'text' : 'decimal'} placeholder={d.kind === 'words' ? 'Write it here' : d.kind === 'money' ? '£' : d.unit || 'How many'} value={text} onInput={e => { setText(e.currentTarget.value); setWrong(false); }} />
      <button class="btn">Add</button>
      {wrong && <small role="alert" class="trk-wrong">That needs to be {d.kind === 'money' ? 'an amount, such as 4.50' : 'a number'}.</small>}
    </form>
  );
};

/* ---------- Pictures of it ---------- */
/** The last 30 days, small. A day with nothing written down is a gap, not a zero. */
const Mini = ({ r }: { r: Rec<Tracker> }) => {
  const d = r.data, days = lastThirty(r, today.value), got = days.filter(p => p.value !== null).map(p => p.value!);
  if (d.kind === 'words' || !got.length) return null;
  const high = Math.max(...got, d.kind === 'score' ? d.top : 0), flat = d.adds || d.kind === 'score' || d.kind === 'money', low = flat ? Math.min(0, ...got) : Math.min(...got), part = (v: number) => (high === low ? 0.5 : (v - low) / (high - low));
  return (
    <div class={`trk-mini ${d.kind === 'yesno' ? 'yes' : ''}`} role="img" aria-label={`The last 30 days: ${summary(r, today.value)}`}>
      {days.map(p => <i key={p.day} title={`${fmtShort(p.day)}: ${p.value === null ? 'nothing written down' : say(d, p.value)}`} class={p.value === null ? 'none' : d.kind === 'yesno' ? (p.value ? 'on' : 'off') : 'on'} style={p.value === null || d.kind === 'yesno' ? undefined : { height: `${Math.round(12 + part(p.value) * 88)}%` }} />)}
    </div>
  );
};
const RANGES = [{ value: '30', label: '30 days' }, { value: '90', label: '3 months' }, { value: '365', label: 'A year' }] as const;
const Chart = ({ r, n }: { r: Rec<Tracker>; n: number }) => {
  const d = r.data, t = today.value, from = addDays(t, 1 - n), points = byDay(r).filter(p => p.day >= from), goal = d.aim === null ? undefined : { value: d.aim, label: `Aim: ${say(d, d.aim)}` };
  const show = (v: number) => say(d, v), axis = (v: number) => (d.kind === 'money' ? `£${v / 100}` : String(v));
  if (!points.length) return <p class="muted">Nothing written down in this time.</p>;
  if (d.adds || d.kind === 'money' || d.kind === 'yesno') {
    // A year of days is too thin to read, so it is drawn week by week.
    const weekly = n > 90 || d.kind === 'yesno', m = new Map<Day, number>();
    for (const p of points) { const k = weekly ? weekStart(p.day) : p.day; m.set(k, (m.get(k) ?? 0) + p.value); }
    const start = weekly ? weekStart(from) : from, step = weekly ? 7 : 1, bars = [];
    for (let day = start; day <= t; day = addDays(day, step)) bars.push({ day, value: m.get(day) ?? 0 });
    return <><BarChart name={d.name} bars={bars} goal={weekly ? undefined : goal} show={d.kind === 'yesno' ? v => `${v} ${v === 1 ? 'day' : 'days'}` : show} axis={axis} tip={() => (weekly ? 'That week' : '')} />{weekly && <p class="muted small">{d.kind === 'yesno' ? 'Days with a yes, week by week.' : 'Added up week by week.'}</p>}</>;
  }
  return points.length > 1 ? <LineChart name={d.name} dots={points} goal={goal} show={show} axis={axis} /> : <p class="muted">One so far: {show(points[0].value)}. A chart starts with the second.</p>;
};

/* ---------- One tracker ---------- */
const EntryBox = ({ r, e, close }: { r: Rec<Tracker>; e: Rec<Entry>; close: () => void }) => {
  const d = r.data, [day, setDay] = useState(e.data.day), [text, setText] = useState(d.kind === 'words' ? e.data.text : d.kind === 'money' ? String((e.data.value ?? 0) / 100) : d.kind === 'yesno' ? (e.data.value ? 'yes' : 'no') : String(e.data.value));
  const v = readValue(d, text);
  return (
    <Dialog title="Change this one" onClose={close}><form onSubmit={x => { x.preventDefault(); if (v && day) { entries.patch(e.id, { ...v, day }); close(); } }}>
      <Field label={d.name}>{d.kind === 'yesno' ? <select value={text} onChange={x => setText(x.currentTarget.value)}><option value="yes">Yes</option><option value="no">No</option></select> : <input autofocus required value={text} onInput={x => setText(x.currentTarget.value)} />}</Field>
      <Field label="Day"><input type="date" required max={today.value} value={day} onInput={x => setDay(x.currentTarget.value)} /></Field>
      <footer><button type="button" class="btn danger" onClick={() => { entries.remove(e.id); toastDeleted('Entry', e.id); close(); }}>Delete</button><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary" disabled={!v}>Save</button></footer>
    </form></Dialog>
  );
};
const Detail = ({ r, edit, close }: { r: Rec<Tracker>; edit: () => void; close: () => void }) => {
  const t = today.value, d = r.data, [n, setN] = useState<'30' | '90' | '365'>('30'), [day, setDay] = useState(t), [more, setMore] = useState(false), [one, setOne] = useState<string | null>(null);
  const all = entriesOf(r.id).reverse(), rec = all.find(e => e.id === one);
  return (
    <Dialog title={d.name} onClose={close} wide>
      <div class="trk-add"><Write key={day} r={r} day={day} /><input type="date" aria-label="Day" max={t} value={day} onInput={e => { const v = e.currentTarget.value; if (v && v <= t) setDay(v); }} /></div>
      {d.kind !== 'words' && all.length > 0 && <><div class="trk-range"><p>{summary(r, t, lastDays(t, +n))}</p><Segmented label="How far back" value={n} set={setN} options={[...RANGES]} /></div><Chart r={r} n={+n} /></>}
      {all.length > 0 ? <><h3>Everything written down</h3><ul class="lines">{all.slice(0, more ? 400 : 8).map(e => <li class="line" key={e.id}><button type="button" onClick={() => setOne(e.id)}><span>{sayEntry(d, e.data)}</span><small>{relative(e.data.day, t)}</small></button></li>)}</ul>
        {all.length > 8 && <button type="button" class="link self-start" onClick={() => setMore(!more)}>{more ? 'Show fewer' : `Show all ${all.length}`}</button>}</> : <p class="muted">Nothing written down yet.</p>}
      <footer><button type="button" class="btn" onClick={edit}>Edit</button><button type="button" class="btn primary" onClick={close}>Done</button></footer>
      {rec && <EntryBox key={rec.id} r={r} e={rec} close={() => setOne(null)} />}
    </Dialog>
  );
};
const Editor = ({ rec, first, close }: { rec?: Rec<Tracker>; first?: Partial<Tracker>; close: () => void }) => {
  const [d, setD] = useState<Partial<Tracker>>(() => ({ name: '', icon: 'chart-line', kind: 'number', unit: '', top: 5, adds: false, home: true, ask: false, ...first, ...rec?.data }));
  const start = rec?.data.aim ?? first?.aim ?? null, [aim, setAim] = useState(start === null ? '' : String(d.kind === 'money' ? start / 100 : start));
  const set = (x: Partial<Tracker>) => setD(o => ({ ...o, ...x })), kind = d.kind!, fixed = !!rec && entriesOf(rec.id).length > 0;
  const save = (e: Event) => {
    e.preventDefault();
    if (!d.name!.trim()) return;
    const n = kind === 'money' ? parseMoney(aim) : aim.trim() && Number.isFinite(+aim) ? +aim : null, data = { ...d, name: d.name!.trim(), aim: kind === 'yesno' || kind === 'words' ? null : n, adds: kind === 'number' || kind === 'money' ? d.adds : false };
    if (rec) trackers.patch(rec.id, data); else addTracker(data);
    close();
  };
  return (
    <Dialog title={rec ? 'Edit tracker' : 'New tracker'} onClose={close}>
      <form onSubmit={save}>
        <Field label="What to keep track of"><input autofocus required placeholder="Mood" value={d.name} onInput={e => set({ name: e.currentTarget.value })} /></Field>
        <Field label="What you write down" hint={fixed ? 'This stays as it is, because there are entries already.' : `For example: ${KINDS[kind][1].toLowerCase()}.`}>
          <select value={kind} disabled={fixed} onChange={e => { const k = e.currentTarget.value as Kind; set({ kind: k, adds: k === 'money' }); }}>{(Object.keys(KINDS) as Kind[]).map(k => <option key={k} value={k}>{KINDS[k][0]}</option>)}</select></Field>
        {(kind === 'number' || kind === 'score' || kind === 'money') && <div class="row">
          {kind === 'number' && <Field label="Unit (optional)"><input placeholder="cups" value={d.unit} onInput={e => set({ unit: e.currentTarget.value.trim() })} /></Field>}
          {kind === 'score' && <Field label="Out of"><select value={d.top} onChange={e => set({ top: +e.currentTarget.value })}><option value={3}>3</option><option value={5}>5</option><option value={10}>10</option></select></Field>}
          <Field label="Aim (optional)"><input inputMode="decimal" value={aim} onInput={e => setAim(e.currentTarget.value)} /></Field>
        </div>}
        {(kind === 'number' || kind === 'money') && <Toggle label="Add up each day" hint="For things like cups of tea. Off, the latest one that day counts." on={!!d.adds} set={adds => set({ adds })} />}
        <Toggle label="Card on Home" on={!!d.home} set={home => set({ home })} />
        <Toggle label="Ask me every day" hint="It joins the daily questions on Home until you have answered." on={!!d.ask} set={ask => set({ ask })} />
        <div class="field"><span>Symbol</span><div class="hab-symbols" role="group" aria-label="Symbol">{[['chart-line', 'Chart'] as const, ...SYMBOLS].map(([i, name]) => <button type="button" key={i} aria-label={name} title={name} aria-pressed={d.icon === i} onClick={() => set({ icon: i })}><Icon of={i} /></button>)}</div></div>
        <footer>{rec && <button type="button" class="btn danger" onClick={() => { trackers.remove(rec.id); toastDeleted('Tracker', rec.id); close(); }}>Delete</button>}<button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};

/* ---------- Cards ---------- */
const Face = ({ r }: { r: Rec<Tracker> }) => {
  const t = today.value, last = latestText(r, t), words = r.data.kind === 'words';
  return (
    <>
      {last ? <p class={`trk-now ${words ? 'words' : ''}`}><b>{last.value}</b><small>{last.when}</small></p> : <p class="muted">Nothing written down yet.</p>}
      <Mini r={r} />
      {last && <p class="muted small">{summary(r, t)}</p>}
      <Write r={r} />
    </>
  );
};
const Card = ({ r, open, menu }: { r: Rec<Tracker>; open: () => void; menu: () => MenuItem[] }) => (
  <li class="card trk" id={`rec-${r.id}`} data-sort-id={r.id} onContextMenu={e => openMenu(e, menu(), r.data.name)}>
    <header class="hab-head"><Tile icon={r.data.icon} page="trackers" /><h2><button type="button" onClick={open}>{r.data.name}</button></h2>
      <span class="grip" data-grip aria-hidden="true"><Icon of="grip" size={14} /></span>
      <button type="button" class="icon-btn" aria-label={`More for ${r.data.name}`} onClick={e => openMenu(e, menu(), r.data.name)}><Icon of="dots" size={16} /></button></header>
    <Face r={r} />
  </li>
);
const IDEAS: (Partial<Tracker> & { name: string; kind: Kind })[] = [
  { name: 'Mood', kind: 'score', icon: 'heart-pulse', ask: true }, { name: 'Energy', kind: 'score', icon: 'zap' }, { name: 'Coffee', kind: 'number', unit: 'cups', adds: true, icon: 'utensils' },
  { name: 'Took my vitamins', kind: 'yesno', icon: 'badge-check' }, { name: 'Money found', kind: 'money', adds: true, icon: 'coins' }, { name: 'Good thing today', kind: 'words', icon: 'sunrise' },
];
const Page = () => {
  const [open, setOpen] = useState<string | null>(null), [editing, setEditing] = useState<Rec<Tracker> | Partial<Tracker> | null>(null), list = sorted(), focus = route.value.focus;
  useEffect(sweep, []);
  useEffect(() => { if (focus) { if (trackers.get(focus)) setOpen(focus); clearFocus(); } }, [focus]);
  const ref = useSortable((id, _l, i) => patchMany(reorder(sorted(), id, i)));
  const seen = list.find(r => r.id === open), rec = editing && 'kind' in editing && 'data' in editing ? editing as Rec<Tracker> : undefined;
  const menu = (r: Rec<Tracker>) => (): MenuItem[] => [
    { label: 'Open', icon: 'chart-line', run: () => setOpen(r.id) }, { label: 'Edit', icon: 'pencil', run: () => setEditing(r) },
    { label: r.data.home ? 'Take off Home' : 'Show on Home', icon: 'home', run: () => trackers.patch(r.id, { home: !r.data.home }) },
    { label: 'Save as a spreadsheet', icon: 'save', run: () => void attempt(() => saveFile(`${r.data.name}.csv`, toCsv(toRows(r)), 'text/csv')) },
    { label: 'Delete', icon: 'trash', danger: true, line: true, run: () => { trackers.remove(r.id); toastDeleted('Tracker', r.id); } },
  ];
  const ideas = IDEAS.filter(i => !list.some(r => r.data.name === i.name));
  return (
    <>
      <PageHead title="Trackers"><button type="button" class="btn primary" onClick={() => setEditing({})}><Icon of="plus" size={14} />Tracker</button></PageHead>
      {!list.length && <Empty title="Keep track of anything"><p>A number, a yes or no, a score, money or a few words. Each one gets a chart, and a card on Home if you like.</p></Empty>}
      <ul class="trk-grid" ref={ref} data-sort-list="trackers">{list.map(r => <Card key={r.id} r={r} open={() => setOpen(r.id)} menu={menu(r)} />)}</ul>
      {ideas.length > 0 && list.length < 4 && <section class="card hab-card"><h2>{list.length ? 'You could add' : 'Good ones to start with'}</h2><div class="hab-ideas">{ideas.map(i => <button type="button" key={i.name} onClick={() => { const r = addTracker(i); toast(`${i.name} added`, { label: 'Change it', run: () => setEditing(r) }); }}><Tile icon={i.icon!} page="trackers" /><span><b>{i.name}</b><small>{KINDS[i.kind][0]}</small></span><Icon of="plus" size={16} /></button>)}</div></section>}
      {seen && <Detail key={seen.id} r={seen} close={() => setOpen(null)} edit={() => { setOpen(null); setEditing(seen); }} />}
      {editing && <Editor key={rec?.id ?? 'new'} rec={rec} first={rec ? undefined : editing as Partial<Tracker>} close={() => setEditing(null)} />}
    </>
  );
};
/** One component for each tracker, kept, so a redraw of Home does not throw away what is being typed. */
const made = new Map<string, () => preact.JSX.Element | null>();
const homeCard = (id: string) => {
  if (!made.has(id)) made.set(id, () => {
    const r = trackers.all.find(x => x.id === id);
    return r ? <section class="card trk"><header class="hab-head"><h2><CardName>{r.data.name}</CardName></h2><button type="button" class="link" aria-label={`Open ${r.data.name}`} onClick={() => go('trackers', id)}>Open</button></header><Face r={r} /></section> : null;
  });
  return made.get(id)!;
};

export default definePage({
  id: 'trackers', title: 'Trackers', icon: 'chart-line', group: 'grow', position: 3, keywords: 'track log record measure mood score count own custom chart number diary symptom', component: Page,
  kinds: {
    tracker: { label: 'Tracker', title: (d: Tracker) => d.name, text: (d: Tracker) => d.unit },
    'tracker-entry': { label: 'Tracker entry', title: (d: Entry) => `${trackers.get(d.tracker)?.data.name ?? 'Tracker'}, ${fmtFull(d.day)}`, text: (d: Entry) => d.text, hidden: true },
  },
  homeCards: () => sorted().filter(r => r.data.home).map(r => ({ id: r.id, title: r.data.name, icon: r.data.icon, component: homeCard(r.id), remove: () => trackers.patch(r.id, { home: false }) })),
  checkins: () => sorted().filter(r => r.data.ask && !entriesOf(r.id).some(e => e.data.day === today.value)).map(r => {
    const d = r.data;
    return { id: `tracker:${r.id}`, question: `${d.name} today?`, weight: 21,
      input: d.kind === 'yesno' ? { type: 'choice' as const, options: [{ label: 'Yes', value: 'yes' }, { label: 'No', value: 'no' }] } : d.kind === 'words' ? { type: 'text' as const } : d.kind === 'score' ? { type: 'choice' as const, options: Array.from({ length: d.top }, (_, i) => ({ label: String(i + 1), value: String(i + 1) })) } : { type: 'number' as const, unit: d.kind === 'money' ? 'pounds' : d.unit || 'number' },
      save: (a: string | number) => { const v = readValue(d, String(a)); if (v) write(r, v); } };
  }),
  answers: trackerAnswers,
  quickAdd: [{ label: 'Keep track of', run: text => { addTracker({ name: text }); } }],
});
