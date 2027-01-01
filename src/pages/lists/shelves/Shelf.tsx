import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../../../core/icons';
import { type Rec } from '../../../core/store';
import { named } from '../../../core/names';
import { today } from '../../../core/dates';
import { saveFile } from '../../../core/download';
import { go } from '../../../core/nav';
import type { HomeCard } from '../../../core/registry';
import { attempt, CardName, Empty, openMenu, renameItem, renameNamed, toast, toastDeleted, type MenuItem } from '../../../core/ui';
import { byMonth, lookOf, media, passes, sameWork, setLook, setStatus, SHELVES, shelfOf, sorters, WORDS, type Filter, type Media, type Shelf as Type, type Sort, type Status } from './data';
import { collectionCsv } from './bring';
import { findMedia } from './find';
import { AddDialog, BringDialog, MediaEditor } from './dialogs';
import { Cover, Rated } from './parts';
import './shelves.css';

export const shelfName = (t: Type) => named(`shelf:${t}`) ?? WORDS[t].name;
const SORTS: Record<Sort, string> = { new: 'Newest here', title: 'Title', by: '', rating: 'Best rated', year: 'Year', finished: 'Last finished' };
const STEP = 120;

const mediaMenu = (r: Rec<Media>, edit: () => void): MenuItem[] => [
  { label: 'Edit', icon: 'pencil', run: edit },
  renameItem(r.data.title, title => media.patch(r.id, { title })),
  ...(Object.entries(WORDS[r.data.type].status) as [Status, string][]).filter(([s]) => s !== r.data.status).map(([s, name]) => ({ label: `Mark as ${name.toLowerCase()}`, run: () => setStatus(r, s) })),
  { label: 'Rate', children: [5, 4, 3, 2, 1].map(n => ({ label: `${n} out of 5`, run: () => media.patch(r.id, { rating: n }) })).concat(r.data.rating ? [{ label: 'No rating', run: () => media.patch(r.id, { rating: null as unknown as number }) }] : []) },
  { label: 'Delete', danger: true, run: () => { media.remove(r.id); toastDeleted(r.data.title, r.id); } },
];
const Item = ({ r, rows, flash, edit }: { r: Rec<Media>; rows: boolean; flash: boolean; edit: () => void }) => {
  const d = r.data, w = WORDS[d.type];
  const menu = (e: MouseEvent) => openMenu(e, mediaMenu(r, edit), d.title);
  return (
    <li id={`rec-${r.id}`} class={flash ? 'flash' : ''} onContextMenu={menu}>
      <button type="button" class="shelf-open" onClick={edit}>
        <Cover d={d} />
        <span class="shelf-words"><b>{d.title}</b><small>{[d.by, d.year].filter(Boolean).join(', ')}</small>
          <span class="shelf-marks">{d.rating ? <Rated value={d.rating} /> : d.status !== 'none' && <small>{w.status[d.status]}</small>}{d.formats.map(f => <small class="shelf-tag" key={f}>{f}</small>)}</span></span>
      </button>
      {rows && <button type="button" class="icon-btn" aria-label={`More for ${d.title}`} onClick={menu}><Icon of="dots" size={16} /></button>}
    </li>
  );
};
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const Figures = ({ type, list }: { type: Type; list: readonly Rec<Media>[] }) => {
  const w = WORDS[type], year = today.value.slice(0, 4);
  const months = byMonth(list, year), total = months.reduce((a, b) => a + b, 0), top = Math.max(...months, 1);
  const rated = list.filter(r => r.data.rating);
  const copies = new Map<string, number>();
  for (const r of list) for (const f of r.data.formats) copies.set(f, (copies.get(f) ?? 0) + 1);
  return (
    <section class="card shelf-figures">
      <div><p class="eyebrow">Owned</p><p class="figure">{list.filter(r => r.data.formats.length).length}</p><small>{[...copies].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([f, n]) => `${n} ${f}`).join(', ') || 'None yet'}</small></div>
      <div><p class="eyebrow">{w.status.want}</p><p class="figure">{list.filter(r => r.data.status === 'want').length}</p></div>
      <div><p class="eyebrow">Average rating</p><p class="figure">{rated.length ? (rated.reduce((a, r) => a + r.data.rating!, 0) / rated.length).toFixed(1) : '–'}</p><small>{rated.length} rated</small></div>
      <div class="shelf-year"><p class="eyebrow">{w.status.done} in {year}</p><p class="figure">{total}</p>
        <ol aria-label={`${w.status.done} each month of ${year}`}>{months.map((n, i) => <li key={i} title={`${MONTHS[i]}: ${n}`} aria-label={`${MONTHS[i]}: ${n}`}><i style={{ height: `${(n / top) * 100}%` }} /><small aria-hidden="true">{MONTHS[i][0]}</small></li>)}</ol></div>
    </section>
  );
};

