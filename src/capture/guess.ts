/** Reads one typed or shared thought: the link, price and day in it, and which page it most likely belongs on. */
import { addDays, fromDay, type Day } from '../core/dates';
import { asLink, hostOf } from '../pages/bookmarks/data';
import { parsePrice } from '../pages/wishlist/data';

export type Place = 'todo' | 'note' | 'bookmark' | 'wish';
export interface Thought {
  /** The words without the link, on as many lines as they were written. */
  words: string;
  link: string | null;
}

const LINK = /https?:\/\/[^\s<>"]+/i;
/** Brackets and full stops after a link belong to the sentence, unless the bracket was opened inside the link. */
const trimLink = (s: string): string => {
  const extra = /[.,;:!?'’”]$/.test(s) || (s.endsWith(')') && s.split(')').length > s.split('(').length);
  return extra ? trimLink(s.slice(0, -1)) : s;
};
const tidy = (s: string) => s.split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();

export const readThought = (text: string): Thought => {
  const raw = text.match(LINK)?.[0];
  if (raw) {
    const link = trimLink(raw);
    const at = text.indexOf(link);
    // The brackets and full stop around the link go with it.
    return { link: asLink(link), words: tidy(`${text.slice(0, at).replace(/\($/, '')} ${text.slice(at + link.length).replace(/^[).,;:!?]+/, '')}`) };
  }
  // "monzo.com" on its own is an address too.
  const bare = asLink(text);
  return bare ? { link: bare, words: '' } : { link: null, words: tidy(text) };
};

/** "£12.50" anywhere in the words, in pence. */
export const priceIn = (words: string): number | null => {
  const m = words.match(/£\s?(\d[\d,]*(?:\.\d{1,2})?)(?!\d)/);
  return m ? parsePrice(m[1].replace(/,$/, '')) ?? null : null;
};
export const withoutPrice = (words: string) => tidy(words.replace(/(?:\s+(?:for|at|around|about))?\s*\(?£\s?\d[\d,]*(?:\.\d{1,2})?\)?/i, ' '));

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WHEN = new RegExp(`(?:^|\\s+)(?:(?:by|on|due|this)\\s+)?(today|tonight|tomorrow|${DAYS.join('|')})[.!]?$`, 'i');
/** A day named at the end of the first line, as in "ring the garage on Friday". The coming one is meant, never today. */
export const dayIn = (words: string, today: Day): { day: Day; words: string } | null => {
  const [first, ...rest] = words.split('\n');
  const m = first.match(WHEN);
  if (!m || !first.slice(0, m.index).trim()) return null;
  const w = m[1].toLowerCase();
  const day = w === 'today' || w === 'tonight' ? today : w === 'tomorrow' ? addDays(today, 1) : addDays(today, (DAYS.indexOf(w) - fromDay(today).getDay() + 6) % 7 + 1);
  return { day, words: [first.slice(0, m.index).trim(), ...rest].join('\n') };
};

const WISH = /^(?:i\s+)?(?:want|would (?:like|love)|wish|wishlist|save up for)\b/i;
const TASK = /^(?:to ?do|remember to|remind me to|need to|must|don['’]?t forget to|add|arrange|ask|book|buy|call|cancel|change|check|clean|collect|do|email|finish|fix|get|message|order|pay|phone|pick up|post|print|renew|reply|return|ring|send|sort|start|submit|take|text|tidy|update|wash|write)\b/i;
/** Only a first suggestion: the four choices are always on show, and one tap changes it. */
export const guess = (text: string, today: Day): Place => {
  const { words, link } = readThought(text);
  if (WISH.test(words) || (priceIn(words) !== null && !TASK.test(words))) return 'wish';
  if (link) return 'bookmark';
  return TASK.test(words) || dayIn(words, today) ? 'todo' : 'note';
};

/** What Android hands over. Apps put the link in any of the three, and often repeat the title in the text. */
export const fromShare = (query: string): string | null => {
  const q = new URLSearchParams(query);
  const [title, text, url] = ['title', 'text', 'url'].map(k => (q.get(k) ?? '').trim());
  const parts: string[] = [];
  for (const p of [title, text, url]) if (p && !parts.some(x => x.includes(p))) parts.push(p);
  // A title already inside the text says nothing new.
  const out = parts.filter((p, i) => !parts.some((x, j) => j !== i && x.includes(p)));
  return out.length ? out.join('\n') : q.has('capture') ? '' : null;
};
export const nameOf = (t: Thought) => t.words.split('\n')[0] || (t.link ? hostOf(t.link) : '');
export const restOf = (t: Thought) => t.words.split('\n').slice(1).join('\n').trim();
