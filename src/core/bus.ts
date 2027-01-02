/**
 * App-wide events. Pages say what happened; the creature, XP and sync listen.
 * emit('activity', { type: 'todo.done', label: 'Call the dentist' })
 */
export interface Events {
  changed: undefined;
  activity: { type: string; label?: string };
  /** Someone on the home picture is seeing to the cat. */
  care: 'wait' | 'stroke' | 'feed';
}
const handlers: { [K in keyof Events]: Set<(e: Events[K]) => void> } = { changed: new Set(), activity: new Set(), care: new Set() };
export const on = <K extends keyof Events>(type: K, fn: (e: Events[K]) => void) => {
  handlers[type].add(fn);
  return () => { handlers[type].delete(fn); };
};
export const emit = <K extends keyof Events>(type: K, e: Events[K]) => {
  for (const fn of [...handlers[type]]) fn(e);
};
