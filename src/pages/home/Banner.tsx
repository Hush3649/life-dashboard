import { useEffect, useMemo, useRef } from 'preact/hooks';
import { FileImage } from '../../core/ui';
import { go } from '../../core/nav';
import { setting } from '../../core/settings';
import { isDark } from '../../core/theme';
import { Creature } from '../../creature/Creature';
import { places } from './places';
import './banner.css';

const art = import.meta.glob<string>('../../art/**/*.png', { eager: true, import: 'default' });
const picture = (path: string) => `url(${art[`../../art/${path}.png`]})`;

// Places in the pictures, in the pictures' own pixels (860 by 184). Labels: middle and top. Creature: where its feet go.
const SCENES = {
  map: { labels: [[309, 49], [370, 37], [413, 109], [492, 23], [609, 123], [594, 74]], spots: [[335, 120], [450, 120], [519, 92], [482, 130], [450, 74], [548, 106]] },
  street: { labels: [[116, 152], [220, 152], [313, 152], [381, 152], [440, 152]], spots: [[330, 134], [175, 134], [430, 134], [250, 134], [385, 134]] },
};
const px = (n: number) => `calc(${n}px * var(--z))`;

export const Banner = () => {
  const kind = setting('banner');
  const pane = useRef<HTMLDivElement>(null);
  const scene = kind === 'street' ? 'street' : 'map';
  // On a phone the picture is wider than the screen: start on the part where the creature is.
  useEffect(() => { const el = pane.current; if (el) el.scrollLeft = kind === 'map' ? (el.scrollWidth - el.clientWidth) * 0.3 : 0; }, [kind]);
  const spots = useMemo(() => kind === 'own' ? [30, 60, 45, 76, 16].map(x => ({ left: `${x}%`, bottom: '64px', far: x > 50 }))
    : SCENES[scene].spots.map(([x, y]) => ({ left: px(x), bottom: `calc(${184 - y}px * var(--z) - 4px * var(--s))`, far: x > 460 })), [kind, scene]);
  if (kind === 'none') return null;
  const time = isDark() ? setting('night') : 'dawn';
  const list = places();
  const labels = list.map((p, i) => {
    const at = kind === 'own' ? null : SCENES[scene].labels[i];
    if (!p || (kind !== 'own' && !at)) return null;
    return <button type="button" key={i} style={at ? { left: px(at[0]), top: px(at[1]) } : undefined} onClick={() => go(p.page, p.focus ?? null)}><span>{p.name}</span><small class={p.lit ? 'lit' : ''}>{p.status}</small></button>;
  });
  return (
    <section class={`banner ${kind}`} ref={pane} aria-label="Your places" data-night={time}>
      <div class="banner-pane">
        <div class="banner-scene">
          {kind === 'own' ? (setting('bannerPicture') ? <FileImage id={setting('bannerPicture')} alt="" class="banner-own" /> : <p class="banner-none"><button type="button" class="link" onClick={() => go('preferences')}>Choose a picture in Settings</button></p>) : <>
            <i style={{ backgroundImage: picture(`${scene}/${time}`) }} />
            {list.map(p => p?.lit && p.light && <i key={p.light} style={{ backgroundImage: picture(`${scene}/${time}-${p.light}`) }} />)}
            {time !== 'dawn' && <i class={`weather ${time}`} style={{ backgroundImage: picture(`w-${time}`) }} />}
          </>}
          <div class="banner-places">{labels}</div>
          <Creature key={kind} places={spots} />
        </div>
      </div>
    </section>
  );
};
