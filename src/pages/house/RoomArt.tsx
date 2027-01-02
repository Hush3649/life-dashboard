import { useEffect, useRef } from 'preact/hooks';
import { setting } from '../../core/settings';
import { isDark, motionReduced } from '../../core/theme';
import { animate, H, light, moves, placesIn, W, type Lit, type Mood, type RoomKind } from './scene';

/** A room at night. It redraws when something in it changes, and only moves while it is on screen. */
export const RoomArt = ({ kind, lit, tap }: { kind: RoomKind; lit: Lit; tap: { main?: () => void; lamp?: () => void } }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const shown = useRef<Uint8ClampedArray<ArrayBuffer> | null>(null);
  const mood: Mood = isDark() ? setting('night') : 'dawn', key = JSON.stringify(lit), calm = motionReduced();
  useEffect(() => {
    const canvas = ref.current, ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const busy = moves(kind, mood, lit), drifts = !!lit.aurora?.on;
    let next = light(kind, mood, lit, 0);
    const from = shown.current ?? next, frame = ctx.createImageData(W, H);
    let fade = calm || from === next ? 1 : 0, tick = 0, seen = true, timer = 0;
    const base = new Uint8ClampedArray(next.length);
    const draw = () => {
      if (fade < 1) { fade = Math.min(1, fade + 0.2); for (let i = 0; i < next.length; i++) base[i] = from[i] + (next[i] - from[i]) * fade; } else base.set(next);
      shown.current = base;
      frame.data.set(base);
      animate(kind, mood, lit, base, frame.data, tick);
      ctx.putImageData(frame, 0, 0);
    };
    const step = () => {
      if (!seen || document.hidden) return;
      tick++;
      if (fade < 1 || (drifts && tick % 6 === 0)) { if (drifts && fade >= 1) next = light(kind, mood, lit, tick / 30); draw(); } else if (busy) { for (const r of animate(kind, mood, lit, base, frame.data, tick)) ctx.putImageData(frame, 0, 0, ...r); } else if (!drifts) clearInterval(timer);
    };
    draw();
    if (calm) return;
    timer = window.setInterval(step, 90);
    const watch = new IntersectionObserver(l => { seen = l.at(-1)!.isIntersecting; });
    watch.observe(canvas);
    return () => { clearInterval(timer); watch.disconnect(); };
  }, [kind, mood, key, calm]);
  const at = placesIn(kind);
  return (
    <div class="hs-art" aria-hidden="true">
      <canvas ref={ref} width={W} height={H} />
      {(['main', 'lamp'] as const).map(k => tap[k] && <button type="button" tabIndex={-1} key={k} style={{ left: `calc(50% + ${at[k].x - W / 2}px * var(--z))`, top: `calc(${at[k].y}px * var(--z))` }} onClick={tap[k]} />)}
    </div>
  );
};
