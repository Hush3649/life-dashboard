import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { emit } from '../../core/bus';
import { go } from '../../core/nav';
import { motionReduced } from '../../core/theme';
import skyline from '../../art/street/skyline.json';
import { moveIsland, newFrame, penOn, TICK, toPicture, weather, type Frame, type Put } from './alive';
import { facts, wordsOf, type Words } from './folk';
import { coloursOf, drawIsland, HEIGHT, type Building, type Night, type Site } from './island';
import { drawPerson, greet, livePeople, personAt, startPeople, type CatAt, type Ground, type Person, type Who } from './people';

const STREET_WIDTH = 860, PAVEMENT = 144;
/** The street, for those who walk on it: the doors, and the flower boxes that nobody has drawn yet. */
const STREET: Ground = { road: () => PAVEMENT, from: 84, to: 560, doors: [[130, PAVEMENT], [206, PAVEMENT], [330, PAVEMENT], [392, PAVEMENT], [446, PAVEMENT]], beds: [[100, PAVEMENT], [280, PAVEMENT], [350, PAVEMENT]], gym: [300, PAVEMENT] };

const groundOf = (s: ReturnType<typeof drawIsland>, list: Building[]): Ground => {
  const { at } = s, pts = at.road, heart = list.findIndex(b => b.kind === 'heart');
  const road = (x: number) => { const i = Math.max(1, pts.findIndex(p => p[0] >= x)), [a, b] = [pts[i - 1], pts[i]]; const t = Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0]))), e = (1 - Math.cos(t * Math.PI)) / 2; return a[1] + (b[1] - a[1]) * e; };
  const near = (i: number): [number, number] => [at.plots[i].x + (i % 2 ? 25 : 4), i % 2 ? 108 : 85];
  return {
    road, from: at.site.x - 38, to: at.last + 44, doors: at.plots.slice(0, Math.max(1, list.length)).map((_, i) => near(i)),
    beds: at.plots.slice(0, Math.max(1, list.length)).map((p, i): [number, number] => [p.x - 36, i % 2 ? 110 : 84]),
    site: [at.site.x, at.site.y], jetty: [at.jetty.x - 2, at.jetty.y], islet: [at.light.x + 2, 61], gym: heart < 0 ? undefined : [at.plots[heart].x + 22, heart % 2 ? 110 : 86],
  };
};

