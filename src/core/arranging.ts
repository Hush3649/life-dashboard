/** The sections of a page: their order, and which are folded or hidden. Kept apart from Parts.tsx so it can be tested without a screen. */
import { signal } from '@preact/signals';
import { setSetting, setting, type PageParts } from './settings';

/** How many pages with sections are open now. Above 0, the page's heading offers Arrange. */
export const partsHere = signal(0);
export const arrangingParts = signal(false);

/** The saved order, with sections it does not know put after the one they normally follow. */
export const orderParts = (ids: readonly string[], saved: readonly string[] = []): string[] => {
  const out = saved.filter((id, i) => ids.includes(id) && saved.indexOf(id) === i);
  ids.forEach((id, i) => { if (!out.includes(id)) out.splice(i ? out.indexOf(ids[i - 1]) + 1 : 0, 0, id); });
  return out;
};
/**
 * A new order for the sections on show, written into the full saved one.
 * Sections with nothing in them today are not on show, and keep their place after the one they followed.
 */
export const keepAway = (shown: readonly string[], saved: readonly string[] = []): string[] => {
  const out = [...shown];
  saved.forEach((id, i) => { if (!out.includes(id)) out.splice(i ? out.indexOf(saved[i - 1]) + 1 : 0, 0, id); });
  return out;
};
const NONE: PageParts = { order: [], folded: [], hidden: [] };
export const partsOf = (page: string): PageParts => setting('pageParts')[page] ?? NONE;
export const setParts = (page: string, x: Partial<PageParts>) => setSetting('pageParts', { ...setting('pageParts'), [page]: { ...partsOf(page), ...x } });
export const resetParts = (page: string) => { const { [page]: _, ...rest } = setting('pageParts'); setSetting('pageParts', rest); };
export const flip = (list: readonly string[], id: string) => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]);
