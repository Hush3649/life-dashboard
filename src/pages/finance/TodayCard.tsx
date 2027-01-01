import { useEffect, useState } from 'preact/hooks';
import { fmtFull, fmtShort, fromDay, relative, today } from '../../core/dates';
import { go } from '../../core/nav';
import { CardName, openMenu, toast } from '../../core/ui';
import { Icon } from '../../core/icons';
import { appendDaily } from '../notes/data';
import { addTx, fin, mainAccount, putBy, setFin } from './data';
import { dayBudget, keepDay, week } from './today';
import { midSentence, money, pounds, type Pence } from './money';
import { FormDialog, MoneyField, tab } from './parts';
import { Field } from '../../core/ui';

const OwnAmount = ({ close, suggested }: { close: () => void; suggested: Pence }) => {
  const [p, setP] = useState<Pence | null>(fin('dayBudget'));
  return <FormDialog title="Daily budget" close={close} save={() => { setFin('dayBudget', p === null ? null : Math.max(0, p)); close(); }}><MoneyField label="Your own amount" value={p} set={setP} placeholder={(suggested / 100).toFixed(0)} hint="Leave it empty to have one suggested each day." /></FormDialog>;
};
const Spend = ({ close }: { close: () => void }) => {
  const [p, setP] = useState<Pence | null>(null), [name, setName] = useState('');
  return (
    <FormDialog title="Spent today" close={close} yes="Add" save={() => { if (!p || !name.trim()) return; addTx({ name: name.trim(), amount: -Math.abs(p), account: mainAccount()?.id ?? '' }); close(); }}>
      <div class="row"><MoneyField label="Amount" required value={p} set={setP} /><Field label="Where"><input required value={name} placeholder="Corner shop" onInput={e => setName(e.currentTarget.value)} /></Field></div>
      <p class="muted small">Monzo payments arrive by themselves. Add cash here, or a payment you do not want to wait for.</p>
    </FormDialog>
  );
};
export const TodayCard = () => {
  const t = today.value, b = dayBudget(t);
  const [dialog, setDialog] = useState<'own' | 'spend' | null>(null);
  useEffect(() => { if (b) keepDay(t, b.budget); }, [t, b?.budget]);
  if (!b) return null;
  const over = b.left < 0, days = week(t), known = days.filter(d => d.money), good = known.filter(d => d.money!.spent <= d.money!.budget).length;
  const part = b.budget ? Math.min(1, b.spent / b.budget) : b.spent ? 1 : 0;
  // Money is short before pay, which is worth saying plainly.
  const short = !b.own && !b.fromSavings && b.usual !== null && b.afford < b.usual * 0.6;
  const note = () => {
    appendDaily(t, `Spent ${money(b.spent)} of today's ${money(b.budget)}${b.list.length ? `: ${b.list.map(e => `${e.shown} ${money(-e.amount)}`).join(', ')}` : ''}.`);
    toast("Added to today's note", { label: 'Open', run: () => go('notes') });
  };
  return (
    <section class="card fin-card day-card">
      <header><h2><CardName>To spend today</CardName></h2><button type="button" class="icon-btn" aria-label="More for your daily budget" onClick={e => openMenu(e, [
        { label: 'Choose my own amount', icon: 'pencil', run: () => setDialog('own') },
        ...(b.own ? [{ label: 'Go back to the suggestion', icon: 'refresh-cw', run: () => setFin('dayBudget', null) }] : []),
        { label: "Add to today's note", icon: 'note', run: note },
        { label: 'Open Finance', icon: 'arrow-up-right', run: () => { tab.value = 'overview'; go('finance'); } },
      ], 'Daily budget')}><Icon of="dots" size={16} /></button></header>
      <p class={`hero ${over ? 'bad' : ''}`}>{money(Math.abs(b.left))} <span class="hero-note">{over ? 'over' : 'left'}</span></p>
      <span class="progress" role="img" aria-label={`${money(b.spent)} spent of ${money(b.budget)}`} style={{ '--tint': over ? 'var(--bad)' : 'var(--green)' }}><i style={{ width: `${part * 100}%` }} /></span>
      <p class="muted small">{money(b.spent)} spent of {b.own ? 'your' : 'about'} {money(b.budget)}. Bills are already set aside.</p>
      {b.fromSavings > 0 && <p class="small">This is a careful day for you. Your account will not stretch to it until pay day, {midSentence(relative(b.pay, t))}: that would take about {pounds(b.fromSavings)} of your {pounds(putBy())} savings.</p>}
      {short && <p class="small">Money is tight until pay day, {midSentence(relative(b.pay, t))}. A usual day costs you about {pounds(b.usual!)}.</p>}
      {over && b.after !== null && <p class="small">That leaves about {money(b.after)} a day until {fmtShort(b.pay)}.</p>}
      {known.length > 1 && <div class="day-dots" role="img" aria-label={`Within budget on ${good} of the last ${known.length} days`}>{days.map(d => <span key={d.day} title={d.money ? `${fmtFull(d.day)}: ${money(d.money.spent)} of ${money(d.money.budget)}` : fmtFull(d.day)}><i class={!d.money ? '' : d.money.spent <= d.money.budget ? 'good' : 'bad'} />{fromDay(d.day).toLocaleDateString('en-GB', { weekday: 'narrow' })}</span>)}</div>}
      <div class="buttons"><button type="button" class="btn" onClick={() => setDialog('spend')}><Icon of="plus" size={14} />I spent</button><button type="button" class="btn" onClick={note}>Add to today's note</button></div>
      {dialog === 'own' && <OwnAmount suggested={b.own ? b.afford : b.budget} close={() => setDialog(null)} />}
      {dialog === 'spend' && <Spend close={() => setDialog(null)} />}
    </section>
  );
};
