/** What the Fire Stick app adds when this page runs inside it. In an ordinary browser none of it is there. See android/. */
import { signal } from '@preact/signals';

export interface BoxApp { id: string; name: string; picture: string; wide: boolean }
interface Box { apps(): string; open(id: string): void }
const box = (globalThis as unknown as { LifeBox?: Box }).LifeBox;
export const inBox = !!box;

/** People reach for these first, so they lead until he has opened others more often. */
const FIRST = [/netflix/i, /iplayer/i, /prime video/i, /youtube/i, /disney/i, /itv/i, /channel 4|all 4/i, /\bnow\b/i, /spotify/i, /plex|kodi|stremio|vlc/i];
const COUNT = 'tv-opened';
const counts = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(COUNT) ?? '{}'); } catch { return {}; } };
const rank = (a: BoxApp) => { const n = FIRST.findIndex(r => r.test(a.name)); return n < 0 ? FIRST.length : n; };
export const sorted = (list: BoxApp[], opened: Record<string, number>) =>
  [...list].sort((a, b) => (opened[b.id] ?? 0) - (opened[a.id] ?? 0) || rank(a) - rank(b) || a.name.localeCompare(b.name));
export const apps = signal<BoxApp[]>([]);
export const readApps = () => { if (box) try { apps.value = sorted(JSON.parse(box.apps()), counts()); } catch { /* keep the ones already shown */ } };
export const openApp = (a: BoxApp) => {
  const c = counts();
  localStorage.setItem(COUNT, JSON.stringify({ ...c, [a.id]: (c[a.id] ?? 0) + 1 }));
  box?.open(a.id);
};
// The app is still reading the pictures when the page opens, and calls this once it has them.
if (box) (globalThis as unknown as { lifeApps: () => void }).lifeApps = readApps;
