/** The picture of a path, the milestone picked on it, and the tasks that can be dragged between them. Milestones hold paths of their own, so these call each other. */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../../core/icons';
import { patchMany, type Rec } from '../../core/store';
import { reorder } from '../../core/order';
import { swallowClick } from '../../core/drag';
import { fmtShort, relative, today, type Day } from '../../core/dates';
import { DaysLeft } from '../../core/DaysLeft';
import { openMenu, toast, toastDeleted, type MenuItem } from '../../core/ui';
import { TaggedNotes } from '../notes/TagUI';
import { ClipChips, Clips } from '../../pins/Pins';
import { openSheet } from '../../pins/data';
import { addTodo, setDone, setSubtask, todos, type Todo } from '../todo/data';
import { addMilestone, insideOf, milestones, moveTask, part, placeName, placeOf, setMilestoneDone, setStep, settled, stepsToTasks, stopsOn, tasksAt, type Goal, type Milestone } from './data';
import { MeasureLine } from './Measured';
import './route.css';

const pct = (n: number) => `${Math.round(n * 100)}%`;

/* ---------- Tasks ---------- */
/** Put the ref round task lists. A task can be dropped in any list, or on anything marked data-drop="<place id>" on the page. */
export const useCarry = () => {
  const ref = useRef<any>(null);
  useEffect(() => {
    const root = ref.current as HTMLElement | null;
    if (!root) return;
    const down = (e: PointerEvent) => {
      const el = e.target as HTMLElement, row = el.closest<HTMLElement>('[data-task]');
      if (!row || e.button !== 0 || (!el.closest('[data-grip]') && (e.pointerType !== 'mouse' || el.closest('input')))) return;
      const scroller = row.closest<HTMLElement>('[data-scroll]');
      let line: HTMLElement | null = null, over: HTMLElement | null = null, drop: { at: string; index?: number } | null = null;
      let x = e.clientX, y = e.clientY, top = scroller?.scrollTop ?? 0, raf = 0;
      const from = top;
      const aim = () => {
        row.style.transform = `translate(${x - e.clientX}px, ${y - e.clientY + (top - from)}px)`;
        const hit = document.elementFromPoint(x, y), place = hit?.closest<HTMLElement>('[data-drop]') ?? null, list = place ? null : hit?.closest<HTMLElement>('[data-tasks]');
        if (over !== place) { over?.classList.remove('drop-on'); place?.classList.add('drop-on'); over = place; }
        line!.hidden = !list;
        drop = place ? { at: place.dataset.drop! } : null;
        if (!list) return;
        const rows = [...list.querySelectorAll<HTMLElement>(':scope > [data-task]')].filter(r => r !== row);
        let index = rows.findIndex(r => { const b = r.getBoundingClientRect(); return y < b.top + b.height / 2; });
        if (index < 0) index = rows.length;
        const b = list.getBoundingClientRect();
        Object.assign(line!.style, { left: `${b.left}px`, width: `${b.width}px`, top: `${(rows[index]?.getBoundingClientRect().top ?? rows.at(-1)?.getBoundingClientRect().bottom ?? b.top) - 1}px` });
        drop = { at: list.dataset.tasks!, index };
      };
      const scroll = () => {
        if (scroller) {
          const b = scroller.getBoundingClientRect();
          const by = y < b.top + 110 ? -8 : y > b.bottom - 70 ? 8 : 0;
          if (by) { scroller.scrollTop += by; if (scroller.scrollTop !== top) { top = scroller.scrollTop; aim(); } }
        }
        raf = requestAnimationFrame(scroll);
      };
      const move = (ev: PointerEvent) => {
        if (!line) {
          if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 6) return;
          line = document.createElement('div');
          line.className = 'drop-line y';
          document.body.append(line);
          row.classList.add('dragging');
          document.documentElement.classList.add('is-dragging');
          raf = requestAnimationFrame(scroll);
        }
        ev.preventDefault();
        x = ev.clientX; y = ev.clientY;
        aim();
      };
      const end = (ev: Event) => {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', end);
        removeEventListener('pointercancel', end);
        cancelAnimationFrame(raf);
        if (!line) return;
        line.remove();
        over?.classList.remove('drop-on');
        row.classList.remove('dragging');
        row.style.transform = '';
        document.documentElement.classList.remove('is-dragging');
        swallowClick();
        if (!drop || ev.type !== 'pointerup') return;
        const id = row.dataset.task!, was = todos.get(id)?.data.at ?? null;
        moveTask(id, drop.at, drop.index);
        const to = placeOf(drop.at);
        if (was !== drop.at && to) toast(`Moved to ${placeName(to)}`, { label: 'Undo', run: () => moveTask(id, was) });
      };
      addEventListener('pointermove', move, { passive: false });
      addEventListener('pointerup', end);
      addEventListener('pointercancel', end);
    };
    root.addEventListener('pointerdown', down);
    return () => root.removeEventListener('pointerdown', down);
  }, []);
  return ref;
};

