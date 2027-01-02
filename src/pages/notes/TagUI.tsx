/** Choosing what a note is about, and the notes about something wherever that something is shown. */
import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { Icon } from '../../core/icons';
import { getRec, patchMany } from '../../core/store';
import { kindInfo } from '../../core/registry';
import { relative, today } from '../../core/dates';
import { go } from '../../core/nav';
import { openMenu, toast, toastDeleted, type MenuItem } from '../../core/ui';
import { addQuick, TYPE_NAMES, quickNotes, notes, snippet, type Note } from './data';
import { areaNotes } from '../areas/data';
import { dayOf, inArea, isQuick, partsOf, mentionsOf, notesAboutRecs, setTags, slug, suggest, tagIcon, tagKind, tagName, tagsOf, type AnyNote } from './tags';
import './tags.css';

/** Opens what a tag points at, or every note with that word. */
export const openTag = (tag: string) => {
  if (tag[0] === '#') return go('notes', tag);
  if (tag.startsWith('page:')) return go(tag.slice(5));
  const r = getRec(tag);
  if (r) go(kindInfo(r.kind)?.page ?? 'notes', tag);
};
export const Tag = ({ tag, press }: { tag: string; press?: () => void }) => {
  const name = tagName(tag);
  return name ? <button type="button" class="about" title={tagKind(tag)} onClick={press ?? (() => openTag(tag))}><Icon of={tagIcon(tag)} size={13} /><span>{tag[0] === '#' ? name.slice(1) : name}</span></button> : null;
};

/** The tags on a note and a box that finds areas, goals, pages and anything else by name. Unknown words become tags. */
export const TagBar = ({ tags, inline = [], set, self }: { tags: string[]; /** Written in the note itself. */ inline?: string[]; set: (t: string[]) => void; self?: string }) => {
  const [q, setQ] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const word = slug(q ?? '');
  const found = q === null ? [] : suggest(q, [...tags, ...inline], self);
  const options = word && !found.includes(`#${word}`) && !tags.includes(`#${word}`) ? [...found, `#${word}`] : found;
  const add = (t: string) => { set([...tags, t]); setQ(''); setAt(0); };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Enter') { e.preventDefault(); const o = options[Math.min(at, options.length - 1)]; if (q?.trim() && o) add(o); else setQ(null); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((at + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % Math.max(1, options.length)); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setQ(null); }
    else if (e.key === 'Backspace' && !q && tags.length) set(tags.slice(0, -1));
  };
  return (
    <div class="tag-bar" ref={box} onFocusOut={e => { if (!box.current?.contains(e.relatedTarget as Node | null)) setQ(null); }}>
      {tags.filter(t => tagName(t)).map(t => <span class="tag-on" key={t}><Tag tag={t} /><button type="button" aria-label={`Remove tag ${tagName(t)}`} onClick={() => set(tags.filter(x => x !== t))}><Icon of="close" size={12} /></button></span>)}
      {inline.filter(t => !tags.includes(t)).map(t => <Tag key={t} tag={t} />)}
      {q === null ? <button type="button" class="chip new" onClick={() => { setQ(''); setAt(0); }}><Icon of="hash" size={12} />Tag</button> : (
        <span class="tag-find">
          <input autofocus role="combobox" aria-expanded="true" aria-controls="tag-list" aria-label="What is this note about?" placeholder="An area, goal, page or word" value={q} onInput={e => { setQ(e.currentTarget.value); setAt(0); }} onKeyDown={key} />
          {options.length > 0 && <ul id="tag-list" role="listbox">{options.map((t, i) => (
            <li key={t} role="option" aria-selected={i === at}><button type="button" tabIndex={-1} onPointerDown={e => e.preventDefault()} onClick={() => add(t)}><Icon of={tagIcon(t)} size={15} /><span>{tagName(t)}</span><small>{t[0] === '#' && !found.includes(t) ? 'New tag' : tagKind(t)}</small></button></li>
          ))}</ul>}
        </span>
      )}
    </div>
  );
};

