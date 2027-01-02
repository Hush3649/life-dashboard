import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { on } from '../core/bus';
import { datesBetween } from '../core/feed';
import { now, today } from '../core/dates';
import { setSetting, setting } from '../core/settings';
import { motionReduced } from '../core/theme';
import { Dialog, Field, openMenu, type MenuItem } from '../core/ui';
import propSheet from '../art/cat-props.png';
import { go as open } from '../core/nav';
import { CALM, GAMES, MEALS, nextAct, PROPS, scene, stillScene, STROKE, type Ask, type Boxed, type Prop, type Step } from './acts';
import { carry, comeBack, desk, landed, tell } from './desktop';
import { player, type Doing } from './moves';
import { appetite, callIt, cheerFor, creatureName, naming, POSES, sheetOf, stage } from './state';
import './creature.css';

/** One thing worth saying when tapped: what is left today, or a kind word. */
const remark = (n: number) => {
  const left = datesBetween(today.peek(), today.peek()).filter(i => !i.done);
  const next = left.find(i => i.time && i.time > new Date(now.peek()).toTimeString().slice(0, 5));
  const lines = [
    left.length ? `${left.length} ${left.length === 1 ? 'thing' : 'things'} left today. One at a time.` : 'Nothing left for today. Put your feet up.',
    ...(next ? [`${next.title} at ${next.time}.`] : []),
    'Small steps still count.',
    'I like it here at night.',
  ];
  return lines[n % lines.length];
};

export interface Place { left: string; bottom: string; /** Near the right edge, so the speech bubble opens leftwards. */ far?: boolean }
type Cover = 'no' | 'busy' | 'covered';
/** Where it may go besides `places`, and what it must keep off. Only used when it roams a page. */
interface Ground { places: () => Place[]; covers: (el: HTMLElement, left: number) => Cover; ledges: (el: HTMLElement) => Ledge[] }
interface Ledge { on: HTMLElement; left: number }

/** His picture, moving by itself: it plays the drawings of a pose and passes smoothly into the next. */
export const Picture = ({ pose, row, still, coat }: { pose: Doing | Boxed; row: number; still?: boolean; coat: string }) => {
  const el = useRef<HTMLElement>(null), film = useRef<ReturnType<typeof player>>(null);
  const boxed = pose.startsWith('box:');
  useLayoutEffect(() => { film.current = player(n => el.current?.style.setProperty('--at', `${n}`)); return () => film.current?.stop(); }, []);
  useLayoutEffect(() => film.current?.play(pose.replace('box:', ''), still || boxed), [pose, still, boxed]);
  return <i ref={el} class="creature-body" style={{ '--row': boxed ? 0 : row, backgroundImage: `url(${sheetOf(coat)})` }} />;
};

/** Where he is while the pointer holds him by the scruff, in the window. */
const inHand = signal<{ x: number; y: number } | null>(null);
/** Drawn above everything, as he may be carried over any part of the page. */
export const InHand = () => inHand.value && (
  <div class="creature held" style={{ left: `${inHand.value.x}px`, top: `${inHand.value.y}px` }} aria-hidden="true"><Picture pose="held" row={stage()} still={motionReduced()} coat={setting('creatureCoat')} /></div>
);

const WALK = 62, RUN = 300; // pixels a second, at its smallest size
const between = (a: number, b: number) => a + Math.random() * (b - a);

