/** Home one tab at a time: the row of names, the cards, and a way to keep each tab to one screen. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Icon } from '../../core/icons';
import { setSetting, setting, type HomeTab } from '../../core/settings';
import { revision } from '../../core/store';
import { openMenu, renameBox, type MenuItem } from '../../core/ui';
import { addTab, arranging, cardInfo, cardsIn, choosingCards, emptyCards, moveTabBy, moveTo, removeTab, renameTab } from './cards';
import { Grid } from './Grid';
import { homeTabs, openTab, tabNow } from './tabs';

const askNew = (cards: string[] = []) => renameBox({ title: 'Name the new tab', value: '', save: name => addTab(name, cards) });
const tabItems = (t: HomeTab): MenuItem[] => {
  const all = homeTabs(), i = all.findIndex(x => x.id === t.id);
  return [
    { label: `Rename ${t.name}`, icon: 'pencil', run: () => renameBox({ title: 'Rename this tab', value: t.name, save: name => renameTab(t.id, name) }) },
    ...(i > 0 ? [{ label: 'Move it left', icon: 'left', run: () => moveTabBy(t.id, -1) }] : []),
    ...(i < all.length - 1 ? [{ label: 'Move it right', icon: 'right', run: () => moveTabBy(t.id, 1) }] : []),
    ...(all.length > 1 ? [{ label: `Remove ${t.name}`, icon: 'minus', run: () => removeTab(t.id) }] : []),
  ];
};
/** Everything there is to change about Home, behind one button. */
const customise = (e: MouseEvent) => openMenu(e, [
  { label: 'Choose cards', icon: 'check', run: () => { choosingCards.value = true; } },
  { label: 'Arrange cards', icon: 'layout-grid', run: () => { arranging.value = true; } },
  { label: 'Add a tab', icon: 'plus', line: true, run: () => askNew() },
  ...tabItems(homeTabs().find(t => t.id === tabNow())!),
], 'Customise Home');

export const TabRow = ({ children }: { children?: ComponentChildren }) => {
  const all = homeTabs(), now = tabNow(), row = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = row.current?.querySelector<HTMLElement>('[aria-selected=true]'), box = row.current; if (el && box) box.scrollLeft = el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2; }, [now]);
  const key = (e: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key], to = by && all[all.findIndex(t => t.id === now) + by];
    if (!to) return;
    e.preventDefault(); openTab(to.id);
    requestAnimationFrame(() => row.current?.querySelector<HTMLElement>('[aria-selected=true]')?.focus());
  };
  return (
    <div class="home-tabs-row">
      <div class="home-tabs" ref={row}>
        <div role="tablist" aria-label="Home tabs" onKeyDown={key}>{all.map(t => <button type="button" role="tab" key={t.id} data-tab={t.id} aria-selected={t.id === now} tabIndex={t.id === now ? 0 : -1} onClick={() => openTab(t.id)} onContextMenu={e => openMenu(e, tabItems(t), t.name)}>{t.name}</button>)}</div>
        <button type="button" class="tab-add" aria-label="Add a tab" title="Add a tab" onClick={() => askNew()}><Icon of="plus" size={16} /></button>
      </div>
      {children}
      {arranging.value ? <button type="button" class="btn primary" onClick={() => { arranging.value = false; }}><Icon of="check" size={16} />Done</button>
        : <button type="button" class="btn quiet home-custom" aria-label="Customise Home" title="Customise Home" onClick={customise}><Icon of="layout-grid" size={16} /><span>Customise</span></button>}
    </div>
  );
};

