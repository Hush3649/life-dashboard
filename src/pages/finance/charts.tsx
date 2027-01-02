/** Charts drawn as plain SVG. Colours come from the theme: the accent for the thing being looked at, grey for what it is compared with. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { fmtFull, fmtShort, fromDay, type Day } from '../../core/dates';
import { money, pounds, type Pence } from './money';

const useWidth = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current!;
    const o = new ResizeObserver(() => setW(el.clientWidth));
    o.observe(el);
    setW(el.clientWidth);
    return () => o.disconnect();
  }, []);
  return [ref, w] as const;
};
/** Round steps that cover lo..hi and always include zero. */
export const ticks = (lo: number, hi: number, want = 4): number[] => {
  lo = Math.min(0, lo); hi = Math.max(0, hi);
  if (hi === lo) hi = lo + 10000;
  const raw = (hi - lo) / want, mag = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(100, [1, 2, 5, 10].map(m => m * mag).find(s => s >= raw)!);
  const out: number[] = [];
  for (let v = Math.floor(lo / step) * step; v < hi + step - 1e-6; v += step) out.push(v);
  return out;
};
const FULL = 220, H = FULL, TOP = 14, LEFT = 58, BOTTOM = 26;
const Key = ({ items }: { items: { name: string; cls: string }[] }) => <p class="chart-key">{items.map(i => <span key={i.name}><i class={i.cls} />{i.name}</span>)}</p>;

