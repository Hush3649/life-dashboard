/** What the cat does with its time: short scenes made of poses. Creature.tsx plays them. */
import type { Doing } from './moves';

/** `frame` picks the column of the prop's picture: full, half eaten, gone. */
export type Step = [pose: Doing | Boxed, ms: number, frame?: number];
/** The same poses, seen from inside the box. */
export type Boxed = `box:${Doing}`;
/** Rows of art/cat-props.png. */
export const PROPS = ['biscuits', 'tuna', 'chicken', 'treat', 'yarn', 'mouse', 'feather'] as const;
export type Prop = (typeof PROPS)[number] | 'moth' | 'laser' | 'zzz' | 'box';
export interface Act { id: string; weight: number; prop?: Prop; steps: () => Step[] }

const loop = (times: number, ...steps: Step[]): Step[] => Array.from({ length: times }, () => steps).flat();

/** Hidden, a peek or two, a shuffle, then too quiet. Creature.tsx hops it in before and out after. */
export const hiding = (peeks = 1 + Math.floor(Math.random() * 3)): Step[] => [
  ['box:sleep', 900],
  ...loop(peeks, ['box:crouch', 500], ['box:crouch2', 260], ['box:loaf', 900], ['box:sleep', 700]),
  ...loop(3, ['box:walk', 160], ['box:walk2', 160]), ['box:sleep', 1500],
];

/** Each pose moves by itself (moves.ts), so an act only says what comes after what, and for how long. */
export const ACTS: Act[] = [
  { id: 'watch', weight: 3, steps: () => [['idle', 4200], ['look', 2250], ['idle2', 1200], ['idle', 2600]] },
  { id: 'wash', weight: 3, steps: () => [['wash', 2400], ['wash2', 2300], ['wash', 1700], ['wash2', 1900], ['happy', 900]] },
  { id: 'scratch', weight: 1, steps: () => [['idle', 600], ['scratch', 1700], ['idle', 300], ['scratch', 900], ['idle2', 900]] },
  { id: 'stretch', weight: 2, steps: () => [['yawn', 1400], ['stretch', 3200], ['stand', 900]] },
  { id: 'loaf', weight: 2, steps: () => [['loaf', 9000], ['loaf2', 2400], ['loaf', 3000]] },
  { id: 'knead', weight: 2, steps: () => [['knead', 5300], ['loaf2', 3500], ['loaf', 2600]] },
  { id: 'nap', weight: 2, prop: 'zzz', steps: () => [['yawn', 1400], ['knead', 2000], ['loaf2', 1400], ['sleep', 15000], ['yawn', 1400], ['stretch', 3200]] },
  { id: 'flop', weight: 1, prop: 'zzz', steps: () => [['loaf2', 900], ['flop', 11000], ['roll', 1500], ['loaf', 1200], ['stretch', 3200]] },
  { id: 'roll', weight: 2, steps: () => [['loaf', 500], ['roll', 4200], ['flop', 2600], ['happy', 900]] },
  { id: 'yarn', weight: 2, prop: 'yarn', steps: () => [['look', 900], ['bat', 2000], ['crouch', 900], ['leap', 420], ['bat2', 1900], ['happy', 900]] },
  { id: 'box', weight: 2, prop: 'box', steps: () => hiding() },
  { id: 'hunt', weight: 2, prop: 'moth', steps: () => [['look', 1600], ['crouch', 1500], ['leap', 420], ['bat', 900], ['look', 900], ['crouch', 1100], ['leap', 420], ['idle', 900], ['wash', 900]] },
];
/** Things the person can ask for from its menu. `chase` is how many dashes come first. */
export interface Ask { id: string; label: string; prop?: Prop; chase?: number; steps: Step[]; /** What it says at the end, one of them. */ after: string[] }
const meal = (bites: number): Step[] => [['look', 600, 0], ['eat', 300 * bites, 0], ['eat2', 220 * bites, 0], ['eat', 300 * bites, 1], ['eat2', 220 * bites, 1], ['idle', 700, 2]];
const lick: Step[] = [['wash', 1500], ['wash2', 1500], ['happy', 1100]];
export const MEALS: Ask[] = [
  { id: 'biscuits', label: 'Biscuits', prop: 'biscuits', steps: meal(6), after: ['Crunchy. Thank you.', 'The good biscuits.'] },
  { id: 'tuna', label: 'Tuna', prop: 'tuna', steps: meal(7), after: ['Tuna is a love language.', 'I saved you the bones.'] },
  { id: 'chicken', label: 'Chicken', prop: 'chicken', steps: meal(7), after: ['Chicken. You spoil me.', 'Best bit of the day.'] },
  { id: 'treat', label: 'A little treat', prop: 'treat', steps: meal(2), after: ['Just the one?', 'Gone. What treat?'] },
];
export const GAMES: Ask[] = [
  { id: 'box', label: 'Hide in the box', prop: 'box', steps: hiding(3), after: ['You never saw me coming.', 'Best box in the house.'] },
  { id: 'yarn', label: 'Ball of yarn', prop: 'yarn', steps: [['look', 600], ['bat', 2200], ['bat2', 1500], ['crouch', 800], ['leap', 420], ['bat', 1800], ['roll', 1500], ['happy', 900]], after: ['I had it under control.', 'The yarn started it.'] },
  { id: 'feather', label: 'Feather on a string', prop: 'feather', steps: [['look', 600], ...loop(3, ['bat', 1000], ['crouch', 620], ['leap', 420], ['look', 500]), ['happy', 900]], after: ['Nearly had it.', 'Again, again.'] },
  { id: 'laser', label: 'Laser dot', prop: 'laser', chase: 4, steps: [['crouch', 1300], ['leap', 420], ['bat2', 760], ['look', 900]], after: ['Where did it go?', 'I will catch it one day.'] },
  { id: 'mouse', label: 'Toy mouse', prop: 'mouse', steps: [['look', 500], ['crouch', 1900], ['leap', 420], ['bat2', 1900], ['roll', 3000], ['happy', 900]], after: ['Caught it. You are welcome.', 'A fine hunt.'] },
];
export const STROKE: Ask = { id: 'stroke', label: 'Stroke', steps: [['happy', 1600], ['knead', 2000], ['roll', 3200], ['flop', 1800], ['happy', 1200]], after: ['Purr.', 'A bit to the left. Perfect.'] };
/** Everything that happens for an ask. A meal ends with a wash. */
export const scene = (a: Ask): Step[] => (MEALS.includes(a) ? [...a.steps, ...lick] : a.steps);
/** The same with movement turned down: one still picture, then thanks. */
export const stillScene = (a: Ask): Step[] => [[a.prop === 'box' ? 'box:idle' : MEALS.includes(a) ? 'eat' : a === STROKE ? 'happy' : 'bat', 3000, 0], ['happy', 1500, 2]];

/** Another act, never the one just done. */
export const nextAct = (last: string, pick = Math.random()): Act => {
  const from = ACTS.filter(a => a.id !== last);
  let n = pick * from.reduce((t, a) => t + a.weight, 0);
  return from.find(a => (n -= a.weight) < 0) ?? from[from.length - 1];
};
/** What it does when movement is turned down: it changes pose now and then, and stays put. */
export const CALM: Step[] = [['idle', 25000], ['loaf', 40000], ['sleep', 60000], ['loaf', 20000]];
