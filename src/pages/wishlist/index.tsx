import { useState } from 'preact/hooks';
import './style.css';
import { definePage } from '../../core/registry';
import { Icon } from '../../core/icons';
import { useJump } from '../../core/focus';
import { patchMany, type Rec } from '../../core/store';
import { nextOrder, reorder } from '../../core/order';
import { daysBetween, fmtShort, toDay, today } from '../../core/dates';
import { go } from '../../core/nav';
import { Dialog, Empty, Field, openMenu, PageHead, safeUrl, toast, toastDeleted, useSortable, type MenuItem } from '../../core/ui';
import { addWish, blankWish, boughtOnes, gatheringDust, money, parsePrice, PRIORITY, savedText, saveFor, savingFor, setBought, total, wanted, wishes, type Priority, type Wish } from './data';

const icon = 'gift';

const Editor = ({ rec, name, close }: { rec?: Rec<Wish>; name: string; close: () => void }) => {
  const [d, setD] = useState<Omit<Wish, 'order'>>(rec?.data ?? { ...blankWish(), name });
  const [price, setPrice] = useState(d.price === null ? '' : (d.price / 100).toFixed(2).replace(/\.00$/, ''));
  const [error, setError] = useState('');
  const set = (x: Partial<Wish>) => { setD({ ...d, ...x }); setError(''); };
  const save = (e: Event) => {
    e.preventDefault();
    if (!d.name.trim()) return;
    const pence = parsePrice(price);
    if (pence === undefined) return setError('The price should be an amount, such as 24.99.');
    const link = d.link.trim() ? safeUrl(d.link.trim()) : '';
    if (link === null) return setError('That link does not look like a web address.');
    const data = { name: d.name.trim(), price: pence, priority: d.priority, link, notes: d.notes.trim() };
    if (rec) wishes.patch(rec.id, data);
    else wishes.add({ ...blankWish(), ...data, order: nextOrder(wishes.all) });
    close();
  };
  return (
    <Dialog title={rec ? 'Edit wish' : 'New wish'} onClose={close}>
      <form onSubmit={save}>
        <Field label="What is it?"><input autofocus={!rec} required value={d.name} onInput={e => set({ name: e.currentTarget.value })} /></Field>
        <div class="row">
          <Field label="Price in £ (optional)"><input inputMode="decimal" value={price} onInput={e => { setPrice(e.currentTarget.value); setError(''); }} /></Field>
          <Field label="Priority"><select value={d.priority} onChange={e => set({ priority: +e.currentTarget.value as Priority })}>{([1, 2, 3] as const).map(p => <option key={p} value={p}>{PRIORITY[p]}</option>)}</select></Field>
        </div>
        <Field label="Link (optional)"><input inputMode="url" value={d.link} onInput={e => set({ link: e.currentTarget.value })} /></Field>
        <Field label="Notes"><textarea rows={3} value={d.notes} onInput={e => set({ notes: e.currentTarget.value })} /></Field>
        {error && <p class="error" role="alert">{error}</p>}
        <footer>
          {rec && <button type="button" class="btn danger" onClick={() => { removeWish(rec); close(); }}>Delete</button>}
          <button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button>
        </footer>
      </form>
    </Dialog>
  );
};
const removeWish = (r: Rec<Wish>) => { wishes.remove(r.id); toastDeleted('Wish', r.id); };
const startSaving = (r: Rec<Wish>) => {
  const had = savingFor(r.id), g = saveFor(r, today.peek());
  if (!g) return;
  if (had) return go('finance', g.id);
  toast(`${r.data.name} is now a savings goal`, { label: 'Open', run: () => go('finance', g.id) });
};
const host = (url: string) => { const u = safeUrl(url); return u && new URL(u).hostname.replace(/^www\./, ''); };

