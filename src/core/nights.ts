/** The nights the dark theme can show. Their colours live in styles/theme.css, pages/home/island.ts, pages/house/scene.ts and tools/street. */
import { signal } from '@preact/signals';
import { setting } from './settings';

export const NIGHTS = [
  { id: 'rain', name: 'Rain' }, { id: 'snow', name: 'Snow' }, { id: 'storm', name: 'Thunderstorm' }, { id: 'fog', name: 'Fog' }, { id: 'stars', name: 'Starry' },
  { id: 'aurora', name: 'Northern lights' }, { id: 'autumn', name: 'Autumn wind' }, { id: 'still', name: 'Still' },
] as const;
export type NightId = (typeof NIGHTS)[number]['id'];
/** The night that fits the weather outside. Filled in by weather/outside.tsx while the setting asks for it. */
export const outside = signal<NightId | null>(null);
/** The night on show. */
export const night = (): NightId => {
  const n = setting('night');
  return n === 'real' ? outside.value ?? 'rain' : NIGHTS.some(x => x.id === n) ? n : 'rain';
};
