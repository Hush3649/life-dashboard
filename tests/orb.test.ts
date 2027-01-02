import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearMemory } from '../src/core/store';
import { today } from '../src/core/dates';
import { register, type PageDef } from '../src/core/registry';
import { fileItem, type Item } from '../src/orb/file';
import { deskFor, setDesk } from '../src/orb/desk';
import { setting } from '../src/core/settings';
import { toSort } from '../src/capture/sort';
import { glance } from '../src/orb/glance';
import { notes, quickNotes } from '../src/pages/notes/data';
import { shopping } from '../src/pages/shopping/data';
import { addTodo, setDone, todos } from '../src/pages/todo/data';
import { IMPORTANT, setPin } from '../src/pins/data';

register({ id: 'todo', title: 'To do', icon: 'todo', group: 'today', component: () => null, kinds: { todo: { label: 'Task', title: (d: any) => d.text } },
  dates: (from, to) => todos.all.filter(r => r.data.due && r.data.due >= from && r.data.due <= to).map(r => ({ id: r.id, title: r.data.text, day: r.data.due!, done: r.data.done, mustDo: true, toggle: () => setDone(r.id, !r.data.done) })) } as PageDef);
let bill = { done: false };
register({ id: 'bills', title: 'Bills', icon: 'receipt', group: 'money', component: () => null, dates: (from, to) => ('2027-01-02' >= from && '2027-01-02' <= to ? [{ id: 'b|1', title: 'Gas', day: '2027-01-02', done: bill.done, mustDo: true, toggle: () => { bill.done = !bill.done; } }] : []) } as PageDef);

let n = 0;
const item = (what: Item['what'], text: string, more: Partial<Item> = {}): Item => ({ id: `item-${++n}`, what, text, day: '2027-01-02', time: '09:30', due: null, ...more });
beforeEach(() => { clearMemory(); today.value = '2027-01-02'; bill = { done: false }; });

describe('filing what was written on the orb', () => {
  it('files each kind once, however often it arrives', () => {
    const all = [item('note', 'Boiler code 4417'), item('todo', 'Ring the garage on Friday\nAsk about tyres'), item('shopping', 'Milk\nBread'), item('diary', 'Walked the canal')];
    for (const i of [...all, ...all]) fileItem(i);
    expect(quickNotes.all.map(r => r.data.text)).toEqual(['Boiler code 4417']);
    expect(todos.all.map(r => [r.data.text, r.data.due, r.data.notes])).toEqual([['Ring the garage', '2027-01-08', 'Ask about tyres']]);
    expect(shopping.all.map(r => r.data.text)).toEqual(['Milk', 'Bread']);
    expect(notes.all.map(r => [r.data.type, r.data.day, r.data.parts.story])).toEqual([['diary', '2027-01-02', '09:30 Walked the canal']]);
  });
  it('keeps the day that was pressed, and the day it was written', () => {
    fileItem(item('todo', 'Post the parcel on Friday', { due: '2027-01-03' }));
    fileItem(item('todo', 'Call the bank tomorrow', { day: '2026-12-30' }));
    expect(todos.all.map(r => [r.data.text, r.data.due])).toEqual([['Post the parcel on Friday', '2027-01-03'], ['Call the bank', '2026-12-31']]);
  });
  it('adds to the diary entry that is there', () => {
    fileItem(item('diary', 'Morning')); fileItem(item('diary', 'Evening', { time: '21:10' }));
    expect(notes.all).toHaveLength(1);
    expect(notes.all[0].data.parts.story).toBe('09:30 Morning\n21:10 Evening');
  });
  it('ticks, and never unticks', () => {
    const t = addTodo('Bins', { due: '2027-01-02' });
    for (const text of [`todo|2027-01-02|${t.id}`, 'bills|2027-01-02|b|1', 'bills|2027-01-02|b|1', 'bills|nonsense|b|1', 'gone|2027-01-02|x']) fileItem(item('tick', text));
    expect(todos.get(t.id)!.data.done).toBe(true);
    expect(bill.done).toBe(true);
  });
});
describe('cards on the desktop', () => {
  const t = (text: string) => fileItem(item('tick', text));
  it('puts on and takes off what the desktop asked for, and what does not exist is left out', () => {
    for (const x of ['desk|v|2', 'desk|on|diary', 'desk|on|diary', 'desk|on|nonsense', 'desk|on|page:gone', 'desk|on|page:bills']) t(x);
    expect(setting('deskReady')).toBe(2);
    expect(setting('desk').map(c => c.id)).toEqual(['diary', 'page:bills']);
    t('desk|off|diary');
    expect(glance().cards.map(c => c.id)).toEqual(['page:bills']);
  });
  it('sends what each one shows', () => {
    fileItem(item('diary', 'Walked the canal')); fileItem(item('note', 'Boiler code 4417'));
    for (const x of ['diary', 'notes', 'shopping', 'page:bills']) setDesk(x, true);
    expect(glance().cards).toMatchObject([{ id: 'diary', day: '2027-01-02', text: '09:30 Walked the canal' }, { id: 'notes', lines: [{ t: 'Boiler code 4417' }] }, { id: 'shopping', t: 'Shopping' }, { id: 'page:bills', t: 'Bills', lines: [{ t: 'Gas', on: '2027-01-02', tick: true }] }]);
    expect(glance().cards[2].lines).toBeUndefined();
  });
  it('puts what was written there in the pile to sort', () => { fileItem(item('note', 'An idea')); expect(toSort().map(r => r.data.text)).toEqual(['An idea']); });
  it('never grows past what the server takes', () => {
    for (let i = 0; i < 150; i++) addTodo('é'.repeat(160) + i, { due: '2027-01-03' });
    for (let i = 0; i < 12; i++) fileItem(item('note', 'é'.repeat(400) + i));
    setDesk('notes', true);
    expect(new Blob([JSON.stringify(glance())]).size).toBeLessThan(56_000);
  });
  it('knows which cards can go', () => { expect([deskFor('page:notes'), deskFor('own:next'), deskFor('page:bills'), deskFor('own:run'), deskFor('page:gone')]).toEqual([['diary', 'notes'], ['todo'], ['page:bills'], [], []]); });
});
describe('the summary', () => {
  it('holds what is late, what is coming, and what was marked as important', () => {
    addTodo('Late one', { due: '2026-12-30' }); addTodo('Far off', { due: '2027-03-01' }); addTodo('Any time');
    const note = quickNotes.add({ text: 'Boiler code 4417', read: true, snoozedUntil: null }); setPin(IMPORTANT, note.id, true);
    const g = glance();
    expect(g.days.map(d => [d.t, d.on, d.p, !!d.must])).toEqual([['Late one', '2026-12-30', 'todo', true], ['Gas', '2027-01-02', 'bills', true]]);
    expect(g.tasks.map(t => t.t).sort()).toEqual(['Any time', 'Far off', 'Late one']);
    expect(g.keep.map(k => k.t)).toEqual(['Boiler code 4417']);
  });
});
