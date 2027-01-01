import { expect, test } from 'vitest';
// @ts-expect-error Node's types are not installed; the tests run in Node.
import { existsSync, readFileSync } from 'node:fs';
import { GAMES, MEALS, nextAct, scene } from '../src/creature/acts';
import { appetite, cheerFor, COATS, leanOf, POSES, STAGES, stageFor } from '../src/creature/state';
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
test('every coat has a sheet with a cell for each pose and stage', () => {
  for (const c of COATS) {
    const file = new URL(`../src/art/cat/${c.id}.png`, import.meta.url);
    expect(existsSync(file)).toBe(true);
    const png = readFileSync(file);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([POSES.length * 48, STAGES.length * 48]);
  }
});
test('it never does the same thing twice running, and stays in its box while it lives there', () => {
  for (let i = 0; i < 100; i++) {
    expect(nextAct('wash', false, i / 100).id).not.toBe('wash');
    expect(['watch', 'stretch', 'nap', 'yarn']).toContain(nextAct('', true, i / 100).id);
  }
});
test('a meal empties the plate, and hunger comes back during the day', () => {
  for (const m of MEALS) expect([...new Set(scene(m).filter(([p]) => p === 'eat' || p === 'eat2' || p === 'idle').map(s => s[2]))]).toEqual([0, 1, 2]);
  expect(GAMES.every(g => g.prop && g.after.length)).toBe(true);
  const h = 3_600_000;
  expect([appetite(0, 20 * h), appetite(h, 2 * h), appetite(h, 7 * h)]).toEqual(['hungry', 'full', 'peckish']);
});
