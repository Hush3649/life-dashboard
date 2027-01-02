import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { addDays, today } from '../src/core/dates';
import { wipeDevice } from '../src/core/store';
import { saveThought, settle, sortInto, toSort } from '../src/capture/sort';
import { quickNotes, notes } from '../src/pages/notes/data';
import { goals } from '../src/pages/goals/data';
import { todos } from '../src/pages/todo/data';
import { setSetting } from '../src/core/settings';
import { homeTabs, usualOrder, usualTab } from '../src/pages/home/tabs';
import { asPart, fromPart } from '../src/pages/home/layout';

beforeEach(wipeDevice);
const words = (id: string) => quickNotes.get(id)?.data.text;

test('a thought waits in the pile with its words as written', () => {
  const a = saveThought('  Ring the garage tomorrow\nabout the noise ');
  expect(toSort().map(r => r.id)).toEqual([a.id]);
  const { undo } = sortInto(toSort()[0], 'todo');
  const t = todos.all[0];
  expect([t.data.text, t.data.due, t.data.notes]).toEqual(['Ring the garage', addDays(today.value, 1), 'about the noise']);
  expect(toSort()).toEqual([]);
  expect([words(a.id), quickNotes.get(a.id)!.data.made]).toEqual(['Ring the garage tomorrow\nabout the noise', { page: 'todo', id: t.id }]);
  undo();
  expect([toSort().length, todos.all.length, quickNotes.get(a.id)!.data.made]).toEqual([1, 0, null]);
});
test('a plan becomes a goal that the note is about', () => {
  const a = saveThought('A weekend by the sea');
  const { undo } = sortInto(toSort()[0], 'plan'), g = goals.all[0];
  expect([g.data.title, quickNotes.get(a.id)!.data.tags]).toEqual(['A weekend by the sea', [g.id]]);
  undo();
  expect([goals.all.length, quickNotes.get(a.id)!.data.tags]).toEqual([0, []]);
});
test('diary lines are added to, and taken back out of, the same entry', () => {
  saveThought('Slept well'); saveThought('Good walk');
  const [one, two] = toSort();
  const first = sortInto(one, 'diary'), second = sortInto(two, 'diary'), story = () => notes.all.map(r => Object.values(r.data.parts)[0]);
  expect(story()).toHaveLength(1);
  expect(story()[0]).toMatch(/^\d\d:\d\d Slept well\n\d\d:\d\d Good walk$/);
  second.undo();
  expect(story()[0]).toMatch(/^\d\d:\d\d Slept well$/);
  first.undo();
  expect([story(), toSort().length]).toEqual([[], 2]);
});
test('a note only leaves the pile', () => {
  const a = saveThought('The sea was calm');
  const back = settle(a.id);
  expect([toSort().length, quickNotes.all.length]).toEqual([0, 1]);
  back();
  expect(toSort()).toHaveLength(1);
});
test('every card has a tab, whatever tabs there are', () => {
  const tabs = homeTabs(), at = (id: string, section = 'mind') => usualTab(id, section, tabs);
  expect([at('own:next', 'today'), at('page:shopping', 'home'), at('page:fitness', 'body'), at('page:finance', 'money'), at('page:goals', 'grow'), at('page:house', 'home'), at('pin:inbox:x', 'today')]).toEqual(['today', 'today', 'health', 'money', 'plans', 'more', 'today']);
  setSetting('homeTabs', [{ id: 'tab-1', name: 'Mine' }, { id: 'tab-2', name: 'Rest' }]);
  expect([usualTab('own:next', 'today', homeTabs()), usualTab('page:fitness', 'body', homeTabs())]).toEqual(['tab-1', 'tab-2']);
  expect(usualOrder([{ id: 'page:x' }, { id: 'today' }, { id: 'own:next' }]).map(x => x.id)).toEqual(['own:next', 'today', 'page:x']);
});
test('sizes in a tab leave those on the board and in sections alone', () => {
  const was = { id: 'a', size: 2, at: { 4: 1 }, inPart: { size: 1 } };
  const saved = fromPart({ ...asPart(was, 'inTab'), size: 3 }, was, 'inTab');
  expect(saved).toEqual({ ...was, inTab: { size: 3 } });
});
