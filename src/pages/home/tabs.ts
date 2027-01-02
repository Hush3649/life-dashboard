/** Home's tabs: what they are, which one is open, and which one a card belongs in until it is moved. */
import { signal } from '@preact/signals';
import { setting, type HomeTab } from '../../core/settings';

export const FIRST_TABS: HomeTab[] = [{ id: 'today', name: 'Today' }, { id: 'health', name: 'Health' }, { id: 'money', name: 'Money' }, { id: 'plans', name: 'Plans' }, { id: 'more', name: 'More' }];
export const homeTabs = (): HomeTab[] => (setting('homeTabs').length ? setting('homeTabs') : FIRST_TABS);
/** Home always opens on its first tab, so which one is open is not kept. */
const picked = signal('');
export const tabNow = () => { const all = homeTabs(); return all.some(t => t.id === picked.value) ? picked.value : all[0].id; };
export const openTab = (id: string) => { picked.value = id; };

/** Today holds what gets looked at or ticked off in passing, in this order. The look back is there only in the evening. On a phone the two after it fill the screen. */
export const TODAY = ['own:evening', 'own:next', 'page:shopping', 'own:sort', 'pin:finance:today', 'today', 'own:run'];
/** Cards that read better wide on a tab of their own. */
export const TAB_SIZE: Record<string, number> = { 'page:fitness': 2 };
/** What looks ahead. Everything that fits nowhere else is under More. */
const PLANS = ['own:briefing', 'page:todo', 'page:review', 'page:calendar'];
/** The tab a card has when nobody moved it. `section` is the sidebar section its page is in. */
export const usualTab = (id: string, section: string, tabs: readonly HomeTab[]): string => {
  // A pinned list, note or tracker was put on Home by hand, so it goes where it is seen first.
  const want = TODAY.includes(id) || /^pin:(inbox|trackers):/.test(id) ? 'today' : section === 'body' || id === 'pin:habits:keeping' ? 'health' : section === 'money' ? 'money' : section === 'grow' || PLANS.includes(id) ? 'plans' : 'more';
  return tabs.some(t => t.id === want) ? want : want === 'today' ? tabs[0].id : tabs[tabs.length - 1].id;
};
/** Cards in the order Today is meant to have, until somebody arranges that tab. */
export const usualOrder = <T extends { id: string }>(list: readonly T[]): T[] => {
  const at = (s: T) => { const i = TODAY.indexOf(s.id); return i < 0 ? TODAY.length : i; };
  return [...list].sort((a, b) => at(a) - at(b));
};
