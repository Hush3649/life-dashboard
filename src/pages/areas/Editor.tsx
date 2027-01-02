/** Makes or edits a life area, from its page or from the island. */
import { useState } from 'preact/hooks';
import { Icon } from '../../core/icons';
import { allPages } from '../../core/registry';
import type { Rec } from '../../core/store';
import { Dialog, Field } from '../../core/ui';
import { addArea, areas, type Area } from './data';
import { canBelong, owners, pagesOf, setPages } from './due';
import { AREA_ICONS } from './icons';
import './style.css';

export const AreaEditor = ({ rec, close }: { rec?: Rec<Area>; close: () => void }) => {
  const was = rec ? pagesOf(rec.id).map(p => p.id) : [];
  const [pages, setPicked] = useState<string[] | null>(null);
  const [d, setD] = useState({ name: rec?.data.name ?? '', icon: rec?.data.icon ?? 'star', vision: rec?.data.vision ?? '' });
  const set = (x: Partial<typeof d>) => setD({ ...d, ...x });
  const picked = pages ?? was;
  return (
    <Dialog title={rec ? 'Edit area' : 'New area'} onClose={close}>
      <form onSubmit={e => { e.preventDefault(); if (!d.name.trim()) return; const id = rec?.id ?? addArea(d.name, d.icon, d.vision).id; if (rec) areas.patch(id, { ...d, name: d.name.trim() }); if (pages) setPages(id, pages); close(); }}>
        <Field label="Name"><input autofocus required placeholder="Career, education, anything" value={d.name} onInput={e => set({ name: e.currentTarget.value })} /></Field>
        <fieldset><legend>Icon</legend><div class="icon-pick">{Object.entries(AREA_ICONS).map(([id, i]) => <button type="button" key={id} aria-label={i.label} title={i.label} aria-pressed={d.icon === id} onClick={() => set({ icon: id })}><Icon of={i.art} size={24} /></button>)}</div><small>On the island it is {AREA_ICONS[d.icon]?.place ?? AREA_ICONS.star.place}.</small></fieldset>
        <Field label="What does good look like? (optional)"><textarea rows={3} value={d.vision} onInput={e => set({ vision: e.currentTarget.value })} /></Field>
        <fieldset><legend>Pages that belong to it</legend>
          <div class="area-pages">{allPages().filter(canBelong).map(p => {
            const on = picked.includes(p.id), other = areas.get(owners.value.get(p.id) ?? '');
            return <button type="button" class="chip" key={p.id} aria-pressed={on} onClick={() => setPicked(on ? picked.filter(x => x !== p.id) : [...picked, p.id])}><Icon of={p.icon} size={14} />{p.title}{other && other.id !== rec?.id && <small>{other.data.name}</small>}</button>;
          })}</div>
          <small>What is due on them shows on this area too. A page belongs to one area, so choosing it here moves it.</small></fieldset>
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};
