import { useEffect, useMemo, useState } from 'preact/hooks';
import { definePage } from '../../core/registry';
import { Icon } from '../../core/icons';
import { newId, patchMany, type Rec } from '../../core/store';
import { addDays, fmtFull, fmtLong, fmtShort, isDay, now, relative, relativeIn, toDay, today, weekStart, type Day } from '../../core/dates';
import { clearFocus, go, route } from '../../core/nav';
import { saveFile } from '../../core/download';
import { CardName, attempt, Dialog, Empty, openMenu, PageHead, Segmented, toast, toastDeleted, useSortable, type MenuItem, renameItem } from '../../core/ui';
import { addTodo } from '../todo/data';
import {
  addQuick, appendDaily, dailyFor, dailyId, daysWritten, formatOf, isBlank, isSong, noteAsText, notes, PART_NAMES, quickNotes, ratingOf, saveFormat, searchText, snippet, songOf, STANDARD, streak, TYPE_NAMES,
  writeDaily, writeNote, writeQuick, type Note, type NoteType, type Part, type PartType, type QuickNote,
} from './data';
import { parseSong, songName, type Song } from './song';
import { PartFields, SongPlayer, useAutosave } from './parts';
import './notes.css';

const SONG = 'music';

const copyText = (text: string) => void attempt(async () => { await navigator.clipboard.writeText(text); toast('Copied'); });
const noteHead = (r: Rec<Note>) => [fmtFull(r.data.day), r.data.title].filter(Boolean).join(': ');
const noteMenu = (r: Rec<Note>, after?: () => void): MenuItem[] => {
  const text = () => noteAsText(r.data.type, noteHead(r), r.data.parts);
  return [
    { label: 'Copy as text', run: () => copyText(text()) },
    { label: 'Save as a file', run: () => void attempt(() => saveFile(`${r.data.type}-${r.data.day}.txt`, text())) },
    { label: 'Delete', danger: true, run: () => { notes.remove(r.id); toastDeleted(TYPE_NAMES[r.data.type], r.id); after?.(); } },
  ];
};

