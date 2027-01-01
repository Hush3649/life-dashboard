/** What the cat does with its time: short scenes made of poses. Creature.tsx plays them. */
import type { Pose } from './state';

export type Step = [pose: Pose, ms: number];
export type Prop = 'yarn' | 'moth' | 'zzz';
export interface Act { id: string; weight: number; prop?: Prop; steps: () => Step[] }

const loop = (times: number, ...steps: Step[]): Step[] => Array.from({ length: times }, () => steps).flat();

const ACTS: Act[] = [
  { id: 'watch', weight: 3, steps: () => [['idle', 1400], ['idle2', 1200], ['blink', 180], ['look', 1600], ['idle', 900], ['blink', 180], ['idle2', 1400]] },
  { id: 'wash', weight: 3, steps: () => [...loop(7, ['wash', 320], ['wash2', 320]), ['idle', 700], ...loop(4, ['wash', 320], ['wash2', 320]), ['happy', 900]] },
  { id: 'stretch', weight: 2, steps: () => [['yawn', 1100], ['stretch', 1900], ['idle', 800]] },
  { id: 'loaf', weight: 2, steps: () => [...loop(3, ['loaf', 3200], ['loaf2', 260]), ['loaf2', 2400], ['loaf', 1500]] },
  { id: 'nap', weight: 2, prop: 'zzz', steps: () => [['yawn', 1000], ['loaf2', 1200], ['sleep', 15000], ['yawn', 900], ['stretch', 1700]] },
  { id: 'roll', weight: 2, steps: () => [['stretch', 700], ...loop(8, ['roll', 380], ['roll2', 380]), ['happy', 900]] },
  { id: 'yarn', weight: 2, prop: 'yarn', steps: () => [['look', 900], ...loop(4, ['bat2', 380], ['bat', 620]), ['crouch', 500], ...loop(3, ['bat2', 380], ['bat', 620]), ['happy', 900]] },
  { id: 'hunt', weight: 2, prop: 'moth', steps: () => [['look', 1000], ...loop(5, ['crouch', 260], ['crouch2', 260]), ['leap', 420], ['bat', 300], ['bat2', 300], ['look', 900], ...loop(3, ['crouch', 260], ['crouch2', 260]), ['leap', 420], ['idle', 900], ['wash', 400], ['wash2', 400]] },
];
/** In its box it can only look out, duck and reach over the side. */
const BOXED = new Set(['watch', 'stretch', 'nap', 'yarn']);

/** Another act, never the one just done. `boxed` while it still lives in the box. */
export const nextAct = (last: string, boxed: boolean, pick = Math.random()): Act => {
  const from = ACTS.filter(a => a.id !== last && (!boxed || BOXED.has(a.id)));
  let n = pick * from.reduce((t, a) => t + a.weight, 0);
  return from.find(a => (n -= a.weight) < 0) ?? from[from.length - 1];
};
/** What it does when movement is turned down: it changes pose now and then, and stays put. */
export const CALM: Step[] = [['idle', 25000], ['loaf', 40000], ['sleep', 60000], ['loaf', 20000]];
