/** Weather symbols in colour, and the sky behind the card. All drawn here, so there is nothing to download. */
import type { ComponentChildren } from 'preact';
import type { Phase, Sort } from './data';

const CLOUD = 'M13.2 36.5a8.7 8.7 0 0 1-.9-17.35A12.4 12.4 0 0 1 36 17.2a9.7 9.7 0 0 1-1 19.3Z';
const Sun = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <g stroke="#ffc53d" stroke-width={r / 3.2} stroke-linecap="round">
    {Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return <path key={i} d={`M${x + Math.cos(a) * r * 1.5} ${y + Math.sin(a) * r * 1.5}L${x + Math.cos(a) * r * 1.95} ${y + Math.sin(a) * r * 1.95}`} />; })}
    <circle cx={x} cy={y} r={r} fill="#ffc53d" stroke="none" />
  </g>
);
const Moon = ({ x, y, r }: { x: number; y: number; r: number }) => <path fill="#ffe3a0" d={`M${x + r * .25} ${y - r}a${r} ${r} 0 1 0 ${r * .85} ${r * 1.35}a${r * .92} ${r * .92} 0 0 1 ${-r * .85} ${-r * 1.35}Z`} />;
const Drops = ({ n, long }: { n: number; long?: boolean }) => <g stroke="#63b8ff" stroke-width="2.6" stroke-linecap="round">{Array.from({ length: n }, (_, i) => { const x = 24 + (i - (n - 1) / 2) * 8, h = long ? 6 : 2.5; return <path key={i} d={`M${x + h / 3} ${37 - (i % 2)}l${-h / 2} ${h}`} />; })}</g>;
const Flakes = ({ at }: { at: number[] }) => <g fill="#fff">{at.map((x, i) => <circle key={x} cx={x} cy={i % 2 ? 43 : 38.5} r="2" />)}</g>;

export const WeatherIcon = ({ sort, day, size = 28 }: { sort: Sort; day: boolean; size?: number }) => {
  const Light = day ? Sun : Moon;
  const cloud = (grey: boolean, up = false) => <path d={CLOUD} fill={grey ? '#a9b7cf' : '#eef3fb'} transform={up ? 'translate(3.6 -2.4) scale(.85)' : undefined} />;
  const art: Record<Sort, ComponentChildren> = {
    clear: <Light x={24} y={24} r={day ? 9.5 : 14} />,
    part: <><Light x={32} y={15} r={day ? 7 : 9.5} /><path d={CLOUD} fill="#eef3fb" transform="translate(-1 9) scale(.86)" /></>,
    cloud: <><path d={CLOUD} fill="#8c9bb8" transform="translate(13 1) scale(.72)" /><path d={CLOUD} fill="#eef3fb" transform="translate(-1 8) scale(.9)" /></>,
    fog: <>{cloud(false, true)}<path d="M9 35h26M15 41.5h24" stroke="#a9b7cf" stroke-width="2.8" stroke-linecap="round" /></>,
    drizzle: <>{cloud(false, true)}<Drops n={3} /></>,
    rain: <>{cloud(true, true)}<Drops n={4} long /></>,
    sleet: <>{cloud(true, true)}<Drops n={2} long /><Flakes at={[12, 36]} /></>,
    snow: <>{cloud(false, true)}<Flakes at={[12, 20, 28, 36]} /></>,
    storm: <>{cloud(true, true)}<path d="M26.5 27 18 38h6l-2.5 8L31 34.5h-6.2Z" fill="#ffc53d" /></>,
  };
  return <svg class="wx-icon" viewBox="0 0 48 48" width={size} height={size} fill="none" aria-hidden="true">{art[sort]}</svg>;
};

/** A quiet picture of what it is like outside. Colours are in style.css. */
export const Sky = ({ sort, phase }: { sort: Sort; phase: Phase }) => {
  const open = sort === 'clear' || sort === 'part', dark = phase === 'night';
  return (
    <div class="wx-sky" data-sort={sort} data-phase={phase} aria-hidden="true">
      {open && dark && <i class="wx-stars" />}
      {open && <i class="wx-light" />}
      {sort !== 'clear' && <><i class="wx-cloud one" /><i class="wx-cloud two" /></>}
      {['rain', 'drizzle', 'sleet', 'storm'].includes(sort) && <i class="wx-rain" />}
      {['snow', 'sleet'].includes(sort) && <i class="wx-snow" />}
    </div>
  );
};