const TaskRow = ({ r, i, n }: { r: Rec<Todo>; i: number; n: number }) => {
  const d = r.data, t = today.value, left = d.subtasks.filter(s => !s.done).length;
  const edit = () => openSheet({ do: 'edit', id: r.id });
  const shift = (by: number) => { if (i + by >= 0 && i + by < n) moveTask(r.id, d.at!, i + by); };
  const items: MenuItem[] = [
    { label: 'Edit', run: edit },
    { label: d.done ? 'Mark not done' : 'Mark done', run: () => setDone(r.id, !d.done) },
    { label: 'Move to', run: () => openSheet({ do: 'move', id: r.id }) },
    { label: 'Move up', off: i === 0, run: () => shift(-1) }, { label: 'Move down', off: i === n - 1, run: () => shift(1) },
    { label: 'Due today', off: d.due === t, run: () => todos.patch(r.id, { due: t }) },
    { label: 'Delete', danger: true, run: () => { todos.remove(r.id); toastDeleted('Task', r.id); } },
  ];
  return (
    <li class={`path-task ${d.done ? 'done' : ''}`} data-task={r.id} data-rec={r.id} onContextMenu={e => openMenu(e, items, d.text)}
      onKeyDown={e => { const by = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (e.altKey && by) { e.preventDefault(); shift(by); } }}>
      <span class="grip" data-grip aria-hidden="true"><Icon of="grip" size={14} /></span>
      <input type="checkbox" class="tick" aria-label={`Done: ${d.text}`} checked={d.done} onChange={e => setDone(r.id, e.currentTarget.checked)} />
      <div class="todo-main">
        <button type="button" class="todo-text" onClick={edit}>{d.text}</button>
        <div class="meta">
          {d.due && <span class={!d.done && d.due < t ? 'late' : d.due === t ? 'now' : ''}>{relative(d.due, t)}</span>}
          {d.notes && <span class="clip">{d.notes}</span>}
          <ClipChips id={r.id} />
        </div>
        {!d.done && left > 0 && <div class="steps">{d.subtasks.map(s => <label key={s.id}><input type="checkbox" checked={s.done} onChange={e => setSubtask(r.id, s.id, e.currentTarget.checked)} /><span>{s.text}</span></label>)}</div>}
      </div>
      <button type="button" class="icon-btn" aria-label={`More for ${d.text}`} onClick={e => openMenu(e, items, d.text)}><Icon of="dots" size={16} /></button>
    </li>
  );
};
export const TaskList = ({ at, name, title = 'Tasks' }: { at: string; name: string; title?: string }) => {
  const [text, setText] = useState('');
  const [due, setDue] = useState<Day>('');
  const list = tasksAt(at);
  return (
    <section class="path-tasks">
      <h4>{title}{list.length > 0 && <small>{list.filter(x => x.data.done).length} of {list.length}</small>}</h4>
      <ul data-tasks={at}>{list.map((r, i) => <TaskRow key={r.id} r={r} i={i} n={list.length} />)}</ul>
      <form class="add-bar" onSubmit={e => { e.preventDefault(); if (!text.trim()) return; addTodo(text, { at, due: due || null }); setText(''); setDue(''); }}>
        <input aria-label={`New task for ${name}`} placeholder="Add a task" value={text} onInput={e => setText(e.currentTarget.value)} />
        <input type="date" aria-label={`Due date for the new task for ${name}`} value={due} onInput={e => setDue(e.currentTarget.value)} />
        <button class="btn">Add task</button>
      </form>
    </section>
  );
};