/** What sticks out below the screen on a computer, and an offer to move it. A tab can be left long. */
const Below = ({ tab }: { tab: string }) => {
  const box = useRef<HTMLDivElement>(null), [low, setLow] = useState<string[]>([]);
  void revision.value; void setting('homeCards'); void emptyCards.value;
  useEffect(() => {
    const body = box.current!.parentElement!, main = body.closest<HTMLElement>('[data-scroll]')!;
    let wait = 0;
    const look = () => {
      const m = main.getBoundingClientRect(), end = m.bottom + main.scrollTop;
      // A little over the edge is not worth a word: a card counts once a good part of it is out of sight.
      const next = innerWidth <= 720 ? [] : [...body.querySelectorAll<HTMLElement>('.home-grid > [data-card]')].filter(el => el.offsetHeight > 20).filter(el => { const r = el.getBoundingClientRect(); return r.bottom + main.scrollTop - end > Math.min(90, r.height / 2); }).map(el => el.dataset.card!);
      setLow(was => (was.join() === next.join() ? was : next));
    };
    const soon = () => { clearTimeout(wait); wait = window.setTimeout(look, 400); }, o = new ResizeObserver(soon);
    o.observe(body); o.observe(main); soon();
    return () => { clearTimeout(wait); o.disconnect(); };
  }, [tab]);
  const others = homeTabs().filter(t => t.id !== tab), long = setting('homeLong');
  const choose = (e: MouseEvent) => openMenu(e, low.map(id => ({ label: cardInfo(id)?.title ?? '', children: [...others.map(t => ({ label: t.name, run: () => moveTo([id], t.id) })), { label: 'A new tab', icon: 'plus', run: () => askNew([id]) }] })), 'Move a card');
  return <div ref={box} class="home-below">{low.length > 0 && !long.includes(tab) && !arranging.value && <p>
    <span>{low.length === 1 ? `${cardInfo(low[0])?.title} does not fit on this screen.` : `${low.length} cards do not fit on this screen.`}</span>
    <button type="button" class="btn" onClick={choose}>Move a card</button>
    {low.length > 1 && <button type="button" class="btn" onClick={() => askNew(low)}>Put all {low.length} on a new tab</button>}
    <button type="button" class="link" onClick={() => setSetting('homeLong', [...long, tab])}>Leave it long</button>
  </p>}</div>;
};

const sideways = (from: Element, until: Element) => {
  for (let el: Element | null = from; el && el !== until; el = el.parentElement) if (el.matches('input, textarea, select, iframe, [data-grip], [data-corner]') || (el.scrollWidth > el.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(el).overflowX))) return true;
  return false;
};
/** The cards of the tab that is open. A finger drawn sideways across them goes to the next one. */
export const TabBody = () => {
  const now = tabNow(), ref = useRef<HTMLDivElement>(null), from = useRef<{ x: number; y: number; at: number } | null>(null), was = useRef(now);
  const all = homeTabs(), at = all.findIndex(t => t.id === now), before = all.findIndex(t => t.id === was.current);
  const way = before === at ? '' : at > before ? 'from-right' : 'from-left';
  useEffect(() => { was.current = now; }, [now]);
  const start = (e: TouchEvent) => { const t = e.touches[0]; from.current = e.touches.length > 1 || arranging.peek() || sideways(e.target as Element, ref.current!) ? null : { x: t.clientX, y: t.clientY, at: e.timeStamp }; };
  const end = (e: TouchEvent) => {
    const f = from.current, t = e.changedTouches[0]; from.current = null;
    if (!f) return;
    const dx = t.clientX - f.x, dy = t.clientY - f.y, to = all[at + (dx < 0 ? 1 : -1)];
    if (to && Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy) && e.timeStamp - f.at < 700) openTab(to.id);
  };
  return (
    <div class="home-tab" role="tabpanel" aria-label={all[at].name} ref={ref} onTouchStart={start} onTouchEnd={end}>
      <div key={now} class={way}><Grid part={now} />
        {!cardsIn(now).length && <p class="home-none">No cards here yet. <button type="button" class="link" onClick={() => { choosingCards.value = true; }}>Choose some</button></p>}
      </div>
      <Below tab={now} />
    </div>
  );
};
