import { useEffect, useRef, useState } from 'preact/hooks';
import { definePage, type CheckIn } from '../../core/registry';
import { Icon } from '../../core/icons';
import { Parts } from '../../core/Parts';
import type { Rec } from '../../core/store';
import { addDays, daysBetween, fmtFull, fmtShort, relative, today, type Day, type Repeat } from '../../core/dates';
import { clearFocus, route } from '../../core/nav';
import { addFile } from '../../core/files';
import { attempt, Empty, Field, openMenu, PageHead, Segmented, toast, toastDeleted, Toggle } from '../../core/ui';
import { dismiss, fin, setFin } from '../finance/data';
import { foundSubs, priceChanges } from '../finance/sums';
import { Card, CategorySelect, FormDialog, MoneyField, Offer, Stat } from '../finance/parts';
import { midSentence, money, type Pence } from '../finance/money';
import { active, addSub, answerUse, blankSub, cycleName, endSub, guessSite, monthly, nextRenewal, onTrial, renewals, savedSince, setPaid, subDates, subs, toAsk, total, unpaid, yearly, type Sub } from './data';
import { Logo } from './logo';
import './subscriptions.css';

const CYCLES: [string, Repeat][] = [['Weekly', { every: 1, unit: 'week' }], ['Every 4 weeks', { every: 4, unit: 'week' }], ['Monthly', { every: 1, unit: 'month' }], ['Quarterly', { every: 3, unit: 'month' }], ['Every 6 months', { every: 6, unit: 'month' }], ['Yearly', { every: 1, unit: 'year' }]];
const same = (a: Repeat, b: Repeat) => a.every === b.every && a.unit === b.unit;
const newPrice = (r: Rec<Sub>, price: Pence, until = today.peek()) => subs.patch(r.id, { price, was: [...r.data.was, { price: r.data.price, until }].slice(-12) });

