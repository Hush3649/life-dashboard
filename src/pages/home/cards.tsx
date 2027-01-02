/** What can be a card on the home page, and which ones are there now. */
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { allPages, getPage, groupName, titleOf, type CardView, type PageDef } from '../../core/registry';
import { byDay, datesBetween, type FeedItem } from '../../core/feed';
import { addDays, relative, relativeIn, today } from '../../core/dates';
import { currentLayout, isPageArchived, setSetting, setting, type HomeSpot } from '../../core/settings';
import { allRecords, revision } from '../../core/store';
import { go, route } from '../../core/nav';
import { photoOf } from '../../core/looks';
import { adding } from '../../shell/adding';
import { Icon } from '../../core/icons';
import { named } from '../../core/names';
import { CardName, openMenu, Tile, toast, useCardView } from '../../core/ui';
import { builtIn } from './builtin';
import { asPart, fromPart, mergeSpots, spotsNow } from './layout';
import { connectHome, saidAlready } from './once';

const open = (i: FeedItem) => (i.open ? i.open() : go(i.page.id, i.id));
const Line = ({ i, when }: { i: FeedItem; when?: string }) => (
  <li class={`line ${i.done ? 'done' : ''}`} data-rec={i.id} onContextMenu={e => openMenu(e, [
    ...(i.toggle ? [{ label: i.done ? 'Mark not done' : 'Mark done', icon: 'check', run: i.toggle }] : []),
    { label: 'Open', icon: 'arrow-up-right', run: () => open(i) },
    { label: 'Show the day in the calendar', icon: 'calendar', run: () => go('calendar') },
  ], i.title)}>
    {i.toggle ? <input type="checkbox" class="tick" aria-label={`Done: ${i.title}`} checked={!!i.done} onChange={i.toggle} /> : <Tile page={i.page.id} icon={i.page.icon} size={16} />}
    <button type="button" onClick={() => open(i)}><span>{i.title}</span><small>{when ?? i.time ?? i.page.title}</small></button>
  </li>
);
const keyOf = (i: FeedItem) => `${i.page.id}${i.id}${i.day}`;

const Today = () => {
  const t = today.value, short = useCardView() === 'now', said = saidAlready();
  const late = datesBetween(addDays(t, -366), addDays(t, -1)).filter(i => i.mustDo && !i.done && !said.has(i.id));
  const items = byDay(datesBetween(addDays(t, -366), t).filter(i => (i.endDay ?? i.day) >= t && !said.has(i.id)), t, t).get(t) ?? [];
  const done = items.filter(i => i.done).length;
  const soon = datesBetween(addDays(t, 1), addDays(t, 7)).filter(i => !i.done).slice(0, 5);
  return (
    <section class="card today-card">
      <h2><CardName>Today</CardName></h2>
      {items.length > 0 && <div class="meter" role="img" aria-label={`${done} of ${items.length} done`}>{items.map((_, n) => <i key={n} class={n < done ? 'on' : ''} />)}</div>}
      <ul class="lines">{late.map(i => <Line key={keyOf(i)} i={i} when={`Due ${relativeIn(i.day, t)}`} />)}{items.map(i => <Line key={keyOf(i)} i={i} />)}</ul>
      {!items.length && !late.length && <p class="muted">{said.size ? 'Nothing beyond your briefing.' : 'Nothing planned. A clear day.'}</p>}
      {!short && soon.length > 0 && <><h3>Coming up</h3><ul class="lines">{soon.map(i => <Line key={keyOf(i)} i={i} when={relative(i.day, t)} />)}</ul></>}
    </section>
  );
};

