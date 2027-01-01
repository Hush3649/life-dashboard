import { useState } from 'preact/hooks';
import { definePage, getPage, kindInfo, titleOf } from '../../core/registry';
import { icons, Icon } from '../../core/icons';
import { KEEP_DELETED_DAYS, purge, restore, trash } from '../../core/store';
import { fmtStamp, now } from '../../core/dates';
import { confirmBox, Empty, PageHead, toast } from '../../core/ui';

const Page = () => {
  const [q, setQ] = useState('');
  const all = trash.value.filter(r => !kindInfo(r.kind)?.hidden);
  const shown = all.filter(r => titleOf(r).toLowerCase().includes(q.toLowerCase()));
  const forever = async (ids: string[], what: string) => {
    if (await confirmBox({ title: `Delete ${what} forever?`, body: 'This cannot be undone, and it goes from your other devices too.', yes: 'Delete forever', danger: true })) purge(...ids);
  };
  return (
    <>
      <PageHead title="Recently deleted"><button type="button" class="btn" disabled={!all.length} onClick={() => void forever(all.map(r => r.id), all.length === 1 ? 'this' : `all ${all.length}`)}><Icon of="trash" size={14} />Empty</button></PageHead>
      <p class="muted">Anything you delete stays here for {KEEP_DELETED_DAYS} days.</p>
      {all.length > 8 && <input type="search" aria-label="Find in recently deleted" placeholder="Find" value={q} onInput={e => setQ(e.currentTarget.value)} />}
      <ul class="mails">
        {shown.map(r => {
          const left = Math.max(0, Math.ceil(KEEP_DELETED_DAYS - (now.value - r.deletedAt!) / 864e5));
          const info = kindInfo(r.kind);
          return (
            <li class="mail" key={r.id}>
              <Icon of={getPage(info?.page ?? '')?.icon ?? icons.trash} />
              <div class="mail-main"><span class="mail-title">{titleOf(r)}</span><small>{info?.label ?? 'Item'}, deleted {fmtStamp(r.deletedAt!)}, {left} {left === 1 ? 'day' : 'days'} left</small></div>
              <button type="button" class="btn" onClick={() => { restore(r.id); toast(`${info?.label ?? 'Item'} restored`); }}>Restore</button>
              <button type="button" class="icon-btn" aria-label={`Delete forever: ${titleOf(r)}`} title="Delete forever" onClick={() => void forever([r.id], `"${titleOf(r)}"`)}><Icon of="close" size={16} /></button>
            </li>
          );
        })}
      </ul>
      {!shown.length && <Empty title={q ? 'No match' : 'Nothing deleted'} />}
    </>
  );
};
export default definePage({
  id: 'deleted', title: 'Recently deleted', icon: icons.trash, group: 'system', position: 1, keywords: 'bin trash restore', component: Page,
  kinds: { 'quick-link': { label: 'Quick link', title: d => d.title }, file: { label: 'File', title: d => d.name, hidden: true }, setting: { label: 'Setting', title: () => '', hidden: true } },
});
