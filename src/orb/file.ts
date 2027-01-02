/** Files what was written on the desktop orb, through the same functions the pages use. Filing one thing twice changes nothing. */
import { isDay, type Day } from '../core/dates';
import { datesBetween } from '../core/feed';
import { getRec } from '../core/store';
import { dayIn, nameOf, readThought, restOf } from '../capture/guess';
import { addQuick, appendDiary } from '../pages/notes/data';
import { orbSays, setDesk } from './desk';
import { addToShopping, setBought, shopping } from '../pages/shopping/data';
import { addTodo, setDone } from '../pages/todo/data';

export interface Item { id: string; what: 'note' | 'todo' | 'diary' | 'shopping' | 'tick'; text: string; day: Day; time: string; due: Day | null }

/** A tick names the page, the day and the record, as the summary gave them. The orb also says this way what is on the desktop, and which version it is. */
const tick = (text: string) => {
  const [page, day, ...rest] = text.split('|'), id = rest.join('|');
  if (page === 'desk') return day === 'v' ? orbSays(+id || 0) : setDesk(id, day === 'on');
  if (page === 'shopping') { if (shopping.get(id)?.data.bought === false) setBought(id, true); return; }
  if (page === 'todo') return setDone(id, true);
  if (!isDay(day)) return;
  const it = datesBetween(day, day).find(x => x.page.id === page && x.id === id && x.day === day);
  if (it && !it.done) it.toggle?.();
};
const filed = new Set<string>();
export const fileItem = (i: Item) => {
  if (filed.has(i.id) || getRec(i.id)) return;
  if (i.what === 'tick') tick(i.text);
  else if (i.what === 'diary') appendDiary(i.day, `${i.time} ${i.text}`, i.id);
  else if (i.what === 'shopping') addToShopping(i.text.split('\n'));
  else if (i.what === 'note') addQuick(i.text, { sort: true, read: true, cleared: true }, i.id) /* to the pile, like the one box on Home */;
  else {
    // As in quick capture: a day at the end says when, unless one was pressed.
    const t = readThought(i.text), named = i.due ? null : dayIn(t.words, i.day), w = named ? { ...t, words: named.words } : t;
    addTodo(nameOf(w), { due: i.due ?? named?.day ?? null, notes: [restOf(w), t.link].filter(Boolean).join('\n') }, i.id);
  }
  filed.add(i.id);
};
