/** Post-its that float over every page, and the line of important things at the top. Both are pins, so anything can be one. */
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { getPage, titleOf } from '../core/registry';
import { getRec } from '../core/store';
import { route } from '../core/nav';
import { Icon } from '../core/icons';
import { openMenu, toast, type MenuItem } from '../core/ui';
import { Body, menuFor, openPinned, tintOf, useLive } from './Pins';
import { hexOf, paperClass, setTint, tiltOf, TintPick, tintNameOf } from './paper';
import { IMPORTANT, pinnedTo, SCREEN, setPin, setSpot, spotOf, type Spot } from './data';

const EDGE = 8, MIN = { w: 150, h: 96 };
/** Folded to a small label. Kept on this device only, and folded to start with on a phone, where space is short. */
const KEY = 'life-folded';
const read = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } };
const folded = signal(read());
const fold = (id: string, v: boolean) => { folded.value = { ...folded.peek(), [id]: v }; try { localStorage.setItem(KEY, JSON.stringify(folded.peek())); } catch { /* It is only forgotten. */ } };
/** The one touched last is on top. */
const order = signal<string[]>([]);
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(Math.max(a, b), n));

const PostIt = ({ id, i }: { id: string; i: number }) => {
  const r = useLive(id);
  const el = useRef<HTMLElement>(null);
  const saved = spotOf(id);
  const spot: Spot = { x: 1 - ((i * 0.06) % 0.5), y: 0.12 + ((i * 0.09) % 0.6), w: 230, h: 170, ...saved };
  const [held, setHeld] = useState<Spot | null>(null);
  const [picking, setPicking] = useState(false);
  const [, redraw] = useState(0);
  const small = innerWidth <= 720;
  const shut = folded.value[id] ?? small;
  // Places are a share of the free space, so a note near the right edge stays there on any screen.
  const place = () => {
    const e = el.current;
    if (!e) return;
    const s = held ?? spot, box = e.offsetParent as HTMLElement | null;
    if (!box) return;
    e.style.left = `${EDGE + clamp(s.x, 0, 1) * Math.max(0, box.clientWidth - e.offsetWidth - EDGE * 2)}px`;
    e.style.top = `${EDGE + clamp(s.y, 0, 1) * Math.max(0, box.clientHeight - e.offsetHeight - EDGE * 2)}px`;
  };
  useLayoutEffect(place);
  useLayoutEffect(() => { const f = () => redraw(n => n + 1); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  if (!r) return null;
  const title = titleOf(r);
  const front = () => { if (order.peek().at(-1) !== id) order.value = [...order.peek().filter(x => x !== id), id]; };
  const share = (left: number, top: number): Pick<Spot, 'x' | 'y'> => {
    const e = el.current!, box = e.offsetParent as HTMLElement;
    return { x: clamp((left - EDGE) / Math.max(1, box.clientWidth - e.offsetWidth - EDGE * 2), 0, 1), y: clamp((top - EDGE) / Math.max(1, box.clientHeight - e.offsetHeight - EDGE * 2), 0, 1) };
  };
  const drag = (size: boolean) => (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as Element).closest('button') !== (shut ? e.currentTarget : null)) return;
    const h = e.currentTarget as HTMLElement, n = el.current!, from = { x: e.clientX, y: e.clientY, left: n.offsetLeft, top: n.offsetTop, w: n.offsetWidth, h: n.offsetHeight };
    let now: Spot | null = null;
    h.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => {
      const dx = m.clientX - from.x, dy = m.clientY - from.y;
      if (!now && Math.hypot(dx, dy) < 5) return;
      if (size) {
        const box = n.offsetParent as HTMLElement;
        now = { ...spot, w: clamp(from.w + dx, MIN.w, box.clientWidth - from.left - EDGE), h: clamp(from.h + dy, MIN.h, box.clientHeight - from.top - EDGE) };
        n.style.width = `${now.w}px`; n.style.height = `${now.h}px`;
        now = { ...now, ...share(from.left, from.top) };
      } else now = { ...spot, ...share(from.left + dx, from.top + dy) };
      setHeld(now);
    };
    const end = (u: PointerEvent) => {
      h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', end); h.removeEventListener('pointercancel', end);
      if (now) { if (u.type === 'pointerup') setSpot(id, now); } else if (shut && u.type === 'pointerup') fold(id, false);
      setHeld(null);
    };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
  };
  const nudge = (e: KeyboardEvent) => {
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
    if (d) { e.preventDefault(); setSpot(id, { ...spot, x: clamp(spot.x + d[0] * 0.04, 0, 1), y: clamp(spot.y + d[1] * 0.04, 0, 1) }); }
    else if (shut && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); fold(id, false); }
  };
  const off = () => { setPin(SCREEN, id, false); toast(`Taken off the screen. ${r.kind === 'quick-note' ? 'It is still in Notes' : 'Nothing was deleted'}`, { label: 'Undo', run: () => setPin(SCREEN, id, true) }); };
  const page = route.peek().page, here = getPage(page)?.title ?? 'this page';
  const tint = tintNameOf(r), look = { '--tint': hexOf(tint), '--tilt': `${tiltOf(id)}deg` };
  const mine = menuFor(r).filter(m => m.label !== 'Colour'), last = mine.at(-1)?.danger ? mine.splice(-1) : [];
  const menu = (): MenuItem[] => [
    ...mine,
    { label: 'Colour', icon: 'palette', run: () => { fold(id, false); setPicking(true); } },
    spot.only ? { label: 'Show on every page', run: () => setSpot(id, { ...spot, only: null }) } : { label: `Show only on ${here}`, run: () => setSpot(id, { ...spot, only: page }) },
    { label: 'Put the size back', off: spot.w === 230 && spot.h === 170, run: () => setSpot(id, { ...spot, w: 230, h: 170 }) },
    ...last,
  ];
  const z = 1 + order.value.indexOf(id);
  if (shut) return <button type="button" ref={el as any} class={`post-it shut ${paperClass(tint)}`} data-rec={id} data-keep-clear style={{ ...look, zIndex: z }} aria-label={`Open ${title}`} onPointerDown={e => { front(); drag(false)(e); }} onKeyDown={nudge} onContextMenu={e => openMenu(e, menu(), title)}><Icon of="sticky" size={15} /><span>{title}</span></button>;
  return (
    <section ref={el} class={`post-it ${paperClass(tint)} ${held ? 'held' : ''} ${picking ? 'picking' : ''}`} data-rec={id} data-keep-clear aria-label={title} style={{ ...look, zIndex: z, width: `${Math.min(spot.w, innerWidth - 24)}px`, height: `${spot.h}px` }} onPointerDownCapture={front} onContextMenu={e => openMenu(e, menu(), title)}>
      <div class="post-it-sheet" aria-hidden="true" />
      <header tabIndex={0} role="group" aria-label={`Move ${title} with the arrow keys`} onPointerDown={drag(false)} onKeyDown={e => { if (e.target === e.currentTarget) nudge(e); }}>
        <Icon of="grip" size={14} /><i />
        <button type="button" class="icon-btn" aria-label={`Colour of ${title}`} title="Colour" aria-expanded={picking} onClick={() => setPicking(!picking)}><Icon of="palette" size={15} /></button>
        <button type="button" class="icon-btn" aria-label={`More for ${title}`} onClick={e => openMenu(e, menu(), title)}><Icon of="dots" size={15} /></button>
        <button type="button" class="icon-btn" aria-label={`Fold ${title}`} title="Fold" onClick={() => fold(id, true)}><Icon of="minus" size={15} /></button>
        <button type="button" class="icon-btn" aria-label={`Take ${title} off the screen`} title="Take off the screen" onClick={off}><Icon of="close" size={15} /></button>
      </header>
      {picking && <TintPick value={tint} set={t => setTint(r, t, spot)} />}
      <div class="post-it-body"><Body r={r} /></div>
      <span class="post-it-size" aria-hidden="true" onPointerDown={drag(true)} />
    </section>
  );
};
/** Clicks go through everywhere but on a note. */
export const PostIts = () => {
  const page = route.value.page;
  const ids = pinnedTo(SCREEN).filter(id => { const o = spotOf(id)?.only; return !o || o === page; });
  return ids.length ? <div class="post-its">{ids.map((id, i) => <PostIt key={id} id={id} i={i} />)}</div> : null;
};

/** At the top of Home and Notes. */
export const ImportantLine = ({ page }: { page: string }) => {
  const ids = page === 'home' || page === 'notes' ? pinnedTo(IMPORTANT) : [];
  return ids.length ? <ul class="important-line" aria-label="Important">{ids.map(id => <Important key={id} id={id} />)}</ul> : null;
};
const Important = ({ id }: { id: string }) => {
  const r = useLive(id);
  if (!r) return null;
  const title = titleOf(r), off = () => { setPin(IMPORTANT, id, false); toast('No longer important', { label: 'Undo', run: () => setPin(IMPORTANT, id, true) }); };
  return <li data-rec={id} style={{ '--tint': tintOf(r) }} onContextMenu={e => openMenu(e, menuFor(r), title)}><button type="button" onClick={() => openPinned(getRec(id)!)}><Icon of="star" size={16} /><span>{title}</span></button><button type="button" class="icon-btn" aria-label={`${title} is no longer important`} title="No longer important" onClick={off}><Icon of="close" size={14} /></button></li>;
};
