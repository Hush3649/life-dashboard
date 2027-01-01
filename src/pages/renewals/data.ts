import { allRecords, collection, getRec, purge, type Rec } from '../../core/store';
import { addDays, addMonths, daysBetween, fmtFull, type Day } from '../../core/dates';
import type { DateItem, Notice } from '../../core/registry';
import { addFile, files } from '../../core/files';
import { emit } from '../../core/bus';
import type { Tint } from '../../core/looks';

/** How the next end date follows from a renewal: on from the old one, from the day it is renewed, or the MOT's own rule. */
type Carry = 'end' | 'today' | 'mot';
export interface Sort { label: string; icon: string; tint: Tint; months: number; carry: Carry; leads: number[]; tip?: string; /** The tip is no use with fewer days left than this. */ tipUntil?: number; link?: string; /** It simply ends, so nothing chases him once it has. */ ends?: boolean }
/** The tips were checked on 1 January 2027, on GOV.UK, NHS, MoneySavingExpert and Which?. */
export const SORTS = {
  mot: { label: 'MOT', icon: 'car', tint: 'orange', months: 12, carry: 'mot', leads: [28, 7, 1], tip: 'You can have it done up to a month (minus a day) early and keep the same date next year.', link: 'https://www.gov.uk/getting-an-mot' },
  tax: { label: 'Vehicle tax', icon: 'receipt', tint: 'teal', months: 12, carry: 'end', leads: [14, 3], link: 'https://www.gov.uk/vehicle-tax' },
  'car-insurance': { label: 'Car insurance', icon: 'shield-check', tint: 'blue', months: 12, carry: 'end', leads: [28, 7, 1], tip: 'New quotes tend to be cheapest 22 to 26 days before it ends.', tipUntil: 20 },
  'home-insurance': { label: 'Home insurance', icon: 'umbrella', tint: 'green', months: 12, carry: 'end', leads: [28, 7, 1], tip: 'New quotes tend to be cheapest about 26 days before it ends.', tipUntil: 20 },
  'travel-insurance': { label: 'Travel insurance', icon: 'plane', tint: 'pink', months: 12, carry: 'end', leads: [28, 7] },
  'pet-insurance': { label: 'Pet insurance', icon: 'paw-print', tint: 'yellow', months: 12, carry: 'end', leads: [28, 7] },
  passport: { label: 'Passport', icon: 'book-open', tint: 'purple', months: 120, carry: 'today', leads: [270, 180, 90, 28], link: 'https://www.gov.uk/renew-adult-passport' },
  licence: { label: 'Driving licence', icon: 'id-card', tint: 'red', months: 120, carry: 'today', leads: [60, 28, 7], tip: 'The photocard has to be renewed every 10 years.', link: 'https://www.gov.uk/renew-driving-licence' },
  ghic: { label: 'Health card for travel (GHIC)', icon: 'heart-pulse', tint: 'teal', months: 60, carry: 'today', leads: [60, 14], tip: 'It is free from the NHS, and you can apply up to 9 months early.', link: 'https://www.nhs.uk/ghic' },
  certificate: { label: 'Certificate or registration', icon: 'badge-check', tint: 'green', months: 12, carry: 'end', leads: [60, 28, 7] },
  warranty: { label: 'Warranty', icon: 'receipt', tint: 'grey', months: 12, carry: 'end', leads: [28, 7], tip: 'Check for faults and claim before it ends.', ends: true },
  other: { label: 'Something else', icon: 'file', tint: 'grey', months: 12, carry: 'end', leads: [28, 7, 1] },
} satisfies Record<string, Sort>;
export type SortId = keyof typeof SORTS;
export const sortOf = (r: { sort: string }): Sort => SORTS[r.sort as SortId] ?? SORTS.other;

export interface Renewal {
  sort: SortId;
  title: string;
  /** The last day it is good for. */
  expires: Day;
  /** Days before that day to put a reminder in the inbox. Empty for none. */
  leads: number[];
  provider: string;
  /** Policy or document number. Deliberately left out of search. */
  reference: string;
  link: string;
  notes: string;
  file: { id: string; name: string; type: string } | null;
  /** The end date he has said is in hand, which quietens its reminders until that day has passed. */
  settled: Day | null;
  renewedOn: Day | null;
}
export const renewals = collection<Renewal>('renewal');
export const blankRenewal = (sort: SortId = 'mot'): Renewal => ({
  sort, title: sort === 'other' ? '' : SORTS[sort].label, expires: '', leads: SORTS[sort].leads, provider: '', reference: '', link: '', notes: '', file: null, settled: null, renewedOn: null,
});

