import { useEffect, useRef, useState } from 'preact/hooks';
import { definePage } from '../../core/registry';
import { Icon } from '../../core/icons';
import { clearFocus, route } from '../../core/nav';
import { fmtStamp, today } from '../../core/dates';
import { saveFile } from '../../core/download';
import { getRec, restore, type Rec } from '../../core/store';
import { attempt, Dialog, Empty, Field, openMenu, PageHead, Segmented, toast, toastDeleted } from '../../core/ui';
import { addBlock, addPicture, addProject, blocks, blocksOf, editedAt, estimate, projects, TYPES, type Block, type BlockType, type Project } from './data';
import { centred, fresh, nameOf } from './blocks';
import { Canvas, rectOf, tidyCanvas } from './Canvas';
import { makePdf } from './export';
import { Grid } from './Grid';
import { bounds, pack } from './layout';
import { MindMap } from './MindMap';
import { openAt, readWhere, up, useDraft, where } from './parts';
import type { View } from './Viewport';
import './style.css';

const ICON = `
####........
#..#....####
#..######..#
####....#..#
..#.....####
..#.........
..#.....####
..#.....#..#
..#######..#
..#.....####
####........
####........`;

/** A small map of the project, drawn from where its blocks sit. */
const Thumb = ({ list }: { list: readonly Rec<Block>[] }) => {
  const some = list.slice(0, 30);
  const set = some.filter(b => b.data.x !== null).map(b => ({ x: b.data.x!, y: b.data.y!, ...estimate(b.data) }));
  const free = pack(some.filter(b => b.data.x === null).map(b => estimate(b.data)), set);
  let n = 0;
  const all = [...set, ...free], kinds = [...some.filter(b => b.data.x !== null), ...some.filter(b => b.data.x === null)];
  const b = bounds(all) ?? { x: 0, y: 0, w: 1, h: 1 };
  return (
    <svg class="rs-thumb" viewBox={`${b.x - 40} ${b.y - 40} ${b.w + 80} ${b.h + 80}`} aria-hidden="true">
      {all.map(r => { const d = kinds[n].data; return <rect key={n++} class={`is-${d.type} tint-${d.tint ?? 'plain'}`} x={r.x} y={r.y} width={r.w} height={r.h} />; })}
    </svg>
  );
};

const NameDialog = ({ rec, close }: { rec?: Rec<Project>; close: () => void }) => {
  const [name, setName] = useState(rec?.data.name ?? '');
  const save = (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return;
    close();
    if (rec) projects.patch(rec.id, { name: name.trim() });
    else openAt({ project: addProject(name).id });
  };
  return (
    <Dialog title={rec ? 'Rename project' : 'New project'} onClose={close}>
      <form onSubmit={save}><Field label="What are you looking into?"><input autofocus required value={name} onInput={e => setName(e.currentTarget.value)} /></Field>
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">{rec ? 'Save' : 'Create'}</button></footer></form>
    </Dialog>
  );
};
const copyProject = (p: Rec<Project>) => {
  const made = projects.add({ ...p.data, name: `${p.data.name} copy` });
  for (const b of blocksOf(p.id)) blocks.add({ ...b.data, project: made.id });
  toast('Project duplicated', { label: 'Open', run: () => openAt({ project: made.id }) });
};
const removeProject = (p: Rec<Project>) => {
  if (where.peek().project === p.id) openAt({});
  // Its blocks stay with it: they come back if the project is restored, and go when it is deleted forever.
  projects.remove(p.id);
  toastDeleted('Project', p.id);
};
const projectMenu = (p: Rec<Project>, rename: () => void) => [
  { label: 'Rename', run: rename }, { label: 'Duplicate', run: () => copyProject(p) }, { label: 'Delete', danger: true, run: () => removeProject(p) },
];

