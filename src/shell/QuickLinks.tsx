import { signal } from '@preact/signals';
import { useRef, useState } from 'preact/hooks';
import { collection } from '../core/store';
import { byOrder, nextOrder, reorder, type Ordered } from '../core/order';
import { attempt, Dialog, Field, openMenu, Segmented, toast, toastDeleted, useSortable } from '../core/ui';
import { Icon } from '../core/icons';
import { files } from '../core/files';
import { go } from '../core/nav';
import { addPicture } from '../core/pictures';
import { setSetting, setting } from '../core/settings';
import { patchMany, type Rec } from '../core/store';
import { laptop, openProgram, useLaptop } from '../player/data';
import { laptopLink, laptopName, PROGRAMS, targetOf } from './links';
import { Logo } from './Logo';

export interface QuickLink extends Ordered { title: string; /** A web address, a program's own kind of link, or `laptop:<name>`. See links.ts. */ url: string; /** A picture of its own, as a file id. */ logo?: string }
export const quickLinks = collection<QuickLink>('quick-link');

const Program = ({ url, pick }: { url: string; pick: (url: string, name: string) => void }) => {
  useLaptop();
  const mine = laptop.value?.programs, now = laptopName(url), list = [...new Set([...(now ? [now] : []), ...(mine ?? [])])];
  return (
    <>
      <Field label="Program">
        <select required value={url} onChange={e => { const o = e.currentTarget.selectedOptions[0]; pick(e.currentTarget.value, o?.label ?? ''); }}>
          <option value="">Choose one</option>
          {list.length > 0 && <optgroup label="In the folder on your laptop">{list.map(n => <option key={n} value={laptopLink(n)}>{n}</option>)}</optgroup>}
          <optgroup label="On the computer or phone you are using">{PROGRAMS.map(p => <option key={p.url} value={p.url}>{p.name}</option>)}</optgroup>
        </select>
      </Field>
      <p class="muted">{mine ? 'To add another program, put its shortcut in the folder "Life dashboard programs" on your laptop.' : 'For any other program, set up the laptop helper first.'} {!mine && <button type="button" class="link" onClick={() => go('connections')}>Open Connections</button>}</p>
    </>
  );
};
const Edit = ({ rec, close }: { rec?: Rec<QuickLink>; close: () => void }) => {
  const [title, setTitle] = useState(rec?.data.title ?? ''), [url, setUrl] = useState(rec?.data.url ?? ''), [logo, setLogo] = useState(rec?.data.logo);
  const first = rec && targetOf(rec.data.url), [kind, setKind] = useState<'web' | 'program'>(first && first.type !== 'web' ? 'program' : 'web');
  const pick = useRef<HTMLInputElement>(null);
  /** The address the logo is for. It waits until typing has finished, so half-typed names of sites are never asked for an icon. */
  const [shown, setShown] = useState(url);
  const save = (e: Event) => {
    e.preventDefault();
    const t = targetOf(url);
    if (!t || (kind === 'web') !== (t.type === 'web')) return toast(kind === 'web' ? 'That does not look like a web address' : 'Choose a program first');
    const name = t.type === 'laptop' ? t.name : t.type === 'program' ? PROGRAMS.find(p => p.url === t.href)?.name ?? 'Program' : new URL(t.href).hostname.replace(/^www\./, '');
    const data = { title: title.trim() || name, url: t.type === 'laptop' ? laptopLink(t.name) : t.href, logo };
    if (rec?.data.logo && rec.data.logo !== logo) files.remove(rec.data.logo);
    if (rec) quickLinks.patch(rec.id, data);
    else quickLinks.add({ ...data, order: nextOrder(quickLinks.all) });
    close();
  };
  return (
    <Dialog title={rec ? 'Edit quick link' : 'Add a quick link'} onClose={close}>
      <form onSubmit={save}>
        <Segmented label="What it opens" value={kind} set={k => { setKind(k); setUrl(''); setShown(''); }} options={[{ value: 'web', label: 'Website' }, { value: 'program', label: 'Program' }]} />
        {kind === 'web' ? <Field label="Web address"><input autofocus required inputMode="url" value={url} onInput={e => setUrl(e.currentTarget.value)} onChange={e => setShown(e.currentTarget.value)} placeholder="monzo.com" /></Field>
          : <Program url={url} pick={(u, n) => { if (!title || title === laptopName(url) || PROGRAMS.some(p => p.name === title)) setTitle(u ? n : ''); setUrl(u); setShown(u); }} />}
        <Field label="Name (optional)"><input value={title} onInput={e => setTitle(e.currentTarget.value)} /></Field>
        <div class="set"><span>Logo</span><span class="buttons"><Logo url={shown} title={title || url || '?'} file={logo} />
          <button type="button" class="btn" onClick={() => pick.current!.click()}>Use my own</button>{logo && <button type="button" class="btn" onClick={() => setLogo(undefined)}>Back to the usual</button>}</span></div>
        <input ref={pick} type="file" accept="image/*" hidden aria-label="My own logo" onChange={e => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void attempt(async () => setLogo(await addPicture(f, 128))); }} />
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};
/** Opens the box for a new quick link. */
export const newLink = signal(false);
const copy = (url: string) => navigator.clipboard.writeText(url).then(() => toast('Address copied'), () => toast('The address could not be copied'));
const launch = (name: string) => attempt(async () => { await openProgram(name); toast(`Opening ${name} on your laptop`); });

