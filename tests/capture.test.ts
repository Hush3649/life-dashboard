import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { wipeDevice } from '../src/core/store';
import { dayIn, fromShare, guess, priceIn, readThought, withoutPrice } from '../src/capture/guess';
import { fileThought } from '../src/capture/file';
import { todos } from '../src/pages/todo/data';
import { quickNotes } from '../src/pages/notes/data';
import { bookmarks } from '../src/pages/bookmarks/data';
import { wishes } from '../src/pages/wishlist/data';

beforeEach(wipeDevice);
const FRI = '2027-01-01';

test('finds the link in a thought', () => {
  expect(readThought('Good read (https://a.com/x_(y)), see.')).toEqual({ link: 'https://a.com/x_(y)', words: 'Good read see.' });
  expect(readThought('Look: https://a.com/b.')).toEqual({ link: 'https://a.com/b', words: 'Look:' });
  expect(readThought('monzo.com').link).toBe('https://monzo.com/');
  expect(readThought('milk')).toEqual({ link: null, words: 'milk' });
});
test('suggests a place', () => {
  const is = { 'Ring the garage': 'todo', 'dentist on friday': 'todo', 'The sea was flat calm': 'note', 'https://a.com/b': 'bookmark', 'Headphones £45': 'wish', 'I want a new lamp': 'wish', 'Pay Sam £20': 'todo', '': 'note' };
  for (const [text, place] of Object.entries(is)) expect(guess(text, FRI), text).toBe(place);
});
test('reads days and prices', () => {
  expect(dayIn('Ring mum tomorrow', FRI)).toEqual({ day: '2027-01-02', words: 'Ring mum' });
  expect(dayIn('Bins out on Friday', FRI)).toEqual({ day: '2027-01-08', words: 'Bins out' });
  expect(dayIn('Bins by monday', FRI)!.day).toBe('2027-01-04');
  expect(dayIn('Friday', FRI)).toBeNull();
  expect(dayIn('Friday night was good', FRI)).toBeNull();
  expect(priceIn('Lamp £1,299.99')).toBe(129999);
  expect(priceIn('Lamp, 20 of them')).toBeNull();
  expect(withoutPrice('Lamp for £45 in green')).toBe('Lamp in green');
});
test('puts together what Android shares', () => {
  const q = (o: Record<string, string>) => `?${new URLSearchParams(o)}`;
  expect(fromShare('')).toBeNull();
  expect(fromShare('?capture')).toBe('');
  expect(fromShare(q({ title: 'A page', text: 'https://a.com' }))).toBe('A page\nhttps://a.com');
  expect(fromShare(q({ title: 'A page', text: 'A page https://a.com', url: 'https://a.com' }))).toBe('A page https://a.com');
});
test('files it as that page would', () => {
  fileThought('Ring garage\nAsk about brakes https://a.com/g', 'todo', { due: FRI });
  expect(todos.all[0].data).toMatchObject({ text: 'Ring garage', notes: 'Ask about brakes\nhttps://a.com/g', due: FRI, done: false });
  fileThought('Two\nlines https://a.com', 'note');
  expect(quickNotes.all[0].data).toMatchObject({ text: 'Two\nlines https://a.com', read: false });
  fileThought('Lamp £45\nhttps://shop.com/l', 'wish', { price: 4500 });
  expect(wishes.all[0].data).toMatchObject({ name: 'Lamp', price: 4500, link: 'https://shop.com/l' });
  fileThought('A page\nhttps://www.a.com/p?utm_source=x', 'bookmark', { later: true });
  expect(bookmarks.all[0].data).toMatchObject({ title: 'A page', later: true });
  expect(fileThought('https://a.com/p', 'bookmark').said).toBe('Already saved as "A page"');
  expect(bookmarks.all).toHaveLength(1);
});
