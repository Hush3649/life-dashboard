import 'fake-indexeddb/auto';
import { beforeAll, beforeEach, expect, test } from 'vitest';
import { addDays, toDay, today } from '../src/core/dates';
import { register } from '../src/core/registry';
import { setSetting } from '../src/core/settings';
import { wipeDevice } from '../src/core/store';
import { areaNotes, areas } from '../src/pages/areas/data';
import { addGoal } from '../src/pages/goals/data';
import { addHabit, setHabit } from '../src/pages/habits/data';
import { addQuick, quickNotes, writeDaily } from '../src/pages/notes/data';
import { mentionsOf, setTags } from '../src/pages/notes/tags';
import { workouts } from '../src/pages/fitness/data';
import { addTodo, setDone } from '../src/pages/todo/data';
import { didOn, firstTomorrow, lookBackNow } from '../src/today/evening';
import { pickTop, topIdeas } from '../src/today/data';
import areasPage from '../src/pages/areas';
import goalsPage from '../src/pages/goals';
import notesPage from '../src/pages/notes';

beforeAll(() => { for (const p of [notesPage, goalsPage, areasPage]) register(p); });
beforeEach(async () => { today.value = toDay(new Date()); await wipeDevice(); });
const ids = (l: readonly { id: string }[]) => l.map(r => r.id);

test('the look back lists what was done today and nothing else', () => {
  const t = today.value, a = addTodo('Post the parcel'), h = addHabit('Stretch');
  addTodo('Still open'); setDone(a.id, true); setHabit(h, t, true);
  const run = (day: string) => workouts.add({ title: 'Run', sport: 'run', day, time: null, minutes: 30, km: 5, kcal: null, hr: null, notes: '', exercises: [], source: 'hand' } as any);
  const w = run(t); run(addDays(t, -1));
  expect(didOn(t).map(d => [d.id, d.title])).toEqual([[w.id, 'Run, 5 km'], [a.id, 'Post the parcel'], [h.id, 'Stretch']]);
});
test('it shows from six until it is finished, and again the next evening', () => {
  const t = today.value;
  expect(lookBackNow(t, 17)).toBe(false); expect(lookBackNow(t, 18)).toBe(true);
  setSetting('eveningDone', t);
  expect(lookBackNow(t, 20)).toBe(false); expect(lookBackNow(addDays(t, 1), 20)).toBe(true);
});
test('ideas for tomorrow are worded for tonight', () => {
  const t = today.value, n = addDays(t, 1), left = addTodo('Left'), due = addTodo('Due', { due: n });
  addTodo('Late', { due: t }); pickTop(left.id, t);
  expect(topIdeas(n, 3, t).map(i => [i.text, i.why])).toEqual([['Left', "From today's three"], ['Late', 'Due today'], ['Due', 'Due tomorrow']]);
  pickTop(due.id, n);
  expect(firstTomorrow(t)?.id).toBe(due.id);
});
test('older notes that name a goal are offered, by its telling words and not its plain ones', () => {
  const g = addGoal('Run a half marathon'), one = addQuick('Half-marathons: entry opens in May'), day = writeDaily('2026-11-01', { thoughts: 'That marathon is half booked' });
  addQuick('Run a bath'); addQuick('Half a loaf left');
  expect(day).toBeUndefined();
  expect(mentionsOf(g.id)).toHaveLength(2);
  setTags(one.id, [g.id]);
  expect(mentionsOf(g.id)).toHaveLength(1);
  const again = addQuick('marathon, second half');
  quickNotes.patch(again.id, { not: [g.id] });
  expect(ids(mentionsOf(g.id))).not.toContain(again.id);
});
test('an area with a short name needs the whole word, and its own notes are not offered back', () => {
  const a = areas.add({ name: 'Cat', icon: 'heart', vision: '', order: 1 } as any), b = areas.add({ name: 'Home', icon: 'home', vision: '', order: 2 } as any);
  areaNotes.add({ area: a.id, title: 'Cat food', text: '', pinned: false });
  const other = areaNotes.add({ area: b.id, title: 'Cat flap', text: '', pinned: false }), q = addQuick('The cats need flea drops');
  addQuick('Catalogue came');
  expect(ids(mentionsOf(a.id)).sort()).toEqual([other.id, q.id].sort());
  expect(mentionsOf('page:notes')).toEqual([]);
});
