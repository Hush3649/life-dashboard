/** What is inside each kind of block, and the frame around it. */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { newId, type Rec } from '../../core/store';
import { Icon } from '../../core/icons';
import { Dialog, Field, FileImage, openMenu, safeUrl, toastDeleted, useSortable, type MenuItem } from '../../core/ui';
import { nextOrder } from '../../core/order';
import { addBlock, blocks, blocksOf, editBlock, estimate, projects, removeBlock, setItem, TINTS, typeInfo, type Block, type Item, type Link } from './data';
import { Marked } from './mark';
import { MapPicture } from './MindMap';
import { Grow, openAt, useDraft } from './parts';
import { snap } from './layout';

type P = { r: Rec<Block> };
/** Set when a block is added, so that it opens ready to type in. */
export const fresh = { id: '' };
const isFresh = (id: string) => { const yes = fresh.id === id; if (yes) setTimeout(() => { if (fresh.id === id) fresh.id = ''; }); return yes; };

const useFreshFocus = (id: string) => {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (isFresh(id)) ref.current?.focus({ preventScroll: true }); }, []);
  return ref;
};

const TextBlock = ({ r }: P) => {
  const [editing, setEditing] = useState(() => isFresh(r.id));
  const box = useRef<HTMLDivElement>(null);
  const text = r.data.text ?? '';
  /** Adds marks around the selection, or at the start of its line. */
  const mark = (kind: 'line' | 'wrap', s: string) => {
    const el = box.current?.querySelector('textarea');
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const from = kind === 'line' ? value.lastIndexOf('\n', a - 1) + 1 : a;
    const old = value.slice(from, b);
    const next = kind === 'wrap' ? `${s}${old}${s}` : old.split('\n').map(l => (l.startsWith(s) ? l.slice(s.length) : s + l)).join('\n');
    el.setRangeText(next, from, b, kind === 'wrap' ? 'select' : 'end');
    if (kind === 'wrap') el.setSelectionRange(from + s.length, from + next.length - s.length);
    el.dispatchEvent(new InputEvent('input', { bubbles: true }));
    el.focus();
  };
  const keep = (e: Event) => e.preventDefault();
  if (editing)
    return (
      <div ref={box}>
        <div class="rs-marks" onPointerDown={keep} onMouseDown={keep}>
          <button type="button" tabIndex={-1} onClick={() => mark('line', '# ')}>Heading</button>
          <button type="button" tabIndex={-1} onClick={() => mark('wrap', '**')}><b>Bold</b></button>
          <button type="button" tabIndex={-1} onClick={() => mark('line', '- ')}>List</button>
        </div>
        <Grow focusNow aria-label="Text" placeholder="Write something" value={text} save={v => editBlock(r.id, () => ({ text: v }))} onBlur={() => setEditing(false)}
          onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); } }} />
      </div>
    );
  return (
    <div class="rs-read" role="button" tabIndex={0} aria-label="Edit text" onClick={e => { if (!(e.target as HTMLElement).closest('a')) setEditing(true); }}
      onKeyDown={e => { if (e.target === e.currentTarget && e.key === 'Enter') { e.preventDefault(); setEditing(true); } }}>
      {text.trim() ? <Marked text={text} /> : <p class="muted">Write something</p>}
    </div>
  );
};

