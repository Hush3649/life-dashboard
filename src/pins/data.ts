/**
 * Stickies, checklists and reminders that hang on any record, and things pinned to the top of a page or to Home.
 * A sticky is a quick note, a checklist is a list, and a reminder has its own kind, so each also shows on its own page.
 */
import { signal } from '@preact/signals';
import { collection, getRec, put, type Rec } from '../core/store';
import { nextOrder, type Ordered } from '../core/order';
import { emit } from '../core/bus';
import type { Day } from '../core/dates';
import { addQuick, quickNotes } from '../pages/notes/data';
import { addItems, addList, lists, splitLines } from '../pages/lists/data';

export interface Reminder { text: string; day: Day; /** HH:MM */ time: string | null; done: boolean; on: string | null }
export const reminders = collection<Reminder>('reminder');
/** Where a post-it floats: a share of the free space from the left and top, its size, and the one page it shows on if not all. */
export interface Spot { x: number; y: number; w: number; h: number; only?: string | null }
/** Two places that are not pages: floating over everything, and the line of important things. */
export const SCREEN = 'screen', IMPORTANT = 'important';
/** Its id is `pin:<page>:<record>`, so pinning on two devices makes one pin. Unpinning switches `up` off. */
interface Pin extends Ordered { page: string; rec: string; up: boolean; spot?: Spot }
const pins = collection<Pin>('pin');

export const TINTS = ['yellow', 'blue', 'green', 'pink', 'purple'] as const;
export const addSticky = (text: string, on: string | null = null, tint: string = TINTS[0]) => addQuick(text, { on, tint, read: true, cleared: true });
/** One item on each line. */
export const addChecklist = (name: string, text: string, on: string | null = null) => {
  const l = addList(name);
  if (on) lists.patch(l.id, { on });
  addItems(l.id, splitLines(text));
  return l;
};
export const addReminder = (text: string, day: Day, time: string | null = null, on: string | null = null) => reminders.add({ text: text.trim(), day, time, done: false, on });
export const setReminderDone = (id: string, done: boolean) => {
  reminders.patch(id, { done });
  if (done) emit('activity', { type: 'reminder.done', label: reminders.get(id)?.data.text });
};

/** Everything hanging on a record, oldest first. */
export const clipsOn = (id: string): Rec[] =>
  [...quickNotes.all.filter(r => r.data.on === id), ...lists.all.filter(r => r.data.on === id), ...reminders.all.filter(r => r.data.on === id)].sort((a, b) => a.createdAt - b.createdAt);

const pinId = (page: string, rec: string) => `pin:${page}:${rec}`;
export const isPinned = (page: string, rec: string) => pins.all.some(p => p.id === pinId(page, rec) && p.data.up);
export const setPin = (page: string, rec: string, up: boolean) => { put<Pin>('pin', pinId(page, rec), { page, rec, up, order: nextOrder(pins.all), spot: pins.get(pinId(page, rec))?.data.spot }); };
export const spotOf = (rec: string) => pins.all.find(p => p.id === pinId(SCREEN, rec))?.data.spot;
export const setSpot = (rec: string, spot: Spot) => pins.patch(pinId(SCREEN, rec), { spot });
/** The ids pinned to a page, in the order they were pinned. Anything deleted is left out until it is restored. */
export const pinnedTo = (page: string): string[] =>
  pins.all.filter(p => p.data.up && p.data.page === page).sort((a, b) => a.data.order - b.data.order).map(p => p.data.rec).filter(id => { const r = getRec(id); return !!r && !r.deletedAt && !r.purged; });

export type ClipType = 'sticky' | 'checklist' | 'reminder';
/** What opens over the page: something new, something being edited, everything on a record, or a choice of place. */
export type Sheet =
  | { do: 'new'; type: ClipType; on: string | null; /** Pin it to the page it was added from, unless it is already shown there. */ pin?: boolean }
  | { do: 'edit'; id: string }
  | { do: 'clips'; id: string }
  | { do: 'notes'; id: string }
  | { do: 'move'; id: string };
/** One can open over another, such as a new sticky over the task it is for. The last is on top. */
export const sheets = signal<Sheet[]>([]);
export const openSheet = (s: Sheet) => { sheets.value = [...sheets.peek(), s]; };
export const closeSheet = (s: Sheet) => { sheets.value = sheets.peek().filter(x => x !== s); };