/* ---------- Format ---------- */
const FormatEditor = ({ type, close }: { type: NoteType; close: () => void }) => {
  const [parts, setParts] = useState<Part[]>(() => formatOf(type).filter(p => !p.off));
  const removed = formatOf(type).filter(p => p.off && !parts.some(x => x.id === p.id));
  const [kind, setKind] = useState<PartType>('long');
  const ref = useSortable((id, _l, i) => setParts(list => { const rest = list.filter(p => p.id !== id); rest.splice(i, 0, list.find(p => p.id === id)!); return rest; }));
  const save = (e: Event) => {
    e.preventDefault();
    saveFormat(type, parts.map(p => ({ id: p.id, type: p.type, label: p.label.trim() || PART_NAMES[p.type] })));
    close();
  };
  return (
    <Dialog title={`${TYPE_NAMES[type]} format`} onClose={close}>
      <form onSubmit={save}>
        <p class="muted">{type === 'quick' ? 'Every quick note starts with its text. Add anything else you want under it.' : 'Choose the sections and their order. Older notes keep whatever you wrote in them.'}</p>
        <ul class="format" ref={ref} data-sort-list="format">
          {parts.map(p => (
            <li key={p.id} data-sort-id={p.id}>
              <span class="grip" data-grip aria-hidden="true"><Icon of="grip" size={14} /></span>
              <input aria-label={`Section name, ${PART_NAMES[p.type]}`} title="Alt and the arrow keys move it" value={p.label} onInput={e => { const label = e.currentTarget.value; setParts(parts.map(x => (x.id === p.id ? { ...x, label } : x))); }} />
              <small>{PART_NAMES[p.type]}</small>
              <button type="button" class="icon-btn" aria-label={`Remove ${p.label}`} onClick={() => setParts(parts.filter(x => x.id !== p.id))}><Icon of="close" size={14} /></button>
            </li>
          ))}
        </ul>
        <div class="format-add">
          <select aria-label="Kind of section" value={kind} onChange={e => setKind(e.currentTarget.value as PartType)}>{Object.entries(PART_NAMES).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
          <button type="button" class="btn" onClick={() => setParts([...parts, { id: newId(), label: kind === 'song' ? 'Song of the day' : '', type: kind }])}><Icon of="plus" size={12} />Add section</button>
        </div>
        {removed.length > 0 && <div class="choices">{removed.map(p => <button type="button" class="chip new" key={p.id} onClick={() => setParts([...parts, { ...p, off: undefined }])}><Icon of="plus" size={10} />Bring back {p.label}</button>)}</div>}
        <footer><button type="button" class="link" onClick={() => setParts(STANDARD[type])}>Use the standard format</button><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save format</button></footer>
      </form>
    </Dialog>
  );
};

/* ---------- Daily and diary ---------- */
const NoteEditor = ({ id, type, day }: { id: string; type: Note['type']; day: Day }) => {
  const rec = notes.all.find(r => r.id === id);
  const { waiting, change } = useAutosave(d => writeNote(id, type, day, { ...(d.title !== undefined && { title: d.title }), parts: d.parts }));
  return (
    <article class="card note-sheet">
      {type === 'diary' && <input class="note-title" aria-label="Title" placeholder="Title (optional)" value={waiting.title ?? rec?.data.title ?? ''} onInput={e => change({ title: e.currentTarget.value })} />}
      <PartFields type={type} saved={rec?.data.parts ?? {}} waiting={waiting} change={change} />
      <small class="note-state" role="status">{Object.keys(waiting).length ? 'Saving' : rec ? 'Saved' : 'Saves as you write'}</small>
    </article>
  );
};
const WEEKS = 26;
/** One square a day. Filled once something is written, stronger the better the day was. */
const DayGrid = ({ days, pick, chosen }: { days: ReadonlyMap<Day, number | null>; pick: (d: Day) => void; chosen: Day }) => {
  const t = today.value;
  const first = addDays(weekStart(t), -7 * (WEEKS - 1));
  const run = streak(days, t);
  return (
    <section class="card day-grid">
      <header><h2>{run > 1 ? `${run} days in a row` : 'Your days'}</h2><small>{[...days.keys()].filter(d => d.slice(0, 7) === t.slice(0, 7)).length} written this month</small></header>
      <div class="weeks">{Array.from({ length: WEEKS }, (_, w) => (
        <div key={w}>{Array.from({ length: 7 }, (_, i) => {
          const d = addDays(first, w * 7 + i);
          if (d > t) return <i key={d} />;
          const r = days.get(d);
          const what = `${fmtFull(d)}: ${r === undefined ? 'nothing written' : r === null ? 'written' : `rated ${r} out of 5`}`;
          return <button type="button" key={d} tabIndex={-1} data-level={r === undefined ? undefined : r ?? 'plain'} class={d === chosen ? 'chosen' : ''} title={what} aria-label={what} onClick={() => pick(d)} />;
        })}</div>
      ))}</div>
      <p class="grid-key"><small>Written</small><i data-level="plain" /><small>Rated 1 to 5</small>{[1, 2, 3, 4, 5].map(n => <i key={n} data-level={n} />)}</p>
    </section>
  );
};
const NoteRow = ({ r, open }: { r: Rec<Note>; open: () => void }) => {
  const song = songOf(r.data.parts), rating = ratingOf(r);
  return (
    <li class="note-row" data-rec={r.id} onContextMenu={e => openMenu(e, noteMenu(r), noteHead(r))}>
      <button type="button" class="note-open" onClick={open}>
        <span><b>{r.data.title || (r.data.type === 'daily' ? fmtLong(r.data.day) : relative(r.data.day, today.value))}</b><small>{r.data.title || r.data.type === 'daily' ? relative(r.data.day, today.value) : ''}</small></span>
        <span class="clip">{snippet(r.data.parts) || 'Nothing in words'}</span>
        {(rating !== undefined || song) && <small class="note-tags">{rating !== undefined && <span>{rating} out of 5</span>}{song && <span><Icon of={SONG} size={12} />{songName(song)}</span>}</small>}
      </button>
      <button type="button" class="icon-btn" aria-label={`More for ${noteHead(r)}`} onClick={e => openMenu(e, noteMenu(r), noteHead(r))}><Icon of="dots" size={16} /></button>
    </li>
  );
};
const Rows = ({ list, open }: { list: Rec<Note>[]; open: (r: Rec<Note>) => void }) => {
  const [q, setQ] = useState('');
  const [max, setMax] = useState(20);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const found = list.filter(r => { const t = `${r.data.title} ${searchText(r.data.parts)}`.toLowerCase(); return words.every(w => t.includes(w)); });
  return (
    <>
      {list.length > 8 && <input type="search" aria-label="Find in these notes" placeholder="Find in these notes" value={q} onInput={e => setQ(e.currentTarget.value)} />}
      <ul class="note-rows">{found.slice(0, max).map(r => <NoteRow key={r.id} r={r} open={() => open(r)} />)}</ul>
      {q && !found.length && <p class="muted">No note matches that.</p>}
      {found.length > max && <button type="button" class="link" onClick={() => setMax(max + 50)}>Show older notes</button>}
    </>
  );
};
const newest = (type: Note['type']) => notes.all.filter(r => r.data.type === type).sort((a, b) => b.data.day.localeCompare(a.data.day) || b.createdAt - a.createdAt);
const toTop = () => document.querySelector('main')?.scrollTo(0, 0);

const Daily = ({ day, setDay }: { day: Day; setDay: (d: Day) => void }) => {
  const t = today.value;
  const rec = dailyFor(day);
  // The id stays put while writing, and changes only if the note is deleted.
  const id = useMemo(() => dailyId(day), [day, rec?.id]);
  return (
    <div class="note-split">
      <div class="note-main">
        <div class="day-nav">
          <button type="button" class="btn" aria-label="Day before" onClick={() => setDay(addDays(day, -1))}><Icon of="left" size={14} /></button>
          <h2>{day === t ? 'Today' : fmtLong(day)}</h2>
          <button type="button" class="btn" aria-label="Day after" disabled={day >= t} onClick={() => setDay(addDays(day, 1))}><Icon of="right" size={14} /></button>
          <input type="date" aria-label="Go to a day" max={t} value={day} onChange={e => { const d = e.currentTarget.value; if (isDay(d) && d <= t) setDay(d); }} />
          {day !== t && <button type="button" class="btn" onClick={() => setDay(t)}>Today</button>}
          {rec && <button type="button" class="icon-btn" aria-label="More for this note" onClick={e => openMenu(e, noteMenu(rec), noteHead(rec))}><Icon of="dots" size={16} /></button>}
        </div>
        <NoteEditor key={id} id={id} type="daily" day={day} />
      </div>
      <aside class="note-side"><DayGrid days={daysWritten()} chosen={day} pick={d => { setDay(d); toTop(); }} /><Rows list={newest('daily').filter(r => r.data.day !== day)} open={r => { setDay(r.data.day); toTop(); }} /></aside>
    </div>
  );
};
const Diary = ({ open, setOpen }: { open: string | null; setOpen: (id: string | null) => void }) => {
  const list = newest('diary');
  const rec = list.find(r => r.id === open);
  const [draftDay, setDraftDay] = useState(today.peek());
  if (open) {
    const day = rec?.data.day ?? draftDay;
    const move = (d: Day) => { if (!isDay(d)) return; if (rec) notes.patch(rec.id, { day: d }); else setDraftDay(d); };
    return (
      <div class="note-main">
        <div class="day-nav">
          <button type="button" class="btn" onClick={() => setOpen(null)}><Icon of="left" size={14} />All entries</button>
          <input type="date" aria-label="Day of this entry" value={day} onChange={e => move(e.currentTarget.value)} />
          {rec && <button type="button" class="icon-btn" aria-label="More for this entry" onClick={e => openMenu(e, noteMenu(rec, () => setOpen(null)), noteHead(rec))}><Icon of="dots" size={16} /></button>}
        </div>
        <NoteEditor key={open} id={open} type="diary" day={day} />
      </div>
    );
  }
  return (
    <div class="note-main">
      <button type="button" class="btn primary note-new" onClick={() => { setDraftDay(today.peek()); setOpen(newId()); }}><Icon of="plus" size={14} />Write an entry</button>
      {list.length ? <Rows list={list} open={r => setOpen(r.id)} /> : <Empty title="Your diary is empty"><p>Write as often as you like. You can have more than one entry in a day.</p></Empty>}
    </div>
  );
};

/* ---------- Quick ---------- */
const QuickEditor = ({ rec, close }: { rec: Rec<QuickNote>; close: () => void }) => {
  const { waiting, change } = useAutosave(d => writeQuick(rec.id, { ...(d.text !== undefined && { text: d.text }), parts: d.parts }));
  return (
    <Dialog title="Quick note" onClose={close}>
      <textarea aria-label="Note" rows={5} value={waiting.text ?? rec.data.text} onInput={e => change({ text: e.currentTarget.value })} />
      <PartFields type="quick" saved={rec.data.parts ?? {}} waiting={waiting} change={change} />
      <footer><button type="button" class="btn primary" onClick={close}>Done</button></footer>
    </Dialog>
  );
};
const Quick = ({ open, setOpen }: { open: string | null; setOpen: (id: string | null) => void }) => {
  const [text, setText] = useState('');
  const list = [...quickNotes.all].sort((a, b) => +!!b.data.pinned - +!!a.data.pinned || b.createdAt - a.createdAt);
  const rec = list.find(r => r.id === open);
  const menu = (r: Rec<QuickNote>): MenuItem[] => [
    { label: 'Edit', run: () => setOpen(r.id) },
    { label: 'Copy', run: () => copyText(noteAsText('quick', r.data.text, r.data.parts)) },
    { label: r.data.pinned ? 'Unpin' : 'Pin to the top', run: () => quickNotes.patch(r.id, { pinned: !r.data.pinned }) },
    { label: 'Turn into a task', run: () => { addTodo(r.data.text || 'From a note'); quickNotes.remove(r.id); toastDeleted('Made a task. Note', r.id); } },
    { label: "Add to today's note", run: () => { appendDaily(today.peek(), r.data.text); toast("Added to today's note"); } },
    { label: 'Delete', danger: true, run: () => { quickNotes.remove(r.id); toastDeleted('Note', r.id); } },
  ];
  const add = () => { if (text.trim()) { addQuick(text); setText(''); } };
  return (
    <div class="note-main">
      <form class="quick-add" onSubmit={e => { e.preventDefault(); add(); }}>
        <textarea aria-label="New quick note" rows={2} placeholder="Jot something down" value={text} onInput={e => setText(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); } }} />
        <button class="btn primary">Save note</button>
      </form>
      <ul class="stickies">{list.map(r => {
        const song = songOf(r.data.parts);
        const extra = snippet(Object.fromEntries(Object.entries(r.data.parts ?? {}).filter(([, v]) => v !== song)));
        return (
          <li key={r.id} data-rec={r.id} class={r.data.pinned ? 'pinned' : ''} onContextMenu={e => openMenu(e, menu(r), r.data.text)}>
            <button type="button" class="sticky-text" onClick={() => setOpen(r.id)}>{r.data.text || 'Empty note'}{extra && <small>{extra}</small>}{song && <small class="note-tags"><span><Icon of={SONG} size={12} />{songName(song)}</span></small>}</button>
            <footer><small>{r.data.pinned ? 'Pinned, ' : ''}{relativeIn(toDay(new Date(r.createdAt)), today.value)}</small><button type="button" class="icon-btn" aria-label={`More for ${r.data.text.slice(0, 60)}`} onClick={e => openMenu(e, menu(r), r.data.text)}><Icon of="dots" size={16} /></button></footer>
          </li>
        );
      })}</ul>
      {!list.length && <Empty title="No quick notes yet"><p>Anything you jot down here also waits in your inbox until you clear it from there.</p></Empty>}
      {rec && <QuickEditor key={rec.id} rec={rec} close={() => setOpen(null)} />}
    </div>
  );
};

