import { useEffect, useState } from 'preact/hooks';
import './style.css';
import { definePage } from '../../core/registry';
import { Icon } from '../../core/icons';
import { Offers } from '../../offers/Offers';
import { renewalOffers } from '../../offers/data';
import { useJump } from '../../core/focus';
import { fmtFull, isDay, today, type Day } from '../../core/dates';
import { files, readFile } from '../../core/files';
import { saveFile } from '../../core/download';
import { go } from '../../core/nav';
import { newId, type Rec } from '../../core/store';
import { CardName, attempt, Dialog, Empty, Field, FileImage, openMenu, PageHead, safeUrl, Tile, toast, toastDeleted, type MenuItem } from '../../core/ui';
import { allRenewals, attachScan, blankRenewal, leftText, nextEnd, pressing, renew, renewalDates, renewalNotices, renewals, SORTS, sortOf, sweepScans, tipFor, type Renewal, type SortId, type State } from './data';

const LEADS: [number, string][] = [[270, '9 months'], [180, '6 months'], [90, '3 months'], [60, '2 months'], [28, '4 weeks'], [14, '2 weeks'], [7, '1 week'], [3, '3 days'], [1, '1 day']];
const sortIds = Object.keys(SORTS) as SortId[];

const Editor = ({ rec, start, close }: { rec?: Rec<Renewal>; start: Renewal; close: () => void }) => {
  const [d, setD] = useState(start);
  const [scan, setScan] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (x: Partial<Renewal>) => { setD({ ...d, ...x }); setError(''); };
  /** A new kind brings its own name and reminders, unless he has already changed them. */
  const pick = (sort: SortId) => {
    const was = SORTS[d.sort], next = blankRenewal(sort);
    set({ sort, title: !d.title.trim() || d.title === was.label ? next.title : d.title, leads: String(d.leads) === String(was.leads) ? next.leads : d.leads });
  };
  const flip = (n: number) => set({ leads: (d.leads.includes(n) ? d.leads.filter(x => x !== n) : [...d.leads, n]).sort((a, b) => b - a) });
  const save = async (e: Event) => {
    e.preventDefault();
    if (!d.title.trim() || !isDay(d.expires) || busy) return;
    const link = d.link.trim() ? safeUrl(d.link.trim()) : '';
    if (link === null) return setError('That link does not look like a web address.');
    setBusy(true);
    await attempt(async () => {
      const id = rec?.id ?? newId();
      const file = scan ? await attachScan(id, scan) : d.file;
      const data = { ...d, title: d.title.trim(), provider: d.provider.trim(), reference: d.reference.trim(), notes: d.notes.trim(), link, file };
      if (rec) renewals.patch(id, data);
      else renewals.add(data, id);
      if (rec?.data.file && rec.data.file.id !== file?.id) files.remove(rec.data.file.id);
      close();
    });
    setBusy(false);
  };
  return (
    <Dialog title={rec ? `Edit ${rec.data.title}` : 'New reminder'} onClose={close}>
      <form onSubmit={e => void save(e)}>
        <div class="row">
          <Field label="What is it?"><select value={d.sort} onChange={e => pick(e.currentTarget.value as SortId)}>{sortIds.map(s => <option key={s} value={s}>{SORTS[s].label}</option>)}</select></Field>
          <Field label="Name"><input required placeholder="MOT for the Golf" value={d.title} onInput={e => set({ title: e.currentTarget.value })} /></Field>
        </div>
        <Field label="Runs out on"><input type="date" required value={d.expires} onInput={e => set({ expires: e.currentTarget.value })} /></Field>
        {tipFor(d) && <p class="rn-tip"><Icon of="info" size={16} />{tipFor(d)}</p>}
        <fieldset><legend>Remind me before</legend>
          <div class="rn-leads">{LEADS.map(([n, label]) => <button type="button" class="chip" key={n} aria-pressed={d.leads.includes(n)} onClick={() => flip(n)}>{label}</button>)}</div>
          {!d.leads.length && <small>No reminders. It still shows on this page and the calendar.</small>}
        </fieldset>
        <div class="row">
          <Field label="Who with (optional)"><input value={d.provider} onInput={e => set({ provider: e.currentTarget.value })} /></Field>
          <Field label="Policy or document number (optional)"><input autocomplete="off" value={d.reference} onInput={e => set({ reference: e.currentTarget.value })} /></Field>
        </div>
        <Field label="Link (optional)"><input inputMode="url" placeholder={sortOf(d).link} value={d.link} onInput={e => set({ link: e.currentTarget.value })} /></Field>
        <Field label="Notes"><textarea rows={2} value={d.notes} onInput={e => set({ notes: e.currentTarget.value })} /></Field>
        <div class="rn-scan">
          <label class="btn rn-file"><Icon of="upload" size={16} />{scan || d.file ? 'Change file' : 'Add a photo or PDF'}<input type="file" accept="image/*,application/pdf" onChange={e => setScan(e.currentTarget.files?.[0] ?? null)} /></label>
          {(scan || d.file) && <><small>{scan?.name ?? d.file!.name}</small><button type="button" class="link" onClick={() => { setScan(null); set({ file: null }); }}>Remove</button></>}
        </div>
        {error && <p class="error" role="alert">{error}</p>}
        <footer>
          {rec && <button type="button" class="btn danger" onClick={() => { remove(rec); close(); }}>Delete</button>}
          <button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary" disabled={busy}>Save</button>
        </footer>
      </form>
    </Dialog>
  );
};
const remove = (r: Rec<Renewal>) => { renewals.remove(r.id); toastDeleted(r.data.title, r.id); };

