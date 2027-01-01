import { signal } from '@preact/signals';
import { fromShare } from './guess';

/** The text the box opens with, or null while it is shut. */
export const capturing = signal<string | null>(null);
export const openCapture = (text = '') => { capturing.value = text; };
export const closeCapture = () => {
  capturing.value = null;
  // What was shared stays in the address until now, so a reload or a sign-in on the way does not lose it.
  if (location.search) history.replaceState(null, '', location.pathname + location.hash);
};
/** Opens the box when the app was started from the phone's share menu, or from the app icon's own menu. */
export const startCapture = () => {
  const shared = fromShare(location.search);
  if (shared !== null) openCapture(shared);
  addEventListener('keydown', e => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.code !== 'KeyN' || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    openCapture();
  });
};