/* ---------- The picture ---------- */
interface Spot { x: number; y: number; back: boolean }
/** Places for `n` stops on a road that winds down the page, turning at each edge. */
export const winding = (n: number, width: number) => {
  const per = Math.max(1, Math.min(n, Math.max(2, Math.floor(width / (width < 560 ? 98 : 148)))));
  const cell = Math.min(width / per, 230), row = 142;
  const spots: Spot[] = Array.from({ length: n }, (_, i) => {
    const r = Math.floor(i / per), c = i % per, back = r % 2 === 1;
    return { x: ((back ? per - 1 - c : c) + 0.5) * cell, y: 44 + r * row + (c % 2 ? 9 : -5), back };
  });
  const roads = spots.map((s, i) => {
    const p = spots[i - 1];
    if (!p) return `M${s.x - cell / 2 + 6} ${s.y + 8}Q${s.x - cell / 4} ${s.y + 8} ${s.x} ${s.y}`;
    if (p.back === s.back) { const m = (p.x + s.x) / 2; return `M${p.x} ${p.y}C${m} ${p.y} ${m} ${s.y} ${s.x} ${s.y}`; }
    const out = p.x + cell * 0.62 * (p.back ? -1 : 1);
    return `M${p.x} ${p.y}C${out} ${p.y} ${out} ${s.y} ${s.x} ${s.y}`;
  });
  return { spots, roads, cell, height: Math.ceil(n / per) * row - 12 };
};

const stopMenu = (m: Rec<Milestone>, list: Rec<Milestone>[], edit: (id: string) => void): MenuItem[] => {
  const i = list.indexOf(m);
  return [
    { label: 'Edit', run: () => edit(m.id) },
    { label: m.data.done ? 'Mark not done' : 'Mark done', run: () => setMilestoneDone(m.id, !m.data.done) },
    { label: 'Move earlier', off: i <= 0, run: () => patchMany(reorder(list, m.id, i - 1)) },
    { label: 'Move later', off: i === list.length - 1, run: () => patchMany(reorder(list, m.id, i + 1)) },
    { label: 'Move to', run: () => openSheet({ do: 'move', id: m.id }) },
    { label: 'Delete', danger: true, run: () => { milestones.remove(m.id); toastDeleted('Milestone', m.id); } },
  ];
};

/** `show` is a milestone to open, with the ones it is inside before it. */
export const Route = ({ g, path = null, parent, show, edit }: { g: Rec<Goal>; path?: string | null; parent?: Rec<Milestone>; show?: readonly string[]; edit: (id: string) => void }) => {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // The next milestone on a path opens by itself. Ones inside another wait to be tapped.
  const [picked, setPicked] = useState<string | null | undefined>(parent ? null : undefined);
  const [title, setTitle] = useState('');
  const [due, setDue] = useState<Day>('');
  const list = parent ? insideOf(parent.id) : stopsOn(g.id, path), t = today.value;
  const now = list.find(m => !m.data.done)?.id;
  const open = list.find(m => m.id === (picked === undefined ? now : picked));
  useEffect(() => { const hit = show?.find(id => list.some(m => m.id === id)); if (hit) setPicked(hit); }, [show]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const see = new ResizeObserver(() => setWidth(el.clientWidth));
    setWidth(el.clientWidth);
    see.observe(el);
    return () => see.disconnect();
  }, []);
  const end = parent ? null : { done: g.data.done || (list.length > 0 && list.every(m => m.data.done)) };
  const { spots, roads, cell, height } = winding(list.length + (end ? 1 : 0), width || 600);
  const label = parent ? parent.data.title : g.data.title;
  return (
    <div class={`route ${parent ? 'inner' : ''}`}>
      <div class="route-map" ref={box} style={{ height: list.length ? `${height}px` : '0' }}>
        {width > 0 && list.length > 0 && <>
          <svg width={width} height={height} aria-hidden="true">
            {roads.map((d, i) => <path key={i} d={d} class="road" />)}
            {roads.map((d, i) => { const at = i < list.length ? part(list[i]) : end?.done ? 1 : 0; return at > 0 && <path key={i} d={d} class="road gone" pathLength={1} stroke-dasharray={`${at} 2`} />; })}
          </svg>
          {list.map((m, i) => {
            const d = m.data, at = part(m), inner = insideOf(m.id), late = !d.done && !!d.due && d.due < t, tasks = tasksAt(m.id);
            return (
              <button type="button" key={m.id} data-rec={m.id} data-drop={m.id} class={`route-stop ${d.done ? 'done' : m.id === now ? 'here' : ''} ${late ? 'late' : ''}`} aria-pressed={open?.id === m.id}
                aria-label={`${d.title}, ${d.done ? 'done' : pct(at)}`} style={{ left: `${spots[i].x}px`, top: `${spots[i].y}px`, width: `${cell - 10}px`, '--at': pct(at) }}
                onClick={() => setPicked(open?.id === m.id ? null : m.id)} onContextMenu={e => openMenu(e, stopMenu(m, list, edit), d.title)}>
                <span class="route-dot"><b>{d.done ? <Icon of="check" size={20} /> : i + 1}</b>
                  {inner.slice(0, 9).map((x, k, l) => <i key={x.id} class={x.data.done ? 'on' : ''} style={{ rotate: `${(k - (l.length - 1) / 2) * 24}deg` }} />)}
                </span>
                <span class="route-name">{d.title}</span>
                <small>{d.done ? 'Done' : late ? `Late, ${fmtShort(d.due!)}` : d.due ? fmtShort(d.due) : tasks.length ? `${tasks.filter(x => x.data.done).length} of ${tasks.length} tasks` : ''}</small>
              </button>
            );
          })}
          {end && <div class={`route-stop route-end ${end.done ? 'done' : ''}`} style={{ left: `${spots.at(-1)!.x}px`, top: `${spots.at(-1)!.y}px`, width: `${cell - 10}px` }}><span class="route-dot"><b><Icon of="flag" size={20} /></b></span><span class="route-name">{g.data.target ? fmtShort(g.data.target) : 'The goal'}</span></div>}
        </>}
      </div>
      {open && <StopPanel key={open.id} g={g} m={open} list={list} show={show} edit={edit} />}
      <form class="add-bar route-add" onSubmit={e => { e.preventDefault(); if (!title.trim()) return; addMilestone(g.id, title, due || null, { parent: parent?.id ?? null, path: parent ? null : path }); setTitle(''); setDue(''); }}>
        <input aria-label={`New milestone for ${label}`} placeholder={parent ? 'Add a milestone inside this one' : list.length ? 'Next milestone' : 'First milestone on the way'} value={title} onInput={e => setTitle(e.currentTarget.value)} />
        <input type="date" aria-label={`Due date for the new milestone for ${label}`} value={due} onInput={e => setDue(e.currentTarget.value)} />
        <button class="btn">Add milestone</button>
      </form>
    </div>
  );
};

