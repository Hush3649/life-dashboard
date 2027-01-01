/** What the creature is: its name, how grown it is, what it says. Creature.tsx draws it. */
import { signal } from '@preact/signals';
import { kindInfo, getPage } from '../core/registry';
import { allRecords, recordsOf } from '../core/store';
import { setting } from '../core/settings';
import { levelFor, totalXp } from '../pages/goals/data';

/** Rows of every sheet in art/cat, top to bottom. tools/cat/draw.mjs draws them. */
export const STAGES = ['Box', 'Kitten', 'Young cat', 'Cat', 'Runner', 'Scholar', 'Keeper', 'Lantern'] as const;
export const ANIMAL = 'cat';
/** Columns of the same sheets. */
export const POSES = ['idle', 'idle2', 'blink', 'happy', 'sleep', 'walk', 'walk2', 'wash', 'wash2', 'stretch', 'yawn', 'loaf', 'loaf2', 'crouch', 'crouch2', 'leap', 'bat', 'bat2', 'roll', 'roll2', 'look', 'eat', 'eat2'] as const;
export type Pose = (typeof POSES)[number];

/** One sheet per coat: art/cat/<id>.png. */
const sheets = import.meta.glob<string>('../art/cat/*.png', { eager: true, import: 'default' });
export const COATS = [
  { id: 'patches', name: 'White with grey patches' }, { id: 'night', name: 'Midnight blue' }, { id: 'black', name: 'Black' },
  { id: 'tuxedo', name: 'Black and white' }, { id: 'grey', name: 'Grey' }, { id: 'tabby', name: 'Brown tabby' },
  { id: 'ginger', name: 'Ginger' }, { id: 'cream', name: 'Cream with dark points' }, { id: 'tortie', name: 'Tortoiseshell' },
] as const;
export type Coat = (typeof COATS)[number]['id'];
export const sheetOf = (coat: string) => sheets[`../art/cat/${coat}.png`] ?? sheets['../art/cat/patches.png'];

/** How long since its last meal. Only ever a mood: nothing bad comes of a late dinner. */
export const appetite = (fedAt: number, at: number): 'hungry' | 'peckish' | 'full' => {
  const hours = (at - fedAt) / 3_600_000;
  return hours < 3 ? 'full' : hours < 9 ? 'peckish' : 'hungry';
};

type Lean = 'Runner' | 'Scholar' | 'Keeper';
const LEANS: Record<string, Lean> = { body: 'Runner', mind: 'Scholar', grow: 'Scholar', money: 'Keeper', home: 'Keeper' };
/** The part of life with the most in it decides who it grows into. */
export const leanOf = (groups: string[]): Lean => {
  const n: Record<Lean, number> = { Runner: 0, Scholar: 0, Keeper: 0 };
  for (const g of groups) if (LEANS[g]) n[LEANS[g]]++;
  return (Object.keys(n) as Lean[]).reduce((a, b) => (n[b] > n[a] ? b : a));
};
export const stageFor = (level: number, checkins: number, groups: () => string[]): number => {
  const name = level >= 25 ? 'Lantern' : level >= 12 ? leanOf(groups()) : level >= 8 ? 'Cat' : level >= 4 ? 'Young cat' : level >= 2 || checkins >= 3 ? 'Kitten' : 'Box';
  return STAGES.indexOf(name);
};
export const stage = () => stageFor(levelFor(totalXp()).level, recordsOf('checkin').length, () =>
  allRecords().filter(r => !r.deletedAt && !r.purged).map(r => getPage(kindInfo(r.kind)?.page ?? '')?.group ?? ''));

export const creatureName = () => setting('creatureName').trim();
/** For the middle of a sentence. */
export const callIt = () => creatureName() || `the ${ANIMAL}`;

/** Open when the person is choosing a name. */
export const naming = signal(false);

/** What to say when something happens. Nothing here ever tells the person off. */
const CHEERS: [RegExp, string[]][] = [
  [/^level\.up/, ['A whole new level. Look at you.']],
  [/^goal\.done/, ['You said you would, and you did.']],
  [/^bucket\.achieved/, ['One for the memory box.']],
  [/^milestone\.done/, ['Another step up the path.']],
  [/^quest\.done/, ['Side quest complete.', 'That counts.']],
  [/^nottodo\.slipped/, ['It happens. Tomorrow is a clean page.']],
  [/^fitness\.(workout|session|steps)/, ['Good work. Now drink some water.', 'Your legs will thank you later.']],
  [/^fitness\.sleep/, ['Noted. Sleep is a hobby of mine.']],
  [/^maintenance\.done/, ['The house says thank you.']],
  [/^recipe\.cooked/, ['Smells good from here.']],
  [/^note\.diary|^note\.daily/, ['Nice to have that written down.']],
  [/^(debt\.cleared|saving\.reached)/, ['All the way there. Well done.']],
  [/^(bill\.paid|debt\.paid|saving\.added)/, ['Money sorted. Next.']],
  [/^checkin/, ['Noted.', 'Thanks for telling me.']],
  [/^(todo\.done|research\.step|list\.tick)/, ['One less thing.', 'Done and dusted.', 'That felt good, didn’t it?']],
];
export const cheerFor = (type: string, pick = Math.random()): string | null => {
  const lines = CHEERS.find(([re]) => re.test(type))?.[1];
  return lines ? lines[Math.floor(pick * lines.length)] : null;
};
