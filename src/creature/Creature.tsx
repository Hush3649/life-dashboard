import { useEffect, useRef, useState } from 'preact/hooks';
import { on } from '../core/bus';
import { datesBetween } from '../core/feed';
import { now, today } from '../core/dates';
import { setSetting, setting } from '../core/settings';
import { motionReduced } from '../core/theme';
import { Dialog, Field } from '../core/ui';
import { CALM, nextAct, type Prop, type Step } from './acts';
import { callIt, cheerFor, creatureName, naming, POSES, sheetOf, stage, type Pose } from './state';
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

const WALK = 62, RUN = 300; // pixels a second, at its smallest size
const between = (a: number, b: number) => a + Math.random() * (b - a);

export const Creature = ({ places, ground }: { places: Place[]; ground?: Ground }) => {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Place & { ms: number }>({ ...places[0], ms: 0 });
  const [pose, setPose] = useState<Pose>('idle');
  const [right, setRight] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [inWay, setInWay] = useState(false);
  const [says, setSays] = useState<string | null>(null);
  const [prop, setProp] = useState<Prop | null>(null);
  const taps = useRef(0), quiet = useRef(0), turn = useRef(0), timer = useRef(0), legs = useRef(0), moving = useRef(false), last = useRef('');
  const perch = useRef<HTMLElement | null>(null), life = useRef<() => void>(() => {});
  const room = setting('creatureRoom'), calm = motionReduced();
  const row = stage(), boxed = row === 0;

  const talk = (text: string, ms = 5000) => { setSays(text); quiet.current = Date.now() + ms; };
  /** Stops whatever it is doing, where it is, and leaves it in `next` for a moment before it carries on. */
  const interrupt = (next: Pose, ms: number) => {
    const el = box.current;
    turn.current++;
    clearTimeout(timer.current); clearInterval(legs.current);
    setProp(null);
    if (moving.current && el) {
      const r = el.getBoundingClientRect(), p = el.parentElement!.getBoundingClientRect();
      setPos(o => ({ ...o, left: `${r.left - p.left + r.width / 2}px`, bottom: `${p.bottom - r.bottom}px`, ms: 0 }));
      moving.current = false;
    }
    setPose(next);
    timer.current = window.setTimeout(() => life.current(), ms);
  };
  const cheer = (text: string | null) => { interrupt('happy', 1500); if (text) talk(text); };

  useEffect(() => on('activity', e => { if (!setting('creatureRoom')) { const c = cheerFor(e.type); if (c) cheer(c); } }), []);
  useEffect(() => {
    const el = box.current!, layer = el.parentElement!;
    perch.current = null;
    setProp(null); setHidden(false); setInWay(false);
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
      const play = async (steps: Step[]) => { for (const [p, ms] of steps) { setPose(p); if (!(await wait(ms))) return false; } return true; };
      const go = async (to: Place, how: 'walk' | 'run' | 'leap', legsOf: Pose[], each: number) => {
        const from = here(), target = x(to.left);
        const ms = calm || from === null ? 0 : how === 'leap' ? 450 : Math.max(300, (Math.abs(target - from) / ((how === 'run' ? RUN : WALK) * scale())) * 1000);
        if (from !== null && Math.abs(target - from) > 2) setRight(target > from);
        moving.current = ms > 0;
        setPos({ ...to, ms });
        if (!ms) return true;
        let j = 0;
        setPose(legsOf[0]);
        clearInterval(legs.current);
        legs.current = window.setInterval(() => setPose(legsOf[++j % legsOf.length]), each);
        const ok = await wait(ms);
        if (ok) { clearInterval(legs.current); moving.current = false; setPose('idle'); }
        return ok;
      };
      const walk = (to: Place) => go(to, 'walk', ['walk', 'walk2'], 180);
      const run = (to: Place) => go(to, 'run', boxed ? ['walk', 'walk2'] : ['leap', 'crouch'], 130);
      const free = () => {
        let all = (ground ? ground.places() : places).filter(p => Math.abs(x(p.left) - (here() ?? -99)) > 20);
        // On a phone the home picture is wider than the screen: keep to the part on show.
        const shown = all.filter(p => { const at = layer.getBoundingClientRect().left + x(p.left); return at > 20 && at < innerWidth - 20; });
        if (shown.length) all = shown;
        return all.filter(p => cover(x(p.left)) === 'no').sort(() => Math.random() - 0.5)[0] ?? null;
      };
      const floor = (left: number): Place => ({ left: `${left}px`, bottom: '0px', far: left > layer.clientWidth / 2 });
      const down = () => { const at = here() ?? 60; perch.current = null; return go(floor(at), 'leap', ['leap'], 999); };

      if (!(await wait(50))) return;
      for (;;) {
        if (calm) { const p = free(); if (ground && p && cover(here() ?? 0) !== 'no') setPos({ ...p, ms: 0 }); if (!(await play(CALM))) return; continue; }
        if (perch.current && (!perch.current.isConnected || Math.random() < 0.4)) { if (!(await play([['crouch', 350], ['crouch2', 250]])) || !(await down())) return; }
        const dice = Math.random(), to = free();
        if (!perch.current && ground && !boxed && dice < 0.3) {
          // Up on the edge of a card, where there is nothing to cover
          const ledge = ground.ledges(el)[0];
          if (ledge) {
            if (!(await walk(floor(ledge.left))) || !(await play([['look', 500], ['crouch', 300], ['crouch2', 300], ['crouch', 300]]))) return;
            if (ground.ledges(el).some(l => l.on === ledge.on)) {
              const top = ledge.on.getBoundingClientRect().top, bottom = layer.getBoundingClientRect().bottom;
              perch.current = ledge.on;
              if (!(await go({ ...floor(ledge.left), bottom: `calc(${bottom - top}px - 4px * var(--s))` }, 'leap', ['leap'], 999))) return;
            }
          }
        } else if (!perch.current && to && dice < 0.4) { const back = free(); if (!(await run(to)) || (back && !(await run(back)))) return; }
        else if (!perch.current && to && (dice < 0.85 || cover(here() ?? 0) !== 'no')) { if (!(await walk(to))) return; }
        if (!perch.current && cover(here() ?? 0) !== 'no' && free()) continue;
        const act = nextAct(last.current, boxed);
        last.current = act.id;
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
    return () => { turn.current++; clearTimeout(timer.current); clearInterval(legs.current); clearInterval(beat); document.removeEventListener('scroll', look, { capture: true }); };
  }, [room, places, ground, calm, boxed]);

  const poke = () => {
    if (room) { setSetting('creatureRoom', false); talk('Hello again.'); return; }
    if (!creatureName() && taps.current === 0) cheer('I don’t have a name yet.');
    else cheer(remark(taps.current));
    taps.current++;
    quiet.current = Date.now() + 9000;
  };
  return (
    <div ref={box} class={`creature ${pos.far ? 'far' : ''} ${right ? 'right' : ''}`} style={{ left: pos.left, bottom: pos.bottom, transitionDuration: `${pos.ms}ms` }} hidden={hidden} data-pose={pose}>
      {says && !hidden && (
        <div class="creature-says" role="status">
          {creatureName() && <b>{creatureName()}</b>}{says}
          <span>{!creatureName() && <button type="button" class="link" onClick={() => { naming.value = true; }}>Give a name</button>}
            <button type="button" class="link" onClick={() => setSetting('creatureRoom', true)}>Give me room</button></span>
        </div>
      )}
      {prop && <i class={`creature-${prop}`} aria-hidden="true">{prop === 'zzz' && <><b>z</b><b>z</b><b>z</b></>}</i>}
      <button type="button" class="creature-body" aria-label={room ? `Wake ${callIt()}` : `Talk to ${callIt()}`} onClick={poke}
        style={{ backgroundImage: `url(${sheetOf(setting('creatureCoat'))})`, backgroundPosition: `calc(${-POSES.indexOf(pose) * 48}px * var(--s)) calc(${-row * 48}px * var(--s))`, pointerEvents: inWay ? 'none' : undefined }} />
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