/** The home picture, alive: the island or the street with its weather and its people. It only moves while it is on screen. */
export const Living = ({ street, night, list, site }: { street: boolean; night: Night; list: Building[]; site: Site | null }) => {
  const ref = useRef<HTMLCanvasElement>(null), people = useRef<{ key: string; all: Person[]; tick: number }>({ key: '', all: [], tick: 0 });
  const [said, setSaid] = useState<(Words & { style: Record<string, string> }) | null>(null);
  const today = facts(), known = useRef(today), calm = motionReduced();
  known.current = today;
  const key = street ? `street|${night}` : `${night}|${list.map(b => `${b.kind}${b.lit ? '*' : ''}${b.grown ?? 0}`).join()}|${site ? `${site.done}/${site.floors}` : ''}`;
  const scene = useMemo(() => (street ? null : drawIsland(night, list, site)), [key]);
  const ground = useMemo(() => (scene ? groundOf(scene, list) : STREET), [scene]);
  const width = scene?.width ?? STREET_WIDTH;
  const paint = useRef<() => void>(() => {});

  useLayoutEffect(() => {
    const canvas = ref.current!, ctx = canvas.getContext('2d')!;
    // A light going on or the weather turning leaves everyone where they are. A longer island starts afresh.
    const place = street ? 'street' : `map${list.length}`, p = people.current;
    if (p.key !== place) { p.key = place; p.all = startPeople(ground); }
    canvas.width = width; canvas.height = HEIGHT;
    const frame: Frame = newFrame(width, street), image = ctx.createImageData(width, HEIGHT), out = new Uint32Array(image.data.buffer);
    const put = penOn(frame, scene?.depth), air = penOn(frame), c = coloursOf(night);
    const sky: Put = street && ['stars', 'aurora', 'dawn'].includes(night) ? (x, y, k, a) => { if (y < (skyline[Math.round(x)] ?? 0)) air(x, y, k, a); } : air;
    // On the island, stars lie on the sea.
    const sea = [c.sea, c.sea2, c.bg], open = (x: number, y: number) => !scene || sea.includes(scene.px[y * width + x]);
    const draw = () => {
      if (scene) frame.px.set(scene.px); else { frame.px.fill(0); frame.see!.fill(0); }
      if (scene) moveIsland(scene, put, p.tick, known.current.party);
      for (const one of [...p.all].sort((a, b) => a.y - b.y)) drawPerson(put, one, c, night, known.current, p.tick);
      weather(night, width, sky, p.tick, street ? 74 : 62, open);
      toPicture(frame, out);
      ctx.putImageData(image, 0, 0);
    };
    paint.current = draw;
    draw();
    if (calm) return;
    /** Where the cat is, in the picture's pixels. */
    const cat = (): CatAt | null => {
      const el = canvas.parentElement?.querySelector<HTMLElement>('.creature');
      if (!el || el.hidden || el.classList.contains('away') || el.dataset.pose?.startsWith('box') || el.dataset.asleep) return null;
      const r = el.getBoundingClientRect(), b = canvas.getBoundingClientRect(), z = b.height / HEIGHT;
      return { x: (r.left + r.width / 2 - b.left) / z, y: (r.bottom - b.top - r.height / 12) / z, half: (r.width * 0.3) / z, still: !['walk', 'run', 'leap'].includes(el.dataset.pose ?? '') };
    };
    let seen = true;
    const timer = setInterval(() => {
      if (!seen || document.hidden) return;
      p.tick++;
      livePeople(p.all, ground, known.current, p.tick, cat(), how => emit('care', how));
      draw();
    }, TICK);
    const watch = new IntersectionObserver(l => { seen = l.at(-1)!.isIntersecting; });
    watch.observe(canvas);
    return () => { clearInterval(timer); watch.disconnect(); };
  }, [scene, ground, calm, night]);
  useEffect(() => { if (calm) paint.current(); }, [JSON.stringify(today)]);
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(null), 9000); return () => clearTimeout(t); }, [said]);

  const spot = (e: MouseEvent) => { const r = ref.current!.getBoundingClientRect(), z = r.height / HEIGHT; return personAt(people.current.all, (e.clientX - r.left) / z, (e.clientY - r.top) / z); };
  /** Over their head, or next to them where the picture is too low for that. Always on the part of it that shows. */
  const beside = (p: Person): Record<string, string> => {
    const r = ref.current!.getBoundingClientRect(), v = ref.current!.closest('.banner')!.getBoundingClientRect(), z = r.height / HEIGHT, wide = Math.min(260, innerWidth * 0.62);
    const from = Math.max(0, v.left - r.left) + 10, to = Math.min(r.width, v.right - r.left) - wide - 10, x = p.x * z, over = (p.y - 20) * z, fit = (n: number) => `${Math.max(from, Math.min(to, n))}px`;
    return over > 120 ? { width: `${wide}px`, left: fit(x - wide / 2), bottom: `${r.height - over}px` } : { width: `${wide}px`, left: fit(x + 16 * z <= to ? x + 16 * z : x - wide - 16 * z), top: `${Math.max(6, Math.min(p.y * z - 90, r.height - 130))}px` };
  };
  const talk = (p: Person | undefined) => { if (!p) return setSaid(null); greet(p, Math.round(7000 / TICK)); setSaid({ ...wordsOf(p.who), style: beside(p) }); if (calm) paint.current(); };
  return <>
    <canvas ref={ref} aria-hidden="true" onClick={e => talk(spot(e))} onPointerMove={e => { const p = spot(e), c = e.currentTarget; c.style.cursor = p ? 'pointer' : ''; c.title = p ? wordsOf(p.who).name : ''; }} />
    <ul class="folk-list" aria-label="People here">{(street ? ['fisher', 'runner', 'postie', 'builder', 'gardener'] : ['fisher', 'runner', 'postie', 'builder', 'gardener', 'keeper']).map(w => <li key={w}><button type="button" onClick={() => talk(people.current.all.find(p => p.who === (w as Who)))}>{wordsOf(w as Who).name}</button></li>)}</ul>
    {said && <div class="folk-says" role="status" style={said.style}><b>{said.name}</b>{said.text}<span><button type="button" class="link" onClick={() => go(said.page, said.focus)}>{said.link}</button><button type="button" class="link" onClick={() => setSaid(null)}>Close</button></span></div>}
  </>;
};
