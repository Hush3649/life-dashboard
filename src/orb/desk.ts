/**
 * Cards standing on the Windows desktop, drawn by the orb there. What they show travels in the orb's summary (glance.ts), and what is
 * written on them comes back through its tray, so they need nothing of their own on the server.
 */
import { addDays, today, type Day } from '../core/dates';
import { getPage, titleOf, type PageDef } from '../core/registry';
import { setSetting, setting } from '../core/settings';
import { allRecords } from '../core/store';
import { go } from '../core/nav';
import { toast, type MenuItem } from '../core/ui';
import { diaryText, quickNotes } from '../pages/notes/data';
import { lookNow, orb } from './data';

/** `page:<id>` is any other page that has dates or things of its own to list. */
export const OWN = { diary: 'Diary', notes: 'Quick notes', today: 'Today', todo: 'Tasks', shopping: 'Shopping' } as const;
export const MOST = 8;
/** The first version of the orb that can draw cards. */
const CAN = 2;
const shownKinds = (p: PageDef) => Object.entries(p.kinds ?? {}).filter(([, k]) => !k.hidden).map(([k]) => k);
const lists = (id: string) => { const p = getPage(id); return id !== 'home' && !!p && !!(p.dates || shownKinds(p).length); };
export const deskName = (id: string): string | undefined => OWN[id as keyof typeof OWN] ?? (id.startsWith('page:') && lists(id.slice(5)) ? getPage(id.slice(5))!.title : undefined);
/** What a card on Home can be on the desktop. Cards that are drawings, such as charts, cannot go. */
export const deskFor = (card: string): string[] => {
  if (card === 'page:notes') return ['diary', 'notes'];
  if (card === 'own:sort') return ['notes'];
  if (card === 'today') return ['today'];
  if (card === 'own:next' || card === 'page:todo') return ['todo'];
  if (card === 'page:shopping') return ['shopping'];
  return card.startsWith('page:') && lists(card.slice(5)) ? [card] : [];
};
export const onDesk = (id: string) => setting('desk').some(c => c.id === id);
export const canDesk = () => !!orb.value?.on;
/** Without a word, for what the desktop itself asked for. */
export const setDesk = (id: string, on: boolean, at?: [number, number]) => {
  const rest = setting('desk').filter(c => c.id !== id);
  if (on ? !deskName(id) || (onDesk(id) && !at) || rest.length >= MOST : !onDesk(id)) return;
  setSetting('desk', on ? [...rest, { id, ...(at && { at }) }] : rest);
};
export const putOnDesk = (id: string, at?: [number, number]) => {
  const name = deskName(id), was = onDesk(id);
  if (!name) return;
  if (setting('deskReady') < CAN) return toast('The orb on your laptop needs updating once first', { label: 'Show me', run: () => go('connections') });
  if (!was && setting('desk').length >= MOST) return toast(`There is room for ${MOST} cards on the desktop. Take one off first`);
  setDesk(id, true, at);
  void lookNow().catch(() => {});
  toast(`${name} is on its way to your desktop`, was ? undefined : { label: 'Undo', run: () => takeOffDesk(id) });
};
export const takeOffDesk = (id: string) => { setDesk(id, false); void lookNow().catch(() => {}); };
export const orbSays = (version: number) => { if (setting('deskReady') !== version) setSetting('deskReady', version); };

/** For a card's menu. Nothing when no orb is connected, or the card cannot go. */
export const deskItems = (card: string): MenuItem[] => {
  const can = canDesk() ? deskFor(card) : [];
  const one = (id: string, label?: string): MenuItem => (onDesk(id)
    ? { label: label ? `Take ${label} off` : 'Take off the desktop', icon: 'minus', run: () => { takeOffDesk(id); toast(`${deskName(id)} taken off the desktop`, { label: 'Undo', run: () => putOnDesk(id) }); } }
    : { label: label ?? 'Put on desktop', icon: 'app-window', run: () => putOnDesk(id) });
  return can.length > 1 ? [{ label: 'Put on desktop', icon: 'app-window', children: can.map(id => one(id, deskName(id))) }] : can.map(id => one(id));
};

/** p, d, id: as in glance.ts. on and at: when it is, if it has a day. */
export interface DeskLine { t: string; p: string; d: string; id: string; on?: Day; at?: string; tick?: boolean }
/** Today, Tasks and Shopping send no lines: the orb has those already. */
export interface DeskCard { id: string; t: string; p?: string; at?: [number, number]; day?: Day; text?: string; lines?: DeskLine[] }
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const linesOf = (p: PageDef, t: Day): DeskLine[] => {
  const next = (p.dates?.(t, addDays(t, 60)) ?? []).filter(d => !d.done).sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? '').localeCompare(b.time ?? '')).slice(0, 10);
  if (next.length) return next.map(d => ({ t: cut(d.title, 160), p: p.id, d: d.day, id: d.id, on: d.day, ...(d.time && { at: d.time }), ...(d.toggle && { tick: true }) }));
  const kinds = shownKinds(p);
  return allRecords().filter(r => !r.deletedAt && !r.purged && kinds.includes(r.kind)).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 10).map(r => ({ t: cut(titleOf(r), 160), p: p.id, d: '', id: r.id }));
};
export const deskCards = (): DeskCard[] => setting('desk').flatMap(({ id, at }): DeskCard[] => {
  const t = today.value, name = deskName(id), base = { id, t: name!, ...(at && { at }) };
  if (!name) return [];
  if (id === 'diary') return [{ ...base, p: 'notes', day: t, text: cut(diaryText(t), 4000) }];
  if (id === 'notes') return [{ ...base, p: 'notes', lines: quickNotes.all.filter(r => !r.data.on && r.data.text.trim()).sort((a, b) => b.createdAt - a.createdAt).slice(0, 12).map(r => ({ t: cut(r.data.text.trim(), 300), p: 'notes', d: '', id: r.id })) }];
  if (id.startsWith('page:')) return [{ ...base, p: id.slice(5), lines: linesOf(getPage(id.slice(5))!, t) }];
  return [{ ...base, p: id === 'today' ? '' : id }];
});
