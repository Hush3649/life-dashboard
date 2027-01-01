import { useEffect, useRef } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { patchMany, type Rec } from '../../core/store';
import { reorder } from '../../core/order';
import { blockMenu, Frame } from './blocks';
import { blocks, blocksOf, type Block } from './data';
import { drag, isHandle } from './parts';

const ROW = 4, GAP = 16;
/** Spans as many thin rows as its content needs, so blocks of different heights close up neatly. */
const Cell = ({ r, children, onPointerDown }: { r: Rec<Block>; children: ComponentChildren; onPointerDown: (e: PointerEvent) => void }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!, inner = el.firstElementChild as HTMLElement;
    const size = () => { el.style.gridRowEnd = `span ${Math.ceil((inner.offsetHeight + GAP) / ROW)}`; };
    const ro = new ResizeObserver(size);
    ro.observe(inner);
    size();
    return () => ro.disconnect();
  }, []);
  return <div ref={ref} id={`block-${r.id}`} data-block={r.id} class={`rs-block ${r.data.wide ? 'wide' : ''}`} onPointerDown={onPointerDown}>{children}</div>;
};

export const Grid = ({ project, list }: { project: string; list: readonly Rec<Block>[] }) => {
  const ref = useRef<HTMLDivElement>(null);
  const to = (id: string, index: number) => patchMany(reorder(blocksOf(project), id, index));
  const down = (e: PointerEvent, r: Rec<Block>) => {
    if (!isHandle(e, false)) return;
    const el = ref.current!.querySelector<HTMLElement>(`[data-block="${r.id}"]`)!;
    const main = el.closest('main')!;
    let spot: { id: string; after: boolean } | null = null;
    let mark: HTMLElement | null = null;
    let raf = 0, y = 0;
    const from = main.scrollTop;
    let dx = 0, dy = 0;
    const show = () => { el.style.transform = `translate(${dx}px, ${dy + main.scrollTop - from}px)`; };
    const scroll = () => {
      const b = main.getBoundingClientRect();
      if (y < b.top + 56) main.scrollTop -= 10;
      else if (y > b.bottom - 56) main.scrollTop += 10;
      show();
      raf = requestAnimationFrame(scroll);
    };
    drag(e, {
      start: () => { el.classList.add('dragging'); y = e.clientY; raf = requestAnimationFrame(scroll); },
      move: (x_, y_, ev) => {
        dx = x_; dy = y_; y = ev.clientY;
        show();
        const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('.rs-grid [data-block]');
        if (!over || over === el) return;
        const b = over.getBoundingClientRect();
        const after = (ev.clientX - b.left) / b.width + (ev.clientY - b.top) / b.height > 1;
        mark?.classList.remove('before', 'after');
        mark = over;
        over.classList.add(after ? 'after' : 'before');
        spot = { id: over.dataset.block!, after };
      },
      end: ok => {
        cancelAnimationFrame(raf);
        mark?.classList.remove('before', 'after');
        el.classList.remove('dragging');
        el.style.transform = '';
        if (!ok || !spot) return;
        const rest = blocksOf(project).filter(b => b.id !== r.id);
        const i = rest.findIndex(b => b.id === spot!.id);
        if (i >= 0) to(r.id, i + (spot.after ? 1 : 0));
      },
    });
  };
  return (
    <div class="rs-grid" ref={ref}>
      {list.map((r, i) => (
        <Cell key={r.id} r={r} onPointerDown={e => down(e, r)}>
          <Frame r={r} menu={blockMenu(r, [
            { label: r.data.wide ? 'Make narrower' : 'Make wider', run: () => blocks.patch(r.id, { wide: !r.data.wide }) },
            { label: 'Move', children: [
              { label: 'Earlier', off: i === 0, run: () => to(r.id, i - 1) }, { label: 'Later', off: i === list.length - 1, run: () => to(r.id, i + 1) },
              { label: 'To the start', off: i === 0, run: () => to(r.id, 0) }, { label: 'To the end', off: i === list.length - 1, run: () => to(r.id, list.length - 1) },
            ] },
          ])} />
        </Cell>
      ))}
    </div>
  );
};