export interface Line { name: string; points: Pence[] }
/** Money over time. Stepped, because a balance jumps on the day something happens. The first line is the main one. */
export const LineChart = ({ lines, label, x, xFull, marks = [], stepped = true, height: H = FULL }: { lines: Line[]; label: string; x: (i: number) => string; xFull?: (i: number) => string; marks?: { at: number; name: string }[]; stepped?: boolean; height?: number }) => {
  const [ref, w] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const n = Math.max(...lines.map(l => l.points.length));
  const all = lines.flatMap(l => l.points);
  const ys = ticks(Math.min(...all), Math.max(...all));
  const lo = ys[0], hi = ys.at(-1)!;
  const px = (i: number) => LEFT + (n > 1 ? (i / (n - 1)) * (w - LEFT - 10) : 0);
  const py = (v: number) => TOP + (1 - (v - lo) / (hi - lo)) * (H - TOP - BOTTOM);
  const path = (p: Pence[]) => p.map((v, i) => (i === 0 ? `M${px(0)} ${py(v)}` : stepped ? `H${px(i).toFixed(1)}V${py(v).toFixed(1)}` : `L${px(i).toFixed(1)} ${py(v).toFixed(1)}`)).join('');
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((w - LEFT) / 84))));
  const pick = (e: PointerEvent) => {
    const b = ref.current!.getBoundingClientRect();
    setAt(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - b.left - LEFT) / (w - LEFT - 10)) * (n - 1)))));
  };
  const key = (e: KeyboardEvent) => {
    const d = { ArrowLeft: -1, ArrowRight: 1, PageUp: -7, PageDown: 7 }[e.key];
    if (d) { e.preventDefault(); setAt(Math.max(0, Math.min(n - 1, (at ?? (d > 0 ? -1 : n)) + d))); }
    if (e.key === 'Escape') setAt(null);
  };
  const here = at !== null ? marks.filter(m => m.at === at).map(m => m.name) : [];
  return (
    <figure class="chart">
      {lines.length > 1 && <Key items={lines.map((l, i) => ({ name: l.name, cls: i ? 'line-2' : 'line-1' }))} />}
      <div class="plot" style={{ height: `${H}px` }} ref={ref} tabIndex={0} role="group" aria-label={`${label}. Use the left and right arrow keys to read it.`} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(null)} onKeyDown={key} onBlur={() => setAt(null)}>
        {w > 0 && (
          <svg width={w} height={H} aria-hidden="true">
            {ys.map(v => <g key={v}><line class={v === 0 ? 'axis' : 'grid'} x1={LEFT} x2={w - 10} y1={Math.round(py(v)) + 0.5} y2={Math.round(py(v)) + 0.5} /><text x={LEFT - 8} y={py(v) + 4} text-anchor="end">{pounds(v)}</text></g>)}
            {[...Array(n).keys()].filter(i => i % every === 0 && px(i) < w - 24).map(i => <text key={i} x={px(i)} y={H - 6} text-anchor={i ? 'middle' : 'start'}>{x(i)}</text>)}
            <defs><linearGradient id="fin-fade" x1="0" x2="0" y1="0" y2="1"><stop class="fin-stop" stop-opacity=".3" /><stop class="fin-stop" offset="1" stop-opacity="0" /></linearGradient></defs>
            {lines[0]?.points.length > 1 && <path class="area-1" d={`${path(lines[0].points)}L${px(lines[0].points.length - 1)} ${py(0)}L${px(0)} ${py(0)}Z`} />}
            {[...lines].reverse().map((l, i) => <path key={l.name} class={i === lines.length - 1 ? 'line-1' : 'line-2'} d={path(l.points)} />)}
            {marks.map(m => <circle key={`${m.at}${m.name}`} class="mark" cx={px(m.at)} cy={py(lines[0].points[m.at] ?? 0)} r={4.5} />)}
            {at !== null && <><line class="cross" x1={px(at)} x2={px(at)} y1={TOP} y2={H - BOTTOM} />{lines.map((l, i) => l.points[at] !== undefined && <circle key={l.name} class={`dot ${i ? 'two' : ''}`} cx={px(at)} cy={py(l.points[at])} r={5.5} />)}</>}
          </svg>
        )}
        {at !== null && (
          <div class="tip" role="status" style={px(at) > w / 2 ? { right: `${w - px(at) + 12}px` } : { left: `${px(at) + 12}px` }}>
            <small>{(xFull ?? x)(at)}</small>
            {lines.map((l, i) => l.points[at] !== undefined && <p key={l.name}><i class={i ? 'line-2' : 'line-1'} /><b>{money(l.points[at])}</b>{lines.length > 1 && <span>{l.name}</span>}</p>)}
            {here.map(h => <small key={h}>{h}</small>)}
          </div>
        )}
      </div>
    </figure>
  );
};
export const BalanceChart = ({ from, lines, marks, label, height }: { height?: number; from: Day; lines: Line[]; marks?: { at: number; name: string }[]; label: string }) => {
  const day = (i: number) => { const d = fromDay(from); d.setDate(d.getDate() + i); return d; };
  const iso = (i: number) => { const d = day(i); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  return <LineChart height={height} lines={lines} marks={marks} label={label} x={i => fmtShort(iso(i))} xFull={i => fmtFull(iso(i))} />;
};

export interface Bar { label: string; full: string; in: Pence; out: Pence; note?: string }
/** Money in beside money out, for each period. */
export const InOutChart = ({ bars, pick }: { bars: Bar[]; pick?: (i: number) => void }) => {
  const [ref, w] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const ys = ticks(Math.min(...bars.flatMap(b => [b.in, b.out])), Math.max(...bars.flatMap(b => [b.in, b.out])));
  const lo = ys[0], hi = ys.at(-1)!, band = (w - LEFT) / bars.length, size = Math.max(4, Math.min(24, band * 0.34));
  const py = (v: number) => TOP + (1 - (v - lo) / (hi - lo)) * (H - TOP - BOTTOM);
  const col = (v: Pence, x: number, cls: string) => <rect class={cls} x={x} width={size} rx={Math.min(5, size / 3)} y={Math.min(py(0), py(v))} height={Math.max(v ? 2 : 0, Math.abs(py(0) - py(v)))} />;
  const skip = Math.ceil(54 / band);
  return (
    <figure class="chart">
      <Key items={[{ name: 'Money in', cls: 'bar-in' }, { name: 'Money out', cls: 'bar-out' }]} />
      <div class="plot" ref={ref} onPointerLeave={() => setAt(null)}>
        {w > 0 && (
          <svg width={w} height={H}>
            {ys.map(v => <g key={v}><line class={v === 0 ? 'axis' : 'grid'} x1={LEFT} x2={w} y1={Math.round(py(v)) + 0.5} y2={Math.round(py(v)) + 0.5} /><text x={LEFT - 8} y={py(v) + 4} text-anchor="end">{pounds(v)}</text></g>)}
            {bars.map((b, i) => {
              const mid = LEFT + band * (i + 0.5);
              return (
                <g key={b.full} class={`band ${at === i ? 'on' : ''}`} tabIndex={0} role={pick ? 'button' : 'img'} aria-label={`${b.full}: ${money(b.in)} in, ${money(b.out)} out${b.note ? `. ${b.note}` : ''}`}
                  onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} onClick={() => pick?.(i)} onKeyDown={e => { if (e.key === 'Enter') pick?.(i); }}>
                  <rect class="hit" x={LEFT + band * i} y={TOP} width={band} height={H - TOP - BOTTOM} />
                  {col(b.in, mid - size - 1, 'bar-in')}{col(b.out, mid + 1, 'bar-out')}
                  {(bars.length - 1 - i) % skip === 0 && <text x={mid} y={H - 6} text-anchor="middle">{b.label}</text>}
                </g>
              );
            })}
          </svg>
        )}
        {at !== null && bars[at] && (
          <div class="tip" style={at >= bars.length / 2 ? { right: `${w - (LEFT + band * at) + 6}px` } : { left: `${LEFT + band * (at + 1) + 6}px` }}>
            <small>{bars[at].full}</small><p><i class="bar-in" /><b>{money(bars[at].in)}</b><span>in</span></p><p><i class="bar-out" /><b>{money(bars[at].out)}</b><span>out</span></p>{bars[at].note && <small>{bars[at].note}</small>}
          </div>
        )}
      </div>
    </figure>
  );
};
/** One amount for each period, with the average of the whole ones. A faint bar is not finished. */
export const StepChart = ({ bars, label }: { bars: { label: string; full: string; value: Pence; faint?: boolean }[]; label: string }) => {
  const [ref, w] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const ys = ticks(Math.min(...bars.map(b => b.value)), Math.max(...bars.map(b => b.value))), lo = ys[0], hi = ys.at(-1)!;
  const band = (w - LEFT) / bars.length, size = Math.max(6, Math.min(44, band * 0.6)), skip = Math.ceil(54 / band);
  const py = (v: number) => TOP + (1 - (v - lo) / (hi - lo)) * (H - TOP - BOTTOM), ends = bars.filter(b => !b.faint), mean = ends.length > 1 ? ends.reduce((n, b) => n + b.value, 0) / ends.length : null;
  return (
    <figure class="chart" role="group" aria-label={label}>
      <div class="plot" ref={ref} onPointerLeave={() => setAt(null)}>
        {w > 0 && <svg width={w} height={H}>
          {ys.map(v => <g key={v}><line class={v === 0 ? 'axis' : 'grid'} x1={LEFT} x2={w} y1={Math.round(py(v)) + 0.5} y2={Math.round(py(v)) + 0.5} /><text x={LEFT - 8} y={py(v) + 4} text-anchor="end">{pounds(v)}</text></g>)}
          {bars.map((b, i) => { const mid = LEFT + band * (i + 0.5); return (
            <g key={b.full} class={`band ${at === i ? 'on' : ''}`} tabIndex={0} role="img" aria-label={`${b.full}: ${money(b.value)}${b.faint ? ' so far' : ''}`} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)}>
              <rect class="hit" x={LEFT + band * i} y={TOP} width={band} height={H - TOP - BOTTOM} />
              <rect class={`bar-in ${b.faint ? 'faint' : ''}`} x={mid - size / 2} width={size} rx={Math.min(5, size / 3)} y={Math.min(py(0), py(b.value))} height={Math.max(b.value ? 2 : 0, Math.abs(py(0) - py(b.value)))} />
              {(bars.length - 1 - i) % skip === 0 && <text x={mid} y={H - 6} text-anchor="middle">{b.label}</text>}
            </g>); })}
          {mean !== null && <line class="mean" x1={LEFT} x2={w} y1={py(mean)} y2={py(mean)} />}
        </svg>}
        {at !== null && bars[at] && <div class="tip" style={at >= bars.length / 2 ? { right: `${w - (LEFT + band * at) + 6}px` } : { left: `${LEFT + band * (at + 1) + 6}px` }}><small>{bars[at].full}{bars[at].faint ? ', so far' : ''}</small><p><b>{money(bars[at].value)}</b></p></div>}
      </div>
    </figure>
  );
};
