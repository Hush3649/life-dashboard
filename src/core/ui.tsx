/** Shared building blocks: dialog, confirm, menu, toast, drag to reorder, and small form parts. */
import { signal } from '@preact/signals';
import { createContext, type ComponentChildren } from 'preact';
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './icons';
import { route } from './nav';
import { arrangingParts, partsHere } from './arranging';
import { photoOf, tintOf } from './looks';
import { usePicture } from './pictures';
import { dragOut } from './drag';
import { getPage } from './registry';
import { named, setName } from './names';
import { readFile } from './files';
import { restore } from './store';
import type { Repeat, Unit } from './dates';

/* ---------- Dialog ---------- */
export const Dialog = ({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ComponentChildren; wide?: boolean }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const press = useRef(false);
  useLayoutEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog
      ref={ref} class={`dialog ${wide ? 'wide' : ''}`} aria-label={title}
      onCancel={e => { e.preventDefault(); onClose(); }}
      onPointerDown={e => { press.current = e.target === ref.current; }}
      onClick={e => { if (press.current && e.target === ref.current) onClose(); }}
    >
      <div class="dialog-body">
        <header><h2>{title}</h2><button type="button" class="icon-btn" aria-label="Close" onClick={onClose}><Icon of="close" /></button></header>
        {children}
      </div>
    </dialog>
  );
};

/* ---------- Confirm ---------- */
interface Ask { title: string; body?: string; yes: string; danger?: boolean; done: (ok: boolean) => void }
const asking = signal<Ask | null>(null);
export const confirmBox = (o: Omit<Ask, 'done'>) => new Promise<boolean>(ok => {
  asking.value = { ...o, done: v => { asking.value = null; ok(v); } };
});

/* ---------- Rename ---------- */
interface Renaming { title: string; value: string; /** The name it came with, offered back. */ first?: string; save: (text: string) => void }
const renaming = signal<Renaming | null>(null);
/** Asks for a new name. `save` gets it trimmed and never empty, and only when it changed. */
export const renameBox = (o: Renaming) => { renaming.value = o; };
/** "Rename" for a menu. `save` keeps the name on the record itself. */
export const renameItem = (value: string, save: (text: string) => void, more: Partial<MenuItem & Renaming> = {}): MenuItem =>
  ({ label: more.label ?? 'Rename', icon: more.icon, line: more.line, run: () => renameBox({ title: more.title ?? 'Rename', value, first: more.first, save }) });
