import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { collection } from '../core/store';
import { byOrder, nextOrder, reorder, type Ordered } from '../core/order';
import { Dialog, Field, openMenu, safeUrl, toast, toastDeleted, useSortable } from '../core/ui';
import { Icon } from '../core/icons';
import { patchMany, type Rec } from '../core/store';

export interface QuickLink extends Ordered { title: string; url: string }
export const quickLinks = collection<QuickLink>('quick-link');

const Edit = ({ rec, close }: { rec?: Rec<QuickLink>; close: () => void }) => {
  const [title, setTitle] = useState(rec?.data.title ?? '');
  const [url, setUrl] = useState(rec?.data.url ?? '');
  const save = (e: Event) => {
    e.preventDefault();
    const good = safeUrl(url.trim());
    if (!good) return toast('That does not look like a web address');
    const data = { title: title.trim() || new URL(good).hostname.replace(/^www\./, ''), url: good };
    if (rec) quickLinks.patch(rec.id, data);
    else quickLinks.add({ ...data, order: nextOrder(quickLinks.all) });
    close();
  };
  return (
    <Dialog title={rec ? 'Edit quick link' : 'Add a quick link'} onClose={close}>
      <form onSubmit={save}>
        <Field label="Web address"><input autofocus required inputMode="url" value={url} onInput={e => setUrl(e.currentTarget.value)} placeholder="monzo.com" /></Field>
        <Field label="Name (optional)"><input value={title} onInput={e => setTitle(e.currentTarget.value)} /></Field>
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};
/** Opens the box for a new quick link. */
export const newLink = signal(false);
const copy = (url: string) => navigator.clipboard.writeText(url).then(() => toast('Address copied'), () => toast('The address could not be copied'));
export const QuickLinks = () => {
  const [edit, setEdit] = useState<Rec<QuickLink> | null>(null);
  const list = [...quickLinks.all].sort(byOrder);
  const ref = useSortable((id, _l, i) => patchMany(reorder([...quickLinks.all].sort(byOrder), id, i)), 'x');
  return (
    <nav class="quick-links" aria-label="Quick links" ref={ref}>
      <div class="quick-list" data-sort-list="links">
        {list.map(l => (
          <a key={l.id} data-sort-id={l.id} href={safeUrl(l.data.url) ?? undefined} target="_blank" rel="noopener noreferrer"
            onContextMenu={e => openMenu(e, [
              { label: 'Open', icon: 'arrow-up-right', run: () => { const url = safeUrl(l.data.url); if (url) open(url, '_blank', 'noopener,noreferrer'); } },
              { label: 'Copy address', icon: 'copy', run: () => void copy(l.data.url) },
              { label: 'Edit', icon: 'pencil', line: true, run: () => setEdit(l) },
              { label: 'Add another', icon: 'plus', run: () => { newLink.value = true; } },
              { label: 'Delete', icon: 'trash', danger: true, line: true, run: () => { quickLinks.remove(l.id); toastDeleted(l.data.title, l.id); } },
            ], l.data.title)}>{l.data.title}</a>
        ))}
      </div>
      <button type="button" class="link-add" aria-label="Add a quick link" onClick={() => { newLink.value = true; }}><Icon of="plus" size={12} />{!list.length && 'Add quick link'}</button>
      {(edit || newLink.value) && <Edit rec={edit ?? undefined} close={() => { setEdit(null); newLink.value = false; }} />}
    </nav>
  );
};