const CheckItem = ({ block, i }: { block: string; i: Item }) => (
  <li data-sort-id={i.id} class={i.done ? 'done' : ''}>
    <span class="rs-item-grip" data-grip aria-hidden="true"><Icon of="grip" size={12} /></span>
    <input type="checkbox" aria-label={`Done: ${i.text}`} checked={i.done} onChange={e => setItem(block, i.id, e.currentTarget.checked)} />
    <Grow aria-label="Item" value={i.text} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
      save={v => editBlock(block, d => ({ items: v.trim() ? d.items?.map(x => (x.id === i.id ? { ...x, text: v } : x)) : d.items?.filter(x => x.id !== i.id) }))} />
    <button type="button" class="rs-x" aria-label={`Remove ${i.text}`} title="Remove" onClick={() => editBlock(block, d => ({ items: d.items?.filter(x => x.id !== i.id) }))}><Icon of="close" size={10} /></button>
  </li>
);
const CheckBlock = ({ r }: P) => {
  const focus = useFreshFocus(r.id);
  const [text, setText] = useState('');
  const items = r.data.items ?? [];
  const done = items.filter(i => i.done).length;
  const ref = useSortable((id, _l, index) => editBlock(r.id, d => {
    const moved = d.items?.find(i => i.id === id);
    const rest = (d.items ?? []).filter(i => i.id !== id);
    if (moved) rest.splice(index, 0, moved);
    return { items: rest };
  }));
  const add = (s: string) => {
    const more = s.split('\n').map(t => t.replace(/^\s*(?:[-*•]\s+)?(?:\[[ x]?\]\s*)?/i, '').trim()).filter(Boolean).map(t => ({ id: newId(), text: t, done: false }));
    if (more.length) editBlock(r.id, d => ({ items: [...(d.items ?? []), ...more] }));
    setText('');
  };
  return (
    <div>
      {items.length > 0 && <div class="rs-progress"><div class="meter" aria-hidden="true">{Array.from({ length: Math.min(items.length, 12) }, (_, n) => <i key={n} class={n < Math.floor((done / items.length) * Math.min(items.length, 12)) ? 'on' : ''} />)}</div><small>{done} of {items.length}</small></div>}
      <ul class="rs-items" ref={ref} data-sort-list="items">{items.map(i => <CheckItem key={i.id} block={r.id} i={i} />)}</ul>
      <input class="rs-plain" aria-label="Add an item" placeholder="Add an item" ref={focus} value={text} onInput={e => setText(e.currentTarget.value)} onBlur={() => add(text)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(text); } }}
        onPaste={e => { const t = e.clipboardData?.getData('text') ?? ''; if (t.includes('\n')) { e.preventDefault(); add(text + t); } }} />
    </div>
  );
};

const Sticky = ({ r }: P) => <Grow aria-label="Sticky note" placeholder="Jot it down" focusNow={isFresh(r.id)} value={r.data.text ?? ''} save={v => editBlock(r.id, () => ({ text: v }))} />;

const Picture = ({ r }: P) => (
  <div class="rs-picture" style={{ aspectRatio: String(r.data.ratio ?? 1.5) }}>{r.data.file && <FileImage id={r.data.file} alt={r.data.title || 'Picture'} />}</div>
);

