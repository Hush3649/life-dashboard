/** Everything that can be done to the sidebar's sections, and to a page as a whole. Each step can be undone. */
import { batch, signal } from '@preact/signals';
import { firstName, getPage, groupName } from '../core/registry';
import { ALWAYS, DEFAULTS, fullLayout, moveTab, setSetting, setting, type Settings } from '../core/settings';
import { newId } from '../core/store';
import { confirmBox, renameNamed, toast, type MenuItem } from '../core/ui';
import { setName } from '../core/names';

export const editingSidebar = signal(false);

const KEYS = ['sidebarShape', 'layout', 'sections', 'sectionsOff', 'sectionsArchived', 'pagesArchived', 'closedGroups', 'starred', 'startPage', 'sidebar', 'sidebarSize', 'sidebarWidth'] as const;
/** Makes a change and offers the way back. */
const change = (said: string, run: () => void) => {
  const was = KEYS.map(k => [k, setting(k)] as [keyof Settings, never]);
  batch(run);
  toast(said, { label: 'Undo', run: () => batch(() => { for (const [k, v] of was) if (setting(k) !== v) setSetting(k, v); }) });
};
const without = (list: string[], id: string) => list.filter(x => x !== id);

export const addSection = (name: string) => {
  const id = `own-${newId()}`;
  const before = fullLayout();
  batch(() => {
    setSetting('sections', [...setting('sections'), { id, name: name.trim() }]);
    setSetting('layout', [...before.filter(g => g.id !== 'system'), { id, tabs: [] }, ...before.filter(g => g.id === 'system')]);
  });
  return id;
};
/** `index` is counted without the moved section. */
export const moveSection = (id: string, index: number) => {
  const all = fullLayout(), it = all.find(g => g.id === id);
  if (!it || id === 'system') return;
  const rest = all.filter(g => g !== it);
  rest.splice(Math.max(0, Math.min(index, rest.length - 1)), 0, it);
  setSetting('layout', rest);
};
const inUse = () => fullLayout().filter(g => g.id !== 'system' && !setting('sectionsArchived').includes(g.id));
/** One section always stays, so that pages have somewhere to be. */
export const canGo = (id: string) => id !== 'system' && inUse().some(g => g.id !== id);
/** The section just above, or the one below the first. */
const neighbour = (id: string) => { const all = inUse(), i = all.findIndex(g => g.id === id); return (all[i - 1] ?? all.find(g => g.id !== id))!; };

export const removeSection = (id: string) => {
  const name = groupName(id), to = neighbour(id), mine = fullLayout().find(g => g.id === id)!.tabs;
  change(`${name} removed.${mine.length ? ` What was in it is now under ${groupName(to.id)}.` : ''}`, () => {
    setSetting('layout', fullLayout().filter(g => g.id !== id).map(g => (g.id === to.id ? { ...g, tabs: [...g.tabs, ...mine] } : g)));
    if (setting('sections').some(s => s.id === id)) setSetting('sections', setting('sections').filter(s => s.id !== id));
    else setSetting('sectionsOff', [...without(setting('sectionsOff'), id), id]);
    setSetting('sectionsArchived', without(setting('sectionsArchived'), id));
  });
};
export const archiveSection = (id: string) => {
  const to = neighbour(id), keep = fullLayout().find(g => g.id === id)!.tabs.filter(t => ALWAYS.includes(t));
  change(`${groupName(id)} and its pages are in the archive`, () => {
    for (const t of keep) moveTab(t, to.id, 999);
    setSetting('sectionsArchived', [...without(setting('sectionsArchived'), id), id]);
    const gone = fullLayout().find(g => g.id === id)!.tabs;
    if (gone.includes(setting('startPage'))) setSetting('startPage', 'home');
  });
};
export const sectionBack = (id: string) => { setSetting('sectionsArchived', without(setting('sectionsArchived'), id)); toast(`${groupName(id)} is back in the sidebar`); };

export const archivePage = (id: string) => change(`${getPage(id)!.title} is in the archive. Its reminders and home card are hidden too.`, () => {
  setSetting('pagesArchived', [...without(setting('pagesArchived'), id), id]);
  if (setting('startPage') === id) setSetting('startPage', 'home');
});
/** Out of the archive. A page whose whole section is there moves to one that is in use. */
export const pageBack = (id: string) => batch(() => {
  setSetting('pagesArchived', without(setting('pagesArchived'), id));
  const at = fullLayout().find(g => g.tabs.includes(id))!;
  if (setting('sectionsArchived').includes(at.id)) moveTab(id, inUse()[0].id, 999);
  toast(`${getPage(id)!.title} is back`);
});

export const inSidebar = (rec: string) => fullLayout().some(g => g.tabs.includes(`rec:${rec}`));
export const addShortcut = (rec: string, section: string) => change(`Added to ${groupName(section)} in the sidebar`, () => moveTab(`rec:${rec}`, section, 999));
export const dropShortcut = (tab: string) => change('Taken out of the sidebar', () => setSetting('layout', fullLayout().map(g => ({ ...g, tabs: without(g.tabs, tab) }))));
export const openSections = inUse;

export const sectionMenu = (id: string): MenuItem[] => [
  renameNamed(`group:${id}`, firstName(`group:${id}`), { title: 'Rename this section' }),
  { label: 'Edit sections', icon: 'sidebar', run: () => { editingSidebar.value = true; } },
  { label: 'Archive this section', icon: 'archive', off: !canGo(id), run: () => archiveSection(id) },
  { label: 'Remove this section', icon: 'trash', off: !canGo(id), run: () => removeSection(id) },
];

const SIZE = ['sidebar', 'sidebarSize', 'sidebarWidth'] as const;
export const resetSize = () => change('Sidebar size reset', () => { for (const k of SIZE) setSetting(k, DEFAULTS[k] as never); });
export const resetSidebar = async () => {
  if (!(await confirmBox({ title: 'Reset the sidebar?', body: 'Order, size and sections go back to how they came. Sections you made go, and archived pages and sections come back. Nothing inside your pages changes.', yes: 'Reset' }))) return;
  change('The sidebar is back to how it came', () => { for (const k of KEYS) if (k !== 'starred' && k !== 'startPage') setSetting(k, DEFAULTS[k] as never); });
};
/** The name is kept with the other names, so that it can be put back to what it came with. */
export const renameSection = (id: string, name: string) => setName(`group:${id}`, name, firstName(`group:${id}`));
