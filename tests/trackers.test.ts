import { expect, test } from 'vitest';
import { readValue, say, type Tracker } from '../src/pages/trackers/data';

const t = (d: Partial<Tracker>): Tracker => ({ name: 'X', icon: '', kind: 'number', unit: '', top: 5, adds: false, aim: null, home: true, ask: false, order: 1, ...d });
test('what was typed becomes a value, or nothing', () => {
  expect(readValue(t({}), '3.5')?.value).toBe(3.5);
  expect(readValue(t({}), '1,200 steps')?.value).toBe(1200);
  expect(readValue(t({}), '0')?.value).toBe(0);
  expect(readValue(t({}), 'lots')).toBeNull();
  expect(readValue(t({}), '')).toBeNull();
  expect(readValue(t({ kind: 'score' }), '4')?.value).toBe(4);
  expect(readValue(t({ kind: 'score' }), '6')).toBeNull();
  expect(readValue(t({ kind: 'money' }), '£4.50')?.value).toBe(450);
  expect(readValue(t({ kind: 'yesno' }), 'Yes')?.value).toBe(1);
  expect(readValue(t({ kind: 'yesno' }), 'no')?.value).toBe(0);
  expect(readValue(t({ kind: 'yesno' }), 'maybe')).toBeNull();
  expect(readValue(t({ kind: 'words' }), ' a robin ')).toEqual({ value: null, text: 'a robin' });
});
test('how a value reads', () => {
  expect(say(t({ unit: 'cups' }), 2)).toBe('2 cups');
  expect(say(t({ kind: 'score' }), 4)).toBe('4 of 5');
  expect(say(t({ kind: 'money' }), 450)).toBe('£4.50');
});
