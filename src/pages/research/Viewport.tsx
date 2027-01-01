/** A surface to pan and zoom: wheel, pinch, drag, keys and buttons. Used by the canvas and the mind map. */
import type { ComponentChildren, RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../../core/icons';
import { drag } from './parts';
import type { Rect } from './layout';

export interface Cam { x: number; y: number; z: number }
export interface View {
  readonly cam: Cam;
  toWorld: (clientX: number, clientY: number) => { x: number; y: number };
  centre: () => { x: number; y: number };
  fit: (r: Rect | null) => void;
  show: (r: Rect) => void;
}
const MIN = 0.1, MAX = 3;
const clamp = (z: number) => Math.min(MAX, Math.max(MIN, z));
/** Where each surface was left, for as long as the app is open. */
const kept = new Map<string, Cam>();
const MINUS = `
............
............
............
............
............
.##########.
.##########.
............
............
............
............
............`;
const FIT = `
####....####
#..........#
#..........#
#..........#
............
............
............
............
#..........#
#..........#
#..........#
####....####`;

export const Viewport = ({ id, label, view, start, children, tools, onMenu, onKeyDown }: {
  id: string; label: string; view: RefObject<View | null>; start: () => Rect | null; children: ComponentChildren; tools?: ComponentChildren;
  onMenu?: (e: MouseEvent, at: { x: number; y: number }) => void; onKeyDown?: (e: KeyboardEvent) => void;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [cam, setCam] = useState<Cam>(() => kept.get(id) ?? { x: 24, y: 24, z: 1 });
  const now = useRef(cam);
  const set = (c: Cam) => { now.current = c; kept.set(id, c); setCam(c); };
  const box = () => ref.current!.getBoundingClientRect();
  /** Zooms while keeping the point under the pointer still. */
  const zoomAt = (z: number, cx: number, cy: number) => {
    const c = now.current, b = box(), px = cx - b.left, py = cy - b.top, to = clamp(z);
    set({ z: to, x: px - ((px - c.x) / c.z) * to, y: py - ((py - c.y) / c.z) * to });
  };
  const step = (by: number) => { const b = box(); zoomAt(now.current.z * by, b.left + b.width / 2, b.top + b.height / 2); };
  const fit = (r: Rect | null) => {
    const b = box();
    if (!r) return set({ x: 24, y: 24, z: 1 });
    const pad = Math.min(48, b.width * 0.05);
    const z = clamp(Math.min(1, (b.width - pad * 2) / r.w, (b.height - pad * 2 - 40) / r.h));
    set({ z, x: (b.width - r.w * z) / 2 - r.x * z, y: pad + Math.max(0, (b.height - 40 - pad * 2 - r.h * z) / 2) - r.y * z });
  };
  const toWorld = (cx: number, cy: number) => { const b = box(), c = now.current; return { x: (cx - b.left - c.x) / c.z, y: (cy - b.top - c.y) / c.z }; };
  view.current = {
    get cam() { return now.current; },
    toWorld, fit,
    centre: () => { const b = box(); return toWorld(b.left + b.width / 2, b.top + b.height / 2); },
    show: r => {
      const b = box(), z = Math.max(now.current.z, 0.6);
      set({ z, x: b.width / 2 - (r.x + r.w / 2) * z, y: Math.max(16 - r.y * z, b.height / 2 - (r.y + r.h / 2) * z) });
    },
  };
  useEffect(() => { if (!kept.has(id)) fit(start()); }, [id]);

  useEffect(() => {
    const el = ref.current!;
    const wheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('.rs-tools')) return;
      e.preventDefault();
      const k = e.deltaMode === 1 ? 24 : 1;
      // A mouse wheel zooms. Sideways or shift scrolling moves, which is also what a trackpad sends.
      if (!e.ctrlKey && (e.deltaX || e.shiftKey)) {
        const c = now.current;
        set({ ...c, x: c.x - (e.deltaX || e.deltaY) * k, y: c.y - (e.deltaX ? e.deltaY * k : 0) });
      } else zoomAt(now.current.z * Math.exp(-Math.max(-120, Math.min(120, e.deltaY * k)) * (e.ctrlKey && Math.abs(e.deltaY) < 50 ? 0.01 : 0.002)), e.clientX, e.clientY);
    };
    const fingers = new Map<number, PointerEvent>();
    let pinch: { d: number; z: number; wx: number; wy: number } | null = null;
    const mid = () => {
      const [a, b] = [...fingers.values()];
      return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, d: Math.max(20, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) };
    };
    // Counted on the way down, so that a finger resting on a block still takes part in a pinch.
    const count = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      fingers.set(e.pointerId, e);
      if (fingers.size === 2) { const m = mid(); const w = toWorld(m.x, m.y); pinch = { d: m.d, z: now.current.z, wx: w.x, wy: w.y }; }
    };
    const move = (e: PointerEvent) => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, e);
      if (!pinch || fingers.size !== 2) return;
      const m = mid(), b = box(), z = clamp((pinch.z * m.d) / pinch.d);
      set({ z, x: m.x - b.left - pinch.wx * z, y: m.y - b.top - pinch.wy * z });
    };
    const lift = (e: PointerEvent) => { fingers.delete(e.pointerId); pinch = null; };
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('.rs-tools') || e.button === 2) return;
      if (e.pointerType === 'mouse' && e.button === 0 && t.closest('input,textarea,select,button,a')) return;
      if (e.button === 1) e.preventDefault();
      let last = { x: 0, y: 0 };
      drag(e, {
        move: (x, y) => {
          if (!pinch && fingers.size < 2) { const c = now.current; set({ ...c, x: c.x + x - last.x, y: c.y + y - last.y }); }
          last = { x, y };
        },
        end: () => {},
      });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('pointerdown', count, true);
    el.addEventListener('pointerdown', down);
    addEventListener('pointermove', move);
    addEventListener('pointerup', lift);
    addEventListener('pointercancel', lift);
    return () => {
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('pointerdown', count, true);
      el.removeEventListener('pointerdown', down);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', lift);
      removeEventListener('pointercancel', lift);
    };
  }, [id]);

  const key = (e: KeyboardEvent) => {
    onKeyDown?.(e);
    if (e.defaultPrevented || e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return;
    const c = now.current;
    const to = { ArrowLeft: [64, 0], ArrowRight: [-64, 0], ArrowUp: [0, 64], ArrowDown: [0, -64] }[e.key];
    if (to) set({ ...c, x: c.x + to[0], y: c.y + to[1] });
    else if (e.key === '+' || e.key === '=') step(1.2);
    else if (e.key === '-') step(1 / 1.2);
    else if (e.key === '0') fit(start());
    else return;
    e.preventDefault();
  };
  const menuAt = (e: MouseEvent) => {
    if (!onMenu || (e.target as HTMLElement).closest('.rs-block,.rs-tools,.rs-node')) return;
    onMenu(e, toWorld(e.clientX, e.clientY));
  };
  const dots = 24 * cam.z * (cam.z < 0.4 ? 4 : 1);
  return (
    <div
      class="rs-view" ref={ref} tabIndex={0} role="group" aria-label={label} onKeyDown={key} onDblClick={menuAt} onContextMenu={menuAt}
      // A browser scrolls this box to show a focused field. Here the camera does the moving, so undo that.
      onScroll={e => { e.currentTarget.scrollTo(0, 0); }}
      style={{ backgroundSize: `${dots}px ${dots}px`, backgroundPosition: `${cam.x}px ${cam.y}px` }}
    >
      <div class="rs-world" style={{ transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.z})` }}>{children}</div>
      <div class="rs-tools rs-zoom">
        <button type="button" class="icon-btn" aria-label="Zoom out" title="Zoom out" onClick={() => step(1 / 1.25)}><Icon of={MINUS} size={14} /></button>
        <button type="button" class="rs-percent" title="Back to full size" aria-label={`Zoom ${Math.round(cam.z * 100)}%. Back to full size`} onClick={() => step(1 / now.current.z)}>{Math.round(cam.z * 100)}%</button>
        <button type="button" class="icon-btn" aria-label="Zoom in" title="Zoom in" onClick={() => step(1.25)}><Icon of="plus" size={14} /></button>
        <button type="button" class="icon-btn" aria-label="Show everything" title="Show everything" onClick={() => fit(start())}><Icon of={FIT} size={14} /></button>
      </div>
      {tools}
    </div>
  );
};
