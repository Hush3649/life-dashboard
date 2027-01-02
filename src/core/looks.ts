/** Each page's own colour and photo. The sidebar, page headings and home cards all read them from here. */
const files = import.meta.glob<string>('../art/photo/*.webp', { eager: true, import: 'default' });
/** The address of a photo in src/art/photo, by name. CREDITS.md there says who took each one. */
export const photo = (name: string): string | undefined => files[`../art/photo/${name}.webp`];
/** Every photo a card can use. */
export const photoNames = Object.keys(files).map(f => f.slice(f.lastIndexOf('/') + 1, -5)).filter(n => !n.startsWith('back-'));

export type Tint = 'blue' | 'green' | 'teal' | 'yellow' | 'orange' | 'red' | 'pink' | 'purple' | 'grey';
const LOOKS: Record<string, [Tint, string?]> = {
  home: ['orange'], inbox: ['blue', 'bottle'], calendar: ['red', 'peak'], departures: ['teal', 'city'], todo: ['blue', 'notebook'],
  goals: ['orange', 'dusk'], areas: ['teal', 'ridge'], bucket: ['purple', 'milkyway'], 'not-todo': ['red', 'forest'], countdowns: ['pink', 'watch'],
  review: ['purple', 'stars'], habits: ['green', 'forest'], trackers: ['teal', 'peak'],
  finance: ['green', 'city'], subscriptions: ['purple', 'bokeh'], energy: ['yellow', 'bulbs'], wishlist: ['pink', 'origami'],
  fitness: ['red', 'track'],
  house: ['yellow', 'bulbs'], recipes: ['orange', 'salt'], shopping: ['green', 'fruit'], maintenance: ['grey', 'wheel'], renewals: ['blue', 'road'],
  notes: ['yellow', 'manuscript'], lists: ['teal', 'coffee'], bookmarks: ['red', 'book'], research: ['blue', 'library'],
  connections: ['teal', 'earth'], preferences: ['grey'], deleted: ['grey'], archive: ['grey'],
};
/** A CSS colour for a page, such as `var(--green)` for Finance. */
export const tintOf = (page: string) => `var(--${LOOKS[page]?.[0] ?? 'blue'})`;
export const photoOf = (page: string) => LOOKS[page]?.[1];
