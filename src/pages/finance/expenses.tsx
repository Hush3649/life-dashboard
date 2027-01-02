import { useEffect, useState } from 'preact/hooks';
import { fmtFull, fmtLong, today } from '../../core/dates';
import { attempt, Empty, Field, openMenu, Segmented, toast, toastDeleted, Toggle, Dialog, renameItem } from '../../core/ui';
import { saveFile, toCsv } from '../../core/download';
import { Icon } from '../../core/icons';
import { Parts } from '../../core/Parts';
import type { Rec } from '../../core/store';
import { accounts, addCategory, addTx, allCategories, between, cat, categories, dismiss, dismissed, entries, fin, firstCatName, mainAccount, payPlan, remember, renameShop, setBudget, setCategory, setFin, shopKey, shopOf, totals, txs, type Cat, type Entry, type Tx } from './data';
import { byCategory, unsorted, type Unsorted } from './sums';
import { money, pounds, type Pence } from './money';
import { periodAt } from './pay';
import { finding, Amount, Card, CategorySelect, RowTools, FormDialog, importing, MoneyField } from './parts';

export const TxEditor = ({ rec, close }: { rec?: Rec<Tx>; close: () => void }) => {
  const entry = rec && entries.value.find(e => e.id === rec.id);
  const [name, setName] = useState(rec?.data.name ?? '');
  const [out, setOut] = useState(rec ? rec.data.amount < 0 : true);
  const [amount, setAmount] = useState<Pence | null>(rec ? Math.abs(rec.data.amount) : null);
  const [day, setDay] = useState(rec?.data.day ?? today.peek());
  const [notes, setNotes] = useState(rec?.data.notes ?? '');
  const [category, setCat] = useState(entry?.cat ?? '');
  const [whole, setWhole] = useState(rec ? rec.data.category === null : true);
  const [account, setAccount] = useState(rec?.data.account ?? mainAccount()?.id ?? '');
  const [called, setCalled] = useState(entry?.shown ?? '');
  const fromFile = !!rec && rec.data.source !== 'typed';
  // Until a category is picked, show the one this shop already has.
  const shown = category || shopOf(shopKey(name))?.category || (out ? 'general' : 'income');
  const save = () => {
    if (!name.trim() || !amount || !day) return;
    const data = { name: name.trim(), amount: out ? -amount : amount, day, notes, account };
    let r = rec;
    if (!r) r = addTx(data);
    else txs.patch(r.id, fromFile ? { notes } : data);
    if (fromFile && entry && called.trim() !== entry.shown) renameShop(entry.key, called.trim() === name ? '' : called);
    if (category && (category !== entry?.cat || whole !== (rec?.data.category === null))) setCategory(txs.get(r.id)!, category, whole);
    close();
  };
  return (
    <FormDialog title={rec ? 'Payment' : 'Add a payment'} close={close} save={save} remove={rec && (() => { txs.remove(rec.id); toastDeleted('Payment', rec.id); })}>
      {fromFile ? <div class="tx-head"><b>{name}</b><Amount p={rec!.data.amount} /><small>{fmtLong(rec!.data.day)}{rec!.data.time && ` at ${rec!.data.time}`}{rec!.data.text && rec!.data.text !== name && ` · ${rec!.data.text}`}</small></div> : (
        <>
          <Segmented label="Direction" value={out ? 'out' : 'in'} options={[{ value: 'out', label: 'Money out' }, { value: 'in', label: 'Money in' }]} set={v => setOut(v === 'out')} />
          <Field label="Shop or person"><input required autofocus value={name} onInput={e => setName(e.currentTarget.value)} /></Field>
          <div class="row"><MoneyField label="Amount" required value={amount} set={setAmount} /><Field label="Date"><input type="date" required value={day} onInput={e => setDay(e.currentTarget.value)} /></Field></div>
          {accounts.all.length > 1 && <Field label="Account"><select value={account} onChange={e => setAccount(e.currentTarget.value)}>{accounts.all.map(a => <option key={a.id} value={a.id}>{a.data.name}</option>)}</select></Field>}
        </>
      )}
      {fromFile && entry && <Field label="Name" hint={called.trim() && called.trim() !== name ? `On every payment to them. Your bank calls it ${name}.` : 'Change it to anything you like. It shows on every payment to them.'}><input value={called} placeholder={name} onInput={e => setCalled(e.currentTarget.value)} /></Field>}
      <Field label="Category"><CategorySelect value={shown} set={setCat} /></Field>
      <Toggle label={`Use this for every payment to ${entry?.shown || name.trim() || 'this shop'}`} hint="Past ones change too, and new ones follow." on={whole} set={setWhole} />
      <Field label="Notes"><input value={notes} onInput={e => setNotes(e.currentTarget.value)} /></Field>
    </FormDialog>
  );
};
const removeCategory = (c: Cat) => { categories.remove(`category:${c.id}`); toastDeleted('Category', `category:${c.id}`); };
const CategoryEditor = ({ c, close }: { c?: Cat; close: () => void }) => {
  const [name, setName] = useState(c?.name ?? '');
  const [budget, setB] = useState<Pence | null>(c?.budget ?? null);
  const save = () => {
    if (!name.trim()) return;
    if (!c) { const id = addCategory(name); if (budget) setBudget(cat(id), budget); } else { setBudget({ ...c, name: name.trim() }, budget || null); }
    close();
  };
  return (
    <FormDialog title={c ? c.name : 'New category'} close={close} save={save} remove={c?.own ? () => removeCategory(c) : undefined}>
      <Field label="Name" hint={c && firstCatName(c.id) && name.trim() !== firstCatName(c.id) ? `It came as ${firstCatName(c.id)}.` : undefined}><input required value={name} onInput={e => setName(e.currentTarget.value)} /></Field>
      <MoneyField label="Limit for each month" value={budget} set={setB} hint="Leave it empty for no limit. When you look at a pay period, the limit is scaled to fit it." />
    </FormDialog>
  );
};