export const QuickLinks = () => {
  const [edit, setEdit] = useState<Rec<QuickLink> | null>(null);
  const list = [...quickLinks.all].sort(byOrder), names = setting('linkNames');
  const ref = useSortable((id, _l, i) => patchMany(reorder([...quickLinks.all].sort(byOrder), id, i)), 'x');
  return (
    <nav class={`quick-links ${names ? '' : 'bare'}`} aria-label="Quick links" ref={ref}>
      <div class="quick-list" data-sort-list="links">
        {list.map(l => {
          const t = targetOf(l.data.url), name = l.data.title;
          const menu = (e: MouseEvent) => openMenu(e, [
            { label: 'Open', icon: 'arrow-up-right', off: !t, run: () => { if (t?.type === 'laptop') void launch(t.name); else if (t?.type === 'program') location.assign(t.href); else if (t) open(t.href, '_blank', 'noopener,noreferrer'); } },
            ...(t?.type === 'web' ? [{ label: 'Copy address', icon: 'copy', run: () => void copy(l.data.url) }] : []),
            { label: 'Edit', icon: 'pencil', line: true, run: () => setEdit(l) },
            { label: 'Add another', icon: 'plus', run: () => { newLink.value = true; } },
            { label: names ? 'Show logos only' : 'Show the names', icon: 'eye', run: () => setSetting('linkNames', !names) },
            { label: 'Delete', icon: 'trash', danger: true, line: true, run: () => { quickLinks.remove(l.id); toastDeleted(name, l.id); } },
          ], name);
          const inside = <><Logo url={l.data.url} title={name} file={l.data.logo} /><span class="link-name">{name}</span></>;
          return t?.type === 'laptop' ? <button type="button" key={l.id} data-sort-id={l.id} title={`${name}, on your laptop`} onContextMenu={menu} onClick={() => void launch(t.name)}>{inside}</button>
            : <a key={l.id} data-sort-id={l.id} title={name} href={t?.href} {...(t?.type === 'web' && { target: '_blank', rel: 'noopener noreferrer' })} onContextMenu={menu}>{inside}</a>;
        })}
      </div>
      <button type="button" class="link-add" aria-label="Add a quick link" onClick={() => { newLink.value = true; }}><Icon of="plus" size={12} />{!list.length && 'Add quick link'}</button>
      {(edit || newLink.value) && <Edit rec={edit ?? undefined} close={() => { setEdit(null); newLink.value = false; }} />}
    </nav>
  );
};
