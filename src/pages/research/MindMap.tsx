import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Rec } from '../../core/store';
import { newId } from '../../core/store';
import { Icon } from '../../core/icons';
import { openMenu, toast } from '../../core/ui';
import { editBlock, TINTS, type Block } from './data';
import { bounds, branch, BRANCH_TINTS, childrenOf, edgePath, LINE, neighbour, newSide, placeMap, type MapNode, type Placed } from './layout';
import { drag, up } from './parts';
import { Viewport, type View } from './Viewport';

let pen: CanvasRenderingContext2D | null = null;
const measure = (s: string, bold: boolean) => {
  pen ??= document.createElement('canvas').getContext('2d')!;
  pen.font = `${bold ? 700 : 500} 14px ${getComputedStyle(document.body).fontFamily}`;
  return pen.measureText(s).width;
};
/** Widths change once the font has arrived. */
export const useFonts = () => {
  const [n, setN] = useState(0);
  useEffect(() => { let on = true; void document.fonts.ready.then(() => { if (on) setN(1); }); return () => { on = false; }; }, []);
  return n;
};
export const placed = (nodes: readonly MapNode[]) => placeMap(nodes, measure);

const Lines = ({ all }: { all: readonly Placed[] }) => <>{all.filter(p => p.from).map(p => <path key={p.node.id} class={`rs-edge tint-${p.tint}`} d={edgePath(p)} />)}</>;
const NodeShape = ({ p }: { p: Placed }) => (
  <>
    <rect width={p.w} height={p.h} />
    <text y={8 + LINE * 0.72}>{p.lines.map((l, i) => <tspan key={i} x={p.w / 2} dy={i ? LINE : 0}>{l}</tspan>)}</text>
  </>
);
/** The whole map, scaled to fit the space it is given. */
export const MapPicture = ({ nodes }: { nodes: readonly MapNode[] }) => {
  const fonts = useFonts();
  const all = useMemo(() => placed(nodes), [nodes, fonts]);
  const b = bounds(all) ?? { x: 0, y: 0, w: 1, h: 1 };
  return (
    <svg class="rs-map" viewBox={`${b.x - 8} ${b.y - 8} ${b.w + 16} ${b.h + 16}`} style={{ maxWidth: `${b.w + 16}px`, maxHeight: `${b.h + 16}px` }} role="img" aria-label={`Mind map: ${nodes.map(n => n.text).join(', ')}`}>
      <Lines all={all} />
      {all.map(p => <g key={p.node.id} class={`rs-node tint-${p.tint} ${p.from ? '' : 'root'}`} transform={`translate(${p.x} ${p.y})`}><NodeShape p={p} /></g>)}
    </svg>
  );
};

const Rename = ({ p, done }: { p: Placed; done: (text: string | null) => void }) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  const over = useRef(false);
  const end = (v: string | null) => { if (!over.current) { over.current = true; done(v); } };
  useLayoutEffect(() => { ref.current?.focus({ preventScroll: true }); ref.current?.select(); return () => end(ref.current?.value ?? null); }, []);
  return (
    <textarea
      ref={ref} class="rs-rename" aria-label="Idea" defaultValue={p.node.text}
      style={{ left: `${p.x + p.w / 2 - Math.max(p.w, 180) / 2}px`, top: `${p.y}px`, width: `${Math.max(p.w, 180)}px`, height: `${Math.max(p.h, 36) + 4}px` }}
      onBlur={e => end(e.currentTarget.value)}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); end(e.currentTarget.value); }
        if (e.key === 'Escape') { e.preventDefault(); end(null); }
      }}
    />
  );
};

