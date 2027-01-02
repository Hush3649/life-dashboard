/** The home page's cards: packed with no gaps, moved by dragging, and added by dropping a tab from the sidebar. */
import { useSignalEffect } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { dropZone, swallowClick } from '../../core/drag';
import { Icon } from '../../core/icons';
import { go } from '../../core/nav';
import { usePicture } from '../../core/pictures';
import { currentLayout, setting, type HomeSpot } from '../../core/settings';
import { groupName } from '../../core/registry';
import { revision } from '../../core/store';
import { InCard, InView, openMenu, renameNamed, toast, type MenuItem } from '../../core/ui';
import { pictureItems } from '../../shell/Pictures';
import { arranging, cardInfo, cardsIn, changeCard, choosingCards, drawCard, emptyCards, homeShape, isChanged, moveTo, partOf, removeCard, resetCard, savePart, sizeOf, sizing, spots, viewOf, type CardInfo } from './cards';
import { homeTabs } from './tabs';
import { canDesk, deskFor, deskItems, putOnDesk } from '../../orb/desk';
import { SizeBox } from './Sizes';
import { arrange, columnsFor, GAP, heightOf, nearest, nudge, scaleOf, spotsFrom, stepsOf, widen, widths, type Box, type Way } from './layout';

const WAYS: [Way, string][] = [['up', 'Up'], ['down', 'Down'], ['left', 'Left'], ['right', 'Right'], ['top', 'To the top']];
interface Api { move: (id: string, way: Way) => void; can: (id: string, way: Way) => boolean; cols: () => number; width: (id: string) => number; resize: (id: string, size: number) => void }
const big = () => innerWidth > 720;

const Slot = ({ info, spot, api }: { info: CardInfo; spot: HomeSpot; api: Api }) => {
  const key = `home:${info.id}`, url = usePicture(key, info.photo);
  const menu = (e: MouseEvent) => {
    if ((e.target as Element).closest('a[href], input, textarea, select, iframe, dialog, [contenteditable]') || String(getSelection())) return;
    const slot = e.currentTarget as Element, cols = api.cols(), size = api.width(info.id), view = viewOf(spot, info), moves: MenuItem[] = WAYS.filter(([w]) => api.can(info.id, w)).map(([w, label]) => ({ label, run: () => api.move(info.id, w) }));
    openMenu(e, [
      ...(info.page ? [{ label: `Open ${info.remove ? 'its page' : info.title}`, icon: 'arrow-up-right', run: () => go(info.page!) }] : []),
      ...pictureItems(key, info.photo).map((m, i) => ({ ...m, line: !i && !!info.page })),
      ...(slot.querySelector('[data-card-name]') ? [renameNamed(`card:${info.id}`, info.first ?? info.title, { title: 'Rename this card', line: true })] : []),
      { label: 'View', icon: 'eye', line: true, children: info.views.map(v => ({ label: v.label, off: v.id === view, run: () => changeCard(info.id, { view: v.id || undefined }) })) },
      ...(cols > 1 ? [{ label: 'Width', icon: 'maximize', children: widths(cols).map(w => ({ label: w.label, off: size === w.size, run: () => api.resize(info.id, w.size) })) }] : []),
      ...(big() ? [{ label: 'Size', icon: 'gear', run: () => { sizing.value = info.id; } }] : []),
      ...(isChanged(spot) ? [{ label: 'Reset its size and view', icon: 'refresh-cw', run: () => resetCard(info.id) }] : []),
      ...(moves.length ? [{ label: 'Move', icon: 'grip', children: moves }] : []),
      ...(homeShape() === 'tabs' ? [{ label: 'Move to tab', icon: 'layout-grid', children: homeTabs().map(t => ({ label: t.name, off: partOf(spot) === t.id, run: () => moveTo([info.id], t.id) })) }] : []),
      ...(homeShape() === 'parts' ? [{ label: 'Section', icon: 'inbox', children: currentLayout().filter(g => g.id !== 'system').map(g => ({ label: groupName(g.id), off: partOf(spot) === g.id, run: () => changeCard(info.id, { part: g.id, at: undefined }) })) }] : []),
      ...deskItems(info.id).map(m => ({ ...m, line: true })),
      { label: 'Arrange cards', icon: 'layout-grid', line: true, run: () => { arranging.value = true; } },
      { label: 'Add cards', icon: 'plus', run: () => { choosingCards.value = true; } },
      { label: 'Remove from Home', icon: 'minus', danger: true, line: true, run: () => removeCard(info.id) },
    ], info.title);
  };
  return (
    <div class="slot" data-card={info.id} style={{ '--photo': url ? `url("${url}")` : 'none', ...(spot.scale && { '--card-scale': spot.scale }) }} onContextMenu={menu}>
      <InCard.Provider value={info.id}><InView.Provider value={viewOf(spot, info)}>{drawCard(spot, info)}</InView.Provider></InCard.Provider>
      <button type="button" class="slot-corner" data-corner data-no-drag aria-label={`Size of ${info.title}. Arrow keys change it.`} title="Drag to resize. Double-click for its first size." onDblClick={() => changeCard(info.id, { size: undefined, tall: undefined, scale: undefined })} />
      {arranging.value && <div class="slot-tools" role="toolbar" aria-label={info.title}>
        <button type="button" class="icon-btn" data-grip aria-label={`Move ${info.title}`} title="Drag to move, or Alt and the arrow keys"><Icon of="grip" size={18} /></button>
        <button type="button" class="icon-btn wide-only" data-no-drag aria-label={`Size and view of ${info.title}`} title="Size and view" onClick={() => { sizing.value = info.id; }}><Icon of="maximize" size={18} /></button>
        <button type="button" class="icon-btn" data-no-drag aria-label={`Picture on ${info.title}`} title="Picture" onClick={e => openMenu(e, pictureItems(key, info.photo).map(m => ({ ...m, line: false })), info.title)}><Icon of="image" size={18} /></button>
        <button type="button" class="icon-btn" data-no-drag aria-label={`Remove ${info.title} from Home`} title="Remove from Home" onClick={() => removeCard(info.id)}><Icon of="close" size={18} /></button>
      </div>}
    </div>
  );
};

