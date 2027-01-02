import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { allPages, firstName, getPage, groupName, kindInfo, titleOf, type PageDef } from '../core/registry';
import { getRec, recordsOf, type Rec } from '../core/store';
import { ALWAYS, currentLayout, currentPins, DEFAULTS, fullLayout, isPageArchived, isShortcut, moveTab, setSetting, setting } from '../core/settings';
import { go, recent, route } from '../core/nav';
import { tintOf } from '../core/looks';
import { Icon } from '../core/icons';
import { openMenu, renameNamed, Tile, useSortable, type MenuItem } from '../core/ui';
import { useDragOut } from '../core/drag';
import { homeItem } from '../pages/home/cards';
import { searchOpen } from './Search';
import { archivePage, dropShortcut, editingSidebar } from './sections';

export const toggleStar = (id: string) => {
  const s = setting('starred');
  setSetting('starred', s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
};
export const tabMenu = (p: PageDef): MenuItem[] => {
  const pins = currentPins();
  return [
    ...(p.id === 'home' ? [] : [homeItem(`page:${p.id}`)]),
    { label: setting('starred').includes(p.id) ? 'Remove star' : 'Star', icon: 'star', run: () => toggleStar(p.id) },
    renameNamed(`page:${p.id}`, firstName(`page:${p.id}`), { title: 'Rename this page' }),
    { label: 'Open on start', icon: 'flag', off: setting('startPage') === p.id, run: () => setSetting('startPage', p.id) },
    {
      label: 'Pin to the top, and the phone bar', icon: 'map-pin', off: pins.includes(p.id),
      children: pins.map((old, i) => ({ label: `Swap with ${getPage(old)!.title}`, run: () => setSetting('pins', pins.map((x, j) => (j === i ? p.id : x))) })),
    },
    {
      label: 'Move to section', icon: 'sidebar', children: moveItems(p.id),
    },
    ...(ALWAYS.includes(p.id) || isPageArchived(p.id) ? [] : [{ label: 'Archive this page', icon: 'archive', run: () => archivePage(p.id) }]),
  ];
};
const moveItems = (tab: string): MenuItem[] => currentLayout().filter(g => !g.tabs.includes(tab) && !(isShortcut(tab) && g.id === 'system')).map(g => ({ label: groupName(g.id), run: () => moveTab(tab, g.id, 999) }));
/** The record behind a shortcut, or nothing while it is deleted or archived. Reading the kind keeps its name up to date. */
const recOf = (tab: string): Rec | undefined => {
  const r = getRec(tab.slice(4));
  if (!r || !kindInfo(r.kind)) return undefined;
  return recordsOf(r.kind).find(x => x.id === r.id);
};
const shown = (tab: string) => (isShortcut(tab) ? !!recOf(tab) : !!getPage(tab));
const shortcutMenu = (tab: string): MenuItem[] => [{ label: 'Move to section', icon: 'sidebar', children: moveItems(tab) }, { label: 'Take out of the sidebar', icon: 'minus', run: () => dropShortcut(tab) }];
const openRec = (r: Rec) => go(kindInfo(r.kind)!.page, r.id);

const count = (n: number) => n > 0 && <b class="badge">{n > 99 ? '99+' : n}</b>;
const Go = ({ p, done, plain }: { p: PageDef; done?: () => void; plain?: boolean }) => (
  <button type="button" class="tab-go" title={p.title} aria-label={plain ? p.title : undefined} aria-current={route.value.page === p.id ? 'page' : undefined} onClick={() => { go(p.id); done?.(); }}>
    {plain ? <Icon of={p.icon} /> : <Tile page={p.id} icon={p.icon} />}{!plain && <span class="tab-name">{p.title}</span>}{count(p.badge?.() ?? 0)}
  </button>
);
const Tab = ({ p, sortable, done }: { p: PageDef; sortable?: boolean; done?: () => void }) => {
  const starred = setting('starred').includes(p.id);
  return (
    <div class="tab" style={{ '--tint': tintOf(p.id) }} data-sort-id={sortable ? p.id : undefined} data-out={`page:${p.id}`} data-out-name={p.title} onContextMenu={e => openMenu(e, tabMenu(p), p.title)}>
      <Go p={p} done={done} />
      <button type="button" class="tab-star" data-no-drag aria-label={starred ? `Remove star from ${p.title}` : `Star ${p.title}`} aria-pressed={starred} onClick={() => toggleStar(p.id)}><Icon of={starred ? 'starred' : 'star'} size={14} /></button>
      {sortable && <span class="tab-grip" data-grip aria-hidden="true"><Icon of="grip" size={16} /></span>}
    </div>
  );
};
/** A shortcut to one list, goal, note or anything else. */
const Shortcut = ({ tab, r, sortable, done }: { tab: string; r: Rec; sortable?: boolean; done?: () => void }) => {
  const page = kindInfo(r.kind)!.page, title = titleOf(r);
  return (
    <div class="tab shortcut" style={{ '--tint': tintOf(page) }} data-sort-id={sortable ? tab : undefined} onContextMenu={e => openMenu(e, shortcutMenu(tab), title)}>
      <button type="button" class="tab-go" title={title} onClick={() => { openRec(r); done?.(); }}><Tile page={page} icon={getPage(page)!.icon} /><span class="tab-name">{title}</span></button>
      {sortable && <span class="tab-grip" data-grip aria-hidden="true"><Icon of="grip" size={16} /></span>}
    </div>
  );
};
/** The groups as they show in the lists: pinned pages sit above them, and the system pages below. */
const listed = () => {
  const pins = currentPins();
  const all = fullLayout();
  return currentLayout().filter(g => g.id !== 'system').map(g => ({ id: g.id, all: all.find(x => x.id === g.id)!.tabs, tabs: g.tabs.filter(t => !pins.includes(t) && shown(t)) }));
};
/** A place among the tabs on show, turned into a place among all of the group's tabs. */
export const placeIn = (all: string[], shown: string[], id: string, i: number) => {
  const before = shown.filter(t => t !== id)[i], rest = all.filter(t => t !== id);
  return before ? rest.indexOf(before) : rest.length;
};

/** The list of pages by group: the desktop sidebar, and "Arrange" on a phone. */
export const Tabs = ({ done }: { done?: () => void }) => {
  const ref = useSortable((id, group, i) => { const g = listed().find(x => x.id === group)!; moveTab(id, group, placeIn(g.all, g.tabs, id, i)); });
  const closed = setting('closedGroups');
  const starred = setting('starred').filter(id => getPage(id) && !isPageArchived(id));
  const flip = (id: string) => setSetting('closedGroups', closed.includes(id) ? closed.filter(x => x !== id) : [...closed, id]);
  const Group = ({ id, name, tabs, sortable }: { id: string; name: string; tabs: string[]; sortable: boolean }) => (
    <section class="tab-group">
      <button type="button" class="group-head" data-out={id === 'starred' ? undefined : `group:${id}`} data-out-name={name} aria-expanded={!closed.includes(id)} onClick={() => flip(id)}><span>{name}</span><Icon of={closed.includes(id) ? 'right' : 'down'} size={14} /></button>
      {!closed.includes(id) && <div data-sort-list={sortable ? id : undefined}>{tabs.map(t => { const r = isShortcut(t) && recOf(t); return r ? <Shortcut key={t} tab={t} r={r} sortable={sortable} done={done} /> : <Tab key={t} p={getPage(t)!} sortable={sortable} done={done} />; })}{!tabs.length && <p class="tab-none">Drag pages here</p>}</div>}
    </section>
  );
  return (
    <div class="tabs" ref={ref} data-scroll>
      {starred.length > 0 && Group({ id: 'starred', name: 'Starred', tabs: starred, sortable: false })}
      {listed().filter(g => g.tabs.length || setting('sections').some(s => s.id === g.id)).map(g => Group({ id: g.id, name: groupName(g.id), tabs: g.tabs, sortable: true }))}
      <button type="button" class="edit-side" title="Edit the sidebar" onClick={() => { editingSidebar.value = true; }}><Icon of="pencil" size={14} /><span>Edit the sidebar</span></button>
    </div>
  );
};

const ICONS: Record<string, string> = { today: 'sun', grow: 'target', money: 'wallet', body: 'heart-pulse', home: 'house-plug', mind: 'note' };
const sectionWith = (page: string) => currentLayout().find(g => g.id !== 'system' && g.tabs.includes(page))?.id ?? '';
/** The one section that is open in the short sidebar. It follows the page being looked at, and is not kept. */
const openSection = signal<string | null>(null);
/** The short sidebar: a line for each section, one open at a time, then starred pages and the last few used. */
export const ShortTabs = ({ all }: { all: () => void }) => {
  const ref = useSortable((id, group, i) => { const g = fullLayout().find(x => x.id === group)!; moveTab(id, group, placeIn(g.tabs, tabsOf(group), id, i)); });
  const tabsOf = (id: string) => currentLayout().find(g => g.id === id)!.tabs.filter(t => t !== 'home' && shown(t));
  const pins = currentPins(), here = route.value.page;
  // A page opened from elsewhere opens its section, unless it is in easy reach at the top already.
  useEffect(() => { if (!pins.includes(here)) { const s = sectionWith(here); if (s) openSection.value = s; } }, [here]);
  const at = openSection.value, groups = currentLayout().filter(g => g.id !== 'system' && (tabsOf(g.id).length || setting('sections').some(s => s.id === g.id)));
  const starred = setting('starred').filter(id => getPage(id) && !isPageArchived(id));
  const last = recent.value.filter(id => id !== here && getPage(id) && !isPageArchived(id) && getPage(id)!.group !== 'system' && !pins.includes(id) && !starred.includes(id)).slice(0, 4);
  return (
    <div class="tabs short-tabs" ref={ref} data-scroll>
      {groups.map(g => { const name = groupName(g.id), on = at === g.id, tabs = tabsOf(g.id), n = tabs.reduce((t, id) => t + (pins.includes(id) ? 0 : getPage(id)?.badge?.() ?? 0), 0); return (
        <section class={`tab-group ${on ? 'on' : ''}`} key={g.id}>
          <button type="button" class="group-head" data-out={`group:${g.id}`} data-out-name={name} aria-expanded={on} onClick={() => { openSection.value = on ? null : g.id; }}><Icon of={ICONS[g.id] ?? 'layout-grid'} size={18} /><span>{name}</span>{!on && count(n)}<Icon of={on ? 'down' : 'right'} size={14} /></button>
          {on && <div data-sort-list={g.id}>{tabs.map(t => { const r = isShortcut(t) && recOf(t); return r ? <Shortcut key={t} tab={t} r={r} sortable /> : <Tab key={t} p={getPage(t)!} sortable />; })}{!tabs.length && <p class="tab-none">Drag pages here</p>}</div>}
        </section>); })}
      {starred.length > 0 && <section class="tab-group near"><h3>Starred</h3>{starred.map(id => <Tab key={id} p={getPage(id)!} />)}</section>}
      {last.length > 0 && <section class="tab-group near"><h3>Used lately</h3>{last.map(id => <Tab key={id} p={getPage(id)!} />)}</section>}
      <button type="button" class="edit-side" onClick={all}><Icon of="layout-grid" size={14} /><span>All pages</span></button>
      <button type="button" class="edit-side" title="Edit the sidebar" onClick={() => { editingSidebar.value = true; }}><Icon of="pencil" size={14} /><span>Edit the sidebar</span></button>
    </div>
  );
};

/** The narrowest and widest the sidebar goes. */
export const WIDE = [210, 440] as const;
const fit = (n: number) => Math.round(Math.max(WIDE[0], Math.min(WIDE[1], n)));

export const Sidebar = ({ all }: { all: () => void }) => {
  const [drag, setDrag] = useState<number | null>(null);
  const slim = setting('sidebar') === 'slim', width = drag ?? setting('sidebarWidth'), pins = currentPins(), out = useDragOut(), short = setting('sidebarShape') === 'short' && !slim;
  const pull = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const from = e.clientX - width, el = e.currentTarget as HTMLElement;
    let to = width;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => setDrag((to = fit(ev.clientX - from)));
    const end = () => { el.removeEventListener('pointermove', move); el.removeEventListener('lostpointercapture', end); if (to !== width) setSetting('sidebarWidth', to); setDrag(null); };
    el.addEventListener('pointermove', move);
    el.addEventListener('lostpointercapture', end);
  };
  return (
    <aside class={`sidebar side-${setting('sidebarSize')} ${slim ? 'slim' : ''} ${short ? 'short' : ''}`} style={slim ? undefined : { width: `${width}px` }} aria-label="Pages" ref={out}>
      <div class="side-top">
        <button type="button" class="side-search" aria-label="Search" onClick={() => { searchOpen.value = true; }}><Icon of="search" size={18} /><span>Search</span><kbd>Ctrl F</kbd></button>
        <button type="button" class="icon-btn" aria-label={slim ? 'Open the sidebar' : 'Shrink the sidebar'} onClick={() => setSetting('sidebar', slim ? 'full' : 'slim')}><Icon of="sidebar" /></button>
      </div>
      <div class="pins">{pins.map(id => { const p = getPage(id)!; return <div class="pin" key={id} style={{ '--tint': tintOf(id) }} data-sort-id={id} data-out={`page:${id}`} data-out-name={p.title} onContextMenu={e => openMenu(e, tabMenu(p), p.title)}><Go p={p} /></div>; })}</div>
      {/* Squeezed to symbols, the names of sections would say nothing, so every page shows. */}
      {short ? <ShortTabs all={all} /> : <Tabs />}
      <div class="side-foot">{allPages().filter(p => p.group === 'system' && !pins.includes(p.id)).map(p => <div key={p.id} data-sort-id={p.id} data-out={`page:${p.id}`} data-out-name={p.title} onContextMenu={e => openMenu(e, tabMenu(p), p.title)}><Go p={p} plain /></div>)}</div>
      {!slim && <div class="side-edge" role="separator" tabIndex={0} aria-orientation="vertical" aria-label="Sidebar width" aria-valuemin={WIDE[0]} aria-valuemax={WIDE[1]} aria-valuenow={width} title="Drag to change the width, double-click to reset" onPointerDown={pull} onDblClick={() => setSetting('sidebarWidth', DEFAULTS.sidebarWidth)}
        onKeyDown={e => { const by = { ArrowLeft: -12, ArrowRight: 12 }[e.key]; if (by) { e.preventDefault(); setSetting('sidebarWidth', fit(width + by)); } }} />}
    </aside>
  );
};