/* ---------- Songs ---------- */
const Songs = ({ openNote, openQuick }: { openNote: (r: Rec<Note>) => void; openQuick: (id: string) => void }) => {
  const [playing, setPlaying] = useState<string | null>(null);
  const all: { key: string; song: Song; day: Day; note?: Rec<Note> }[] = [
    ...notes.all.flatMap(r => { const song = songOf(r.data.parts); return song ? [{ key: r.id, song, day: r.data.day, note: r }] : []; }),
    ...quickNotes.all.flatMap(r => { const song = songOf(r.data.parts); return song ? [{ key: r.id, song, day: toDay(new Date(r.createdAt)) }] : []; }),
  ].sort((a, b) => b.day.localeCompare(a.day));
  /** Changes the song inside whichever note it is kept in. */
  const change = (key: string, to: (s: Song) => Song | null) => {
    const r = notes.get(key) ?? quickNotes.get(key), was = r?.data.parts ?? {};
    const put = (parts: typeof was) => patchMany([{ id: key, data: { parts } }]);
    put(Object.fromEntries(Object.entries(was).map(([k, v]) => [k, isSong(v) ? to(v) : v])));
    return () => put(was);
  };
  const menu = (s: (typeof all)[number]): MenuItem[] => [
    renameItem(songName(s.song), title => change(s.key, x => ({ ...x, title })), { title: 'Name of this song' }),
    { label: 'Open its note', run: () => (s.note ? openNote(s.note) : openQuick(s.key)) },
    { label: 'Remove the song', danger: true, run: () => { const undo = change(s.key, () => null); toast('Song removed. Its note is still there', { label: 'Undo', run: undo }); } },
  ];
  if (!all.length) return <Empty title="No songs yet"><p>Paste a Spotify or YouTube link into any note and it is kept here by day.</p></Empty>;
  return (
    <ul class="note-rows">{all.slice(0, 300).map(s => (
      <li key={s.key} class="song-row" onContextMenu={e => openMenu(e, menu(s), songName(s.song))}>
        <div class="note-row">
          <button type="button" class="note-open" aria-expanded={playing === s.key} onClick={() => setPlaying(playing === s.key ? null : s.key)}><span><b><Icon of={SONG} size={14} /> {songName(s.song)}</b><small>{relative(s.day, today.value)}</small></span></button>
          <button type="button" class="link" onClick={() => (s.note ? openNote(s.note) : openQuick(s.key))}>Open note</button>
          <button type="button" class="icon-btn" aria-label={`More for ${songName(s.song)}`} onClick={e => openMenu(e, menu(s), songName(s.song))}><Icon of="dots" size={16} /></button>
        </div>
        {playing === s.key && <SongPlayer song={s.song} />}
      </li>
    ))}</ul>
  );
};

