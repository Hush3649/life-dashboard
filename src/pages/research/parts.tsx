/** Small shared pieces: text that saves itself, growing text boxes, dragging, and moving between views. */
import { signal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';

/** Typing stays on screen at once and is saved shortly after, on leaving the field, and on closing the page. */
export const useDraft = (value: string, save: (v: string) => void) => {
  const [v, setV] = useState(value);
  const cur = useRef(value), dirty = useRef(false), cb = useRef(save), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  cb.current = save;
  useEffect(() => { if (!dirty.current) { cur.current = value; setV(value); } }, [value]);
  const flush = () => {
    clearTimeout(timer.current);
    if (dirty.current) { dirty.current = false; cb.current(cur.current); }
  };
  const set = (x: string) => {
    cur.current = x;
    dirty.current = true;
    setV(x);
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 500);
  };
  useEffect(() => {
    addEventListener('pagehide', flush);
    return () => { removeEventListener('pagehide', flush); flush(); };
  }, []);
  return { v, set, flush };
};

const grows = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content');
type GrowProps = Omit<JSX.IntrinsicElements['textarea'], 'value'> & { value: string; save: (v: string) => void; focusNow?: boolean };
/** A text box as tall as its text, which saves itself. */
export const Grow = ({ value, save, focusNow, onBlur, class: cls, ...rest }: GrowProps) => {
  const d = useDraft(value, save);
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && !grows) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; }
  }, [d.v]);
  useEffect(() => {
    if (!focusNow || !ref.current) return;
    ref.current.focus({ preventScroll: true });
    ref.current.setSelectionRange(d.v.length, d.v.length);
  }, []);
  return <textarea {...rest} ref={ref} rows={1} class={`rs-grow ${cls ?? ''}`} value={d.v} onInput={e => d.set(e.currentTarget.value)} onBlur={e => { d.flush(); (onBlur as any)?.(e); }} />;
};

/**
 * Follows one pointer from pointerdown. Nothing happens until it has moved a little, so taps and clicks
 * still work, and the click that ends a drag is swallowed.
 */
export const drag = (e: PointerEvent, on: { start?: () => void; move: (dx: number, dy: number, e: PointerEvent) => void; end: (moved: boolean) => void }) => {
  const x = e.clientX, y = e.clientY;
  let going = false;
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return;
    if (!going) {
      if (Math.hypot(ev.clientX - x, ev.clientY - y) < 5) return;
      going = true;
      (document.activeElement as HTMLElement | null)?.blur();
      getSelection()?.removeAllRanges();
      document.documentElement.classList.add('is-dragging');
      on.start?.();
    }
    ev.preventDefault();
    on.move(ev.clientX - x, ev.clientY - y, ev);
  };
  const stop = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return;
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', stop);
    removeEventListener('pointercancel', stop);
    if (!going) return;
    document.documentElement.classList.remove('is-dragging');
    const eat = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
    addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', eat, { capture: true }), 50);
    on.end(ev.type === 'pointerup');
  };
  addEventListener('pointermove', move, { passive: false });
  addEventListener('pointerup', stop);
  addEventListener('pointercancel', stop);
};
/** Whether a press here should move the block. The title moves it too, unless it is being edited. */
export const isHandle = (e: PointerEvent, touchTitle: boolean) => {
  const el = e.target as HTMLElement;
  if (e.button !== 0) return false;
  if (el.closest('[data-move]')) return true;
  if (el.closest('.rs-title')) return el !== document.activeElement && (e.pointerType === 'mouse' || touchTitle);
  return e.pointerType === 'mouse' && !el.closest('input,textarea,select,button,a,[data-sort-list]');
};

/** The open project and mind map live in the browser history, so the phone's back button goes up one level. */
export interface Where { project?: string; map?: string }
interface Entry { at: Where; from?: Where }
const entry = (): Entry => history.state?.research ?? { at: {} };
export const where = signal<Where>({});
export const readWhere = () => { where.value = entry().at; };
export const openAt = (at: Where) => {
  const from = entry();
  if (from.at.project === at.project && from.at.map === at.map) { where.value = at; return; }
  if (location.hash !== '#research') history.replaceState(history.state, '', '#research');
  history.pushState({ research: { at, from: from.at } satisfies Entry }, '', '#research');
  where.value = at;
};
/** Up one level: steps back when that is where we came from, so history does not pile up. */
export const up = () => {
  const to: Where = where.peek().map ? { project: where.peek().project } : {};
  const from = entry().from;
  if (from && from.project === to.project && from.map === to.map) history.back();
  else openAt(to);
};
