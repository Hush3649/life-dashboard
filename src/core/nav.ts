import { signal } from '@preact/signals';
import { getPage } from './registry';
import { setting } from './settings';

export const route = signal<{ page: string; focus: string | null }>({ page: 'home', focus: null });
const fromHash = () => {
  const id = location.hash.slice(1);
  return getPage(id) ? id : null;
};
/** `focus` is a record id the page should open or scroll to. */
export const go = (page: string, focus: string | null = null) => {
  if (location.hash.slice(1) !== page) history.pushState(null, '', `#${page}`);
  route.value = { page, focus };
};
/** The page calls this once it has shown the focused record. */
export const clearFocus = () => { if (route.peek().focus) route.value = { ...route.peek(), focus: null }; };
export const startNav = () => {
  route.value = { page: fromHash() ?? (getPage(setting('startPage')) ? setting('startPage') : 'home'), focus: null };
  const sync = () => { const p = fromHash() ?? 'home'; if (p !== route.peek().page) route.value = { page: p, focus: null }; };
  addEventListener('popstate', sync);
  addEventListener('hashchange', sync);
};
