/** Small pieces shared by the finance tabs and the subscriptions page. */
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { fmtFull, today, type Day } from '../../core/dates';
import { useEffect, useState } from 'preact/hooks';
import { Dialog, Field, RowTools } from '../../core/ui';
export { RowTools };
import { Icon } from '../../core/icons';
import { cat, allCategories } from './data';
import { money, moneyInput, parseMoney, type Pence } from './money';

/** Debts are shown on the pay tab. */
export type TabId = 'overview' | 'compare' | 'expenses' | 'savings' | 'plan' | 'earnings';
export const tab = signal<TabId>('overview');
/** Dialogs that more than one tab can open. */
/** A shop to show every payment for, set from outside the Spending tab. */
export const finding = signal('');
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
/** A smooth bar, for anything with a target. */
export const Blocks = ({ part, label, over }: { part: number; label: string; over?: boolean }) => (
  <div class={`progress ${over ? 'over' : ''}`} role="img" aria-label={label}><i style={{ width: `${Math.min(100, Math.max(part > 0 ? 2 : 0, part * 100))}%` }} /></div>
);
/** An offer made from what was found on statements. */
export const Offer = ({ title, body, yes, run, no }: { title: string; body: string; yes: string; run: () => void; no: () => void }) => (
  <li class="offer"><div><b>{title}</b><small>{body}</small></div><button type="button" class="btn" onClick={run}>{yes}</button><button type="button" class="icon-btn" aria-label={`No thanks: ${title}`} title="No thanks" onClick={no}><Icon of="close" size={14} /></button></li>
);
export const Amount = ({ p }: { p: Pence }) => <span class={`amount ${p > 0 ? 'in' : ''}`}>{p > 0 ? '+' : ''}{money(p)}</span>;
export interface LogRow { id: string; day: Day; amount: Pence; note?: string }
/** What has been put in or paid so far, each of which can be corrected or deleted. `both` allows money taken out as well. */
export const MoneyLog = ({ title, rows, both, save, remove, close, children }: { title: string; rows: LogRow[]; both?: boolean; save: (id: string, d: { day: Day; amount: Pence }) => void; remove: (id: string) => void; close: () => void; children?: ComponentChildren }) => {
  const [edit, setEdit] = useState<LogRow | null>(null);
  const say = (r: LogRow) => `${money(r.amount)}, ${fmtFull(r.day)}`;
  return (
    <>
      <Dialog title={title} onClose={close}>
        {rows.length > 0 && <ul class="lines">{rows.map(r => <li class="line" key={r.id}><button type="button" onClick={() => setEdit(r)}><span>{fmtFull(r.day)}{r.note && <small class="block">{r.note}</small>}</span><b>{both && r.amount > 0 ? '+' : ''}{money(r.amount)}</b></button><RowTools name={say(r)} edit={() => setEdit(r)} remove={() => remove(r.id)} /></li>)}</ul>}
        {children}
      </Dialog>
      {edit && <LogEditor key={edit.id} r={edit} both={both} save={d => save(edit.id, d)} remove={() => remove(edit.id)} close={() => setEdit(null)} />}
    </>
  );
};
const LogEditor = ({ r, both, save, remove, close }: { r: LogRow; both?: boolean; save: (d: { day: Day; amount: Pence }) => void; remove: () => void; close: () => void }) => {
  const [amount, setAmount] = useState<Pence | null>(Math.abs(r.amount)), [day, setDay] = useState(r.day), [out, setOut] = useState(r.amount < 0);
  return (
    <FormDialog title="Change this entry" close={close} remove={remove} save={() => { if (!amount || !day) return; save({ day, amount: out ? -Math.abs(amount) : Math.abs(amount) }); close(); }}>
      <div class="row"><MoneyField label="Amount" required value={amount} set={setAmount} /><Field label="Date"><input type="date" required max={today.value} value={day} onInput={e => setDay(e.currentTarget.value)} /></Field></div>
      {both && <label class="toggle"><span>I took this out</span><input type="checkbox" role="switch" checked={out} onChange={e => setOut(e.currentTarget.checked)} /></label>}
    </FormDialog>
  );
};
