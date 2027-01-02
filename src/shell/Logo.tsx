/** The small picture on a quick link: its own, a known logo, the site's icon, or its first letter. */
import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { FileImage } from '../core/ui';
import { Icon } from '../core/icons';
import { fits, ownIcons, targetOf } from './links';

type Logos = typeof import('../art/logos').logos;
const logos = signal<Logos | null>(null);
let asked = false;
const load = () => { if (!asked) { asked = true; import('../art/logos').then(m => { logos.value = m.logos; }, () => { asked = false; }); } };

const SiteIcon = ({ href, letter }: { href: string; letter: string }) => {
  const [n, setN] = useState(0), list = ownIcons(href);
  return n < list.length ? <img src={list[n]} alt="" width={18} height={18} referrerpolicy="no-referrer" draggable={false} onError={() => setN(n + 1)} onLoad={e => { if (e.currentTarget.naturalWidth < 2) setN(n + 1); }} /> : <b>{letter}</b>;
};
export const Logo = ({ url, title, file }: { url: string; title: string; file?: string }) => {
  useEffect(load, []);
  const t = targetOf(url), letter = [...title.trim()][0]?.toUpperCase() ?? '?';
  if (file) return <span class="ql-logo own"><FileImage id={file} alt="" /></span>;
  if (!logos.value) return <span class="ql-logo" />;
  const best = t && logos.value.map(l => [fits(l.used, t), l] as const).reduce((a, b) => (b[0] > a[0] ? b : a));
  if (best?.[0]) return <span class="ql-logo" style={{ color: best[1].hex }} aria-hidden="true"><svg viewBox="0 0 24 24" width={14} height={14} fill="currentColor"><path d={best[1].d} /></svg></span>;
  return <span class="ql-logo" aria-hidden="true">{t?.type === 'web' ? <SiteIcon key={t.href} href={t.href} letter={letter} /> : t?.type === 'laptop' ? <b>{letter}</b> : <Icon of="app-window" size={14} />}</span>;
};