const Editor = ({ rec, from, close }: { rec?: Rec<Sub>; from?: Partial<Sub>; close: () => void }) => {
  const shownDay = rec ? nextRenewal(rec.data, today.peek()) ?? rec.data.day : from?.day ?? today.peek();
  const [d, setD] = useState<Sub>({ ...(rec?.data ?? { ...blankSub(), ...from }), day: shownDay });
  const [price, setPrice] = useState<Pence | null>(d.price || null);
  const [custom, setCustom] = useState(!CYCLES.some(([, r]) => same(r, d.repeat)));
  const [trial, setTrial] = useState(rec ? onTrial(rec.data, today.peek()) : !!from?.trialEnds);
  const pick = useRef<HTMLInputElement>(null);
  const set = (x: Partial<Sub>) => setD({ ...d, ...x });
  const methods = [...new Set(['Direct debit', 'Debit card', 'Credit card', 'PayPal', ...subs.all.map(r => r.data.method)])].filter(Boolean);
  const upload = (f?: File) => void attempt(async () => {
    if (!f) return;
    if (!f.type.startsWith('image/')) throw new Error('Choose a picture.');
    if (f.size > 2 * 1024 * 1024) throw new Error('Choose a picture under 2 MB.');
    set({ logo: await addFile(f) });
  });
  const save = () => {
    if (!d.name.trim() || price === null || !d.day) return;
    const data = { ...d, name: d.name.trim(), price, site: d.site.trim(), ...(trial ? { trialEnds: d.day } : { trialEnds: null }) };
    if (rec) {
      // Left alone, the original date stays, so a series from the 31st does not slip to the 28th.
      if (d.day === shownDay && same(d.repeat, rec.data.repeat)) data.day = rec.data.day;
      if (price !== rec.data.price) data.was = [...rec.data.was, { price: rec.data.price, until: today.peek() }].slice(-12);
      if (rec.data.auto && !d.auto) data.paidTo = addDays(today.peek(), -1);
      subs.patch(rec.id, data);
    } else addSub(data);
    close();
  };
  return (
    <FormDialog title={rec ? 'Edit' : trial ? 'New free trial' : d.type === 'bill' ? 'New bill' : 'New subscription'} close={close} save={save} remove={rec && (() => { subs.remove(rec.id); toastDeleted(rec.data.name, rec.id); })}>
      <div class="sub-top">
        <button type="button" class="logo-pick" aria-label="Upload a logo" title="Upload a logo" onClick={() => pick.current?.click()}><Logo s={d} size={64} /></button>
        <input ref={pick} type="file" accept="image/*" hidden onChange={e => upload(e.currentTarget.files?.[0])} />
        <div><Segmented label="Kind" value={d.type} options={[{ value: 'sub', label: 'Subscription' }, { value: 'bill', label: 'Bill' }]} set={type => set({ type, ...(!rec ? { category: type === 'bill' ? 'bills' : 'entertainment' } : {}) })} />
          <small>{d.logo ? <button type="button" class="link" onClick={() => set({ logo: null })}>Remove my picture</button> : 'The logo is found from the name or website. Tap it to use your own.'}</small></div>
      </div>
      <div class="row"><Field label="Name"><input required autofocus={!rec} value={d.name} placeholder="Netflix" onInput={e => set({ name: e.currentTarget.value })} /></Field><MoneyField label={trial ? 'Price after the trial' : 'Price'} required value={price} set={setPrice} /></div>
      <div class="row">
        <Field label="Billed"><select value={custom ? 'x' : CYCLES.findIndex(([, r]) => same(r, d.repeat))} onChange={e => { const v = e.currentTarget.value; setCustom(v === 'x'); if (v !== 'x') set({ repeat: CYCLES[+v][1] }); }}>{CYCLES.map(([n], i) => <option key={n} value={i}>{n}</option>)}<option value="x">Something else</option></select></Field>
        <Field label={trial ? 'Trial ends' : d.type === 'bill' ? 'Next due' : 'Next renewal'}><input type="date" required value={d.day} onInput={e => set({ day: e.currentTarget.value })} /></Field>
      </div>
      {d.type === 'sub' && <Toggle label="This is a free trial" hint="You are warned 3 days before, the day before and on the day it ends." on={trial} set={setTrial} />}
      {custom && <div class="row"><Field label="Every"><input type="number" min={1} max={99} value={d.repeat.every} onInput={e => set({ repeat: { ...d.repeat, every: Math.max(1, Math.min(99, Math.floor(+e.currentTarget.value) || 1)) } })} /></Field><Field label="Unit"><select value={d.repeat.unit} onChange={e => set({ repeat: { ...d.repeat, unit: e.currentTarget.value as Repeat['unit'] } })}><option value="day">days</option><option value="week">weeks</option><option value="month">months</option><option value="year">years</option></select></Field></div>}
      <div class="row"><Field label="Payment method"><input list="sub-methods" value={d.method} placeholder="Direct debit" onInput={e => set({ method: e.currentTarget.value })} /><datalist id="sub-methods">{methods.map(m => <option key={m} value={m} />)}</datalist></Field><Field label="Category"><CategorySelect value={d.category} set={category => set({ category })} /></Field></div>
      <div class="row">
        <Field label="Website (optional)"><input value={d.site} placeholder={guessSite(d.name) || 'example.com'} onInput={e => set({ site: e.currentTarget.value })} /></Field>
        <Field label="Remind me"><select value={d.remind ?? ''} onChange={e => set({ remind: e.currentTarget.value === '' ? null : +e.currentTarget.value })}><option value="">Never</option><option value={0}>On the day</option><option value={1}>1 day before</option><option value={3}>3 days before</option><option value={7}>1 week before</option><option value={14}>2 weeks before</option><option value={30}>30 days before</option></select></Field>
      </div>
      <Toggle label="Paid automatically" hint="Turn this off for anything you pay by hand, and tick it off each time." on={d.auto} set={auto => set({ auto })} />
      <Field label="Notes"><textarea rows={2} value={d.notes} onInput={e => set({ notes: e.currentTarget.value })} /></Field>
    </FormDialog>
  );
};
const LogoSettings = ({ close }: { close: () => void }) => {
  const [key, setKey] = useState(fin('logoKey')), [on, setOn] = useState(fin('logosOnline'));
  return (
    <FormDialog title="Logos" close={close} save={() => { setFin('logoKey', key.trim()); setFin('logosOnline', on); close(); }}>
      <Toggle label="Find logos online" hint="The website address of each subscription is sent to the logo service. Nothing else is." on={on} set={setOn} />
      <Field label="Logo.dev publishable key (optional)" hint="Free for personal use, and gives sharper logos. Make one at logo.dev. It starts with pk_."><input value={key} placeholder="pk_..." autocomplete="off" pattern="pk_.*" title="The publishable key, which starts with pk_" onInput={e => setKey(e.currentTarget.value)} /></Field>
      <p class="muted small">Without a key, each site's own small icon is fetched through DuckDuckGo.</p>
    </FormDialog>
  );
};

