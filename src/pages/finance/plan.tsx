import { useState } from 'preact/hooks';
import { addDays, daysBetween, fmtFull, fmtMonth, fmtShort, monthStart, today } from '../../core/dates';
import { Field, openMenu, RepeatField, Segmented, toast, toastDeleted, renameItem } from '../../core/ui';
import { Icon } from '../../core/icons';
import { Parts } from '../../core/Parts';
import type { Rec } from '../../core/store';
import { active, cycleName, yearly } from '../subscriptions/data';
import { fin, planned, payPlan, scenarios, setFin, type Planned, type Scenario } from './data';
import { everyday, forecast, NOTHING } from './sums';
import { money, pounds, signed, type Pence } from './money';
import { payDates, payMonths } from './pay';
import { Amount, Card, FormDialog, MoneyField, RowTools, Stat } from './parts';
import { BalanceChart } from './charts';
import { advice } from './advice';

const removePlan = (r: Rec<Planned>) => { planned.remove(r.id); toastDeleted(r.data.name, r.id); };
const PlannedEditor = ({ rec, close }: { rec?: Rec<Planned>; close: () => void }) => {
  const [d, setD] = useState<Planned>(rec?.data ?? { name: '', amount: 0, day: addDays(today.peek(), 30), repeat: null });
  const [amount, setAmount] = useState<Pence | null>(d.amount ? Math.abs(d.amount) : null), [out, setOut] = useState(d.amount <= 0);
  const save = () => {
    if (!d.name.trim() || !amount || !d.day) return;
    const data = { ...d, name: d.name.trim(), amount: out ? -amount : amount };
    if (rec) planned.patch(rec.id, data); else planned.add(data);
    close();
  };
  return (
    <FormDialog title={rec ? 'Edit plan' : 'Plan something'} close={close} save={save} remove={rec && (() => removePlan(rec))}>
      <Segmented label="Direction" value={out ? 'out' : 'in'} options={[{ value: 'out', label: 'Money out' }, { value: 'in', label: 'Money in' }]} set={v => setOut(v === 'out')} />
      <Field label="What is it?"><input required autofocus={!rec} value={d.name} placeholder="Car service" onInput={e => setD({ ...d, name: e.currentTarget.value })} /></Field>
      <div class="row"><MoneyField label="Amount" required value={amount} set={setAmount} /><Field label="Date"><input type="date" required value={d.day} onInput={e => setD({ ...d, day: e.currentTarget.value })} /></Field></div>
      <RepeatField value={d.repeat} set={repeat => setD({ ...d, repeat })} />
    </FormDialog>
  );
};
const Slider = ({ label, value, set, min, max }: { label: string; value: number; set: (n: number) => void; min: number; max: number }) => (
  <label class="field"><span>{label}</span><span class="slide-row"><input type="range" min={min} max={max} step={5} value={value} onInput={e => set(+e.currentTarget.value)} /><output>{value > 0 ? '+' : ''}{String(value).replace('-', '−')}%</output></span></label>
);
export const Plan = () => {
  const t = today.value;
  const [months, setMonths] = useState<'3' | '6' | '12'>('6');
  const [w, setW] = useState(NOTHING);
  const [edit, setEdit] = useState<Rec<Planned> | 'new' | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const days = Math.round(+months * 30.44), last = addDays(t, days);
  const base = forecast(t, days), e = everyday(), plan = payPlan();
  const on = JSON.stringify(w) !== JSON.stringify(NOTHING), then = on ? forecast(t, days, w) : base;
  const set = (x: Partial<typeof w>) => setW({ ...w, ...x });
  const load = (r: Rec<Scenario>) => { const { name: _, ...rest } = r.data; setW({ ...NOTHING, ...rest }); };
  const marks = plan ? payDates(plan, t, last).map(d => ({ at: daysBetween(t, d), name: 'Pay day' })) : [];
  const extra = new Set(plan ? payMonths(plan, t, +months + 1).filter(m => m.extra).map(m => m.month) : []);
  // Month by month, for the table.
  const table = [...new Set(then.points.map(p => monthStart(p.day)))].map(m => {
    const fl = then.flows.filter(f => monthStart(f.day) === m), ends = then.points.filter(p => monthStart(p.day) === m);
    return { m, in: fl.filter(f => f.amount > 0).reduce((n, f) => n + f.amount, 0), out: -fl.filter(f => f.amount < 0).reduce((n, f) => n + f.amount, 0), end: ends.at(-1)!.balance };
  });
  const list = [...planned.all].filter(r => r.data.repeat || r.data.day >= t).sort((a, b) => a.data.day.localeCompare(b.data.day));
  const cancelable = active(), a = advice(t, 'steady'), trimPct = a && a.everyday ? -Math.round((a.trim / a.everyday) * 20) * 5 : 0;
  return (
    <>
      <div class="stats">
        <Stat label={`On ${fmtFull(last)}`} value={pounds(then.end)} note={on ? `${signed(then.end - base.end)} against today's plan` : 'if things carry on as planned'} tone={then.end < 0 ? 'bad' : undefined} />
        <Stat label="Lowest point" value={pounds(then.low.balance)} note={fmtFull(then.low.day)} tone={then.low.balance < 0 ? 'bad' : undefined} />
        {e && <Stat label="Everyday spending" value={`${pounds(e.perDay * 30.44)} a month`} note={e.set ? 'set by you' : `average of your last ${e.days} days`} />}
      </div>
      <Parts page="finance:plan" list={[
      { id: 'balance', title: 'Your balance ahead', el: <Card title="Your balance ahead" action={<Segmented label="Look ahead" value={months} options={[{ value: '3', label: '3 months' }, { value: '6', label: '6' }, { value: '12', label: '12' }]} set={setMonths} />}>
        <BalanceChart label={`Expected balance for the next ${months} months`} from={t} marks={marks} lines={[{ name: on ? 'What if' : 'As planned', points: then.points.map(p => p.balance) }, ...(on ? [{ name: 'As planned', points: base.points.map(p => p.balance) }] : [])]} />
        <details class="done-list"><summary>Month by month</summary><table><thead><tr><th>Month</th><th>In</th><th>Planned out</th><th>Balance at the end</th></tr></thead><tbody>{table.map(r => <tr key={r.m}><td>{fmtMonth(r.m)}{extra.has(r.m) && <em class="tag">Extra pay</em>}</td><td>{money(r.in)}</td><td>{money(r.out)}</td><td class={r.end < 0 ? 'late' : ''}>{money(r.end)}</td></tr>)}</tbody></table></details>
      </Card> },
      { id: 'soon', title: 'One-offs coming up', el: <Card title="One-offs coming up" action={<button type="button" class="link" onClick={() => setEdit('new')}>Plan something</button>}>
            <ul class="lines">{list.map(r => <li class="line" key={r.id} id={`rec-${r.id}`}><button type="button" onClick={() => setEdit(r)}><span>{r.data.name}<small class="block">{fmtShort(r.data.day)}{r.data.repeat && `, ${cycleName(r.data.repeat).toLowerCase()}`}</small></span><Amount p={r.data.amount} /></button><RowTools name={r.data.name} edit={() => setEdit(r)} remove={() => removePlan(r)} /></li>)}</ul>
            {!list.length && <p class="muted">One-offs that statements cannot know about, such as a car service, a holiday or a bonus.</p>}
          </Card> },
      { id: 'what-if', title: 'What if...', el: <Card title="What if..." action={on && <button type="button" class="link" onClick={() => setW(NOTHING)}>Reset</button>}>
          <div class="choices" role="group" aria-label="Try one">
            {trimPct < 0 && <button type="button" class="chip" aria-pressed={w.everydayPct === trimPct} onClick={() => set({ everydayPct: w.everydayPct === trimPct ? 0 : trimPct })}>Spend like my quieter weeks</button>}
            <button type="button" class="chip" aria-pressed={w.payPct === 5} onClick={() => set({ payPct: w.payPct === 5 ? 0 : 5 })}>A 5% pay rise</button>
            <button type="button" class="chip" aria-pressed={w.once === -50000} onClick={() => set(w.once === -50000 ? { once: 0, onceDay: null } : { once: -50000, onceDay: addDays(t, 30) })}>Spend £500 next month</button>
          </div>
          <div class="what-if">
            <Slider label="My pay changed by" value={w.payPct} set={payPct => set({ payPct })} min={-100} max={50} />
            <Slider label="Everyday spending changed by" value={w.everydayPct} set={everydayPct => set({ everydayPct })} min={-100} max={50} />
            <div class="row"><MoneyField label="New cost each month" value={w.monthly ? -w.monthly : null} set={p => set({ monthly: -(p ?? 0) })} /><MoneyField label="One big purchase" value={w.once ? -w.once : null} set={p => set({ once: -(p ?? 0), onceDay: w.onceDay ?? addDays(t, 30) })} /></div>
            {w.once !== 0 && <Field label="Bought on"><input type="date" value={w.onceDay ?? ''} min={t} onInput={x => set({ onceDay: x.currentTarget.value || null })} /></Field>}
            {cancelable.length > 0 && <fieldset><legend>I cancelled</legend><div class="choices">{cancelable.map(r => <button type="button" class="chip" key={r.id} aria-pressed={w.cancel.includes(r.id)} title={`${money(yearly(r.data))} a year`} onClick={() => set({ cancel: w.cancel.includes(r.id) ? w.cancel.filter(x => x !== r.id) : [...w.cancel, r.id] })}>{r.data.name}</button>)}</div></fieldset>}
          </div>
          {on && <button type="button" class="btn" onClick={() => setNaming('')}><Icon of="save" size={14} />Keep this what if</button>}
          {scenarios.all.length > 0 && <ul class="lines">{scenarios.all.map(r => <li class="line" key={r.id}><button type="button" onClick={() => load(r)}><span>{r.data.name}</span><small>{signed(forecast(t, days, r.data).end - base.end)}</small></button><button type="button" class="icon-btn shrink" aria-label={`More for ${r.data.name}`} onClick={x => openMenu(x, [{ label: 'Use it', run: () => load(r) }, renameItem(r.data.name, name => scenarios.patch(r.id, { name })), { label: 'Change it to what is set above', off: !on, run: () => { const was = r.data; scenarios.patch(r.id, { ...w }); toast(`${r.data.name} changed`, { label: 'Undo', run: () => scenarios.patch(r.id, was) }); } }, { label: 'Delete', danger: true, run: () => { scenarios.remove(r.id); toastDeleted('What if', r.id); } }], r.data.name)}><Icon of="dots" size={16} /></button></li>)}</ul>}
        </Card> },
      { id: 'settings', title: 'Forecast settings', el: <Card title="Forecast settings"><div class="row">
            <MoneyField label="Everyday spending a month" value={fin('everyday')} set={p => setFin('everyday', p === null ? null : Math.max(0, p))} placeholder={e && !e.set ? (e.perDay * 30.44 / 100).toFixed(0) : ''} hint="Food, travel, fun: anything that is not a bill. Leave it empty to use your average." />
            <MoneyField label="Always keep back" value={fin('cushion') || null} set={p => setFin('cushion', Math.max(0, p ?? 0))} hint="Left out of what is safe to spend." /></div>
          </Card> },
      ]} />
      {edit && <PlannedEditor rec={edit === 'new' ? undefined : edit} close={() => setEdit(null)} />}
      {naming !== null && <FormDialog title="Keep this what if" close={() => setNaming(null)} save={() => { if (!naming.trim()) return; scenarios.add({ name: naming.trim(), ...w }); setNaming(null); toast('Kept'); }}><Field label="Name"><input required autofocus value={naming} placeholder="Move to four days a week" onInput={x => setNaming(x.currentTarget.value)} /></Field></FormDialog>}
    </>
  );
};
