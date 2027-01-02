import { useEffect, useState } from 'preact/hooks';
import { definePage } from '../../core/registry';
import { Icon } from '../../core/icons';
import { purge, type Rec } from '../../core/store';
import { daysBetween, fmtShort, relative, toDay, today } from '../../core/dates';
import { clearFocus, go, route } from '../../core/nav';
import { saveFile } from '../../core/download';
import { CardName, attempt, confirmBox, Dialog, Empty, Field, openMenu, PageHead, safeUrl, toast, toastDeleted, Toggle, type MenuItem, renameItem } from '../../core/ui';
import { addBookmark, allTags, asLink, bookmarks, changeTag, findSame, folderNamed, folders, hostOf, importFound, parseTags, setLater, sortedFolders, type Bookmark, type Folder } from './data';
import { canCheck, checkLinks, linkInfo } from './check';
import { parseBookmarks, toHtml, toSheet } from './transfer';
import './bookmarks.css';

const ICON = 'bookmark';
const BOOK = 'book-open';

const folderName = (id: string | null) => (id && folders.get(id)?.data.name) || '';
/** Fills in the page's real name, unless the person has named it meanwhile. */
const nameIt = async (r: Rec<Bookmark>) => {
  const [i] = await linkInfo([r.data.url]);
  if (i?.title && bookmarks.get(r.id)?.data.title === r.data.title) bookmarks.patch(r.id, { title: i.title });
};

