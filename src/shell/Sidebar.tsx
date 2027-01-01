import { allPages, getPage, GROUPS, type PageDef } from '../core/registry';
import { currentLayout, currentPins, moveTab, setSetting, setting } from '../core/settings';
import { go, route } from '../core/nav';
import { Icon } from '../core/icons';
import { openMenu, useSortable, type MenuItem } from '../core/ui';

export const toggleStar = (id: string) => {
  const s = setting('starred');
  setSetting('starred', s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
};
export const tabMenu = (p: PageDef): MenuItem[] => {
  const pins = currentPins();
  return [
    { label: setting('starred').includes(p.id) ? 'Remove star' : 'Star', run: () => toggleStar(p.id) },
    { label: 'Open on start', off: setting('startPage') === p.id, run: () => setSetting('startPage', p.id) },
    {
      label: 'Pin to phone bar', off: pins.includes(p.id),
      children: pins.map((old, i) => ({ label: `Swap with ${getPage(old)!.title}`, run: () => setSetting('pins', pins.map((x, j) => (j === i ? p.id : x))) })),
    },
    {
      label: 'Move to group',
      children: GROUPS.filter(g => !currentLayout().find(l => l.id === g.id)!.tabs.includes(p.id)).map(g => ({ label: g.name, run: () => moveTab(p.id, g.id, 999) })),
    },
  ];
};

const Tab = ({ p, sortable, done }: { p: PageDef; sortable?: boolean; done?: () => void }) => {
  const n = p.badge?.() ?? 0;
  const starred = setting('starred').includes(p.id);
  return (
    <div class="tab" data-sort-id={sortable ? p.id : undefined} onContextMenu={e => openMenu(e, tabMenu(p), p.title)}>
      <button type="button" class="tab-go" title={p.title} aria-current={route.value.page === p.id ? 'page' : undefined} onClick={() => { go(p.id); done?.(); }}>
        <Icon of={p.icon} /><span class="tab-name">{p.title}</span>{n > 0 && <b class="badge">{n > 99 ? '99+' : n}</b>}
      </button>
      <button type="button" class="tab-star" data-no-drag aria-label={starred ? `Remove star from ${p.title}` : `Star ${p.title}`} aria-pressed={starred} onClick={() => toggleStar(p.id)}><Icon of={starred ? 'starred' : 'star'} size={12} /></button>
      {sortable && <span class="tab-grip" data-grip aria-hidden="true"><Icon of="grip" size={12} /></span>}
    </div>
  );
};

/** Used as the desktop sidebar and, on a phone, inside the "More" sheet. */
export const Tabs = ({ done }: { done?: () => void }) => {
  const ref = useSortable((id, group, i) => moveTab(id, group, i));
  const closed = setting('closedGroups');
  const starred = setting('starred').map(getPage).filter(p => !!p);
  const flip = (id: string) => setSetting('closedGroups', closed.includes(id) ? closed.filter(x => x !== id) : [...closed, id]);
  const Group = ({ id, name, tabs, sortable }: { id: string; name: string; tabs: PageDef[]; sortable: boolean }) => (
    <section class="tab-group">
      <button type="button" class="group-head" aria-expanded={!closed.includes(id)} onClick={() => flip(id)}><span>{name}</span><Icon of={closed.includes(id) ? 'right' : 'down'} size={10} /></button>
      {!closed.includes(id) && <div data-sort-list={sortable ? id : undefined}>{tabs.map(p => <Tab key={p.id} p={p} sortable={sortable} done={done} />)}</div>}
    </section>
  );
  return (
    <div class="tabs" ref={ref} data-scroll>
      {starred.length > 0 && Group({ id: 'starred', name: 'Starred', tabs: starred, sortable: false })}
      {currentLayout().filter(g => g.tabs.length).map(g => Group({ id: g.id, name: GROUPS.find(x => x.id === g.id)!.name, tabs: g.tabs.map(t => getPage(t)!), sortable: true }))}
    </div>
  );
};

export const Sidebar = () => {
  const slim = setting('sidebar') === 'slim';
  return (
    <aside class={`sidebar ${slim ? 'slim' : ''}`} aria-label="Pages">
      <div class="side-top">
        <span class="brand">Life</span>
        <button type="button" class="icon-btn" aria-label={slim ? 'Open the sidebar' : 'Shrink the sidebar'} onClick={() => setSetting('sidebar', slim ? 'full' : 'slim')}><Icon of="sidebar" /></button>
      </div>
      <Tabs />
    </aside>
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
