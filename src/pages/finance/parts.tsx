/** Small pieces shared by the finance tabs and the subscriptions page. */
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Dialog, Field, openMenu } from '../../core/ui';
import { Icon } from '../../core/icons';
import { cat, allCategories } from './data';
import { money, moneyInput, parseMoney, type Pence } from './money';

/** Debts are shown on the pay tab. */
export type TabId = 'overview' | 'expenses' | 'savings' | 'plan' | 'earnings';
export const tab = signal<TabId>('overview');
/** Dialogs that more than one tab can open. */
export const importing = signal(false);

/** Typing money. `set` gets null while it is empty or cannot be read. */
export const MoneyField = ({ label, value, set, hint, required, placeholder }: { label: string; value: Pence | null; set: (p: Pence | null) => void; hint?: string; required?: boolean; placeholder?: string }) => {
  const [text, setText] = useState(moneyInput(value));
  useEffect(() => { if (parseMoney(text) !== value && (value !== null || text === '')) setText(moneyInput(value)); }, [value]);
  const bad = !!text.trim() && parseMoney(text) === null;
  return (
    <Field label={label} hint={bad ? 'Write an amount, such as 12.50' : hint}>
      <span class="money-in"><i aria-hidden="true">£</i><input inputMode="decimal" required={required} aria-invalid={bad} placeholder={placeholder ?? '0.00'} value={text}
        ref={el => { el?.setCustomValidity(bad ? 'Write an amount, such as 12.50' : ''); }}
        onInput={e => { setText(e.currentTarget.value); set(parseMoney(e.currentTarget.value)); }} /></span>
    </Field>
  );
};
export const CategorySelect = ({ value, set, label = 'Category' }: { value: string; set: (id: string) => void; label?: string }) => {
  const all = allCategories();
  return (
    <select aria-label={label} value={cat(value).id} onChange={e => set(e.currentTarget.value)}>
      {([['spend', 'Spending'], ['income', 'Money in'], ['move', 'Between my own accounts']] as const).map(([k, name]) => (
        <optgroup key={k} label={name}>{all.filter(c => c.kind === k).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
      ))}
    </select>
  );
};
export const FormDialog = ({ title, close, save, children, yes = 'Save', remove }: { title: string; close: () => void; save: () => void; children: ComponentChildren; yes?: string; remove?: () => void }) => (
  <Dialog title={title} onClose={close}>
    <form onSubmit={e => { e.preventDefault(); save(); }}>
      {children}
      <footer>{remove && <button type="button" class="btn danger" onClick={() => { close(); remove(); }}>Delete</button>}<button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">{yes}</button></footer>
    </form>
  </Dialog>
);
export const Card = ({ title, action, children, class: cls = '' }: { title: string; action?: ComponentChildren; children: ComponentChildren; class?: string }) => (
  <section class={`card fin-card ${cls}`}><header><h2>{title}</h2>{action}</header>{children}</section>
);
export const Stat = ({ label, value, note, tone }: { label: string; value: string; note?: ComponentChildren; tone?: 'bad' | 'good' }) => (
  <div class={`stat ${tone ?? ''}`}><span>{label}</span><b>{value}</b>{note && <small>{note}</small>}</div>
);
/** A run of pixel blocks, for anything with a target. */
export const Blocks = ({ part, label, count = 20, over }: { part: number; label: string; count?: number; over?: boolean }) => {
  const on = part >= 1 ? count : Math.min(count - 1, Math.max(part > 0 ? 1 : 0, Math.round(part * count)));
  return <div class={`meter ${over ? 'over' : ''}`} role="img" aria-label={label}>{[...Array(count).keys()].map(i => <i key={i} class={i < on ? 'on' : ''} />)}</div>;
};
/** The visible way to change a row. Tapping the row itself does the same as Edit. */
export const RowTools = ({ name, edit, remove }: { name: string; edit: () => void; remove: () => void }) => (
  <span class="row-tools"><button type="button" class="link" aria-label={`Edit ${name}`} onClick={edit}>Edit</button>
    <button type="button" class="icon-btn" aria-label={`More for ${name}`} onClick={e => openMenu(e, [{ label: 'Edit', run: edit }, { label: 'Delete', danger: true, run: remove }], name)}><Icon of="dots" size={16} /></button></span>
);
/** An offer made from what was found on statements. */
export const Offer = ({ title, body, yes, run, no }: { title: string; body: string; yes: string; run: () => void; no: () => void }) => (
  <li class="offer"><div><b>{title}</b><small>{body}</small></div><button type="button" class="btn" onClick={run}>{yes}</button><button type="button" class="icon-btn" aria-label={`No thanks: ${title}`} title="No thanks" onClick={no}><Icon of="close" size={14} /></button></li>
);
export const Amount = ({ p }: { p: Pence }) => <span class={`amount ${p > 0 ? 'in' : ''}`}>{p > 0 ? '+' : ''}{money(p)}</span>;
