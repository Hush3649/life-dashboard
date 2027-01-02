/** The right-click menu for anything that has none of its own: a picture, a page, the sidebar, the banner or an empty space. */
import { NIGHTS } from '../core/nights';
import { isDark } from '../core/theme';
import { useEffect, useState } from 'preact/hooks';
import { getPage, groupName } from '../core/registry';
import { setSetting, setting } from '../core/settings';
import { go, route } from '../core/nav';
import { Dialog, extrasFor, openMenu, toast, type MenuItem } from '../core/ui';
import { arranging, choosingCards, homeItem } from '../pages/home/cards';
import { sizingPage } from '../pages/home/Sizes';
import { deskItems } from '../orb/desk';
import { adding } from './adding';
import { pictureItems, PictureChooser } from './Pictures';
import { newLink } from './QuickLinks';
import { searchOpen } from './Search';
import { tabMenu } from './Sidebar';
import { editingSidebar, resetSidebar, resetSize, sectionMenu } from './sections';

const search: MenuItem = { label: 'Search everything', icon: 'search', line: true, run: () => { searchOpen.value = true; } };
const pageItems = (): MenuItem[] => {
  const p = getPage(route.peek().page)!;
  return [
    ...(p.quickAdd ?? []).map(a => ({ label: a.label, icon: 'plus', run: () => { adding.value = a; } })),
    ...(p.id === 'home' ? [
      { label: 'Add cards', icon: 'plus', run: () => { choosingCards.value = true; } },
      { label: arranging.peek() ? 'Finish arranging' : 'Arrange cards', icon: 'layout-grid', run: () => { arranging.value = !arranging.peek(); } },
    ] : [...tabMenu(p).map((m, i) => ({ ...m, line: !i && !!p.quickAdd?.length })), ...(innerWidth > 720 ? [{ label: 'Size of this page', icon: 'maximize', run: () => { sizingPage.value = p.id; } }] : [])]),
    ...deskItems(p.id === 'home' ? '' : `page:${p.id}`),
    search,
    { label: 'Settings', icon: 'gear', run: () => go('preferences') },
  ];
};
const BANNERS = [['map', 'Map'], ['street', 'Street'], ['own', 'My own picture'], ['none', 'No banner']] as const;

/** What a right click on this spot offers, or nothing to leave it to the browser. */
const itemsFor = (el: Element): { items: MenuItem[]; title: string } | null => {
  const page = getPage(route.peek().page)!;
  const group = el.closest<HTMLElement>('.group-head[data-out]');
  if (group) {
    const id = group.dataset.out!.slice(6), closed = setting('closedGroups').includes(id);
    return { title: groupName(id), items: [homeItem(group.dataset.out!), ...sectionMenu(id).map(m => ({ ...m })), { label: closed ? 'Open the section' : 'Close the section', icon: closed ? 'down' : 'right', run: () => setSetting('closedGroups', closed ? setting('closedGroups').filter(x => x !== id) : [...setting('closedGroups'), id]) }] };
  }
  if (el.closest('.sidebar')) {
    const slim = setting('sidebar') === 'slim';
    return { title: 'Sidebar', items: [{ label: 'Edit the sidebar', icon: 'pencil', run: () => { editingSidebar.value = true; } }, { label: slim ? 'Widen the sidebar' : 'Shrink the sidebar', icon: 'sidebar', run: () => setSetting('sidebar', slim ? 'full' : 'slim') }, { label: 'Reset', icon: 'repeat', children: [{ label: 'Size only', run: resetSize }, { label: 'Everything in the sidebar', run: () => void resetSidebar() }] }, search, { label: 'Settings', icon: 'gear', run: () => go('preferences') }] };
  }
  if (el.closest('.top-bar')) return { title: 'Quick links', items: [{ label: 'Add a quick link', icon: 'plus', run: () => { newLink.value = true; } }, search] };
  if (el.closest('.banner')) return { title: 'Banner', items: [...(isDark() ? [{ label: 'Night', children: [...NIGHTS, { id: 'real' as const, name: 'Match the weather' }].map(n => ({ label: n.name, off: setting('night') === n.id, run: () => setSetting('night', n.id) })) }] : []), ...BANNERS.map(([id, label]) => ({ label, off: setting('banner') === id, run: () => { setSetting('banner', id); if (id === 'own' && !setting('bannerPicture')) go('preferences'); } }))] };
  if (el.closest('.checkins')) return { title: 'Daily questions', items: [{ label: 'Hide them on Home', icon: 'close', run: () => { setSetting('homeCheckins', false); toast('Daily questions hidden. Add cards brings them back.', { label: 'Undo', run: () => setSetting('homeCheckins', true) }); } }] };
  if (!el.closest('main')) return null;
  const pic = el.closest('.card, .page-head')?.querySelector<HTMLElement>(':scope > .photo[data-pic]');
  const mine = extrasFor(el);
  return { title: page.title, items: [...(pic ? pictureItems(pic.dataset.pic!, pic.dataset.picOf).map(m => ({ ...m, line: false })) : []), ...mine, ...pageItems().map((m, i) => (!i && (pic || mine.length) ? { ...m, line: true } : m))] };
};

const AddBox = ({ what, close }: { what: { label: string; run: (text: string) => void }; close: () => void }) => {
  const [text, setText] = useState('');
  return (
    <Dialog title={what.label} onClose={close}>
      <form onSubmit={e => { e.preventDefault(); if (!text.trim()) return; what.run(text.trim()); close(); toast('Added'); }}>
        <input autofocus required aria-label={what.label} value={text} onInput={e => setText(e.currentTarget.value)} />
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Add</button></footer>
      </form>
    </Dialog>
  );
};

/** Put once at the root of the app. */
export const Menus = () => {
  useEffect(() => {
    const show = (e: MouseEvent) => {
      const el = e.target as Element;
      // Typing, links, open dialogs and picked-out text keep the browser's own menu, with its spelling, copy and paste.
      if (e.defaultPrevented || !el.closest || el.closest('input, textarea, select, [contenteditable], a[href], iframe, video, dialog') || String(getSelection())) return;
      // A held finger selects text on a phone, so there it only opens menus where there is something to change.
      if ((e as PointerEvent).pointerType === 'touch' && !el.closest('.page-head, .card:has(> .photo[data-pic]), .group-head, .banner, .checkins')) return;
      const menu = itemsFor(el);
      if (menu) openMenu(e, menu.items, menu.title);
    };
    document.addEventListener('contextmenu', show);
    return () => document.removeEventListener('contextmenu', show);
  }, []);
  return <>{adding.value && <AddBox what={adding.value} close={() => { adding.value = null; }} />}<PictureChooser /></>;
};
