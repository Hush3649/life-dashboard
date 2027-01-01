import { useEffect, useState } from 'preact/hooks';
import { FileImage } from '../../core/ui';
import { isDark } from '../../core/theme';
import { fin } from '../finance/data';
import { guessSite, siteHost, type Sub } from './data';

/** Where a logo might be, best first. With a Logo.dev key a name alone is enough; without one, the site's own small icon is used. */
export const logoUrls = (s: Pick<Sub, 'name' | 'site'>, key: string, dark: boolean): string[] => {
  const host = siteHost(s.site || guessSite(s.name));
  const q = `?token=${encodeURIComponent(key)}&size=64&retina=true&format=png&fallback=404&theme=${dark ? 'dark' : 'light'}`;
  return [
    ...(key && host ? [`https://img.logo.dev/${host}${q}`] : []),
    ...(key && !host && s.name.trim() ? [`https://img.logo.dev/name/${encodeURIComponent(s.name.trim())}${q}`] : []),
    ...(host ? [`https://icons.duckduckgo.com/ip3/${host}.ico`] : []),
  ];
};
export const Logo = ({ s, size = 40 }: { s: Pick<Sub, 'name' | 'site' | 'logo'>; size?: number }) => {
  const urls = !s.logo && fin('logosOnline') ? logoUrls(s, fin('logoKey'), isDark()) : [];
  const all = urls.join(' ');
  const [at, setAt] = useState(0);
  const [ok, setOk] = useState(false);
  useEffect(() => { setAt(0); setOk(false); }, [all]);
  // The first letter stays underneath until a picture has really loaded.
  return (
    <span class="logo" style={{ width: `${size}px`, height: `${size}px`, fontSize: `${size * 0.55}px` }} aria-hidden="true">
      {!ok && !s.logo && (s.name.trim()[0] ?? '?').toUpperCase()}
      {s.logo ? <FileImage id={s.logo} alt="" /> : urls[at] && <img key={urls[at]} src={urls[at]} alt="" loading="lazy" referrerpolicy="no-referrer" class={ok ? '' : 'waiting'} onLoad={() => setOk(true)} onError={() => { setOk(false); setAt(at + 1); }} />}
    </span>
  );
};