/** "Rename" for something that comes with the app, see names.ts. */
export const renameNamed = (what: string, first: string, more: Partial<MenuItem & Renaming> = {}) => renameItem(named(what) ?? first, t => setName(what, t, first), { icon: 'pencil', first, ...more });
const RenameView = ({ o }: { o: Renaming }) => {
  const [text, setText] = useState(o.value);
  const close = () => { renaming.value = null; };
  const keep = (t: string) => { close(); if (t && t !== o.value) o.save(t); };
  return (
    <Dialog title={o.title} onClose={close}>
      <form onSubmit={e => { e.preventDefault(); keep(text.trim()); }}>
        <Field label="Name"><input autofocus required value={text} ref={el => { if (el && !el.dataset.met) { el.dataset.met = '1'; queueMicrotask(() => el.select()); } }} onInput={e => setText(e.currentTarget.value)} /></Field>
        <footer>{o.first && o.value !== o.first && <button type="button" class="btn" onClick={() => keep(o.first!)}>Back to {o.first}</button>}<button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};
/** Which home page card this is inside, set by the home page. */
export const InCard = createContext('');
export const InView = createContext('');
/** Which view of this home page card was chosen: '' for the usual one, or an id from its `views`. */
export const useCardView = () => useContext(InView);
/** The heading of a home page card, inside its h2, so that renaming the card or its page shows. `also` follows a name that was given, for a heading that says something. */
export const CardName = ({ children, also }: { children: string; also?: string }) => {
  const id = useContext(InCard), mine = id ? named(`card:${id}`) ?? named(id) : undefined;
  return <span data-card-name>{mine ? `${mine}${also ? `, ${also}` : ''}` : children}</span>;
};

/* ---------- Toast ---------- */
interface ToastMsg { text: string; action?: { label: string; run: () => void }; id: number }
const toasts = signal<ToastMsg[]>([]);
let toastId = 0;
export const toast = (text: string, action?: ToastMsg['action']) => {
  const id = ++toastId;
  toasts.value = [...toasts.value.slice(-1), { text, action, id }];
  setTimeout(() => { toasts.value = toasts.value.filter(t => t.id !== id); }, action ? 8000 : 4000);
};
/** Use after remove(): says what went and offers it back. */
export const toastDeleted = (name: string, ...ids: string[]) =>
  toast(`${name} moved to recently deleted`, { label: 'Undo', run: () => restore(...ids) });
/** Runs something that may fail and says so if it does. */
export const attempt = async (work: () => unknown | Promise<unknown>) => {
  try { await work(); return true; } catch (e: any) { toast(e?.message ?? 'That did not work'); return false; }
};

/* ---------- Menu (right click, long press, or a button) ---------- */
export interface MenuItem { label: string; run?: () => void; children?: MenuItem[]; danger?: boolean; off?: boolean; /** A name from icons.tsx. */ icon?: string; /** A divider above it. */ line?: boolean }
const extras: ((recordId: string) => MenuItem[])[] = [];
/** Adds choices to the right-click menu of any row, on any page, that sits inside id="rec-<record id>" or data-rec="<record id>". Call it once. */
export const menuExtras = (more: (recordId: string) => MenuItem[]) => { extras.push(more); };
export const extrasFor = (el: Element | null): MenuItem[] => {
  const row = el?.closest<HTMLElement>('[data-rec], [id^="rec-"]');
  const id = row && (row.dataset.rec ?? row.id.slice(4));
  return id ? extras.flatMap(f => f(id)).map((m, i) => (i ? m : { ...m, line: true })) : [];
};
const menu = signal<{ x: number; y: number; items: MenuItem[]; title?: string; back: Element | null } | null>(null);
export const openMenu = (e: MouseEvent, items: MenuItem[], title?: string) => {
  e.preventDefault();
  e.stopPropagation();
  const from = (e.currentTarget instanceof Element ? e.currentTarget : e.target) as Element;
  const box = from.getBoundingClientRect();
  const byKey = e.clientX === 0 && e.clientY === 0;
  const whole = (e.type === 'contextmenu' && e.currentTarget instanceof Element) || from.getAttribute?.('aria-label')?.startsWith('More for');
  const more = whole ? extrasFor(e.target instanceof Element ? e.target : from) : [];
  // Deleting stays last.
  const end = more.length && items.at(-1)?.danger ? [{ ...items.at(-1)!, line: true }] : [];
  menu.value = { x: byKey ? box.left + 16 : e.clientX, y: byKey ? box.bottom : e.clientY, items: [...(end.length ? items.slice(0, -1) : items), ...more, ...end], title, back: document.activeElement };
};
const closeMenu = () => {
  const back = menu.peek()?.back;
  document.querySelector<HTMLDialogElement>('dialog.menu-back')?.close();
  menu.value = null;
  if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
};
const MenuView = () => {
  const m = menu.value;
  const ref = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!m || !el) return;
    // A dialog of its own, so that it also opens over other dialogs.
    if (!layer.current!.open) layer.current!.showModal();
    if (innerWidth > 720) {
      el.style.left = `${Math.max(8, Math.min(m.x, innerWidth - el.offsetWidth - 8))}px`;
      el.style.top = `${Math.max(8, Math.min(m.y, innerHeight - el.offsetHeight - 8))}px`;
    }
    el.querySelector('button')?.focus();
  }, [m]);
  if (!m) return null;
  const onKeyDown = (e: KeyboardEvent) => {
    const all = [...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')];
    const i = all.indexOf(document.activeElement as HTMLElement);
    const go = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all.length - 1 }[e.key];
    if (go !== undefined) { e.preventDefault(); all.at(go % all.length)?.focus(); }
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); closeMenu(); }
  };
  return (
    <dialog class="menu-back" ref={layer} aria-label={m.title ?? 'Menu'} onCancel={e => { e.preventDefault(); closeMenu(); }} onPointerDown={e => { if (e.target === e.currentTarget) closeMenu(); }} onContextMenu={e => { e.preventDefault(); closeMenu(); }}>
      <div class="menu" role="menu" ref={ref} onKeyDown={onKeyDown}>
        {m.title && <p class="menu-title">{m.title}</p>}
        {m.items.map(i => (
          <button
            type="button" role="menuitem" class={`${i.danger ? 'danger' : ''} ${i.line ? 'ruled' : ''}`} disabled={i.off} key={i.label}
            onClick={() => {
              if (i.children) { menu.value = { ...m, items: i.children, title: i.label }; return; }
              closeMenu();
              i.run?.();
            }}
          >{i.icon && <Icon of={i.icon} size={16} />}<span>{i.label}</span>{i.children && <Icon of="right" size={12} />}</button>
        ))}
      </div>
    </dialog>
  );
};

