/** The stops and stations someone has chosen. They are ordinary private records: nothing about them is in this repository. */
import { collection, type Rec } from '../../core/store';
import { byOrder, nextOrder } from '../../core/order';

export type Mode = 'bus' | 'tram' | 'rail';
export interface Stop {
  mode: Mode;
  /** The stop's national code, or the station's three letters. */
  code: string;
  name: string;
  /** A name of their own for it. */
  called?: string;
  /** Only these bus numbers. Empty means all. */
  lines: string[];
  /** Only trains that call at this station. */
  to?: { code: string; name: string } | null;
  home: boolean;
  order: number;
}
/** As sent by supabase/functions/departures/board.ts. */
export interface Departure {
  id: string; line: string; to: string; via?: string; due: number; at: number; live: boolean;
  state: 'on' | 'late' | 'unknown' | 'cancelled'; platform?: string; reason?: string;
}
export const stops = collection<Stop>('travel-stop');
export const allStops = () => [...stops.all].sort(byOrder);
export const nameOf = (s: Stop) => s.called || s.name;
export const ICON: Record<Mode, string> = { bus: 'bus', tram: 'tram', rail: 'train' };
export const TINT: Record<Mode, string> = { bus: 'var(--red)', tram: 'var(--teal)', rail: 'var(--blue)' };
export const boardKey = (s: Pick<Stop, 'mode' | 'code' | 'to'>) => `${s.mode === 'rail' ? 'rail' : 'bus'}:${s.code}:${s.mode === 'rail' ? s.to?.code ?? '' : ''}`;
export const addStop = (s: Omit<Stop, 'order'>): Rec<Stop> => stops.add({ ...s, order: nextOrder(stops.all) });

const MIN = 6e4;
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
export const clockOf = (ms: number) => clock.format(ms);
/** What is still to come, for the chosen lines. */
export const coming = (list: readonly Departure[], s: Pick<Stop, 'lines'>, at: number) => list.filter(d => d.at > at - MIN / 2 && (!s.lines.length || s.lines.includes(d.line)));
/** The big figure on a row: minutes when it is close, the time when it is not. */
export const wait = (d: Departure, at: number) => {
  if (d.state === 'cancelled' || d.state === 'unknown') return clockOf(d.due);
  const m = Math.floor((d.at - at) / MIN);
  return m < 1 ? 'Due' : m < 60 ? `${m} min` : clockOf(d.at);
};
export const say = (d: Departure): string => {
  if (d.state === 'cancelled') return 'Cancelled';
  if (d.state === 'unknown') return 'Delayed, no new time yet';
  if (d.state === 'late') return `${clockOf(d.due)}, now ${clockOf(d.at)}`;
  return `${clockOf(d.at)} ${d.live ? 'on time' : 'timetable'}`;
};

/* ---------- Finding a stop ---------- */
export interface Place { mode: Mode; code: string; name: string; lat: number; lon: number; sms: string }
export interface Spot { lat: number; lon: number }
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z\d ]+/g, '').replace(/\s+/g, ' ').trim();
/** Metres, good enough across a city. */
export const metres = (a: Spot, b: Spot) => Math.round(Math.hypot((a.lat - b.lat) * 111_320, (a.lon - b.lon) * 111_320 * Math.cos((a.lat * Math.PI) / 180)));
export const far = (m: number) => (m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);
/** Every word must start a word in the name. A stop number or a station's letters match too. With a position, the nearest come first. */
export const search = (places: readonly Place[], text: string, here: Spot | null, max = 30): Place[] => {
  const q = plain(text);
  if (!q && !here) return [];
  const words = q.split(' ').filter(Boolean);
  const hits = places.filter(p => {
    if (!words.length) return true;
    if (q === p.sms || q === p.code.toLowerCase()) return true;
    const name = ` ${plain(p.name)}`;
    return words.every(w => name.includes(` ${w}`));
  });
  const rank = (p: Place) => (q && (q === p.sms || q === p.code.toLowerCase()) ? 0 : q && plain(p.name) === q ? 1 : q && plain(p.name).startsWith(q) ? 2 : 3);
  return hits.sort((a, b) => (here ? metres(here, a) - metres(here, b) : rank(a) - rank(b) || a.name.localeCompare(b.name))).slice(0, max);
};
