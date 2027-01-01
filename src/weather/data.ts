/** The forecast, from Open-Meteo: free, with no key. Only the chosen town's position is sent, and the last answer is kept on this device for when it is offline. */
import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { now, toDay, type Day } from '../core/dates';
import { setting } from '../core/settings';

export interface Place { name: string; region: string; lat: number; lon: number; zone: string }
export interface Hour { at: number; temp: number; code: number; day: boolean; rain: number }
export interface DayAhead { day: Day; code: number; high: number; low: number; rain: number; rise: number; set: number }
export interface Forecast { place: string; got: number; temp: number; feels: number; code: number; day: boolean; wind: number; hours: Hour[]; days: DayAhead[] }

/* ---------- What the numbers mean ---------- */
export type Sort = 'clear' | 'part' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'sleet' | 'snow' | 'storm';
/** World Meteorological Organization weather codes, in everyday words. */
const CODES: [number[], Sort, string][] = [
  [[0], 'clear', 'Clear'], [[1], 'part', 'Mostly clear'], [[2], 'part', 'Partly cloudy'], [[3], 'cloud', 'Cloudy'], [[45, 48], 'fog', 'Foggy'],
  [[51, 53, 55], 'drizzle', 'Drizzle'], [[56, 57, 66, 67], 'sleet', 'Freezing rain'], [[61], 'rain', 'Light rain'], [[63], 'rain', 'Rain'], [[65], 'rain', 'Heavy rain'],
  [[71], 'snow', 'Light snow'], [[73, 77], 'snow', 'Snow'], [[75], 'snow', 'Heavy snow'], [[80, 81], 'rain', 'Showers'], [[82], 'rain', 'Heavy showers'], [[85, 86], 'snow', 'Snow showers'],
  [[95, 96, 99], 'storm', 'Thunderstorms'],
];
export const describe = (code: number, day = true): { sort: Sort; text: string } => {
  const [, sort, text] = CODES.find(([c]) => c.includes(code)) ?? CODES[3];
  return { sort, text: day && code === 0 ? 'Sunny' : day && code === 1 ? 'Mostly sunny' : text };
};
const WET: Sort[] = ['drizzle', 'rain', 'sleet', 'snow', 'storm'];
const wet = (h: Hour) => h.rain >= 50 || (h.rain >= 35 && WET.includes(describe(h.code).sort));
export const clockIn = (ms: number, zone: string) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: zone }).format(ms);
const dayIn = (ms: number, zone: string): Day => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: zone }).format(ms);

const HOUR = 36e5;
export const hoursFrom = (f: Forecast, at: number) => f.hours.filter(h => h.at + HOUR > at);
/** The reading itself while it is fresh, and the forecast for this hour once it is old. Nothing once the forecast has run out. */
export const current = (f: Forecast, at: number) => {
  if (at - f.got < 1.5 * HOUR) return { temp: f.temp, feels: f.feels as number | null, code: f.code, day: f.day };
  const h = hoursFrom(f, at)[0];
  return h ? { temp: h.temp, feels: null, code: h.code, day: h.day } : null;
};
/** One short sentence on staying dry for the rest of the day. */
export const outlook = (f: Forecast, at: number, zone: string): string => {
  const today = dayIn(at, zone), hours = hoursFrom(f, at).filter(h => dayIn(h.at, zone) === today);
  if (!hours.length) return '';
  const first = hours.findIndex(wet);
  if (first < 0) return hours.length > 3 ? 'Staying dry today' : 'Staying dry tonight';
  const snow = describe(hours[first].code).sort === 'snow', what = snow ? 'Snow' : 'Rain';
  if (first > 0) return `${what} likely from ${clockIn(hours[first].at, zone)}`;
  const dry = hours.findIndex(h => !wet(h));
  return dry < 0 ? `${what} on and off for the rest of today` : `${what} likely until ${clockIn(hours[dry].at, zone)}`;
};
export type Phase = 'day' | 'night' | 'dawn' | 'dusk';
export const phase = (f: Forecast, at: number): Phase => {
  const near = 40 * 6e4;
  for (const d of f.days) {
    if (Math.abs(at - d.rise) < near) return 'dawn';
    if (Math.abs(at - d.set) < near) return 'dusk';
    if (at > d.rise && at < d.set) return 'day';
  }
  return 'night';
};

