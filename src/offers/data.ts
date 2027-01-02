/** What an empty page could be filled with from the rest of the dashboard. Nothing is added until it is tapped. */
import { addDays, fmtFull, type Day, type Repeat } from '../core/dates';
import { setting, setSetting } from '../core/settings';
import { bucket, findAlike } from '../pages/bucket/data';
import { liveArea } from '../pages/areas/data';
import { soundsLikeShift } from '../briefing/data';
import { events, googleEvents } from '../pages/calendar/data';
import { countdowns } from '../pages/countdowns/data';
import { openGoals } from '../pages/goals/data';
import { status } from '../pages/connections/data';
import { renewals, type SortId } from '../pages/renewals/data';
import { active, nextRenewal } from '../pages/subscriptions/data';

export interface Offer<T = unknown> { key: string; name: string; note: string; data: T }
const left = <T,>(list: Offer<T>[]) => list.filter(o => !setting('offersOff').includes(o.key));
export const turnDown = (...keys: string[]) => {
  const was = setting('offersOff');
  setSetting('offersOff', [...new Set([...was, ...keys])]);
  return () => setSetting('offersOff', was);
};

/* ---------- Renewals, from subscriptions and bills ---------- */
const COVER = /insur|assurance|\bmutual\b|warrant|\bcover\b|\btv licen|breakdown|\bdvla\b/i;
const sortFor = (name: string): SortId => (/\b(pet|animal)/i.test(name) ? 'pet-insurance' : /\b(car|motor|vehicle)/i.test(name) ? 'car-insurance' : /\b(home|house|contents|building)/i.test(name) ? 'home-insurance' : /travel/i.test(name) ? 'travel-insurance' : /warrant/i.test(name) ? 'warranty' : /dvla/i.test(name) ? 'tax' : 'other');
/** `expires` is empty when the payments do not say when it ends, as with one paid monthly. */
export const renewalOffers = (t: Day): Offer<{ sort: SortId; title: string; provider: string; expires: Day }>[] => left(active().filter(s => COVER.test(s.data.name) && !renewals.all.some(r => r.data.provider === s.data.name)).map(s => {
  const yearly = s.data.repeat.unit === 'year' || (s.data.repeat.unit === 'month' && s.data.repeat.every >= 12), expires = (yearly && nextRenewal(s.data, t)) || '';
  return { key: `renewal:${s.id}`, name: s.data.name, note: expires ? `Paid yearly, next on ${fmtFull(expires)}` : 'Paid monthly. You will be asked when it runs out', data: { sort: sortFor(s.data.name), title: s.data.name, provider: s.data.name, expires } };
}));

/* ---------- Countdowns, from both calendars ---------- */
const SPECIAL = /birthday|anniversary|holiday|\btrip\b|flight|wedding|concert|\bgig\b|festival|party|\bexam|\brace\b|marathon|half term|graduat/i;
export const countdownOffers = (t: Day, most = 8): Offer<{ title: string; day: Day; time: string | null; repeat: Repeat | null }>[] => {
  const end = addDays(t, 366), have = new Set(countdowns.all.map(c => c.data.title.toLowerCase()));
  const all = [
    // Something in his own calendar that comes round weekly is routine, and a shift is work.
    ...events.all.filter(r => !r.data.shift && !soundsLikeShift(r.data.title) && !r.data.repeat && r.data.day > t && (SPECIAL.test(r.data.title) || r.data.day <= addDays(t, 120))).map(r => ({ id: r.id, title: r.data.title, day: r.data.day, time: r.data.time })),
    ...googleEvents.all.filter(r => SPECIAL.test(r.data.title) || SPECIAL.test(r.data.calName)).flatMap(r => { const next = r.data.at.filter(a => a[0] > t && a[0] <= end).sort((a, b) => a[0].localeCompare(b[0]))[0]; return next ? [{ id: r.id, title: r.data.title, day: next[0], time: next[1] }] : []; }),
  ].filter(x => x.title.trim() && !have.has(x.title.toLowerCase())).sort((a, b) => a.day.localeCompare(b.day));
  const first = all.filter((x, i) => all.findIndex(y => y.title === x.title) === i);
  return left(first.map(x => ({ key: `countdown:${x.title.toLowerCase()}`, name: x.title, note: fmtFull(x.day), data: { title: x.title, day: x.day, time: x.time, repeat: /birthday|anniversary/i.test(x.title) ? { every: 1, unit: 'year' as const } : null } }))).slice(0, most);
};

/* ---------- Bucket list, from goals ---------- */
const DREAM = /\b(travel|visit|trip|sail|climb|dive|skydiv|fly to|road ?trip|northern lights)/i, FUN = /hobb|adventur|travel|dream|fun\b/i;
export const bucketOffers = (): Offer<{ title: string; category: string; target: Day | null; notes: string }>[] => left(openGoals().filter(g => (DREAM.test(g.data.title) || FUN.test(liveArea(g.data.area)?.data.name ?? '')) && !findAlike(g.data.title)).map(g => ({
  key: `bucket:${g.id}`, name: g.data.title, note: 'One of your goals. It stays there too', data: { title: g.data.title, category: DREAM.test(g.data.title) ? 'Travel' : '', target: g.data.target, notes: g.data.why },
})));
export const noBucket = () => !bucket.all.length;

/* ---------- Google calendars that are switched off ---------- */
export const calendarOffers = (): Offer<string>[] => left((status('google')?.info.calendars ?? []).filter(c => !c.on && !/holidays in|week numbers|^life dashboard$/i.test(c.name)).map(c => ({ key: `calendar:${c.id}`, name: c.name, note: 'Switched off, so what is in it does not show', data: c.id })));
