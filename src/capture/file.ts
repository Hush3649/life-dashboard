/** Puts a thought on its page, as the same kind of record that page makes itself. */
import type { Day } from '../core/dates';
import { addTodo } from '../pages/todo/data';
import { addQuick } from '../pages/notes/data';
import { addBookmark, bookmarks, findSame, hostOf } from '../pages/bookmarks/data';
import { linkInfo } from '../pages/bookmarks/check';
import { addWish } from '../pages/wishlist/data';
import { nameOf, readThought, restOf, withoutPrice, type Place } from './guess';

export interface Extras { due?: Day | null; price?: number | null; later?: boolean }
export interface Filed { page: string; id: string; said: string }

const join = (...parts: (string | null)[]) => parts.filter(Boolean).join('\n');

export const fileThought = (text: string, place: Place, x: Extras = {}): Filed => {
  const t = readThought(text);
  if (place === 'note') return { page: 'inbox', id: addQuick(text).id, said: 'Saved to your notes and inbox' };
  if (place === 'todo') return { page: 'todo', id: addTodo(nameOf(t), { due: x.due ?? null, notes: join(restOf(t), t.link) }).id, said: 'Added to your to-do list' };
  if (place === 'wish') {
    const w = { ...t, words: x.price == null ? t.words : withoutPrice(t.words) };
    return { page: 'wishlist', id: addWish(nameOf(w), { price: x.price ?? null, link: t.link ?? '', notes: restOf(w) }).id, said: 'Added to your wishlist' };
  }
  const url = t.link!;
  const same = findSame(url);
  if (same) return { page: 'bookmarks', id: same.id, said: `Already saved as "${same.data.title}"` };
  const named = nameOf(t);
  const r = addBookmark(url, { title: named, notes: restOf(t), later: !!x.later });
  // With no words of its own it takes the page's real name, when that can be found.
  if (named === hostOf(url)) void linkInfo([url]).then(([i]) => { if (i?.title && bookmarks.get(r.id)?.data.title === named) bookmarks.patch(r.id, { title: i.title }); });
  return { page: 'bookmarks', id: r.id, said: x.later ? 'Saved to read later' : 'Bookmark saved' };
};