export const Creature = ({ places, ground }: { places: Place[]; ground?: Ground }) => {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Place & { ms: number }>({ ...places[0], ms: 0 });
  const [pose, setPose] = useState<Doing | Boxed>('idle');
  const [right, setRight] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [inWay, setInWay] = useState(false);
  const [says, setSays] = useState<string | null>(null);
  const [prop, setProp] = useState<Prop | null>(null);
  const [frame, setFrame] = useState(0);
  const asked = useRef<Ask | null>(null);
  const dropped = useRef(false), taps = useRef(0), quiet = useRef(0), turn = useRef(0), timer = useRef(0), moving = useRef(false), last = useRef('');
  const perch = useRef<HTMLElement | null>(null), life = useRef<() => void>(() => {});
  const room = setting('creatureRoom'), calm = motionReduced();
  /** Jumping into the box or out of it: the picture moves, the box stays. */
  const away = desk.value === 'out' || !!inHand.value;
  const [arc, setArc] = useState<'up' | 'down' | ''>('');
  const [hop, setHop] = useState<'in' | 'out' | null>(null);
  const inBox = pose.startsWith('box:'), row = inBox ? 0 : stage();

  const talk = (text: string, ms = 5000) => { setSays(text); quiet.current = Date.now() + ms; };
  /** Stops whatever it is doing, where it is, and leaves it in `next` for a moment before it carries on. */
  const interrupt = (next: Doing, ms: number) => {
    const el = box.current;
    turn.current++;
    clearTimeout(timer.current);
    setProp(null); setHop(null);
    if (moving.current && el) {
      const r = el.getBoundingClientRect(), p = el.parentElement!.getBoundingClientRect();
      setPos(o => ({ ...o, left: `${r.left - p.left + r.width / 2}px`, bottom: `${p.bottom - r.bottom}px`, ms: 0 }));
      moving.current = false;
    }
    setArc('');
    setPose(next);
    timer.current = window.setTimeout(() => life.current(), ms);
  };
  const cheer = (text: string | null) => { interrupt('happy', 1500); if (text) talk(text); };

  useEffect(() => on('activity', e => { if (!setting('creatureRoom')) { const c = cheerFor(e.type); if (c) { if (desk.peek() === 'out') void tell(c); else cheer(c); } } }), []);
  // Someone on the home picture comes to see him. He waits for them, and is fed or stroked.
  useEffect(() => on('care', how => {
    if (setting('creatureRoom') || desk.peek() === 'out' || asked.current || inHand.peek()) return;
    if (how === 'wait') return interrupt('look', 5000);
    const a = how === 'stroke' ? STROKE : MEALS[3];
    if (how === 'feed' && appetite(setting('creatureFed'), Date.now()) !== 'full') setSetting('creatureFed', Date.now());
    asked.current = { ...a, steps: how === 'stroke' ? [['happy', 3200], ['knead', 2000]] : a.steps, after: [] };
    interrupt('look', 300);
  }), []);
  useEffect(() => {
    const el = box.current!, layer = el.parentElement!;
    perch.current = null;
    setProp(null); setHop(null); setHidden(false); setInWay(false);
    setPos({ ...places[0], ms: 0 });
    if (room) { setSays(null); setPose('sleep'); life.current = () => setPose('sleep'); return; }

    const scale = () => parseFloat(getComputedStyle(el).getPropertyValue('--s')) || 1.5;
    /** A place's distance from the left in pixels. Places are written as "12%", "300px" or "calc(300px * var(--z))". */
    const x = (left: string) => {
      const n = parseFloat(left.replace('calc(', ''));
      return left.endsWith('%') ? (layer.clientWidth * n) / 100 : left.includes('--z') ? n * parseFloat(getComputedStyle(el).getPropertyValue('--z')) : n;
    };
    const here = () => { const r = el.getBoundingClientRect(); return r.width ? r.left - layer.getBoundingClientRect().left + r.width / 2 : null; };
    const cover = (left: number): Cover => (ground ? ground.covers(el, left) : 'no');

    life.current = async () => {
      const me = ++turn.current;
      const wait = (ms: number) => new Promise<boolean>(done => { timer.current = window.setTimeout(() => done(me === turn.current), ms); });
      const play = async (steps: Step[]) => { for (const [p, ms, f] of steps) { setPose(p); setFrame(f ?? 0); if (!(await wait(ms))) return false; } return true; };
      const go = async (to: Place, how: 'walk' | 'run' | 'leap', up = false) => {
        const from = here(), target = x(to.left);
        const ms = calm || from === null ? 0 : how === 'leap' ? 450 : Math.max(300, (Math.abs(target - from) / ((how === 'run' ? RUN : WALK) * scale())) * 1000);
        if (from !== null && Math.abs(target - from) > 2) setRight(target > from);
        moving.current = ms > 0;
        setArc(how !== 'leap' || !ms ? '' : up ? 'up' : 'down');
        setPos({ ...to, ms });
        if (!ms) return true;
        setPose(how);
        const ok = await wait(ms);
        if (ok) { moving.current = false; setArc(''); setPose(how === 'leap' ? 'crouch' : 'stand'); if (how === 'leap') return wait(140); }
        return ok;
      };
      const walk = (to: Place) => go(to, 'walk');
      const run = (to: Place) => go(to, 'run');
      const free = () => {
        let all = (ground ? ground.places() : places).filter(p => Math.abs(x(p.left) - (here() ?? -99)) > 20);
        // On a phone the home picture is wider than the screen: keep to the part on show.
        const shown = all.filter(p => { const at = layer.getBoundingClientRect().left + x(p.left); return at > 20 && at < innerWidth - 20; });
        if (shown.length) all = shown;
        return all.filter(p => cover(x(p.left)) === 'no').sort(() => Math.random() - 0.5)[0] ?? null;
      };
      const floor = (left: number): Place => ({ left: `${left}px`, bottom: '0px', far: left > layer.clientWidth / 2 });
      const down = () => { const at = here() ?? 60; perch.current = null; return go(floor(at), 'leap'); };

      /** Into the box, hide, and out with a jump. */
      const hide = async (steps: Step[], boo: boolean) => {
        const at = here(), step = 38 * scale(), mid = Math.max(0, layer.getBoundingClientRect().left * -1) + Math.min(layer.clientWidth, innerWidth) / 2;
        if (at === null) return play([['idle', 1000]]);
        const way = at > mid ? -1 : 1, bottom = el.style.bottom;
        const put = (left: number) => { setPos({ left: `${left}px`, bottom, far: left > mid, ms: 0 }); setHop(null); };
        setRight(way > 0); setProp('box');
        if (!(await play([['look', 900], ['crouch', 900]]))) return false;
        setHop('in');
        if (!(await play([['leap', 420]]))) return false;
        setProp(null); put(at + way * step);
        if (!(await play(steps))) return false;
        setRight(way < 0); setProp('box'); setHop('out');
        if (boo) talk('Boo!', 2500);
        if (!(await play([['leap', 420], ['happy', 1500]]))) return false;
        setProp(null); put(at);
        return true;
      };
      /** What the person asked for, from their menu. */
      const oblige = async (a: Ask) => {
        asked.current = null;
        if (a.chase && !calm) {
          if (perch.current && !(await down())) return false;
          setProp(a.prop ?? null);
          for (let i = 0; i < a.chase; i++) { const to = free(); if (to && !(await run(to))) return false; if (!(await play([['crouch', 440]]))) return false; }
        }
        if (a.prop === 'box' && !calm) {
          if ((perch.current && !(await down())) || !(await hide(a.steps, true))) return false;
          if (a.after.length) talk(a.after[Math.floor(Math.random() * a.after.length)], 4000);
          return play([['idle', 1600]]);
        }
        setProp(a.prop === 'box' ? null : a.prop ?? null);
        for (const step of calm ? stillScene(a) : scene(a)) {
          if (step[0] === 'wash' || (step[0] === 'happy' && !calm)) setProp(null); // the plate is cleared away
          if (!(await play([step]))) return false;
        }
        setProp(null);
        if (a.after.length) talk(a.after[Math.floor(Math.random() * a.after.length)], 4000);
        return play([['happy', 1400], ['idle', 1200]]);
      };

      if (!(await wait(50))) return;
      if (dropped.current) {
        // Let go of: he falls on his feet, and pretends that he meant to
        dropped.current = false;
        const at = here() ?? 60, near = ground ? floor(at) : [...places].sort((a, b) => Math.abs(x(a.left) - at) - Math.abs(x(b.left) - at))[0];
        if (!(await go(near, 'leap')) || !(await play([['crouch', 350], ['stand', 500], ['wash', 1400]]))) return;
      }
      for (;;) {
        if (asked.current) { if (!(await oblige(asked.current))) return; continue; }
        if (calm) { const p = free(); if (ground && p && cover(here() ?? 0) !== 'no') setPos({ ...p, ms: 0 }); if (!(await play(CALM))) return; continue; }
        if (perch.current && (!perch.current.isConnected || Math.random() < 0.4)) { if (!(await play([['down', 700], ['crouch', 600]])) || !(await down())) return; }
        const dice = Math.random(), to = free();
        if (!perch.current && ground && dice < 0.3) {
          // Up on the edge of a card, where there is nothing to cover
          const ledge = ground.ledges(el)[0];
          if (ledge) {
            if (!(await walk(floor(ledge.left))) || !(await play([['look', 1100], ['crouch', 900]]))) return;
            if (ground.ledges(el).some(l => l.on === ledge.on)) {
              const top = ledge.on.getBoundingClientRect().top, bottom = layer.getBoundingClientRect().bottom;
              perch.current = ledge.on;
              if (!(await go({ ...floor(ledge.left), bottom: `calc(${bottom - top}px - 4px * var(--s))` }, 'leap', true))) return;
            }
          }
        } else if (!perch.current && to && dice < 0.4) { const back = free(); if (!(await run(to)) || (back && !(await run(back)))) return; }
        else if (!perch.current && to && (dice < 0.85 || cover(here() ?? 0) !== 'no')) { if (!(await walk(to))) return; }
        if (!perch.current && cover(here() ?? 0) !== 'no' && free()) continue;
        const act = nextAct(last.current);
        last.current = act.id;
        if (act.id === 'box') { if (!perch.current && !(await hide(act.steps(), false))) return; continue; }
        setProp(act.prop && act.prop !== 'zzz' ? act.prop : null);
        for (const step of act.steps()) {
          if (act.prop === 'zzz') setProp(step[0] === 'sleep' ? 'zzz' : null);
          if (!(await play([step]))) return;
        }
        setProp(null); setPose('idle');
        if (!(await wait(between(1200, 4000)))) return;
      }
    };
    life.current();

    // Players are never covered: it goes at once. Buttons under it stay clickable, and it moves off them.
    const look = () => {
      if (Date.now() > quiet.current) setSays(null);
      if (!ground || !box.current) return;
      const edge = perch.current;
      if (edge) {
        const top = edge.getBoundingClientRect().top, l = layer.getBoundingClientRect();
        if (!edge.isConnected || top < l.top + 100 || top > l.bottom - 30) { perch.current = null; interrupt('leap', 400); setPos(o => ({ ...o, bottom: '0px', ms: 350 })); }
        else if (!moving.current) setPos(o => ({ ...o, bottom: `calc(${l.bottom - top}px - 4px * var(--s))`, ms: 0 }));
        setInWay(false); setHidden(ground.covers(el, here() ?? 0) === 'covered');
        return;
      }
      const at = here(), c = ground.covers(el, at ?? x(el.style.left || '0px'));
      setHidden(c === 'covered'); setInWay(c === 'busy');
    };
    const beat = setInterval(look, 700);
    look();
    document.addEventListener('scroll', look, { capture: true, passive: true });
    return () => { turn.current++; clearTimeout(timer.current); clearInterval(beat); document.removeEventListener('scroll', look, { capture: true }); };
  }, [room, places, ground, calm]);

  /** Puts him down at a place in the window. */
  const drop = (left: number, top: number) => {
    const l = box.current!.parentElement!.getBoundingClientRect();
    perch.current = null; dropped.current = true;
    interrupt('leap', 30);
    setPos({ left: `${Math.max(20, Math.min(l.width - 20, left - l.left))}px`, bottom: `${Math.max(0, Math.min(l.height - 50, l.bottom - top - 50))}px`, ms: 0 });
  };
  const wasOut = useRef(false);
  useEffect(() => {
    const was = wasOut.current, at = landed.peek();
    wasOut.current = desk.value === 'out';
    if (!was || wasOut.current) return;
    landed.value = null;
    if (!at) interrupt('stand', 600);
    else drop(at.x * innerWidth, at.y * innerHeight);
  }, [desk.value]);
  const swung = useRef(false);
  /** Picked up with a mouse or pen. Out of the window, the helper on the desktop takes him over, if there is one. */
  const grab = (e: PointerEvent) => {
    const body = box.current!, from = { x: e.clientX, y: e.clientY };
    let up = false, out = false;
    swung.current = false;
    const inside = (m: PointerEvent) => m.clientX >= 0 && m.clientY >= 0 && m.clientX < innerWidth && m.clientY < innerHeight;
    const move = (m: PointerEvent) => {
      if (!up && Math.hypot(m.clientX - from.x, m.clientY - from.y) < 7) return;
      if (!up) { up = swung.current = true; turn.current++; clearTimeout(timer.current); setSays(null); setProp(null); setHop(null); if (room) setSetting('creatureRoom', false); document.body.classList.add('is-dragging'); body.setPointerCapture(e.pointerId); getSelection()?.removeAllRanges(); }
      if (!inside(m) && !out) { out = true; void carry(); } else if (inside(m) && out) { out = false; void comeBack(); }
      if (!out || desk.peek() !== 'out') inHand.value = { x: Math.max(0, Math.min(innerWidth, m.clientX)), y: Math.max(0, Math.min(innerHeight, m.clientY)) }; else inHand.value = null;
    };
    const end = (m: PointerEvent) => {
      for (const [t, f] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]] as const) document.removeEventListener(t, f);
      document.body.classList.remove('is-dragging');
      inHand.value = null;
      if (!up) return;
      if (out && desk.peek() !== 'none') return;
      drop(Math.max(0, Math.min(innerWidth, m.clientX)), Math.max(0, Math.min(innerHeight, m.clientY)));
      if (out && desk.peek() === 'none') talk('I could live out there. See Settings, under Your cat.', 9000);
    };
    for (const [t, f] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]] as const) document.addEventListener(t, f);
  };
  // In front of a button he lets clicks through to it, but a drag that starts on him is still for him.
  useEffect(() => {
    if (!inWay || away) return;
    const down = (e: PointerEvent) => {
      const r = box.current?.getBoundingClientRect(), on = e.target as HTMLElement;
      if (!r || e.pointerType === 'touch' || e.button !== 0 || on.closest('input, textarea, select, canvas, [draggable=true], [role=slider], dialog, .menu')) return;
      if (e.clientX < r.left + r.width * .15 || e.clientX > r.right - r.width * .15 || e.clientY < r.top + r.height * .3 || e.clientY > r.bottom) return;
      grab(e);
      const click = (c: Event) => { if (swung.current) { c.preventDefault(); c.stopPropagation(); swung.current = false; } };
      document.addEventListener('pointerup', () => { document.addEventListener('click', click, true); setTimeout(() => document.removeEventListener('click', click, true), 60); }, { once: true });
    };
    document.addEventListener('pointerdown', down);
    return () => document.removeEventListener('pointerdown', down);
  }, [inWay, away]);

  const poke = () => {
    if (swung.current) { swung.current = false; return; }
    if (room) { setSetting('creatureRoom', false); talk('Hello again.'); return; }
    if (!creatureName() && taps.current === 0) cheer('I don’t have a name yet.');
    else cheer(remark(taps.current));
    taps.current++;
    quiet.current = Date.now() + 9000;
  };
  const ask = (a: Ask) => {
    asked.current = a;
    setSays(null);
    if (MEALS.includes(a)) setSetting('creatureFed', Date.now());
    if (room) setSetting('creatureRoom', false); // it wakes up for this
    else interrupt('look', 300);
  };
  const choices = (list: Ask[]): MenuItem[] => list.map(a => ({ label: a.label, run: () => ask(a) }));
  const menu = (e: MouseEvent) => {
    if (!room && !prop) interrupt('look', 6000);
    openMenu(e, [
      { label: 'Feed', children: choices(MEALS) },
      { label: 'Play', children: choices(GAMES) },
      { label: 'Stroke', run: () => ask(STROKE) },
      { label: creatureName() ? 'Change name' : 'Give a name', run: () => { naming.value = true; } },
      { label: 'Change coat', run: () => open('preferences', 'cat') },
      room ? { label: 'Wake up', run: () => setSetting('creatureRoom', false) } : { label: 'Give me room', run: () => setSetting('creatureRoom', true) },
    ], `${creatureName() || 'Your cat'}, ${room ? 'asleep' : appetite(setting('creatureFed'), Date.now())}`);
  };
  /** It stops when touched, so that a right click does not miss. A finger held on it opens the menu. */
  const hold = (e: PointerEvent) => {
    if (moving.current && !room) interrupt('stand', 1500);
    if (e.pointerType !== 'touch') { if (e.button === 0) grab(e); return; }
    const body = e.currentTarget as HTMLElement, { clientX, clientY } = e;
    // The phone may send its own long press and a click after ours. Neither should reach the menu that is now open.
    const swallow = (x: Event) => { x.preventDefault(); x.stopPropagation(); };
    const ours = setTimeout(() => {
      for (const t of ['contextmenu', 'click']) document.addEventListener(t, swallow, true);
      menu({ clientX, clientY, currentTarget: body, preventDefault() {}, stopPropagation() {} } as unknown as MouseEvent);
    }, 400);
    const end = () => {
      clearTimeout(ours);
      for (const t of ['pointerup', 'pointercancel']) document.removeEventListener(t, end, true);
      setTimeout(() => { for (const t of ['contextmenu', 'click']) document.removeEventListener(t, swallow, true); }, 60);
    };
    for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, end, true);
  };
  const toy = prop ? PROPS.indexOf(prop as (typeof PROPS)[number]) : -1;
  return (
    <div ref={box} class={`creature ${pos.far ? 'far' : ''} ${right ? 'right' : ''} ${hop ? `hop-${hop}` : ''} ${arc} ${away ? 'away' : ''}`} style={{ left: pos.left, bottom: pos.bottom, transitionDuration: `${pos.ms}ms` }} hidden={hidden} data-pose={pose} data-asleep={room || undefined}>
      {says && !hidden && (
        <div class="creature-says" role="status">
          {creatureName() && <b>{creatureName()}</b>}{says}
          <span>{!creatureName() && <button type="button" class="link" onClick={() => { naming.value = true; }}>Give a name</button>}
            <button type="button" class="link" onClick={menu}>Feed or play</button></span>
        </div>
      )}
      {prop && <i class={toy < 0 ? `creature-${prop}` : `creature-prop ${prop}`} aria-hidden="true" style={prop === 'box' ? { backgroundImage: `url(${sheetOf(setting('creatureCoat'))})`, backgroundPosition: `calc(${-POSES.indexOf('sleep') * 48}px * var(--s)) 0` } : toy < 0 ? undefined : { backgroundImage: `url(${propSheet})`, backgroundPosition: `calc(${-frame * 16}px * var(--s)) calc(${-toy * 16}px * var(--s))` }}>{prop === 'zzz' && <><b>z</b><b>z</b><b>z</b></>}</i>}
      <button type="button" class="creature-hold" aria-label={room ? `Wake ${callIt()}` : `Talk to ${callIt()}`} onClick={poke} onPointerDown={hold} onContextMenu={menu}
        style={{ pointerEvents: inWay ? 'none' : undefined }}><Picture pose={pose} row={row} still={calm} coat={setting('creatureCoat')} /></button>
    </div>
  );
};

