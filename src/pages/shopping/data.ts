import { collection, patchMany, type Rec } from '../../core/store';
import { byOrder, nextOrder, type Ordered } from '../../core/order';
import { combine } from './amounts';

export interface ShopItem extends Ordered {
  text: string;
  bought: boolean;
  boughtAt: number | null;
  /** Names of the recipes it is for. */
  recipes: string[];
}
export const shopping = collection<ShopItem>('shopping-item');
export const toBuy = () => shopping.all.filter(r => !r.data.bought).sort(byOrder);
export const inBasket = () => shopping.all.filter(r => r.data.bought).sort((a, b) => (b.data.boughtAt ?? 0) - (a.data.boughtAt ?? 0));
export const setBought = (id: string, bought: boolean) => shopping.patch(id, { bought, boughtAt: bought ? Date.now() : null });

/**
 * Adds lines to the list. A line that matches something still to buy is joined to it: "200g flour" and
 * "100g flour" become "300g flour". Returns how many lines went in and a way to take them all back out.
 */
export const addToShopping = (lines: string[], recipe?: string): { count: number; undo: () => void } => {
  const before = new Map<string, ShopItem>();
  const made: string[] = [];
  let count = 0;
  for (const text of lines.map(l => l.trim()).filter(Boolean)) {
    count++;
    const match = toBuy().map(r => ({ r, sum: combine(r.data.text, text) })).find(x => x.sum !== null);
    if (match) {
      const { r, sum } = match as { r: Rec<ShopItem>; sum: string };
      if (!made.includes(r.id) && !before.has(r.id)) before.set(r.id, r.data);
      shopping.patch(r.id, { text: sum, recipes: recipe ? [...new Set([...r.data.recipes, recipe])] : r.data.recipes });
    } else {
      made.push(shopping.add({ text, bought: false, boughtAt: null, recipes: recipe ? [recipe] : [], order: nextOrder(shopping.all) }).id);
    }
  }
  return {
    count,
    undo: () => {
      shopping.remove(...made);
      patchMany([...before].map(([id, d]) => ({ id, data: { text: d.text, recipes: d.recipes } })));
    },
  };
};
