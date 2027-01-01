import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { wipeDevice } from '../src/core/store';
import type { FeedItem } from '../src/core/feed';
import { eventDates, events } from '../src/pages/calendar/data';
import { addRun, asRun, briefFrom, changeRun, dropRun, hoursOn, runs, soundsLikeShift } from '../src/briefing/data';
import { clockIn, current, describe, outlook, phase, readForecast, type Forecast } from '../src/weather/data';
import { DEFAULTS } from '../src/core/settings';

beforeEach(wipeDevice);
const T = '2027-01-04';
const item = (page: string, x: Partial<FeedItem>) => ({ id: x.title, day: T, title: '', page: { id: page }, ...x }) as FeedItem;

test('shifts are told apart from other events', () => {
  for (const t of ['Late shift', 'Early', 'nights', 'Work', 'On call', 'Work 9-5', 'Day Shift (DC)']) expect(soundsLikeShift(t), t).toBe(true);
  for (const t of ['Late lunch', 'Night out', 'Workshop', 'Day trip', 'Quiz night', 'Birthday']) expect(soundsLikeShift(t), t).toBe(false);
});
test('four nights on and four off comes round again, over midnight', () => {
  const added = addRun({ name: 'DPD', first: T, start: '19:00', end: '07:00', days: 4, every: 8 });
  expect(eventDates(T, '2027-01-19').filter(d => d.day >= T).map(d => d.day.slice(8))).toEqual(['04', '12', '05', '13', '06', '14', '07', '15']);
  const on = (day: string) => briefFrom(eventDates(day, day).map(d => item('calendar', d)), day);
  expect(on('2027-01-07').shifts.map(s => hoursOn(s, '2027-01-07'))).toContain('19:00 to 07:00 tomorrow');
  expect(on('2027-01-08').shifts.map(s => hoursOn(s, '2027-01-08'))).toEqual(['until 07:00']);
  expect(on('2027-01-09').shifts).toEqual([]);
  expect(runs().map(r => r.list.length)).toEqual([4]);
  dropRun(added);
  expect(events.all).toEqual([]);
});
test('a run of shifts can be renamed, retimed, moved and put back', () => {
  addRun({ name: 'Late', first: '2030-01-07', start: '14:00', end: '22:00', days: 3, every: null });
  const now = () => runs()[0], days = () => now().list.map(e => e.data.day);
  events.patch(now().list[2].id, { day: '2030-01-12' });
  changeRun(now().group, now().list, { ...asRun(now().list), name: 'Nights', start: '22:00', end: '06:00' });
  expect(days()).toEqual(['2030-01-07', '2030-01-08', '2030-01-12']);
  expect(now().list[2].data).toMatchObject({ title: 'Nights', time: '22:00', endDay: '2030-01-13' });
  const back = changeRun(now().group, now().list, { ...asRun(now().list), first: '2030-02-01', days: 2 });
  expect(days()).toEqual(['2030-02-01', '2030-02-02']);
  back();
  expect(days()).toEqual(['2030-01-07', '2030-01-08', '2030-01-12']);
  changeRun(now().group, now().list, { ...asRun(now().list), days: 4 });
  expect(days()).toEqual(['2030-01-07', '2030-01-08', '2030-01-09', '2030-01-10']);
});
test('each thing lands in its own part of the briefing', () => {
  const b = briefFrom([
    item('subscriptions', { title: 'Rent', day: '2027-01-01', mustDo: true }), item('subscriptions', { title: 'Paid', day: '2027-01-02', mustDo: true, done: true }),
    item('subscriptions', { title: 'Netflix' }), item('finance', { title: 'Pay day: Work' }), item('finance', { title: 'Savings goal: Car' }),
    item('fitness', { title: 'Easy run' }), item('fitness', { title: 'Goal: 5k' }), item('calendar', { title: 'Dentist', time: '10:00' }), item('calendar', { title: 'Trip', day: '2027-01-02', endDay: '2027-01-06' }),
    item('calendar', { title: 'Late shift', day: '2027-01-06' }), item('fitness', { title: 'Long run', day: '2027-01-10' }), item('todo', { title: 'Task' }),
  ], T);
  const names = (l: FeedItem[]) => l.map(i => i.title);
  expect([names(b.bills), names(b.late), names(b.workouts), names(b.events), names(b.shifts)]).toEqual([['Netflix'], ['Rent'], ['Easy run'], ['Dentist', 'Trip'], []]);
  expect([b.nextShift?.title, b.nextWorkout?.title, b.nextBill]).toEqual(['Late shift', 'Long run', null]);
});

const place = DEFAULTS.weatherPlace, H = 3600, start = Date.UTC(2027, 0, 4) / 1e3;
const sample = (rain: (h: number) => number): Forecast => readForecast({
  current: { temperature_2m: 2.9, apparent_temperature: -0.6, weather_code: 3, is_day: 1, wind_speed_10m: 5 },
  hourly: { time: Array.from({ length: 48 }, (_, i) => start + i * H), temperature_2m: Array(48).fill(4), weather_code: Array.from({ length: 48 }, (_, i) => (rain(i) ? 61 : 2)), is_day: Array(48).fill(1), precipitation_probability: Array.from({ length: 48 }, (_, i) => rain(i)) },
  daily: { time: [start, start + 24 * H], weather_code: [61, 3], temperature_2m_max: [5, 6], temperature_2m_min: [1, 2], sunrise: [start + 8.7 * H, start + 32.7 * H], sunset: [start + 15.9 * H, start + 39.9 * H], precipitation_probability_max: [80, 0] },
}, place, (start + 9 * H) * 1e3);
const at = (h: number) => (start + h * H) * 1e3;

test('the outlook says when rain starts or stops', () => {
  expect(outlook(sample(h => (h >= 16 ? 80 : 0)), at(9), place.zone)).toBe('Rain likely from 16:00');
  expect(outlook(sample(h => (h < 12 ? 80 : 0)), at(9.5), place.zone)).toBe('Rain likely until 12:00');
  expect(outlook(sample(() => 0), at(9), place.zone)).toBe('Staying dry today');
  expect(outlook(sample(() => 90), at(9), place.zone)).toBe('Rain on and off for the rest of today');
});
test('an old forecast is read by the hour, and runs out', () => {
  const f = sample(() => 0);
  expect(current(f, at(9.5))?.temp).toBe(2.9);
  expect(current(f, at(20))).toEqual({ temp: 4, feels: null, code: 2, day: true });
  expect(current(f, at(60))).toBe(null);
  expect([phase(f, at(3)), phase(f, at(8.6)), phase(f, at(12)), phase(f, at(16)), phase(f, at(20))]).toEqual(['night', 'dawn', 'day', 'dusk', 'night']);
  expect([describe(0).text, describe(0, false).text, describe(1234).sort]).toEqual(['Sunny', 'Clear', 'cloud']);
  expect(clockIn(at(12), 'Asia/Tokyo')).toBe('21:00');
});
