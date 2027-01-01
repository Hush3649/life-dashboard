import { useRef, useState } from 'preact/hooks';
import './style.css';
import { definePage } from '../../core/registry';
import { Icon } from '../../core/icons';
import { useJump } from '../../core/focus';
import { patchMany, type Rec } from '../../core/store';
import { reorder } from '../../core/order';
import { emit } from '../../core/bus';
import { go } from '../../core/nav';
import { attempt, Dialog, Empty, Field, openMenu, PageHead, toast, toastDeleted, useSortable, type MenuItem } from '../../core/ui';
import { addToShopping, inBasket, setBought, shopping, toBuy, type ShopItem } from './data';

const icon = `
....####....
...#....#...
..#......#..
############
#..........#
.#.#.##.#.#.
.#.#.##.#.#.
.#.#.##.#.#.
.#.#.##.#.#.
.#........#.
..#......#..
..########..`;

const Editor = ({ r, close }: { r: Rec<ShopItem>; close: () => void }) => {
  const [text, setText] = useState(r.data.text);
  return (
    <Dialog title="Edit item" onClose={close}>
      <form onSubmit={e => { e.preventDefault(); if (text.trim()) { shopping.patch(r.id, { text: text.trim() }); close(); } }}>
        <Field label="Item"><input autofocus required value={text} onInput={e => setText(e.currentTarget.value)} /></Field>
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};
const Page = () => {
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { flash } = useJump(id => (shopping.get(id) ? id : null));
  const list = toBuy(), got = inBasket();
  const ref = useSortable((id, _l, i) => patchMany(reorder(toBuy(), id, i)));
  const clear = () => { const ids = got.map(r => r.id); shopping.remove(...ids); emit('activity', { type: 'shopping.cleared' }); toastDeleted(`${ids.length} bought ${ids.length === 1 ? 'item' : 'items'}`, ...ids); };
  const menu = (r: Rec<ShopItem>): MenuItem[] => [
    { label: 'Edit', run: () => setEditing(r.id) },
    { label: 'Delete', danger: true, run: () => { shopping.remove(r.id); toastDeleted('Item', r.id); } },
  ];
  const row = (r: Rec<ShopItem>) => (
    <li key={r.id} id={`rec-${r.id}`} class={`shop ${r.data.bought ? 'done' : ''} ${flash === r.id ? 'flash' : ''}`} data-sort-id={r.data.bought ? undefined : r.id} onContextMenu={e => openMenu(e, menu(r), r.data.text)}>
      {!r.data.bought && <span class="grip" data-grip aria-hidden="true"><Icon of="grip" size={14} /></span>}
      <label><input type="checkbox" class="tick" checked={r.data.bought} onChange={e => setBought(r.id, e.currentTarget.checked)} /><span>{r.data.text}{r.data.recipes.length > 0 && <small>For {r.data.recipes.join(', ')}</small>}</span></label>
      <button type="button" class="icon-btn" aria-label={`More for ${r.data.text}`} onClick={e => openMenu(e, menu(r), r.data.text)}><Icon of="dots" size={16} /></button>
    </li>
  );
  const editRec = editing ? shopping.get(editing) : undefined;
  return (
    <>
      <PageHead title="Shopping list">
        <button type="button" class="btn" disabled={!list.length} onClick={() => void attempt(async () => { await navigator.clipboard.writeText(list.map(r => r.data.text).join('\n')); toast('Copied'); })}>Copy list</button>
        <button type="button" class="btn" disabled={!got.length} onClick={clear}><Icon of="trash" size={14} />Clear bought</button>
      </PageHead>
      <form class="add-bar" onSubmit={e => { e.preventDefault(); if (text.trim()) { addToShopping([text]); setText(''); input.current?.focus(); } }}>
        <input ref={input} aria-label="New item" placeholder="What do you need?" enterKeyHint="done" value={text} onInput={e => setText(e.currentTarget.value)} /><button class="btn primary">Add</button>
      </form>
      {list.length + got.length > 0 && <div class="shop-count"><span>{got.length} of {list.length + got.length} in the basket</span><div class="shop-bar" aria-hidden="true"><i style={{ width: `${Math.round((got.length / (list.length + got.length)) * 100)}%` }} /></div></div>}
      <ul class="shops" ref={ref} data-sort-list="shopping">{list.map(row)}</ul>
      {!list.length && <Empty title={got.length ? 'That is everything' : 'Nothing to buy'}>{got.length ? <button type="button" class="btn primary" onClick={clear}>Clear what you bought</button> : <><p>Add things above, or send the ingredients over from a recipe.</p><button type="button" class="btn" onClick={() => go('recipes')}>Open recipes</button></>}</Empty>}
      {got.length > 0 && <section><h2 class="shop-got">In the basket</h2><ul class="shops">{got.map(row)}</ul></section>}
      {editRec && <Editor key={editRec.id} r={editRec} close={() => setEditing(null)} />}
    </>
  );
};

export default definePage({
  id: 'shopping', title: 'Shopping list', icon, group: 'home', position: 30, keywords: 'groceries food buy basket', component: Page,
  kinds: { 'shopping-item': { label: 'Shopping', title: (d: ShopItem) => d.text, text: (d: ShopItem) => (d.recipes ?? []).join(' ') } },
  quickAdd: [{ label: 'Add to shopping list', run: text => { addToShopping([text]); } }],
  widget: () => {
    const list = toBuy();
    if (!list.length) return null;
    return (
      <section class="card"><h2>Shopping list</h2>
        <ul class="lines">{list.slice(0, 5).map(r => <li key={r.id} class="line"><input type="checkbox" class="tick" aria-label={`Bought: ${r.data.text}`} checked={false} onChange={() => setBought(r.id, true)} /><button type="button" onClick={() => go('shopping', r.id)}><span>{r.data.text}</span></button></li>)}</ul>
        {list.length > 5 && <button type="button" class="link" onClick={() => go('shopping')}>{list.length - 5} more</button>}
      </section>
    );
  },
});
