import { expect, test } from 'vitest';
// @ts-expect-error Node's types are not installed; the tests run in Node.
import { existsSync, readFileSync } from 'node:fs';
import { GAMES, MEALS, nextAct, scene } from '../src/creature/acts';
import { BETWEEN, FRAMES, MOVES } from '../src/creature/moves';
// @ts-expect-error A drawing script in plain JavaScript.
import { MORE, POSES as DRAWN } from '../tools/cat/draw.mjs';
import { ACTS } from '../src/creature/acts';
import { appetite, cheerFor, COATS, leanOf, POSES, STAGES, stageFor } from '../src/creature/state';
import { relativeIn } from '../src/core/dates';

const at = (level: number, groups: string[] = []) => STAGES[stageFor(level, () => groups)];
test('the creature grows with levels, then takes after the person', () => {
  expect([at(1), at(3), at(4), at(8)]).toEqual(['Kitten', 'Kitten', 'Young cat', 'Cat']);
  expect([at(12, ['body', 'body', 'mind']), at(12, ['mind', 'plan', 'plan']), at(24, ['money', 'home']), at(25)]).toEqual(['Runner', 'Scholar', 'Keeper', 'Lantern']);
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
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([FRAMES.length * 48, STAGES.length * 48]);
  }
});
test('every movement is made of drawings that exist, in the order they are drawn', () => {
  expect(FRAMES).toEqual([...DRAWN, ...MORE]);
  expect(DRAWN).toEqual([...POSES]);
  for (const m of Object.values(MOVES)) for (const [f, ms] of m.show) { expect(FRAMES).toContain(f); expect(ms).toBeGreaterThan(0); }
  for (const f of Object.values(BETWEEN).flat()) expect(FRAMES).toContain(f);
  for (const a of [...ACTS, ...GAMES, ...MEALS]) for (const [p] of typeof a.steps === 'function' ? a.steps() : a.steps) expect(p.startsWith('box:') || p in MOVES).toBe(true);
});
test('it never does the same thing twice running', () => {
  for (let i = 0; i < 100; i++) {
    expect(nextAct('wash', i / 100).id).not.toBe('wash');
  }
});
test('a meal empties the plate, and hunger comes back during the day', () => {
  for (const m of MEALS) expect([...new Set(scene(m).filter(([p]) => p === 'eat' || p === 'eat2' || p === 'idle').map(s => s[2]))]).toEqual([0, 1, 2]);
  expect(GAMES.every(g => g.prop && g.after.length)).toBe(true);
  const h = 3_600_000;
  expect([appetite(0, 20 * h), appetite(h, 2 * h), appetite(h, 7 * h)]).toEqual(['hungry', 'full', 'peckish']);
});
