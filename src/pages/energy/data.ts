/** What the smart meter measured, one record per day and fuel. Written only by supabase/functions/links/bright.ts. */
import { addDays, addMonths, daysBetween, monthStart, type Day } from '../../core/dates';
import { collection } from '../../core/store';
import { between, type Entry } from '../finance/data';
import type { Pence } from '../finance/money';

export type Fuel = 'elec' | 'gas';
export interface EnergyDay {
  day: Day; fuel: Fuel; kwh: number;
  /** Bright's estimate from the tariff it holds, or null when it has none. */
  pence: number | null;
  /** kWh in each hour of the day. Null where no reading has arrived. */
  hours: (number | null)[];
  /** How many of the day's 48 half-hours have arrived. */
  slots: number;
}
export const days = collection<EnergyDay>('energy-day');
export const FUEL: Record<Fuel, string> = { elec: 'Electricity', gas: 'Gas' };
export const kwh = (n: number) => `${n.toLocaleString('en-GB', n < 10 ? { minimumFractionDigits: 1, maximumFractionDigits: 1 } : { maximumFractionDigits: 0 })} kWh`;
/** A day in spring has only 46 half-hours. */
export const whole = (d: EnergyDay) => d.slots >= 46;

export const fuels = (list: readonly EnergyDay[]): Fuel[] => (['elec', 'gas'] as const).filter(f => list.some(d => d.fuel === f));
export interface Month { month: Day; elec: number | null; gas: number | null; cost: Pence | null; paid: Pence | null; /** Days some of the readings are missing for. */ missing: number }

const SUPPLIER = /^(e ?on|octopus|british gas|edf|ovo|scottish ?power|utilita|so energy|utility warehouse|good energy|ecotricity|outfox|fuse energy|rebel energy|boost power|home energy)\b/;
/** Payments to an energy supplier, with any refunds taken off. */
export const energyPayments = (from: Day, to: Day): Entry[] => between(from, to).filter(t => t.kind === 'spend' && SUPPLIER.test(t.key));

/** Newest first, from the first month with anything in it. `paid` is what left the bank in that month, which is not always for the same month's energy. */
export const byMonth = (list: readonly EnergyDay[], payments: readonly { day: Day; amount: Pence }[], t: Day, count = 13): Month[] => {
  const out: Month[] = [];
  for (let n = 0; n < count; n++) {
    const month = addMonths(monthStart(t), -n), next = addMonths(month, 1), key = month.slice(0, 7);
    const here = list.filter(d => d.day.startsWith(key)), pays = payments.filter(p => p.day.startsWith(key));
    const use = (f: Fuel) => { const l = here.filter(d => d.fuel === f); return l.length ? l.reduce((s, d) => s + d.kwh, 0) : null; };
    const costs = here.filter(d => d.pence !== null);
    const length = daysBetween(month, next > t ? t : next);
    const missing = here.length ? Math.max(0, ...fuels(here).map(f => length - here.filter(d => d.fuel === f && whole(d) && d.day < t).length)) : 0;
    out.push({ month, elec: use('elec'), gas: use('gas'), cost: costs.length ? costs.reduce((s, d) => s + d.pence!, 0) : null, paid: pays.length ? -pays.reduce((s, p) => s + p.amount, 0) : null, missing });
  }
  while (out.length && [out.at(-1)!.elec, out.at(-1)!.gas, out.at(-1)!.paid].every(v => v === null)) out.pop();
  return out;
};

/** The average of each fuel's whole days in the four weeks before `t`. Null under a week of them. */
export const usual = (list: readonly EnergyDay[], t: Day, of: (d: EnergyDay) => number | null): number | null => {
  const from = addDays(t, -28);
  let total = 0, any = false;
  for (const f of fuels(list)) {
    const v = list.filter(d => d.fuel === f && d.day >= from && d.day < t && whole(d)).map(of).filter(v => v !== null);
    if (v.length < 7) continue;
    any = true;
    total += v.reduce((a, b) => a + b, 0) / v.length;
  }
  return any ? total : null;
};
/** The whole month's cost if the days still to come, and any without readings, are like the last four weeks. */
export const onCourse = (list: readonly EnergyDay[], t: Day): Pence | null => {
  const start = monthStart(t), length = daysBetween(start, addMonths(start, 1));
  let total = 0, any = false;
  for (const f of fuels(list)) {
    const mine = list.filter(d => d.fuel === f), day = usual(mine, t, d => d.pence);
    if (day === null) continue;
    any = true;
    const known = mine.filter(d => d.day >= start && d.day < t && whole(d) && d.pence !== null);
    total += known.reduce((s, d) => s + d.pence!, 0) + (length - known.length) * day;
  }
  return any ? Math.round(total) : null;
};
/** Average kWh in each hour over the last four weeks. */
export const hourly = (list: readonly EnergyDay[], fuel: Fuel, t: Day): number[] | null => {
  const l = list.filter(d => d.fuel === fuel && d.day >= addDays(t, -28) && d.day < t && whole(d));
  return l.length < 7 ? null : Array.from({ length: 24 }, (_, h) => l.reduce((s, d) => s + (d.hours[h] ?? 0), 0) / l.length);
};
/** The newest day with all its readings in. */
export const latest = (list: readonly EnergyDay[], t: Day): { day: Day; kwh: number; pence: Pence | null } | null => {
  const day = list.filter(d => d.day < t && whole(d)).map(d => d.day).sort().at(-1);
  if (!day) return null;
  const on = list.filter(d => d.day === day);
  return { day, kwh: on.reduce((s, d) => s + d.kwh, 0), pence: on.every(d => d.pence === null) ? null : on.reduce((s, d) => s + (d.pence ?? 0), 0) };
};