export const NameDialog = () => {
  const [name, setName] = useState(setting('creatureName'));
  if (!naming.value) return null;
  const close = () => { naming.value = false; };
  return (
    <Dialog title="Give a name" onClose={close}>
      <form onSubmit={e => { e.preventDefault(); setSetting('creatureName', name.trim()); close(); }}>
        <Field label="Name"><input autofocus maxLength={24} value={name} onInput={e => setName(e.currentTarget.value)} /></Field>
        <footer><button type="button" class="btn" onClick={close}>Not now</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};

const FLOOR: Place[] = [{ left: '84%', bottom: '0px', far: true }];
const CONTROLS = 'button, a, input, select, textarea, canvas, [role=button]';
const hit = (r: DOMRect, a: { left: number; right: number; top: number; bottom: number }) => r.width > 0 && r.left < a.right && r.right > a.left && r.top < a.bottom && r.bottom > a.top;
const sizeOf = (el: HTMLElement) => 48 * (parseFloat(getComputedStyle(el).getPropertyValue('--s')) || 1);
/** Would it stand on a button, a field, or a music or video player? Players must never be covered, so those hide it at once. */
const covers = (el: HTMLElement, left: number): Cover => {
  const main = document.querySelector('main');
  if (!main) return 'no';
  const room = el.parentElement!.getBoundingClientRect(), now_ = el.getBoundingClientRect();
  const w = sizeOf(el), x = room.left + left, top = Math.min(room.bottom - w, now_.top || Infinity);
  const target = { left: x - w / 2, right: x + w / 2, top: room.bottom - w, bottom: room.bottom };
  // A player in the way of the walk counts too. The speech bubble may stand 150px above.
  const path = { left: Math.min(target.left, now_.left || target.left) - 130, right: Math.max(target.right, now_.right || target.right) + 130, top: top - 150, bottom: target.bottom };
  if ([...main.querySelectorAll('[data-keep-clear], iframe')].some(p => hit(p.getBoundingClientRect(), path))) return 'covered';
  return [...main.querySelectorAll(CONTROLS)].some(p => hit(p.getBoundingClientRect(), target)) ? 'busy' : 'no';
};
/** Top edges of cards with empty space above, where it can sit without hiding any words or buttons. */
const ledges = (el: HTMLElement): Ledge[] => {
  const main = document.querySelector('main');
  if (!main) return [];
  const room = el.parentElement!.getBoundingClientRect(), w = sizeOf(el), found: Ledge[] = [];
  const controls = [...main.querySelectorAll(CONTROLS)].map(c => c.getBoundingClientRect());
  const empty = (x: number, y: number) => {
    const under = document.elementsFromPoint(x, y).find(e => !e.closest('#creature-layer'));
    return !!under && main.contains(under) && !under.closest('svg, img, canvas, video') && ![...under.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim());
  };
  for (const card of main.querySelectorAll<HTMLElement>('.card')) {
    const r = card.getBoundingClientRect();
    if (r.top < room.top + 130 || r.top > room.bottom - w - 30 || r.width < w * 1.5) continue;
    for (let i = 0; i < 6; i++) {
      const x = between(r.left + w / 2, r.right - w / 2);
      const spot = { left: x - w / 2, right: x + w / 2, top: r.top - w, bottom: r.top };
      if (controls.some(c => hit(c, spot))) continue;
      if (![0.1, 0.37, 0.63, 0.9].every(a => [0.15, 0.4, 0.65, 0.9].every(b => empty(spot.left + w * a, spot.top + w * b)))) continue;
      found.push({ on: card, left: x - room.left });
      break;
    }
  }
  return found.sort(() => Math.random() - 0.5);
};
const GROUND: Ground = { places: () => Array.from({ length: 12 }, () => { const n = between(6, 94); return { left: `${n}%`, bottom: '0px', far: n > 50 }; }), covers, ledges };
/** On every page but home it pads along the bottom edge and hops up on cards. Asked for room, it stays home. */
export const Roaming = () => (setting('creatureRoom') ? null : <Creature places={FLOOR} ground={GROUND} />);
