/**
 * How each pose moves. A pose is what the cat is doing; its drawings are columns of art/cat/<coat>.png, played in turn.
 * The same table goes to the Windows desktop with the cat, so a new movement here needs no new helper there.
 */
import { POSES, type Pose } from './state';

/** Further columns, after POSES. tools/cat/draw.mjs draws them in this order. */
const row = (name: string, n: number) => Array.from({ length: n }, (_, i) => `${name}-${i}`);
export const FRAMES: readonly string[] = [...POSES, ...row('walk', 8), ...row('run', 6), ...row('sit', 6), 'ear', 'jump-up', 'jump-down', 'stand-0', 'stand-1', 'rise', 'settle', 'bow', 'bow-claws', 'hind', 'yawn-0',
  'ear-wash', 'ear-wash-2', 'scratch', 'scratch-2', 'scratch-3', 'knead', 'knead-2', 'sleep-2', 'flop', 'flop-2', 'flop-3', 'wiggle', 'wiggle-2', 'bat-up', 'roll-3', 'roll-4', 'back', 'up', 'down', 'eat-3', ...row('climb', 4), 'held', 'held-2', 'held-3', 'push', 'push-2'];

/** Where the body is: between two of these it passes through the drawings in BETWEEN. */
export type Body = 'sit' | 'stand' | 'lie' | 'low' | 'air';
export interface Move {
  body: Body;
  /** Drawing and how long it shows, in milliseconds. */
  show: [frame: string, ms: number][];
  /** Where to start again after the last one. Left out, it starts at the first; -1 holds the last. */
  from?: number;
}
const each = (ms: number, ...frames: string[]): [string, number][] => frames.map(f => [f, ms]);
const SWISH = row('sit', 6);
export const MOVES = {
  idle: { body: 'sit', show: [...each(260, ...SWISH), ...each(260, ...SWISH), ['blink', 130], ...each(300, ...SWISH), ['ear', 110], ['sit-0', 160], ['ear', 110]] },
  idle2: { body: 'sit', show: [['sit-0', 500], ['ear', 120], ['sit-1', 200], ['sit-2', 240], ['sit-1', 200]] },
  blink: { body: 'sit', show: [['blink', 1000]] },
  happy: { body: 'sit', show: each(300, 'happy', 'happy', 'blink') },
  sleep: { body: 'lie', show: [['sleep', 1500], ['sleep-2', 1300]] },
  walk: { body: 'stand', show: each(85, ...row('walk', 8)) },
  run: { body: 'stand', show: each(62, ...row('run', 6)) },
  wash: { body: 'sit', show: each(170, 'wash', 'wash2') },
  wash2: { body: 'sit', show: each(190, 'ear-wash', 'ear-wash-2') },
  stretch: { body: 'low', show: [['bow', 180], ['stretch', 420], ['bow-claws', 260], ['stretch', 260], ['bow-claws', 420], ['bow', 200], ['stand-0', 160], ['hind', 900], ['stand-1', 400]], from: -1 },
  yawn: { body: 'sit', show: [['yawn-0', 220], ['yawn', 620], ['yawn-0', 160], ['blink', 400]], from: -1 },
  loaf: { body: 'lie', show: [['loaf', 2600], ['loaf2', 150], ['loaf', 900], ['loaf2', 150]] },
  loaf2: { body: 'lie', show: [['loaf2', 1000]] },
  crouch: { body: 'low', show: each(110, 'wiggle', 'crouch', 'wiggle-2', 'crouch') },
  crouch2: { body: 'low', show: each(90, 'wiggle', 'wiggle-2') },
  leap: { body: 'air', show: [['jump-up', 130], ['leap', 170], ['jump-down', 400]], from: -1 },
  bat: { body: 'sit', show: each(110, 'bat-up', 'bat', 'bat2', 'bat') },
  bat2: { body: 'sit', show: [['bat-up', 160], ['bat', 90], ['bat2', 130]] },
  roll: { body: 'lie', show: each(190, 'roll', 'roll-3', 'roll2', 'roll-4') },
  roll2: { body: 'lie', show: each(190, 'roll2', 'roll-4', 'roll', 'roll-3') },
  look: { body: 'sit', show: [['look', 650], ['up', 500], ['look', 400], ['back', 700]] },
  eat: { body: 'low', show: each(130, 'eat', 'eat-3') },
  eat2: { body: 'low', show: each(140, 'eat2', 'eat') },
  stand: { body: 'stand', show: [['stand-0', 420], ['stand-1', 420]] },
  scratch: { body: 'sit', show: each(70, 'scratch', 'scratch-2', 'scratch-3', 'scratch-2') },
  knead: { body: 'low', show: each(330, 'knead', 'knead-2') },
  flop: { body: 'lie', show: [['flop', 1300], ['flop-2', 1200], ['flop', 1300], ['flop-2', 1200], ['flop-3', 110], ['flop', 120], ['flop-3', 110]] },
  climb: { body: 'air', show: each(120, ...row('climb', 4)) },
  held: { body: 'air', show: each(260, 'held', 'held-2', 'held', 'held-3') },
  push: { body: 'stand', show: each(200, 'push', 'push-2') },
  down: { body: 'sit', show: [['down', 700], ['blink', 130], ['down', 500]] },
  rise: { body: 'stand', show: [['rise', 1000]] },
} satisfies Record<string, Move>;
/** Anything it can be told to do. 'walk2' is kept for the box, which has its own two steps. */
export type Doing = keyof typeof MOVES | Pose;

/** The drawings passed through on the way from one way of being to another, a moment each. */
export const BETWEEN: Partial<Record<`${Body}>${Body}`, string[]>> = {
  'sit>stand': ['rise'], 'stand>sit': ['rise'], 'sit>lie': ['down', 'settle'], 'lie>sit': ['settle', 'rise'], 'stand>lie': ['settle'], 'lie>stand': ['settle', 'rise'],
  'sit>low': ['rise'], 'low>sit': ['rise'], 'low>lie': ['settle'], 'lie>low': ['settle'], 'air>sit': ['crouch', 'rise'], 'air>stand': ['crouch'], 'air>lie': ['crouch', 'settle'], 'stand>air': ['crouch'], 'sit>air': ['crouch'],
};
export const PASSING = 80;

const moveOf = (p: string): Move => (MOVES as Record<string, Move>)[p === 'walk2' ? 'walk' : p] ?? MOVES.idle;
/** Plays a pose by naming the drawing to show, until told to stop. Called again with the next pose, it passes through the drawings between. */
export const player = (show: (column: number) => void) => {
  let timer = 0, now: Move | null = null;
  const draw = (f: string) => show(FRAMES.indexOf(f));
  const stop = () => clearTimeout(timer);
  const play = (pose: string, still = false) => {
    const next = moveOf(pose);
    if (next === now && !still) return;
    const way = now && !still ? BETWEEN[`${now.body}>${next.body}`] ?? [] : [];
    now = next;
    stop();
    if (still) { draw(FRAMES.includes(pose) ? pose : next.show[0][0]); return; }
    const list: [string, number][] = [...way.map((f): [string, number] => [f, PASSING]), ...next.show];
    const again = next.from === -1 ? -1 : way.length + (next.from ?? 0);
    const go = (i: number) => {
      if (i >= list.length) { if (again < 0) return; i = again; }
      draw(list[i][0]);
      if (list.length > 1) timer = window.setTimeout(() => go(i + 1), list[i][1]);
    };
    go(0);
  };
  return { play, stop };
};