type Tab = NoteType | 'songs';
const Page = () => {
  const [tab, setTab] = useState<Tab>('daily');
  const [day, setDay] = useState<Day>(today.peek());
  const [diary, setDiary] = useState<string | null>(null);
  const [quick, setQuick] = useState<string | null>(null);
  const [format, setFormat] = useState(false);
  const show = (r: Rec<Note>) => {
    setTab(r.data.type);
    if (r.data.type === 'daily') setDay(r.data.day); else setDiary(r.id);
    toTop();
  };
  const focus = route.value.focus;
  useEffect(() => {
    if (!focus) return;
    clearFocus();
    const n = notes.get(focus);
    if (n) show(n);
    else if (quickNotes.get(focus)) { setTab('quick'); setQuick(focus); }
  }, [focus]);
  return (
    <>
      <PageHead title="Notes">{tab !== 'songs' && <button type="button" class="btn" onClick={() => setFormat(true)}><Icon of="gear" size={14} />Change format</button>}</PageHead>
      <Segmented<Tab> label="Kind of note" value={tab} set={t => { setTab(t); setDiary(null); }} options={[{ value: 'daily', label: 'Daily' }, { value: 'diary', label: 'Diary' }, { value: 'quick', label: 'Quick' }, { value: 'songs', label: 'Songs' }]} />
      {tab === 'daily' && <Daily day={day} setDay={setDay} />}
      {tab === 'diary' && <Diary open={diary} setOpen={setDiary} />}
      {tab === 'quick' && <Quick open={quick} setOpen={setQuick} />}
      {tab === 'songs' && <Songs openNote={show} openQuick={id => { setTab('quick'); setQuick(id); }} />}
      {format && tab !== 'songs' && <FormatEditor type={tab} close={() => setFormat(false)} />}
    </>
  );
};