/** `over`: run out. `now`: four weeks or less. `soon`: reminders have begun. `fine`: nothing to do, or in hand. */
export type Stage = 'over' | 'now' | 'soon' | 'fine';
export interface State { r: Rec<Renewal>; left: number; stage: Stage; inHand: boolean; /** How much of its time has gone, 0 to 1. */ used: number }
export const stateOf = (r: Rec<Renewal>, today: Day): State => {
  const d = r.data, left = daysBetween(today, d.expires), first = Math.max(-1, ...d.leads);
  const inHand = d.settled === d.expires && left >= 0;
  const from = [d.renewedOn ?? '', addMonths(d.expires, -sortOf(d).months)].sort()[1];
  const span = daysBetween(from, d.expires);
  return {
    r, left, inHand, stage: left < 0 ? 'over' : inHand || left > first ? 'fine' : left <= 28 ? 'now' : 'soon',
    used: left <= 0 || span <= 0 ? 1 : Math.max(0, Math.min(1, 1 - left / span)),
  };
};
export const allRenewals = (today: Day) => renewals.all.map(r => stateOf(r, today)).sort((a, b) => a.r.data.expires.localeCompare(b.r.data.expires) || a.r.data.title.localeCompare(b.r.data.title));

/** The likely new end date if it is renewed on `today`. He can change it. */
export const nextEnd = (d: Pick<Renewal, 'sort' | 'expires'>, today: Day): Day => {
  const s = sortOf(d);
  const keeps = s.carry === 'end' ? d.expires >= today : s.carry === 'mot' && d.expires >= today && today > addMonths(d.expires, -1);
  return keeps ? addMonths(d.expires, s.months) : addDays(addMonths(today, s.months), -1);
};
/** Returns a way to take it back. */
export const renew = (id: string, expires: Day, today: Day): (() => void) => {
  const r = renewals.get(id);
  if (!r) return () => {};
  const { expires: was, settled, renewedOn, title } = r.data;
  renewals.patch(id, { expires, settled: null, renewedOn: today });
  emit('activity', { type: 'renewal.done', label: title });
  return () => renewals.patch(id, { expires: was, settled, renewedOn });
};

/** Most of Europe wants three months left on a passport after the day you leave. */
export const europeUntil = (expires: Day) => addMonths(expires, -3);
export const tipFor = (d: Pick<Renewal, 'sort' | 'expires'>): string | undefined =>
  d.sort === 'passport' ? `Most of Europe wants 3 months left on it after the day you leave${d.expires ? `, so for trips there it is good until ${fmtFull(europeUntil(d.expires))}` : ''}.` : sortOf(d).tip;

/** Whether it is time to ask him to do something about it. */
export const pressing = (s: State) => (s.stage === 'over' && !sortOf(s.r.data).ends) || s.stage === 'now';
export const leftText = (left: number) =>
  left < -1 ? `Ran out ${-left} days ago` : left === -1 ? 'Ran out yesterday' : left === 0 ? 'Runs out today' : left === 1 ? 'Runs out tomorrow' : left <= 90 ? `${left} days left` : left < 730 ? `${Math.floor(left / 30.44)} months left` : `${Math.floor(left / 365.25)} years left`;

/** Inbox lines. These are not plain dated reminders because a passport needs its first one nine months ahead. */
export const renewalNotices = (today: Day): Notice[] => allRenewals(today).flatMap(({ r, left, inHand }) => {
  const d = r.data, lead = Math.min(...d.leads.filter(n => left <= n));
  if (!d.leads.length || inHand || (left < 0 && sortOf(d).ends) || (left >= 0 && !Number.isFinite(lead))) return [];
  const end = left < 0 ? 'late' : `r${lead}`;
  const words = left < 0 ? (left === -1 ? 'ran out yesterday' : `ran out ${-left} days ago`) : left === 0 ? 'runs out today' : left === 1 ? 'runs out tomorrow' : `runs out in ${left} days`;
  return [{ key: `${r.id}:${d.expires}:${end}`, title: `${d.title} ${words}`, body: `On ${fmtFull(d.expires)}`, since: left < 0 ? addDays(d.expires, 1) : addDays(d.expires, -lead), recordId: r.id }];
});
export const renewalDates = (from: Day, to: Day): DateItem[] =>
  renewals.all.filter(r => r.data.expires >= from && r.data.expires <= to).map(r => ({ id: r.id, title: `${r.data.title} runs out`, day: r.data.expires, note: r.data.notes || undefined, mustDo: r.data.leads.length > 0 && !sortOf(r.data).ends }));

/** Saves a scan, marked with the renewal it belongs to so that it can be cleared away with it. */
export const attachScan = async (renewal: string, f: File) => {
  const id = await addFile(f);
  files.patch(id, { renewal } as object);
  return { id, name: f.name, type: f.type };
};
/** Scans stay while their renewal is in recently deleted. Once it is gone forever, so are they. */
export const sweepScans = () =>
  purge(...allRecords().filter(r => r.kind === 'file' && !r.purged && r.data.renewal && getRec(r.data.renewal)?.purged).map(r => r.id));
