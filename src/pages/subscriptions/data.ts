import { collection, type Rec } from '../../core/store';
import { addDays, daysBetween, describeRepeat, occurrences, today, type Day, type Repeat } from '../../core/dates';
import type { DateItem } from '../../core/registry';
import { emit } from '../../core/bus';
import { money, type Pence } from '../finance/money';

export interface Sub {
  name: string;
  /** A subscription can be questioned and cancelled. A bill, such as rent or council tax, is only planned for. */
  type: 'sub' | 'bill';
  price: Pence;
  /** A date it renews on. Every other renewal is counted from it. */
  day: Day;
  repeat: Repeat;
  method: string;
  /** Taken by itself (direct debit, card). When false, each one is ticked off by hand. */
  auto: boolean;
  /** For a bill paid by hand: the last due date that has been paid. */
  paidTo: Day | null;
  /** A finance category. */
  category: string;
  /** The website, used to find the logo. */
  site: string;
  /** An uploaded picture, which wins over one found online. */
  logo: string | null;
  /** Days before a renewal to remind, or null for never. */
  remind: number | null;
  notes: string;
  /** Renewal date for which "do you still use it?" was last answered. */
  askedFor: Day | null;
  /** When the person last said they still use it. */
  usedAt: Day | null;
  /** Said no, and it has not been cancelled yet. */
  toCancel: boolean;
  /** The day it was cancelled, or null while it is running. */
  ended: Day | null;
  /** Earlier prices, oldest first. */
  was: { price: Pence; until: Day }[];
  /** The last day of a free trial. The first charge is taken then, so `day` is the same. */
  trialEnds?: Day | null;
  /** How the shop is written on statements, when it was found there. */
  shop: string | null;
}
export const subs = collection<Sub>('subscription');
export const blankSub = (): Sub => ({
  name: '', type: 'sub', price: 0, day: today.peek(), repeat: { every: 1, unit: 'month' }, method: '', auto: true, paidTo: null, category: 'entertainment',
  site: '', logo: null, remind: 3, notes: '', askedFor: null, usedAt: null, toCancel: false, ended: null, was: [], shop: null,
});
export const addSub = (d: Partial<Sub> & { name: string }, id?: string) => subs.add({ ...blankSub(), paidTo: addDays(today.peek(), -1), ...d }, id);
export const onTrial = (s: Sub, t: Day) => !s.ended && !!s.trialEnds && s.trialEnds >= t;
export const active = () => subs.all.filter(r => !r.data.ended);
export const renewals = (s: Sub, from: Day, to: Day): Day[] => (s.ended ? [] : occurrences(s.day, s.repeat, from, to));
/** The next date still to come. A bill ticked off early or today has moved on to the one after. */
export const nextRenewal = (s: Sub, on: Day): Day | null => {
  const from = !s.auto && s.paidTo && s.paidTo >= on ? addDays(s.paidTo, 1) : on;
  return renewals(s, from, addDays(from, 366 * Math.max(1, s.repeat.every) + 31)).concat(s.day > from && !s.ended ? [s.day] : [])[0] ?? null;
};

const PER_YEAR = { day: 365, week: 52, month: 12, year: 1 };
export const timesAYear = (r: Repeat) => PER_YEAR[r.unit] / Math.max(1, r.every);
export const yearly = (s: Sub): Pence => Math.round(s.price * timesAYear(s.repeat));
export const monthly = (s: Sub): Pence => Math.round(yearly(s) / 12);
export const total = (list: readonly Rec<Sub>[], of: (s: Sub) => Pence) => list.reduce((n, r) => n + of(r.data), 0);
export const cycleName = (r: Repeat) => describeRepeat(r).replace('Every month', 'Monthly').replace('Every year', 'Yearly').replace('Every week', 'Weekly').replace('Every 3 months', 'Quarterly');

/** Due dates of a hand-paid bill that are still to pay, up to `to`. */
export const unpaid = (s: Sub, to: Day): Day[] => (s.auto || s.ended ? [] : renewals(s, s.paidTo ? addDays(s.paidTo, 1) : s.day, to));
export const setPaid = (id: string, day: Day, paid: boolean) => {
  const r = subs.get(id);
  if (!r) return;
  subs.patch(id, { paidTo: paid ? (r.data.paidTo && r.data.paidTo > day ? r.data.paidTo : day) : addDays(day, -1) });
  if (paid) emit('activity', { type: 'bill.paid', label: r.data.name });
};
export const subDates = (from: Day, to: Day): DateItem[] => subs.all.flatMap(r => {
  const s = r.data;
  const remind = s.remind === null ? undefined : [...new Set([0, s.remind])];
  return renewals(s, from, to).map(day => day === s.trialEnds ? {
    // Always early enough to cancel, whatever the reminder is set to.
    id: r.id, title: `${s.name} free trial ends, then ${money(s.price)} ${cycleName(s.repeat).toLowerCase()}`, day, remind: [...new Set([0, 1, 3, s.remind ?? 3])], note: 'Free trial', done: s.toCancel && day < today.peek(),
  } : ({
    id: r.id, title: `${s.name} ${money(s.price)}`, day, remind, note: s.type === 'bill' ? 'Bill' : 'Renews',
    ...(s.auto ? {} : { mustDo: true, done: !!s.paidTo && day <= s.paidTo, toggle: () => setPaid(r.id, day, !(s.paidTo && day <= s.paidTo)) }),
  }));
});

