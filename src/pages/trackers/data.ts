/** Things a person chose to keep track of themselves. An entry is one answer on one day. */
import { collection, getRec, purge, type Rec } from '../../core/store';
import { byOrder, nextOrder, type Ordered } from '../../core/order';
import { addDays, daysBetween, fmtShort, relative, today, type Day } from '../../core/dates';
import { ended, lastDays, spanText, within, type Ask, type Reply } from '../../core/ask';
import { toast } from '../../core/ui';
import { go } from '../../core/nav';
import { money, parseMoney } from '../finance/money';

export type Kind = 'number' | 'yesno' | 'score' | 'money' | 'words';
export const KINDS: Record<Kind, [string, string]> = {
  number: ['A number', 'Cups of coffee, pages read, blood pressure'], yesno: ['Yes or no', 'Took my tablets, had a headache'],
  score: ['A score', 'Mood, energy, pain'], money: ['Money', 'Tips, petrol, the coffee jar'], words: ['Words', 'What made me laugh today'],
};
export interface Tracker extends Ordered {
  name: string; icon: string; kind: Kind;
  /** What a number counts, such as "cups". */
  unit: string;
  /** The top of a score. */
  top: number;
  /** Several entries on one day are added up. Otherwise the latest one counts. */
  adds: boolean;
  /** A line to aim for, drawn on the chart. Money is in pence. */
  aim: number | null;
  /** It has a card on Home. */
  home: boolean;
  /** It is one of the daily questions on Home until it is answered. */
  ask: boolean;
}
/** `value` is 1 or 0 for yes or no, and pence for money. Words have none. */
export interface Entry { tracker: string; day: Day; value: number | null; text: string }
export const trackers = collection<Tracker>('tracker');
export const entries = collection<Entry>('tracker-entry');

export const sorted = () => [...trackers.all].sort(byOrder);
export const addTracker = (d: Partial<Tracker> & { name: string }) => trackers.add({ icon: 'chart-line', kind: 'number', unit: '', top: 5, adds: false, aim: null, home: true, ask: false, order: nextOrder(trackers.all), ...d, name: d.name.trim() });
/** Oldest first. Two on one day stay in the order they were written. */
export const entriesOf = (id: string) => entries.all.filter(e => e.data.tracker === id).sort((a, b) => a.data.day.localeCompare(b.data.day) || a.createdAt - b.createdAt);

