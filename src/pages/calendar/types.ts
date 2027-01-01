/** What sort of thing each date is, so that each sort has its own colour. The colours are in style.css. */
import type { FeedItem } from '../../core/feed';
import { googleEvents } from './data';

export const TYPES = {
  event: 'Events', google: 'Google', exercise: 'Exercise', bill: 'Bills', pay: 'Pay days', task: 'Tasks', goal: 'Goals', countdown: 'Countdowns', home: 'Home jobs', other: 'Other',
} as const;
export type Type = keyof typeof TYPES;
const PAGES: Record<string, Type> = { calendar: 'event', fitness: 'exercise', subscriptions: 'bill', finance: 'bill', todo: 'task', inbox: 'task', goals: 'goal', bucket: 'goal', countdowns: 'countdown', maintenance: 'home', renewals: 'home' };
export const typeOf = (it: Pick<FeedItem, 'id' | 'title'> & { page: { id: string } }): Type =>
  it.page.id === 'calendar' && googleEvents.get(it.id) ? 'google'
  : it.page.id === 'finance' && /pay day:/i.test(it.title) ? 'pay'
  : it.page.id === 'finance' && /^savings goal:/i.test(it.title) ? 'goal'
  : PAGES[it.page.id] ?? 'other';
