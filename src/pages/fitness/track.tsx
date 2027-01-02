/** One exercise in full: its route, charts along the way, splits and best times. */
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { fmtFull, fmtWeekday, today } from '../../core/dates';
import { Icon } from '../../core/icons';
import { setSetting, setting } from '../../core/settings';
import type { Rec } from '../../core/store';
import { LiftsAgainst, RunAgainst } from './against';
import { TrackChart } from './charts';
import { fmtMins, fmtNum, fmtPace, fmtSecs, pace, profile, setText, SPORTS, trackOf, tracks, volume, workingSets, workouts, type Track, type Workout } from './data';
import { topRate, ZONES } from './energy';

type LatLng = [number, number];
/** Reads Google's encoded polyline format, which fit.ts writes. */
export const decodeLine = (s: string): LatLng[] => {
  const out: LatLng[] = [], now = [0, 0];
  for (let i = 0; i < s.length;) {
    for (const k of [0, 1]) {
      let n = 0, mul = 1, b: number;
      do { b = s.charCodeAt(i++) - 63; n += (b & 31) * mul; mul *= 32; } while (b >= 32);
      now[k] += n % 2 ? -(n + 1) / 2 : n / 2;
    }
    out.push([now[0] / 1e5, now[1] / 1e5]);
  }
  return out;
};
/** Map position at zoom 0, where the whole world is 256 across. */
const project = ([la, lo]: LatLng): [number, number] => { const s = Math.sin((la * Math.PI) / 180); return [256 * (lo / 360 + 0.5), 256 * (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI))]; };
const box = (p: [number, number][]) => { const x = p.map(q => q[0]), y = p.map(q => q[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };

/** The shape of a route on its own, for a list. */
export const RouteShape = ({ line }: { line: string }) => {
  const d = useMemo(() => {
    const p = decodeLine(line).filter((_, i) => i % 4 === 0).map(project), [x0, y0, x1, y1] = box(p), k = 40 / (Math.max(x1 - x0, y1 - y0) || 1);
    return p.map(q => `${(24 + (q[0] - (x0 + x1) / 2) * k).toFixed(1)},${(24 + (q[1] - (y0 + y1) / 2) * k).toFixed(1)}`).join(' ');
  }, [line]);
  return <svg class="fit-shape" viewBox="0 0 48 48" aria-hidden="true"><polyline points={d} /></svg>;
};

/** Street pictures come from OpenStreetMap, whose rules ask for the credit, its address, and nothing fetched that is not on screen. */
const TILES = 'https://tile.openstreetmap.org';
const RouteMap = ({ track, at }: { track: Track; at: number | null }) => {
  const streets = setting('mapStreets');
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const pts = useMemo(() => decodeLine(track.line).map(project), [track.line]);
  const [x0, y0, x1, y1] = box(pts);
  const [view, setView] = useState({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, in: 0 });
  useLayoutEffect(() => {
    const el = ref.current!, ro = new ResizeObserver(() => setSize([el.clientWidth, el.clientHeight]));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [w, h] = size;
  const fit = Math.min(17, Math.log2(Math.min((w - 48) / (x1 - x0 || 1e-9), (h - 48) / (y1 - y0 || 1e-9))));
  const zoom = Math.min(19, (Number.isFinite(fit) ? fit : 14) + view.in), k = 2 ** zoom;
  const S = ([x, y]: [number, number]): [number, number] => [(x - view.x) * k + w / 2, (y - view.y) * k + h / 2];
  const drag = useRef<{ x: number; y: number } | null>(null);
  const move = (e: PointerEvent) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
    drag.current = { x: e.clientX, y: e.clientY };
    // The route cannot be dragged right off the map.
    setView(v => ({ ...v, x: Math.max(x0, Math.min(x1, v.x - dx / k)), y: Math.max(y0, Math.min(y1, v.y - dy / k)) }));
  };
  const closer = () => {
    // The middle of a loop is empty, so the first step in goes to the nearest bit of the route.
    const near = (p: [number, number]) => Math.hypot(p[0] - view.x, p[1] - view.y), to = view.in ? null : pts[at ?? -1] ?? pts.reduce((a, b) => (near(b) < near(a) ? b : a));
    setView({ x: to?.[0] ?? view.x, y: to?.[1] ?? view.y, in: view.in + 1 });
  };
  const tiles = [];
  if (streets && w) {
    const z = Math.max(0, Math.min(19, Math.ceil(zoom - 0.25))), side = 256 * 2 ** (zoom - z), n = 2 ** z;
    const [ox, oy] = S([0, 0]);
    for (let x = Math.floor(-ox / side); x * side + ox < w; x++) for (let y = Math.floor(-oy / side); y * side + oy < h; y++) {
      if (x < 0 || y < 0 || x >= n || y >= n) continue;
      tiles.push(<img key={`${z}/${x}/${y}`} alt="" draggable={false} src={`${TILES}/${z}/${x}/${y}.png`} style={{ left: `${x * side + ox}px`, top: `${y * side + oy}px`, width: `${side + 0.5}px`, height: `${side + 0.5}px` }} />);
    }
  }
  const line = pts.map(p => S(p).map(n => n.toFixed(1)).join(',')).join(' ');
  const a = S(pts[0]), b = S(pts.at(-1)!), here = at !== null && pts[at] ? S(pts[at]) : null;
  return (
    <div class="fit-mapbox">
      <div class={`fit-map ${view.in ? 'near' : ''} ${streets ? 'streets' : ''}`} ref={ref} role="img" aria-label="The route"
        onPointerDown={e => { if (e.pointerType === 'mouse' || view.in) { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); } }} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
        <div class="fit-tiles">{tiles}</div>
        {w > 0 && <svg width={w} height={h} aria-hidden="true">
          <polyline class="under" points={line} /><polyline class="route" points={line} />
          <circle class="finish" cx={b[0]} cy={b[1]} r={6} /><circle class="start" cx={a[0]} cy={a[1]} r={6} />
          {here && <circle class="here" cx={here[0]} cy={here[1]} r={8} />}
        </svg>}
        {streets && <a class="fit-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>}
      </div>
      <div class="fit-zoom"><button type="button" aria-label="Closer" disabled={zoom >= 18.5} onClick={closer}>+</button><button type="button" aria-label="Further away" disabled={view.in <= 0} onClick={() => setView(view.in <= 1 ? { x: (x0 + x1) / 2, y: (y0 + y1) / 2, in: 0 } : { ...view, in: view.in - 1 })}>−</button></div>
      {streets ? <p class="muted fit-mapnote">Start is green, finish is red. <button type="button" class="link" onClick={() => setSetting('mapStreets', false)}>Hide the streets</button></p>
        : <p class="muted fit-mapnote">This is the route on its own, and it stays in your dashboard. Showing streets fetches map pictures of this area from OpenStreetMap, so they could tell which area you look at, but they never get your route. <button type="button" class="link" onClick={() => setSetting('mapStreets', true)}>Show streets</button></p>}
    </div>
  );
};

const NAMES: [string, string][] = [['400', '400 m'], ['1000', '1 km'], ['1609', '1 mile'], ['5000', '5 km'], ['10000', '10 km'], ['21097', 'Half marathon']];
/** Seconds a km at each point, over the half minute around it. Null while standing still. */
export const paceAlong = (t: number[], d: number[]): (number | null)[] => t.map((now, i) => {
  let a = i, b = i;
  while (a > 0 && now - t[a] < 15) a--;
  while (b < t.length - 1 && t[b] - now < 15) b++;
  const m = d[b] - d[a];
  return m > 5 ? Math.min(1800, ((t[b] - t[a]) / m) * 1000) : null;
});
/** Seconds spent in each heart rate zone. */
export const inZones = (t: number[], hr: number[], top: number): number[] => {
  const out = ZONES.map(() => 0);
  for (let i = 1; i < t.length; i++) { const z = ZONES.findLastIndex(([, from]) => hr[i] >= from * top); if (z >= 0) out[z] += t[i] - t[i - 1]; }
  return out;
};
const Bar = ({ part }: { part: number }) => <span class="fit-bar"><i style={{ width: `${Math.max(2, Math.min(100, part * 100))}%` }} /></span>;
const Stat = ({ name, children }: { name: string; children: ComponentChildren }) => <p><small>{name}</small><b>{children}</b></p>;

export const WorkoutView = ({ w, back, edit, see }: { w: Rec<Workout>; back: () => void; edit: () => void; see: (id: string) => void }) => {
  const d = w.data, track = trackOf(w), t = today.value;
  const [at, setAt] = useState<number | null>(null);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { top.current?.scrollIntoView({ block: 'nearest' }); top.current?.focus({ preventScroll: true }); }, [w.id]);
  const along = useMemo(() => (track?.d ? paceAlong(track.t, track.d) : null), [track]);
  const wheels = d.sport === 'cycle', speed = (s: number) => `${fmtNum(3600 / s, 1)} km/h`;
  const each = d.km && track?.moving ? track.moving / d.km : pace(d);
  const x = track ? track.d ?? track.t : [], xShow = (n: number) => (track?.d ? `${fmtNum(n / 1000, 2)} km` : fmtSecs(n));
  const seen = Math.max(0, ...tracks.all.map(r => r.data.hrMax ?? 0)), highest = topRate(profile(), seen, t);
  const zones = track?.hr && highest ? inZones(track.t, track.hr, highest) : null, zoneSum = zones?.reduce((a, b) => a + b, 0) ?? 0;
  // The best of every exercise of this kind up to and including this one.
  const before = workouts.all.filter(r => r.id !== w.id && r.data.sport === d.sport && r.data.day <= d.day).map(trackOf);
  const bests = NAMES.flatMap(([m, name]) => { const s = track?.best?.[m]; if (!s) return []; const old = before.flatMap(b => b?.best?.[m] ?? []); return [{ name, s, top: old.length > 0 && s <= Math.min(...old) }]; });
  const quick = track?.splits.length ? Math.min(...track.splits.map(s => s.secs / s.km)) : 0;
  const sets = d.exercises.reduce((n, e) => n + workingSets(e).length, 0);
  return (
    <article class="fit-view" ref={top} tabIndex={-1}>
      <div class="fit-head"><button type="button" class="btn" onClick={back}><Icon of="left" size={14} />Back</button><button type="button" class="btn" onClick={edit}>Edit</button></div>
      <header><h2>{d.title}</h2><p class="muted">{SPORTS[d.sport]}, {fmtWeekday(d.day)} {fmtFull(d.day)}{d.time && ` at ${d.time}`}</p></header>
      {track?.line && <RouteMap track={track} at={at} />}
      <section class="card fit-stats">
        {d.km && <Stat name="Distance">{fmtNum(d.km, 2)} km</Stat>}
        {(track?.moving || d.minutes) && <Stat name={track ? 'Moving time' : 'Time'}>{track ? fmtSecs(track.moving) : fmtMins(d.minutes!)}</Stat>}
        {each && <Stat name={wheels ? 'Average speed' : 'Average pace'}>{wheels ? speed(each) : fmtPace(each)}</Stat>}
        {d.kcal && <Stat name="Calories burnt">{fmtNum(d.kcal)}</Stat>}
        {d.hr && <Stat name="Average heart rate">{d.hr} bpm</Stat>}
        {track?.hrMax && <Stat name="Highest heart rate">{track.hrMax} bpm</Stat>}
        {track?.up != null && track.line && <Stat name="Climb">{fmtNum(track.up)} m</Stat>}
        {track?.cadence && ['run', 'walk', 'cycle'].includes(d.sport) && <Stat name={wheels ? 'Pedal turns a minute' : 'Steps a minute'}>{track.cadence}</Stat>}
        {sets > 0 && <Stat name="Sets">{sets}</Stat>}{volume(d) > 0 && <Stat name="Lifted">{fmtNum(volume(d))} kg</Stat>}
      </section>
      {d.notes && <section class="card"><h3>Notes</h3><p>{d.notes}</p></section>}
      <RunAgainst w={w} open={see} />
      <LiftsAgainst w={w} />
      {track && <section class="card fit-along">
        <h3>Along the way</h3>
        {along?.some(p => p !== null) && (wheels ? <TrackChart name="Speed" tone="pace" x={x} y={along.map(p => p && 3600 / p)} show={n => `${fmtNum(n, 1)} km/h`} axis={n => fmtNum(n)} {...{ at, setAt, xShow }} />
          : <TrackChart name="Pace" tone="pace" flip x={x} y={along} show={fmtPace} axis={fmtSecs} {...{ at, setAt, xShow }} />)}
        {track.hr && <TrackChart name="Heart rate" tone="heart" x={x} y={track.hr} show={n => `${Math.round(n)} bpm`} axis={n => fmtNum(n)} {...{ at, setAt, xShow }} />}
        {track.alt && track.line && <TrackChart name="Height" tone="height" x={x} y={track.alt} show={n => `${fmtNum(n)} m`} {...{ at, setAt, xShow }} />}
      </section>}
      <div class="cards">
        {!!track?.splits.length && <section class="card"><h3>Each kilometre</h3>
          <table class="fit-splits"><thead><tr><th>Km</th><th>{wheels ? 'Speed' : 'Pace'}</th><th><span class="sr-only">Compared with the fastest</span></th>{track.alt && <th>Climb</th>}{track.hr && <th>Heart</th>}</tr></thead>
            <tbody>{track.splits.map((s, i) => <tr key={i}><td>{s.km === 1 ? i + 1 : fmtNum(s.km, 1)}</td><td>{wheels ? fmtNum((s.km / s.secs) * 3600, 1) : fmtSecs(s.secs / s.km)}</td><td><Bar part={quick / (s.secs / s.km)} /></td>{track.alt && <td>{s.up === null ? '' : `${s.up > 0 ? '+' : ''}${s.up} m`}</td>}{track.hr && <td>{s.hr ?? ''}</td>}</tr>)}</tbody></table></section>}
        {bests.length > 0 && <section class="card"><h3>Fastest parts</h3><ul class="lines">{bests.map(b => <li class="line" key={b.name}><span>{b.name}</span><span class="fit-night">{b.top && <small class="fit-pb">Best yet</small>}<b>{fmtSecs(b.s)}</b></span></li>)}</ul></section>}
        {zones && zoneSum > 0 && <section class="card"><h3>Heart rate zones</h3>
          <ul class="fit-zones">{zones.map((s, i) => <li key={i}><span>{ZONES[i][0]}<small>{i < 4 ? `${Math.round(ZONES[i][1] * highest!)} to ${Math.round(ZONES[i + 1][1] * highest!) - 1}` : `${Math.round(ZONES[i][1] * highest!)} and up`}</small></span><Bar part={s / zoneSum} /><b>{fmtSecs(s)}</b></li>).reverse()}</ul>
          <p class="muted">Based on a highest rate of about {highest}, from your age and your own readings.</p></section>}
        {d.exercises.length > 0 && <section class="card"><h3>Exercises</h3><ul class="fit-loads">{d.exercises.map((e, i) => <li key={i}><b>{e.name}</b><small>{e.sets.map(s => `${setText(s)}${s.warmup ? ' (warm-up)' : ''}`).join(', ')}</small></li>)}</ul></section>}
      </div>
      {!track && (d.source === 'garmin' || w.id.startsWith('garmin:')) && <p class="muted">The route and heart rate for this one have not come from Garmin yet, or it was recorded without them.</p>}
    </article>
  );
};
