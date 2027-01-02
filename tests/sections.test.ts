import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { keepAway, orderParts } from '../src/core/arranging';
import { today } from '../src/core/dates';
import { wipeDevice } from '../src/core/store';
import { asPart, fromPart, mergeSpots, spans } from '../src/pages/home/layout';
import { accounts, addTx, dismiss, setCategory, txs } from '../src/pages/finance/data';
import { unsorted } from '../src/pages/finance/sums';

beforeEach(async () => { await wipeDevice(); today.value = '2027-01-01'; });

test('a saved order is kept, and a new section goes after the one it follows', () => {
  expect(orderParts(['a', 'b', 'c'])).toEqual(['a', 'b', 'c']);
  expect(orderParts(['a', 'new', 'b', 'c'], ['c', 'a', 'b', 'gone', 'a'])).toEqual(['c', 'a', 'new', 'b']);
  expect(orderParts(['first', 'a'], ['a'])).toEqual(['first', 'a']);
});
test('a section with nothing in it today keeps its place', () => {
  expect(keepAway(['b', 'a'], ['a', 'empty', 'b'])).toEqual(['b', 'a', 'empty']);
  expect(keepAway(['a', 'b'], ['empty', 'a', 'b'])).toEqual(['empty', 'a', 'b']);
});
test('moving cards in one section of Home leaves the others alone', () => {
  const all = ['m1', 't1', 'm2', 't2'].map(id => ({ id }));
  expect(mergeSpots(all, [{ id: 't2' }, { id: 't1' }]).map(s => s.id)).toEqual(['m1', 't2', 'm2', 't1']);
  expect(mergeSpots(all, [{ id: 'm2' }, { id: 'm1' }, { id: 'new' }]).map(s => s.id)).toEqual(['m2', 't1', 'm1', 'new', 't2']);
  expect(mergeSpots(all, [{ id: 'x' }]).map(s => s.id)).toEqual(['m1', 't1', 'm2', 't2', 'x']);
});
test('sections and the one board each keep their own sizes', () => {
  const board = { id: 'a', size: 3, tall: 400, at: { 4: 1 }, view: 'list' };
  const seen = asPart(board);
  expect(seen).toEqual({ id: 'a', view: 'list' });
  const saved = fromPart({ ...seen, size: 2 }, board);
  expect(saved).toEqual({ ...board, inPart: { size: 2 } });
  expect(asPart(saved)).toMatchObject({ size: 2 });
  expect(asPart(saved).tall).toBeUndefined();
  expect(fromPart({ ...asPart(saved), size: undefined }, saved)).toEqual(board);
});
test('small sections share a row, and a wide one has its own', () => {
  const s = (need: number, widest = 1) => ({ need, widest });
  expect(spans([s(7, 2), s(5), s(3), s(1), s(2), s(3)], 4)).toEqual([4, 4, 3, 1, 2, 2]);
  expect(spans([s(1), s(2, 2)], 2)).toEqual([1, 2]);
  expect(spans([s(3), s(1)], 1)).toEqual([1, 1]);
});
test('asks about unsorted spending once for each shop, biggest first', () => {
  const account = accounts.add({ name: 'Main', type: 'everyday', balance: 0, balanceDay: '2027-01-01' }).id;
  for (const amount of [-60000, -50000]) addTx({ name: 'Pat Example', amount, account });
  addTx({ name: 'Zed Trading', amount: -9000, account });
  addTx({ name: 'Tiny Thing', amount: -500, account });
  addTx({ name: 'Money Back Ltd', amount: 9000, account, category: 'general' });
  expect(unsorted().map(u => [u.name, u.n, u.sum])).toEqual([['Pat Example', 2, 110000], ['Zed Trading', 1, 9000]]);
  setCategory(txs.get(unsorted()[0].tx)!, 'savings', true);
  expect(unsorted().map(u => u.name)).toEqual(['Zed Trading']);
  dismiss(`sort:${unsorted()[0].key}`);
  expect(unsorted()).toEqual([]);
});
