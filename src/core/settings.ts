/** Each setting is its own record, so changing the accent on one device never undoes a tab order set on another. */
import type { NightId } from './nights';
import { getRec, put, recordsOf } from './store';
import { computed } from '@preact/signals';
import { allPages, connectSettings, everyPage, GROUPS } from './registry';

/** One section of the sidebar. A tab is a page's id, or `rec:<record id>` for a shortcut to one thing. */
export interface LayoutGroup { id: string; tabs: string[] }
export interface Section { id: string; name: string }
export interface Settings {
  mode: 'light' | 'dark' | 'system';
  accent: string;
  font: 'clean' | 'mono';
  textSize: number;
  corners: number;
  reduceMotion: boolean;
  highContrast: boolean;
  startPage: string;
  pins: string[];
  starred: string[];
  layout: LayoutGroup[];
  closedGroups: string[];
  sidebar: 'full' | 'slim';
  /** How tall the sidebar's rows are. */
  sidebarSize: 'small' | 'medium' | 'large';
  /** In pixels, on a computer. */
  sidebarWidth: number;
  /** Sections made by hand, with the name each started with. */
  sections: Section[];
  /** Sections that came with the app and were taken away. */
  sectionsOff: string[];
  sectionsArchived: string[];
  pagesArchived: string[];
  name: string;
  calendarHidden: string[];
  countdownView: 'grid' | 'list';
  /** Colours switched off in the key above the calendar. */
  calendarTypesOff: string[];
  /** Which night the dark theme shows, or whatever the weather outside is. Read it with `night()` from core/nights.ts. */
  night: NightId | 'real';
  banner: 'map' | 'street' | 'own' | 'none';
  /** A file id, used when `banner` is "own". */
  bannerPicture: string;
  creatureName: string;
  /** Which coat the cat has: an id from COATS in creature/state.ts. */
  creatureCoat: string;
  /** When it was last given a meal, in milliseconds. */
  creatureFed: number;
  /** The creature was asked to leave the person alone: it sleeps at home and stays off other pages. */
  creatureRoom: boolean;
  /** Pages whose dates are also sent to Google Calendar. Calendar events choose one by one. */
  googleSend: string[];
  /** What a new calendar event starts with. */
  googleNewEvents: boolean;
  /** Draws streets under a route, fetched from OpenStreetMap. Off until asked for, because it tells them the area. */
  mapStreets: boolean;
  /** The town the weather is for. */
  weatherPlace: { name: string; region: string; lat: number; lon: number; zone: string };
  /** The home page's cards in order, once anything there has been moved, added or resized. */
  homeCards: HomeSpot[];
  /** Cards that come with the app and were taken off the home page. */
  homeOff: string[];
  homeCheckins: boolean;
  /** The last day the evening look back was finished on. */
  eveningDone: string;
  /** Cards on Home stand in titled sections, the same ones as the sidebar. Off is one board. */
  homeParts: boolean;
  /** Home shows one tab of cards at a time. Off goes by `homeParts`. */
  homeTabbed: boolean;
  /** Home's tabs in order, once one was added, renamed, moved or removed. Empty means the ones it comes with: see pages/home/tabs.ts. */
  homeTabs: HomeTab[];
  /** Tabs that are longer than the screen on purpose. */
  homeLong: string[];
  /** The banner at its full height, as it was before Home had tabs. */
  bannerTall: boolean;
  /** Six lines that open one at a time, or every page in one long list. */
  sidebarShape: 'short' | 'long';
  /** What the briefing says is left out of the other cards on Home. */
  homeOnce: boolean;
  /** How big the home page's cards are on a computer, as a name or a part of full size. A phone always shows them full size. */
  homeScale: 'small' | 'medium' | 'large' | number;
  /** The line on Home about what is in the calendar today. */
  homeEvents: boolean;
  /** What was waved away from that line, and on which day. */
  homeEventsSeen: { day: string; ids: string[] };
  /** How big everything on a page is on a computer, by page id. Left out means full size. */
  pageScale: Record<string, number>;
  /** Pages whose cards are laid out as a list. */
  pageList: string[];
  /** The sections of each page, by page and tab: see core/Parts.tsx. */
  pageParts: Record<string, PageParts>;
  /** How much room each row of a long list takes. */
  rows: 'compact' | 'roomy';
  /** Offers on empty pages that were turned down. See src/offers. */
  offersOff: string[];
  /** Quick links show their names beside their logos. */
  linkNames: boolean;
  /** Cards standing on the Windows desktop (see orb/desk.ts), and where one was dropped there, in the screen's own units. */
  desk: { id: string; at?: [number, number] }[];
  /** The version of the orb on the laptop, once it has said so. */
  deskReady: number;
}
export interface HomeTab { id: string; name: string }
export interface PageParts { order: string[]; folded: string[]; hidden: string[] }
export interface HomeSpot {
  /** `own:<id>`, `today`, `page:<id>`, `group:<id>` or `pin:<page>:<id>`. */
  id: string;
  /** How many columns wide. Halves are fine. */
  size?: number;
  /** How big what is in it is, as a part of full size. Left out, it follows `homeScale`. Computers only, like `tall`. */
  scale?: number;
  /** A height chosen by hand, in pixels. Left out, it is as tall as what is in it. */
  tall?: number;
  /** Which way of showing it was chosen: an id from its `views`. */
  view?: string;
  /** Which column it is in, by how many columns the screen has room for. */
  at?: Record<string, number>;
  /** The section of Home it was moved to. Left out, it goes with its page. */
  part?: string;
  /** Its width, height and columns when Home is in sections. The ones below and above are for one board. */
  inPart?: Pick<HomeSpot, 'size' | 'tall' | 'at'>;
  /** The tab of Home it was moved to. Left out, it has a usual one. */
  tab?: string;
  /** Its width, height and columns when Home is in tabs. */
  inTab?: Pick<HomeSpot, 'size' | 'tall' | 'at'>;
  /** Added by hand, so it shows even when it has nothing in it. */
  mine?: boolean;
}
export const DEFAULTS: Settings = {
  mode: 'dark', accent: '', font: 'clean', textSize: 100, corners: 14, reduceMotion: false, highContrast: false,
  startPage: 'home', pins: ['home', 'todo', 'shopping', 'calendar'], starred: [], layout: [], closedGroups: [],
  sidebar: 'full', sidebarSize: 'medium', sidebarWidth: 272, sections: [], sectionsOff: [], sectionsArchived: [], pagesArchived: [], name: '', calendarHidden: [], countdownView: 'grid', calendarTypesOff: [],
  night: 'rain', banner: 'map', bannerPicture: '', creatureName: '', creatureCoat: 'patches', creatureFed: 0, creatureRoom: false, googleSend: [], googleNewEvents: false, mapStreets: false,
  weatherPlace: { name: 'Edinburgh', region: 'Scotland, United Kingdom', lat: 55.95206, lon: -3.19648, zone: 'Europe/London' },
  homeCards: [], homeOff: [], homeCheckins: true, eveningDone: '', homeParts: true, homeTabbed: true, homeTabs: [], homeLong: [], bannerTall: false, sidebarShape: 'short', homeOnce: true, homeScale: 'medium', homeEvents: true, homeEventsSeen: { day: '', ids: [] }, pageScale: {}, pageList: [], pageParts: {}, rows: 'compact', linkNames: true, offersOff: [], desk: [], deskReady: 0,
};
const KIND = 'setting';
/** Reading this inside a component keeps it up to date. */
export const setting = <K extends keyof Settings>(key: K): Settings[K] => {
  recordsOf(KIND);
  const r = getRec(`setting:${key}`);
  return r && !r.deletedAt && !r.purged ? (r.data.value as Settings[K]) : DEFAULTS[key];
};
export const setSetting = <K extends keyof Settings>(key: K, value: Settings[K]) => { put(KIND, `setting:${key}`, { value }); };

