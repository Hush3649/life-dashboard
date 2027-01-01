import { expect, test } from 'vitest';
import { reach } from '../src/tv/arrows';
import { sorted } from '../src/tv/box';

const spot = (left: number, top: number) => ({ left, top, right: left + 10, bottom: top + 10 });
test('an arrow reaches only what lies that way, and prefers what is straight ahead', () => {
  const from = spot(50, 50);
  expect(reach(from, spot(30, 50), [1, 0])).toBeNull();
  expect(reach(from, spot(70, 50), [1, 0])!).toBeLessThan(reach(from, spot(65, 75), [1, 0])!);
  expect(reach(from, spot(50, 20), [0, -1])).not.toBeNull();
});
test('well-known apps lead until others were opened more', () => {
  const list = ['Zoo', 'Silk', 'Netflix'].map(name => ({ id: name, name, picture: '', wide: false }));
  expect(sorted(list, {}).map(a => a.name)).toEqual(['Netflix', 'Silk', 'Zoo']);
  expect(sorted(list, { Zoo: 2 })[0].name).toBe('Zoo');
});
