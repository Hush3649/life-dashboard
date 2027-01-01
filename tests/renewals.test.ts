import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { files } from '../src/core/files';
import { getRec, purge, wipeDevice } from '../src/core/store';
import { attachScan, blankRenewal, leftText, nextEnd, renew, renewalNotices, renewals, stateOf, sweepScans, tipFor, type Renewal } from '../src/pages/renewals/data';

beforeEach(wipeDevice);
const add = (x: Partial<Renewal>) => renewals.add({ ...blankRenewal(x.sort ?? 'mot'), expires: '2027-05-15', ...x });
const titles = (day: string) => renewalNotices(day).map(n => n.title);

test('reminders arrive at each step, and a new key brings back one that was cleared', () => {
  const { id } = add({});
  expect(titles('2027-04-16')).toEqual([]);
  expect(renewalNotices('2027-04-17')[0]).toMatchObject({ key: `${id}:2027-05-15:r28`, title: 'MOT runs out in 28 days', since: '2027-04-17', recordId: id });
  expect(renewalNotices('2027-05-08')[0].key).toBe(`${id}:2027-05-15:r7`);
  expect(titles('2027-05-15')).toEqual(['MOT runs out today']);
  expect(titles('2027-05-17')).toEqual(['MOT ran out 2 days ago']);
});
test('a passport is raised nine months ahead, and says what Europe needs', () => {
  add({ sort: 'passport', expires: '2027-10-01' });
  expect(titles('2027-01-04')).toEqual(['Passport runs out in 270 days']);
  expect(tipFor({ sort: 'passport', expires: '2027-10-01' })).toContain('1 July 2027');
});
test('in hand is quiet until the day has passed, then speaks up', () => {
  const r = add({ settled: '2027-05-15' });
  expect(titles('2027-05-10')).toEqual([]);
  expect(stateOf(r, '2027-05-10')).toMatchObject({ stage: 'fine', inHand: true });
  expect(titles('2027-05-16')).toEqual(['MOT ran out yesterday']);
  expect(stateOf(r, '2027-05-16').stage).toBe('over');
});
test('no reminders means none, even once it has run out', () => {
  add({ leads: [] });
  expect(titles('2027-06-01')).toEqual([]);
});
test('the guess at the new date', () => {
  const mot = (d: string) => nextEnd({ sort: 'mot', expires: '2027-05-15' }, d);
  expect([mot('2027-04-15'), mot('2027-04-16'), mot('2027-05-15'), mot('2027-05-20')]).toEqual(['2028-04-14', '2028-05-15', '2028-05-15', '2028-05-19']);
  expect(nextEnd({ sort: 'car-insurance', expires: '2027-05-15' }, '2027-04-01')).toBe('2028-05-15');
  expect(nextEnd({ sort: 'passport', expires: '2027-05-15' }, '2027-01-02')).toBe('2037-01-01');
});
test('renewing clears what was in hand, and can be undone', () => {
  const { id, data } = add({ settled: '2027-05-15' });
  const undo = renew(id, '2028-05-15', '2027-05-01');
  expect(renewals.get(id)!.data).toMatchObject({ expires: '2028-05-15', settled: null, renewedOn: '2027-05-01' });
  undo();
  expect(renewals.get(id)!.data).toEqual(data);
});
test('time left in words', () => {
  expect([-3, -1, 0, 1, 45, 200, 3000].map(leftText)).toEqual(['Ran out 3 days ago', 'Ran out yesterday', 'Runs out today', 'Runs out tomorrow', '45 days left', '6 months left', '8 years left']);
});
test('a scan goes for good only when its renewal does', async () => {
  const { id } = add({});
  const scan = await attachScan(id, new File(['x'], 'mot.pdf', { type: 'application/pdf' }));
  renewals.remove(id);
  sweepScans();
  expect(files.get(scan.id)).toBeTruthy();
  purge(id);
  sweepScans();
  expect(getRec(scan.id)!.purged).toBe(true);
});
test('a warranty reminds before it ends and is quiet after', () => {
  add({ sort: 'warranty' });
  expect(titles('2027-05-08')).toEqual(['Warranty runs out in 7 days']);
  expect(titles('2027-05-16')).toEqual([]);
});
