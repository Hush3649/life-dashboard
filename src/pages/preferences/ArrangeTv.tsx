/** The television's screen in small, to arrange from a phone or computer. The television picks it up within seconds. */
import { useState } from 'preact/hooks';
import { Icon } from '../../core/icons';
import { arrangeTv, type Tv } from '../../core/sync';
import { attempt, Dialog, Field, toast, Toggle } from '../../core/ui';
import { has } from '../../tv/cards';
import { add, allowed, cardInfo, CARDS, drop, grow, LEVELS, move, pack, readLayout, resize, SIZE_IDS, SIZES, viewPicture, VIEWS, type Layout } from '../../tv/layout';
import { Parts } from './Tv';
import './arrange-tv.css';

export const ArrangeTv = ({ tv, close }: { tv: Tv; close: (saved: boolean) => void }) => {
  const [l, set] = useState<Layout>(() => readLayout(tv.layout)), [parts, setParts] = useState(tv.parts), [picked, setPicked] = useState(''), [dragged, setDragged] = useState(''), [busy, setBusy] = useState(false);
  const { rows, most } = SIZES[l.size], on = l.cards.filter(c => allowed(c.id, parts) && has(c.id)), off = l.cards.filter(c => !on.includes(c)), rest = CARDS.filter(c => !l.cards.some(x => x.id === c.id));
  const spots = pack(on, l.cols, rows), pages = Math.max(0, ...spots.map(s => s.page + 1)), card = l.cards.find(c => c.id === picked), dim = (x: Partial<Layout['dim']>) => set({ ...l, dim: { ...l.dim, ...x } });
  const names = (ok: boolean) => off.filter(c => allowed(c.id, parts) === ok).map(c => cardInfo(c.id).name).join(', ');
  /** Earlier or later among the cards that can be seen, so that each press does something. */
  const step = (by: number) => { const i = on.findIndex(c => c.id === picked), next = on[i + by]; set(next ? move(l, picked, l.cards.indexOf(next) - l.cards.findIndex(c => c.id === picked)) : l); };
  const over = (e: PointerEvent) => {
    if (!dragged) return;
    const id = (document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-tv-card]') as HTMLElement | null)?.dataset.tvCard;
    if (id && id !== dragged) set(move(l, dragged, l.cards.findIndex(c => c.id === id) - l.cards.findIndex(c => c.id === dragged)));
  };
  const save = async () => {
    setBusy(true);
    const ok = await attempt(() => arrangeTv(tv.id, parts, l));
    setBusy(false);
    if (ok) { toast('Saved. Your TV changes in a few seconds.'); close(true); }
  };
  return <Dialog wide title="Arrange your TV" onClose={() => close(false)}>
    <div class="tv-plan-bar">
      <Field label="Text size"><select value={l.size} onChange={e => set(resize(l, e.currentTarget.value as Layout['size']))}>{SIZE_IDS.map(s => <option key={s} value={s}>{SIZES[s].name}</option>)}</select></Field>
      <Field label="Columns"><select value={l.cols} onChange={e => set({ ...l, cols: +e.currentTarget.value })}>{Array.from({ length: most }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></Field>
    </div>
    <div class="tv-plan" onPointerMove={over} onPointerUp={() => setDragged('')} onPointerLeave={() => setDragged('')}>{Array.from({ length: pages }, (_, p) => <section key={p}><h3>Page {p + 1}</h3>
      <div style={{ gridTemplateColumns: `repeat(${l.cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}>{spots.filter(s => s.page === p).map(s => { const c = cardInfo(s.id); return (
        <button type="button" key={s.id} data-tv-card={s.id} aria-pressed={picked === s.id} class={dragged === s.id ? 'dragged' : ''} style={{ '--tint': `var(--${c.tint})`, gridArea: `${s.y + 1} / ${s.x + 1} / span ${s.h} / span ${s.w}` }}
          onPointerDown={e => { if (e.pointerType === 'mouse' && e.button === 0) { setPicked(s.id); setDragged(s.id); } }} onClick={() => setPicked(s.id)}><Icon of={c.icon} /><span>{c.name}</span></button>); })}</div></section>)}</div>
    {card ? <div class="tv-plan-card"><b>{cardInfo(card.id).name}</b><div class="buttons">
      <button type="button" class="btn" disabled={on[0]?.id === picked} onClick={() => step(-1)}>Earlier</button><button type="button" class="btn" disabled={on.at(-1)?.id === picked} onClick={() => step(1)}>Later</button>
      <button type="button" class="btn" disabled={card.w >= l.cols} onClick={() => set(grow(l, picked, 1, 0))}>Wider</button><button type="button" class="btn" disabled={Math.min(card.w, l.cols) < 2} onClick={() => set(grow(l, picked, -1, 0))}>Narrower</button>
      <button type="button" class="btn" disabled={card.h >= rows} onClick={() => set(grow(l, picked, 0, 1))}>Taller</button><button type="button" class="btn" disabled={Math.min(card.h, rows) < 2} onClick={() => set(grow(l, picked, 0, -1))}>Shorter</button>
      <button type="button" class="btn" onClick={() => { set(drop(l, picked)); setPicked(''); }}>Take off</button></div></div>
      : <p class="muted">Press a card to move or resize it, or drag it with a mouse. Cards stretch to fill a gap.</p>}
    {names(true) && <p class="muted">Waiting for something to show: {names(true)}.</p>}
    {names(false) && <p class="muted">Not shown until you allow it below: {names(false)}.</p>}
    {rest.length > 0 && <><h3>Add a card</h3><div class="buttons">{rest.map(c => <button type="button" key={c.id} class="btn" onClick={() => { set(add(l, c.id)); setPicked(c.id); }}><Icon of={c.icon} />{c.name}</button>)}</div></>}
    <h3>Background</h3>
    <div class="tv-plan-views">{[{ id: 'auto', name: 'Follow the weather' }, ...VIEWS, { id: '', name: 'No picture' }].map(v => <button type="button" key={v.id} aria-pressed={l.view === v.id} onClick={() => set({ ...l, view: v.id })}>{v.id && v.id !== 'auto' ? <img src={viewPicture(v.id, true)} alt="" loading="lazy" /> : <i><Icon of={v.id ? 'cloud-sun' : 'moon'} /></i>}<span>{v.name}</span></button>)}</div>
    <h3>Night</h3>
    <Toggle label="Dim the screen at night" hint="Any button on the remote brings the light back for a minute" on={l.dim.on} set={on => dim({ on })} />
    {l.dim.on && <div class="tv-plan-bar"><Field label="From"><input type="time" required value={l.dim.from} onChange={e => e.currentTarget.value && dim({ from: e.currentTarget.value })} /></Field><Field label="Until"><input type="time" required value={l.dim.to} onChange={e => e.currentTarget.value && dim({ to: e.currentTarget.value })} /></Field>
      <Field label="How dark"><select value={l.dim.level} onChange={e => dim({ level: +e.currentTarget.value })}>{LEVELS.map(v => <option key={v.value} value={v.value}>{v.name}</option>)}</select></Field></div>}
    <h3>What it may show</h3>
    <div class="add-tv"><Parts parts={parts} set={setParts} /><p class="muted">Anyone who can see the TV can see these. It never gets money, notes or your diary.</p></div>
    <footer class="tv-plan-end"><button type="button" class="btn" onClick={() => close(false)}>Cancel</button><button type="button" class="btn primary" disabled={busy || !parts.length} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button></footer>
  </Dialog>;
};