/** What is in the air: where it is held, and which card's place it would take. */
interface Held { id: string; x: number; y: number; order: Box[]; fresh: boolean }

/** Every grid on the page by its section, so that a tab dropped from the sidebar goes to the right one. */
type Zone = NonNullable<typeof dropZone.current>;
const zones = new Map<string, Zone>();
const zoneFor = (card: string) => zones.get(partOf(spots().find(s => s.id === card) ?? { id: card })) ?? [...zones.values()][0];
const shared = (): Zone | null => (zones.size ? { el: [...zones.values()][0].el, over: (c, x, y) => zoneFor(c)?.over(c, x, y), end: (c, d) => zoneFor(c)?.end(c, d) } : null);

/** `part` is the section whose cards these are. Without it they all are. */
export const Grid = ({ part = '' }: { part?: string }) => {
  const list = part ? cardsIn(part) : spots();
  const grid = useRef<HTMLDivElement>(null), ghost = useRef<HTMLDivElement>(null);
  const now = useRef({ list, boxes: [] as Box[], cols: 1, /** Steps in a column, and steps across the page. */ per: 1, steps: 1, step: 0, sizing: null as { id: string; size: number; tall: number | null } | null, held: null as Held | null, auto: new Map<string, number>(), key: '', frame: 0 });
  now.current.list = list;

  /** Puts every card in its place. While one is held, the others make room for it. */
  const draw = () => {
    const s = now.current, root = grid.current!;
    const places = arrange(s.held?.order ?? s.boxes, s.steps, GAP, s.per), wide = (n: number) => n * s.step - GAP;
    for (const p of places) {
      const el = root.querySelector<HTMLElement>(`:scope > [data-card="${CSS.escape(p.id)}"]`);
      const mine = s.held?.id === p.id;
      if (mine) Object.assign(ghost.current!.style, { translate: `${p.col * s.step}px ${p.top}px`, width: `${wide(p.size)}px`, height: `${p.h}px` });
      if (!el) continue;
      const box = s.boxes.find(b => b.id === p.id);
      el.style.width = `${wide(p.size)}px`;
      el.style.height = box && (p.h > box.h || el.classList.contains('tall')) ? `${p.h}px` : '';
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
    s.cols = columnsFor(width, big() ? scaleOf(setting('homeScale')) : 1);
    s.per = s.cols > 1 ? 2 : 1;
    s.steps = s.cols * s.per;
    s.step = (width + GAP) / s.steps;
    // Cards nobody has placed stay in the column they first landed in, so ticking something off never reshuffles the page.
    const key = s.cols + JSON.stringify(s.list);
    if (key !== s.key) { s.key = key; s.auto.clear(); }
    const els = [...root.querySelectorAll<HTMLElement>(':scope > [data-card]')];
    const spotOf = (id: string) => s.list.find(x => x.id === id)!;
    const steps = (id: string) => (s.sizing?.id === id ? s.sizing.size : stepsOf(sizeOf(spotOf(id)), s.cols, s.per));
    const tall = (id: string) => (!big() || spotOf(id).view === 'title' ? null : s.sizing?.id === id ? s.sizing.tall : spotOf(id).tall ?? null);
    for (const el of els) { const id = el.dataset.card!, h = tall(id); el.classList.toggle('tall', !!h); el.classList.toggle('slim', s.per > 1 && steps(id) === 1); el.style.height = h ? `${h}px` : ''; el.style.width = `${steps(id) * s.step - GAP}px`; }
    const all = els.map(el => ({ id: el.dataset.card!, h: el.querySelector(':scope > .card') ? el.offsetHeight : 0 }));
    s.boxes = all.filter(b => b.h > 0).map(b => { const at = spotOf(b.id).at?.[s.cols]; return { ...b, size: steps(b.id), col: at !== undefined ? Math.round(at * s.per) : s.auto.get(b.id) }; });
    if (s.sizing) s.boxes = widen(s.boxes, s.sizing.id, s.sizing.size, s.steps, s.per);
    for (const p of arrange(s.boxes, s.steps, GAP, s.per)) s.auto.set(p.id, p.col);
    const empty = all.filter(b => !b.h).map(b => b.id);
    const were = emptyCards.peek(), next = [...were.filter(id => !s.list.some(x => x.id === id)), ...empty];
    if (next.length !== were.length || next.some(id => !were.includes(id))) emptyCards.value = next;
    draw();
  };
  const soon = () => { cancelAnimationFrame(now.current.frame); now.current.frame = requestAnimationFrame(measure); };

  const save = (order: Box[], mine?: string) => savePart(spotsFrom(order, now.current.steps, now.current.list, now.current.per), mine);
  /** A new width, and a height if one is given, with every other card left in its column. */
  const resize = (id: string, steps: number, tall?: number | null) => {
    const s = now.current;
    savePart(spotsFrom(widen(s.boxes, id, steps, s.steps, s.per), s.steps, s.list, s.per)
      .map(x => (x.id !== id ? x : JSON.parse(JSON.stringify({ ...x, size: steps / s.per, ...(tall !== undefined && { tall: tall ?? undefined }) })))));
  };
  const fixed = () => { const s = now.current, at = arrange(s.boxes, s.steps, GAP, s.per); return s.boxes.map(b => ({ ...b, col: at.find(p => p.id === b.id)!.col })); };
  const hold = (id: string, x: number, y: number, fresh: boolean) => {
    const s = now.current, all = fixed(), card = all.find(b => b.id === id) ?? { id, size: stepsOf(cardInfo(id)?.size ?? 1, s.cols, s.per), h: 180 };
    s.held = { id, x, y, fresh, order: nearest(all.filter(b => b.id !== id), card, s.steps, s.step, x, y, s.per) };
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
    width: id => (now.current.boxes.find(b => b.id === id)?.size ?? now.current.per) / now.current.per,
    resize: (id, size) => resize(id, stepsOf(size, now.current.cols, now.current.per)),
    can: (id, way) => !!nudge(now.current.boxes, id, way, now.current.steps, now.current.per),
    move: (id, way) => { const next = nudge(now.current.boxes, id, way, now.current.steps, now.current.per); if (next) save(next); },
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

    /** Dragging a card's corner: the width goes in half columns, the height is free, and near its own height it lets go of one. */
    const corner = (e: PointerEvent, el: HTMLElement) => {
      e.preventDefault();
      const id = el.dataset.card!, s = now.current, box = el.getBoundingClientRect(), left = (s.boxes.find(b => b.id === id)?.col ?? arrange(s.boxes, s.steps, GAP, s.per).find(p => p.id === id)!.col) * s.step;
      const was = s.list.find(x => x.id === id)?.tall ?? null;
      let on = false;
      const move = (ev: PointerEvent) => {
        if (!ev.buttons) return end(ev);
        const dx = ev.clientX - e.clientX, dy = ev.clientY - e.clientY;
        if (!on && Math.hypot(dx, dy) < 4) return;
        on = true;
        el.classList.add('sizing');
        document.documentElement.classList.add('is-dragging');
        const size = Math.max(1, Math.min(s.steps - Math.round(left / s.step), Math.round((box.width + dx + GAP) / s.step)));
        s.sizing = { id, size, tall: null };
        measure();
        const own = s.boxes.find(b => b.id === id)!.h, to = Math.round(box.height + dy);
        if (was === null ? Math.abs(dy) > 10 && Math.abs(to - own) > 14 : Math.abs(to - own) > 14) { s.sizing.tall = Math.max(64, to); measure(); }
      };
      const end = (ev: Event) => {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', end);
        removeEventListener('pointercancel', end);
        if (!on) return;
        const made = s.sizing;
        s.sizing = null;
        el.classList.remove('sizing');
        document.documentElement.classList.remove('is-dragging');
        swallowClick();
        if (made && ev.type !== 'pointercancel') resize(id, made.size, made.tall);
        else soon();
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', end);
      addEventListener('pointercancel', end);
    };
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement, el = t.closest<HTMLElement>('[data-card]');
      if (!el || e.button !== 0 || t.closest('dialog')) return;
      if (t.closest('[data-corner]')) return corner(e, el);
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
        // The button was let go where the page could not see it, such as over a video.
        if (ev.pointerType === 'mouse' && !ev.buttons) return end(ev);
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
        // Let go outside the window, over the desktop: it stays where it was here, and stands there as well.
        const out = ev.type === 'pointerup' && canDesk() && big() && (at.clientX < 0 || at.clientY < 0 || at.clientX >= innerWidth || at.clientY >= innerHeight), to = out ? deskFor(id)[0] : undefined;
        letGo(ev.type !== 'pointercancel' && !to);
        if (to) putOnDesk(to, [Math.round(at.screenX - 40), Math.round(at.screenY - 20)]);
      };
      addEventListener('pointermove', move, { passive: false });
      addEventListener('pointerup', end);
      addEventListener('pointercancel', end);
    };
    const key = (e: KeyboardEvent) => {
      const way = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as Record<string, Way>)[e.key];
      const id = (e.target as HTMLElement).closest<HTMLElement>('[data-card]')?.dataset.card;
      if (way && id && (e.target as HTMLElement).matches('[data-corner]') && !e.altKey) {
        e.preventDefault();
        const s = now.current, box = s.boxes.find(b => b.id === id)!, by = way === 'left' ? -1 : way === 'right' ? 1 : 0;
        return resize(id, Math.max(1, Math.min(s.steps, box.size + by)), by ? undefined : Math.max(64, box.h + (way === 'down' ? 24 : -24)));
      }
      if (!e.altKey || !way || !id) return;
      e.preventDefault();
      api.move(id, way);
    };
    const noNative = (e: Event) => e.preventDefault();
    root.addEventListener('pointerdown', down);
    root.addEventListener('keydown', key);
    root.addEventListener('dragstart', noNative);
    zones.set(part, {
      el: root,
      over: (card, x, y) => { if (!cardInfo(card)) return; const r = root.getBoundingClientRect(); hold(card, x - r.left - 40, y - r.top - 20, true); },
      end: (card, drop) => {
        const info = cardInfo(card);
        if (drop && !info) toast('Home is the page you are on');
        letGo(drop && !!info, card);
        if (drop && info) toast(`${info.title} is on your home page`);
      },
    });
    dropZone.current = shared();
    return () => {
      clearTimeout(settle);
      cancelAnimationFrame(now.current.frame);
      sizes.disconnect();
      kids.disconnect();
      root.removeEventListener('pointerdown', down);
      root.removeEventListener('keydown', key);
      root.removeEventListener('dragstart', noNative);
      zones.delete(part);
      dropZone.current = shared();
    };
  }, []);

  void setting('homeCards');
  void setting('homeScale');
  return (
    <div class={`home-grid ${arranging.value ? 'arranging' : ''}`} ref={grid}>
      {list.map(s => { const info = cardInfo(s.id)!; return <Slot key={s.id} info={info} spot={s} api={api} />; })}
      <div class="drop-ghost" ref={ghost} key="ghost" hidden />
      {sizing.value && list.some(s => s.id === sizing.value) && <SizeBox key={`size:${sizing.value}`} id={sizing.value} cols={now.current.cols} width={api.width(sizing.value)} resize={size => api.resize(sizing.peek()!, size)} tallNow={() => now.current.boxes.find(b => b.id === sizing.peek())?.h ?? 200} />}
    </div>
  );
};
