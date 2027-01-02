import 'fake-indexeddb/auto';
import { beforeAll, beforeEach, expect, test } from 'vitest';
import { register } from '../src/core/registry';
import { remove, wipeDevice } from '../src/core/store';
import { addQuick, feelingsIn, formatOf, isBlank, notes, partsFor, quickNotes, saveFormat, writeDaily, writeNote } from '../src/pages/notes/data';
import { allNotes, inlineTags, noteOf, notesAbout, renameTag, slug, suggest, tagCounts, tagName, tagsOf } from '../src/pages/notes/tags';
import { addGoal, addMilestone } from '../src/pages/goals/data';
import { areaNotes, areas, type Area } from '../src/pages/areas/data';
import { isPinned, pinnedTo, SCREEN, setPin, setSpot, spotOf } from '../src/pins/data';
import { hexOf, isDark, PAPERS } from '../src/pins/paper';
import { tasksOn } from '../src/pages/notes/DayTasks';
import { pickTop } from '../src/today/data';
import { addTodo, setDone } from '../src/pages/todo/data';
import { addDays, today } from '../src/core/dates';
import notesPage from '../src/pages/notes';
import goalsPage from '../src/pages/goals';
import areasPage from '../src/pages/areas';

beforeAll(() => { register(notesPage); register(goalsPage); register(areasPage); });
beforeEach(wipeDevice);
const area = (name: string) => areas.add({ name, icon: 'heart', vision: '', order: 1 } as any);

