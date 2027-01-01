/** Lets a page tab or a section be dragged out of the sidebar and dropped on the home page. */
import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';

/** What is being dragged over the home page now: a card id such as `page:finance`. */
export const dragOut = signal<string | null>(null);
/** The home page fills this in while it is open. Places are in the window's own pixels. */
export const dropZone: { current: { el: HTMLElement; over: (card: string, x: number, y: number) => void; end: (card: string, drop: boolean) => void } | null } = { current: null };

/** After a drag the browser still sends a click. This stops it from opening anything. */
export const swallowClick = () => {
  const stop = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
  addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => removeEventListener('click', stop, { capture: true }), 50);
};

/** Put the returned ref around elements marked data-out="<card id>". */
export const useDragOut = () => {
  const ref = useRef<any>(null);
  useEffect(() => {
    const root = ref.current as HTMLElement;
    const down = (e: PointerEvent) => {
      const item = (e.target as HTMLElement).closest<HTMLElement>('[data-out]');
      const zone = dropZone.current;
      if (!item || !zone || e.button !== 0 || e.pointerType !== 'mouse') return;
      const card = item.dataset.out!;
      let chip: HTMLElement | null = null, moved = false;
      const move = (ev: PointerEvent) => {
        if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 6) return;
        moved = true;
        ev.preventDefault();
        if (!chip) {
          chip = document.createElement('div');
          chip.className = 'drag-chip';
          chip.textContent = item.dataset.outName ?? '';
          document.body.append(chip);
          document.documentElement.classList.add('is-dragging');
        }
        const out = ev.clientX > root.getBoundingClientRect().right;
        if (out) zone.over(card, ev.clientX, ev.clientY);
        else if (dragOut.peek()) zone.end(card, false);
        dragOut.value = out ? card : null;
        chip.hidden = !out;
        chip.style.translate = `${ev.clientX + 14}px ${ev.clientY + 10}px`;
      };
      const end = (ev: Event) => {
        for (const [t, f] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]] as const) removeEventListener(t, f as EventListener);
        chip?.remove();
        if (!moved) return;
        document.documentElement.classList.remove('is-dragging');
        swallowClick();
        if (dragOut.peek()) zone.end(card, ev.type === 'pointerup');
        dragOut.value = null;
      };
      addEventListener('pointermove', move, { passive: false });
      addEventListener('pointerup', end);
      addEventListener('pointercancel', end);
    };
    const noNative = (e: Event) => e.preventDefault();
    root.addEventListener('pointerdown', down);
    root.addEventListener('dragstart', noNative);
    return () => { root.removeEventListener('pointerdown', down); root.removeEventListener('dragstart', noNative); };
  }, []);
  return ref;
};
