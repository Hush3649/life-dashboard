import { useEffect, useState } from 'preact/hooks';
import { definePage, everyPage, getPage, groupName, kindInfo, titleOf } from '../../core/registry';
import { archive, archived, archiveMark, removeArchived, unarchive } from '../../core/store';
import { fullLayout, setting } from '../../core/settings';
import { fmtStamp } from '../../core/dates';
import { clearFocus, go, route } from '../../core/nav';
import { Icon } from '../../core/icons';
import { Empty, PageHead, Tile, toast } from '../../core/ui';
import { pageBack, sectionBack } from '../../shell/sections';

const Page = () => {
  const [q, setQ] = useState(''), [flash, setFlash] = useState<string | null>(null);
  const focus = route.value.focus;
  const sections = fullLayout().filter(g => setting('sectionsArchived').includes(g.id));
  const pages = everyPage().filter(p => setting('pagesArchived').includes(p.id));
  const all = archived.value.filter(r => !archiveMark(r)!.by);
  const along = (id: string) => archived.value.filter(r => archiveMark(r)!.by === id).length;
  const items = all.filter(r => titleOf(r).toLowerCase().includes(q.trim().toLowerCase()));
  useEffect(() => {
    if (!focus) return;
    setQ(''); setFlash(focus); clearFocus();
    requestAnimationFrame(() => document.getElementById(`away-${focus}`)?.scrollIntoView({ block: 'center' }));
  }, [focus]);
  return (
    <>
      <PageHead title="Archive" />
      <p class="muted">Out of sight, and kept for as long as you like. Right click a page, a section or an item and choose Archive to put it here.</p>
      {sections.length > 0 && <><h2>Sidebar sections</h2><ul class="mails">{sections.map(g => (
        <li class="mail" key={g.id}><Tile icon="sidebar" tint="var(--grey)" />
          <div class="mail-main"><span class="mail-title">{groupName(g.id)}</span><small>{g.tabs.map(t => getPage(t)?.title).filter(Boolean).join(', ') || 'Nothing in it'}</small></div>
          <button type="button" class="btn" aria-label={`Bring back ${groupName(g.id)}`} onClick={() => sectionBack(g.id)}>Bring back</button></li>))}</ul></>}
      {pages.length > 0 && <><h2>Pages</h2><ul class="mails">{pages.map(p => (
        <li class="mail" key={p.id}><Tile page={p.id} icon={p.icon} />
          <div class="mail-main"><button type="button" class="mail-title" onClick={() => go(p.id)}>{p.title}</button></div>
          <button type="button" class="btn" aria-label={`Bring back ${p.title}`} onClick={() => pageBack(p.id)}>Bring back</button></li>))}</ul></>}
      {all.length > 0 && <><h2>Items</h2>
        {all.length > 8 && <input type="search" aria-label="Find in the archive" placeholder="Find" value={q} onInput={e => setQ(e.currentTarget.value)} />}
        <ul class="mails">{items.map(r => {
          const info = kindInfo(r.kind), n = along(r.id), title = titleOf(r);
          return (
            <li class={`mail ${flash === r.id ? 'flash' : ''}`} key={r.id} id={`away-${r.id}`}><Tile page={info?.page} icon={getPage(info?.page ?? '')?.icon ?? 'archive'} />
              <div class="mail-main"><span class="mail-title">{title}</span><small>{info?.label ?? 'Item'}, archived {fmtStamp(archiveMark(r)!.at)}{n > 0 && `, with ${n} ${n === 1 ? 'thing' : 'things'} that belong${n === 1 ? 's' : ''} to it`}</small></div>
              <button type="button" class="btn" aria-label={`Bring back ${title}`} onClick={() => { unarchive(r.id); toast(`"${title}" is back`, info && { label: 'Open', run: () => go(info.page, r.id) }); }}>Bring back</button>
              <button type="button" class="icon-btn" aria-label={`Delete ${title}`} title="Delete" onClick={() => { const ids = archived.peek().filter(x => archiveMark(x)!.by === r.id).map(x => x.id); removeArchived(r.id); toast(`"${title}" moved to recently deleted`, { label: 'Undo', run: () => archive(r.id, ids) }); }}><Icon of="trash" size={16} /></button>
            </li>);
        })}</ul>{!items.length && <Empty title="No match" />}</>}
      {!sections.length && !pages.length && !all.length && <Empty title="Nothing in the archive" />}
    </>
  );
};
export default definePage({ id: 'archive', title: 'Archive', icon: 'archive', group: 'system', position: 1, keywords: 'archived hidden put away', component: Page });