const num = (n: number) => n.toLocaleString('en-GB', { maximumFractionDigits: 2 });
export const say = (t: Tracker, v: number): string => (t.kind === 'money' ? money(v) : t.kind === 'yesno' ? (v ? 'Yes' : 'No') : t.kind === 'score' ? `${num(v)} of ${t.top}` : `${num(v)}${t.unit ? ` ${t.unit}` : ''}`);
export const sayEntry = (t: Tracker, e: Entry) => (t.kind === 'words' ? e.text : say(t, e.value ?? 0));
/** What was typed, as a value, or null when it makes no sense for this tracker. */
export const readValue = (t: Tracker, typed: string): { value: number | null; text: string } | null => {
  const s = typed.trim();
  if (!s) return null;
  if (t.kind === 'words') return { value: null, text: s };
  if (t.kind === 'money') { const p = parseMoney(s); return p === null ? null : { value: p, text: '' }; }
  if (t.kind === 'yesno') return /^(y|yes|done|1)$/i.test(s) ? { value: 1, text: '' } : /^(n|no|not|0)$/i.test(s) ? { value: 0, text: '' } : null;
  const n = Number(s.replace(/,/g, '').replace(/^(-?[\d.]+)\s*[a-z%°/ ]*$/i, '$1'));
  return !Number.isFinite(n) || (t.kind === 'score' && (n < 0 || n > t.top)) ? null : { value: n, text: '' };
};
/** One number a day: added up, or the last one written. */
export const byDay = (r: Rec<Tracker>): { day: Day; value: number }[] => {
  const m = new Map<Day, number>();
  for (const { data: e } of entriesOf(r.id)) if (e.value !== null) m.set(e.day, r.data.adds ? (m.get(e.day) ?? 0) + e.value : e.value);
  return [...m].map(([day, value]) => ({ day, value }));
};
export const write = (r: Rec<Tracker>, e: { value: number | null; text: string }, day: Day = today.peek()) => {
  // A yes or no is one answer a day, so a second one changes the first.
  const old = r.data.kind === 'yesno' ? entriesOf(r.id).filter(x => x.data.day === day).at(-1) : undefined;
  if (old) { const was = old.data; entries.patch(old.id, e); return () => { entries.patch(old.id, was); }; }
  const made = entries.add({ tracker: r.id, day, ...e });
  return () => { purge(made.id); };
};
export const writeAndSay = (r: Rec<Tracker>, e: { value: number | null; text: string }, day?: Day) => {
  const undo = write(r, e, day);
  toast(`${r.data.name}: ${sayEntry(r.data, { tracker: '', day: '', ...e })}`, { label: 'Undo', run: undo });
};
/** The line under the latest figure. */
export const summary = (r: Rec<Tracker>, t: Day, span = lastDays(t, 30)): string => {
  const d = r.data, l = byDay(r).filter(p => within(p.day, span)), n = daysBetween(span.from, span.to) + 1;
  if (d.kind === 'words') { const k = entriesOf(r.id).filter(e => within(e.data.day, span)).length; return `${k} ${k === 1 ? 'entry' : 'entries'} ${span.label}`; }
  if (!l.length) return `Nothing ${span.label}`;
  const sum = l.reduce((a, p) => a + p.value, 0);
  if (d.kind === 'yesno') return `Yes on ${sum} of ${l.length} ${l.length === 1 ? 'day' : 'days'} written down ${span.label}`;
  const mean = d.kind === 'money' ? Math.round(sum / l.length) : Math.round((sum / l.length) * 10) / 10;
  return d.adds || d.kind === 'money' ? `${say(d, sum)} ${span.label}${n > 1 ? `, ${say(d, mean)} on a day with any` : ''}` : `${say(d, mean)} on average ${span.label}`;
};
/** Deleting a tracker leaves its entries, so restoring it brings them back. Once it has gone for good, so do they. */
export const sweep = () => { const gone = entries.all.filter(r => getRec(r.data.tracker)?.purged).map(r => r.id); if (gone.length) purge(...gone); };
export const toRows = (r: Rec<Tracker>) => [['Date', r.data.name], ...entriesOf(r.id).map(e => [e.data.day, r.data.kind === 'words' ? e.data.text : r.data.kind === 'money' ? (e.data.value ?? 0) / 100 : r.data.kind === 'yesno' ? (e.data.value ? 'Yes' : 'No') : e.data.value])];

/** "mood 4" writes it down, "mood last month" sums it up. */
export const trackerAnswers = (q: Ask): Reply[] => sorted().flatMap((r): Reply[] => {
  const d = r.data, name = d.name.toLowerCase().replace(/[’'?!,]/g, '').trim(), at = ` ${q.text} `.indexOf(` ${name} `);
  if (at < 0) return [];
  const rest = `${q.text.slice(0, at)} ${q.text.slice(at + name.length)}`.replace(/^\s*(add|log|record|track)\b/, '').trim();
  const asked = /^(how|what|whats|when|which|average|total|show|my)\b/.test(rest) || !!q.span;
  const value = asked ? null : readValue(d, rest), last = entriesOf(r.id).at(-1), open = () => go('trackers', r.id);
  if (value) return [{ key: 'write', title: `Write down ${d.name}: ${sayEntry(d, { tracker: '', day: '', ...value })}`, why: 'For today', act: true, run: () => writeAndSay(r, value) }];
  const span = ended(q.span ?? lastDays(q.today, 30), q.today);
  return [{ key: 'sum', title: `${d.name}: ${summary(r, q.today, span).replace(/^./, c => c.toLowerCase())}`, why: last ? `Last one ${relative(last.data.day, q.today).toLowerCase()}, ${sayEntry(d, last.data)}. ${spanText(span)}` : 'Nothing written down yet', run: open }];
}).map((a, i) => ({ ...a, sure: true, key: `${a.key}:${i}` }));
export const latestText = (r: Rec<Tracker>, t: Day) => {
  const last = entriesOf(r.id).at(-1);
  if (!last) return null;
  const same = byDay(r).at(-1), value = r.data.kind === 'words' ? last.data.text : say(r.data, same!.value);
  return { value, when: last.data.day === t ? 'Today' : daysBetween(last.data.day, t) < 7 ? relative(last.data.day, t) : fmtShort(last.data.day) };
};
export const lastThirty = (r: Rec<Tracker>, t: Day, n = 30) => { const m = new Map(byDay(r).map(p => [p.day, p.value])); return Array.from({ length: n }, (_, i) => { const day = addDays(t, i - n + 1); return { day, value: m.get(day) ?? null }; }); };
