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

/** A ring that fills clockwise. Extra past the target is said in words, not drawn. */
const ROUND = 2 * Math.PI * 27;
export const Ring = ({ label, value, target, show, limit, onClick, note, tone }: { label: string; value: number | null; target: number; show: (n: number) => string; limit?: boolean; onClick: () => void; note?: string; tone?: string }) => {
  const part = value === null ? 0 : value / target;
  const over = !!limit && part > 1.05;
  const state = over ? `${show(value! - target)} over` : part >= 1 ? 'Target reached' : note;
  return (
    <button type="button" class={`fit-ring ${over ? 'over' : part >= 1 ? 'full' : ''}`} onClick={onClick} style={tone ? { '--tone': `var(--fit-${tone})` } : undefined}
      aria-label={`${label}: ${value === null ? 'nothing logged' : show(value)} of ${show(target)}.${state ? ` ${state}.` : ''}`}>
      <span class="fit-ring-art">
        <svg viewBox="0 0 64 64" aria-hidden="true"><circle cx={32} cy={32} r={27} />{part > 0 && <circle class="on" cx={32} cy={32} r={27} stroke-dasharray={`${Math.min(1, part) * ROUND} ${ROUND}`} />}</svg>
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

/** `dots` are the readings; the line is `line`, or the readings joined up. `ahead` is a forecast, drawn dashed from today on. */
export const LineChart = ({ name, dots, line, ahead = [], goal, show, axis = show }: { name: string; dots: Point[]; line?: Point[]; ahead?: Point[]; goal?: { value: number; label: string }; show: (n: number) => string; axis?: (n: number) => string }) => {
  const [ref, w] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const path = line ?? dots, every = [...dots, ...ahead.slice(1)];
  const all = [...every, ...path].map(p => p.value).concat(goal ? [goal.value] : []);
  const ys = ticks(Math.min(...all), Math.max(...all));
  const lo = ys[0], hi = ys.at(-1)!;
  const left = 8 + Math.max(...ys.map(y => axis(y).length)) * 7;
  const first = every[0].day, final = every.at(-1)!.day, span = Math.max(1, daysBetween(first, final));
  const X = (d: Day) => left + 8 + (daysBetween(first, d) / span) * (w - left - 24);
  const Y = (v: number) => TOP + (1 - (v - lo) / (hi - lo || 1)) * (H - TOP - LOW);
  const near = (e: PointerEvent) => {
    const x = e.clientX - ref.current!.getBoundingClientRect().left;
    setAt(every.reduce((b, p, i) => (Math.abs(X(p.day) - x) < Math.abs(X(every[b].day) - x) ? i : b), 0));
  };
  const i = at !== null && at < every.length ? at : null, guess = i !== null && i >= dots.length;
  const last = path.at(-1)!, today = ahead.length > 1 ? X(ahead[0].day) : null;
  const points = (l: Point[]) => l.map(p => `${X(p.day)},${Y(p.value)}`).join(' ');
  return (
    <div>
      <div class="fit-chart" ref={ref} tabIndex={0} role="group" aria-label={`${name}. ${dots.length} readings, latest ${show(dots.at(-1)!.value)}.${ahead.length > 1 ? ` Forecast ${show(ahead.at(-1)!.value)} by ${fmtShort(final)}.` : ''} Use the arrow keys to step through.`}
        onPointerMove={near} onPointerDown={near} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={arrows(every.length, i, setAt)}>
        {w > 0 && (
          <svg width={w} height={H} aria-hidden="true">
            {ys.map(y => <g key={y}><line class="grid" x1={left} x2={w} y1={Y(y)} y2={Y(y)} /><text x={left - 6} y={Y(y) + 4} text-anchor="end">{axis(y)}</text></g>)}
            {goal && <g><line class="aim" x1={left} x2={w} y1={Y(goal.value)} y2={Y(goal.value)} /><text class="strong" x={left + 4} y={Y(goal.value) + (Y(goal.value) < 30 ? 15 : -6)}>{goal.label}</text></g>}
            {(today === null || today - X(first) > 60) && <text x={X(first)} y={H - 4}>{fmtShort(first)}</text>}
            {today !== null && w - today > 120 && <text x={today} y={H - 4} text-anchor={today - left < 40 ? 'start' : 'middle'}>Today</text>}
            {every.length > 1 && <text x={w - 2} y={H - 4} text-anchor="end">{fmtShort(final)}</text>}
            {line && dots.map(p => <circle key={p.day} class="dot" cx={X(p.day)} cy={Y(p.value)} r={2.5} />)}
            <polyline class="path" points={points(path)} />
            {ahead.length > 1 && <polyline class="path ahead" points={points(ahead)} />}
            <circle class="end" cx={X(last.day)} cy={Y(last.value)} r={5} />
            {i !== null && <><line class="cross" x1={X(every[i].day)} x2={X(every[i].day)} y1={TOP} y2={H - LOW} /><circle class="end" cx={X(every[i].day)} cy={Y(every[i].value)} r={5} /></>}
          </svg>
        )}
        {i !== null && <Tip x={X(every[i].day)} w={w}><b>{show(every[i].value)}</b><small>{fmtShort(every[i].day)}{guess && ', forecast'}</small>{line && !guess && <small>7-day average {show(path[i].value)}</small>}</Tip>}
        <span class="sr-only" aria-live="polite">{i !== null && `${fmtShort(every[i].day)}: ${show(every[i].value)}${guess ? ', forecast' : ''}`}</span>
      </div>
      <Table name={name} points={dots} show={show} />
    </div>
  );
};

/** A bar with its top corners rounded, standing flat on the axis. */
const bar = (x: number, y: number, w: number, h: number) => { const r = Math.min(4, w / 2, h); return `M${x},${y + h}v${r - h}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}v${h - r}z`; };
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
            {bars.map((b, n) => b.value > 0 && <path key={b.day} class={`bar ${i === n ? 'hot' : ''}`} d={bar(Math.round(X(n) - bw / 2), Y(b.value), bw, Y(0) - Y(b.value))} />)}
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

export interface EnergyDay { day: Day; burnt: number | null; expected: boolean; eaten: number | null }
/** Burnt as bars, faded where it is still a forecast, with eaten as a marker across each day. */
export const EnergyChart = ({ days, today }: { days: EnergyDay[]; today: Day }) => {
  const [ref, w] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const num = (n: number) => Math.round(n).toLocaleString('en-GB');
  const ys = ticks(0, Math.max(1000, ...days.flatMap(d => [d.burnt ?? 0, d.eaten ?? 0])), 3), hi = ys.at(-1)!, left = 48;
  const slot = (w - left) / days.length, bw = Math.max(3, Math.min(22, Math.floor(slot - 3)));
  const X = (i: number) => left + slot * i + slot / 2, Y = (v: number) => Math.round(TOP + (1 - v / hi) * (H - TOP - LOW));
  const near = (e: PointerEvent) => setAt(Math.max(0, Math.min(days.length - 1, Math.floor((e.clientX - ref.current!.getBoundingClientRect().left - left) / slot))));
  const i = at !== null && at < days.length ? at : null, now = days.findIndex(d => d.day === today);
  const say = (d: EnergyDay) => [d.burnt === null ? 'Burnt not known' : `${d.expected ? 'Expected to burn' : 'Burnt'} ${num(d.burnt)}`, d.eaten === null ? (d.day > today ? '' : 'No food logged') : `Ate ${num(d.eaten)}`].filter(Boolean);
  return (
    <div>
      <p class="fit-legend"><span><i class="burnt" />Burnt</span><span><i class="burnt soft" />Expected</span><span><i class="eaten" />Eaten</span></p>
      <div class="fit-chart" ref={ref} tabIndex={0} role="group" aria-label="Calories burnt and eaten each day, with the week ahead. Use the arrow keys to step through."
        onPointerMove={near} onPointerDown={near} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={arrows(days.length, i ?? now, setAt)}>
        {w > 0 && (
          <svg width={w} height={H} aria-hidden="true">
            {ys.map(y => <g key={y}><line class="grid" x1={left} x2={w} y1={Y(y)} y2={Y(y)} /><text x={left - 6} y={Y(y) + 4} text-anchor="end">{num(y)}</text></g>)}
            {i !== null && <rect class="band" x={X(i) - slot / 2} y={TOP} width={slot} height={H - LOW - TOP} />}
            {days.map((d, n) => d.burnt ? <path key={d.day} class={`burnt ${d.expected ? 'soft' : ''}`} d={bar(Math.round(X(n) - bw / 2), Y(d.burnt), bw, Y(0) - Y(d.burnt))} /> : null)}
            {days.map((d, n) => d.eaten !== null && <rect key={d.day} class="eaten" x={Math.round(X(n) - bw / 2) - 2} y={Y(d.eaten) - 3} width={bw + 4} height={6} rx={3} />)}
            <text x={left} y={H - 4}>{fmtShort(days[0].day)}</text>{now > 2 && now < days.length - 3 && <text class="strong" x={X(now)} y={H - 4} text-anchor="middle">Today</text>}<text x={w - 2} y={H - 4} text-anchor="end">{fmtShort(days.at(-1)!.day)}</text>
          </svg>
        )}
        {i !== null && <Tip x={X(i)} w={w}><b>{fmtShort(days[i].day)}</b>{say(days[i]).map(x => <small key={x}>{x}</small>)}</Tip>}
        <span class="sr-only" aria-live="polite">{i !== null && `${fmtShort(days[i].day)}: ${say(days[i]).join('. ')}`}</span>
      </div>
      <details class="fit-table"><summary>Show as a table</summary><div><table><thead><tr><th>Date</th><th>Burnt</th><th>Eaten</th></tr></thead>
        <tbody>{[...days].reverse().map(d => <tr key={d.day}><td>{fmtShort(d.day)}</td><td>{d.burnt === null ? '–' : `${num(d.burnt)}${d.expected ? ' expected' : ''}`}</td><td>{d.eaten === null ? '–' : num(d.eaten)}</td></tr>)}</tbody></table></div></details>
    </div>
  );
};
/** One reading along an exercise: pace, heart rate or height. Every chart on the page shares the same spot. */
export const TrackChart = ({ name, x, y, at, setAt, show, axis = show, xShow, flip, tone }: { name: string; x: number[]; y: (number | null)[]; at: number | null; setAt: (i: number | null) => void; show: (n: number) => string; axis?: (n: number) => string; xShow: (n: number) => string; flip?: boolean; tone: string }) => {
  const [ref, w] = useWidth();
  const h = 130, real = y.filter((v): v is number => v !== null), sorted = [...real].sort((a, b) => a - b);
  // A moment stood at a crossing should not squash the rest of the line.
  const cut = (q: number) => sorted[Math.round((sorted.length - 1) * q)];
  const ys = ticks(cut(flip ? 0.005 : 0), cut(flip ? 0.97 : 1), 3), lo = ys[0], hi = ys.at(-1)!, left = 52, end = x.at(-1) || 1;
  const X = (v: number) => left + (v / end) * (w - left - 6);
  const Y = (v: number) => { const p = (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo || 1); return 8 + (flip ? p : 1 - p) * (h - 30); };
  const near = (e: PointerEvent) => {
    const to = ((e.clientX - ref.current!.getBoundingClientRect().left - left) / (w - left - 6)) * end;
    let a = 0, b = x.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (x[m] < to) a = m; else b = m; }
    setAt(to - x[a] < x[b] - to ? a : b);
  };
  const pts = y.flatMap((v, i) => (v === null ? [] : [`${X(x[i]).toFixed(1)},${Y(v).toFixed(1)}`]));
  const v = at !== null ? y[at] : null;
  return (
    <div class="fit-track-chart" style={{ '--tone': `var(--fit-${tone})` }}>
      <p><b>{name}</b><span>{v !== null && at !== null ? `${show(v)} at ${xShow(x[at])}` : ''}</span></p>
      <div class="fit-chart" ref={ref} tabIndex={0} role="group" aria-label={`${name}, from ${show(Math.min(...real))} to ${show(Math.max(...real))}. Use the arrow keys to step along.`}
        onPointerMove={near} onPointerDown={near} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={arrows(x.length, at ?? 0, i => setAt(i))}>
        {w > 0 && (
          <svg width={w} height={h} aria-hidden="true">
            {ys.map(t => <g key={t}><line class="grid" x1={left} x2={w} y1={Y(t)} y2={Y(t)} /><text x={left - 8} y={Y(t) + 4} text-anchor="end">{axis(t)}</text></g>)}
            {pts.length > 1 && <polygon class="fill" points={`${pts[0].split(',')[0]},${h - 22} ${pts.join(' ')} ${pts.at(-1)!.split(',')[0]},${h - 22}`} />}
            <polyline class="path" points={pts.join(' ')} />
            <text x={left} y={h - 4}>{xShow(0)}</text><text x={w - 2} y={h - 4} text-anchor="end">{xShow(end)}</text>
            {at !== null && <><line class="cross" x1={X(x[at])} x2={X(x[at])} y1={8} y2={h - 22} />{v !== null && <circle class="end" cx={X(x[at])} cy={Y(v)} r={5} />}</>}
          </svg>
        )}
      </div>
    </div>
  );
};