export const MindMap = ({ rec }: { rec: Rec<Block> }) => {
  const nodes = rec.data.nodes ?? [];
  const fonts = useFonts();
  const [shift, setShift] = useState<{ id: string; dx: number; dy: number; onto: string | null } | null>(null);
  const [picked, setPicked] = useState<string | null>(nodes[0]?.id ?? null);
  const [naming, setNaming] = useState<string | null>(null);
  const view = useRef<View>(null);
  const shown = useMemo(() => placed(shift ? nodes.map(n => (n.id === shift.id ? { ...n, dx: (n.dx ?? 0) + shift.dx, dy: (n.dy ?? 0) + shift.dy } : n)) : nodes), [nodes, shift, fonts]);
  const root = nodes.find(n => !n.parent);
  const pick = nodes.find(n => n.id === picked);
  const write = (change: (n: MapNode[]) => MapNode[]) => editBlock(rec.id, d => ({ nodes: change(d.nodes ?? []) }));
  const focusNode = (id: string) => requestAnimationFrame(() => document.getElementById(`node-${id}`)?.focus({ preventScroll: true }));
  const choose = (id: string) => { setPicked(id); focusNode(id); };

  /** Keeps the picked idea on screen without moving the view when it is already there. */
  const opened = useRef(false);
  useEffect(() => {
    // Opening shows the whole map, so there is nothing to bring into view yet.
    if (!opened.current) { opened.current = true; return; }
    const el = picked && document.getElementById(`node-${picked}`);
    const box = el && el.closest('.rs-view')?.getBoundingClientRect();
    if (!el || !box || shift) return;
    const b = el.getBoundingClientRect();
    const p = shown.find(s => s.node.id === picked);
    if (p && (b.left < box.left || b.right > box.right || b.top < box.top || b.bottom > box.bottom - 60)) view.current?.show(p);
  }, [picked, nodes.length]);

  const add = (parent: string, after?: string) => {
    const id = newId();
    write(all => {
      const p = all.find(n => n.id === parent);
      if (!p) return all;
      const main = !p.parent;
      const old = after ? all.find(n => n.id === after) : undefined;
      const fresh: MapNode = {
        id, parent, text: '',
        ...(main ? { side: old?.side ?? newSide(all, parent), tint: BRANCH_TINTS[childrenOf(all, parent).length % 3] } : {}),
      };
      const at = old ? all.indexOf(old) + 1 : all.length;
      return [...all.slice(0, at), fresh, ...all.slice(at)];
    });
    setPicked(id);
    setNaming(id);
  };
  const named = (id: string, text: string | null) => {
    setNaming(null);
    const n = nodes.find(x => x.id === id);
    const clean = text?.trim();
    // An idea that never got any words goes away again.
    if (n && !n.text && !clean && n.parent && !childrenOf(nodes, id).length) { write(all => all.filter(x => x.id !== id)); choose(n.parent); return; }
    if (clean && clean !== n?.text) write(all => all.map(x => (x.id === id ? { ...x, text: clean } : x)));
    focusNode(id);
  };
  const drop = (id: string) => {
    const n = nodes.find(x => x.id === id);
    if (!n?.parent) return;
    const gone = branch(nodes, id);
    const lost = nodes.filter(x => gone.has(x.id));
    write(all => all.filter(x => !gone.has(x.id)));
    choose(n.parent);
    toast(gone.size === 1 ? 'Idea removed' : `${gone.size} ideas removed`, { label: 'Undo', run: () => write(all => [...all, ...lost.filter(l => !all.some(a => a.id === l.id))]) });
  };
  const tidy = () => {
    const was = new Map(nodes.map(n => [n.id, { dx: n.dx, dy: n.dy }]));
    write(all => all.map(n => ({ ...n, dx: 0, dy: 0 })));
    toast('Tidied', { label: 'Undo', run: () => write(all => all.map(n => ({ ...n, ...was.get(n.id) }))) });
    requestAnimationFrame(() => view.current?.fit(bounds(placed(nodes.map(n => ({ ...n, dx: 0, dy: 0 }))))));
  };
  const down = (e: PointerEvent, p: Placed) => {
    // The middle of the map stays put: dragging it moves the view.
    if (e.button !== 0 || !p.from) return;
    e.stopPropagation();
    const own = branch(nodes, p.node.id);
    let last = { id: p.node.id, dx: 0, dy: 0, onto: null as string | null };
    drag(e, {
      start: () => setPicked(p.node.id),
      move: (x, y, ev) => {
        const z = view.current!.cam.z, w = view.current!.toWorld(ev.clientX, ev.clientY);
        const onto = placed(nodes).find(q => !own.has(q.node.id) && q.node.id !== p.node.parent && w.x > q.x && w.x < q.x + q.w && w.y > q.y && w.y < q.y + q.h);
        last = { id: p.node.id, dx: x / z, dy: y / z, onto: onto?.node.id ?? null };
        setShift(last);
      },
      end: ok => {
        setShift(null);
        if (!ok) return;
        write(all => all.map(n => {
          if (n.id !== last.id) return n;
          if (!last.onto) return { ...n, dx: Math.round((n.dx ?? 0) + last.dx), dy: Math.round((n.dy ?? 0) + last.dy) };
          const main = !all.find(a => a.id === last.onto)?.parent;
          return { ...n, parent: last.onto, dx: 0, dy: 0, side: main ? newSide(all, last.onto) : undefined, tint: main ? n.tint : undefined };
        }));
      },
    });
  };
  const key = (e: KeyboardEvent, n: MapNode) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Tab' && !e.shiftKey) add(n.id);
    else if (e.key === 'Enter') n.parent ? add(n.parent, n.id) : add(n.id);
    else if (e.key === 'F2' || e.key === ' ') setNaming(n.id);
    else if (e.key === 'Delete' || e.key === 'Backspace') drop(n.id);
    else if (e.key.startsWith('Arrow')) { const to = neighbour(shown, n.id, e.key); if (to) choose(to); }
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const naming_ = naming ? shown.find(p => p.node.id === naming) : undefined;
  return (
    <>
      <header class="rs-head">
        <button type="button" class="icon-btn" aria-label="Back to the project" title="Back to the project" onClick={up}><Icon of="left" /></button>
        <h1 class="rs-name">{rec.data.title || root?.text || 'Mind map'}</h1>
        <div class="actions"><button type="button" class="btn" disabled={!nodes.some(n => n.dx || n.dy)} onClick={tidy}>Tidy up</button></div>
      </header>
      <Viewport
        id={`map:${rec.id}`} label="Mind map. Arrow keys move between ideas." view={view} start={() => bounds(placed(nodes))}
        tools={
          <div class="rs-tools rs-bar">
            <button type="button" class="btn primary" disabled={!pick} onClick={() => pick && add(pick.id)}><Icon of="plus" size={12} />Branch</button>
            <button type="button" class="btn" disabled={!pick?.parent} onClick={() => pick?.parent && add(pick.parent, pick.id)}>Next to it</button>
            <button type="button" class="btn" disabled={!pick} onClick={() => pick && setNaming(pick.id)}>Rename</button>
            <button type="button" class="icon-btn" aria-label="More for this idea" disabled={!pick} onClick={e => pick && openMenu(e, [
              { label: 'Colour', children: TINTS.map(t => ({ label: t.label, run: () => write(all => all.map(n => (n.id === pick.id ? { ...n, tint: t.value } : n))) })) },
              ...(pick.parent ? [{ label: 'Delete', danger: true, run: () => drop(pick.id) }] : []),
            ], pick.text)}><Icon of="dots" size={16} /></button>
          </div>
        }
      >
        <svg class="rs-mapsvg" width="1" height="1">
          <Lines all={shown} />
          {shown.map(p => (
            <g
              key={p.node.id} id={`node-${p.node.id}`} role="button" tabindex={p.node.id === (picked ?? root?.id) ? 0 : -1} aria-label={p.node.text || 'New idea'} aria-pressed={p.node.id === picked}
              class={`rs-node tint-${p.tint} ${p.from ? '' : 'root'} ${p.node.id === picked ? 'picked' : ''} ${shift?.onto === p.node.id ? 'onto' : ''}`}
              transform={`translate(${p.x} ${p.y})`} onPointerDown={e => down(e, p)} onClick={() => (p.node.id === picked && naming !== p.node.id && matchMedia('(pointer: coarse)').matches ? setNaming(p.node.id) : choose(p.node.id))}
              onDblClick={() => setNaming(p.node.id)} onKeyDown={e => key(e, p.node)}
            ><NodeShape p={p} /></g>
          ))}
        </svg>
        {naming_ && <Rename key={naming} p={naming_} done={t => named(naming_.node.id, t)} />}
      </Viewport>
      <p class="rs-hint">Drag an idea to move it, or onto another to join it there. On a keyboard: Tab adds a branch, Enter adds one next to it, F2 renames.</p>
    </>
  );
};
