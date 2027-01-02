/** A page made of sections that can be moved, folded and hidden. The page's heading shows the Arrange button while one of these is open. */
import './parts.css';
import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import { arrangingParts, flip, keepAway, orderParts, partsHere, partsOf, resetParts, setParts } from './arranging';
import { Icon } from './icons';
import { setSetting, setting } from './settings';
import { toast, useSortable } from './ui';

export interface Part {
  id: string;
  title: string;
  /** Shows the title above the section. Left out when what is in it already has a heading. */
  head?: boolean;
  /** Beside the title. */
  action?: ComponentChildren;
  el: ComponentChildren;
}
/** The list shown in place of the page while it is being arranged. */
const Arrange = ({ page, parts }: { page: string; parts: Part[] }) => {
  const { order, folded, hidden } = partsOf(page), ids = parts.map(p => p.id);
  const move = (id: string, to: number) => { const rest = ids.filter(x => x !== id); rest.splice(to, 0, id); setParts(page, { order: keepAway(rest, order) }); };
  const ref = useSortable((id, _l, i) => move(id, i));
  const reset = () => { const was = setting('pageParts'); resetParts(page); toast('Back to how it came', { label: 'Undo', run: () => setSetting('pageParts', was) }); };
  return (
    <section class="card pg-arrange" aria-label="Arrange this page" ref={ref}>
      <p class="muted">Drag a section, or use the arrows. A folded one shows only its name, and a hidden one is left out.</p>
      <ul data-sort-list="parts">{parts.map((p, i) => {
        const off = hidden.includes(p.id), shut = folded.includes(p.id);
        return (
          <li key={p.id} data-sort-id={p.id} class={off ? 'off' : ''}>
            <span class="grip" data-grip aria-hidden="true"><Icon of="grip" size={16} /></span><b>{p.title}</b>
            <button type="button" class="icon-btn pg-up" aria-label={`Move ${p.title} up`} disabled={!i} onClick={() => move(p.id, i - 1)}><Icon of="down" size={16} /></button>
            <button type="button" class="icon-btn" aria-label={`Move ${p.title} down`} disabled={i === parts.length - 1} onClick={() => move(p.id, i + 1)}><Icon of="down" size={16} /></button>
            <button type="button" class="chip" aria-label={`Fold ${p.title}`} aria-pressed={shut} disabled={off} onClick={() => setParts(page, { folded: flip(folded, p.id) })}>{shut ? 'Folded' : 'Fold'}</button>
            <button type="button" class="chip" aria-label={`Hide ${p.title}`} aria-pressed={off} onClick={() => setParts(page, { hidden: flip(hidden, p.id) })}>{off ? 'Hidden' : 'Hide'}</button>
          </li>
        );
      })}</ul>
      <div class="buttons">{page in setting('pageParts') && <button type="button" class="btn" onClick={reset}>Reset</button>}<button type="button" class="btn primary" onClick={() => { arrangingParts.value = false; }}>Done</button></div>
    </section>
  );
};
/** `page` names the page, and the tab if it has tabs: "finance:overview". Anything falsy in the list is skipped. */
export const Parts = ({ page, list }: { page: string; list: (Part | false | null | undefined | 0 | '')[] }) => {
  const all = list.filter((p): p is Part => !!p), { order, folded, hidden } = partsOf(page);
  const parts = orderParts(all.map(p => p.id), order).map(id => all.find(p => p.id === id)!), seen = parts.filter(p => !hidden.includes(p.id));
  useEffect(() => { partsHere.value++; return () => { partsHere.value--; arrangingParts.value = false; }; }, [page]);
  if (arrangingParts.value) return <Arrange page={page} parts={parts} />;
  return (
    <div class="parts">
      {seen.map(p => {
        const shut = folded.includes(p.id);
        return (
          <div class="pg-part" key={p.id} data-part={p.id}>
            {(p.head || shut) && <h2 class="pg-head"><button type="button" class="pg-fold" aria-expanded={!shut} title={shut ? 'Show this section' : 'Fold this section'} onClick={() => setParts(page, { folded: flip(folded, p.id) })}>{p.title}<Icon of={shut ? 'right' : 'down'} size={14} /></button>{!shut && p.action}</h2>}
            {!shut && p.el}
          </div>
        );
      })}
      {parts.length > 0 && !seen.length && <p class="muted">Every section here is hidden. Press Arrange to bring them back.</p>}
    </div>
  );
};