/** Every page as a grid of symbols, behind "All pages". */
export const AllPages = ({ done }: { done: () => void }) => {
  const [arrange, setArrange] = useState(false);
  const flip = <button type="button" class="link" onClick={() => setArrange(!arrange)}>{arrange ? 'Done' : 'Arrange'}</button>;
  if (arrange) return <div class="arrange-tabs"><Tabs done={done} />{flip}</div>;
  const starred = setting('starred').filter(id => getPage(id) && !isPageArchived(id));
  const groups = [...(starred.length ? [{ id: 'starred', tabs: starred }] : []), ...currentLayout().map(g => ({ ...g, tabs: g.tabs.filter(shown) })).filter(g => g.tabs.length)];
  return (
    <div class="all-pages">
      {groups.map(g => (
        <section key={g.id}><h3>{g.id === 'starred' ? 'Starred' : groupName(g.id)}</h3>
          <div>{g.tabs.map(id => { const r = isShortcut(id) && recOf(id); if (r) { const page = kindInfo(r.kind)!.page; return (
            <button type="button" class="app-tile" key={id} onClick={() => { openRec(r); done(); }} onContextMenu={e => openMenu(e, shortcutMenu(id), titleOf(r))}><Tile page={page} icon={getPage(page)!.icon} size={26} /><span>{titleOf(r)}</span></button>); }
            const p = getPage(id)!; return (
            <button type="button" class="app-tile" key={id} aria-current={route.value.page === id ? 'page' : undefined} onClick={() => { go(id); done(); }} onContextMenu={e => openMenu(e, tabMenu(p), p.title)}>
              <Tile page={id} icon={p.icon} size={26} /><span>{p.title}</span>{count(p.badge?.() ?? 0)}
            </button>); })}</div>
        </section>
      ))}
      {flip}
    </div>
  );
};
export const BottomBar = ({ more }: { more: () => void }) => {
  const pins = currentPins().slice(0, 3);
  const elsewhere = !pins.includes(route.value.page);
  const hidden = allPages().filter(p => !pins.includes(p.id)).some(p => (p.badge?.() ?? 0) > 0);
  return (
    <nav class="bottom-bar" aria-label="Pinned pages" style={{ gridTemplateColumns: `repeat(${pins.length + 2}, minmax(0, 1fr))` }}>
      {pins.map(id => {
        const p = getPage(id)!;
        const n = p.badge?.() ?? 0;
        return (
          <button type="button" key={id} aria-current={route.value.page === id ? 'page' : undefined} onClick={() => go(id)} onContextMenu={e => openMenu(e, tabMenu(p), p.title)}>
            <Icon of={p.icon} size={22} /><span>{p.title}</span>{n > 0 && <b class="badge">{n > 99 ? '99+' : n}</b>}
          </button>
        );
      })}
      <button type="button" onClick={() => { searchOpen.value = true; }}><Icon of="search" size={22} /><span>Find</span></button>
      <button type="button" aria-current={elsewhere ? 'page' : undefined} onClick={more}><Icon of="menu" size={22} /><span>All pages</span>{hidden && <b class="badge dot" />}</button>
    </nav>
  );
};
