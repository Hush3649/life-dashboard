import './style.css';
import { Icon } from '../core/icons';
import { toast } from '../core/ui';
import { turnDown, type Offer } from './data';

/** Draws nothing when there is nothing to offer. */
export const Offers = <T,>({ title, list, add, yes = 'Add', busy }: { title: string; list: Offer<T>[]; add: (o: Offer<T>) => void; yes?: string; busy?: boolean }) => (list.length ? (
  <section class="card offers" aria-label={title}>
    <h2>{title}</h2>
    <ul class="lines">{list.map(o => (
      <li class="line" key={o.key}><div><b>{o.name}</b><small>{o.note}</small></div>
        <button type="button" class="btn" disabled={busy} aria-label={`${yes} ${o.name}`} onClick={() => add(o)}>{yes}</button>
        <button type="button" class="icon-btn" aria-label={`No thanks to ${o.name}`} title="No thanks" onClick={() => toast('Not offered again', { label: 'Undo', run: turnDown(o.key) })}><Icon of="close" size={14} /></button></li>))}</ul>
    {list.length > 1 && <button type="button" class="link" onClick={() => toast('Not offered again', { label: 'Undo', run: turnDown(...list.map(o => o.key)) })}>No thanks to all of these</button>}
  </section>
) : null);
