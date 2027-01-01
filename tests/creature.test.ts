import { expect, test } from 'vitest';
import { cheerFor, leanOf, STAGES, stageFor } from '../src/creature/state';
import { relativeIn } from '../src/core/dates';

const at = (level: number, checkins: number, groups: string[] = []) => STAGES[stageFor(level, checkins, () => groups)];
test('the creature grows with check-ins and levels, then takes after the person', () => {
  expect([at(1, 0), at(1, 3), at(2, 0), at(4, 0), at(8, 0)]).toEqual(['Box', 'Kitten', 'Kitten', 'Young cat', 'Cat']);
  expect([at(12, 0, ['body', 'body', 'mind']), at(12, 0, ['mind', 'plan', 'plan']), at(24, 0, ['money', 'home']), at(25, 0)]).toEqual(['Runner', 'Scholar', 'Keeper', 'Lantern']);
  expect(leanOf([])).toBe('Runner');
});
test('it only comments on things worth a comment', () => {
  expect(cheerFor('todo.done', 0)).toBe('One less thing.');
  expect(cheerFor('finance.import', 0)).toBeNull();
});
test('dates read properly mid-sentence', () => {
  expect(relativeIn('2027-01-01', '2027-01-01')).toBe('today');
  expect(relativeIn('2027-01-13', '2027-01-01')).toBe('13 Jan');
});
