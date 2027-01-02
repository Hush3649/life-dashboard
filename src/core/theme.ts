/** Turns the appearance settings into CSS variables and attributes on the root element. Colours live in theme.css. */
import { effect, signal } from '@preact/signals';
import { night } from './nights';
import { setting } from './settings';

const dark = matchMedia('(prefers-color-scheme: dark)');
const systemDark = signal(dark.matches);
dark.addEventListener('change', e => { systemDark.value = e.matches; });
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const systemCalm = signal(calm.matches);
calm.addEventListener('change', e => { systemCalm.value = e.matches; });

export const isDark = () => setting('mode') === 'dark' || (setting('mode') === 'system' && systemDark.value);
/** True when the setting or the device asks for less movement. */
export const motionReduced = () => setting('reduceMotion') || systemCalm.value;

type Rgb = [number, number, number];
const parse = (hex: string): Rgb => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const lum = (c: Rgb) => {
  const [r, g, b] = c.map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const textOn = (hex: string) => (contrast(parse(hex), [18, 14, 24]) >= contrast(parse(hex), [255, 255, 255]) ? '#120e18' : '#ffffff');
/** The accent, moved towards black or white until it can be read as text on `bg`. */
export const readable = (hex: string, bg: string, want = 4.5) => {
  const b = parse(bg);
  const to = lum(b) > 0.4 ? 0 : 255;
  let c = parse(hex);
  for (let i = 0; i < 20 && contrast(c, b) < want; i++) c = c.map(v => Math.round(v + (to - v) * 0.12)) as Rgb;
  return `#${c.map(v => v.toString(16).padStart(2, '0')).join('')}`;
};

export const startTheme = () => effect(() => {
  const root = document.documentElement;
  const d = isDark();
  root.dataset.theme = d ? 'dark' : 'light';
  root.dataset.night = night();
  root.dataset.font = setting('font');
  root.dataset.rows = setting('rows');
  root.dataset.contrast = setting('highContrast') ? 'high' : 'normal';
  root.dataset.motion = motionReduced() ? 'reduced' : 'full';
  root.style.setProperty('--radius', `${setting('corners')}px`);
  root.style.setProperty('--text-scale', String(setting('textSize') / 100));
  for (const p of ['--accent', '--on-accent', '--accent-ink']) root.style.removeProperty(p);
  const css = getComputedStyle(root);
  const accent = /^#[0-9a-f]{6}$/i.test(setting('accent')) ? setting('accent') : css.getPropertyValue('--accent').trim();
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--on-accent', textOn(accent));
  root.style.setProperty('--accent-ink', readable(accent, css.getPropertyValue('--panel').trim(), setting('highContrast') ? 7 : 4.5));
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', css.getPropertyValue('--bg').trim());
});
