import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { addMonths, describeRepeat, isDay, occurrences, weekStart } from '../src/core/dates';
import { reorder, shuffled } from '../src/core/order';
import { normaliseLayout } from '../src/core/settings';
import { reminderFor } from '../src/core/feed';
import { toCsv } from '../src/core/download';
import { allRecords, applyRemote, clearMemory, collection, dirtyRecords, getRec, incomingWins, loadStore, markSent, purge, purgeExpired, remove, restore, saved, trash, wipeDevice, type Rec } from '../src/core/store';
import { makeBackup, parseBackup, restoreBackup } from '../src/core/backup';

beforeEach(wipeDevice);

test('dates', () => {
  expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
  expect(occurrences('2027-01-31', { every: 1, unit: 'month' }, '2027-02-01', '2027-04-30')).toEqual(['2027-02-28', '2027-03-31', '2027-04-30']);
  expect(occurrences('2026-01-02', { every: 4, unit: 'week' }, '2027-01-01', '2027-02-28')).toEqual(['2027-01-01', '2027-01-29', '2027-02-26']);
  expect(occurrences('2024-02-29', { every: 1, unit: 'year' }, '2027-01-01', '2028-12-31')).toEqual(['2027-02-28', '2028-02-29']);
  expect(occurrences('2027-01-01', { every: 1, unit: 'day', until: '2027-01-03' }, '2026-12-01', '2027-02-01')).toHaveLength(3);
  expect(weekStart('2027-01-03')).toBe('2026-12-28');
  expect(isDay('2027-02-30')).toBe(false);
  expect(describeRepeat({ every: 4, unit: 'week' })).toBe('Every 4 weeks');
});

test('reordering touches one record, or renumbers when there is no room', () => {
  const r = (id: string, order: number) => ({ id, data: { order } }) as Rec;
  const list = [r('a', 1), r('b', 2), r('c', 3)];
  expect(reorder(list, 'c', 1)).toEqual([{ id: 'c', data: { order: 1.5 } }]);
  expect(reorder(list, 'a', 2)).toEqual([{ id: 'a', data: { order: 4 } }]);
  expect(reorder([r('a', 1), r('b', 1), r('c', 3)], 'c', 1).map(x => x.id)).toEqual(['a', 'c', 'b']);
  expect(shuffled([1, 2, 3, 4]).sort()).toEqual([1, 2, 3, 4]);
});

test('layout keeps the saved order, adds new pages and drops removed ones', () => {
  const got = normaliseLayout([{ id: 'plan', tabs: ['b', 'gone', 'home'] }], [{ id: 'home', group: 'today' }, { id: 'a', group: 'plan' }, { id: 'b', group: 'plan' }]);
  expect(got.find(g => g.id === 'plan')!.tabs).toEqual(['b', 'home', 'a']);
  expect(got.find(g => g.id === 'today')!.tabs).toEqual([]);
});

test('reminders', () => {
  const bill = { id: '1', title: 'Bill', day: '2027-01-10', remind: [0, 3], mustDo: true };
  expect(reminderFor(bill, '2027-01-06')).toBeNull();
  expect(reminderFor(bill, '2027-01-08')!.stage).toBe('r3');
  expect(reminderFor(bill, '2027-01-10')!.stage).toBe('r0');
  expect(reminderFor(bill, '2027-01-12')!.stage).toBe('late');
  expect(reminderFor({ ...bill, mustDo: false }, '2027-01-12')).toBeNull();
  expect(reminderFor({ ...bill, done: true }, '2027-01-10')).toBeNull();
});

test('deleted things can come back, and go for good after 30 days', () => {
  const c = collection<{ t: string }>('x');
  const a = c.add({ t: 'a' }), b = c.add({ t: 'b' });
  remove(a.id, b.id);
  expect(c.all).toHaveLength(0);
  restore(a.id);
  expect(c.all.map(r => r.data.t)).toEqual(['a']);
  purgeExpired(Date.now() + 29 * 864e5);
  expect(trash.value).toHaveLength(1);
  purgeExpired(Date.now() + 31 * 864e5);
  expect(trash.value).toHaveLength(0);
  expect(getRec(b.id)).toMatchObject({ purged: true, data: {} });
});

test('records survive a reload', async () => {
  const r = collection<{ t: string }>('x').add({ t: 'kept' });
  await saved();
  clearMemory();
  await loadStore();
  expect(getRec(r.id)!.data.t).toBe('kept');
});

test('sync: the later edit wins, and an edit made while sending stays unsent', () => {
  const c = collection<{ t: string }>('x');
  const r = c.add({ t: '1' });
  const sending = dirtyRecords();
  c.patch(r.id, { t: '2' });
  markSent(sending);
  expect(dirtyRecords()).toHaveLength(1);
  markSent(dirtyRecords());
  expect(dirtyRecords()).toHaveLength(0);
  const mine = getRec(r.id)!;
  expect(incomingWins(mine, { ...mine, updatedAt: mine.updatedAt - 1 })).toBe(false);
  expect(incomingWins(mine, { ...mine, updatedAt: mine.updatedAt + 1 })).toBe(true);
  applyRemote([{ ...mine, data: { t: 'theirs' }, updatedAt: mine.updatedAt + 1 }]);
  expect(c.get(r.id)!.data.t).toBe('theirs');
});

test('backup: merge brings things back, replace puts everything as it was', async () => {
  const c = collection<{ t: string }>('x');
  const a = c.add({ t: 'a' }), b = c.add({ t: 'b' });
  const { backup } = await makeBackup();
  const copy = parseBackup(JSON.stringify(backup));
  purge(a.id);
  c.patch(b.id, { t: 'newer' });
  const extra = c.add({ t: 'extra' });
  await restoreBackup(copy, 'merge');
  expect(c.get(a.id)!.data.t).toBe('a');
  expect(c.get(b.id)!.data.t).toBe('newer');
  await restoreBackup(copy, 'replace');
  expect(c.get(b.id)!.data.t).toBe('b');
  expect(getRec(extra.id)!.deletedAt).not.toBeNull();
  expect(() => parseBackup('{"app":"other"}')).toThrow('not a Life Dashboard backup');
  expect(() => parseBackup(JSON.stringify({ ...backup, records: [{ id: 1 }] }))).toThrow('damaged');
  expect(allRecords().length).toBe(3);
});

test('csv cannot run formulas', () => {
  expect(toCsv([['=1+1', 'a "b"', null]])).toBe(`"'=1+1","a ""b""",""`);
});
