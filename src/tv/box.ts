/** What the Fire Stick app adds when this page runs inside it. In an ordinary browser none of it is there. See android/. */
import { signal } from '@preact/signals';

export interface BoxApp { id: string; name: string; picture: string; wide: boolean }
interface Box { apps(): string; open(id: string): void; info?(): string; autostart?(on: boolean): void }
const box = (globalThis as unknown as { LifeBox?: Box }).LifeBox;
export const inBox = !!box;
/** From version 2 on, the app says which Android it runs on and whether it opens by itself. */
export interface Info { version: number; sdk: number; auto: boolean }
export const info = (): Info | null => { try { return box?.info ? JSON.parse(box.info()) : box ? { version: 1, sdk: 0, auto: false } : null; } catch { return null; } };
export const autostart = (on: boolean) => box?.autostart?.(on);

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

/* ---------- Quick launch: six places beside the clock ---------- */
export const PLACES = 6;
const PINS = 'tv-pins', OUT = 'tv-left-out';
const saved = (k: string): string[] => { try { const l = JSON.parse(localStorage.getItem(k) ?? '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
const pins = signal(box ? saved(PINS) : []), leftOut = signal(box ? saved(OUT) : []);
/** The places he filled himself, then the apps he opens most. */
export const fill = (list: BoxApp[], chosen: string[], out: string[]): BoxApp[] => {
  const mine = chosen.map(id => list.find(a => a.id === id)), rest = list.filter(a => !chosen.includes(a.id) && !out.includes(a.id));
  return Array.from({ length: PLACES }, (_, i) => mine[i] ?? rest.shift()).filter(a => a !== undefined);
};
export const dock = () => fill(apps.value, pins.value, leftOut.value);
const keep = (p: string[], o: string[]) => { pins.value = p; leftOut.value = o; localStorage.setItem(PINS, JSON.stringify(p)); localStorage.setItem(OUT, JSON.stringify(o)); };
/** Puts an app in a place. If it already had one, the two change places. */
export const pin = (id: string, place: number) => {
  const now = dock().map(a => a.id), was = now.indexOf(id);
  if (was >= 0) now[was] = now[place] ?? id;
  now[Math.min(place, now.length)] = id;
  keep(now, leftOut.peek().filter(x => x !== id));
};
export const unpin = (id: string) => keep(dock().map(a => a.id).filter(x => x !== id), [...leftOut.peek().filter(x => x !== id), id]);

// The app is still reading the pictures when the page opens, and calls this once it has them.
if (box) (globalThis as unknown as { lifeApps: () => void }).lifeApps = readApps;
