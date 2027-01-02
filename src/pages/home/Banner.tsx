import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Icon } from '../../core/icons';
import { FileImage } from '../../core/ui';
import { go } from '../../core/nav';
import { setting } from '../../core/settings';
import { isDark } from '../../core/theme';
import { Creature } from '../../creature/Creature';
import { AreaEditor } from '../areas/Editor';
import { drawIsland, HEIGHT, layout, type Building, type Night } from './island';
import { areaPlaces, ferryPlace, lightPlace, streetPlaces, type Place } from './places';
import './banner.css';

const art = import.meta.glob<string>('../../art/**/*.png', { eager: true, import: 'default' });
const picture = (path: string) => `url(${art[`../../art/${path}.png`]})`;
const px = (n: number) => `calc(${n}px * var(--z))`;
const feet = ([x, y]: [number, number], far: boolean) => ({ left: px(x), bottom: `calc(${HEIGHT - y}px * var(--z) - 4px * var(--s))`, far });

// The street's own pixels. Labels: middle and top. Creature: where its feet go.
const STREET = { labels: [[116, 152], [220, 152], [313, 152], [381, 152], [440, 152]], spots: [[330, 142], [175, 142], [430, 142], [250, 142], [385, 142]] as [number, number][] };
const STREET_SPOTS = STREET.spots.map(s => feet(s, s[0] > 460)), OWN_SPOTS = [30, 60, 45, 76, 16].map(x => ({ left: `${x}%`, bottom: '64px', far: x > 50 }));

const Label = ({ p, at }: { p: Place; at?: { x: number; y: number } }) => (
  <button type="button" data-place={p.id} style={at ? { left: px(at.x), top: px(at.y) } : undefined} onClick={p.open}><span>{p.name}</span><small class={p.lit ? 'lit' : ''}>{p.status}</small></button>
);
const Isle = ({ night, list }: { night: Night; list: Building[] }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = `${night}|${list.map(b => `${b.kind}${b.lit ? '*' : ''}`).join()}`;
  useLayoutEffect(() => {
    const c = ref.current!, { width, data } = drawIsland(night, list);
    c.width = width; c.height = HEIGHT;
    c.getContext('2d')!.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, width, HEIGHT), 0, 0);
  }, [key]);
  return <canvas ref={ref} aria-hidden="true" />;
};

export const Banner = () => {
  const kind = setting('banner');
  const pane = useRef<HTMLElement>(null);
  const [adding, setAdding] = useState(false);
  const list = areaPlaces(), kinds = list.map(p => p.kind).join();
  const at = useMemo(() => layout(kinds ? kinds.split(',') : []), [kinds]);
  // Where the picture is wider than the screen, start on the left, where the road does. On the street that is where the creature is.
  useEffect(() => { const el = pane.current; if (el) el.scrollLeft = 0; }, [kind]);
  const spots = useMemo(() => kind === 'own' ? OWN_SPOTS : kind === 'street' ? STREET_SPOTS : at.spots.map(s => feet([s.x, s.y], s.x > at.width / 2)), [kind, at]);
  if (kind === 'none') return null;
  const time: Night = isDark() ? setting('night') : 'dawn';
  const weather = time !== 'dawn' && <i class={`weather ${time}`} style={{ backgroundImage: picture(`w-${time}`) }} />;
  const street = kind === 'street' ? streetPlaces() : [];
  return (
    <section class={`banner ${kind} ${setting('bannerTall') ? '' : 'short'}`} ref={pane} aria-label="Your places" data-night={time} style={kind === 'map' ? { '--wide': at.width, '--view': at.view } : undefined}>
      <div class="banner-pane">
        <div class="banner-scene">
          {kind === 'own' && (setting('bannerPicture') ? <FileImage id={setting('bannerPicture')} alt="" class="banner-own" /> : <p class="banner-none"><button type="button" class="link" onClick={() => go('preferences')}>Choose a picture in Settings</button></p>)}
          {kind === 'street' && <>
            <i style={{ backgroundImage: picture(`street/${time}`) }} />
            {street.map(s => s.light && s.place?.lit && <i key={s.light} style={{ backgroundImage: picture(`street/${time}-${s.light}`) }} />)}
            {weather}
          </>}
          {kind === 'map' && <><Isle night={time} list={list} />{weather}</>}
          <div class="banner-places">
            {kind === 'street' && street.map((s, i) => s.place && <Label key={s.place.id} p={s.place} at={{ x: STREET.labels[i][0], y: STREET.labels[i][1] }} />)}
            {kind !== 'street' && list.map((p, i) => <Label key={p.id} p={p} at={kind === 'map' ? at.labels[i] : undefined} />)}
            {kind !== 'street' && <><Label p={lightPlace()} at={kind === 'map' ? at.light : undefined} /><Label p={ferryPlace()} at={kind === 'map' ? at.ferry : undefined} /></>}
            {kind === 'map' && <button type="button" class="banner-add" aria-label="Add a life area" title="Add a life area. The island grows to fit it" style={{ left: px(at.add.x), top: px(at.add.y) }} onClick={() => setAdding(true)}><Icon of="plus" size={14} />{!list.length && 'Add a life area'}</button>}
          </div>
          <Creature key={kind} places={spots} />
        </div>
      </div>
      {adding && <AreaEditor close={() => setAdding(false)} />}
    </section>
  );
};
