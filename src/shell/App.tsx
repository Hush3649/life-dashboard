import { useEffect, useState } from 'preact/hooks';
import { getPage } from '../core/registry';
import { go, route } from '../core/nav';
import { gate, syncState } from '../core/sync';
import { storageProblem } from '../core/store';
import { Dialog, Overlays } from '../core/ui';
import { Icon } from '../core/icons';
import { naming } from '../creature/state';
import { AllPages, BottomBar, Sidebar } from './Sidebar';
import { QuickLinks } from './QuickLinks';
import { Menus } from './Menus';
import { Search, searchOpen } from './Search';
import { SignIn } from './SignIn';
import { PinStrip } from '../pins/Pins';
import { ImportantLine, PostIts } from '../pins/Float';
import { TaggedNotes } from '../pages/notes/TagUI';
import { AreaLine, AreaPanel } from '../pages/areas/Panel';
import { Sheets } from '../pins/Sheets';
import { openSheet } from '../pins/data';
import { watchDesktop } from '../creature/desktop';
import { Outside } from '../weather/outside';
import { InHand, NameDialog, Roaming } from '../creature/Creature';
import { EditSidebar } from './EditSidebar';
import { editingSidebar, pageBack } from './sections';
import { isPageArchived, setting } from '../core/settings';
import '../archive/menu';
import { Capture } from '../capture/Capture';
import { asList, pageScale, PageSize } from '../pages/home/Sizes';
import { capturing, openCapture } from '../capture/state';

const SYNC_TEXT = { off: 'On this device only', 'signed-out': 'Not signed in', syncing: 'Syncing', ok: 'Synced', offline: 'Offline, will sync later', error: 'Sync problem' };

export const App = () => {
  const [more, setMore] = useState(false);
  const page = getPage(route.value.page) ?? getPage('home')!;
  useEffect(() => {
    document.querySelector('main')?.scrollTo(0, 0);
  }, [page.id]);
  useEffect(() => { setMore(false); }, [route.value]);
  useEffect(() => { document.title = `${page.title} · Life`; }, [page.title]);
  useEffect(watchDesktop, []);
  if (gate.value === 'sign-in') return <><SignIn /><Overlays /></>;
  const Page = page.component;
  return (
    <div class="app">
      <a class="skip" href="#main" onClick={e => { e.preventDefault(); document.querySelector('main')?.focus(); }}>Skip to the page</a>
      <Sidebar all={() => setMore(true)} />
      <div class="top-bar">
        <QuickLinks />
        <button type="button" class={`sync ${syncState.value}`} title={SYNC_TEXT[syncState.value]} aria-label={SYNC_TEXT[syncState.value]} onClick={() => go('preferences', 'sync')}><i /></button>
        <button type="button" class="btn add-here" aria-label="Add a sticky, checklist or reminder here" title="Add a sticky, checklist or reminder here" onClick={() => openSheet({ do: 'new', type: 'sticky', on: null, pin: true })}><Icon of="sticky" /></button>
        <button type="button" class="btn primary capture-btn" aria-label="Quick capture" title="Quick capture (Alt N)" onClick={() => openCapture()}><Icon of="pencil" size={16} /><span>Capture</span></button>
        <button type="button" class="btn search-btn" aria-label="Search" onClick={() => { searchOpen.value = true; }}><Icon of="search" /></button>
      </div>
      <main tabIndex={-1} data-scroll>
        {storageProblem.value && <p class="notice">{storageProblem.value}</p>}
        {isPageArchived(page.id) && <p class="notice archived-note"><span>{page.title} is in the archive, so it is out of the sidebar and quiet.</span><button type="button" class="btn" onClick={() => pageBack(page.id)}>Bring it back</button></p>}
        {page.banner && <page.banner />}
        <ImportantLine page={page.id} />
        <PinStrip page={page.id} />
        <AreaLine page={page.id} />
        <div class={`page ${asList(page.id) ? 'as-list' : ''}`} style={pageScale(page.id) === 1 ? undefined : { '--page-scale': pageScale(page.id) }} key={page.id}><Page /></div>
        {page.id !== 'home' && page.id !== 'notes' && <div class="page-notes"><TaggedNotes key={page.id} id={`page:${page.id}`} heading={`Notes about ${page.title}`} quiet /></div>}
      </main>
      <BottomBar more={() => setMore(true)} />
      {more && <Dialog title="All pages" onClose={() => setMore(false)}><AllPages done={() => setMore(false)} /></Dialog>}
      {searchOpen.value && <Search />}
      {capturing.value !== null && <Capture />}
      {/* The creature walks here on every page but home, where it lives on the banner. Clicks go through the empty parts. */}
      <div id="creature-layer">{!page.banner && <Roaming />}</div>
      {setting('night') === 'real' && <Outside />}
      <InHand />
      <PostIts />
      <AreaPanel />
      <Sheets />
      {editingSidebar.value && <EditSidebar />}
      {naming.value && <NameDialog />}
      <PageSize />
      <Menus />
      <Overlays />
    </div>
  );
};
