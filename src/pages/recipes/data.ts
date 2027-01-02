import { collection, type Rec } from '../../core/store';
import { emit } from '../../core/bus';
import type { Day } from '../../core/dates';
import { foods, type Meal } from '../fitness/data';

export interface Recipe {
  title: string;
  /** One line each, as written: "200g flour". */
  ingredients: string[];
  steps: string[];
  link: string;
  notes: string;
  serves: number | null;
  minutes: number | null;
  /** For one serving. Older recipes have neither. */
  kcal?: number | null;
  protein?: number | null;
  /** A saved picture's file id. */
  photo: string | null;
  favourite: boolean;
  /** When it was last cooked. */
  cookedAt: number | null;
}
export const recipes = collection<Recipe>('recipe');
export const blankRecipe = (): Recipe => ({ title: '', ingredients: [], steps: [], link: '', notes: '', serves: null, minutes: null, photo: null, favourite: false, cookedAt: null });

/** One entry per line. Bullets are dropped, and so are step numbers such as "1." and "Step 2:". */
export const toLines = (text: string, numbered = false) =>
  text.split(/\r?\n/).map(l => l.replace(/^\s*[-*•·▢☐]\s*/, '').replace(numbered ? /^\s*(?:step\s*\d+\s*[:.)-]?|\d+\s*[.)](?!\d))\s*/i : /^$/, '').trim()).filter(Boolean);
export const sorted = (list: readonly Rec<Recipe>[]) => [...list].sort((a, b) => +b.data.favourite - +a.data.favourite || a.data.title.localeCompare(b.data.title));
export const matches = (r: Rec<Recipe>, q: string) => {
  const all = `${r.data.title} ${r.data.ingredients.join(' ')} ${r.data.notes}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).every(w => all.includes(w));
};
export const fmtMinutes = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`);

export const withoutIngredients = () => sorted(recipes.all.filter(r => !r.data.ingredients.length));
/** Puts servings of it in the food log. Numbers the recipe did not have yet are kept on it for next time. Returns the way back. */
export const eat = (r: Rec<Recipe>, o: { day: Day; meal: Meal; servings: number; kcal: number; protein: number | null }) => {
  const { kcal = null, protein = null } = r.data, by = (n: number) => Math.round(n * o.servings);
  const f = foods.add({ day: o.day, meal: o.meal, name: r.data.title, kcal: by(o.kcal), protein: o.protein === null ? null : by(o.protein), carbs: null, fat: null });
  recipes.patch(r.id, { kcal: o.kcal, protein: o.protein });
  emit('activity', { type: 'fitness.food' });
  return () => { foods.remove(f.id); recipes.patch(r.id, { kcal, protein }); };
};