export const ShelfView = ({ type, focus }: { type: Type; focus: string | null }) => {
  const w = WORDS[type], look = lookOf(type), list = shelfOf(type);
  const [filter, setFilter] = useState<Filter>('all');
  const [format, setFormat] = useState('');
  const [q, setQ] = useState('');
  const [max, setMax] = useState(STEP);
  const [open, setOpen] = useState<string | null>(focus);
  const [adding, setAdding] = useState(false);
  const [bringing, setBringing] = useState(false);
  const [flash, setFlash] = useState('');
  const [progress, setProgress] = useState<{ done: number; of: number } | null>(null);
  const [stop] = useState({ now: false });
  useEffect(() => () => { stop.now = true; }, []);
  useEffect(() => { if (focus) setOpen(focus); }, [focus]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = list.filter(({ data: d }) => passes(d, filter) && (!format || d.formats.includes(format)) && words.every(x => `${d.title} ${d.by} ${d.year ?? ''} ${d.notes}`.toLowerCase().includes(x))).sort(sorters[look.sort]);
  const have = [...new Set(list.flatMap(r => r.data.formats))].sort();
  const bare = list.filter(r => !r.data.cover && !r.data.picture);
  const waiting = shown.filter(r => r.data.status === 'want');
  const rec = open ? list.find(r => r.id === open) : undefined;
  useEffect(() => { if (format && !have.includes(format)) setFormat(''); });

  const cover = async () => {
    stop.now = false;
    let found = 0, done = 0;
    await attempt(async () => {
      for (const r of bare) {
        if (stop.now) break;
        setProgress({ done, of: bare.length });
        const hit = (await findMedia(type, `${r.data.title} ${r.data.by || (type === 'film' && r.data.year) || ''}`)).find(f => f.cover && sameWork(f, { ...r.data, ref: null }));
        done++;
        if (!hit || !media.get(r.id)) continue;
        found++;
        media.patch(r.id, { cover: hit.cover, ref: hit.ref, by: r.data.by || hit.by, year: r.data.year ?? hit.year });
      }
    });
    setProgress(null);
    toast(`${found} of ${done} found`);
  };
  const choose = () => {
    const r = waiting[Math.floor(Math.random() * waiting.length)];
    setMax(Math.max(max, shown.indexOf(r) + 1));
    setFlash(r.id);
    toast(`How about ${r.data.title}?`, { label: 'Open', run: () => setOpen(r.id) });
    setTimeout(() => document.getElementById(`rec-${r.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 30);
    setTimeout(() => setFlash(''), 1800);
  };
  const menu: MenuItem[] = [
    renameNamed(`shelf:${type}`, w.name),
    { label: 'Bring in a list or file', icon: 'upload', run: () => setBringing(true) },
    { label: `Find missing covers (${bare.length})`, icon: 'image', off: !bare.length || !!progress, run: () => void cover() },
    { label: look.home ? 'Take off the home page' : 'Show on the home page', icon: 'home', run: () => setLook(type, { home: !look.home }) },
    { label: 'Save as a spreadsheet', icon: 'save', off: !shown.length, run: () => void attempt(() => saveFile(`${shelfName(type)}-${today.peek()}.csv`, collectionCsv(type, shown.map(r => r.data)), 'text/csv')) },
  ];
  const filters: [Filter, string][] = [['all', 'All'], ['own', 'Owned'], ...(Object.entries(w.status) as [Filter, string][])];
  return (
    <>
      <div class="shelf-bar">
        <button type="button" class="btn primary" onClick={() => setAdding(true)}><Icon of="plus" size={14} />Add</button>
        {waiting.length > 1 && <button type="button" class="btn" onClick={choose}><Icon of="shuffle" size={14} />Pick for me</button>}
        {progress && <button type="button" class="btn" onClick={() => { stop.now = true; }}>{progress.done} of {progress.of} looked up. Stop</button>}
        <span />
        <button type="button" class="icon-btn" aria-label={look.view === 'covers' ? 'Show as a list' : 'Show covers'} title={look.view === 'covers' ? 'Show as a list' : 'Show covers'} onClick={() => setLook(type, { view: look.view === 'covers' ? 'rows' : 'covers' })}><Icon of={look.view === 'covers' ? 'list' : 'layout-grid'} /></button>
        <button type="button" class="icon-btn" aria-label={`More for ${shelfName(type)}`} onClick={e => openMenu(e, menu, shelfName(type))}><Icon of="dots" /></button>
      </div>
      {list.length > 0 && <>
        <Figures type={type} list={list} />
        <div class="chips">{filters.map(([f, name]) => <button type="button" class="chip" key={f} aria-pressed={filter === f} onClick={() => { setFilter(f); setMax(STEP); }}>{name} {list.filter(r => passes(r.data, f)).length}</button>)}</div>
        <div class="shelf-tools">
          <input type="search" aria-label={`Find in ${shelfName(type)}`} placeholder="Find" value={q} onInput={e => { setQ(e.currentTarget.value); setMax(STEP); }} />
          {have.length > 1 && <select aria-label="Format" value={format} onChange={e => setFormat(e.currentTarget.value)}><option value="">Any format</option>{have.map(f => <option key={f}>{f}</option>)}</select>}
          <select aria-label="Sort by" value={look.sort} onChange={e => setLook(type, { sort: e.currentTarget.value as Sort })}>{(Object.keys(SORTS) as Sort[]).map(s => <option key={s} value={s}>{SORTS[s] || w.by}</option>)}</select>
        </div>
        <ul class={look.view === 'covers' ? `shelf-covers ${type}` : 'shelf-rows'}>{shown.slice(0, max).map(r => <Item key={r.id} r={r} rows={look.view === 'rows'} flash={flash === r.id} edit={() => setOpen(r.id)} />)}</ul>
        {shown.length > max && <button type="button" class="btn" onClick={() => setMax(max + STEP)}>Show more ({shown.length - max})</button>}
      </>}
      {!shown.length && (list.length ? <Empty title="Nothing here" /> : <Empty title={`Your ${w.one} shelf is empty`}><p>Search by name and the cover comes with it. {type === 'film' ? '' : 'On your phone you can scan barcodes too. '}You can also bring in a whole list at once.</p><p><button type="button" class="btn" onClick={() => setBringing(true)}>Bring in a list</button></p></Empty>)}
      <p class="muted shelf-credit">{type === 'book' ? 'Book details and covers from Open Library.' : type === 'music' ? 'Album details from MusicBrainz, covers from the Cover Art Archive.' : 'Film and series details and posters from Wikipedia.'}</p>
      {adding && <AddDialog type={type} from={filter} close={() => setAdding(false)} />}
      {bringing && <BringDialog type={type} from={filter} close={() => setBringing(false)} />}
      {rec && <MediaEditor key={rec.id} rec={rec} close={() => setOpen(null)} />}
    </>
  );
};

/** A shelf on the home page: what is under way, then what is waiting. */
export const shelfCards = (): HomeCard[] => SHELVES.filter(t => lookOf(t).home).map(t => ({
  id: `shelf:${t}`, title: shelfName(t), icon: WORDS[t].icon, size: 1, remove: () => setLook(t, { home: false }),
  component: () => {
    const all = shelfOf(t), next = [...all.filter(r => r.data.status === 'now'), ...all.filter(r => r.data.status === 'want')].slice(0, 4);
    return (
      <section class="card"><h2><CardName>{shelfName(t)}</CardName></h2>
        {next.length ? <ul class={`shelf-covers mini ${t}`}>{next.map(r => <Item key={r.id} r={r} rows={false} flash={false} edit={() => go('lists', r.id)} />)}</ul> : <p class="muted">Nothing waiting.</p>}
        <button type="button" class="link" onClick={() => go('lists', `shelf:${t}`)}>Open</button>
      </section>
    );
  },
}));