test('words written with # are tags, but headings and links are not', () => {
  expect(slug(' #Ben Nevis! ')).toBe('ben-nevis');
  expect(inlineTags('Ran #Hill-Reps with Jo (#club). # not, C#sharp, https://x.y/#top #2027')).toEqual(['#hill-reps', '#club']);
});
test('a note shows under what it is tagged with, and under the area its goal is in', () => {
  const a = area('Health'), g = addGoal('Run a 10k', { area: a.id }), m = addMilestone(g.id, 'Run 5k');
  const other = area('Work');
  const r = addQuick('Shins are sore', { tags: [m.id] });
  for (const id of [m.id, g.id, a.id]) expect(notesAbout(id).map(n => n.id)).toEqual([r.id]);
  expect(notesAbout(other.id)).toEqual([]);
  quickNotes.remove(r.id);
  expect(notesAbout(a.id)).toEqual([]);
});
test('a #word that is the name of something counts as about it', () => {
  const a = area('Side Projects');
  writeDaily('2027-01-01', { thoughts: 'Slow day #side-projects' });
  expect(notesAbout(a.id)).toMatchObject([{ kind: 'note', day: '2027-01-01' }]);
  const g = addGoal('Learn Gaelic', { area: a.id });
  addQuick('Found a class #learn-gaelic');
  expect(notesAbout(g.id).length).toBe(1);
  expect(notesAbout(a.id).length).toBe(2);
});
test('a tag to something deleted is hidden and comes back with it', () => {
  const g = addGoal('Gone');
  addQuick('x', { tags: [g.id] });
  expect(tagCounts()).toEqual([[g.id, 1]]);
  remove(g.id);
  expect(tagName(g.id)).toBeUndefined();
  expect(tagCounts()).toEqual([]);
});
test('renaming a word changes the writing too, and can be undone', () => {
  const r = addQuick('Try #dip-soap and #dip', { tags: ['#dip'] });
  const undo = renameTag('#dip', 'Sauces');
  expect(noteOf(r.id)!.data).toMatchObject({ text: 'Try #dip-soap and #sauces', tags: ['#sauces'] });
  undo();
  expect(tagsOf(noteOf(r.id)!)).toEqual(['#dip', '#dip-soap']);
});
test('suggestions put areas and goals first and leave out what is already there', () => {
  const a = area('Running'), g = addGoal('Running club');
  expect(suggest('run', [])).toEqual([a.id, g.id]);
  expect(suggest('run', [a.id])).toEqual([g.id]);
});
test('a section added to one note is still known by name, and habits never count as writing', () => {
  writeNote('n1', 'diary', '2027-01-01', { parts: { feelings: { picks: ['Calm', 'Tired'] } } });
  writeNote('n2', 'diary', '2027-01-02', { parts: { feelings: { picks: ['Calm'] } } });
  expect(partsFor('diary', notes.get('n1')!.data.parts).find(p => p.id === 'feelings')).toMatchObject({ label: 'Feelings' });
  expect(partsFor('diary', {}, ['wins']).at(-1)).toMatchObject({ label: 'Wins' });
  expect(feelingsIn(notes.all)).toEqual([['Calm', 2], ['Tired', 1]]);
  expect(isBlank({ picks: [] })).toBe(true);
  writeNote('n3', 'diary', '2027-01-03', { parts: { feelings: { picks: [] } } });
  expect(notes.get('n3')).toBeUndefined();
});
test('"Top three" gives way to the real tasks, and what was in it is kept', () => {
  saveFormat('daily', [{ id: 'top', label: 'Top three', type: 'checklist' }, { id: 'notes', label: 'Notes', type: 'long' }]);
  expect(formatOf('daily').map(p => p.type)).toEqual(['tasks', 'long']);
  expect(partsFor('daily', { top: [{ id: 'a', text: 'Run', done: false }] }).at(-1)).toMatchObject({ label: 'Top three', type: 'checklist' });
});
test('a day has what was due and done on it, and today has late and starred ones too', () => {
  const t = today.peek(), y = addDays(t, -1);
  const late = addTodo('Late', { due: y }), now = addTodo('Now', { due: t }), star = addTodo('Star', { starred: true }), done = addTodo('Done');
  addTodo('Some day');
  setDone(done.id, true);
  expect(tasksOn(t, t).map(r => r.id)).toEqual([star.id, late.id, now.id, done.id]);
  expect(tasksOn(y, t).map(r => r.id)).toEqual([late.id]);
});
test('the three for the day are not listed twice', () => {
  const t = today.peek(), a = addTodo('A', { due: t }), b = addTodo('B', { due: t });
  pickTop(a.id, t);
  expect(tasksOn(t, t).map(r => r.id)).toEqual([b.id]);
});
test('a note kept in an area is with the other notes, about that area', () => {
  const a = areas.add({ name: 'Health' } as Area), n = areaNotes.add({ area: a.id, title: 'Plan', text: 'Less #sugar', pinned: false });
  expect(allNotes().map(r => r.id)).toEqual([n.id]);
  expect(tagsOf(areaNotes.get(n.id)!)).toEqual([a.id, '#sugar']);
  expect(notesAbout(a.id)).toEqual([]); // The area lists it itself.
  expect(notesAbout('#sugar')).toMatchObject([{ title: 'Plan', text: 'Less #sugar' }]);
  const undo = renameTag('#sugar', 'sweets');
  expect(areaNotes.get(n.id)!.data.text).toBe('Less #sweets');
  undo();
  expect(areaNotes.get(n.id)!.data.text).toBe('Less #sugar');
  areas.remove(a.id);
  expect(allNotes()).toEqual([]);
});
test('writing stays readable on any paper', () => {
  expect(Object.values(PAPERS).some(isDark)).toBe(false);
  expect(isDark('#203060')).toBe(true);
  expect(hexOf('nonsense')).toBe(PAPERS.yellow);
});
test('a post-it keeps its place when taken off and put back', () => {
  const r = addQuick('Milk');
  setPin(SCREEN, r.id, true);
  setSpot(r.id, { x: 0.2, y: 0.3, w: 200, h: 150 });
  setPin(SCREEN, r.id, false);
  expect(pinnedTo(SCREEN)).toEqual([]);
  setPin(SCREEN, r.id, true);
  expect(spotOf(r.id)).toMatchObject({ x: 0.2, w: 200 });
  expect(isPinned('home', r.id)).toBe(false);
});
