import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../../../core/icons';
import { purge, type Rec } from '../../../core/store';
import { files } from '../../../core/files';
import { addPicture } from '../../../core/pictures';
import { today } from '../../../core/dates';
import { attempt, Dialog, Field, toast, toastDeleted } from '../../../core/ui';
import { addMany, addMedia, media, setStatus, statusChange, WORDS, type Filter, type Media, type Shelf, type Status } from './data';
import { codeIn, findMedia, type Found } from './find';
import { readCollection } from './bring';
import { Scan, useCanScan } from './Scan';
import { Choices, Cover, Stars } from './parts';

interface Pick { formats: string[]; status: Status }
/** Last choices for each shelf, so adding a whole rack of CDs does not mean choosing CD each time. */
const last = new Map<Shelf, Pick>();
const startWith = (type: Shelf, f: Filter): Pick => {
  const p = last.get(type) ?? { formats: [], status: 'none' };
  return f === 'all' ? p : f === 'own' ? { formats: p.formats, status: 'none' } : { formats: [], status: f };
};
const usePick = (type: Shelf, f: Filter) => {
  const [pick, setPick] = useState(() => startWith(type, f));
  return [pick, (c: Partial<Pick>) => setPick(p => { const n = { ...p, ...c }; last.set(type, n); return n; })] as const;
};
const asMedia = (type: Shelf, f: Found, p: Pick): Partial<Media> & { title: string } => ({
  title: f.title, by: f.by, year: f.year, cover: f.cover, ref: f.ref, formats: f.format && !p.formats.length ? [f.format] : p.formats, status: p.status, finished: p.status === 'done' ? today.peek() : null, type,
});

export const AddDialog = ({ type, from, close, text = '' }: { type: Shelf; from: Filter; close: () => void; text?: string }) => {
  const w = WORDS[type];
  const [q, setQ] = useState(text);
  const [pick, setPick] = usePick(type, from);
  const [hits, setHits] = useState<Found[] | null>(null);
  const [asked, setAsked] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const canScan = useCanScan() && type !== 'film';
  const turn = useRef(0);
  const choice = useRef(pick);
  choice.current = pick;

  const add = (f: Found) => {
    const r = addMedia(type, asMedia(type, f, choice.current));
    setDone(s => new Set(s).add(f.ref ?? f.title));
    toast(r.isNew ? `${f.title} added` : r.changed ? `${f.title} was already here, and is brought up to date` : `${f.title} is already here`, r.isNew ? { label: 'Undo', run: () => { media.remove(r.id); setDone(s => { const n = new Set(s); n.delete(f.ref ?? f.title); return n; }); } } : undefined);
  };
  const look = async (t: string, scanned = false) => {
    const me = ++turn.current;
    setBusy(true); setError('');
    try {
      const got = await findMedia(type, t);
      if (scanned && got.length) add(got[0]);
      if (me !== turn.current) return;
      setHits(got); setAsked(t);
    } catch (e: any) { if (me === turn.current) { setError(e.message); setHits(null); } } finally { if (me === turn.current) setBusy(false); }
  };
  useEffect(() => { if (text) void look(text); }, []);
  const number = codeIn(asked);
  return (
    <Dialog wide title={`Add ${type === 'music' ? 'music' : type === 'film' ? 'films and TV' : 'books'}`} onClose={close}>
      <form class="shelf-find" onSubmit={e => { e.preventDefault(); if (q.trim()) void look(q); }}>
        <input autofocus type="search" aria-label={w.find} placeholder={w.find} value={q} onInput={e => setQ(e.currentTarget.value)} />
        <button class="btn primary" disabled={busy || !q.trim()}><Icon of="search" size={16} />{busy ? 'Looking' : 'Search'}</button>
        {canScan && <button type="button" class="btn" aria-pressed={scanning} onClick={() => setScanning(!scanning)}><Icon of="camera" size={16} />{scanning ? 'Stop scanning' : 'Scan barcodes'}</button>}
      </form>
      {scanning && <><Scan found={c => { setQ(c); void look(c, true); }} /><p class="muted">Each one is added as soon as it is recognised, with the choices below.</p></>}
      <Choices type={type} {...pick} set={setPick} />
      {error && <p class="error" role="alert">{error}</p>}
      {hits && (
        <ul class="shelf-hits" aria-label="Results">{hits.map(f => (
          <li key={f.ref}><Cover d={{ type, picture: null, ...f }} />
            <div><b>{f.title}</b><small>{[f.by, f.year, type === 'music' ? f.kind : !f.by && f.kind, f.format].filter(Boolean).join(', ')}</small></div>
            <button type="button" class="btn" aria-label={`Add ${f.title}${f.year ? `, ${f.year}` : ''}`} onClick={() => add(f)}>{done.has(f.ref ?? f.title) ? <><Icon of="check" size={16} />Added</> : 'Add'}</button></li>
        ))}</ul>
      )}
      {hits && !hits.length && <p class="muted">{number ? 'That number is not in the database. Try the name.' : 'Nothing was found under that name.'}</p>}
      {q.trim() && !codeIn(q) && <button type="button" class="link shelf-plain" onClick={() => { add({ title: q.trim(), by: '', year: null, cover: null, ref: null }); setQ(''); }}>Add "{q.trim()}" without a cover</button>}
    </Dialog>
  );
};