/** Put once at the root of the app. */
export const Overlays = () => {
  const a = asking.value;
  return (
    <>
      <MenuView />
      {renaming.value && <RenameView o={renaming.value} />}
      {a && (
        <Dialog title={a.title} onClose={() => a.done(false)}>
          {a.body && <p>{a.body}</p>}
          <footer>
            <button type="button" class="btn" autofocus onClick={() => a.done(false)}>Cancel</button>
            <button type="button" class={`btn ${a.danger ? 'danger' : 'primary'}`} onClick={() => a.done(true)}>{a.yes}</button>
          </footer>
        </Dialog>
      )}
      <div class="toasts" role="status">
        {toasts.value.map(t => (
          <div class="toast" key={t.id}>
            <span>{t.text}</span>
            {t.action && <button type="button" onClick={() => { t.action!.run(); toasts.value = toasts.value.filter(x => x.id !== t.id); }}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </>
  );
};

/* ---------- Drag to reorder ---------- */
/**
 * Put the returned ref on a wrapper. Inside it, mark each list with data-sort-list="<list id>" and each
 * item with data-sort-id="<id>". A touch drag needs a [data-grip] element; a mouse can drag anywhere on the item.
 * Alt + arrow keys move the focused item. `index` is counted without the moved item.
 */
export const useSortable = (onDrop: (id: string, list: string, index: number) => void, axis: 'y' | 'x' = 'y') => {
  const ref = useRef<any>(null);
  const cb = useRef(onDrop);
  cb.current = onDrop;
  useEffect(() => {
    const root = ref.current as HTMLElement | null;
    if (!root) return;
    const itemsIn = (list: Element, skip?: Element) => [...list.querySelectorAll<HTMLElement>('[data-sort-id]')].filter(x => x !== skip && x.closest('[data-sort-list]') === list);
    const mid = (r: DOMRect) => (axis === 'y' ? r.top + r.height / 2 : r.left + r.width / 2);
    const down = (e: PointerEvent) => {
      const el = e.target as HTMLElement;
      const item = el.closest<HTMLElement>('[data-sort-id]');
      if (!item || e.button !== 0) return;
      if (!el.closest('[data-grip]') && (e.pointerType !== 'mouse' || el.closest('input,textarea,select,[data-no-drag]'))) return;
      const x0 = e.clientX, y0 = e.clientY;
      let line: HTMLElement | null = null;
      let drop: { list: string; index: number } | null = null;
      let y = y0, raf = 0;
      const scroller = item.closest<HTMLElement>('[data-scroll]');
      const scroll = () => {
        if (scroller) {
          const b = scroller.getBoundingClientRect();
          if (y < b.top + 48) scroller.scrollTop -= 8;
          else if (y > b.bottom - 48) scroller.scrollTop += 8;
        }
        raf = requestAnimationFrame(scroll);
      };
      const move = (ev: PointerEvent) => {
        if (!line) {
          if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
          line = document.createElement('div');
          line.className = `drop-line ${axis}`;
          document.body.append(line);
          item.classList.add('dragging');
          document.documentElement.classList.add('is-dragging');
          if (axis === 'y') raf = requestAnimationFrame(scroll);
        }
        ev.preventDefault();
        line.hidden = !!dragOut.peek();
        y = ev.clientY;
        // On a page that is shown smaller, one of its pixels is not one of the screen's.
        const k = (item as { currentCSSZoom?: number }).currentCSSZoom ?? 1, dx = (ev.clientX - x0) / k, dy = (ev.clientY - y0) / k;
        item.style.transform = axis === 'y' ? `translateY(${dy}px)` : `translate(${dx}px, ${dy}px)`;
        const lists = [...root.querySelectorAll<HTMLElement>('[data-sort-list]')].concat(root.matches('[data-sort-list]') ? [root] : []);
        const dist = (l: HTMLElement) => { const b = l.getBoundingClientRect(); return Math.max(b.top - ev.clientY, ev.clientY - b.bottom, 0); };
        const list = lists.sort((a, b) => dist(a) - dist(b))[0];
        const rest = itemsIn(list, item);
        const at = axis === 'y' ? ev.clientY : ev.clientX;
        let index = rest.findIndex(r => at < mid(r.getBoundingClientRect()));
        if (index < 0) index = rest.length;
        drop = { list: list.dataset.sortList!, index };
        const b = list.getBoundingClientRect();
        const edge = rest[index]?.getBoundingClientRect() ?? null;
        const last = rest.at(-1)?.getBoundingClientRect();
        const pos = axis === 'y' ? (edge?.top ?? last?.bottom ?? b.top) : (edge?.left ?? last?.right ?? b.left);
        Object.assign(line.style, axis === 'y'
          ? { left: `${b.left}px`, width: `${b.width}px`, top: `${pos - 1}px` }
          : { top: `${b.top}px`, height: `${b.height}px`, left: `${pos - 1}px` });
      };
      const end = (ev: Event) => {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', end);
        removeEventListener('pointercancel', end);
        cancelAnimationFrame(raf);
        if (!line) return;
        line.remove();
        item.classList.remove('dragging');
        item.style.transform = '';
        document.documentElement.classList.remove('is-dragging');
        const stop = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
        addEventListener('click', stop, { capture: true, once: true });
        setTimeout(() => removeEventListener('click', stop, { capture: true }), 50);
        if (drop && ev.type === 'pointerup' && !dragOut.peek()) cb.current(item.dataset.sortId!, drop.list, drop.index);
      };
      addEventListener('pointermove', move, { passive: false });
      addEventListener('pointerup', end);
      addEventListener('pointercancel', end);
    };
    const key = (e: KeyboardEvent) => {
      const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key];
      const item = (e.target as HTMLElement).closest<HTMLElement>('[data-sort-id]');
      const list = item?.closest<HTMLElement>('[data-sort-list]');
      if (!e.altKey || !step || !item || !list) return;
      e.preventDefault();
      const id = item.dataset.sortId!;
      const index = itemsIn(list).indexOf(item) + step;
      if (index < 0 || index > itemsIn(list, item).length) return;
      cb.current(id, list.dataset.sortList!, index);
      requestAnimationFrame(() => {
        const again = root.querySelector<HTMLElement>(`[data-sort-id="${CSS.escape(id)}"]`);
        (again?.matches('button,a,[tabindex]') ? again : again?.querySelector<HTMLElement>('button,a,[tabindex]'))?.focus();
      });
    };
    const noNative = (e: Event) => e.preventDefault();
    root.addEventListener('pointerdown', down);
    root.addEventListener('keydown', key);
    root.addEventListener('dragstart', noNative);
    return () => {
      root.removeEventListener('pointerdown', down);
      root.removeEventListener('keydown', key);
      root.removeEventListener('dragstart', noNative);
    };
  }, []);
  return ref;
};

/* ---------- Form parts ---------- */
export const Field = ({ label, children, hint }: { label: string; children: ComponentChildren; hint?: string }) => (
  <label class="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
);
export const Toggle = ({ label, on, set, hint }: { label: string; on: boolean; set: (v: boolean) => void; hint?: string }) => (
  <label class="toggle"><span>{label}{hint && <small>{hint}</small>}</span><input type="checkbox" role="switch" checked={on} onChange={e => set(e.currentTarget.checked)} /></label>
);
export const Segmented = <T extends string>({ label, value, options, set }: { label: string; value: T; options: { value: T; label: string }[]; set: (v: T) => void }) => (
  <div class="segmented" role="group" aria-label={label}>
    {options.map(o => <button type="button" key={o.value} aria-pressed={o.value === value} onClick={() => set(o.value)}>{o.label}</button>)}
  </div>
);
export const RepeatField = ({ value, set }: { value: Repeat | null | undefined; set: (r: Repeat | null) => void }) => (
  <div class="row">
    <Field label="Repeats">
      <select value={value ? value.unit : ''} onChange={e => { const u = e.currentTarget.value as Unit | ''; set(u ? { every: value?.every ?? 1, unit: u, until: value?.until ?? null } : null); }}>
        <option value="">Never</option><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option><option value="year">Yearly</option>
      </select>
    </Field>
    {value && <Field label={`Every how many ${value.unit}s`}><input type="number" min={1} max={99} value={value.every} onInput={e => set({ ...value, every: Math.max(1, Math.min(99, Math.floor(+e.currentTarget.value) || 1)) })} /></Field>}
    {value && <Field label="Until (optional)"><input type="date" value={value.until ?? ''} onInput={e => set({ ...value, until: e.currentTarget.value || null })} /></Field>}
  </div>
);
/** The visible way to change a row. Tapping the row itself does the same as Edit. */
export const RowTools = ({ name, edit, remove }: { name: string; edit: () => void; remove: () => void }) => (
  <span class="row-tools"><button type="button" class="link" aria-label={`Edit ${name}`} onClick={edit}>Edit</button>
    <button type="button" class="icon-btn" aria-label={`More for ${name}`} onClick={e => openMenu(e, [{ label: 'Edit', run: edit }, { label: 'Delete', danger: true, run: remove }], name)}><Icon of="dots" size={16} /></button></span>
);
export const Empty = ({ title, children }: { title: string; children?: ComponentChildren }) => <div class="empty"><h3>{title}</h3>{children}</div>;
/**
 * A picture from src/art/photo that fades out behind a card. Put it first inside a `.card`.
 * A right click on the card changes or removes it; `name` is what that choice is kept under.
 */
export const Photo = ({ of, top, name }: { of: string; top?: boolean; name?: string }) => {
  const key = name ?? `${route.value.page}:${of}`, url = usePicture(key, of);
  return <i class={`photo ${top ? 'top' : ''}`} data-pic={key} data-pic-of={of} style={{ '--photo': url ? `url("${url}")` : 'none' }} aria-hidden="true" />;
};
/** A symbol on a soft square of colour: a page's own, or any `tint` such as "var(--blue)". */
export const Tile = ({ icon, page, tint, size = 18 }: { icon: string; page?: string; tint?: string; size?: number }) => <span class="tile" style={{ '--tint': tint ?? tintOf(page ?? '') }}><Icon of={icon} size={size} /></span>;
/** The top of a page, with that page's symbol and photo from core/looks.ts. */
export const PageHead = ({ title, children }: { title: string; children?: ComponentChildren }) => {
  const id = route.value.page, pic = photoOf(id), page = getPage(id);
  return <header class="page-head">{pic && <Photo of={pic} name={`page:${id}`} />}<div>{pic && page && <Tile page={id} icon={page.icon} size={24} />}<h1>{named(`page:${id}`) ?? title}</h1></div><div class="actions">{children}{partsHere.value > 0 && <button type="button" class={`btn head-arrange ${arrangingParts.value ? 'primary' : ''}`} aria-pressed={arrangingParts.value} aria-label="Arrange this page" title="Move, fold or hide its sections" onClick={() => { arrangingParts.value = !arrangingParts.value; }}><Icon of={arrangingParts.value ? 'check' : 'layout-grid'} size={14} /><span>{arrangingParts.value ? 'Done' : 'Arrange'}</span></button>}</div></header>;
};
/** Shows a saved picture by its file id. */
export const FileImage = ({ id, alt, class: cls }: { id: string; alt: string; class?: string }) => {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let url = '', gone = false;
    void readFile(id).then(b => { if (b && !gone) setSrc((url = URL.createObjectURL(b))); });
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [id]);
  return src ? <img src={src} alt={alt} class={cls} /> : null;
};
/** Only ordinary web links are ever opened. */
export const safeUrl = (s: string): string | null => {
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(s) ? s : `https://${s}`);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch { return null; }
};