export const isShortcut = (tab: string) => tab.startsWith('rec:');
/**
 * The saved order of sections and tabs, with pages and sections added since then put in their own place and removed ones left out.
 * `own` are sections made by hand, `off` are built-in ones that were taken away. System is always there, and last.
 */
export const normaliseLayout = (savedLayout: LayoutGroup[], pages: { id: string; group: string }[], own: Section[] = [], off: string[] = []): LayoutGroup[] => {
  const base = [...GROUPS.filter(g => g.id !== 'system' && !off.includes(g.id)).map(g => g.id as string), ...own.map(s => s.id)];
  const order = [...new Set(savedLayout.map(s => s.id))].filter(id => base.includes(id));
  base.forEach((id, i) => { if (!order.includes(id)) order.splice(i ? order.indexOf(base[i - 1]) + 1 : 0, 0, id); });
  const known = new Set(pages.map(p => p.id));
  const placed = new Set<string>();
  const groups = [...order, 'system'].map(id => ({
    id,
    tabs: (savedLayout.find(s => s.id === id)?.tabs ?? []).filter(t => (known.has(t) || isShortcut(t)) && !placed.has(t) && placed.add(t)),
  }));
  for (const p of pages) if (!placed.has(p.id)) (groups.find(g => g.id === p.group) ?? groups[0]).tabs.push(p.id);
  return groups;
};
/** Everything, archived sections and pages included. Change the order with this one. */
export const fullLayout = () => normaliseLayout(setting('layout'), everyPage(), setting('sections'), setting('sectionsOff'));
/** These are needed to find the way back, so they can never be put away. */
export const ALWAYS = ['home', 'preferences', 'archive', 'deleted'];
const hiddenPages = computed(() => {
  const away = setting('sectionsArchived');
  return new Set([...setting('pagesArchived'), ...(away.length ? fullLayout().filter(g => away.includes(g.id)).flatMap(g => g.tabs) : [])].filter(t => !ALWAYS.includes(t)));
});
export const isPageArchived = (id: string) => hiddenPages.value.has(id);
connectSettings({ sections: () => setting('sections'), hidden: isPageArchived });
/** What is on show. */
export const currentLayout = () => fullLayout().filter(g => !setting('sectionsArchived').includes(g.id)).map(g => ({ ...g, tabs: g.tabs.filter(t => !isPageArchived(t)) }));
/** `index` is a place among all of the section's tabs, archived ones included. */
export const moveTab = (id: string, group: string, index: number) => {
  const next = fullLayout().map(g => ({ ...g, tabs: g.tabs.filter(t => t !== id) }));
  next.find(g => g.id === group)?.tabs.splice(index, 0, id);
  setSetting('layout', next);
};
export const currentPins = () => {
  const ids = allPages().map(p => p.id);
  return [...new Set([...setting('pins'), ...DEFAULTS.pins])].filter(id => ids.includes(id)).slice(0, 4);
};