/** For a page with no card of its own, or whose card has nothing in it: what is next there, or what was added last. */
const shownKinds = (p: PageDef) => Object.entries(p.kinds ?? {}).filter(([, k]) => !k.hidden).map(([k]) => k);
const PageCard = ({ p, long }: { p: PageDef; /** Chosen as a list, so it shows more. */ long?: boolean }) => {
  const t = today.value, most = long ? 10 : 4;
  revision.value;
  const next = (p.dates?.(t, addDays(t, 60)) ?? []).filter(d => !d.done).sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? '').localeCompare(b.time ?? '')).slice(0, most);
  const kinds = shownKinds(p);
  const recent = next.length ? [] : allRecords().filter(r => !r.deletedAt && !r.purged && kinds.includes(r.kind)).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, most);
  const add = p.quickAdd?.[0];
  return (
    <section class="card page-card">
      <h2><button type="button" onClick={() => go(p.id)}><Tile page={p.id} icon={p.icon} /><CardName>{p.title}</CardName></button></h2>
      {next.length > 0 && <ul class="lines">{next.map(d => <li class="line" key={`${d.id}${d.day}`} data-rec={d.id}>{d.toggle && <input type="checkbox" class="tick" aria-label={`Done: ${d.title}`} checked={false} onChange={d.toggle} />}<button type="button" onClick={() => (d.open ? d.open() : go(p.id, d.id))}><span>{d.title}</span><small>{relative(d.day, t)}</small></button></li>)}</ul>}
      {recent.length > 0 && <ul class="lines">{recent.map(r => <li class="line" key={r.id} data-rec={r.id}><button type="button" onClick={() => go(p.id, r.id)}><span>{titleOf(r)}</span></button></li>)}</ul>}
      {!next.length && !recent.length && kinds.length > 0 && <p class="muted">Nothing here yet.</p>}
      <div class="buttons"><button type="button" class="btn" onClick={() => go(p.id)}>Open</button>{add && <button type="button" class="btn" onClick={() => { adding.value = add; }}><Icon of="plus" size={14} />{add.label}</button>}</div>
    </section>
  );
};
/** A whole section of the sidebar as one card. */
const GroupCard = ({ id, name }: { id: string; name: string }) => {
  const list = useCardView() === 'list';
  return <section class={`card group-card ${list ? 'as-rows' : ''}`}><h2><CardName>{name}</CardName></h2>
    <div>{currentLayout().find(g => g.id === id)!.tabs.filter(t => t !== 'home' && getPage(t)).map(t => { const p = getPage(t)!, n = p.badge?.() ?? 0; return (
      <button type="button" class="app-tile" key={t} onClick={() => go(t)}><Tile page={t} icon={p.icon} size={list ? 18 : 24} /><span>{p.title}</span>{n > 0 && <b class="badge">{n > 99 ? '99+' : n}</b>}</button>); })}</div>
  </section>;
};
/** Any card with everything but its name put away. */
const TitleCard = ({ info }: { info: CardInfo }) => (
  <section class="card title-card"><h2>{info.page ? <button type="button" onClick={() => go(info.page!)}><Tile page={info.page} icon={info.icon} size={16} /><CardName>{info.title}</CardName></button> : <span><Tile icon={info.icon} size={16} /><CardName>{info.title}</CardName></span>}</h2>
    <button type="button" class="icon-btn" aria-label={`Show what is in ${info.title}`} title="Show what is in it" onClick={() => changeCard(info.id, { view: undefined })}><Icon of="down" size={16} /></button></section>
);

export interface CardInfo { id: string; title: string; /** What it was called before it was renamed. */ first?: string; icon: string; page?: string; photo?: string; size?: number; /** Every way of showing it, the usual one first. */ views: CardView[]; draw: (mine: boolean, view: string) => ComponentChildren; remove?: () => void }
const USUAL: CardView = { id: '', label: 'As it comes' }, TITLE: CardView = { id: 'title', label: 'Just the heading' }, LIST: CardView = { id: 'list', label: 'List' };
const ways = (more: readonly CardView[] = []) => [USUAL, ...more, TITLE];
const pins = () => allPages().flatMap(p => (p.homeCards?.() ?? []).map(c => ({ ...c, page: p })));
const plainInfo = (id: string): CardInfo | undefined => {
  if (id === 'today') return { id, title: 'Today', icon: 'sun', views: ways([{ id: 'now', label: 'Only today' }]), draw: () => <Today /> };
  const cut = id.indexOf(':'), type = id.slice(0, cut), key = id.slice(cut + 1);
  if (type === 'page') {
    const p = getPage(key);
    if (!p || key === 'home' || isPageArchived(key)) return undefined;
    const W = p.widget;
    // The plain card hides itself when the page's own card has something to show.
    const own = p.views ?? [], plainList = !own.some(v => v.id === 'list') && !!(p.dates || shownKinds(p).length);
    return { id, title: p.title, icon: p.icon, page: key, photo: photoOf(key), views: ways([...own, ...(plainList ? [LIST] : [])]),
      draw: (mine, view) => (plainList && view === 'list' ? <PageCard p={p} long /> : <>{W && <W />}{(mine || !W) && <PageCard p={p} />}</>) };
  }
  if (type === 'group') {
    const g = currentLayout().find(x => x.id === key);
    return g && { id, title: `${groupName(g.id)} section`, icon: 'layout-grid', views: ways([LIST]), draw: () => <GroupCard id={g.id} name={groupName(g.id)} /> };
  }
  const own = type === 'own' && builtIn.find(c => c.id === key);
  if (own) { const C = own.component; return { id, title: own.title, icon: own.icon ?? 'home', size: own.size, views: ways(own.views), draw: () => <C /> }; }
  const pin = type === 'pin' && pins().find(c => `pin:${c.page.id}:${c.id}` === id);
  if (!pin) return undefined;
  const C = pin.component;
  return { id, title: pin.title, icon: pin.icon ?? pin.page.icon, page: pin.page.id, size: pin.size, views: ways(pin.views), draw: () => <C />, remove: pin.remove };
};
/** What to draw for a card in the view chosen for it. A view that no longer exists gives the usual one. */
export const viewOf = (s: HomeSpot, info: CardInfo) => (info.views.some(v => v.id === s.view) ? s.view! : '');
export const drawCard = (s: HomeSpot, info: CardInfo) => { const v = viewOf(s, info); return v === 'title' ? <TitleCard info={info} /> : info.draw(!!s.mine, v); };
/** A card, under the name it was given if there is one. */
export const cardInfo = (id: string): CardInfo | undefined => {
  const info = plainInfo(id), mine = named(`card:${id}`);
  return info && mine ? { ...info, title: mine, first: info.title } : info;
};
const standard = () => [...builtIn.map(c => `own:${c.id}`), 'today', ...pins().map(c => `pin:${c.page.id}:${c.id}`), ...allPages().filter(p => p.widget).map(p => `page:${p.id}`)];
export const spots = (): HomeSpot[] => { const all = spotsNow(setting('homeCards'), setting('homeOff'), id => !!cardInfo(id), standard()); return setting('homeParts') ? all.map(asPart) : all; };
/** Every change to the cards is saved through here. */
const store = (list: HomeSpot[]) => { const was = setting('homeCards'); setSetting('homeCards', JSON.parse(JSON.stringify(setting('homeParts') ? list.map(s => fromPart(s, was.find(w => w.id === s.id))) : list))); };

