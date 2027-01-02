/**
 * Reads a question typed into search: which days it is about, and which words are left.
 * Each page answers for its own records with `answers` in its definePage.
 */
import { addDays, addMonths, fmtFull, fmtMonth, monthStart, weekStart, type Day } from './dates';

export interface Span { from: Day; to: Day; /** How it reads in the middle of a sentence, such as "last month". */ label: string }
export interface Ask {
  /** Everything typed, in small letters. */
  text: string;
  /** The days it names, or null. */
  span: Span | null;
  /** The words that are left once the days and the small words are gone. */
  words: string[];
  today: Day;
  /** True when any of these words was typed. Pass stems: "spen" finds spend, spent and spending. */
  has: (...stems: string[]) => boolean;
  /** What is left after these are taken out too. */
  without: (...stems: string[]) => string[];
}
export interface Reply {
  key: string;
  /** The answer itself, short: "£214.60 on groceries". */
  title: string;
  /** What it was worked out from. */
  why: string;
  run: () => void;
  /** Pressing it does something instead of opening a page. */
  act?: boolean;
  /** It names exactly what was asked about, so it goes above the rest. */
  sure?: boolean;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const monthAt = (w: string) => MONTHS.findIndex(m => m === w || (w.length >= 3 && w !== 'mar' && w !== 'may' && m.slice(0, w === 'sept' ? 4 : 3) === w) || (w === 'mar' && m === 'march'));
const SMALL = new Set('a an the i me my mine we our did do does have has had how much many what whats is are was were on in at for to of from and with this last get got been be it there any when whens where show tell total totals all ever so far since up amount number often long'.split(' '));

/** The days a question names, and the question without them. */
const spanIn = (q: string, t: Day): { span: Span | null; rest: string } => {
  const cut = (m: RegExpMatchArray, from: Day, to: Day, label: string) => ({ span: { from, to, label }, rest: `${q.slice(0, m.index)} ${q.slice(m.index! + m[0].length)}` });
  let m = q.match(/\b(today|yesterday)\b/);
  if (m) { const d = m[1] === 'today' ? t : addDays(t, -1); return cut(m, d, d, m[1]); }
  m = q.match(/\b(?:last|past|previous)\s+(\d{1,3})\s+(day|week|month|year)s?\b/);
  if (m) {
    const n = +m[1], from = m[2] === 'day' ? addDays(t, 1 - n) : m[2] === 'week' ? addDays(t, 1 - n * 7) : addDays(addMonths(t, -n * (m[2] === 'year' ? 12 : 1)), 1);
    return cut(m, from, t, `in the last ${n} ${m[2]}${n === 1 ? '' : 's'}`);
  }
  m = q.match(/\b(this|last|next)\s+(week|month|year)\b/);
  if (m) {
    const k = m[1] === 'this' ? 0 : m[1] === 'last' ? -1 : 1, whole = m[1] === 'this';
    // So far this week, month or year: later days have nothing in them yet, but plans do, so the end stays.
    const [from, to] = m[2] === 'week' ? [addDays(weekStart(t), 7 * k), addDays(weekStart(t), 7 * k + 6)]
      : m[2] === 'month' ? [addMonths(monthStart(t), k), addDays(addMonths(monthStart(t), k + 1), -1)]
      : [`${+t.slice(0, 4) + k}-01-01`, `${+t.slice(0, 4) + k}-12-31`];
    return cut(m, from, to, whole ? `this ${m[2]}` : m[0]);
  }
  for (const x of q.matchAll(/\b(in |during |for |since )?([a-z]{3,9})(?: (20\d\d))?\b/g)) {
    const at = monthAt(x[2]);
    // "May" and "march" are words too, so they need "in" or a year.
    if (at < 0 || ((at === 4 || at === 2) && !x[1] && !x[3])) continue;
    const year = x[3] ? +x[3] : +t.slice(0, 4) - (at + 1 > +t.slice(5, 7) ? 1 : 0), from = `${year}-${String(at + 1).padStart(2, '0')}-01`;
    return x[1] === 'since ' ? cut(x, from, t, `since ${fmtMonth(from)}`) : cut(x, from, addDays(addMonths(from, 1), -1), `in ${fmtMonth(from)}`);
  }
  m = q.match(/\b(?:in |during )?(20\d\d)\b/);
  if (m) return cut(m, `${m[1]}-01-01`, `${m[1]}-12-31`, `in ${m[1]}`);
  return { span: null, rest: q };
};

export const readAsk = (typed: string, t: Day): Ask => {
  const text = typed.toLowerCase().replace(/[’']/g, '').replace(/[?!,]/g, ' ').replace(/\s+/g, ' ').trim();
  const { span, rest } = spanIn(text, t), all = text.split(' ');
  const words = rest.split(/\s+/).filter(w => w && !SMALL.has(w));
  return {
    text, span, words, today: t,
    has: (...s) => s.some(x => (x.includes(' ') ? text.includes(x) : all.some(w => w.startsWith(x)))),
    without: (...s) => words.filter(w => !s.some(x => w.startsWith(x))),
  };
};
/** A span for an answer that was not told which days, such as the last 30. */
export const lastDays = (t: Day, n: number): Span => ({ from: addDays(t, 1 - n), to: t, label: `in the last ${n} days` });
export const within = (d: Day, s: Span) => d >= s.from && d <= s.to;
export const ended = (s: Span, t: Day): Span => (s.to > t ? { ...s, to: t } : s);
export const spanText = (s: Span) => (s.from === s.to ? fmtFull(s.from) : `${fmtFull(s.from)} to ${fmtFull(s.to)}`);