const List = () => {
  const [naming, setNaming] = useState<Rec<Project> | 'new' | null>(null);
  const all = projects.all.map(p => ({ p, list: blocksOf(p.id) })).map(x => ({ ...x, at: editedAt(x.p, x.list) })).sort((a, b) => b.at - a.at);
  return (
    <>
      <PageHead title="Research"><button type="button" class="btn primary" onClick={() => setNaming('new')}><Icon of="plus" size={12} />New project</button></PageHead>
      {all.length > 0 && (
        <ul class="rs-projects">
          {all.map(({ p, list, at }) => (
            <li key={p.id} class="rs-project" onContextMenu={e => openMenu(e, projectMenu(p, () => setNaming(p)), p.data.name)}>
              <button type="button" class="rs-project-open" onClick={() => openAt({ project: p.id })}>
                <Thumb list={list} />
                <b>{p.data.name}</b>
                <small>{list.length} {list.length === 1 ? 'block' : 'blocks'}, edited {fmtStamp(at)}</small>
              </button>
              <button type="button" class="icon-btn" aria-label={`More for ${p.data.name}`} onClick={e => openMenu(e, projectMenu(p, () => setNaming(p)), p.data.name)}><Icon of="dots" size={16} /></button>
            </li>
          ))}
        </ul>
      )}
      {!all.length && <Empty title="A place to work things out"><p>Make a project for anything you are looking into, then fill it with notes, checklists, pictures, tables, links and mind maps.</p><button type="button" class="btn primary" onClick={() => setNaming('new')}>Start a project</button></Empty>}
      {naming && <NameDialog rec={naming === 'new' ? undefined : naming} close={() => setNaming(null)} />}
    </>
  );
};

const Space = ({ p, show }: { p: Rec<Project>; show: string | null }) => {
  const list = blocksOf(p.id);
  const mode = p.data.view;
  const view = useRef<View>(null);
  const picker = useRef<HTMLInputElement>(null);
  const at = useRef<{ x: number; y: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const name = useDraft(p.data.name, v => projects.patch(p.id, { name: v.trim() || 'Untitled project' }));
  const now = useRef({ mode });
  now.current = { mode };

  /** New blocks go where they were asked for on the canvas, or the middle of the view, a step apart. */
  const spot = (type: BlockType, n = 0, ratio?: number): Partial<Block> => {
    if (now.current.mode !== 'canvas' || !view.current) return {};
    const s = centred(type, at.current ?? view.current.centre(), ratio);
    while (blocksOf(p.id).some(b => b.data.x === s.x + n * 24 && b.data.y === s.y + n * 24)) n++;
    return { x: s.x + n * 24, y: s.y + n * 24 };
  };
  const reveal = (id: string) => setTimeout(() => {
    const el = document.getElementById(`block-${id}`);
    const b = blocks.get(id);
    if (!el || !b) return;
    if (now.current.mode === 'canvas') view.current?.show(rectOf(b)); else el.scrollIntoView({ block: 'center' });
    el.classList.add('rs-flash');
    setTimeout(() => el.classList.remove('rs-flash'), 1700);
  }, 60);
  const add = (type: BlockType, more: Partial<Block> = {}) => {
    if (type === 'image') { picker.current?.click(); return; }
    const r = addBlock(p.id, type, { ...spot(type), ...more });
    at.current = null;
    fresh.id = r.id;
    if (now.current.mode === 'grid') setTimeout(() => document.getElementById(`block-${r.id}`)?.scrollIntoView({ block: 'nearest' }), 60);
  };
  const addPictures = async (files: File[]) => {
    for (const f of files) await attempt(async () => {
      const r = await addPicture(p.id, f);
      blocks.patch(r.id, spot('image', 0, r.data.ratio));
      if (now.current.mode === 'grid') reveal(r.id);
    });
    at.current = null;
  };
  const addMenu = (e: MouseEvent, where_: { x: number; y: number } | null = null) => {
    at.current = where_;
    openMenu(e, TYPES.map(t => ({ label: t.label, run: () => add(t.type) })), 'Add a block');
  };
  const pdf = async () => {
    setBusy(true);
    await attempt(async () => {
      const file = await makePdf(p, mode);
      await saveFile(`${p.data.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'project'} ${today.peek()}.pdf`, file, 'application/pdf');
      toast('PDF saved');
    });
    setBusy(false);
  };
  useEffect(() => { if (show) reveal(show); }, [show]);
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      const pics = [...(e.clipboardData?.files ?? [])].filter(f => f.type.startsWith('image/'));
      const typing = (e.target as HTMLElement).closest?.('input,textarea');
      const text = e.clipboardData?.getData('text/plain').trim();
      if (pics.length && !(typing && text)) { e.preventDefault(); void addPictures(pics); return; }
      if (typing || !text) return;
      e.preventDefault();
      add('text', { text });
      fresh.id = '';
    };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, [p.id]);

  const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
  return (
    <div
      class={`rs-space ${mode === 'canvas' ? 'rs-full' : ''} ${over ? 'rs-over' : ''}`}
      onDragOver={e => { if (hasFiles(e)) { e.preventDefault(); setOver(true); } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
      onDrop={e => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setOver(false);
        at.current = mode === 'canvas' ? view.current!.toWorld(e.clientX, e.clientY) : null;
        void addPictures([...e.dataTransfer!.files]);
      }}
    >
      <header class="rs-head">
        <button type="button" class="icon-btn" aria-label="All projects" title="All projects" onClick={up}><Icon of="left" /></button>
        <h1 class="rs-name"><input aria-label="Project name" value={name.v} onInput={e => name.set(e.currentTarget.value)} onBlur={name.flush} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></h1>
        <div class="actions">
          <button type="button" class="btn primary" onClick={e => addMenu(e)}><Icon of="plus" size={12} />Add</button>
          <Segmented label="View" value={mode} options={[{ value: 'grid', label: 'Grid' }, { value: 'canvas', label: 'Canvas' }]} set={v => projects.patch(p.id, { view: v })} />
          <button type="button" class="btn" disabled={busy || !list.length} onClick={() => void pdf()}><Icon of="save" size={14} />{busy ? 'Making PDF' : 'PDF'}</button>
          <button type="button" class="icon-btn" aria-label="More for this project" onClick={e => openMenu(e, [
            ...(mode === 'canvas' ? [{ label: 'Tidy up the canvas', off: list.length < 2, run: () => tidyCanvas(p.id, view.current) }] : []),
            ...projectMenu(p, () => document.querySelector<HTMLInputElement>('.rs-name input')?.select()),
          ], p.data.name)}><Icon of="dots" size={16} /></button>
        </div>
      </header>
      <input ref={picker} type="file" accept="image/*" multiple hidden onChange={e => { const f = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; void addPictures(f); }} />
      {mode === 'canvas'
        ? <Canvas key={p.id} project={p.id} list={list} view={view} onMenu={addMenu} />
        : list.length > 0 && <Grid key={p.id} project={p.id} list={list} />}
      {!list.length && <div class="rs-start"><Empty title="What goes in first?"><div class="choices">{TYPES.map(t => <button type="button" class="btn" key={t.type} onClick={() => add(t.type)}>{t.label}</button>)}</div><p>You can also paste or drop a picture here.</p></Empty></div>}
    </div>
  );
};

