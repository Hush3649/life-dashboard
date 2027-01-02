/** The colours stickies come in, or any other one picked by hand. */
import type { Rec } from '../core/store';
import { quickNotes } from '../pages/notes/data';
import { setSpot, spotOf, type Spot } from './data';
import '@fontsource/kalam/latin-400.css';

export const PAPERS: Record<string, string> = { yellow: '#ffe572', orange: '#ffc27d', red: '#ff9f8f', pink: '#ffabd0', purple: '#d2b9fa', blue: '#9fd6f8', teal: '#90e2d0', green: '#c2e98f', white: '#f5f2e8' };
const USUAL: Record<string, string> = { reminder: 'red', list: 'teal', todo: 'blue', milestone: 'orange', goal: 'orange' };
/** A sticky keeps its colour itself. Anything else stuck on the screen has one only there. */
export const tintNameOf = (r: Rec): string => (r.kind === 'quick-note' ? r.data.tint : spotOf(r.id)?.tint) ?? USUAL[r.kind] ?? 'yellow';
export const hexOf = (tint: string) => PAPERS[tint] ?? (/^#[\da-f]{6}$/i.test(tint) ? tint : PAPERS.yellow);
export const setTint = (r: Rec, tint: string, spot: Spot) => { if (r.kind === 'quick-note') quickNotes.patch(r.id, { tint }); else setSpot(r.id, { ...spot, tint }); };
/** Dark writing on light paper, light writing on dark. */
export const isDark = (hex: string) => { const n = [1, 3, 5].map(i => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * n[0] + 0.7152 * n[1] + 0.0722 * n[2] < 0.2; };
export const paperClass = (tint: string) => `paper ${isDark(hexOf(tint)) ? 'dark-paper' : ''}`;
/** Each one hangs a little differently, and always the same way. */
export const tiltOf = (id: string) => ([...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % 41) / 10 - 2;

export const TintPick = ({ value, set }: { value: string; set: (tint: string) => void }) => {
  const own = !PAPERS[value];
  return (
    <div class="tint-pick" role="group" aria-label="Colour">
      {Object.entries(PAPERS).map(([t, hex]) => <button type="button" key={t} aria-label={t[0].toUpperCase() + t.slice(1)} title={t[0].toUpperCase() + t.slice(1)} aria-pressed={value === t} style={{ '--tint': hex }} onClick={() => set(t)} />)}
      <label class={`tint-own ${own ? 'on' : ''}`} title="Any colour" style={{ '--tint': own ? hexOf(value) : undefined }}><input type="color" aria-label="Any colour" value={hexOf(value)} onChange={e => set(e.currentTarget.value)} /></label>
    </div>
  );
};