type Sort = 'mine' | 'priority' | 'low' | 'high';
const Page = () => {
  const [text, setText] = useState('');
  const [sort, setSort] = useState<Sort>('mine');
  const [edit, setEdit] = useState<{ rec?: Rec<Wish>; name: string } | null>(null);
  const { flash } = useJump(id => (wishes.get(id) ? id : null));
  const list = wanted(), bought = boughtOnes();
  const to = total(list), had = total(bought);
  const shown = sort === 'mine' ? list : [...list].sort((a, b) => (sort === 'priority' ? a.data.priority - b.data.priority
    // Things without a price go last either way.
    : a.data.price === null || b.data.price === null ? +(a.data.price === null) - +(b.data.price === null) : sort === 'low' ? a.data.price - b.data.price : b.data.price - a.data.price));
  const move = (id: string, i: number) => patchMany(reorder(wanted(), id, i));
  const ref = useSortable((id, _l, i) => move(id, i));
  const menu = (r: Rec<Wish>): MenuItem[] => {
    const i = list.findIndex(x => x.id === r.id);
    const url = safeUrl(r.data.link || ':');
    return [
      ...(r.data.link && url ? [{ label: 'Open link', run: () => { window.open(url, '_blank', 'noopener'); } }] : []),
      { label: 'Edit', run: () => setEdit({ rec: r, name: '' }) },
      ...(r.data.bought ? [] : [{ label: savingFor(r.id) ? 'Open its savings goal' : 'Save for this', off: !r.data.price, run: () => startSaving(r) }]),
      { label: r.data.bought ? 'Not bought yet' : 'Mark bought', run: () => setBought(r.id, !r.data.bought) },
      ...(r.data.bought ? [] : [{ label: 'Move to the top', off: i === 0, run: () => { setSort('mine'); move(r.id, 0); } }, { label: 'Move to the bottom', off: i === list.length - 1, run: () => { setSort('mine'); move(r.id, list.length - 1); } }]),
      { label: 'Delete', danger: true, run: () => removeWish(r) },
    ];
  };
  // A plain function, not a component, so that keyboard focus stays on the button after a move.
  const row = (r: Rec<Wish>, i: number) => {
    const d = r.data, mine = sort === 'mine' && !d.bought;
    return (
      <li key={r.id} id={`rec-${r.id}`} class={`todo wish ${d.bought ? 'done' : ''} ${flash === r.id ? 'flash' : ''}`} data-sort-id={mine ? r.id : undefined} onContextMenu={e => openMenu(e, menu(r), d.name)}>
        {mine && <span class="grip" data-grip aria-hidden="true"><Icon of="grip" size={14} /></span>}
        <input type="checkbox" class="tick" aria-label={`Bought: ${d.name}`} checked={d.bought} onChange={e => setBought(r.id, e.currentTarget.checked)} />
        <div class="todo-main">
          <div class="wish-top"><button type="button" class="todo-text" onClick={() => setEdit({ rec: r, name: '' })}>{d.name}</button>{d.price !== null && <b class="wish-price">{money(d.price)}</b>}</div>
          <p class="meta">
            <span class={`wish-p p${d.priority}`}><i />{PRIORITY[d.priority]}</span>
            {d.link && host(d.link) && <a href={safeUrl(d.link)!} target="_blank" rel="noopener noreferrer">{host(d.link)}</a>}
            {d.bought && d.boughtAt && <span>Bought {fmtShort(toDay(new Date(d.boughtAt)))}</span>}
            {!d.bought && (savingFor(r.id) || !!d.price) && <button type="button" class="link-quiet wish-save" onClick={() => startSaving(r)}>{savedText(r.id) ?? 'Save for this'}</button>}
            {d.notes && <span class="clip">{d.notes}</span>}
          </p>
        </div>
        {mine && (
          <div class="wish-move" data-no-drag>
            <button type="button" aria-label={`Move ${d.name} up`} disabled={i === 0} onClick={() => move(r.id, i - 1)}><Icon of="down" size={14} /></button>
            <button type="button" aria-label={`Move ${d.name} down`} disabled={i === list.length - 1} onClick={() => move(r.id, i + 1)}><Icon of="down" size={14} /></button>
          </div>
        )}
        <button type="button" class="icon-btn" aria-label={`More for ${d.name}`} onClick={e => openMenu(e, menu(r), d.name)}><Icon of="dots" size={16} /></button>
      </li>
    );
  };
  return (
    <>
      <PageHead title="Wishlist"><button type="button" class="btn primary" onClick={() => setEdit({ name: '' })}><Icon of="plus" size={12} />New wish</button></PageHead>
      {wishes.all.length > 0 && (
        <dl class="wish-totals card">
          <div><dt>Still to buy</dt><dd>{money(to.sum)}</dd><small>{list.length} {list.length === 1 ? 'thing' : 'things'}{to.unpriced > 0 && `, ${to.unpriced} without a price`}</small></div>
          <div><dt>Must haves</dt><dd>{money(total(list.filter(r => r.data.priority === 1)).sum)}</dd><small>{list.filter(r => r.data.priority === 1).length} on the list</small></div>
          <div><dt>Bought</dt><dd>{money(had.sum)}</dd><small>{bought.length} {bought.length === 1 ? 'thing' : 'things'}{had.unpriced > 0 && `, ${had.unpriced} without a price`}</small></div>
        </dl>
      )}
      <form class="add-bar" onSubmit={e => { e.preventDefault(); if (text.trim()) { setEdit({ name: text.trim() }); setText(''); } }}>
        <input aria-label="New wish" placeholder="What would you like?" value={text} onInput={e => setText(e.currentTarget.value)} />
        <button class="btn">Add details</button>
      </form>
      {list.length > 1 && <div class="filters"><span /><select aria-label="Sort by" value={sort} onChange={e => setSort(e.currentTarget.value as Sort)}><option value="mine">My order</option><option value="priority">Priority</option><option value="low">Cheapest first</option><option value="high">Dearest first</option></select></div>}
      <ul class="todos" ref={ref} data-sort-list="wishes">{shown.map(row)}</ul>
      {!list.length && <Empty title={bought.length ? 'You have everything you wanted' : 'Nothing on your wishlist'}><p>Add something here before you buy it. If you still want it in a month, it is probably worth it.</p></Empty>}
      {bought.length > 0 && <details class="done-list" open={bought.some(r => r.id === flash) || undefined}><summary>Bought ({bought.length})</summary><ul class="todos">{bought.map(row)}</ul></details>}
      {edit && <Editor key={edit.rec?.id ?? 'new'} rec={edit.rec} name={edit.name} close={() => setEdit(null)} />}
    </>
  );
};

export default definePage({
  id: 'wishlist', title: 'Wishlist', icon, group: 'money', position: 4, keywords: 'buy want gifts shopping price', component: Page,
  kinds: { wish: { label: 'Wish', title: (d: Wish) => d.name, text: (d: Wish) => `${d.notes} ${d.link}` } },
  quickAdd: [{ label: 'Add to wishlist', run: text => { addWish(text); } }],
  checkins: () => {
    const r = gatheringDust(today.value);
    if (!r) return [];
    const days = daysBetween(toDay(new Date(r.createdAt)), today.value);
    return [{
      id: `keep:${r.id}`, question: `"${r.data.name}" has been on your wishlist for ${days} days. Still want it?`, weight: 2,
      input: { type: 'choice', options: [{ label: 'Still want it', value: 'keep' }, { label: 'Bought it', value: 'bought' }, { label: 'Let it go', value: 'drop' }] },
      save: a => {
        if (a === 'keep') wishes.patch(r.id, { keptAt: Date.now() });
        if (a === 'bought') setBought(r.id, true);
        if (a === 'drop') removeWish(r);
      },
    }];
  },
});
