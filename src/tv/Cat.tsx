/** The cat, keeping the television company. He pads along the bottom, climbs the cards, buttons and apps, naps on top of them or on his tree, and comes when he is fed or played with. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { setting } from '../core/settings';
import { motionReduced } from '../core/theme';
import propSheet from '../art/cat-props.png';
import { GAMES, MEALS, nextAct, PROPS, scene, stillScene, STROKE, type Ask, type Prop, type Step } from '../creature/acts';
import { creatureName, POSES, sheetOf, STAGES, type Pose } from '../creature/state';
import '../creature/creature.css';

/** What can be asked of him on the television. The box needs more room than there is here. */
export const PLAY = GAMES.filter(g => g.id !== 'box');
export const NAP: Ask = { id: 'nap', label: 'Nap on the cat tree', steps: [], after: ['Do not disturb.', 'Best seat in the house.'] };
export { MEALS, STROKE };
let order: Ask | null = null, stir = () => {};
export const askCat = (a: Ask) => { order = a; stir(); };

/** A place for his feet: the middle of him, and the height he stands at. `on` is what holds him up; nothing is the floor. */
interface Foot { x: number; y: number; on: Element | null; /** Where that was at the time, for the tree, which has more than one place to sit. */ was?: DOMRect }
const any = <T,>(l: readonly T[]) => l[Math.floor(Math.random() * l.length)];
const WIDE = 15, TALL = 30; // half his width, and his height, at scale 1
const scaleOf = () => (innerWidth >= 1200 ? 2 : 1);

