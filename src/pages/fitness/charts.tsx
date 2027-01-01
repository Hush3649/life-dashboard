/** Small charts. One series each, so colour never has to tell things apart. Every chart has its numbers in a table too. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { daysBetween, fmtShort, type Day } from '../../core/dates';
import type { Point } from './goals';

const useWidth = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setW(Math.floor(el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
};
/** Round axis steps covering lo..hi. */
export const ticks = (lo: number, hi: number, n = 4): number[] => {
  const span = hi - lo || 1, raw = span / n, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw * 0.999)!;
  const out: number[] = [];
  for (let v = Math.floor(lo / step + 1e-9) * step; ; v += step) { out.push(+v.toFixed(6)); if (v >= hi - step * 1e-6) return out; }
};

/** A ring of pixel blocks that fills clockwise. Extra past the target is said in words, not drawn. */
const BLOCKS = 24;
export const Ring = ({ label, value, target, show, limit, onClick, note }: { label: string; value: number | null; target: number; show: (n: number) => string; limit?: boolean; onClick: () => void; note?: string }) => {
  const part = value === null ? 0 : value / target;
  const on = part <= 0 ? 0 : part >= 1 ? BLOCKS : Math.min(BLOCKS - 1, Math.max(1, Math.round(part * BLOCKS)));
  const over = !!limit && part > 1.05;
  const state = over ? `${show(value! - target)} over` : part >= 1 ? 'Target reached' : note;
  return (
    <button type="button" class={`fit-ring ${over ? 'over' : part >= 1 ? 'full' : ''}`} onClick={onClick}
      aria-label={`${label}: ${value === null ? 'nothing logged' : show(value)} of ${show(target)}.${state ? ` ${state}.` : ''}`}>
      <span class="fit-ring-art">
        <svg viewBox="0 0 64 64" shape-rendering="crispEdges" aria-hidden="true">
          {Array.from({ length: BLOCKS }, (_, i) => {
            const a = (i / BLOCKS) * 2 * Math.PI - Math.PI / 2;
            return <rect key={i} class={i < on ? 'on' : ''} style={{ transitionDelay: `${i * 12}ms` }} x={Math.round(32 + 27 * Math.cos(a)) - 2.5} y={Math.round(32 + 27 * Math.sin(a)) - 2.5} width={5} height={5} />;
          })}
        </svg>
        <span><b>{value === null ? '–' : show(value)}</b><small>of {show(target)}</small></span>
      </span>
      <strong>{label}</strong>
      <small>{state ?? '\u00a0'}</small>
    </button>
  );
};

const Table = ({ name, points, show }: { name: string; points: Point[]; show: (n: number) => string }) => (
  <details class="fit-table"><summary>Show as a table</summary>
    <div><table><thead><tr><th>Date</th><th>{name}</th></tr></thead>
      <tbody>{[...points].reverse().map(p => <tr key={p.day}><td>{fmtShort(p.day)}</td><td>{show(p.value)}</td></tr>)}</tbody></table></div>
  </details>
);
const Tip = ({ x, w, children }: { x: number; w: number; children: ComponentChildren }) => <div class="fit-tip" style={x > w / 2 ? { right: `${w - x + 10}px` } : { left: `${x + 10}px` }}>{children}</div>;
const arrows = (n: number, at: number | null, set: (i: number | null) => void) => (e: KeyboardEvent) => {
  const i = at ?? n - 1;
  const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: n - 1 }[e.key];
  if (to !== undefined) { e.preventDefault(); set(Math.max(0, Math.min(n - 1, to))); }
  if (e.key === 'Escape') set(null);
};
const H = 200, TOP = 14, LOW = 24;

