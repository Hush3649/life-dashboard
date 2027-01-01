/** What a television can be allowed to show. The server holds the same list, with the exact fields, in supabase/migrations/20270101100000_tv_layout.sql. */
export const PARTS = [
  { id: 'calendar', name: 'Calendar and shifts', hint: 'Titles and times only, no notes or places' },
  { id: 'todo', name: 'To do list' },
  { id: 'shopping', name: 'Shopping list' },
  { id: 'countdowns', name: 'Countdowns' },
  { id: 'fitness', name: 'Planned workouts' },
  { id: 'health', name: 'Steps, sleep and activity' },
  { id: 'goals', name: 'Goals and level' },
  { id: 'home', name: 'Home jobs and renewals', hint: 'What is due and when, no policy numbers' },
  { id: 'energy', name: 'Energy use', hint: 'How much, not what it costs' },
] as const;
export type Part = (typeof PARTS)[number]['id'];
