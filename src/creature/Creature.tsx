import { useEffect, useRef, useState } from 'preact/hooks';
import sheet from '../art/creature.png';
import { on } from '../core/bus';
import { datesBetween } from '../core/feed';
import { now, today } from '../core/dates';
import { setSetting, setting } from '../core/settings';
import { motionReduced } from '../core/theme';
import { Dialog, Field } from '../core/ui';
import { callIt, cheerFor, creatureName, naming, POSES, stage, type Pose } from './state';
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

/** `at` lists the places it can stand. `blocked` says a place would cover something, so it must not be there. */
export const Creature = ({ places, blocked }: { places: { left: string; bottom: string; /** Near the right edge, so the speech bubble opens leftwards. */ far?: boolean }[]; blocked?: (el: HTMLElement, left: string) => 'no' | 'busy' | 'covered' }) => {
  const box = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState(0);
  const [pose, setPose] = useState<Pose>('idle');
  const [right, setRight] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [says, setSays] = useState<string | null>(null);
  const taps = useRef(0), busy = useRef(0), quiet = useRef(0), at = useRef(0), legs = useRef(0);
  const room = setting('creatureRoom');
  const row = stage();
  const place = places[spot % places.length];

  const talk = (text: string, ms = 5000) => { setSays(text); quiet.current = Date.now() + ms; };
  const cheer = (text: string | null) => { setPose('happy'); busy.current = Date.now() + 1500; if (text) talk(text); };

  useEffect(() => on('activity', e => { if (!setting('creatureRoom')) { const c = cheerFor(e.type); if (c) cheer(c); } }), []);
  useEffect(() => {
    if (room) { setSays(null); setPose('sleep'); setHidden(false); return; }
    setPose('idle');
    let n = 0;
    const move = () => {
      const from = box.current;
      if (!from || places.length < 2) return;
      for (let i = 1; i < places.length; i++) {
        const to = (at.current + i) % places.length;
        if (blocked && blocked(from, places[to].left) !== 'no') continue;
        const a = parseFloat(places[at.current].left.replace(/^calc\(/, '')), b = parseFloat(places[to].left.replace(/^calc\(/, ''));
        at.current = to;
        setRight(b > a);
        setHidden(false);
        setSpot(to);
        if (motionReduced()) return;
        busy.current = Date.now() + 2400;
        let j = 0;
        setPose('walk');
        clearInterval(legs.current);
        legs.current = window.setInterval(() => {
          if (Date.now() >= busy.current) { clearInterval(legs.current); setPose('idle'); } else setPose(++j % 2 ? 'walk2' : 'walk');
        }, 200);
        return;
      }
    };
    const check = () => {
      if (!blocked || !box.current) return;
      const b = blocked(box.current, places[at.current].left);
      if (b === 'no') setHidden(false);
      else { if (b === 'covered') setHidden(true); if (Date.now() >= busy.current) move(); }
    };
    const beat = setInterval(() => {
      n++;
      if (Date.now() > quiet.current) setSays(null);
      check();
      if (Date.now() < busy.current) return;
      if (!motionReduced()) setPose(n % 7 === 0 ? 'blink' : n % 4 < 2 ? 'idle2' : 'idle'); else setPose('idle');
      if (n % 32 === 0 && Date.now() > quiet.current) move();
    }, 700);
    const scrolled = () => { if (blocked && box.current && blocked(box.current, places[at.current].left) === 'covered') setHidden(true); };
    check();
    document.addEventListener('scroll', scrolled, { capture: true, passive: true });
    return () => { clearInterval(beat); clearInterval(legs.current); document.removeEventListener('scroll', scrolled, { capture: true }); };
  }, [room, places]);

  const poke = () => {
    if (room) { setSetting('creatureRoom', false); cheer('Hello again.'); return; }
    if (!creatureName() && taps.current === 0) cheer('I don’t have a name yet.');
    else cheer(remark(taps.current));
    taps.current++;
    quiet.current = Date.now() + 9000;
  };
  const walking = pose === 'walk' || pose === 'walk2';
  return (
    <div ref={box} class={`creature ${place.far ? 'far' : ''}`} style={{ left: place.left, bottom: place.bottom }} hidden={hidden}>
      {says && !hidden && (
        <div class="creature-says" role="status">
          {creatureName() && <b>{creatureName()}</b>}{says}
          <span>{!creatureName() && <button type="button" class="link" onClick={() => { naming.value = true; }}>Give a name</button>}
            <button type="button" class="link" onClick={() => setSetting('creatureRoom', true)}>Give me room</button></span>
        </div>
      )}
      <button type="button" class="creature-body" aria-label={room ? `Wake ${callIt()}` : `Talk to ${callIt()}`} onClick={poke}
        style={{ backgroundImage: `url(${sheet})`, backgroundPosition: `calc(${-POSES.indexOf(pose) * 48}px * var(--s)) calc(${-row * 48}px * var(--s))`, transform: walking && right ? 'scaleX(-1)' : undefined }} />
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

const FLOOR = [84, 62, 38, 16, 50, 92].map(n => ({ left: `${n}%`, bottom: '0px', far: n > 50 }));
/** Would it stand on a button, a field, or a music or video player? Players must never be covered, so those hide it at once. */
const covers = (el: HTMLElement, left: string): 'no' | 'busy' | 'covered' => {
  const room = el.parentElement!.getBoundingClientRect();
  const size = el.querySelector('.creature-body')!.getBoundingClientRect();
  const now_ = el.getBoundingClientRect();
  const w = size.width || 48, x = room.left + (room.width * parseFloat(left)) / 100;
  const target = { left: x - w / 2, right: x + w / 2, top: room.bottom - w, bottom: room.bottom };
  // A player in the way of the walk counts too. The speech bubble may stand 150px above.
  const path = { left: Math.min(target.left, now_.left || target.left) - 130, right: Math.max(target.right, now_.right || target.right) + 130, top: target.top - 150, bottom: target.bottom };
  const hit = (r: DOMRect, a: typeof target) => r.width > 0 && r.left < a.right && r.right > a.left && r.top < a.bottom && r.bottom > a.top;
  const main = document.querySelector('main');
  if (!main) return 'no';
  if ([...main.querySelectorAll('[data-keep-clear], iframe')].some(p => hit(p.getBoundingClientRect(), path))) return 'covered';
  return [...main.querySelectorAll('button, a, input, select, textarea, canvas, [role=button]')].some(p => hit(p.getBoundingClientRect(), target)) ? 'busy' : 'no';
};
/** On every page but home it pads along the bottom edge. Asked for room, it stays home. */
export const Roaming = () => (setting('creatureRoom') ? null : <Creature places={FLOOR} blocked={covers} />);
