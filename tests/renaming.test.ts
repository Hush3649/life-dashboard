import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { today } from '../src/core/dates';
import { named, setName } from '../src/core/names';
import { allPages, definePage, firstName, getPage, groupName, register } from '../src/core/registry';
import { wipeDevice } from '../src/core/store';
import { addBookmark, allTags, bookmarks, changeTag } from '../src/pages/bookmarks/data';
import { blankItem, bucket, categories as bucketCategories, changeCategory } from '../src/pages/bucket/data';
import { accounts, addTx, cat, categories, debtLeft, debts, entries, payDebt, debtPayments, removeDebtPayment, renameShop, setBudget, setCategory, shopKey, txs } from '../src/pages/finance/data';
import { devices, keepsOnline, labelOf, patchDevice, renameRoom, routines, savedDevices, setLink, switchesOf, takeDevices, takeRoutines } from '../src/pages/house/data';

beforeEach(async () => { await wipeDevice(); today.value = '2027-01-01'; });

test('pages and sections take a new name and can have the first one back', () => {
  for (const [id, title] of [['aa', 'Apples'], ['bb', 'Bananas']]) register(definePage({ id, title, icon: 'x', group: 'mind', component: () => null }));
  setName('page:aa', '  Zebras ', 'Apples');
  setName('group:mind', 'Brain', firstName('group:mind'));
  expect([getPage('aa')!.title, groupName('mind'), firstName('page:aa')]).toEqual(['Zebras', 'Brain', 'Apples']);
  expect(allPages().map(p => p.id)).toEqual(['aa', 'bb']);
  setName('page:aa', 'Apples', 'Apples');
  setName('group:mind', '', firstName('group:mind'));
  expect([getPage('aa')!.title, groupName('mind'), named('page:aa')]).toEqual(['Apples', 'Notes and ideas', undefined]);
});

test('a shop can be renamed without fixing its category', () => {
  accounts.add({ name: 'Monzo', balance: 0, balanceDay: '2026-12-01', type: 'everyday' }, 'a');
  const from = (name: string, bankCategory: string, day: string) => txs.add({ day, time: '', name, text: '', amount: -500, account: 'a', bankCategory, category: null, notes: '', source: 'bank', batch: null });
  const x = from('ZX CORNER 3297', 'eating_out', '2026-12-03');
  from('ZX CORNER 4410', 'groceries', '2026-12-04');
  renameShop(shopKey('ZX CORNER 3297'), 'Corner shop');
  expect(entries.value.map(e => [e.shown, e.name, e.cat])).toEqual([['Corner shop', 'ZX CORNER 4410', 'groceries'], ['Corner shop', 'ZX CORNER 3297', 'eating_out']]);
  setCategory(x, 'shopping', true);
  expect(entries.value.map(e => [e.shown, e.cat])).toEqual([['Corner shop', 'shopping'], ['Corner shop', 'shopping']]);
  renameShop(shopKey('ZX CORNER 3297'), '');
  expect(entries.value.map(e => [e.shown, e.cat])).toEqual([['ZX CORNER 4410', 'shopping'], ['ZX CORNER 3297', 'shopping']]);
});
test('built-in categories take a new name, and keep it when a limit changes', () => {
  addTx({ name: 'Tesco', amount: -100, category: 'groceries', account: '' });
  setBudget({ ...cat('groceries'), name: 'Food shop' }, null);
  setBudget(cat('groceries'), 20000);
  expect(cat('groceries')).toMatchObject({ name: 'Food shop', budget: 20000, own: false });
  expect(entries.value[0].cat).toBe('groceries');
  categories.remove('category:groceries');
  expect(cat('groceries').name).toBe('Groceries');
});
test('deleting a debt payment makes what it settled due again', () => {
  const d = debts.add({ name: 'Card', balance: 10000, balanceDay: '2026-12-01', apr: 0, minimum: 2000, due: '2026-12-28', paidTo: '2026-11-28' });
  payDebt(d, 2000, '2026-12-27', '2026-12-28');
  expect([debtLeft(debts.get(d.id)!), debts.get(d.id)!.data.paidTo]).toEqual([8000, '2026-12-28']);
  const back = removeDebtPayment(debtPayments.all[0].id);
  expect([debtLeft(debts.get(d.id)!), debts.get(d.id)!.data.paidTo]).toEqual([10000, '2026-11-28']);
  back();
  expect([debtLeft(debts.get(d.id)!), debts.get(d.id)!.data.paidTo]).toEqual([8000, '2026-12-28']);
});

test('tags and bucket list categories are renamed on everything that has them', () => {
  const a = addBookmark('https://a.example', { tags: ['Cook', 'later'] }), b = addBookmark('https://b.example', { tags: ['recipes', 'Cook'] });
  const { to, undo } = changeTag('Cook', 'Recipes');
  expect([to, bookmarks.get(a.id)!.data.tags, bookmarks.get(b.id)!.data.tags]).toEqual(['recipes', ['recipes', 'later'], ['recipes']]);
  undo();
  expect(bookmarks.get(b.id)!.data.tags).toEqual(['recipes', 'Cook']);
  changeTag('Cook', '');
  expect(allTags().map(([t]) => t).sort()).toEqual(['later', 'recipes']);
  bucket.add({ ...blankItem('Surf'), category: 'Trips' });
  changeCategory('Trips', 'Travel')();
  expect(bucketCategories()).toEqual(['Trips']);
});

test('names given to devices, sockets, rooms and routines outlive a refresh, and the Wi-Fi warning', () => {
  const found = [{ id: 'd1', name: 'Router plug', room: 'Hall', home: '', category: 'cz', type: '' }, { id: 'd2', name: 'Strip', room: 'Hall', home: '', category: 'pc', type: '' }];
  setLink({ tuya: true });
  takeDevices(found);
  savedDevices.patch('house:d1', { controls: [{ code: 'switch_1', name: 'switch_1', type: 'bool', write: true }] });
  savedDevices.patch('house:d2', { controls: ['switch_1', 'switch_2'].map((code, i) => ({ code, name: i ? 'Hub' : code, type: 'bool' as const, write: true })) });
  patchDevice('d1', { called: 'Magic box' });
  patchDevice('d2', { labels: { switch_1: 'TV', switch_2: 'Shelf' } });
  renameRoom({ room: 'Hall', home: '' }, 'Entrance');
  takeDevices(found.map(f => ({ ...f, type: 'changed' })));
  const [one, two] = devices();
  expect([one.name, one.room, one.first, two.room]).toEqual(['Magic box', 'Entrance', 'Router plug', 'Entrance']);
  expect(switchesOf(two).map(labelOf)).toEqual(['TV', 'Shelf']);
  expect([keepsOnline(one, switchesOf(one)[0]), ...switchesOf(two).map(c => keepsOnline(two, c))]).toEqual([true, false, true]);
  takeRoutines([{ id: 'r', name: 'night' }]);
  routines.patch('routine:r', { called: 'Bedtime' });
  takeRoutines([{ id: 'r', name: 'night 2' }]);
  expect(routines.all[0].data).toMatchObject({ name: 'night 2', called: 'Bedtime' });
});
