/** Sections, order and size of the sidebar, in one place. Works the same on a phone. */
import { useState } from 'preact/hooks';
import { groupName } from '../core/registry';
import { fullLayout, setSetting, setting } from '../core/settings';
import { go } from '../core/nav';
import { archived } from '../core/store';
import { Icon } from '../core/icons';
import { Dialog, openMenu, renameBox, Segmented, useSortable } from '../core/ui';
import { addSection, editingSidebar, moveSection, openSections, renameSection, resetSidebar, resetSize, sectionMenu } from './sections';
import { WIDE } from './Sidebar';

export const EditSidebar = () => {
  const [name, setName] = useState('');
  const close = () => { editingSidebar.value = false; };
  // Places are among the sections on show, so archived ones in between stay where they are.
  const drag = useSortable((id, _list, i) => {
    const rest = fullLayout().filter(g => g.id !== id), before = openSections().filter(g => g.id !== id)[i];
    moveSection(id, before ? rest.findIndex(g => g.id === before.id) : rest.length - 1);
  });
  const away = setting('pagesArchived').length + setting('sectionsArchived').length + archived.value.filter(r => !r.data._archived.by).length;
  return (
    <Dialog title="Edit the sidebar" onClose={close}>
      <div ref={drag}>
        <ul class="side-sections" data-sort-list="sections">{openSections().map(g => { const n = groupName(g.id); return (
          <li key={g.id} data-sort-id={g.id} onContextMenu={e => openMenu(e, menuOf(g.id), n)}>
            <span class="grip" data-grip aria-hidden="true"><Icon of="grip" size={16} /></span>
            <button type="button" class="side-name" onClick={() => renameBox({ title: 'Rename this section', value: n, save: t => renameSection(g.id, t) })}><b>{n}</b><small>{g.tabs.length === 1 ? '1 item' : g.tabs.length ? `${g.tabs.length} items` : 'Empty'}</small></button>
            <button type="button" class="icon-btn" aria-label={`More for ${n}`} onClick={e => openMenu(e, menuOf(g.id), n)}><Icon of="dots" size={16} /></button>
          </li>); })}</ul>
      </div>
      <form class="add-bar" onSubmit={e => { e.preventDefault(); if (name.trim()) { addSection(name); setName(''); } }}>
        <input aria-label="New section" placeholder="New section" maxLength={40} value={name} onInput={e => setName(e.currentTarget.value)} /><button class="btn primary">Add</button>
      </form>
      <p class="muted small">To move a page, drag it in the sidebar, or right click it and choose Move to section. Tasks, goals, lists and notes can go in too: right click one and choose Add to the sidebar. On a phone, press and hold instead.</p>
      <div class="side-size">
        <div class="set"><span>Pages</span><Segmented label="Pages" value={setting('sidebarShape')} set={v => setSetting('sidebarShape', v)} options={[{ value: 'short', label: 'A line for each section' }, { value: 'long', label: 'One long list' }]} /></div>
        <div class="set"><span>Row size</span><Segmented label="Row size" value={setting('sidebarSize')} set={v => setSetting('sidebarSize', v)} options={[{ value: 'small', label: 'Small' }, { value: 'medium', label: 'Medium' }, { value: 'large', label: 'Large' }]} /></div>
        <label class="set"><span>Width</span><span class="slide"><input type="range" min={WIDE[0]} max={WIDE[1]} step={2} value={setting('sidebarWidth')} onInput={e => setSetting('sidebarWidth', +e.currentTarget.value)} /><output>{setting('sidebarWidth')}</output></span></label>
      </div>
      <div class="buttons"><button type="button" class="link side-only" onClick={resetSize}>Reset the size</button><button type="button" class="link" onClick={() => void resetSidebar()}>Reset everything</button>
        <button type="button" class="link" onClick={() => { close(); go('archive'); }}>Archive{away ? ` (${away})` : ''}</button></div>
    </Dialog>
  );
};
const menuOf = (id: string) => sectionMenu(id).filter(m => m.label !== 'Edit sections');