const evening = () => new Date(now.value).getHours() >= 17;
export default definePage({
  id: 'notes', title: 'Notes', icon: 'note', group: 'mind', position: 1, keywords: 'quick daily diary journal song music mood', component: Page,
  kinds: {
    note: { label: 'Note', title: (d: Note) => d.title || `${d.type === 'daily' ? 'Daily note' : 'Diary'}, ${fmtShort(d.day)} ${d.day.slice(0, 4)}`, text: (d: Note) => searchText(d.parts) },
    'quick-note': { label: 'Quick note', title: (d: QuickNote) => d.text, text: (d: QuickNote) => searchText(d.parts) },
    'note-format': { label: 'Note format', title: () => '', hidden: true },
  },
  checkins: () => {
    // In the evening it asks about today. Before that it asks about yesterday.
    const t = today.value;
    const day = evening() ? t : addDays(t, -1);
    const has = dailyFor(day)?.data.parts ?? {};
    const rating = formatOf('daily').find(p => p.type === 'rating' && !p.off);
    const song = formatOf('daily').find(p => p.type === 'song' && !p.off);
    const todays = dailyFor(t)?.data.parts ?? {};
    return [
      ...(rating && isBlank(has[rating.id]) ? [{
        id: `rating:${day}`, question: day === t ? rating.label : `Yesterday: ${rating.label}`, weight: 8,
        input: { type: 'rating' as const, low: 'Low', high: 'Great' }, save: (a: string | number) => writeDaily(day, { [rating.id]: +a }),
      }] : []),
      ...(song && isBlank(todays[song.id]) ? [{
        id: 'song', question: "What is today's song?", weight: 3, input: { type: 'text' as const, placeholder: 'Spotify or YouTube link' },
        save: (a: string | number) => { const s = parseSong(String(a)); if (!s) throw new Error('That is not a Spotify or YouTube link.'); writeDaily(t, { [song.id]: s }); },
      }] : []),
    ];
  },
  quickAdd: [{ label: "Add to today's note", run: t => appendDaily(today.peek(), t) }],
  widget: () => {
    const r = dailyFor(today.value);
    const song = songOf(r?.data.parts);
    return (
      <section class="card"><h2><CardName>Today's note</CardName></h2>
        {r && snippet(r.data.parts) ? <p class="note-peek">{snippet(r.data.parts)}</p> : <p class="muted">Nothing written yet.</p>}
        {song && <SongPlayer song={song} />}
        <button type="button" class="btn" onClick={() => go('notes')}>{r ? 'Open it' : 'Start writing'}</button>
      </section>
    );
  },
});
