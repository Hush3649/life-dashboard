/** What a quick link may open, and whose logo it gets. No drawing here, so it can be tested on its own. */
import { safeUrl } from '../core/ui';

/** A program on the laptop that the helper opens, by the name of its shortcut. See src/player. */
const LAPTOP = 'laptop:';
export const laptopLink = (name: string) => LAPTOP + encodeURIComponent(name);
export const laptopName = (url: string) => { if (!url.startsWith(LAPTOP)) return null; try { return decodeURIComponent(url.slice(LAPTOP.length)) || null; } catch { return null; } };

/** Programs that come with a kind of link of their own, which any web page may ask the computer to open. */
export const PROGRAMS: { name: string; url: string }[] = [
  { name: 'Calculator', url: 'calculator:' }, { name: 'Camera', url: 'microsoft.windows.camera:' }, { name: 'Clock', url: 'ms-clock:' }, { name: 'Discord', url: 'discord:' }, { name: 'Epic Games', url: 'com.epicgames.launcher:' },
  { name: 'Microsoft Store', url: 'ms-windows-store:' }, { name: 'Obsidian', url: 'obsidian:' }, { name: 'Photos', url: 'ms-photos:' }, { name: 'Slack', url: 'slack:' }, { name: 'Spotify', url: 'spotify:' }, { name: 'Steam', url: 'steam://open/main' }, { name: 'Teams', url: 'msteams:' },
  { name: 'Telegram', url: 'tg:' }, { name: 'Visual Studio Code', url: 'vscode:' }, { name: 'WhatsApp', url: 'whatsapp:' }, { name: 'Windows Settings', url: 'ms-settings:' }, { name: 'Xbox', url: 'xbox:' }, { name: 'Zoom', url: 'zoommtg:' },
];
/** Only these kinds of link, so that nothing typed or pasted can run code in the page or reach into the computer. */
const KINDS = new Set(PROGRAMS.map(p => p.url.slice(0, p.url.indexOf(':') + 1)));
const programUrl = (s: string) => { const kind = /^([a-z][a-z\d+.-]*:)/i.exec(s)?.[1].toLowerCase(); return kind && KINDS.has(kind) && !/[\s"<>]/.test(s) ? s : null; };

export type Target = { type: 'web' | 'program'; href: string } | { type: 'laptop'; name: string };
/** What pressing a link does, or nothing when it is not safe to open. */
export const targetOf = (url: string): Target | null => {
  const s = url.trim(), name = laptopName(s), program = name ? null : programUrl(s), web = name || program ? null : safeUrl(s);
  return name ? { type: 'laptop', name } : program ? { type: 'program', href: program } : web ? { type: 'web', href: web } : null;
};
/** How well a logo's addresses fit: the longest one that the link's own address ends with. */
export const fits = (used: string, t: Target): number => {
  if (t.type === 'laptop') return 0;
  const host = t.type === 'web' ? new URL(t.href).hostname : '';
  return Math.max(0, ...used.split(' ').map(u => (u.endsWith(':') ? (t.type === 'program' && t.href.toLowerCase().startsWith(u) ? u.length : 0) : host === u || host.endsWith(`.${u}`) ? u.length : 0)));
};
/** Where a site keeps its own picture, best first. Asked of the site itself, so no other service learns which links there are. */
export const ownIcons = (href: string) => { const u = new URL(href); return u.hostname.includes('.') ? [`${u.origin}/apple-touch-icon.png`, `${u.origin}/favicon.ico`] : []; };
