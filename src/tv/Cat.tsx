/** The cat, keeping the television company. He only pads along the bottom and naps: nothing here to click. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { setting } from '../core/settings';
import { motionReduced } from '../core/theme';
import { POSES, sheetOf, STAGES, type Pose } from '../creature/state';

const REST: [Pose, Pose, number][] = [['idle', 'blink', 9000], ['loaf', 'loaf2', 25000], ['wash', 'wash2', 6000], ['sleep', 'sleep', 40000], ['look', 'idle2', 7000]];
export const Cat = () => {
  const [at, setAt] = useState({ x: 12, ms: 0, right: false }), [pose, setPose] = useState<Pose>('loaf'), x = useRef(12);
  const calm = motionReduced();
  useEffect(() => {
    if (calm) { setPose('sleep'); return; }
    let timer = 0, flip = 0;
    const two = (a: Pose, b: Pose, each: number) => { let n = 0; clearInterval(flip); setPose(a); flip = window.setInterval(() => setPose(++n % 2 ? b : a), each); };
    const rest = () => { const [a, b, ms] = REST[Math.floor(Math.random() * REST.length)]; two(a, b, a === 'wash' ? 350 : 1600); timer = window.setTimeout(walk, ms); };
    const walk = () => {
      const to = 3 + Math.random() * 18, ms = Math.abs(to - x.current) * 420;
      setAt({ x: to, ms, right: to > x.current });
      x.current = to;
      two('walk', 'walk2', 180);
      timer = window.setTimeout(rest, ms);
    };
    rest();
    return () => { clearTimeout(timer); clearInterval(flip); };
  }, [calm]);
  return <i class="tv-cat" aria-hidden="true" style={{ left: `${at.x}%`, transitionDuration: `${at.ms}ms`, transform: at.right ? 'scaleX(-1)' : undefined, backgroundImage: `url(${sheetOf(setting('creatureCoat'))})`,
    backgroundPosition: `calc(${-POSES.indexOf(pose)} * 48px * var(--s)) calc(${-STAGES.indexOf('Cat')} * 48px * var(--s))` }} />;
};