const TableBlock = ({ r }: P) => {
  const rows = r.data.rows ?? [['']];
  const at = useRef({ row: 0, col: 0 });
  const box = useRef<HTMLDivElement>(null);
  const write = (change: (rows: string[][]) => string[][]) => editBlock(r.id, d => ({ rows: change(d.rows ?? [['']]) }));
  const cell = (row: number, col: number) => box.current?.querySelector<HTMLElement>(`[data-cell="${row}:${col}"]`);
  const go = (row: number, col: number) => requestAnimationFrame(() => cell(row, col)?.focus());
  const addRow = (i: number) => write(all => [...all.slice(0, i), all[0].map(() => ''), ...all.slice(i)]);
  const addCol = (i: number) => write(all => all.map(x => [...x.slice(0, i), '', ...x.slice(i)]));
  const paste = (e: ClipboardEvent, row: number, col: number) => {
    const t = (e.clipboardData?.getData('text') ?? '').replace(/\r/g, '').replace(/\n$/, '');
    if (!t.includes('\t')) return;
    e.preventDefault();
    const got = t.split('\n').map(l => l.split('\t'));
    write(all => {
      const w = Math.max(all[0].length, col + Math.max(...got.map(g => g.length)));
      return Array.from({ length: Math.max(all.length, row + got.length) }, (_, y) => Array.from({ length: w }, (_, x) => got[y - row]?.[x - col] ?? all[y]?.[x] ?? ''));
    });
  };
  const menu = (e: MouseEvent) => {
    const row = Math.min(at.current.row, rows.length - 1), col = Math.min(at.current.col, rows[0].length - 1);
    openMenu(e, [
      { label: 'Add row above', run: () => addRow(row) }, { label: 'Add column to the left', run: () => addCol(col) },
      { label: 'Delete this row', danger: true, off: rows.length < 2, run: () => write(all => all.filter((_, i) => i !== row)) },
      { label: 'Delete this column', danger: true, off: rows[0].length < 2, run: () => write(all => all.map(x => x.filter((_, i) => i !== col))) },
    ], `Row ${row + 1}, column ${col + 1}`);
  };
  return (
    <div ref={box}>
      <div class="rs-table">
        <table>
          <tbody>
            {rows.map((row, y) => (
              <tr key={y}>{row.map((c, x) => {
                const Cell = y ? 'td' : 'th';
                return (
                  <Cell key={x}>
                    <Grow data-cell={`${y}:${x}`} aria-label={`Row ${y + 1}, column ${x + 1}`} value={c} onFocus={() => { at.current = { row: y, col: x }; }} onPaste={e => paste(e, y, x)}
                      save={v => write(all => all.map((a, i) => (i === y ? a.map((b, j) => (j === x ? v : b)) : a)))}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (y === rows.length - 1) addRow(rows.length); go(y + 1, x); }
                      }} />
                  </Cell>
                );
              })}</tr>
            ))}
          </tbody>
        </table>
      </div>
      <div class="rs-row-tools">
        <button type="button" class="link" onClick={() => { addRow(rows.length); go(rows.length, 0); }}>Add row</button>
        <button type="button" class="link" onClick={() => { addCol(rows[0].length); go(0, rows[0].length); }}>Add column</button>
        <button type="button" class="icon-btn" aria-label="Change the chosen row or column" onPointerDown={e => e.preventDefault()} onClick={menu}><Icon of="dots" size={14} /></button>
      </div>
    </div>
  );
};

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
const LinkEditor = ({ block, l, close }: { block: string; l: Link; close: () => void }) => {
  const [d, setD] = useState(l);
  const url = safeUrl(d.url.trim());
  const save = (e: Event) => {
    e.preventDefault();
    if (!url) return;
    editBlock(block, b => ({ links: b.links?.map(x => (x.id === l.id ? { ...d, url, title: d.title.trim() || host(url) } : x)) }));
    close();
  };
  return (
    <Dialog title="Edit link" onClose={close}>
      <form onSubmit={save}>
        <Field label="Name"><input autofocus value={d.title} onInput={e => setD({ ...d, title: e.currentTarget.value })} /></Field>
        <Field label="Address"><input required inputMode="url" value={d.url} onInput={e => setD({ ...d, url: e.currentTarget.value })} /></Field>
        {!url && d.url.trim() && <p class="error">That is not a web address.</p>}
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};
const LinksBlock = ({ r }: P) => {
  const focus = useFreshFocus(r.id);
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  const [editing, setEditing] = useState<Link | null>(null);
  const links = r.data.links ?? [];
  const add = (e: Event) => {
    e.preventDefault();
    if (!text.trim()) return;
    const url = /\s/.test(text.trim()) || !/[.:]/.test(text) ? null : safeUrl(text.trim());
    setBad(!url);
    if (!url) return;
    editBlock(r.id, d => ({ links: [...(d.links ?? []), { id: newId(), url, title: host(url) }] }));
    setText('');
  };
  const move = (l: Link, by: number) => editBlock(r.id, d => {
    const all = [...(d.links ?? [])], i = all.findIndex(x => x.id === l.id);
    all.splice(i + by, 0, ...all.splice(i, 1));
    return { links: all };
  });
  return (
    <div>
      <ul class="rs-links">
        {links.map((l, i) => (
          <li key={l.id}>
            <a href={safeUrl(l.url) ?? undefined} target="_blank" rel="noopener noreferrer"><span>{l.title}</span>{l.title !== host(l.url) && <small>{host(l.url)}</small>}</a>
            <button type="button" class="rs-x" aria-label={`More for ${l.title}`} onClick={e => openMenu(e, [
              { label: 'Edit', run: () => setEditing(l) },
              { label: 'Move up', off: i === 0, run: () => move(l, -1) }, { label: 'Move down', off: i === links.length - 1, run: () => move(l, 1) },
              { label: 'Remove', danger: true, run: () => editBlock(r.id, d => ({ links: d.links?.filter(x => x.id !== l.id) })) },
            ], l.title)}><Icon of="dots" size={12} /></button>
          </li>
        ))}
      </ul>
      <form class="rs-link-add" onSubmit={add}><input class="rs-plain" inputMode="url" aria-label="Add a link" placeholder="Paste a web address" ref={focus} value={text} onInput={e => { setText(e.currentTarget.value); setBad(false); }} />{text && <button class="link">Add</button>}</form>
      {bad && <small class="error">That is not a web address.</small>}
      {editing && <LinkEditor block={r.id} l={editing} close={() => setEditing(null)} />}
    </div>
  );
};

const MapBlock = ({ r }: P) => (
  <button type="button" class="rs-open-map" aria-label="Open mind map" onClick={() => openAt({ project: r.data.project, map: r.id })}><MapPicture nodes={r.data.nodes ?? []} /></button>
);

const INSIDE = { text: TextBlock, check: CheckBlock, sticky: Sticky, image: Picture, table: TableBlock, links: LinksBlock, map: MapBlock };

export const nameOf = (d: Block) =>
  d.title || (d.type === 'map' ? d.nodes?.find(n => !n.parent)?.text : undefined) || (d.text ?? '').split('\n').map(l => l.replace(/^[#\-*\s]+/, '').trim()).find(Boolean)?.slice(0, 60) || d.items?.[0]?.text || d.links?.[0]?.title || typeInfo(d.type).label;
export const removeWithUndo = (r: Rec<Block>) => {
  const file = r.data.file;
  removeBlock(r.id);
  // Bringing the block back also brings its picture back, see data.ts.
  toastDeleted(file ? 'Picture' : typeInfo(r.data.type).label, r.id);
};
export const blockMenu = (r: Rec<Block>, here: MenuItem[]): MenuItem[] => {
  const others = projects.all.filter(p => p.id !== r.data.project).sort((a, b) => a.data.name.localeCompare(b.data.name));
  return [
    ...(r.data.type === 'map' ? [{ label: 'Open mind map', run: () => openAt({ project: r.data.project, map: r.id }) }] : []),
    ...here,
    ...(r.data.type === 'sticky' ? [{ label: 'Colour', children: TINTS.map(t => ({ label: t.label, run: () => blocks.patch(r.id, { tint: t.value }) })) }] : []),
    { label: 'Duplicate', run: () => {
      const d = blocks.get(r.id)?.data;
      if (d) addBlock(d.project, d.type, { ...d, order: d.order + 1e-4, x: d.x === null ? null : d.x + 32, y: d.y === null ? null : d.y + 32, z: d.z + 1 });
    } },
    ...(others.length ? [{ label: 'Move to project', children: others.map(p => ({ label: p.data.name, run: () => blocks.patch(r.id, { project: p.id, x: null, y: null, order: nextOrder(blocksOf(p.id)) }) })) }] : []),
    { label: 'Delete', danger: true, run: () => removeWithUndo(r) },
  ];
};

/** The frame every block shares: a bar to drag it by, its title, and its menu. */
export const Frame = ({ r, menu, children }: P & { menu: MenuItem[]; children?: ComponentChildren }) => {
  const d = r.data;
  const title = useDraft(d.title, v => blocks.patch(r.id, { title: v.trim() }));
  const Inside = INSIDE[d.type] ?? TextBlock;
  const label = typeInfo(d.type).label;
  const open = (e: MouseEvent) => {
    // Right clicking in a text field keeps the browser's own menu, for paste and spelling.
    if (e.type === 'contextmenu' && (e.target as HTMLElement).closest('input:not([type=checkbox]),textarea,a')) { e.stopPropagation(); return; }
    openMenu(e, menu, nameOf(d));
  };
  return (
    <div class={`rs-frame is-${d.type} ${d.type === 'sticky' ? `tint-${d.tint ?? 'amber'}` : ''}`} onContextMenu={open}>
      <div class="rs-bar-top">
        <span class="rs-grip" data-move aria-hidden="true"><Icon of="grip" size={12} /></span>
        {d.type === 'sticky' ? <span class="rs-title" /> : <input class="rs-title" aria-label={`Title of this ${label.toLowerCase()}`} placeholder={label} value={title.v} onInput={e => title.set(e.currentTarget.value)} onBlur={title.flush} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />}
        <button type="button" class="rs-x" aria-label={`More for ${nameOf(d)}`} onClick={open}><Icon of="dots" size={14} /></button>
      </div>
      <div class="rs-inside"><Inside r={r} /></div>
      {children}
    </div>
  );
};
/** Where a new block lands so that its middle is at a point. */
export const centred = (type: Block['type'], at: { x: number; y: number }, ratio?: number) => {
  const s = estimate({ type, w: typeInfo(type).w, h: null, ratio } as Block);
  return { x: snap(at.x - s.w / 2), y: snap(at.y - s.h / 2) };
};
