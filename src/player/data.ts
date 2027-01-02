/** What is playing on the laptop, from the small helper that runs there (public/laptop-media.ps1). It is only held in memory: never saved on this device. */
import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { approvePlayer, gate, playerNow, playerPress, removePlayer, session, syncAvailable } from '../core/sync';
import { pause, place, read, type Button, type Laptop, type Track } from './read';

export const laptop = signal<Laptop | null>(null);
/** The last look failed, so the buttons may not reach it. */
export const lost = signal(false);
export const canPlay = () => syncAvailable && !!session.value && gate.value === 'open';

let artKey: string | null = null, timer = 0, watching = 0, turn = 0, hold = 0;
const look = async () => {
  clearTimeout(timer);
  const me = ++turn;
  if (!watching || document.hidden || !canPlay()) return;
  let next = 15_000;
  try {
    const r = await playerNow(artKey) as any;
    if (me !== turn) return;
    const now = Date.now(), l = read(r, now, laptop.peek()?.art ?? null);
    artKey = r?.artKey ?? null;
    // Just after a press the laptop may still give its old answer, so what was pressed stays on show.
    if (now > hold || l.state === 'none') laptop.value = l;
    else if (laptop.peek()) laptop.value = { ...laptop.peek()!, art: l.art };
    lost.value = false;
    next = now < hold ? 900 : pause(l);
  } catch { if (me !== turn) return; lost.value = true; }
  timer = window.setTimeout(look, next);
};
export const lookNow = () => void look();
/** Keeps `laptop` fresh while something on the page shows it. */
export const useLaptop = () => {
  const ready = canPlay();
  useEffect(() => {
    if (!ready) return;
    watching++;
    void look();
    return () => { if (!--watching) clearTimeout(timer); };
  }, [ready]);
  return laptop.value;
};
document.addEventListener('visibilitychange', () => { if (watching && !document.hidden) void look(); });
addEventListener('online', () => { if (watching) void look(); });
const forget = () => { laptop.value = null; artKey = null; };
session.subscribe(s => { if (!s) forget(); });

/** Presses a button on the laptop, and shows it as done at once. */
export const press = async (button: Button, t?: Track, seconds?: number) => {
  const l = laptop.peek(), now = Date.now();
  if (l && t && (button === 'play' || button === 'pause' || button === 'seek')) {
    hold = now + 4000;
    const tracks = l.tracks.map(x => ({ ...x, at: place(x, l.since, now), ...(x.app === t.app && (button === 'seek' ? { at: seconds! } : { playing: button === 'play' })) }));
    laptop.value = { ...l, tracks, since: now };
  }
  let ok = false;
  try { ok = await playerPress(button, t?.app || null, seconds ?? null); } catch { /* said below */ }
  if (!ok) { hold = 0; void look(); throw new Error('The laptop did not answer. Check that it is awake and online.'); }
  clearTimeout(timer);
  timer = window.setTimeout(look, 900);
};
/** Opens one of the programs in the laptop's own folder of shortcuts. */
export const openProgram = async (name: string) => {
  let ok = false;
  try { ok = canPlay() && await playerPress('open', name, null); } catch { /* said below */ }
  if (!ok) throw new Error(`${name} could not be opened. Check that the laptop is awake and that its shortcut is still in the folder.`);
};
export const approve = async (digits: string) => { await approvePlayer(digits); forget(); await look(); };
export const disconnect = async () => { await removePlayer(); forget(); await look(); };