const Page = () => {
  const [show, setShow] = useState<string | null>(null);
  useEffect(() => {
    readWhere();
    addEventListener('popstate', readWhere);
    return () => removeEventListener('popstate', readWhere);
  }, []);
  const focus = route.value.focus;
  useEffect(() => {
    if (!focus) return;
    clearFocus();
    const b = blocks.get(focus);
    const id = b ? b.data.project : focus;
    if (projects.get(id)) {
      openAt({ project: id });
      setShow(null);
      if (b) setTimeout(() => setShow(focus));
    } else if (getRec(id)?.deletedAt) {
      openAt({});
      toast('That project is in recently deleted', { label: 'Restore', run: () => { restore(id); openAt({ project: id }); } });
    }
  }, [focus]);
  const { project, map } = where.value;
  const p = project ? projects.get(project) : undefined;
  projects.all; // redraws when a project is renamed, deleted or restored
  blocks.all;
  const m = map ? blocks.get(map) : undefined;
  if (p && m?.data.type === 'map') return <div class="rs-full"><MindMap key={m.id} rec={m} /></div>;
  return p ? <Space key={p.id} p={p} show={show} /> : <List />;
};

export default definePage({
  id: 'research', title: 'Research', icon: ICON, group: 'mind', position: 20, keywords: 'projects mind map canvas sticky notes table whiteboard ideas', component: Page,
  kinds: {
    'research-project': { label: 'Research project', title: (d: Project) => d.name },
    'research-block': {
      label: 'Research block', title: nameOf,
      text: (d: Block) => [d.title, d.text, ...(d.items ?? []).map(i => i.text), ...(d.rows ?? []).flat(), ...(d.links ?? []).flatMap(l => [l.title, l.url]), ...(d.nodes ?? []).map(n => n.text)].filter(Boolean).join(' '),
    },
  },
  quickAdd: [{ label: 'New research project', run: text => { addProject(text); } }],
});
