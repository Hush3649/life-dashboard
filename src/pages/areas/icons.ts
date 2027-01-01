/** Icons a person can pick for an area. Saved by name. */

export const AREA_ICONS: Record<string, { label: string; art: string }> = {
  work: { label: 'Briefcase', art: 'briefcase' },
  book: { label: 'Book', art: 'book-open' },
  heart: { label: 'Heart', art: 'heart' },
  people: { label: 'People', art: 'users' },
  coin: { label: 'Coin', art: 'coins' },
  hill: { label: 'Mountain', art: 'mountain' },
  brush: { label: 'Brush', art: 'palette' },
  home: { label: 'Home', art: 'home' },
  star: { label: 'Star', art: 'star' },
};
export const areaIcon = (name: string) => (AREA_ICONS[name] ?? AREA_ICONS.star).art;
export const STARTERS: [string, string][] = [['Career', 'work'], ['Education', 'book'], ['Health', 'heart'], ['Relationships', 'people'], ['Money', 'coin'], ['Home', 'home'], ['Creativity', 'brush'], ['Adventure', 'hill']];