type View = 'sub' | 'bill' | 'all';
type Sort = 'next' | 'price' | 'name';
const Row = ({ r, edit, flash }: { r: Rec<Sub>; edit: () => void; flash: boolean }) => {
  const s = r.data, t = today.value, next = nextRenewal(s, t), owed = unpaid(s, t)[0];
  const cancel = () => { const was = r.data; endSub(r.id); toast(`${s.name} marked as cancelled`, { label: 'Undo', run: () => subs.patch(r.id, { ended: null, toCancel: was.toCancel }) }); };
  const menu = (e: MouseEvent) => openMenu(e, [
    { label: 'Edit', run: edit },
    ...(!s.auto && next ? [{ label: `Mark ${fmtShort(owed ?? next)} as paid`, run: () => setPaid(r.id, owed ?? next, true) }] : []),
    s.type === 'sub' ? { label: s.toCancel ? 'Keep it after all' : 'Plan to cancel', run: () => subs.patch(r.id, { toCancel: !s.toCancel }) } : { label: 'Make it a subscription', run: () => subs.patch(r.id, { type: 'sub' }) },
    { label: 'I have cancelled it', run: cancel },
    { label: 'Delete', danger: true, run: () => { subs.remove(r.id); toastDeleted(s.name, r.id); } },
  ], s.name);
  const days = next ? daysBetween(t, next) : 99;
  const old = s.was.at(-1);
  return (
    <li id={`rec-${r.id}`} class={`sub ${flash ? 'flash' : ''}`} onContextMenu={menu}>
      <Logo s={s} />
      <button type="button" class="sub-main" onClick={edit}>
        <b>{s.name}</b>
        <small>{owed ? <span class="late">Due {midSentence(relative(owed, t))}</span> : next && <span class={days <= 3 ? 'soon' : ''}>{onTrial(s, t) ? 'Free trial ends' : s.type === 'bill' ? 'Due' : 'Renews'} {midSentence(relative(next, t))}</span>}{s.method && <span>{s.method}</span>}{s.toCancel && <span class="late">To cancel</span>}{old && <span>was {money(old.price)}</span>}</small>
      </button>
      <span class="sub-price"><b>{money(s.price)}</b><small>{cycleName(s.repeat)}</small></span>
      {owed && <button type="button" class="btn" onClick={() => setPaid(r.id, owed, true)}>Paid</button>}
      <button type="button" class="icon-btn" aria-label={`More for ${s.name}`} onClick={menu}><Icon of="dots" size={16} /></button>
    </li>
  );
};
const Ask = ({ rec, day }: { rec: Rec<Sub>; day: Day }) => (
  <li class="offer ask"><Logo s={rec.data} size={36} /><div><b>{onTrial(rec.data, today.value) ? `Keep ${rec.data.name} after the free trial?` : `Do you still use ${rec.data.name}?`}</b><small>{onTrial(rec.data, today.value) ? 'It ends' : 'It renews'} {midSentence(relative(day, today.value))}{onTrial(rec.data, today.value) ? ', then costs' : ' for'} {money(rec.data.price)}, or {money(yearly(rec.data))} a year.</small></div>
    <span class="choices"><button type="button" class="btn" onClick={() => answerUse(rec.id, day, 'yes')}>Yes</button><button type="button" class="btn" onClick={() => answerUse(rec.id, day, 'little')}>Not much</button><button type="button" class="btn" onClick={() => answerUse(rec.id, day, 'no')}>No, cancel it</button></span></li>
);
const Page = () => {
  const t = today.value;
  const [view, setView] = useState<View>('all'), [sort, setSort] = useState<Sort>('next');
  const [edit, setEdit] = useState<string | Partial<Sub> | null>(null), [logos, setLogos] = useState(false), [flash, setFlash] = useState('');
  const all = active(), shown = all.filter(r => view === 'all' || r.data.type === view);
  const paid = shown.filter(r => !onTrial(r.data, t)), trials = shown.length - paid.length;
  const sorted = [...shown].sort(sort === 'name' ? (a, b) => a.data.name.localeCompare(b.data.name) : sort === 'price' ? (a, b) => monthly(b.data) - monthly(a.data) : (a, b) => (unpaid(a.data, t)[0] ?? nextRenewal(a.data, t) ?? '9').localeCompare(unpaid(b.data, t)[0] ?? nextRenewal(b.data, t) ?? '9'));
  const ended = subs.all.filter(r => r.data.ended).sort((a, b) => b.data.ended!.localeCompare(a.data.ended!));
  const found = foundSubs(), changes = priceChanges(), asks = toAsk(t), saved = savedSince(t);
  const soon = shown.reduce((n, r) => n + renewals(r.data, t, addDays(t, 29)).length * r.data.price, 0);
  const focus = route.value.focus;
  useEffect(() => {
    if (!focus) return;
    clearFocus();
    if (!subs.get(focus)) return;
    setView('all'); setFlash(focus);
    setTimeout(() => document.getElementById(`rec-${focus}`)?.scrollIntoView({ block: 'center' }), 30);
    setTimeout(() => setFlash(''), 1800);
  }, [focus]);
  const rec = typeof edit === 'string' ? subs.get(edit) : undefined;
  return (
    <>
      <PageHead title="Subscriptions">
        <button type="button" class="btn" onClick={() => setLogos(true)}>Logos</button>
        <button type="button" class="btn" onClick={() => setEdit({ trialEnds: addDays(t, 7), day: addDays(t, 7) })}>Free trial</button>
        <button type="button" class="btn primary" onClick={() => setEdit(view === 'bill' ? { type: 'bill', category: 'bills' } : {})}><Icon of="plus" size={12} />Add</button>
      </PageHead>
      {all.length > 0 && <div class="stats"><Stat label="Each month" value={money(total(paid, monthly))} note={`${paid.length} running${trials ? `, ${trials} on trial` : ''}`} /><Stat label="Each year" value={money(total(paid, yearly))} /><Stat label="Next 30 days" value={money(soon)} />{saved > 0 && <Stat label="Saved by cancelling" value={money(saved)} tone="good" />}</div>}
      {(asks.length > 0 || changes.length > 0) && <ul class="offers">{asks.slice(0, 3).map(a => <Ask key={a.rec.id} {...a} />)}{changes.map(c => <Offer key={c.rec.id} title={c.price > c.rec.data.price ? `${c.rec.data.name} went up to ${money(c.price)}` : `${c.rec.data.name} went down to ${money(c.price)}`} body={`It was ${money(c.rec.data.price)}${c.price > c.rec.data.price ? `, so that is ${money(yearly({ ...c.rec.data, price: c.price }) - yearly(c.rec.data))} more a year` : ''}. Seen on ${fmtFull(c.day)}.`} yes="Update the price" run={() => newPrice(c.rec, c.price, c.day)} no={() => dismiss(`price:${c.rec.id}:${c.price}`)} />)}</ul>}
      <Parts page="subscriptions" list={[
      { id: 'list', title: 'What you pay for', el: <>
      {all.length > 0 && <div class="filters"><Segmented label="Show" value={view} options={[{ value: 'all', label: 'All' }, { value: 'sub', label: 'Subscriptions' }, { value: 'bill', label: 'Bills' }]} set={setView} /><select aria-label="Sort by" value={sort} onChange={e => setSort(e.currentTarget.value as Sort)}><option value="next">Next date</option><option value="price">Cost</option><option value="name">Name</option></select></div>}
      <ul class="subs">{sorted.map(r => <Row key={r.id} r={r} edit={() => setEdit(r.id)} flash={flash === r.id} />)}</ul>
      {!all.length && <Empty title="No subscriptions yet"><p>Add one, or import a bank statement on the Finance page and they are found for you.</p><button type="button" class="btn primary" onClick={() => setEdit({})}>Add a subscription</button></Empty>}</> },
      found.length > 0 && { id: 'found', title: 'Found on your statements', el: <Card title="Found on your statements"><ul class="offers">{found.slice(0, 8).map(f => <Offer key={f.id} title={`${f.name}, ${money(-f.amount)}`} body={`${cycleName(f.repeat)}, seen ${f.times} times. Last on ${fmtShort(f.day)}.`} yes="Add" run={() => setEdit({ name: f.name, price: -f.amount, day: f.day, repeat: f.repeat, shop: f.key, category: f.cat, type: f.cat === 'bills' || f.cat === 'finances' ? 'bill' : 'sub' })} no={() => dismiss(f.id)} />)}</ul></Card> },
      ended.length > 0 && { id: 'ended', title: 'Cancelled', el: <details class="done-list"><summary>Cancelled ({ended.length})</summary><ul class="lines">{ended.map(r => <li class="line" key={r.id}><Logo s={r.data} size={28} /><button type="button" onClick={() => setEdit(r.id)}><span>{r.data.name}<small class="block">Ended {fmtFull(r.data.ended!)}, was {money(r.data.price)}</small></span></button><button type="button" class="link shrink" onClick={() => subs.patch(r.id, { ended: null, paidTo: addDays(t, -1) })}>Start again</button><button type="button" class="icon-btn" aria-label={`More for ${r.data.name}`} onClick={e => openMenu(e, [{ label: 'Edit', run: () => setEdit(r.id) }, { label: 'Delete', danger: true, run: () => { subs.remove(r.id); toastDeleted(r.data.name, r.id); } }], r.data.name)}><Icon of="dots" size={16} /></button></li>)}</ul></details> },
      ]} />
      {fin('logoKey') && fin('logosOnline') && <p class="muted small"><a href="https://logo.dev" target="_blank" rel="noopener">Logos provided by Logo.dev</a></p>}
      {edit !== null && (typeof edit !== 'string' || rec) && <Editor rec={rec} from={typeof edit === 'string' ? undefined : edit} close={() => setEdit(null)} />}
      {logos && <LogoSettings close={() => setLogos(false)} />}
    </>
  );
};

