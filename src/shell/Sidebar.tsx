import { useState } from 'preact/hooks';
import { allPages, firstName, getPage, GROUPS, groupName, type PageDef } from '../core/registry';
import { currentLayout, currentPins, moveTab, setSetting, setting } from '../core/settings';
import { go, route } from '../core/nav';
import { tintOf } from '../core/looks';
import { Icon } from '../core/icons';
import { openMenu, renameNamed, Tile, useSortable, type MenuItem } from '../core/ui';
import { useDragOut } from '../core/drag';
import { homeItem } from '../pages/home/cards';
import { searchOpen } from './Search';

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
      label: 'Move to group', icon: 'sidebar',
      children: GROUPS.filter(g => !currentLayout().find(l => l.id === g.id)!.tabs.includes(p.id)).map(g => ({ label: groupName(g.id), run: () => moveTab(p.id, g.id, 999) })),
    },
  ];
};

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
/** The groups as they show in the lists: pinned pages sit above them, and the system pages below. */
const listed = () => {
  const pins = currentPins();
  return currentLayout().filter(g => g.id !== 'system').map(g => ({ id: g.id, all: g.tabs, tabs: g.tabs.filter(t => !pins.includes(t)) }));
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
  const starred = setting('starred').map(getPage).filter(p => !!p);
  const flip = (id: string) => setSetting('closedGroups', closed.includes(id) ? closed.filter(x => x !== id) : [...closed, id]);
  const Group = ({ id, name, tabs, sortable }: { id: string; name: string; tabs: PageDef[]; sortable: boolean }) => (
    <section class="tab-group">
      <button type="button" class="group-head" data-out={id === 'starred' ? undefined : `group:${id}`} data-out-name={name} aria-expanded={!closed.includes(id)} onClick={() => flip(id)}><span>{name}</span><Icon of={closed.includes(id) ? 'right' : 'down'} size={14} /></button>
      {!closed.includes(id) && <div data-sort-list={sortable ? id : undefined}>{tabs.map(p => <Tab key={p.id} p={p} sortable={sortable} done={done} />)}</div>}
    </section>
  );
  return (
    <div class="tabs" ref={ref} data-scroll>
      {starred.length > 0 && Group({ id: 'starred', name: 'Starred', tabs: starred, sortable: false })}
      {listed().filter(g => g.tabs.length).map(g => Group({ id: g.id, name: groupName(g.id), tabs: g.tabs.map(t => getPage(t)!), sortable: true }))}
    </div>
  );
};

export const Sidebar = () => {
  const slim = setting('sidebar') === 'slim', pins = currentPins(), out = useDragOut();
  return (
    <aside class={`sidebar ${slim ? 'slim' : ''}`} aria-label="Pages" ref={out}>
      <div class="side-top">
        <button type="button" class="side-search" aria-label="Search" onClick={() => { searchOpen.value = true; }}><Icon of="search" size={18} /><span>Search</span><kbd>Ctrl F</kbd></button>
        <button type="button" class="icon-btn" aria-label={slim ? 'Open the sidebar' : 'Shrink the sidebar'} onClick={() => setSetting('sidebar', slim ? 'full' : 'slim')}><Icon of="sidebar" /></button>
      </div>
      <div class="pins">{pins.map(id => { const p = getPage(id)!; return <div class="pin" key={id} style={{ '--tint': tintOf(id) }} data-sort-id={id} data-out={`page:${id}`} data-out-name={p.title} onContextMenu={e => openMenu(e, tabMenu(p), p.title)}><Go p={p} /></div>; })}</div>
      <Tabs />
      <div class="side-foot">{allPages().filter(p => p.group === 'system' && !pins.includes(p.id)).map(p => <div key={p.id} data-sort-id={p.id} data-out={`page:${p.id}`} data-out-name={p.title} onContextMenu={e => openMenu(e, tabMenu(p), p.title)}><Go p={p} plain /></div>)}</div>
    </aside>
  );
};

/** Every page as a grid of symbols, behind "More" on a phone. */
export const AllPages = ({ done }: { done: () => void }) => {
  const [arrange, setArrange] = useState(false);
  const flip = <button type="button" class="link" onClick={() => setArrange(!arrange)}>{arrange ? 'Done' : 'Arrange'}</button>;
  if (arrange) return <><Tabs done={done} />{flip}</>;
  const starred = setting('starred').filter(getPage);
  const groups = [...(starred.length ? [{ id: 'starred', tabs: starred }] : []), ...currentLayout().filter(g => g.tabs.length)];
  return (
    <div class="all-pages">
      {groups.map(g => (
        <section key={g.id}><h3>{g.id === 'starred' ? 'Starred' : groupName(g.id)}</h3>
          <div>{g.tabs.map(id => { const p = getPage(id)!; return (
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
  const pins = currentPins();
  const elsewhere = !pins.includes(route.value.page);
  const hidden = allPages().filter(p => !pins.includes(p.id)).some(p => (p.badge?.() ?? 0) > 0);
  return (
    <nav class="bottom-bar" aria-label="Pinned pages">
      {pins.map(id => {
        const p = getPage(id)!;
        const n = p.badge?.() ?? 0;
        return (
          <button type="button" key={id} aria-current={route.value.page === id ? 'page' : undefined} onClick={() => go(id)} onContextMenu={e => openMenu(e, tabMenu(p), p.title)}>
            <Icon of={p.icon} size={22} /><span>{p.title}</span>{n > 0 && <b class="badge">{n > 99 ? '99+' : n}</b>}
          </button>
        );
      })}
      <button type="button" aria-current={elsewhere ? 'page' : undefined} onClick={more}><Icon of="menu" size={22} /><span>More</span>{hidden && <b class="badge dot" />}</button>
    </nav>
  );
};
