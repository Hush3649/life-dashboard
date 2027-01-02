/** The pile of thoughts to sort: one row each, one tap to say what it is. Shown on Home, in the inbox and in the weekly review. */
import './sort.css';
import { relative, toDay, today } from '../core/dates';
import { getPage } from '../core/registry';
import { go } from '../core/nav';
import { Icon } from '../core/icons';
import { CardName, openMenu, toast, toastDeleted } from '../core/ui';
import { quickNotes } from '../pages/notes/data';
import { PLACES } from './places';
import { openCapture } from './state';
import { sortInto, soundsLike, toSort, type Into, type Thought } from './sort';

const INTO: { id: Into; name: string; icon: string; why: string }[] = [
  { id: 'todo', name: 'Task', icon: 'todo', why: 'Goes on your to-do list' },
  { id: 'plan', name: 'Plan', icon: 'target', why: 'Becomes a goal you can add steps to' },
  { id: 'diary', name: 'Diary', icon: 'book-open', why: 'Goes in the diary, on the day you wrote it' },
  { id: 'note', name: 'Note', icon: 'note', why: 'Kept as it is, on the Notes page' },
];
const put = (r: Thought, into: Into) => { const { said, undo } = sortInto(r, into); toast(said, { label: 'Undo', run: undo }); };

const Row = ({ r }: { r: Thought }) => {
  const { text } = r.data, like = soundsLike(r), other = PLACES.find(p => p.id === like && !INTO.some(i => i.id === p.id));
  const menu = (e: MouseEvent) => openMenu(e, [
    ...PLACES.filter(p => !INTO.some(i => i.id === p.id)).map(p => ({ label: p.name, icon: p.icon, run: () => openCapture(text, { from: r.id, place: p.id }) })),
    { label: 'Open the note', icon: 'pencil', line: true, run: () => go('notes', r.id) },
    { label: 'Delete', icon: 'trash', danger: true, run: () => { quickNotes.remove(r.id); toastDeleted('Thought', r.id); } },
  ], text);
  return (
    <li data-rec={r.id} onContextMenu={menu}>
      <p>{text}<small>{relative(toDay(new Date(r.createdAt)), today.value)}</small></p>
      <div class="sort-into" role="group" aria-label={`What is this: ${text.slice(0, 60)}`}>
        {other && <button type="button" class="likely" onClick={() => openCapture(text, { from: r.id, place: other.id })}><Icon of={other.icon} size={14} />{other.name}</button>}
        {INTO.map(i => <button type="button" key={i.id} class={like === i.id ? 'likely' : ''} title={i.why} onClick={() => put(r, i.id)}><Icon of={i.icon} size={14} />{i.name}</button>)}
        <button type="button" class="sort-more" aria-label={`Something else for ${text.slice(0, 60)}`} title="Something else" onClick={menu}><Icon of="dots" size={14} /></button>
      </div>
    </li>
  );
};
export const SortList = ({ most = Infinity }: { most?: number }) => <ul class="sort-pile">{toSort().slice(0, most).map(r => <Row key={r.id} r={r} />)}</ul>;

/** On Home one at a time, so it never asks for more than one answer. With nothing waiting there is no card. */
export const SortCard = () => {
  const n = toSort().length;
  if (!n) return null;
  return <section class="card sort-card"><h2><CardName>Thoughts to sort</CardName><small>{n}</small></h2><SortList most={1} />{n > 1 && <button type="button" class="link" onClick={() => go('inbox')}>{n - 1} more</button>}</section>;
};
/** All of them, as a section of a page. */
export const SortSection = ({ title }: { title: string }) => {
  const n = toSort().length;
  return n ? <section class="card sort-card all"><h2>{title}<small>{n}</small></h2><p class="muted small">Say what each one is. Your own words are always kept on the {getPage('notes')!.title} page.</p><SortList /></section> : null;
};