export const sizeOf = (s: HomeSpot) => s.size ?? cardInfo(s.id)?.size ?? 1;
/** Cards that are on the page but have nothing in them today, so they are not seen. */
export const emptyCards = signal<readonly string[]>([]);
export const isOn = (id: string) => spots().some(s => s.id === id) && !emptyCards.value.includes(id);
connectHome(id => isOn(id) && spots().find(s => s.id === id)?.view !== 'title');
export const arranging = signal(false);
export const choosingCards = signal(false);
/** The card whose size is being chosen. */
export const sizing = signal<string | null>(null);

const keep = () => {
  const cards = setting('homeCards'), off = setting('homeOff'), scale = setting('homeScale');
  return () => { setSetting('homeCards', cards); setSetting('homeOff', off); if (setting('homeScale') !== scale) setSetting('homeScale', scale); };
};
/** Which section of Home a card stands in: where it was moved to, or the sidebar section its page is in. */
export const partOf = (s: HomeSpot): string => {
  const all = currentLayout(), has = (id?: string) => !!id && all.some(g => g.id === id);
  if (has(s.part)) return s.part!;
  if (s.id.startsWith('group:') && has(s.id.slice(6))) return s.id.slice(6);
  const page = cardInfo(s.id)?.page;
  return (page && all.find(g => g.tabs.includes(page))?.id) || (has('today') ? 'today' : all[0]?.id ?? 'system');
};
/** Saves the cards of one section, with the others left as they are. */
export const savePart = (list: HomeSpot[], mine?: string) => saveSpots(mergeSpots(spots(), list), mine);
/** Saves the cards as given. `mine` was just added by hand. */
export const saveSpots = (list: HomeSpot[], mine?: string) => {
  store(list.map(s => (s.id === mine ? { ...s, mine: true } : s)));
  if (mine && setting('homeOff').includes(mine)) setSetting('homeOff', setting('homeOff').filter(x => x !== mine));
};
export const addCard = (id: string) => {
  const name = cardInfo(id)?.title, here = route.value.page === 'home', undo = keep();
  if (!name) return;
  saveSpots([...spots().filter(s => s.id !== id), { id }], id);
  toast(`${name} is on your home page`, here ? { label: 'Undo', run: undo } : { label: 'Show me', run: () => go('home') });
};
export const removeCard = (id: string) => {
  const info = cardInfo(id);
  if (!info) return;
  if (info.remove) return info.remove();
  const undo = keep();
  store(spots().filter(s => s.id !== id));
  if (standard().includes(id)) setSetting('homeOff', [...setting('homeOff').filter(x => x !== id), id]);
  toast(`${info.title} taken off Home`, { label: 'Undo', run: undo });
};
/** Changes how a card looks. Something set to undefined goes back to how it came. */
export const changeCard = (id: string, x: Partial<HomeSpot>) => store(spots().map(s => (s.id === id ? { ...s, ...x } : s)));
const PLAIN = { size: undefined, scale: undefined, tall: undefined, view: undefined };
export const isChanged = (s: HomeSpot) => s.size !== undefined || s.scale !== undefined || s.tall !== undefined || !!s.view;
export const resetCard = (id: string) => { const undo = keep(); changeCard(id, PLAIN); toast(`${cardInfo(id)!.title} looks as it came`, { label: 'Undo', run: undo }); };
/** Every card back to its first size and view. They stay where they are. */
export const resetLooks = () => {
  const undo = keep();
  store(spots().map(s => ({ ...s, ...PLAIN })));
  setSetting('homeScale', 'medium');
  toast('Every card is back to its first size and view', { label: 'Undo', run: undo });
};
export const resetCards = () => {
  const undo = keep();
  setSetting('homeCards', []);
  setSetting('homeScale', 'medium');
  setSetting('homeOff', []);
  toast('Home is back to how it came', { label: 'Undo', run: undo });
};
/** For menus anywhere in the app. */
export const homeItem = (id: string) => (isOn(id) ? { label: 'Remove from Home', icon: 'minus', run: () => removeCard(id) } : { label: 'Add to Home', icon: 'home', run: () => addCard(id) });
