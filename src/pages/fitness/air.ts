/**
 * The weather at the time of an outdoor run, from Open-Meteo. It is asked about the town chosen for the forecast and the day only:
 * never the route, where it started, or that it was a run. Kept on this device, as the past does not change.
 */
import { signal } from '@preact/signals';
import { daysBetween, today, type Day } from '../../core/dates';
import { setting } from '../../core/settings';
import type { Rec } from '../../core/store';
import { online } from '../../weather/data';
import type { Air } from './compare';
import type { Workout } from './data';

const SAVED = 'past-weather';
type Hours = (Air | null)[];
const load = (): Record<string, Hours> => { try { return JSON.parse(localStorage.getItem(SAVED) ?? '{}') ?? {}; } catch { return {}; } };
const kept = signal<Record<string, Hours>>(typeof localStorage === 'undefined' ? {} : load());
const asked = new Set<string>();
const keyOf = (day: Day) => { const p = setting('weatherPlace'); return `${p.lat},${p.lon} ${day}`; };
export const airAt = (w: Rec<Workout>): Air | null => (w.data.time ? kept.value[keyOf(w.data.day)]?.[+w.data.time.slice(0, 2)] ?? null : null);

export const readHours = (j: any): Hours => {
  const h = j?.hourly;
  if (!Array.isArray(h?.time)) throw new Error('The weather service sent something unexpected.');
  return h.time.map((_: unknown, i: number) => (Number.isFinite(h.temperature_2m?.[i]) ? { temp: h.temperature_2m[i], wind: h.wind_speed_10m?.[i] ?? 0, rain: h.precipitation?.[i] ?? 0 } : null));
};
/** Fetches the days not known yet, one at a time. A day that fails is left for the next visit. */
export const wantAir = async (list: readonly Rec<Workout>[]) => {
  if (!online) return;
  const p = setting('weatherPlace');
  for (const { data: w } of list) {
    const key = keyOf(w.day), age = daysBetween(w.day, today.peek());
    if (!w.time || kept.peek()[key] || asked.has(key)) continue;
    asked.add(key);
    try {
      const q = new URLSearchParams({ latitude: String(p.lat), longitude: String(p.lon), timezone: p.zone, wind_speed_unit: 'mph', start_date: w.day, end_date: w.day, hourly: 'temperature_2m,wind_speed_10m,precipitation' });
      // The record of the past runs about five days behind, and the forecast service keeps the last three months.
      const res = await fetch(`${age <= 60 ? 'https://api.open-meteo.com/v1/forecast' : 'https://archive-api.open-meteo.com/v1/archive'}?${q}`, { signal: AbortSignal.timeout(15e3), referrerPolicy: 'no-referrer', credentials: 'omit' });
      if (!res.ok) continue;
      const hours = readHours(await res.json());
      // Today is still partly a forecast, so it is used now and asked for again next time.
      kept.value = { ...kept.peek(), [key]: hours };
      if (age > 0) try { localStorage.setItem(SAVED, JSON.stringify({ ...load(), [key]: hours })); } catch { /* only a convenience */ }
    } catch { /* The comparison works without it. */ }
  }
};