const Renew = ({ r, close }: { r: Rec<Renewal>; close: () => void }) => {
  const [day, setDay] = useState(nextEnd(r.data, today.value));
  return (
    <Dialog title={`${r.data.title} renewed`} onClose={close}>
      <form onSubmit={e => {
        e.preventDefault();
        if (!isDay(day)) return;
        const undo = renew(r.id, day, today.peek());
        toast(`Good until ${fmtFull(day)}`, { label: 'Undo', run: undo });
        close();
      }}>
        <Field label="Now runs out on" hint="This is a guess. Check it against the new one."><input type="date" required value={day} onInput={e => setDay(e.currentTarget.value)} /></Field>
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};

const openScan = (file: NonNullable<Renewal['file']>, show: (f: NonNullable<Renewal['file']>) => void) => {
  if (file.type.startsWith('image/')) return show(file);
  void attempt(async () => {
    const b = await readFile(file.id);
    if (!b) throw new Error('That file is not on this device yet. Connect to the internet and try again.');
    await saveFile(file.name, b, file.type || 'application/octet-stream');
  });
};
const site = (d: Renewal) => safeUrl(d.link || sortOf(d).link || ':');
const TITLES: [string, (s: State) => boolean][] = [['Run out', s => s.stage === 'over'], ['Time to sort', s => s.stage === 'now'], ['Coming up', s => s.stage === 'soon'], ['All good', s => s.stage === 'fine']];

const Page = () => {
  const t = today.value;
  const [edit, setEdit] = useState<{ rec?: Rec<Renewal>; start: Renewal } | null>(null);
  const [renewing, setRenewing] = useState<string | null>(null);
  const [scan, setScan] = useState<NonNullable<Renewal['file']> | null>(null);
  const { flash } = useJump(id => (renewals.get(id) ? id : null));
  useEffect(sweepScans, []);
  const all = allRenewals(t);
  // They stay for the whole visit, so adding the first does not take the others away.
  const [empty] = useState(!all.length);
  const settle = (s: State) => {
    const before = s.r.data.settled;
    renewals.patch(s.r.id, { settled: s.inHand ? null : s.r.data.expires });
    toast(s.inHand ? 'Reminders are back on' : 'In hand. No more reminders unless it runs out', { label: 'Undo', run: () => renewals.patch(s.r.id, { settled: before }) });
  };
  const menu = (s: State): MenuItem[] => {
    const d = s.r.data, url = site(d);
    return [
      ...(sortOf(d).ends ? [] : [{ label: 'Renewed', run: () => setRenewing(s.r.id) }]),
      ...(s.left >= 0 ? [{ label: s.inHand ? 'Turn reminders back on' : 'It is in hand, stop reminding me', run: () => settle(s) }] : []),
      ...(url ? [{ label: `Open ${new URL(url).hostname.replace(/^www\./, '')}`, run: () => { window.open(url, '_blank', 'noopener'); } }] : []),
      ...(d.file ? [{ label: d.file.type.startsWith('image/') ? 'Show the scan' : 'Download the file', run: () => openScan(d.file!, setScan) }] : []),
      ...(d.reference ? [{ label: 'Copy the number', run: () => void attempt(async () => { await navigator.clipboard.writeText(d.reference); toast('Copied'); }) }] : []),
      { label: 'Edit', run: () => setEdit({ rec: s.r, start: d }) },
      { label: 'Delete', danger: true, run: () => remove(s.r) },
    ];
  };
  const card = (s: State) => {
    const d = s.r.data, k = sortOf(d), tip = s.left < (k.tipUntil ?? 0) || (s.stage === 'fine' && d.sort !== 'passport') ? undefined : tipFor(d);
    return (
      <li key={s.r.id} id={`rec-${s.r.id}`} class={`card rn ${s.stage} ${flash === s.r.id ? 'flash' : ''}`} style={{ '--tint': `var(--${k.tint})` }} onContextMenu={e => openMenu(e, menu(s), d.title)}>
        <div class="rn-head"><Tile icon={k.icon} tint={`var(--${k.tint})`} size={22} />
          <button type="button" class="rn-title" onClick={() => setEdit({ rec: s.r, start: d })}><b>{d.title}</b>{d.provider && <small>{d.provider}</small>}</button>
          <button type="button" class="icon-btn" aria-label={`More for ${d.title}`} onClick={e => openMenu(e, menu(s), d.title)}><Icon of="dots" size={18} /></button></div>
        <div><p class="rn-left">{leftText(s.left)}</p><p class="muted">{fmtFull(d.expires)}</p></div>
        <span class="progress" aria-hidden="true"><i style={{ width: `${Math.round(s.used * 100)}%` }} /></span>
        {tip && <p class="rn-tip"><Icon of="info" size={16} />{tip}</p>}
        <div class="rn-foot">
          {s.inHand ? <span class="rn-hand"><Icon of="check" size={16} />In hand</span> : !k.ends && <button type="button" class={`btn ${s.stage === 'over' || s.stage === 'now' ? 'primary' : ''}`} aria-label={`Renewed: ${d.title}`} onClick={() => setRenewing(s.r.id)}>Renewed</button>}
          {(s.stage === 'now' || s.stage === 'soon') && <button type="button" class="btn" aria-label={`In hand: ${d.title}`} onClick={() => settle(s)}>In hand</button>}
          {d.file && <button type="button" class="icon-btn" aria-label={`Open the file for ${d.title}`} title={d.file.name} onClick={() => openScan(d.file!, setScan)}><Icon of="file" size={18} /></button>}
        </div>
      </li>
    );
  };
  const missing = sortIds.filter(s => s !== 'other' && !all.some(x => x.r.data.sort === s));
  const ideas = (list: SortId[]) => <div class="rn-ideas">{list.map(s => <button type="button" key={s} class="chip" onClick={() => setEdit({ start: blankRenewal(s) })}><Icon of={SORTS[s].icon} size={14} />{SORTS[s].label}</button>)}</div>;
  const going = renewing ? renewals.get(renewing) : undefined;
  return (
    <>
      <PageHead title="Renewals"><button type="button" class="btn primary" onClick={() => setEdit({ start: blankRenewal(missing[0] ?? 'other') })}><Icon of="plus" size={14} />New reminder</button></PageHead>
      {TITLES.map(([title, is]) => { const list = all.filter(is); return list.length > 0 && <section class="rn-group" key={title}><h2>{title}</h2><ul>{list.map(card)}</ul></section>; })}
      {empty && <Offers title="Found in your subscriptions and bills" list={renewalOffers(t)} add={o => {
        const start = { ...blankRenewal(o.data.sort), ...o.data };
        if (!o.data.expires) return setEdit({ start });
        const r = renewals.add(start);
        toast(`${o.name} added`, { label: 'Undo', run: () => renewals.remove(r.id) });
      }} />}
      {!all.length && <Empty title="Never miss a renewal"><p>Pick one and say when it runs out. You are reminded in good time.</p>{ideas(missing)}</Empty>}
      {all.length > 0 && missing.length > 0 && <section class="rn-more"><h3>Add another</h3>{ideas(missing)}</section>}
      {edit && <Editor key={edit.rec?.id ?? 'new'} rec={edit.rec} start={edit.start} close={() => setEdit(null)} />}
      {going && <Renew key={going.id} r={going} close={() => setRenewing(null)} />}
      {scan && <Dialog title={scan.name} onClose={() => setScan(null)} wide><FileImage id={scan.id} alt={scan.name} class="rn-scan-big" /></Dialog>}
    </>
  );
};

const LeftBadge = ({ s }: { s: State }) => <small class={`rn-when ${s.stage}`}>{leftText(s.left)}</small>;
const saveFromCard = (r: Rec<Renewal>, a: string | number, t: Day) => {
  if (a === 'hand') renewals.patch(r.id, { settled: r.data.expires });
  if (a !== 'done') return;
  const end = nextEnd(r.data, t);
  renew(r.id, end, t);
  toast(`Set to run out on ${fmtFull(end)}`, { label: 'Check it', run: () => go('renewals', r.id) });
};
export default definePage({
  id: 'renewals', title: 'Renewals', icon: 'shield-check', group: 'home', position: 15, keywords: 'documents mot insurance passport driving licence expiry expires tax warranty certificate reminders', component: Page,
  kinds: { renewal: { label: 'Renewal', title: (d: Renewal) => d.title, text: (d: Renewal) => `${d.provider} ${d.notes}` } },
  badge: () => allRenewals(today.value).filter(pressing).length,
  dates: renewalDates,
  notices: () => renewalNotices(today.value),
  addOnDay: { label: 'Something that runs out', run: (title, day) => { renewals.add({ ...blankRenewal('other'), title, expires: day }); } },
  checkins: () => {
    const t = today.value;
    const s = allRenewals(t).find(x => x.r.data.leads.length && x.left <= 14 && pressing(x) && !sortOf(x.r.data).ends);
    if (!s) return [];
    return [{
      id: `renew:${s.r.id}`, question: `${s.r.data.title} ${s.left < 0 ? 'has run out' : s.left === 0 ? 'runs out today' : s.left === 1 ? 'runs out tomorrow' : `runs out in ${s.left} days`}. Is it renewed?`, weight: 18,
      input: { type: 'choice', options: [{ label: 'Yes, renewed', value: 'done' }, ...(s.left >= 0 ? [{ label: 'It is in hand', value: 'hand' }] : []), { label: 'Not yet', value: 'no' }] },
      save: a => saveFromCard(s.r, a, t),
    }];
  },
  widget: () => {
    const list = allRenewals(today.value).slice(0, 4);
    if (!list.length) return null;
    return (
      <section class="card"><h2><CardName>Renewals</CardName></h2>
        <ul class="mini">{list.map(s => <li key={s.r.id}><button type="button" onClick={() => go('renewals', s.r.id)}><Tile icon={sortOf(s.r.data).icon} tint={`var(--${sortOf(s.r.data).tint})`} size={16} /><span>{s.r.data.title}</span>{s.inHand ? <small>In hand</small> : <LeftBadge s={s} />}</button></li>)}</ul>
      </section>
    );
  },
});