/** `dots` are the readings; the line is `line`, or the readings joined up. */
export const LineChart = ({ name, dots, line, goal, show, axis = show }: { name: string; dots: Point[]; line?: Point[]; goal?: { value: number; label: string }; show: (n: number) => string; axis?: (n: number) => string }) => {
  const [ref, w] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const path = line ?? dots;
  const all = [...dots, ...path].map(p => p.value).concat(goal ? [goal.value] : []);
  const ys = ticks(Math.min(...all), Math.max(...all));
  const lo = ys[0], hi = ys.at(-1)!;
  const left = 8 + Math.max(...ys.map(y => axis(y).length)) * 7;
  const first = dots[0].day, span = Math.max(1, daysBetween(first, dots.at(-1)!.day));
  const X = (d: Day) => left + 8 + (daysBetween(first, d) / span) * (w - left - 24);
  const Y = (v: number) => TOP + (1 - (v - lo) / (hi - lo || 1)) * (H - TOP - LOW);
  const near = (e: PointerEvent) => {
    const x = e.clientX - ref.current!.getBoundingClientRect().left;
    setAt(dots.reduce((b, p, i) => (Math.abs(X(p.day) - x) < Math.abs(X(dots[b].day) - x) ? i : b), 0));
  };
  const i = at !== null && at < dots.length ? at : null;
  const last = path.at(-1)!;
  return (
    <div>
      <div class="fit-chart" ref={ref} tabIndex={0} role="group" aria-label={`${name}. ${dots.length} readings, latest ${show(dots.at(-1)!.value)}. Use the arrow keys to step through.`}
        onPointerMove={near} onPointerDown={near} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={arrows(dots.length, i, setAt)}>
        {w > 0 && (
          <svg width={w} height={H} aria-hidden="true">
            {ys.map(y => <g key={y}><line class="grid" x1={left} x2={w} y1={Y(y)} y2={Y(y)} /><text x={left - 6} y={Y(y) + 4} text-anchor="end">{axis(y)}</text></g>)}
            {goal && <g><line class="aim" x1={left} x2={w} y1={Y(goal.value)} y2={Y(goal.value)} /><text class="strong" x={left + 4} y={Y(goal.value) + (Y(goal.value) < 30 ? 15 : -6)}>{goal.label}</text></g>}
            <text x={X(first)} y={H - 4}>{fmtShort(first)}</text>
            {dots.length > 1 && <text x={w - 2} y={H - 4} text-anchor="end">{fmtShort(dots.at(-1)!.day)}</text>}
            {line && dots.map(p => <rect key={p.day} class="dot" x={X(p.day) - 2} y={Y(p.value) - 2} width={4} height={4} />)}
            <polyline class="path" points={path.map(p => `${X(p.day)},${Y(p.value)}`).join(' ')} />
            <rect class="end" x={X(last.day) - 5} y={Y(last.value) - 5} width={10} height={10} />
            {i !== null && <><line class="cross" x1={X(dots[i].day)} x2={X(dots[i].day)} y1={TOP} y2={H - LOW} /><rect class="end" x={X(dots[i].day) - 5} y={Y(dots[i].value) - 5} width={10} height={10} /></>}
          </svg>
        )}
        {i !== null && <Tip x={X(dots[i].day)} w={w}><b>{show(dots[i].value)}</b><small>{fmtShort(dots[i].day)}</small>{line && <small>7-day average {show(path[i].value)}</small>}</Tip>}
        <span class="sr-only" aria-live="polite">{i !== null && `${fmtShort(dots[i].day)}: ${show(dots[i].value)}`}</span>
      </div>
      <Table name={name} points={dots} show={show} />
    </div>
  );
};

export const BarChart = ({ name, bars, goal, show, axis = show, tip }: { name: string; bars: Point[]; goal?: { value: number; label: string }; show: (n: number) => string; axis?: (n: number) => string; tip?: (p: Point) => string }) => {
  const [ref, w] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const ys = ticks(0, Math.max(...bars.map(b => b.value), goal?.value ?? 0) || 1, 3);
  const hi = ys.at(-1)!;
  const left = 8 + Math.max(...ys.map(y => axis(y).length)) * 7;
  const slot = (w - left) / bars.length, bw = Math.max(2, Math.min(24, Math.floor(slot - 2)));
  const Y = (v: number) => Math.round(TOP + (1 - v / hi) * (H - TOP - LOW));
  const X = (i: number) => left + slot * i + slot / 2;
  const near = (e: PointerEvent) => setAt(Math.max(0, Math.min(bars.length - 1, Math.floor((e.clientX - ref.current!.getBoundingClientRect().left - left) / slot))));
  const i = at !== null && at < bars.length ? at : null;
  return (
    <div>
      {goal && <p class="fit-key"><i />{goal.label}</p>}
      <div class="fit-chart" ref={ref} tabIndex={0} role="group" aria-label={`${name}. Latest ${show(bars.at(-1)!.value)}. Use the arrow keys to step through.`}
        onPointerMove={near} onPointerDown={near} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={arrows(bars.length, i, setAt)}>
        {w > 0 && (
          <svg width={w} height={H} aria-hidden="true">
            {ys.map(y => <g key={y}><line class="grid" x1={left} x2={w} y1={Y(y)} y2={Y(y)} /><text x={left - 6} y={Y(y) + 4} text-anchor="end">{axis(y)}</text></g>)}
            {bars.map((b, n) => <rect key={b.day} class={`bar ${i === n ? 'hot' : ''}`} x={Math.round(X(n) - bw / 2)} y={Y(b.value)} width={bw} height={Y(0) - Y(b.value)} shape-rendering="crispEdges" />)}
            {goal && <g><line class="aim" x1={left} x2={w} y1={Y(goal.value)} y2={Y(goal.value)} /></g>}
            <text x={left} y={H - 4}>{fmtShort(bars[0].day)}</text><text x={w - 2} y={H - 4} text-anchor="end">{fmtShort(bars.at(-1)!.day)}</text>
          </svg>
        )}
        {i !== null && <Tip x={X(i)} w={w}><b>{tip && !bars[i].value ? tip(bars[i]) : show(bars[i].value)}</b><small>{fmtShort(bars[i].day)}</small>{tip && bars[i].value > 0 && <small>{tip(bars[i])}</small>}</Tip>}
        <span class="sr-only" aria-live="polite">{i !== null && `${fmtShort(bars[i].day)}: ${show(bars[i].value)}`}</span>
      </div>
      <Table name={name} points={bars.filter(b => b.value)} show={show} />
    </div>
  );
};