/** Every category, including those with nothing spent, so that any of them can be renamed. */
const Categories = ({ edit, close }: { edit: (c: Cat | 'new') => void; close: () => void }) => (
  <Dialog title="Categories" onClose={close}>
    <ul class="lines">{allCategories().map(c => <li class="line" key={c.id}><button type="button" onClick={() => edit(c)}><span>{c.name}</span>{c.budget !== null && <small>{pounds(c.budget)} a month</small>}</button>{c.own ? <RowTools name={c.name} edit={() => edit(c)} remove={() => removeCategory(c)} /> : <button type="button" class="link shrink" aria-label={`Edit ${c.name}`} onClick={() => edit(c)}>Edit</button>}</li>)}</ul>
    <footer><button type="button" class="btn" onClick={() => edit('new')}><Icon of="plus" size={12} />New category</button><button type="button" class="btn primary" onClick={close}>Done</button></footer>
  </Dialog>
);
const TxRow = ({ e, edit }: { e: Entry; edit: () => void }) => {
  const menu = (ev: MouseEvent) => openMenu(ev, [
    { label: 'Edit', run: edit },
    ...(e.source === 'typed' ? [] : [renameItem(e.shown, n => renameShop(e.key, n === e.name ? '' : n), { title: 'Name for this shop or person', first: e.name })]),
    { label: 'Category', children: allCategories().map(c => ({ label: c.name, off: c.id === e.cat, run: () => { setCategory(txs.get(e.id)!, c.id, true); toast(`${e.shown} is now ${c.name}`); } })) },
    { label: 'Delete', danger: true, run: () => { txs.remove(e.id); toastDeleted('Payment', e.id); } },
  ], e.shown);
  return (
    <li class="line tx" id={`rec-${e.id}`} onContextMenu={menu}>
      <button type="button" onClick={edit}><span>{e.shown}<small class="block">{cat(e.cat).name}{e.notes && ` · ${e.notes}`}</small></span><Amount p={e.amount} /></button>
      <button type="button" class="icon-btn" aria-label={`More for ${e.shown}`} onClick={menu}><Icon of="dots" size={16} /></button>
    </li>
  );
};
/** Asks once about each shop or person the bank could not place. An answer covers every payment to them, past and future. */
const SortRow = ({ u, see }: { u: Unsorted; see: () => void }) => {
  const pick = (c: string) => {
    if (c === 'general') { const { id } = dismiss(`sort:${u.key}`); toast(`${u.name} stays in ${cat(c).name}`, { label: 'Undo', run: () => dismissed.remove(id) }); return; }
    const called = shopOf(u.key)?.name ?? '';
    setCategory(txs.get(u.tx)!, c, true);
    toast(`${u.name} is now ${cat(c).name}`, { label: 'Undo', run: () => remember(u.key, called, '') });
  };
  return (
    <li class="sort-row"><button type="button" onClick={see}><b>{u.name}</b><small>{u.n === 1 ? `Once, ${fmtFull(u.last)}` : `${u.n} payments, last ${fmtFull(u.last)}`}</small></button><b>{money(u.sum)}</b>
      <select aria-label={`What was ${u.name}?`} value="" onChange={e => { if (e.currentTarget.value) pick(e.currentTarget.value); }}><option value="">What was it?</option>
        <optgroup label="Spending">{allCategories().filter(c => c.kind === 'spend' && c.id !== 'general').map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
        <optgroup label="Not spending">{allCategories().filter(c => c.kind === 'move').map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
        <option value="general">Leave it as it is</option></select></li>
  );
};
export const Expenses = ({ open }: { open: (r?: Rec<Tx>) => void }) => {
  const t = today.value, mode = fin('period'), plan = payPlan();
  // In the first days of a month there may be nothing yet, so start on the one before.
  const [back, setBack] = useState(() => { const now = periodAt(t, mode, plan); return between(now.from, now.to).length ? 0 : 1; });
  const [pick, setPick] = useState<string | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => { if (finding.value) { setQ(finding.value); setPick(null); finding.value = ''; } }, [finding.value]);
  const [show, setShow] = useState(60), [pots, setPots] = useState(false), [every, setEvery] = useState(false);
  const [catEdit, setCatEdit] = useState<Cat | 'new' | null>(null), [allCats, setAllCats] = useState(false);
  const p = periodAt(t, mode, plan, back);
  const rows = byCategory(t, mode, back), sums = totals(between(p.from, p.to));
  const top = Math.max(1, ...rows.map(r => Math.max(r.spent, r.budget ?? 0, r.usual ?? 0)));
  const words = q.trim().toLowerCase();
  // A search looks through everything, not only the period on screen.
  const found = (words ? entries.value.filter(e => `${e.shown} ${e.name} ${e.text} ${e.notes} ${cat(e.cat).name} ${Math.abs(e.amount) / 100}`.toLowerCase().includes(words)) : between(p.from, p.to)).filter(e => !pick || e.cat === pick);
  // Money going between a person's own pots is most of the lines and none of the spending, so it waits behind a button.
  const moves = words || (pick && cat(pick).kind === 'move') ? [] : found.filter(e => e.kind === 'move'), list = moves.length && !pots ? found.filter(e => e.kind !== 'move') : found;
  const loose = unsorted();
  const days = [...new Set(list.slice(0, show).map(e => e.day))];
  const shopsTop = [...between(p.from, p.to).filter(e => e.kind === 'spend').reduce((m, e) => { const o = m.get(e.key) ?? { name: e.shown, n: 0, sum: 0 }; return m.set(e.key, { ...o, n: o.n + 1, sum: o.sum - e.amount }); }, new Map<string, { name: string; n: number; sum: number }>()).values()].sort((a, b) => b.sum - a.sum).slice(0, 5);
  const save = () => attempt(() => saveFile(`payments-${p.from}.csv`, toCsv([['Date', 'Name', 'Category', 'Amount', 'Account', 'Notes'], ...list.map(e => [e.day, e.shown, cat(e.cat).name, e.amount / 100, accounts.get(e.account)?.data.name, e.notes])]), 'text/csv'));
  if (!entries.value.length) return <Empty title="No payments yet"><p>Import a statement to see where your money goes, or add a payment by hand.</p><p><button type="button" class="btn primary" onClick={() => { importing.value = true; }}>Import a statement</button> <button type="button" class="btn" onClick={() => open()}>Add a payment</button></p></Empty>;
  return (
    <>
      <div class="period">
        <button type="button" class="btn" aria-label="Earlier" onClick={() => setBack(back + 1)}><Icon of="left" size={14} /></button>
        <h2>{p.label}</h2>
        <button type="button" class="btn" aria-label="Later" disabled={back === 0} onClick={() => setBack(back - 1)}><Icon of="right" size={14} /></button>
        {plan && <Segmented label="Show by" value={mode} options={[{ value: 'month', label: 'Month' }, { value: 'pay', label: 'Pay period' }]} set={m => { setFin('period', m); setBack(0); }} />}
      </div>
      <Parts page="finance:expenses" list={[
      loose.length > 0 && { id: 'sort', title: 'What were these?', el: <Card title="What were these?" action={<span class="muted small">{money(loose.reduce((n, u) => n + u.sum, 0))} with no category</span>}>
        <ul class="sort-rows">{loose.slice(0, every ? 40 : 3).map(u => <SortRow key={u.key} u={u} see={() => { setQ(u.name); setPick(null); }} />)}</ul>
        {loose.length > 3 && <button type="button" class="link" onClick={() => setEvery(!every)}>{every ? 'Show the biggest three' : `Show ${Math.min(40, loose.length) - 3} more`}</button>}
      </Card> },
      { id: 'spent', title: 'Spent', el: <div class="cards">
        <Card title="Spent" action={<button type="button" class="link" onClick={() => setAllCats(true)}>Categories</button>}>
          <p class="hero">{money(sums.out)}</p>
          <ul class="cat-bars">{rows.map(r => {
            const overBudget = r.budget !== null && r.spent > r.budget;
            return (
              <li key={r.id} class={pick === r.id ? 'on' : ''} onContextMenu={e => openMenu(e, [{ label: 'Name and limit', run: () => setCatEdit(cat(r.id)) }, { label: 'Show its payments', run: () => setPick(r.id) }], r.name)}>
                <button type="button" aria-pressed={pick === r.id} onClick={() => setPick(pick === r.id ? null : r.id)}>
                  <span class="cat-line"><span>{r.name}</span><b>{money(r.spent)}</b></span>
                  <span class="track"><i class={overBudget ? 'over' : ''} style={{ width: `${Math.max(0, r.spent / top) * 100}%` }} />{r.budget !== null && <em style={{ left: `${(r.budget / top) * 100}%` }} />}</span>
                  <small>{r.budget !== null ? (overBudget ? `${money(r.spent - r.budget)} over the ${pounds(r.budget)} limit` : `${money(r.budget - r.spent)} left of ${pounds(r.budget)}`) : r.usual === null ? '' : Math.abs(r.spent - r.usual) < 100 ? 'Same as usual' : `${pounds(Math.abs(r.spent - r.usual))} ${r.spent > r.usual ? 'more' : 'less'} than usual${back === 0 ? ' by now' : ''}`}</small>
                </button>
                <button type="button" class="icon-btn" aria-label={`Name and limit for ${r.name}`} title="Name and limit" onClick={() => setCatEdit(cat(r.id))}><Icon of="gear" size={14} /></button>
              </li>
            );
          })}</ul>
          {!rows.length && <p class="muted">Nothing spent in this time.</p>}
        </Card>
        {shopsTop.length > 0 && <Card title="Where most went"><ul class="lines">{shopsTop.map(s => <li class="line" key={s.name}><button type="button" onClick={() => { setQ(s.name); setPick(null); }}><span>{s.name}<small class="block">{s.n === 1 ? 'Once' : `${s.n} times`}</small></span><b>{money(s.sum)}</b></button></li>)}</ul></Card>}
      </div> },
      { id: 'payments', title: 'Payments', el: <section class="card fin-card">
        <header><h2>{words ? 'Found' : 'Payments'}{pick ? `: ${cat(pick).name}` : ''}</h2><span class="actions">{pick && <button type="button" class="link" onClick={() => setPick(null)}>Show all</button>}<button type="button" class="link" disabled={!list.length} onClick={() => void save()}>Export</button></span></header>
        <input type="search" aria-label="Search payments" placeholder="Search every payment" value={q} onInput={e => { setQ(e.currentTarget.value); setShow(60); }} />
        {moves.length > 0 && <button type="button" class="chip pots-chip" aria-pressed={pots} onClick={() => setPots(!pots)}>{pots ? 'Hide' : 'Show'} {moves.length} {moves.length === 1 ? 'move' : 'moves'} between your own pots</button>}
        {days.map(d => <div key={d}><h3>{d.slice(0, 4) === t.slice(0, 4) ? fmtLong(d) : fmtFull(d)}</h3><ul class="lines">{list.slice(0, show).filter(e => e.day === d).map(e => <TxRow key={e.id} e={e} edit={() => open(txs.get(e.id))} />)}</ul></div>)}
        {!list.length && <p class="muted">{words ? 'No payment matches that.' : 'No payments here.'}</p>}
        {list.length > show && <button type="button" class="btn" onClick={() => setShow(show + 100)}>Show more ({list.length - show})</button>}
      </section> },
      ]} />
      {allCats && <Categories edit={setCatEdit} close={() => setAllCats(false)} />}
      {catEdit && <CategoryEditor key={catEdit === 'new' ? 'new' : catEdit.id} c={catEdit === 'new' ? undefined : catEdit} close={() => setCatEdit(null)} />}
    </>
  );
};
