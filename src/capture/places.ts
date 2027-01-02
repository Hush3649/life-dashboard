import type { Place } from './guess';

/** Where a thought can be filed, in the order they are offered. */
export const PLACES: { id: Place; name: string; page: string; icon: string }[] = [
  { id: 'todo', name: 'Task', page: 'todo', icon: 'todo' },
  { id: 'note', name: 'Note', page: 'notes', icon: 'note' },
  { id: 'bookmark', name: 'Bookmark', page: 'bookmarks', icon: 'bookmark' },
  { id: 'wish', name: 'Wishlist', page: 'wishlist', icon: 'gift' },
  { id: 'reminder', name: 'Reminder', page: 'inbox', icon: 'bell' },
  { id: 'event', name: 'Event', page: 'calendar', icon: 'calendar' },
  { id: 'shopping', name: 'Shopping', page: 'shopping', icon: 'shopping-basket' },
];