const Editor = ({ rec, close }: { rec: Rec<Bookmark>; close: () => void }) => {
  const [d, setD] = useState({ ...rec.data, tagText: rec.data.tags.join(', ') });
  const [fresh, setFresh] = useState<string | null>(null);
  const [error, setError] = useState('');
  const set = (x: Partial<typeof d>) => setD({ ...d, ...x });
  const same = asLink(d.url) ? findSame(asLink(d.url)!, rec.id) : undefined;
  const tags = parseTags(d.tagText);
  const save = (e: Event) => {
    e.preventDefault();
    const url = asLink(d.url);
    if (!url) return setError('That does not look like a web address.');
    bookmarks.patch(rec.id, {
      url, title: d.title.trim() || hostOf(url), notes: d.notes, tags, favourite: d.favourite, later: d.later,
      folder: fresh?.trim() ? folderNamed(fresh) : d.folder, ...(d.later && !rec.data.later && { laterAt: Date.now() }), ...(url !== rec.data.url && { check: undefined }),
    });
    close();
  };
  return (
    <Dialog title="Edit bookmark" onClose={close}>
      <form onSubmit={save}>
        <Field label="Web address"><input required inputMode="url" value={d.url} onInput={e => set({ url: e.currentTarget.value })} /></Field>
        {same && <p class="notice">You already have this saved as "{same.data.title}".</p>}
        <Field label="Name"><input value={d.title} onInput={e => set({ title: e.currentTarget.value })} /></Field>
        <div class="row">
          <Field label="Folder"><select value={fresh !== null ? 'new' : folderName(d.folder) ? d.folder! : ''} onChange={e => { const v = e.currentTarget.value; if (v === 'new') setFresh(''); else { setFresh(null); set({ folder: v || null }); } }}>
            <option value="">No folder</option>{sortedFolders().map(f => <option key={f.id} value={f.id}>{f.data.name}</option>)}<option value="new">New folder</option></select></Field>
          {fresh !== null && <Field label="New folder name"><input autofocus value={fresh} onInput={e => setFresh(e.currentTarget.value)} /></Field>}
        </div>
        <Field label="Tags" hint="Separate them with commas."><input value={d.tagText} onInput={e => set({ tagText: e.currentTarget.value })} /></Field>
        {allTags().length > 0 && <div class="choices">{allTags().slice(0, 12).filter(([t]) => !tags.includes(t)).map(([t]) => <button type="button" class="chip new" key={t} onClick={() => set({ tagText: [...tags, t].join(', ') })}><Icon of="plus" size={10} />{t}</button>)}</div>}
        <Field label="Notes"><textarea rows={3} value={d.notes} onInput={e => set({ notes: e.currentTarget.value })} /></Field>
        <Toggle label="Favourite" on={d.favourite} set={v => set({ favourite: v })} />
        <Toggle label="Read later" on={d.later} set={v => set({ later: v })} />
        {error && <p class="error" role="alert">{error}</p>}
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};
const FolderEditor = ({ rec, close }: { rec: Rec<Folder>; close: () => void }) => {
  const [name, setName] = useState(rec.data.name);
  return (
    <Dialog title="Rename folder" onClose={close}>
      <form onSubmit={e => { e.preventDefault(); if (name.trim()) { folders.patch(rec.id, { name: name.trim() }); close(); } }}>
        <Field label="Name"><input autofocus required value={name} onInput={e => setName(e.currentTarget.value)} /></Field>
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};

const removeOne = (r: Rec<Bookmark>) => { bookmarks.remove(r.id); toastDeleted('Bookmark', r.id); };
const Row = ({ r, edit, flash, pickTag, tagMenu }: { r: Rec<Bookmark>; edit: () => void; flash: boolean; pickTag: (t: string) => void; tagMenu: (t: string) => MenuItem[] }) => {
  const d = r.data, host = hostOf(d.url), folder = folderName(d.folder);
  const menu = (): MenuItem[] => [
    { label: 'Edit', run: edit },
    { label: 'Copy address', run: () => void attempt(async () => { await navigator.clipboard.writeText(d.url); toast('Copied'); }) },
    { label: d.favourite ? 'Not a favourite' : 'Favourite', run: () => bookmarks.patch(r.id, { favourite: !d.favourite }) },
    { label: d.later ? 'Mark as read' : 'Read later', run: () => setLater(r, !d.later) },
    { label: 'Move', children: [{ id: null as string | null, name: 'No folder' }, ...sortedFolders().map(f => ({ id: f.id as string | null, name: f.data.name }))].filter(f => f.name !== (folder || 'No folder')).map(f => ({ label: f.id ? `To ${f.name}` : 'Out of its folder', run: () => bookmarks.patch(r.id, { folder: f.id }) })) },
    { label: 'Delete', danger: true, run: () => removeOne(r) },
  ];
  return (
    <li id={`rec-${r.id}`} class={`mark-row ${flash ? 'flash' : ''}`} onContextMenu={e => openMenu(e, menu(), d.title)}>
      <span class="letter" aria-hidden="true">{(host[0] ?? '?').toUpperCase()}</span>
      <div class="mark-main">
        <a href={safeUrl(d.url) ?? undefined} target="_blank" rel="noopener noreferrer">{d.title}</a>
        <p class="meta"><span>{host}</span>{folder && <span>{folder}</span>}{d.check?.state === 'dead' && <span class="late">Dead link: {d.check.why.toLowerCase()}</span>}{d.check?.state === 'unsure' && <span>Could not check: {d.check.why.toLowerCase()}</span>}{d.notes && <span class="clip">{d.notes}</span>}</p>
        {d.tags.length > 0 && <p class="tag-line">{d.tags.map(t => <button type="button" key={t} onClick={() => pickTag(t)} onContextMenu={e => openMenu(e, tagMenu(t), `#${t}`)}>#{t}</button>)}</p>}
      </div>
      <button type="button" class="icon-btn star mark-later" aria-label={`Read later: ${d.title}`} title={d.later ? 'Mark as read' : 'Read later'} aria-pressed={d.later} onClick={() => setLater(r, !d.later)}><Icon of={BOOK} size={16} /></button>
      <button type="button" class="icon-btn star" aria-label={`Favourite: ${d.title}`} title="Favourite" aria-pressed={d.favourite} onClick={() => bookmarks.patch(r.id, { favourite: !d.favourite })}><Icon of={d.favourite ? 'starred' : 'star'} size={16} /></button>
      <button type="button" class="icon-btn" aria-label={`More for ${d.title}`} onClick={e => openMenu(e, menu(), d.title)}><Icon of="dots" size={16} /></button>
    </li>
  );
};

type Sort = 'new' | 'name' | 'site';
const PAGE = 100;
const Page = () => {
  const [view, setView] = useState('all');
  const [tag, setTag] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('new');
  const [max, setMax] = useState(PAGE);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [folderEdit, setFolderEdit] = useState<Rec<Folder> | null>(null);
  const [flash, setFlash] = useState('');
  const [progress, setProgress] = useState<{ done: number; of: number } | null>(null);
  const [stop] = useState({ now: false });
  useEffect(() => () => { stop.now = true; }, []);

  const all = bookmarks.all, fs = sortedFolders(), tags = allTags();
  const current = fs.find(f => f.id === view);
  const dead = all.filter(r => r.data.check?.state === 'dead');
  const inView = (r: Rec<Bookmark>) => (view === 'all' ? true : view === 'favourite' ? r.data.favourite : view === 'later' ? r.data.later : view === 'dead' ? r.data.check?.state === 'dead' : r.data.folder === view);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = all.filter(r => {
    if (!inView(r) || (tag && !r.data.tags.includes(tag))) return false;
    const t = `${r.data.title} ${r.data.url} ${r.data.notes} ${r.data.tags.join(' ')}`.toLowerCase();
    return words.every(w => t.includes(w));
  }).sort(sort === 'name' ? (a, b) => a.data.title.localeCompare(b.data.title) : sort === 'site' ? (a, b) => hostOf(a.data.url).localeCompare(hostOf(b.data.url)) || a.data.title.localeCompare(b.data.title) : (a, b) => b.createdAt - a.createdAt);
  useEffect(() => {
    if (view !== 'all' && !['favourite', 'later'].includes(view) && (view === 'dead' ? !dead.length : !current)) setView('all');
    if (tag && !tags.some(([t]) => t === tag)) setTag('');
  });
  const pick = (v: string) => { setView(v); setMax(PAGE); };

  const jump = (id: string) => {
    setView('all'); setTag(''); setQ(''); setSort('new');
    setMax(m => Math.max(m, [...all].sort((a, b) => b.createdAt - a.createdAt).findIndex(r => r.id === id) + 20));
    setFlash(id);
    setTimeout(() => document.getElementById(`rec-${id}`)?.scrollIntoView({ block: 'center' }), 30);
    setTimeout(() => setFlash(''), 1800);
  };
  const focus = route.value.focus;
  useEffect(() => {
    if (!focus) return;
    clearFocus();
    if (bookmarks.get(focus)) jump(focus);
    else if (folders.get(focus)) pick(focus);
  }, [focus]);

  const add = (e: Event) => {
    e.preventDefault();
    if (!text.trim()) return;
    const url = asLink(text);
    if (!url) return toast('That does not look like a web address');
    const same = findSame(url);
    if (same) { toast(`Already saved as "${same.data.title}"`, { label: 'Show it', run: () => jump(same.id) }); return; }
    const r = addBookmark(url, { folder: current?.id ?? null, favourite: view === 'favourite', later: view === 'later', tags: tag ? [tag] : [] });
    setText('');
    toast('Saved', { label: 'Add details', run: () => setEditing(r.id) });
    void nameIt(r);
  };
  const takeFile = (input: HTMLInputElement) => void attempt(async () => {
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    const { found, skipped } = parseBookmarks(await f.text());
    if (!found.length) throw new Error('No web links were found in that file.');
    const { ids, folderIds, same } = importFound(found);
    const also = [same && `${same} already saved`, skipped && `${skipped} not web links`].filter(Boolean).join(', ');
    toast(`${ids.length} added${also ? ` (${also})` : ''}`, ids.length ? { label: 'Undo', run: () => purge(...ids, ...folderIds) } : undefined);
  });
  const check = async () => {
    stop.now = false;
    setProgress({ done: 0, of: shown.length });
    await attempt(async () => {
      const r = await checkLinks(shown, done => { setProgress({ done, of: shown.length }); return !stop.now; });
      toast(`${r.dead ? `${r.dead} dead ${r.dead === 1 ? 'link' : 'links'}` : 'No dead links'} in ${r.done} checked${r.unsure ? `, ${r.unsure} could not be checked` : ''}`, r.dead ? { label: 'Show', run: () => pick('dead') } : undefined);
    });
    setProgress(null);
  };
  const removeFolder = async (f: Rec<Folder>) => {
    if (await confirmBox({ title: `Delete the folder ${f.data.name}?`, body: 'Its bookmarks stay. Restoring the folder puts them back in it.', yes: 'Delete folder', danger: true })) { folders.remove(f.id); toastDeleted('Folder', f.id); }
  };
  const folderMenu = (f: Rec<Folder>): MenuItem[] => [{ label: 'Rename', run: () => setFolderEdit(f) }, { label: 'Delete', danger: true, run: () => void removeFolder(f) }];
  const tagMenu = (t: string): MenuItem[] => [
    renameItem(t, v => { const name = v.replaceAll(',', ' ').replace(/^#/, '').replace(/\s+/g, ' ').trim(); if (!name) return; const { to, undo } = changeTag(t, name); if (tag === t) setTag(to); toast(`#${t} is now #${to}`, { label: 'Undo', run: undo }); }, { title: 'Rename this tag everywhere' }),
    { label: 'Delete tag', danger: true, run: () => { const { undo } = changeTag(t, ''); toast(`#${t} taken off its bookmarks`, { label: 'Undo', run: undo }); } },
  ];
  const Chip = ({ id, name, f }: { id: string; name: string; f?: Rec<Folder> }) => <button type="button" class="chip" aria-pressed={view === id} onClick={() => pick(id)} onContextMenu={f && (e => openMenu(e, folderMenu(f), name))}>{name}</button>;
  const rec = editing ? bookmarks.get(editing) : undefined;
  return (
    <>
      <PageHead title="Bookmarks">
        {progress
          ? <button type="button" class="btn" onClick={() => { stop.now = true; }}>{progress.done} of {progress.of} checked. Stop</button>
          : <button type="button" class="btn" disabled={!shown.length} onClick={() => (canCheck() ? void check() : toast('Checking links needs you to be signed in and online'))}><Icon of="check" size={14} />Check links</button>}
        <label class="btn file-btn"><Icon of="inbox" size={14} />Import<input type="file" accept=".html,.htm,.txt,.csv,text/html,text/plain,text/csv" aria-label="Import bookmarks from a file" onChange={e => takeFile(e.currentTarget)} /></label>
        <button type="button" class="btn" disabled={!shown.length} onClick={e => openMenu(e, [
          { label: 'For a browser (HTML)', run: () => void attempt(() => saveFile(`bookmarks-${today.peek()}.html`, toHtml(shown, folderName), 'text/html')) },
          { label: 'Spreadsheet (CSV)', run: () => void attempt(() => saveFile(`bookmarks-${today.peek()}.csv`, toSheet(shown, folderName), 'text/csv')) },
        ], 'Export this view')}><Icon of="save" size={14} />Export</button>
      </PageHead>
      <form class="add-bar" onSubmit={add}><input aria-label="Web address to save" inputMode="url" placeholder="Paste a link to save it" value={text} onInput={e => setText(e.currentTarget.value)} /><button class="btn primary">Save</button></form>
      <div class="chips">
        <Chip id="all" name="All" /><Chip id="favourite" name="Favourites" /><Chip id="later" name={`Read later${all.some(r => r.data.later) ? ` ${all.filter(r => r.data.later).length}` : ''}`} />{dead.length > 0 && <Chip id="dead" name={`Dead links ${dead.length}`} />}
        {fs.map(f => <Chip key={f.id} id={f.id} name={f.data.name} f={f} />)}
        {current && <button type="button" class="chip new" aria-label={`Options for ${current.data.name}`} onClick={e => openMenu(e, folderMenu(current), current.data.name)}><Icon of="dots" size={12} /></button>}
      </div>
      {all.length > 0 && (
        <div class="mark-tools">
          <input type="search" aria-label="Find a bookmark" placeholder="Find a bookmark" value={q} onInput={e => { setQ(e.currentTarget.value); setMax(PAGE); }} />
          {tags.length > 0 && <select aria-label="Tag" value={tag} onChange={e => { setTag(e.currentTarget.value); setMax(PAGE); }}><option value="">Any tag</option>{tags.map(([t, n]) => <option key={t} value={t}>{t} ({n})</option>)}</select>}
          {tag && <button type="button" class="icon-btn" aria-label={`Options for the tag ${tag}`} title="Rename or delete this tag" onClick={e => openMenu(e, tagMenu(tag), `#${tag}`)}><Icon of="dots" size={16} /></button>}
          <select aria-label="Sort by" value={sort} onChange={e => setSort(e.currentTarget.value as Sort)}><option value="new">Newest first</option><option value="name">Name</option><option value="site">Site</option></select>
        </div>
      )}
      <ul class="mark-rows">{shown.slice(0, max).map(r => <Row key={r.id} r={r} flash={flash === r.id} edit={() => setEditing(r.id)} tagMenu={tagMenu} pickTag={t => { setTag(t); pick('all'); }} />)}</ul>
      {shown.length > max && <button type="button" class="btn" onClick={() => setMax(max + PAGE)}>Show more ({shown.length - max})</button>}
      {view === 'dead' && dead.length > 1 && <button type="button" class="link" onClick={async () => { const ids = dead.map(r => r.id); if (await confirmBox({ title: `Delete all ${ids.length} dead links?`, body: 'They stay in recently deleted for 30 days.', yes: 'Delete', danger: true })) { bookmarks.remove(...ids); toastDeleted('Dead links', ...ids); } }}>Delete all dead links</button>}
      {!shown.length && (all.length ? <Empty title={q || tag ? 'No match' : view === 'later' ? 'Nothing waiting to be read' : 'Nothing here yet'} /> : <Empty title="Save your first bookmark"><p>Paste a link above, or import the file your browser makes. In Chrome that is Bookmarks, then Export bookmarks.</p></Empty>)}
      {rec && <Editor key={rec.id} rec={rec} close={() => setEditing(null)} />}
      {folderEdit && <FolderEditor rec={folderEdit} close={() => setFolderEdit(null)} />}
    </>
  );
};

const waiting = () => bookmarks.all.filter(r => r.data.later).sort((a, b) => (a.data.laterAt ?? a.createdAt) - (b.data.laterAt ?? b.createdAt));
export default definePage({
  id: 'bookmarks', title: 'Bookmarks', icon: ICON, group: 'mind', position: 3, keywords: 'links read later favourites websites', component: Page,
  kinds: {
    bookmark: { label: 'Bookmark', title: (d: Bookmark) => d.title, text: (d: Bookmark) => `${d.url} ${d.notes} ${d.tags.join(' ')}` },
    'bookmark-folder': { label: 'Bookmark folder', title: (d: Folder) => d.name },
  },
  checkins: () => {
    const r = waiting()[0];
    const since = r && toDay(new Date(r.data.laterAt ?? r.createdAt));
    return r && since && daysBetween(since, today.value) >= 7 ? [{
      id: `read:${r.id}`, question: `Have you read "${r.data.title}"? You saved it on ${fmtShort(since)}.`, weight: 2,
      input: { type: 'choice', options: [{ label: 'Yes', value: 'read' }, { label: 'Not yet', value: 'keep' }, { label: 'Never will', value: 'drop' }] },
      save: a => { if (a === 'read') setLater(r, false); if (a === 'drop') bookmarks.patch(r.id, { later: false }); },
    }] : [];
  },
  widget: () => {
    const list = waiting();
    return list.length ? (
      <section class="card"><h2><CardName>Read later</CardName></h2>
        <ul class="lines">{list.slice(0, 4).map(r => <li class="line" key={r.id}><input type="checkbox" aria-label={`Read: ${r.data.title}`} checked={false} onChange={() => setLater(r, false)} /><a class="read-link" href={safeUrl(r.data.url) ?? undefined} target="_blank" rel="noopener noreferrer"><span>{r.data.title}</span><small>{relative(toDay(new Date(r.data.laterAt ?? r.createdAt)), today.value)}</small></a></li>)}</ul>
        {list.length > 4 && <button type="button" class="link" onClick={() => go('bookmarks')}>{list.length - 4} more</button>}
      </section>
    ) : null;
  },
});
