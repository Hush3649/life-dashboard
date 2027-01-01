/** What a television can be allowed to show. The server holds the same list, with the exact fields, in supabase/migrations/20270101060000_tv.sql. */
export const PARTS = [
  { id: 'calendar', name: 'Calendar and shifts', hint: 'Titles and times only, no notes or places' },
  { id: 'todo', name: 'To do list' },
  { id: 'shopping', name: 'Shopping list' },
  { id: 'countdowns', name: 'Countdowns' },
  { id: 'fitness', name: 'Planned workouts' },
] as const;
export type Part = (typeof PARTS)[number]['id'];