/** Where the words are, so that he does not lie down on them. */
const words = () => {
  const out: DOMRect[] = [], root = document.querySelector('.tv-room');
  if (!root) return out;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => (n.textContent!.trim() && !n.parentElement!.closest('.creature') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
  const r = document.createRange();
  while (walk.nextNode()) { r.selectNodeContents(walk.currentNode); out.push(...r.getClientRects()); }
  for (const e of root.querySelectorAll('.tv-chart, .tv-ring, .tv-app img, .tv-tree')) out.push(e.getBoundingClientRect());
  return out;
};
const floor = (s: number): { y: number; from: number; to: number } => {
  const gap = document.querySelector('.tv-gap'), r = document.createRange();
  if (gap) r.selectNodeContents(gap);
  const first = Math.min(document.querySelector('.tv-room nav button')?.getBoundingClientRect().left ?? innerWidth, gap?.textContent ? r.getBoundingClientRect().left : innerWidth);
  return { y: innerHeight - 6 * s, from: 40 * s, to: Math.max(60 * s, first - 24 * s) };
};
/** Tops of things within a jump of where he is, clear of any words. */
const ledges = (at: Foot, s: number): Foot[] => {
  const busy = words(), found: Foot[] = [];
  for (const el of document.querySelectorAll('.tv-board .card, .tv-dock .tv-app, .tv-room nav button')) {
    const r = el.getBoundingClientRect(), y = r.top;
    if (el === at.on || y < 38 * s || at.y - y > 130 * s || r.width < WIDE * 2 * s) continue;
    for (let i = 0; i < 6; i++) {
      const x = r.left + WIDE * s + Math.random() * (r.width - WIDE * 2 * s);
      if (busy.some(b => b.left < x + WIDE * s && b.right > x - WIDE * s && b.top < y - 2 && b.bottom > y - TALL * s)) continue;
      found.push({ x, y, on: el });
      break;
    }
  }
  return found;
};
/** The two beds of the tree and the ground in front of it, when his corner is on show. Measured from tools/cat/tree.mjs. */
const corner = (s: number) => {
  const t = document.querySelector('.tv-tree');
  if (!t) return null;
  const r = t.getBoundingClientRect(), on = (x: number, up: number): Foot => ({ x: r.left + x * s, y: r.bottom - up * s, on: t, was: r });
  return { low: on(22, 24), high: on(50, 46), ground: on(-18, 1) };
};

export const Cat = () => {
  const body = useRef<HTMLDivElement>(null), at = useRef<Foot>({ x: 90 * scaleOf(), y: floor(scaleOf()).y, on: null });
  const [pose, setPose] = useState<Pose>('loaf'), [right, setRight] = useState(false), [prop, setProp] = useState<Prop | null>(null), [frame, setFrame] = useState(0), [says, setSays] = useState('');
  const calm = motionReduced();
  useEffect(() => {
    let turn = 0, timer = 0, legs = 0, hush = 0, going: Animation | null = null, moving = false;
    const el = body.current!, css = (f: { x: number; y: number }) => `translate(${Math.round(f.x)}px, ${Math.round(f.y)}px)`;
    const put = (f: Foot) => { at.current = f; el.style.transform = css(f); };
    const talk = (t: string) => { setSays(t); clearTimeout(hush); hush = window.setTimeout(() => setSays(''), 4500); };
    put(at.current);

    const live = async () => {
      const me = ++turn, s = scaleOf();
      const wait = (ms: number) => new Promise<boolean>(done => { clearTimeout(timer); timer = window.setTimeout(() => done(me === turn), ms); });
      const play = async (steps: Step[]) => { for (const [p, ms, f] of steps) { setPose(p as Pose); setFrame(f ?? 0); if (!(await wait(ms))) return false; } return true; };
      const go = async (to: Foot, frames: Pose[], each: number, ms: number, lift = 0) => {
        const from = { ...at.current };
        if (calm) { put(to); return true; }
        if (Math.abs(to.x - from.x) > 2) setRight(to.x > from.x);
        let n = 0;
        clearInterval(legs); setPose(frames[0]); if (frames.length > 1) legs = window.setInterval(() => setPose(frames[++n % frames.length]), each);
        const mid = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - lift };
        going = el.animate(lift ? [{ transform: css(from), easing: 'ease-out' }, { transform: css(mid), easing: 'ease-in' }, { transform: css(to) }] : [{ transform: css(from) }, { transform: css(to) }], { duration: ms, easing: 'linear' });
        moving = true;
        put(to);
        const ok = await wait(ms);
        if (me === turn) { moving = false; clearInterval(legs); setPose('idle'); }
        return ok;
      };
      const pace = (to: Foot, speed: number) => Math.max(250, (Math.abs(to.x - at.current.x) / (speed * s)) * 1000);
      const walk = (to: Foot) => go(to, ['walk', 'walk2'], 170, pace(to, 40));
      const run = (to: Foot) => go(to, ['leap', 'crouch'], 120, pace(to, 170));
      const leap = async (to: Foot) => {
        setRight(to.x > at.current.x);
        if (!(await play([['look', 450], ['crouch', 260], ['crouch2', 260], ['crouch', 200]]))) return false;
        return go(to, ['leap'], 0, 380 + Math.hypot(to.x - at.current.x, to.y - at.current.y) * .55 / s, 14 * s);
      };
      /** Somewhere else on what he is standing on now. */
      const along = (): Foot => {
        const a = at.current;
        if (!a.on) { const f = floor(s); return { ...a, x: f.from + Math.random() * (f.to - f.from), y: f.y }; }
        if (a.on.classList.contains('tv-tree')) return a;
        const r = a.on.getBoundingClientRect(), busy = words();
        for (let i = 0; i < 8; i++) { const x = r.left + WIDE * s + Math.random() * (r.width - WIDE * 2 * s); if (!busy.some(b => b.left < x + WIDE * s && b.right > x - WIDE * s && b.top < a.y - 2 && b.bottom > a.y - TALL * s)) return { ...a, x }; }
        return a;
      };
      const down = () => { const f = floor(s); return leap({ x: Math.max(f.from, Math.min(f.to, at.current.x)), y: f.y, on: null }); };
      const climbTree = async () => {
        const c = corner(s);
        if (!c) return true;
        if (at.current.on !== document.querySelector('.tv-tree') && !(await leap(c.low))) return false;
        return leap(c.high);
      };
      const nap = async (ms: number) => { setProp('zzz'); const ok = await play([['sleep', ms]]); setProp(null); return ok && play([['yawn', 900], ['stretch', 1600]]); };
      const oblige = async (a: Ask) => {
        setProp(null);
        if (a === NAP) { if (!(await climbTree())) return false; talk(any(a.after)); return await play([['yawn', 1000], ['loaf2', 1200]]) && nap(90_000); }
        const c = corner(s);
        if (c && !(await leap(c.ground))) return false;
        if (a.chase && !calm) { setProp(a.prop ?? null); for (let i = 0; i < a.chase; i++) if (!(await run(along())) || !(await play([['crouch', 200], ['crouch2', 200]]))) return false; }
        setProp(a.prop ?? null);
        for (const step of calm ? stillScene(a) : scene(a)) {
          if (step[0] === 'wash' || (step[0] === 'happy' && !calm)) setProp(null); // the plate is cleared away
          if (!(await play([step]))) return false;
        }
        setProp(null);
        talk(any(a.after));
        return play([['happy', 1400], ['idle', 1200]]);
      };

      let last = '';
      for (;;) {
        if (me !== turn) return;
        if (order) { const a = order; order = null; if (!(await oblige(a))) return; continue; }
        if (calm) { if (!(await play([['loaf', 40_000], ['sleep', 60_000]]))) return; continue; }
        const dice = Math.random(), up = ledges(at.current, s), night = !!document.querySelector('.tv-dim');
        if (dice < .12 && corner(s)) { if (!(await climbTree()) || !(await nap(25_000 + Math.random() * 30_000))) return; continue; }
        if (dice < .5 && up.length) { if (!(await leap(any(up)))) return; }
        else if (dice < .6 && at.current.on) { if (!(await down())) return; }
        else if (dice < .68 && !at.current.on) { if (!(await run(along())) || !(await run(along()))) return; }
        else if (!(await walk(along()))) return;
        if (night || Math.random() < .22) { if (!(await play([['yawn', 900], ['loaf', 1500]])) || !(await nap(night ? 120_000 : 20_000 + Math.random() * 20_000))) return; continue; }
        let act = nextAct(last);
        while (act.id === 'box') act = nextAct('box');
        last = act.id;
        setProp(act.prop && act.prop !== 'zzz' ? act.prop : null);
        for (const step of act.steps()) { if (act.prop === 'zzz') setProp(step[0] === 'sleep' ? 'zzz' : null); if (!(await play([step]))) return; }
        setProp(null); setPose('idle');
        if (!(await wait(700 + Math.random() * 2500))) return;
      }
    };
    /** Stops where he is and starts again, for a moment that cannot wait. */
    stir = () => {
      if (moving) { const m = new DOMMatrix(getComputedStyle(el).transform); going?.cancel(); put({ x: m.e, y: m.f, on: null }); moving = false; }
      clearInterval(legs); setProp(null);
      void live();
    };
    void live();
    // When what he sits on goes away or moves, he drops to the floor.
    const beat = setInterval(() => {
      const a = at.current, s = scaleOf(), gone = a.on && !a.on.isConnected, f = floor(s);
      if (moving) return;
      if (a.on && !gone && !a.on.classList.contains('tv-tree')) { const r = a.on.getBoundingClientRect(); if (Math.abs(r.top - a.y) > 3 || a.x < r.left || a.x > r.right) { put({ ...a, y: r.top, x: Math.max(r.left + 8, Math.min(r.right - 8, a.x)) }); } }
      if (a.was && !gone) { const r = a.on!.getBoundingClientRect(); if (Math.abs(r.right - a.was.right) + Math.abs(r.bottom - a.was.bottom) > 3) put({ ...a, x: a.x + r.right - a.was.right, y: a.y + r.bottom - a.was.bottom, was: r }); }
      if (!gone && (a.on || Math.abs(a.y - f.y) < 3)) return;
      const to = { x: Math.max(f.from, Math.min(f.to, a.x)), y: f.y, on: null };
      if (!calm) el.animate([{ transform: css(a), easing: 'ease-in' }, { transform: css(to) }], 450);
      put(to); setPose('leap');
      clearTimeout(timer);
      timer = window.setTimeout(() => void live(), calm ? 0 : 450);
      turn++; clearInterval(legs); setProp(null);
    }, 400);
    return () => { turn++; stir = () => {}; clearTimeout(timer); clearTimeout(hush); clearInterval(legs); clearInterval(beat); };
  }, [calm]);
  const toy = prop ? PROPS.indexOf(prop as (typeof PROPS)[number]) : -1;
  return <div ref={body} class={`creature tv-cat ${right ? 'right' : ''} ${at.current.x > innerWidth * .75 ? 'far' : ''}`} data-pose={pose} aria-hidden="true">
    {says && <div class="creature-says">{creatureName() && <b>{creatureName()}</b>}{says}</div>}
    {prop && <i class={toy < 0 ? `creature-${prop}` : `creature-prop ${prop}`} style={toy < 0 ? undefined : { backgroundImage: `url(${propSheet})`, backgroundPosition: `calc(${-frame * 16}px * var(--s)) calc(${-toy * 16}px * var(--s))` }}>{prop === 'zzz' && <><b>z</b><b>z</b><b>z</b></>}</i>}
    <i class="creature-body" style={{ backgroundImage: `url(${sheetOf(setting('creatureCoat'))})`, backgroundPosition: `calc(${-POSES.indexOf(pose) * 48}px * var(--s)) calc(${-STAGES.indexOf('Cat') * 48}px * var(--s))` }} />
  </div>;
};
