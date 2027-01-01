import { collection, getRec, patchMany, purge, type Rec } from '../../core/store';
import { byOrder, nextOrder, type Ordered } from '../../core/order';
import { emit } from '../../core/bus';
import { batch } from '@preact/signals';

export type ListStyle = 'ticks' | 'bullets' | 'numbers';
export interface List extends Ordered { name: string; style: ListStyle; starred: boolean; /** The record this checklist is attached to. */ on?: string | null }
export interface Item extends Ordered { list: string; text: string; note: string; done: boolean }
export const lists = collection<List>('list');
export const items = collection<Item>('list-item');

export const itemsIn = (list: string) => items.all.filter(r => r.data.list === list).sort(byOrder);
export const addList = (name: string, style: ListStyle = 'ticks') => {
  const r = lists.add({ name: name.trim(), style, starred: false, order: nextOrder(lists.all) });
  emit('activity', { type: 'list.made', label: r.data.name });
  return r;
};
/** One item per line, so a pasted list becomes a list. Leading bullets, numbers and tick boxes are dropped. */
export const splitLines = (text: string) =>
  text.split(/\r?\n/).map(l => {
    const box = /^\s*(?:[-*]\s+)?\[( |x|X)\]\s+/.exec(l);
    return { text: l.slice(box?.[0].length ?? 0).replace(box ? /^/ : /^\s*(?:[-*•]\s+|\d{1,3}[.)]\s+)/, '').trim(), done: !!box && box[1] !== ' ' };
  }).filter(l => l.text);
export const addItems = (list: string, lines: { text: string; done: boolean; note?: string }[]) => batch(() => {
  let order = nextOrder(itemsIn(list));
  return lines.map(l => items.add({ list, note: '', ...l, order: order++ }).id);
});
export const setDone = (r: Rec<Item>, done: boolean) => {
  items.patch(r.id, { done });
  if (done) emit('activity', { type: 'list.tick', label: r.data.text });
};
export const untickAll = (list: string) => patchMany(itemsIn(list).filter(r => r.data.done).map(r => ({ id: r.id, data: { done: false } })));
export const copyList = (l: Rec<List>) => {
  const to = lists.add({ ...l.data, name: `${l.data.name} (copy)`, starred: false, order: nextOrder(lists.all) });
  addItems(to.id, itemsIn(l.id).map(r => ({ text: r.data.text, note: r.data.note, done: false })));
  return to;
};
export const asText = (l: Rec<List>) => [l.data.name, ...itemsIn(l.id).map(({ data: d }, i) =>
  `${l.data.style === 'ticks' ? `[${d.done ? 'x' : ' '}]` : l.data.style === 'numbers' ? `${i + 1}.` : '-'} ${d.text}${d.note ? ` (${d.note})` : ''}`)].join('\n');
/**
 * Deleting a list leaves its items where they are, so restoring the list brings them all back.
 * Once the list has gone for good, so do they.
 */
export const sweep = () => {
  const gone = items.all.filter(r => getRec(r.data.list)?.purged).map(r => r.id);
  if (gone.length) purge(...gone);
};