/** Subscriptions about to renew that have not been asked about for this renewal. Short cycles are asked about once in four weeks. */
export const toAsk = (t: Day): { rec: Rec<Sub>; day: Day }[] => active().flatMap(rec => {
  const s = rec.data;
  if (s.type === 'bill' || s.toCancel) return [];
  const day = nextRenewal(s, t);
  if (!day || daysBetween(t, day) > Math.max(s.remind ?? 3, onTrial(s, t) ? 3 : 1)) return [];
  if (s.askedFor && (s.askedFor >= day || daysBetween(s.askedFor, day) < 27)) return [];
  return [{ rec, day }];
}).sort((a, b) => a.day.localeCompare(b.day));
export const answerUse = (id: string, day: Day, answer: 'yes' | 'little' | 'no') => {
  subs.patch(id, { askedFor: day, ...(answer === 'yes' ? { usedAt: today.peek() } : {}), ...(answer === 'no' ? { toCancel: true } : {}) });
};
export const endSub = (id: string) => {
  subs.patch(id, { ended: today.peek(), toCancel: false });
  emit('activity', { type: 'subscription.cancelled', label: subs.get(id)?.data.name });
};
/** What the cancelled ones would have cost since they ended. */
export const savedSince = (t: Day) => subs.all.filter(r => r.data.ended).reduce((n, r) => n + r.data.price * occurrences(r.data.day, r.data.repeat, addDays(r.data.ended!, 1), t).length, 0);

/** Well-known services and their websites, so that a logo can be found from the name alone. */
const SITES: Record<string, string> = {
  netflix: 'netflix.com', spotify: 'spotify.com', 'disney': 'disneyplus.com', 'amazon prime': 'amazon.co.uk', 'prime video': 'primevideo.com', audible: 'audible.co.uk', amazon: 'amazon.co.uk',
  'apple music': 'apple.com', icloud: 'icloud.com', apple: 'apple.com', youtube: 'youtube.com', google: 'google.com', 'now tv': 'nowtv.com', 'sky mobile': 'sky.com', sky: 'sky.com', itvx: 'itv.com', 'paramount': 'paramountplus.com',
  dazn: 'dazn.com', crunchyroll: 'crunchyroll.com', xbox: 'xbox.com', playstation: 'playstation.com', nintendo: 'nintendo.com', steam: 'steampowered.com', twitch: 'twitch.tv', discord: 'discord.com',
  microsoft: 'microsoft.com', adobe: 'adobe.com', dropbox: 'dropbox.com', notion: 'notion.so', canva: 'canva.com', chatgpt: 'openai.com', openai: 'openai.com', claude: 'claude.ai', github: 'github.com', linkedin: 'linkedin.com',
  strava: 'strava.com', hevy: 'hevyapp.com', garmin: 'garmin.com', puregym: 'puregym.com', 'the gym': 'thegymgroup.com', 'jd gyms': 'jdgyms.co.uk', headspace: 'headspace.com', duolingo: 'duolingo.com', patreon: 'patreon.com', kindle: 'amazon.co.uk',
  ee: 'ee.co.uk', o2: 'o2.co.uk', vodafone: 'vodafone.co.uk', three: 'three.co.uk', giffgaff: 'giffgaff.com', voxi: 'voxi.co.uk', smarty: 'smarty.co.uk', lebara: 'lebara.co.uk', tesco: 'tesco.com', bt: 'bt.com', 'virgin media': 'virginmedia.com', talktalk: 'talktalk.co.uk', plusnet: 'plus.net', hyperoptic: 'hyperoptic.com',
  octopus: 'octopus.energy', 'british gas': 'britishgas.co.uk', edf: 'edfenergy.com', 'e.on': 'eonnext.com', ovo: 'ovoenergy.com', 'scottish power': 'scottishpower.co.uk', 'thames water': 'thameswater.co.uk', 'severn trent': 'stwater.co.uk', 'united utilities': 'unitedutilities.com',
  'tv licen': 'tvlicensing.co.uk', dvla: 'gov.uk', aviva: 'aviva.co.uk', admiral: 'admiral.com', rac: 'rac.co.uk', aa: 'theaa.com', monzo: 'monzo.com', hellofresh: 'hellofresh.co.uk', gousto: 'gousto.co.uk', deliveroo: 'deliveroo.co.uk', nordvpn: 'nordvpn.com', expressvpn: 'expressvpn.com', guardian: 'theguardian.com', 'national trust': 'nationaltrust.org.uk', costco: 'costco.co.uk',
};
const known = Object.keys(SITES).sort((a, b) => b.length - a.length);
export const guessSite = (name: string): string => {
  const n = ` ${name.toLowerCase().replace(/[^a-z0-9.]+/g, ' ')} `;
  // Whole words only, so that "Aaron's gym" is not the AA.
  const hit = known.find(k => n.includes(` ${k}${k.length > 7 ? '' : ' '}`));
  return hit ? SITES[hit] : n.match(/\b([a-z0-9-]+\.(?:co\.uk|org\.uk|com|net|org|io|tv|app|ai))\b/)?.[1] ?? '';
};
export const siteHost = (site: string): string => {
  try { const h = new URL(/^https?:/i.test(site) ? site : `https://${site}`).hostname; return h.includes('.') ? h.replace(/^www\./, '') : ''; } catch { return ''; }
};