/* ---------- Fetching ---------- */
export const readForecast = (j: any, place: Place, got: number): Forecast => {
  const h = j.hourly, d = j.daily, c = j.current;
  const ok = [c?.temperature_2m, c?.weather_code, ...h.time, ...d.time].every(Number.isFinite) && h.time.length && d.time.length;
  if (!ok) throw new Error('The weather service sent something unexpected.');
  return {
    place: keyOf(place), got, temp: c.temperature_2m, feels: c.apparent_temperature, code: c.weather_code, day: !!c.is_day, wind: c.wind_speed_10m,
    hours: h.time.map((t: number, i: number) => ({ at: t * 1e3, temp: h.temperature_2m[i] ?? 0, code: h.weather_code[i] ?? 3, day: !!h.is_day[i], rain: h.precipitation_probability[i] ?? 0 })),
    days: d.time.map((t: number, i: number) => ({
      day: dayIn(t * 1e3, place.zone), code: d.weather_code[i] ?? 3, high: d.temperature_2m_max[i] ?? 0, low: d.temperature_2m_min[i] ?? 0,
      rain: d.precipitation_probability_max[i] ?? 0, rise: d.sunrise[i] * 1e3, set: d.sunset[i] * 1e3,
    })),
  };
};
const keyOf = (p: Place) => `${p.lat},${p.lon}`;
const ask = async (url: string) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(15e3), referrerPolicy: 'no-referrer', credentials: 'omit' });
  if (!res.ok) throw new Error('The weather service did not answer. Try again in a minute.');
  return res.json();
};
/** Only a copy with a real server behind it, or one built with VITE_WEATHER=on, calls outside. */
export const online = !!import.meta.env.VITE_WEATHER || /^https:/.test(import.meta.env.VITE_SUPABASE_URL ?? '');

const SAVED = 'weather', FRESH = 20 * 6e4, RETRY = 2 * 6e4;
const load = (): Forecast | null => { try { return JSON.parse(localStorage.getItem(SAVED) ?? 'null'); } catch { return null; } };
const kept = signal<Forecast | null>(typeof localStorage === 'undefined' ? null : load());
export const trouble = signal(false);
let busy = '', tried = 0, triedFor = '';
export const refresh = async (place: Place) => {
  const key = keyOf(place);
  if (!online || busy === key) return;
  busy = triedFor = key;
  tried = Date.now();
  try {
    const q = new URLSearchParams({
      latitude: String(place.lat), longitude: String(place.lon), timezone: place.zone, timeformat: 'unixtime', wind_speed_unit: 'mph', forecast_days: '6',
      current: 'temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m', hourly: 'temperature_2m,weather_code,is_day,precipitation_probability',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max',
    });
    const f = readForecast(await ask(`https://api.open-meteo.com/v1/forecast?${q}`), place, Date.now());
    if (keyOf(setting('weatherPlace')) !== key) return; // the place was changed meanwhile
    kept.value = f;
    trouble.value = false;
    try { localStorage.setItem(SAVED, JSON.stringify(f)); } catch { /* only a convenience */ }
  } catch { if (busy === key) trouble.value = true; } finally { if (busy === key) busy = ''; }
};
/** The forecast for the chosen place, kept fresh while a card that shows it is on screen. */
export const useForecast = (): { place: Place; forecast: Forecast | null } => {
  const place = setting('weatherPlace'), key = keyOf(place), t = now.value;
  const forecast = kept.value?.place === key ? kept.value : null;
  useEffect(() => {
    const look = () => {
      const f = kept.peek(), at = Date.now();
      if (document.visibilityState === 'visible' && !(f?.place === key && at - f.got < FRESH) && !(triedFor === key && at - tried < RETRY)) void refresh(place);
    };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [key, t]);
  return { place, forecast };
};

export const findPlaces = async (name: string): Promise<Place[]> => {
  const j = await ask(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name, count: '8', language: 'en', format: 'json' })}`);
  return (j.results ?? []).map((r: any) => ({ name: r.name, region: [...new Set([r.admin1, r.country])].filter(x => x && x !== r.name).join(', '), lat: r.latitude, lon: r.longitude, zone: r.timezone ?? 'Europe/London' }));
};
export const isToday = (d: DayAhead, at: number, zone: string) => d.day === dayIn(at, zone);
export const upcoming = (f: Forecast, at: number, zone: string) => f.days.filter(d => d.day >= dayIn(at, zone));
export const elsewhere = (at: number, zone: string) => clockIn(at, zone) !== clockIn(at, Intl.DateTimeFormat().resolvedOptions().timeZone) || dayIn(at, zone) !== toDay(new Date(at));
