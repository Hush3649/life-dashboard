/**
 * How a page joins the app. Make src/pages/<id>/index.tsx and default-export definePage({...}).
 * Nothing else needs editing: the sidebar, search, calendar, inbox, check-in cards,
 * recently deleted and home page all read from this registry.
 */
import type { ComponentType } from 'preact';
import type { Day } from './dates';
import type { Rec } from './store';
import type { Ask, Reply } from './ask';
import { signal } from '@preact/signals';
import { named } from './names';

/** Something with a date. Shown on the calendar, and in the inbox when `remind` is set. */
export interface DateItem {
  /** Stable for this item, usually the record id. */
  id: string;
  title: string;
  day: Day;
  endDay?: Day;
  /** HH:MM */
  time?: string;
  endTime?: string;
  note?: string;
  done?: boolean;
  /** It stays in the inbox as overdue until done. Use for tasks and bills, not for events. */
  mustDo?: boolean;
  /** Days before to remind, such as [0, 3]. */
  remind?: number[];
  /** Lets the calendar tick it off. */
  toggle?: () => void;
  /** What opens on tap. Left out, the app opens the page with this record focused. */
  open?: () => void;
}
/** Something under way that ends on a day, such as a goal or a plan. The Countdowns page shows them all. */
export interface Ending { id: string; title: string; from: Day; to: Day }
/** A custom inbox line, for reminders that are not simply "a date is near". */
export interface Notice { key: string; title: string; body?: string; since: Day; recordId?: string }

export type Answer = string | number;
export interface CheckIn {
  /** Stable for the day, such as `sleep` or `bill:<id>`. */
  id: string;
  question: string;
  input:
    | { type: 'choice'; options: { label: string; value: string }[] }
    | { type: 'rating'; low: string; high: string }
    | { type: 'number'; unit: string; placeholder?: string }
    | { type: 'text'; placeholder?: string };
  /** Save the answer to the page's own records. */
  save: (answer: Answer) => void;
  /** Higher is shown earlier. */
  weight?: number;
}
/** How records of one kind are named in search and recently deleted. */
export interface KindInfo {
  label: string;
  title: (data: any) => string;
  /** More text that search should match. */
  text?: (data: any) => string;
  hidden?: boolean;
  /** Its rows can be archived. The usual kinds are listed in src/archive/menu.ts already. */
  archive?: boolean;
}
/** Another way of showing a home page card. The card reads the chosen one with `useCardView()` from ui.tsx. */
export interface CardView { id: string; label: string }
/** A card of its own on the home page, such as a pinned sticky. It can be dragged, resized and given a picture. */
export interface HomeCard {
  /** Stable, usually the record id. */
  id: string;
  title: string;
  icon?: string;
  /** How many columns wide it starts, 1 to 3. */
  size?: number;
  /** Its root element is a `.card`. */
  component: ComponentType;
  /** More ways of showing it. Leave out the usual one; "Just the heading" comes by itself. */
  views?: CardView[];
  /** "Remove from Home". Unpin it here; the record stays. */
  remove?: () => void;
}
export interface PageDef {
  id: string;
  /** What the page is called. It can be renamed, so once registered this reads the name it was given. */
  title: string;
  /** A name from icons.tsx. Its colour and photo are in looks.ts. */
  icon: string;
  group: GroupId;
  /** Position inside its group before the person drags anything. */
  position?: number;
  /** Extra words that should find this page in search. */
  keywords?: string;
  component: ComponentType;
  /** Drawn across the full width, above the page. */
  banner?: ComponentType;
  kinds?: Record<string, KindInfo>;
  /** Called inside a redraw: read records with collection.all and it stays live. */
  dates?: (from: Day, to: Day) => DateItem[];
  /** Goals and plans still going, with the day each ends. */
  endings?: () => Ending[];
  notices?: () => Notice[];
  checkins?: () => CheckIn[];
  /** A card on the home page. */
  widget?: ComponentType;
  /** More ways of showing that card. Leave out the usual one. "List" and "Just the heading" come by themselves. */
  views?: CardView[];
  /** More home page cards, one for each thing pinned there. */
  homeCards?: () => HomeCard[];
  badge?: () => number;
  /** "Add ..." choices in search, given what was typed. */
  quickAdd?: { label: string; run: (text: string) => void }[];
  /** Answers to a question typed into search, such as "how much did I spend on food last month". None when it is not about this page. */
  answers?: (q: Ask) => Reply[];
  /** Lets the calendar add something on a day. */
  addOnDay?: { label: string; run: (title: string, day: Day) => void };
}

export const GROUPS = [
  { id: 'today', name: 'Today' },
  { id: 'grow', name: 'Goals' },
  { id: 'money', name: 'Money' },
  { id: 'body', name: 'Health' },
  { id: 'home', name: 'Home' },
  { id: 'mind', name: 'Notes and ideas' },
  { id: 'system', name: 'System' },
] as const;
/** Sections of the sidebar made by hand are kept in settings, with the name they started with. */
let ownSections: () => { id: string; name: string }[] = () => [];
/** Which pages are in the archive. settings.ts knows, and says so here. */
let isHidden: (id: string) => boolean = () => false;
export const connectSettings = (o: { sections: typeof ownSections; hidden: typeof isHidden }) => { ownSections = o.sections; isHidden = o.hidden; };
export type GroupId = (typeof GROUPS)[number]['id'];
const groupFirst = (id: string) => GROUPS.find(g => g.id === id)?.name ?? ownSections().find(s => s.id === id)?.name ?? '';
export const groupName = (id: string) => named(`group:${id}`) ?? groupFirst(id);

/** What each page was called before anyone renamed it. */
const firsts = new Map<string, string>();
/** The name a page or section came with. */
export const firstName = (what: string) => firsts.get(what) ?? groupFirst(what.replace('group:', ''));
const pages = new Map<string, PageDef>();
const pageCount = signal(0);
const kinds = new Map<string, KindInfo & { page: string }>();

export const definePage = (p: PageDef) => p;
export const register = (p: PageDef) => {
  if (pages.has(p.id)) throw new Error(`Two pages are both called "${p.id}"`);
  const first = p.title;
  pages.set(p.id, p);
  pageCount.value = pages.size;
  firsts.set(`page:${p.id}`, first);
  Object.defineProperty(p, 'title', { get: () => named(`page:${p.id}`) ?? first, enumerable: true });
  for (const [k, info] of Object.entries(p.kinds ?? {})) {
    const other = kinds.get(k);
    if (other) throw new Error(`Pages "${other.page}" and "${p.id}" both define the record kind "${k}"`);
    kinds.set(k, { ...info, page: p.id });
  }
};
/** Every page there is, archived ones too. */
export const everyPage = () => pageCount.value ? [...pages.values()].sort((a, b) => (a.position ?? 50) - (b.position ?? 50) || firstName(`page:${a.id}`).localeCompare(firstName(`page:${b.id}`))) : [];
/** The pages in use. An archived page is left out, so its dates, reminders, questions and cards go quiet too. */
export const allPages = () => everyPage().filter(p => !isHidden(p.id));
export const getPage = (id: string) => pages.get(id);
export const kindInfo = (kind: string) => kinds.get(kind);
export const titleOf = (r: Rec) => kinds.get(r.kind)?.title(r.data)?.trim() || 'Untitled';
