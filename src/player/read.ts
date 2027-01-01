/** Reading the server's answer about the laptop. No side effects here, so it can be tested on its own. */
export interface Track { app: string; name: string; title: string; artist: string; album: string; playing: boolean; length: number; at: number; seek: boolean; next: boolean; previous: boolean }
export type Button = 'play' | 'pause' | 'next' | 'previous' | 'seek' | 'louder' | 'quieter' | 'mute' | 'open';
export interface Laptop {
  /** 'none' means that no laptop is connected. */
  state: 'none' | 'on';
  /** Its helper was heard from in the last minute. */
  awake: boolean;
  tracks: Track[];
  /** Programs it may open, by name. Nothing when its helper is too old to do that. */
  programs?: string[];
  art: string | null;
  /** When `tracks` was true, by this device's clock. */
  since: number;
}
const text = (x: unknown) => (typeof x === 'string' ? x : ''), num = (x: unknown) => (typeof x === 'number' && isFinite(x) && x > 0 ? x : 0);
/** Turns the server's answer into something safe to draw. */
export const read = (r: any, now: number, oldArt: string | null): Laptop => {
  if (r?.state !== 'on') return { state: 'none', awake: false, tracks: [], art: null, since: now };
  const list = Array.isArray(r.playing?.sessions) ? r.playing.sessions : [];
  const art = 'art' in r ? text(r.art) || null : oldArt;
  return {
    state: 'on', awake: typeof r.seen === 'number' && r.seen < 60, art, since: now - num(r.age) * 1000,
    ...(Array.isArray(r.programs) && { programs: r.programs.filter((x: unknown): x is string => !!text(x)) }),
    tracks: list.filter((t: any) => text(t?.title)).map((t: any): Track => ({ app: text(t.app), name: text(t.name), title: text(t.title), artist: text(t.artist), album: text(t.album), playing: !!t.playing, length: num(t.length), at: num(t.at), seek: !!t.seek, next: !!t.next, previous: !!t.previous })),
  };
};
/** Where a track is now, in seconds. */
export const place = (t: Track, since: number, now: number) => {
  const at = t.at + (t.playing ? Math.max(0, now - since) / 1000 : 0);
  return t.length ? Math.min(at, t.length) : at;
};
const STALE = 30 * 60_000;
/** Worth a card: something playing, or paused not long ago. */
export const showing = (l: Laptop | null, now: number) => (l?.awake && (l.tracks.some(t => t.playing) || now - l.since < STALE) ? l.tracks : []);
/** How long until the next look. */
export const pause = (l: Laptop) => (l.state === 'none' ? 300_000 : !l.awake ? 20_000 : l.tracks.length ? 3000 : 10_000);
