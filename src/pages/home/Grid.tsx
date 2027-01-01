/** The home page's cards: packed with no gaps, moved by dragging, and added by dropping a tab from the sidebar. */
import { useSignalEffect } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { dropZone, swallowClick } from '../../core/drag';
import { Icon } from '../../core/icons';
import { go } from '../../core/nav';
import { usePicture } from '../../core/pictures';
import { setSetting, setting, type HomeSpot } from '../../core/settings';
import { revision } from '../../core/store';
import { InCard, openMenu, renameNamed, toast, type MenuItem } from '../../core/ui';
import { pictureItems } from '../../shell/Pictures';
import { arranging, cardInfo, choosingCards, emptyCards, removeCard, resizeCard, saveSpots, sizeOf, spots, type CardInfo } from './cards';
import { arrange, columnsFor, GAP, heightOf, nearest, nudge, SCALES, spotsFrom, type Box, type Way } from './layout';

const SIZES = ['One column', 'Two columns', 'Three columns'];
const WAYS: [Way, string][] = [['up', 'Up'], ['down', 'Down'], ['left', 'Left'], ['right', 'Right'], ['top', 'To the top']];
interface Api { move: (id: string, way: Way) => void; can: (id: string, way: Way) => boolean; cols: () => number }

const Slot = ({ info, spot, api }: { info: CardInfo; spot: HomeSpot; api: Api }) => {
  const key = `home:${info.id}`, url = usePicture(key, info.photo);
  const size = Math.min(sizeOf(spot), 3);
  const menu = (e: MouseEvent) => {
    if ((e.target as Element).closest('a[href], input, textarea, select, iframe, dialog, [contenteditable]') || String(getSelection())) return;
    const slot = e.currentTarget as Element, cols = api.cols(), moves: MenuItem[] = WAYS.filter(([w]) => api.can(info.id, w)).map(([w, label]) => ({ label, run: () => api.move(info.id, w) }));
    openMenu(e, [
      ...(info.page ? [{ label: `Open ${info.remove ? 'its page' : info.title}`, icon: 'arrow-up-right', run: () => go(info.page!) }] : []),
      ...pictureItems(key, info.photo).map((m, i) => ({ ...m, line: !i && !!info.page })),
      ...(slot.querySelector('[data-card-name]') ? [renameNamed(`card:${info.id}`, info.first ?? info.title, { title: 'Rename this card', line: true })] : []),
      ...(cols > 1 ? [{ label: 'Width', icon: 'maximize', line: true, children: SIZES.slice(0, cols).map((label, i) => ({ label, off: size === i + 1, run: () => resizeCard(info.id, i + 1) })) }] : []),
      ...(moves.length ? [{ label: 'Move', icon: 'grip', line: cols === 1, children: moves }] : []),
      { label: 'Size of all cards', icon: 'gear', line: true, children: (['small', 'medium', 'large'] as const).map(v => ({ label: v[0].toUpperCase() + v.slice(1), off: setting('homeScale') === v, run: () => setSetting('homeScale', v) })) },
      { label: 'Arrange cards', icon: 'layout-grid', run: () => { arranging.value = true; } },
      { label: 'Add cards', icon: 'plus', run: () => { choosingCards.value = true; } },
      { label: 'Remove from Home', icon: 'minus', danger: true, line: true, run: () => removeCard(info.id) },
    ], info.title);
  };
  return (
    <div class="slot" data-card={info.id} style={{ '--photo': url ? `url("${url}")` : 'none' }} onContextMenu={menu}>
      <InCard.Provider value={info.id}>{info.draw(!!spot.mine)}</InCard.Provider>
      {arranging.value && <div class="slot-tools" role="toolbar" aria-label={info.title}>
        <button type="button" class="icon-btn" data-grip aria-label={`Move ${info.title}`} title="Drag to move, or Alt and the arrow keys"><Icon of="grip" size={18} /></button>
        <button type="button" class="icon-btn wide-only" data-no-drag aria-label={`Width of ${info.title}: ${SIZES[size - 1].toLowerCase()}`} title="Width" onClick={() => resizeCard(info.id, size >= Math.min(3, api.cols()) ? 1 : size + 1)}><Icon of="maximize" size={18} /></button>
        <button type="button" class="icon-btn" data-no-drag aria-label={`Picture on ${info.title}`} title="Picture" onClick={e => openMenu(e, pictureItems(key, info.photo).map(m => ({ ...m, line: false })), info.title)}><Icon of="image" size={18} /></button>
        <button type="button" class="icon-btn" data-no-drag aria-label={`Remove ${info.title} from Home`} title="Remove from Home" onClick={() => removeCard(info.id)}><Icon of="close" size={18} /></button>
      </div>}
    </div>
  );
};

