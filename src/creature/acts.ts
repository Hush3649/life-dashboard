/** What the cat does with its time: short scenes made of poses. Creature.tsx plays them. */
import type { Pose } from './state';

/** `frame` picks the column of the prop's picture: full, half eaten, gone. */
export type Step = [pose: Pose | Boxed, ms: number, frame?: number];
/** The same poses, seen from inside the box. */
export type Boxed = `box:${Pose}`;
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

const ACTS: Act[] = [
  { id: 'watch', weight: 3, steps: () => [['idle', 1400], ['idle2', 1200], ['blink', 180], ['look', 1600], ['idle', 900], ['blink', 180], ['idle2', 1400]] },
  { id: 'wash', weight: 3, steps: () => [...loop(7, ['wash', 320], ['wash2', 320]), ['idle', 700], ...loop(4, ['wash', 320], ['wash2', 320]), ['happy', 900]] },
  { id: 'stretch', weight: 2, steps: () => [['yawn', 1100], ['stretch', 1900], ['idle', 800]] },
  { id: 'loaf', weight: 2, steps: () => [...loop(3, ['loaf', 3200], ['loaf2', 260]), ['loaf2', 2400], ['loaf', 1500]] },
  { id: 'nap', weight: 2, prop: 'zzz', steps: () => [['yawn', 1000], ['loaf2', 1200], ['sleep', 15000], ['yawn', 900], ['stretch', 1700]] },
  { id: 'roll', weight: 2, steps: () => [['stretch', 700], ...loop(8, ['roll', 380], ['roll2', 380]), ['happy', 900]] },
  { id: 'yarn', weight: 2, prop: 'yarn', steps: () => [['look', 900], ...loop(4, ['bat2', 380], ['bat', 620]), ['crouch', 500], ...loop(3, ['bat2', 380], ['bat', 620]), ['happy', 900]] },
  { id: 'box', weight: 2, prop: 'box', steps: () => hiding() },
  { id: 'hunt', weight: 2, prop: 'moth', steps: () => [['look', 1000], ...loop(5, ['crouch', 260], ['crouch2', 260]), ['leap', 420], ['bat', 300], ['bat2', 300], ['look', 900], ...loop(3, ['crouch', 260], ['crouch2', 260]), ['leap', 420], ['idle', 900], ['wash', 400], ['wash2', 400]] },
];
/** Things the person can ask for from its menu. `chase` is how many dashes come first. */
export interface Ask { id: string; label: string; prop?: Prop; chase?: number; steps: Step[]; after: string[] }
const meal = (bites: number): Step[] => [['look', 600, 0], ...loop(bites, ['eat', 260, 0], ['eat2', 260, 0]), ...loop(bites, ['eat', 260, 1], ['eat2', 260, 1]), ['idle', 700, 2]];
const lick: Step[] = [...loop(3, ['wash', 300], ['wash2', 300]), ['happy', 1100]];
export const MEALS: Ask[] = [
  { id: 'biscuits', label: 'Biscuits', prop: 'biscuits', steps: meal(6), after: ['Crunchy. Thank you.', 'The good biscuits.'] },
  { id: 'tuna', label: 'Tuna', prop: 'tuna', steps: meal(7), after: ['Tuna is a love language.', 'I saved you the bones.'] },
  { id: 'chicken', label: 'Chicken', prop: 'chicken', steps: meal(7), after: ['Chicken. You spoil me.', 'Best bit of the day.'] },
  { id: 'treat', label: 'A little treat', prop: 'treat', steps: meal(2), after: ['Just the one?', 'Gone. What treat?'] },
];
export const GAMES: Ask[] = [
  { id: 'box', label: 'Hide in the box', prop: 'box', steps: hiding(3), after: ['You never saw me coming.', 'Best box in the house.'] },
  { id: 'yarn', label: 'Ball of yarn', prop: 'yarn', steps: [['look', 600], ...loop(6, ['bat2', 300], ['bat', 420]), ['crouch', 300], ['crouch2', 300], ['leap', 420], ...loop(4, ['bat2', 300], ['bat', 420]), ['happy', 900]], after: ['I had it under control.', 'The yarn started it.'] },
  { id: 'feather', label: 'Feather on a string', prop: 'feather', steps: [['look', 600], ...loop(3, ['bat', 340], ['bat2', 340], ['bat', 340], ['crouch', 260], ['crouch2', 260], ['leap', 420], ['look', 500]), ['happy', 900]], after: ['Nearly had it.', 'Again, again.'] },
  { id: 'laser', label: 'Laser dot', prop: 'laser', chase: 4, steps: [...loop(3, ['crouch', 220], ['crouch2', 220]), ['leap', 420], ['bat2', 300], ['look', 900]], after: ['Where did it go?', 'I will catch it one day.'] },
  { id: 'mouse', label: 'Toy mouse', prop: 'mouse', steps: [['look', 500], ...loop(4, ['crouch', 260], ['crouch2', 260]), ['leap', 420], ...loop(3, ['bat2', 280], ['bat', 380]), ...loop(5, ['roll', 300], ['roll2', 300]), ['happy', 900]], after: ['Caught it. You are welcome.', 'A fine hunt.'] },
];
export const STROKE: Ask = { id: 'stroke', label: 'Stroke', steps: [['happy', 1600], ...loop(5, ['roll', 380], ['roll2', 380]), ['happy', 1200]], after: ['Purr.', 'A bit to the left. Perfect.'] };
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