export const BringDialog = ({ type, from, close }: { type: Shelf; from: Filter; close: () => void }) => {
  const w = WORDS[type];
  const [pick, setPick] = usePick(type, from);
  const [text, setText] = useState('');
  const list = text.trim() ? readCollection(type, text) : [];
  const save = (e: Event) => {
    e.preventDefault();
    const { ids, joined } = addMany(type, list.map(m => ({ ...m, formats: m.formats ?? pick.formats, status: m.status ?? pick.status })));
    toast(`${ids.length} added${joined ? `, ${joined} already here` : ''}`, ids.length ? { label: 'Undo', run: () => purge(...ids) } : undefined);
    close();
  };
  return (
    <Dialog title={`Bring in ${w.name.toLowerCase().replace('tv', 'TV')}`} onClose={close}>
      <form onSubmit={save}>
        <Field label="Paste a list" hint={`One on each line, such as "${type === 'book' ? 'Dune by Frank Herbert' : type === 'music' ? 'Portishead - Dummy' : 'Alien (1979)'}".`}><textarea rows={6} value={text} onInput={e => setText(e.currentTarget.value)} /></Field>
        <Field label="Or choose a file" hint={`A spreadsheet saved as CSV${type === 'book' ? ', or your Goodreads export' : type === 'film' ? ', or a file from your Letterboxd export' : ''}.`}>
          <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={e => { const f = e.currentTarget.files?.[0]; if (f) void attempt(async () => setText(await f.text())); }} /></Field>
        <Choices type={type} {...pick} set={setPick} />
        <p class="muted">These choices are used where the list does not say.</p>
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary" disabled={!list.length}>{list.length ? `Add ${list.length}` : 'Add'}</button></footer>
      </form>
    </Dialog>
  );
};

export const MediaEditor = ({ rec, close }: { rec: Rec<Media>; close: () => void }) => {
  const [d, setD] = useState(rec.data);
  const set = (c: Partial<Media>) => setD(x => ({ ...x, ...c }));
  const w = WORDS[d.type];
  const [hits, setHits] = useState<Found[] | null>(null);
  const [busy, setBusy] = useState(false);
  const look = () => attempt(async () => { setBusy(true); try { setHits((await findMedia(d.type, `${d.title} ${d.by}`)).filter(f => f.cover)); } finally { setBusy(false); } });
  const upload = (input: HTMLInputElement) => attempt(async () => { const f = input.files?.[0]; input.value = ''; if (f) set({ picture: await addPicture(f) }); });
  const save = (e: Event) => {
    e.preventDefault();
    if (!d.title.trim()) return;
    const was = rec.data;
    media.patch(rec.id, { ...d, title: d.title.trim(), by: d.by.trim(), status: was.status });
    if (d.status !== was.status) { setStatus({ ...rec, data: { ...d, status: was.status } }, d.status); if (d.status === 'done') media.patch(rec.id, { finished: d.finished }); }
    if (was.picture && was.picture !== d.picture) files.remove(was.picture);
    close();
  };
  const remove = () => { media.remove(rec.id); toastDeleted(rec.data.title, rec.id); close(); };
  return (
    <Dialog wide title={w.one[0].toUpperCase() + w.one.slice(1)} onClose={close}>
      <form onSubmit={save}>
        <div class="shelf-edit">
          <div class="shelf-side">
            <Cover d={d} />
            <button type="button" class="btn" disabled={busy} onClick={() => void look()}><Icon of="search" size={16} />{busy ? 'Looking' : 'Find covers'}</button>
            <label class="btn shelf-file"><Icon of="camera" size={16} />Use my own<input type="file" accept="image/*" aria-label="Use my own picture" onChange={e => void upload(e.currentTarget)} /></label>
            {(d.picture || d.cover) && <button type="button" class="link" onClick={() => set(d.picture ? { picture: null } : { cover: null })}>Remove picture</button>}
          </div>
          <div class="shelf-fields">
            {hits && <div class="shelf-choose">{hits.slice(0, 8).map(f => <button type="button" key={f.ref} aria-label={`Use the cover of ${f.title}${f.year ? `, ${f.year}` : ''}`} title={`${f.title}${f.year ? `, ${f.year}` : ''}`} onClick={() => { set({ cover: f.cover, picture: null, ref: f.ref, by: d.by || f.by, year: d.year ?? f.year }); setHits(null); }}><Cover d={{ type: d.type, picture: null, ...f }} /></button>)}{!hits.length && <p class="muted">No covers were found. Check the title, or use your own picture.</p>}</div>}
            <Field label="Title"><input required value={d.title} onInput={e => set({ title: e.currentTarget.value })} /></Field>
            <div class="row">
              <Field label={w.by}><input value={d.by} onInput={e => set({ by: e.currentTarget.value })} /></Field>
              <Field label="Year"><input type="number" min={0} max={2200} value={d.year ?? ''} onInput={e => set({ year: +e.currentTarget.value || null })} /></Field>
            </div>
            <Choices type={d.type} formats={d.formats} status={d.status} set={c => set(c.status ? { ...c, ...statusChange(d, c.status) } : c)} />
            {d.status === 'done' && <Field label={`When I ${d.type === 'book' ? 'finished' : w.verb} it`}><input type="date" value={d.finished ?? ''} max={today.value} onInput={e => set({ finished: e.currentTarget.value || null })} /></Field>}
            <fieldset><legend>My rating</legend><Stars value={d.rating} set={rating => set({ rating })} /></fieldset>
            <Field label="Notes"><textarea rows={3} value={d.notes} onInput={e => set({ notes: e.currentTarget.value })} /></Field>
          </div>
        </div>
        <footer><button type="button" class="btn danger" onClick={remove}>Delete</button><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};