/** What is in the air: where it is held, and which card's place it would take. */
interface Held { id: string; x: number; y: number; order: Box[]; fresh: boolean }

export const Grid = () => {
  const list = spots();
  const grid = useRef<HTMLDivElement>(null), ghost = useRef<HTMLDivElement>(null);
  const now = useRef({ list, boxes: [] as Box[], cols: 1, step: 0, held: null as Held | null, auto: new Map<string, number>(), key: '', frame: 0 });
  now.current.list = list;

  /** Puts every card in its place. While one is held, the others make room for it. */
  const draw = () => {
    const s = now.current, root = grid.current!;
    const places = arrange(s.held?.order ?? s.boxes, s.cols), wide = (n: number) => n * s.step - GAP;
    for (const p of places) {
      const el = root.querySelector<HTMLElement>(`:scope > [data-card="${CSS.escape(p.id)}"]`);
      const mine = s.held?.id === p.id;
      if (mine) Object.assign(ghost.current!.style, { translate: `${p.col * s.step}px ${p.top}px`, width: `${wide(p.size)}px`, height: `${p.h}px` });
      if (!el) continue;
      const box = s.boxes.find(b => b.id === p.id);
      el.style.width = `${wide(p.size)}px`;
      el.style.height = box && p.h > box.h ? `${p.h}px` : '';
      el.style.translate = mine && !s.held!.fresh ? `${s.held!.x}px ${s.held!.y}px` : `${p.col * s.step}px ${p.top}px`;
    }
    ghost.current!.hidden = !s.held;
    root.style.height = `${heightOf(places)}px`;
  };
  const measure = () => {
    const s = now.current, root = grid.current;
    if (!root || s.held) return;
    const width = root.clientWidth;
    if (!width) return;
    s.cols = columnsFor(width, innerWidth > 720 ? SCALES[setting('homeScale')] : 1);
    s.step = (width + GAP) / s.cols;
    // Cards nobody has placed stay in the column they first landed in, so ticking something off never reshuffles the page.
    const key = s.cols + JSON.stringify(s.list);
    if (key !== s.key) { s.key = key; s.auto.clear(); }
    const els = [...root.querySelectorAll<HTMLElement>(':scope > [data-card]')];
    for (const el of els) { el.style.height = ''; el.style.width = `${Math.min(sizeOf(s.list.find(x => x.id === el.dataset.card)!), s.cols) * s.step - GAP}px`; }
    const all = els.map(el => ({ id: el.dataset.card!, h: el.offsetHeight }));
    s.boxes = all.filter(b => b.h > 0).map(b => { const spot = s.list.find(x => x.id === b.id)!; return { ...b, size: sizeOf(spot), col: spot.at?.[s.cols] ?? s.auto.get(b.id) }; });
    for (const p of arrange(s.boxes, s.cols)) s.auto.set(p.id, p.col);
    const empty = all.filter(b => !b.h).map(b => b.id);
    if (empty.join() !== emptyCards.peek().join()) emptyCards.value = empty;
    draw();
  };
  const soon = () => { cancelAnimationFrame(now.current.frame); now.current.frame = requestAnimationFrame(measure); };

  const save = (order: Box[], mine?: string) => saveSpots(spotsFrom(order, now.current.cols, now.current.list), mine);
  const fixed = () => { const s = now.current, at = arrange(s.boxes, s.cols); return s.boxes.map(b => ({ ...b, col: at.find(p => p.id === b.id)!.col })); };
  const hold = (id: string, x: number, y: number, fresh: boolean) => {
    const s = now.current, all = fixed(), card = all.find(b => b.id === id) ?? { id, size: cardInfo(id)?.size ?? 1, h: 180 };
    s.held = { id, x, y, fresh, order: nearest(all.filter(b => b.id !== id), card, s.cols, s.step, x, y) };
    draw();
  };
  const letGo = (keep: boolean, mine?: string) => {
    const s = now.current, held = s.held;
    s.held = null;
    if (held && keep) save(held.order, mine);
    soon();
  };
  const api: Api = {
    cols: () => now.current.cols,
    can: (id, way) => !!nudge(now.current.boxes, id, way, now.current.cols),
    move: (id, way) => { const next = nudge(now.current.boxes, id, way, now.current.cols); if (next) save(next); },
  };

  useLayoutEffect(measure);
  // Cards redraw themselves, so look again after any change to the data.
  useSignalEffect(() => { void revision.value; void arranging.value; soon(); });
  useEffect(() => {
    const root = grid.current!, main = root.closest<HTMLElement>('[data-scroll]');
    const sizes = new ResizeObserver(soon);
    const watch = () => { sizes.disconnect(); sizes.observe(root); for (const el of root.children) if (el !== ghost.current) sizes.observe(el); };
    const kids = new MutationObserver(watch);
    kids.observe(root, { childList: true });
    watch();
    const settle = setTimeout(() => root.classList.add('settled'), 300);

    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement, el = t.closest<HTMLElement>('[data-card]');
      if (!el || e.button !== 0 || t.closest('dialog')) return;
      if (!t.closest('[data-grip]') && (e.pointerType !== 'mouse' || t.closest('input, textarea, select, iframe, [data-no-drag], [contenteditable]'))) return;
      const id = el.dataset.card!, box = el.getBoundingClientRect(), dx = e.clientX - box.left, dy = e.clientY - box.top;
      let at = e, on = false, frame = 0;
      const place = () => { const r = root.getBoundingClientRect(); hold(id, at.clientX - dx - r.left, at.clientY - dy - r.top, false); };
      // Near the top or bottom edge the page scrolls along.
      const scroll = () => {
        const b = main?.getBoundingClientRect();
        const by = !b ? 0 : at.clientY < b.top + 90 ? -10 : at.clientY > b.bottom - 90 ? 10 : 0;
        if (by) { const was = main!.scrollTop; main!.scrollTop += by; if (main!.scrollTop !== was) place(); }
        frame = requestAnimationFrame(scroll);
      };
      const move = (ev: PointerEvent) => {
        at = ev;
        if (!on && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 6) return;
        ev.preventDefault();
        if (!on) { on = true; el.classList.add('held'); document.documentElement.classList.add('is-dragging'); frame = requestAnimationFrame(scroll); }
        place();
      };
      const end = (ev: Event) => {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', end);
        removeEventListener('pointercancel', end);
        cancelAnimationFrame(frame);
        if (!on) return;
        el.classList.remove('held');
        document.documentElement.classList.remove('is-dragging');
        swallowClick();
        letGo(ev.type === 'pointerup');
      };
      addEventListener('pointermove', move, { passive: false });
      addEventListener('pointerup', end);
      addEventListener('pointercancel', end);
    };
    const key = (e: KeyboardEvent) => {
      const way = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as Record<string, Way>)[e.key];
      const id = (e.target as HTMLElement).closest<HTMLElement>('[data-card]')?.dataset.card;
      if (!e.altKey || !way || !id) return;
      e.preventDefault();
      api.move(id, way);
    };
    const noNative = (e: Event) => e.preventDefault();
    root.addEventListener('pointerdown', down);
    root.addEventListener('keydown', key);
    root.addEventListener('dragstart', noNative);
    dropZone.current = {
      el: root,
      over: (card, x, y) => { if (!cardInfo(card)) return; const r = root.getBoundingClientRect(); hold(card, x - r.left - 40, y - r.top - 20, true); },
      end: (card, drop) => {
        const info = cardInfo(card);
        if (drop && !info) toast('Home is the page you are on');
        letGo(drop && !!info, card);
        if (drop && info) toast(`${info.title} is on your home page`);
      },
    };
    return () => {
      clearTimeout(settle);
      cancelAnimationFrame(now.current.frame);
      sizes.disconnect();
      kids.disconnect();
      root.removeEventListener('pointerdown', down);
      root.removeEventListener('keydown', key);
      root.removeEventListener('dragstart', noNative);
      dropZone.current = null;
    };
  }, []);

  void setting('homeCards');
  void setting('homeScale');
  return (
    <div class={`home-grid ${arranging.value ? 'arranging' : ''}`} ref={grid}>
      {list.map(s => { const info = cardInfo(s.id)!; return <Slot key={s.id} info={info} spot={s} api={api} />; })}
      <div class="drop-ghost" ref={ghost} key="ghost" hidden />
    </div>
  );
};