/* ---------- One milestone ---------- */
const StopPanel = ({ g, m, list, show, edit }: { g: Rec<Goal>; m: Rec<Milestone>; list: Rec<Milestone>[]; show?: readonly string[]; edit: (id: string) => void }) => {
  const d = m.data, at = part(m), inner = insideOf(m.id);
  const [split, setSplit] = useState(false);
  const menu = (e: MouseEvent) => openMenu(e, stopMenu(m, list, edit), d.title);
  return (
    <section class="stop-panel" data-rec={m.id} aria-label={d.title}>
      <header onContextMenu={menu}>
        <input type="checkbox" class="tick" aria-label={`Done: ${d.title}`} checked={d.done} onChange={e => setMilestoneDone(m.id, e.currentTarget.checked)} />
        <div><button type="button" class="stop-title" onClick={() => edit(m.id)}>{d.title}</button>
          <div class="meta">{d.due && !d.done && <DaysLeft to={d.due} small />}<span>{pct(at)} done</span></div></div>
        <button type="button" class="icon-btn" aria-label={`More for ${d.title}`} onClick={menu}><Icon of="dots" size={16} /></button>
      </header>
      {!d.done && settled(m) && <p class="ready"><span>Everything in here is done.</span><button type="button" class="btn primary" onClick={() => setMilestoneDone(m.id, true)}>Finish this milestone</button></p>}
      {!d.done && <MeasureLine m={d.measure} />}
      {d.notes && <p class="stop-notes">{d.notes}</p>}
      {d.steps.length > 0 && (
        <section class="path-tasks"><h4>Steps<button type="button" class="link" onClick={() => { const was = d.steps; stepsToTasks(m.id); toast(was.length === 1 ? 'Now a task' : `${was.length} steps are now tasks`); }}>Turn into tasks</button></h4>
          <div class="steps">{d.steps.map(s => <label key={s.id}><input type="checkbox" checked={s.done} onChange={e => setStep(m.id, s.id, e.currentTarget.checked)} /><span>{s.text}</span></label>)}</div></section>
      )}
      <TaskList at={m.id} name={d.title} />
      {(inner.length > 0 || split) && <section class="path-tasks"><h4>Milestones inside</h4><Route g={g} parent={m} show={show} edit={edit} /></section>}
      <TaggedNotes id={m.id} quiet />
      <div class="stop-extras"><Clips id={m.id} />{!inner.length && !split && <button type="button" class="chip" onClick={() => setSplit(true)}><Icon of="route" size={14} />Milestones inside</button>}</div>
    </section>
  );
};
