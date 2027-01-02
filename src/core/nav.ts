import { effect, signal } from '@preact/signals';
import { getPage } from './registry';
import { setting } from './settings';

export const route = signal<{ page: string; focus: string | null }>({ page: 'home', focus: null });
/** The last few pages opened on this device, newest first. Kept here only, as a phone and a computer are used for different things. */
const RECENT = 'recent-pages';
const readRecent = (): string[] => { try { const x = JSON.parse(localStorage.getItem(RECENT) ?? '[]'); return Array.isArray(x) ? x.filter(i => typeof i === 'string') : []; } catch { return []; } };
export const recent = signal<string[]>(readRecent());
const remember = (page: string) => {
  if (recent.peek()[0] === page) return;
  recent.value = [page, ...recent.peek().filter(x => x !== page)].slice(0, 12);
  try { localStorage.setItem(RECENT, JSON.stringify(recent.value)); } catch { /* A private window keeps them until it is closed. */ }
};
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
  effect(() => remember(route.value.page));
  const sync = () => { const p = fromHash() ?? 'home'; if (p !== route.peek().page) route.value = { page: p, focus: null }; };
  addEventListener('popstate', sync);
  addEventListener('hashchange', sync);
};