export const noteTitle = (r: AnyNote) => (isQuick(r) ? r.data.text.split('\n')[0] || 'Empty note' : inArea(r) ? r.data.title || r.data.text.split('\n')[0] || 'Empty note' : (r.data as Note).title || TYPE_NAMES[(r.data as Note).type]);
const rest = (r: AnyNote) => (isQuick(r) ? [r.data.text.split('\n').slice(1).join(' '), snippet(r.data.parts)].filter(Boolean).join(' ') : inArea(r) ? (r.data.title ? r.data.text : r.data.text.split('\n').slice(1).join(' ')) : snippet(partsOf(r)));
export const NoteLine = ({ r, hide, press, also }: { r: AnyNote; also?: ComponentChildren; /** The tag already being looked at. */ hide?: string; press?: (tag: string) => void }) => {
  const open = () => go(inArea(r) ? 'areas' : 'notes', r.id);
  const t = today.value, tags = tagsOf(r).filter(x => x !== hide && tagName(x));
  const menu = (): MenuItem[] => [
    { label: inArea(r) ? 'Open in its area' : 'Open', run: open },
    ...(hide && r.data.tags?.includes(hide) ? [{ label: `Remove the tag ${tagName(hide)}`, run: () => { const was = r.data.tags!; setTags(r.id, was.filter(x => x !== hide)); toast('Tag removed. The note is still there', { label: 'Undo', run: () => setTags(r.id, was) }); } }] : []),
    { label: 'Delete', danger: true, run: () => { (isQuick(r) ? quickNotes : inArea(r) ? areaNotes : notes).remove(r.id); toastDeleted('Note', r.id); } },
  ];
  return (
    <li class="note-line" data-rec={r.id} onContextMenu={e => openMenu(e, menu(), noteTitle(r))}>
      <button type="button" class="note-line-open" onClick={open}><span><b>{noteTitle(r)}</b><small>{relative(dayOf(r), t)}</small></span>{rest(r) && <p>{rest(r)}</p>}</button>
      {tags.length > 0 && <div class="tag-row">{tags.slice(0, 6).map(x => <Tag key={x} tag={x} press={press && (() => press(x))} />)}</div>}
      {also}
    </li>
  );
};

/** Older notes that mention a goal or an area without being tagged. Folded, because some will only share a word. */
const Mentions = ({ id, list }: { id: string; list: AnyNote[] }) => {
  const [max, setMax] = useState(5), name = tagName(id);
  const add = (r: AnyNote) => { const was = r.data.tags ?? []; setTags(r.id, [...was, id]); toast(`Added to ${name}`, { label: 'Undo', run: () => setTags(r.id, was) }); };
  const no = (r: AnyNote) => { const was = r.data.not ?? []; const put = (not: string[]) => patchMany([{ id: r.id, data: { not } }]); put([...was, id]); toast('Left out here. The note is still there', { label: 'Undo', run: () => put(was) }); };
  return (
    <details class="mentions"><summary>{list.length === 1 ? '1 other note mentions' : `${list.length} other notes mention`} this</summary>
      <ul class="note-lines">{list.slice(0, max).map(r => <NoteLine key={r.id} r={r} also={<div class="mention-do"><button type="button" class="btn" aria-label={`Add to ${name}: ${noteTitle(r)}`} onClick={() => add(r)}>Add here</button><button type="button" class="link" aria-label={`Not about ${name}: ${noteTitle(r)}`} onClick={() => no(r)}>Not about this</button></div>} />)}</ul>
      {list.length > max && <button type="button" class="link" onClick={() => setMax(max + 20)}>Show {list.length - max} more</button>}
    </details>
  );
};

/** Notes about a record or a page, with a line to write another. `quiet` shows nothing until there is one. */
export const TaggedNotes = ({ id, quiet, heading = 'Notes about this' }: { id: string; quiet?: boolean; heading?: string }) => {
  const [text, setText] = useState('');
  const [max, setMax] = useState(5);
  const list = notesAboutRecs(id), more = mentionsOf(id);
  if (quiet && !list.length && !more.length) return null;
  const save = () => { if (text.trim()) { addQuick(text, { tags: [id], read: true, cleared: true }); setText(''); } };
  return (
    <section class="tagged" aria-label={heading}>
      <h3>{heading}{list.length > 0 && <small>{list.length}</small>}</h3>
      {list.length > 0 && <ul class="note-lines">{list.slice(0, max).map(r => <NoteLine key={r.id} r={r} hide={id} />)}</ul>}
      {list.length > max && <button type="button" class="link" onClick={() => setMax(max + 20)}>Show {list.length - max} more</button>}
      {more.length > 0 && <Mentions id={id} list={more} />}
      <form onSubmit={e => { e.preventDefault(); save(); }}><input aria-label={`Write a note about ${tagName(id) ?? 'this'}`} placeholder="Write a note about this" value={text} onInput={e => setText(e.currentTarget.value)} />{text.trim() && <button class="btn">Save</button>}</form>
    </section>
  );
};
