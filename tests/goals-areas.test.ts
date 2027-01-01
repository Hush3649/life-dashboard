import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { addDays, today } from '../src/core/dates';
import { daysLeft, timeGone } from '../src/core/DaysLeft';
import { getRec, purge, put, remove, restore, wipeDevice } from '../src/core/store';
import { addGoal, addMilestone, addQuest, completeQuest, deck, goals, levelFor, milestones, moveWithin, newStep, openGoals, progress, quests, setGoalDone, setMilestoneDone, setStep, skipQuest, sweepGoals, totalXp, weeklyXp } from '../src/pages/goals/data';
import { alike, blankItem, bucket, importWarnings, readDate, readImport } from '../src/pages/bucket/data';
import { lastBadge, nextBadge, streak } from '../src/pages/not-todo/data';
import { addArea, areaToAsk, rate, sweepAreas } from '../src/pages/areas/data';

beforeEach(async () => { today.value = '2027-01-06'; await wipeDevice(); });

test('every level takes more XP than the one before', () => {
  expect(levelFor(0)).toEqual({ level: 1, into: 0, need: 200 });
  expect(levelFor(199).level).toBe(1);
  expect(levelFor(200)).toEqual({ level: 2, into: 0, need: 300 });
  expect(levelFor(500).level).toBe(3);
});

test('side quests pay 50 once, and repeat when they should', () => {
  const once = addQuest('once').id, day = addQuest('day', 'day').id, week = addQuest('week', 'week').id;
  for (const id of [once, day, week]) { completeQuest(id); completeQuest(id); }
  expect(totalXp()).toBe(150);
  expect(deck(today.value)).toHaveLength(0);
  expect(deck('2027-01-07').map(q => q.id)).toEqual([day]);
  expect(deck('2027-01-11').map(q => q.id)).toEqual([day, week]); // the next Monday
  const s = addQuest('skip me').id;
  skipQuest(s);
  expect(deck(today.value)).toHaveLength(0);
  expect(deck('2027-01-07').map(q => q.id)).toContain(s);
  expect(quests.get(s)!.data.doneDay).toBeNull();
  expect(weeklyXp(today.value).at(-1)).toEqual({ week: '2027-01-04', points: 150 });
});

test('a goal pays 100, gives it back when reopened, and keeps it when deleted', () => {
  const g = addGoal('Run a marathon').id;
  setGoalDone(g, true);
  setGoalDone(g, true);
  expect(totalXp()).toBe(100);
  setGoalDone(g, false);
  expect(totalXp()).toBe(0);
  setGoalDone(g, true);
  remove(g);
  expect(totalXp()).toBe(100);
});

test('progress follows milestones and their steps', () => {
  const g = addGoal('Qualify').id;
  const a = addMilestone(g, 'Enrol').id, b = addMilestone(g, 'Study').id;
  const s1 = newStep('one'), s2 = newStep('two');
  milestones.patch(b, { steps: [s1, s2] });
  setMilestoneDone(a, true);
  setStep(b, s1.id, true);
  expect(progress(goals.get(g)!)).toBe(0.75);
  setStep(b, s2.id, true);
  expect(milestones.get(b)!.data.done).toBe(true);
  setStep(b, s2.id, false);
  expect(milestones.get(b)!.data.done).toBe(false);
  remove(g);
  sweepGoals();
  restore(g);
  expect(progress(goals.get(g)!)).toBe(0.75);
  purge(g);
  sweepGoals();
  expect(getRec(a)!.purged).toBe(true);
});

test('dragging inside one area leaves other goals in place', () => {
  const [a, x, b] = ['a', 'x', 'b'].map(t => addGoal(t));
  moveWithin(openGoals(), [a, b], b.id, 0);
  expect(openGoals().map(g => g.data.title)).toEqual(['b', 'a', 'x']);
  void x;
});

