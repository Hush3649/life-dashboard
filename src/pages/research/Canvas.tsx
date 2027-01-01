import type { RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { patchMany, type Rec } from '../../core/store';
import { toast } from '../../core/ui';
import { blockMenu, Frame, removeWithUndo } from './blocks';
import { blocks, blocksOf, topZ, type Block } from './data';
import { bounds, pack, snap, type Rect } from './layout';
import { drag, isHandle } from './parts';
import { Viewport, type View } from './Viewport';

const el = (id: string) => document.getElementById(`block-${id}`);
/** Real sizes, read from the page: a block is as tall as what is in it. */
const sizeOf = (b: Rec<Block>) => ({ w: el(b.id)?.offsetWidth ?? b.data.w, h: el(b.id)?.offsetHeight ?? 160 });
export const rectOf = (b: Rec<Block>): Rect => ({ x: b.data.x ?? 0, y: b.data.y ?? 0, ...sizeOf(b) });
const MIN_W = 160, MIN_H = 72;

export const tidyCanvas = (project: string, view: View | null) => {
  const list = blocksOf(project);
  const before = list.map(b => ({ id: b.id, data: { x: b.data.x, y: b.data.y } }));
  const spots = pack(list.map(sizeOf));
  patchMany(list.map((b, i) => ({ id: b.id, data: { x: spots[i].x, y: spots[i].y } })));
  view?.fit(bounds(spots));
  toast('Tidied', { label: 'Undo', run: () => patchMany(before) });
};

export const Canvas = ({ project, list, view, onMenu }: { project: string; list: readonly Rec<Block>[]; view: RefObject<View | null>; onMenu: (e: MouseEvent, at: { x: number; y: number }) => void }) => {
  const world = useRef<HTMLDivElement>(null);
  const loose = list.filter(b => b.data.x === null);
  useLayoutEffect(() => {
    if (!loose.length) return;
    const spots = pack(loose.map(sizeOf), list.filter(b => b.data.x !== null).map(rectOf));
    patchMany(loose.map((b, i) => ({ id: b.id, data: { x: spots[i].x, y: spots[i].y } })));
  });
  const all = () => bounds(blocksOf(project).filter(b => b.data.x !== null).map(rectOf));

  const move = (e: PointerEvent, r: Rec<Block>) => {
    if (!isHandle(e, true)) return;
    e.stopPropagation();
    const box = el(r.id)!, x = r.data.x ?? 0, y = r.data.y ?? 0;
    let to = { x, y };
    drag(e, {
      start: () => { box.classList.add('lifted'); box.style.zIndex = String(topZ(project) + 1); },
      move: (dx, dy) => {
        const z = view.current!.cam.z;
        to = { x: snap(x + dx / z), y: snap(y + dy / z) };
        box.style.left = `${to.x}px`;
        box.style.top = `${to.y}px`;
      },
      end: ok => {
        box.classList.remove('lifted');
        if (ok) blocks.patch(r.id, { ...to, z: topZ(project) + 1 });
        else Object.assign(box.style, { left: `${x}px`, top: `${y}px`, zIndex: String(r.data.z) });
      },
    });
  };
  const resize = (e: PointerEvent, r: Rec<Block>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const box = el(r.id)!, s = sizeOf(r);
    let to: { w: number; h: number | null } = { w: r.data.w, h: r.data.h };
    drag(e, {
      move: (dx, dy) => {
        const z = view.current!.cam.z;
        // A picture keeps its shape, so only its width is set.
        to = { w: Math.max(MIN_W, snap(s.w + dx / z)), h: r.data.type === 'image' ? null : Math.max(MIN_H, snap(s.h + dy / z)) };
        box.style.width = `${to.w}px`;
        box.style.minHeight = to.h ? `${to.h}px` : '';
      },
      end: ok => {
        if (ok) blocks.patch(r.id, to);
        else Object.assign(box.style, { width: `${r.data.w}px`, minHeight: r.data.h ? `${r.data.h}px` : '' });
      },
    });
  };
  const key = (e: KeyboardEvent, r: Rec<Block>) => {
    if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return;
    const n = e.shiftKey ? 40 : 8;
    const by = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n] }[e.key];
    if (by) blocks.patch(r.id, { x: (r.data.x ?? 0) + by[0], y: (r.data.y ?? 0) + by[1] });
    else if (e.key === 'Delete') removeWithUndo(r);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <Viewport id={`canvas:${project}`} label="Canvas. Arrow keys move the view, plus and minus zoom, 0 shows everything." view={view} start={all} onMenu={onMenu}>
      <div ref={world}>
        {list.map(r => {
          const d = r.data;
          return (
            <div
              key={r.id} id={`block-${r.id}`} class="rs-block" tabIndex={0} role="group" aria-label={`${d.title || d.type}. Arrow keys move it.`} onKeyDown={e => key(e, r)} onPointerDown={e => move(e, r)}
              style={{ left: `${d.x ?? 0}px`, top: `${d.y ?? 0}px`, width: `${d.w}px`, minHeight: d.h ? `${d.h}px` : '', zIndex: String(d.z), visibility: d.x === null ? 'hidden' : '' }}
            >
              <Frame r={r} menu={blockMenu(r, [
                { label: 'Bring to front', run: () => blocks.patch(r.id, { z: topZ(project) + 1 }) },
                { label: 'Send to back', run: () => blocks.patch(r.id, { z: blocksOf(project).reduce((m, b) => Math.min(m, b.data.z), 0) - 1 }) },
                ...(d.h ? [{ label: 'Fit height to content', run: () => blocks.patch(r.id, { h: null }) }] : []),
              ])}><span class="rs-size" aria-hidden="true" onPointerDown={e => resize(e, r)} /></Frame>
            </div>
          );
        })}
      </div>
    </Viewport>
  );
};
