/** Files what was written on the desktop orb, through the same functions the pages use. Filing one thing twice changes nothing. */
import { isDay, type Day } from '../core/dates';
import { datesBetween } from '../core/feed';
import { getRec } from '../core/store';
import { dayIn, nameOf, readThought, restOf } from '../capture/guess';
import { addQuick, formatOf, notes, writeNote } from '../pages/notes/data';
import { addToShopping, setBought, shopping } from '../pages/shopping/data';
import { addTodo, setDone } from '../pages/todo/data';

export interface Item { id: string; what: 'note' | 'todo' | 'diary' | 'shopping' | 'tick'; text: string; day: Day; time: string; due: Day | null }

const toDiary = (i: Item) => {
  const old = notes.all.find(r => r.data.type === 'diary' && r.data.day === i.day);
  const part = formatOf('diary').find(p => p.type === 'long' && !p.off)?.id ?? 'story';
  const line = `${i.time} ${i.text}`, was = old?.data.parts[part];
  const text = typeof was === 'string' ? was.trimEnd() : '';
  if (`\n${text}\n`.includes(`\n${line}\n`)) return;
  writeNote(old?.id ?? i.id, 'diary', i.day, { parts: { [part]: text ? `${text}\n${line}` : line } });
};
/** A tick names the page, the day and the record, as the summary gave them. */
const tick = (text: string) => {
  const [page, day, ...rest] = text.split('|'), id = rest.join('|');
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
  else if (i.what === 'diary') toDiary(i);
  else if (i.what === 'shopping') addToShopping(i.text.split('\n'));
  else if (i.what === 'note') addQuick(i.text, {}, i.id);
  else {
    // As in quick capture: a day at the end says when, unless one was pressed.
    const t = readThought(i.text), named = i.due ? null : dayIn(t.words, i.day), w = named ? { ...t, words: named.words } : t;
    addTodo(nameOf(w), { due: i.due ?? named?.day ?? null, notes: [restOf(w), t.link].filter(Boolean).join('\n') }, i.id);
  }
  filed.add(i.id);
};