test('streaks', () => {
  expect(streak('2027-01-01', [], '2027-01-06')).toEqual({ days: 5, best: 5, since: '2027-01-01' });
  expect(streak('2026-12-01', ['2026-12-21', '2027-01-06'], '2027-01-06')).toEqual({ days: 0, best: 20, since: '2027-01-06' });
  expect(streak('2026-12-01', ['2027-01-06', '2026-12-03'], '2027-01-08')).toEqual({ days: 2, best: 34, since: '2027-01-06' });
  expect(streak('2027-01-06', ['2026-01-01'], '2027-01-06').days).toBe(0);
  expect([nextBadge(0), nextBadge(7), nextBadge(365), lastBadge(6), lastBadge(800)]).toEqual([1, 14, 730, 3, 730]);
});

test('days left', () => {
  const at = new Date(2027, 0, 6, 15, 30).getTime(), left = (to: string) => { const { n, words } = daysLeft(to, '2027-01-06', at); return `${n} ${words}`; };
  expect(['2027-05-01', '2027-01-07', '2027-01-06', '2027-01-05', '2026-12-06'].map(left)).toEqual(['115 days to go', '1 day to go', '8 hours left', '1 day over', '31 days over']);
  expect(daysLeft('2027-01-06', '2027-01-06', new Date(2027, 0, 6, 23, 59).getTime())).toMatchObject({ n: 1, words: 'minute left' });
  expect([timeGone('2027-01-01', '2027-01-11', '2027-01-06'), timeGone('2027-01-06', '2027-01-06', '2027-01-06'), timeGone('2027-02-01', '2027-03-01', '2027-01-06')]).toEqual([0.5, 1, 0]);
});

test('duplicates', () => {
  expect(alike('Visit Japan', 'Go to Japan!')).toBe(true);
  expect(alike('See the Northern Lights', 'northern lights')).toBe(true);
  expect(alike('Café in Paris', 'cafe Paris')).toBe(true);
  expect(alike('Run a marathon', 'Run a half marathon')).toBe(false);
  expect(alike('Learn French', 'Learn Spanish')).toBe(false);
});

test('bucket import: plain lines, tables and warnings', () => {
  expect(readImport('- Learn to surf\n2. See Petra, Jordan\n\n[ ] Fly a plane').map(r => r.title)).toEqual(['Learn to surf', 'See Petra, Jordan', 'Fly a plane']);
  const rows = readImport('\uFEFFTitle,Category,Target date,Priority,Place,Notes,Status\r\n"Eat, pray, ""love""",Travel,01/06/2028,High,Bali,"two\nlines",in progress\r\n,empty,,,,,\r\nSkydive,,2029,,,,done');
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({ title: 'Eat, pray, "love"', category: 'Travel', target: '2028-06-01', priority: 'high', place: 'Bali', notes: 'two\nlines', stage: 'motion' });
  expect(rows[1]).toMatchObject({ target: '2029-12-31', stage: 'achieved', achievedOn: '2027-01-06' });
  expect(readDate('31/02/2027')).toBeNull();
  bucket.add(blankItem('Visit Petra'));
  expect(importWarnings(readImport('See Petra\nSwim\nswim!')).map(Boolean)).toEqual([true, false, true]);
});

test('areas: asks weekly, and sweeps files only once the area is gone for good', () => {
  const a = addArea('Career').id;
  expect(areaToAsk(today.value)?.id).toBe(a);
  rate(a, 4);
  expect(areaToAsk(addDays(today.value, 6))).toBeUndefined();
  expect(areaToAsk(addDays(today.value, 7))?.id).toBe(a);
  put('file', 'f1', { name: 'cv.pdf' });
  put('area-file', 'area-file:f1', { area: a, file: 'f1' });
  remove(a);
  sweepAreas();
  expect(getRec('f1')!.purged).toBeFalsy();
  purge(a);
  sweepAreas();
  expect(getRec('f1')!.purged).toBe(true);
});
