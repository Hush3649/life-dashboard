import 'fake-indexeddb/auto';
import { beforeEach, expect, test, vi } from 'vitest';
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
import { allPages, definePage, everyPage, groupName, register } from '../src/core/registry';
import { currentLayout, currentPins, fullLayout, moveTab, normaliseLayout, setSetting, setting } from '../src/core/settings';
import { archive, archived, collection, getRec, purgeExpired, put, remove, restore, trash, unarchive, removeArchived, wipeDevice } from '../src/core/store';

for (const [id, group] of [['home', 'today'], ['todo', 'today'], ['goals', 'grow'], ['bucket', 'grow'], ['finance', 'money'], ['preferences', 'system']] as const) register(definePage({ id, title: id, icon: 'x', group, component: () => null }));
beforeEach(wipeDevice);
const tabs = (id: string) => currentLayout().find(g => g.id === id)?.tabs;

test('an archived record is out of sight, out of recently deleted, and comes back whole', () => {
  const c = collection<{ text: string }>('todo');
  c.add({ text: 'a' }, 'a'); c.add({ text: 'b' }, 'b'); c.add({ text: 'c' }, 'c');
  archive('a', ['b']);
  expect([c.all.map(r => r.id), trash.value.length, archived.value.length, c.get('a')]).toEqual([['c'], 0, 2, undefined]);
  purgeExpired(Date.now() + 400 * 864e5);
  expect(archived.value.length).toBe(2);
  unarchive('a');
  expect([c.all.length, getRec('a')!.data, getRec('b')!.data]).toEqual([3, { text: 'a' }, { text: 'b' }]);
});
test('deleting after archiving goes to recently deleted', () => {
  put('todo', 'a', { text: 'a' });
  archive('a'); restore('a'); remove('a');
  expect([trash.value.length, archived.value.length]).toEqual([1, 0]);
  restore('a'); archive('a'); removeArchived('a');
  expect([trash.value.length, archived.value.length]).toEqual([1, 0]);
});
test('sections keep the saved order, take own ones in, and lose removed ones', () => {
  const pages = [{ id: 'home', group: 'today' }, { id: 'f', group: 'money' }, { id: 's', group: 'system' }];
  const got = normaliseLayout([{ id: 'own-1', tabs: ['rec:x', 'gone'] }, { id: 'today', tabs: ['home'] }], pages, [{ id: 'own-1', name: 'Work' }], ['money', 'mind']);
  expect(got.map(g => g.id)).toEqual(['own-1', 'today', 'grow', 'body', 'home', 'system']);
  expect(got[0].tabs).toEqual(['rec:x', 'f']);
  expect(got.at(-1)!.tabs).toEqual(['s']);
});
test('an archived page goes quiet and keeps its place', () => {
  setSetting('pagesArchived', ['goals', 'todo', 'preferences']);
  expect([allPages().map(p => p.id).sort(), everyPage().length, tabs('grow')]).toEqual([['bucket', 'finance', 'home', 'preferences'], 6, ['bucket']]);
  expect(currentPins()).toEqual(['home']);
  moveTab('bucket', 'money', 0);
  setSetting('pagesArchived', []);
  expect([tabs('grow'), tabs('money')]).toEqual([['goals'], ['bucket', 'finance']]);
});
test('sections can be added, archived and removed, and each can be undone', async () => {
  const s = await import('../src/shell/sections');
  const id = s.addSection(' Work ');
  expect([groupName(id), fullLayout().at(-2)!.id]).toEqual(['Work', id]);
  moveTab('finance', id, 0);
  s.moveSection(id, 0);
  expect(fullLayout()[0]).toEqual({ id, tabs: ['finance'] });
  s.archiveSection(id);
  expect([allPages().some(p => p.id === 'finance'), tabs(id)]).toEqual([false, undefined]);
  s.pageBack('finance');
  expect([allPages().some(p => p.id === 'finance'), tabs('today')!.includes('finance')]).toEqual([true, true]);
  s.sectionBack(id);
  s.removeSection('today');
  expect([currentLayout().some(g => g.id === 'today'), setting('sectionsOff'), tabs(id)]).toEqual([false, ['today'], ['home', 'todo', 'finance']]);
  s.archiveSection(id);
  expect(tabs('grow')).toContain('home');
});
test('what belongs to a goal goes along with it', async () => {
  const { alongWith } = await import('../src/archive/menu');
  put('goal', 'g', {}); put('milestone', 'm', { goal: 'g' }); put('todo', 't', { at: 'm' }); put('reminder', 'r', { on: 't' }); put('todo', 'x', {}); put('fin-goal-entry', 'f', { goal: 'g' });
  expect(alongWith('g').sort()).toEqual(['m', 'r', 't']);
});
