/** Icons a person can pick for an area. Saved by name. */

export const AREA_ICONS: Record<string, { label: string; art: string; /** What stands for it on the island. */ place: string }> = {
  work: { label: 'Briefcase', art: 'briefcase', place: 'a clock tower' },
  book: { label: 'Book', art: 'book-open', place: 'a library' },
  heart: { label: 'Heart', art: 'heart', place: 'a gym' },
  people: { label: 'People', art: 'users', place: 'two cottages' },
  coin: { label: 'Coin', art: 'coins', place: 'a petrol station' },
  hill: { label: 'Mountain', art: 'mountain', place: 'a tent by a fire' },
  brush: { label: 'Brush', art: 'palette', place: 'a windmill' },
  home: { label: 'Home', art: 'home', place: 'a block of flats' },
  star: { label: 'Star', art: 'star', place: 'a small castle' },
};
export const areaIcon = (name: string) => (AREA_ICONS[name] ?? AREA_ICONS.star).art;
export const STARTERS: [string, string][] = [['Career', 'work'], ['Education', 'book'], ['Health', 'heart'], ['Relationships', 'people'], ['Money', 'coin'], ['Home', 'home'], ['Creativity', 'brush'], ['Adventure', 'hill']];
