import type { Rec } from './store';

/** Anything that can be dragged keeps an `order` number in its data. */
export interface Ordered { order: number }
export const byOrder = (a: Rec<Ordered>, b: Rec<Ordered>) => a.data.order - b.data.order || a.createdAt - b.createdAt;
export const nextOrder = (list: readonly Rec<Ordered>[]) => list.reduce((m, r) => Math.max(m, r.data.order), 0) + 1;

/** Changes needed to put `id` at `index`, counted without the moved record itself. Usually just one record. */
export const reorder = (sorted: readonly Rec<Ordered>[], id: string, index: number): { id: string; data: { order: number } }[] => {
  const rest = sorted.filter(r => r.id !== id);
  const before = rest[index - 1]?.data.order;
  const after = rest[index]?.data.order;
  const order = before === undefined ? (after ?? 1) - 1 : after === undefined ? before + 1 : (before + after) / 2;
  if (order !== before && order !== after) return [{ id, data: { order } }];
  const ids = rest.map(r => r.id);
  ids.splice(index, 0, id);
  return ids.map((x, i) => ({ id: x, data: { order: i + 1 } }));
};
export const shuffled = <T>(list: readonly T[], random = Math.random): T[] => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