const ICON = 'repeat';
export default definePage({
  id: 'subscriptions', title: 'Subscriptions', icon: ICON, group: 'money', position: 2, keywords: 'bills renewals direct debit monthly cost cancel rent netflix', component: Page,
  kinds: { subscription: { label: 'Subscription', title: (d: Sub) => d.name, text: (d: Sub) => `${d.method} ${d.notes} ${d.type === 'bill' ? 'bill' : 'subscription'}` } },
  dates: subDates,
  badge: () => active().filter(r => unpaid(r.data, today.value).length > 0).length,
  notices: () => {
    const t = today.value;
    return [
      ...active().filter(r => r.data.toCancel).map(r => {
        const day = nextRenewal(r.data, t);
        return { key: `cancel:${r.id}:${day}`, title: `Cancel ${r.data.name}`, body: day ? `Before it renews on ${fmtFull(day)}` : '', since: r.data.askedFor && r.data.askedFor < t ? r.data.askedFor : t, recordId: r.id };
      }),
      ...priceChanges().filter(c => c.price > c.rec.data.price).map(c => ({ key: `price:${c.rec.id}:${c.price}`, title: `Price rise: ${c.rec.data.name} is now ${money(c.price)}`, body: `It was ${money(c.rec.data.price)}, so ${money(yearly({ ...c.rec.data, price: c.price }) - yearly(c.rec.data))} more a year`, since: c.day, recordId: c.rec.id })),
    ];
  },
  checkins: () => {
    const t = today.value;
    return [
      ...active().flatMap((r): CheckIn[] => {
        const due = unpaid(r.data, t)[0];
        return due ? [{ id: `paid:${r.id}:${due}`, question: `Did you pay ${r.data.name}, ${money(r.data.price)}?`, weight: 18, input: { type: 'choice', options: [{ label: 'Yes, paid', value: 'yes' }, { label: 'Not yet', value: 'no' }] }, save: a => { if (a === 'yes') setPaid(r.id, due, true); } }] : [];
      }),
      ...toAsk(t).slice(0, 1).map(({ rec, day }): CheckIn => ({
        id: `use:${rec.id}`, question: onTrial(rec.data, t) ? `Keep ${rec.data.name}? The free trial ends ${midSentence(relative(day, t))}, then it costs ${money(rec.data.price)}.` : `Do you still use ${rec.data.name}? It renews ${midSentence(relative(day, t))} for ${money(rec.data.price)}.`, weight: 14,
        input: { type: 'choice', options: [{ label: 'Yes', value: 'yes' }, { label: 'Not much', value: 'little' }, { label: 'No, cancel it', value: 'no' }] },
        save: a => answerUse(rec.id, day, a as 'yes' | 'little' | 'no'),
      })),
    ];
  },
});
