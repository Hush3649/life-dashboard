/** The home page's "Now playing" card: whatever is playing on the laptop, with its buttons. It is hidden while nothing is. */
import './style.css';
import { useEffect, useState } from 'preact/hooks';
import type { HomeCard } from '../core/registry';
import { Icon } from '../core/icons';
import { attempt, CardName } from '../core/ui';
import { laptop, lost, press, useLaptop } from './data';
import { place, showing, type Button, type Track } from './read';

export const clock = (s: number) => { const n = Math.floor(s), h = Math.floor(n / 3600), m = Math.floor(n / 60) % 60; return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(n % 60).padStart(2, '0')}`; };
const Press = ({ button, icon, label, t, size = 18, off, main }: { button: Button; icon: string; label: string; t?: Track; size?: number; off?: boolean; main?: boolean }) => (
  <button type="button" class={main ? 'np-main' : 'icon-btn'} aria-label={label} title={label} disabled={off} onClick={() => void attempt(() => press(button, t))}><Icon of={icon} size={size} /></button>
);
const Where = ({ t, since }: { t: Track; since: number }) => {
  const [, tick] = useState(0), [drag, setDrag] = useState<number | null>(null);
  useEffect(() => {
    if (!t.playing) return;
    const i = setInterval(() => { if (!document.hidden) tick(n => n + 1); }, 1000);
    return () => clearInterval(i);
  }, [t.playing]);
  const at = drag ?? place(t, since, Date.now()), part = `${(at / t.length) * 100}%`;
  return (
    <div class="np-where"><small>{clock(at)}</small>
      {t.seek ? <input type="range" aria-label="Position" aria-valuetext={`${clock(at)} of ${clock(t.length)}`} min={0} max={Math.floor(t.length)} value={Math.floor(at)} style={{ '--part': part }}
        onInput={e => setDrag(+e.currentTarget.value)} onChange={e => { const to = +e.currentTarget.value; setDrag(null); void attempt(() => press('seek', t, to)); }} />
        : <span class="progress"><i style={{ width: part }} /></span>}
      <small>{clock(t.length)}</small></div>
  );
};
const NowPlaying = () => {
  useLaptop();
  const l = laptop.value, [t, ...others] = showing(l, Date.now());
  const [broken, setBroken] = useState('');
  if (!l || !t) return null;
  const art = l.art && broken !== l.art ? l.art : null;
  return (
    <section class="card np" aria-label="Now playing on the laptop">
      {art && <div class="np-back" style={{ backgroundImage: `url("${art}")` }} />}
      <h2 class="eyebrow"><CardName>Now playing</CardName><small>{lost.value ? 'Reconnecting…' : t.name}</small></h2>
      <div class="np-row">
        {art ? <img src={art} alt="" width={60} height={60} onError={() => setBroken(art)} /> : <span class="np-none"><Icon of="music" size={24} /></span>}
        <div class="np-what"><b title={t.title}>{t.title}</b><span title={t.artist}>{t.artist || t.album || t.name}</span></div>
        <Press main button={t.playing ? 'pause' : 'play'} icon={t.playing ? 'pause' : 'play'} label={t.playing ? 'Pause' : 'Play'} t={t} size={20} />
      </div>
      {t.length > 0 && <Where key={`${t.app}${t.title}`} t={t} since={l.since} />}
      <div class="np-buttons">
        <Press button="previous" icon="skip-back" label="Previous" t={t} off={!t.previous} /><Press button="next" icon="skip-forward" label="Next" t={t} off={!t.next} /><i />
        <Press button="mute" icon="volume-off" label="Mute or unmute the laptop" /><Press button="quieter" icon="volume-down" label="Quieter" /><Press button="louder" icon="volume-up" label="Louder" />
      </div>
      {others.length > 0 && <ul class="np-others" aria-label="Also open">{others.map(o => <li key={o.app}><span><b>{o.title}</b><small>{o.name}</small></span><Press button={o.playing ? 'pause' : 'play'} icon={o.playing ? 'pause' : 'play'} label={`${o.playing ? 'Pause' : 'Play'} ${o.title}`} t={o} size={14} /></li>)}</ul>}
    </section>
  );
};
export const playerCard: HomeCard = { id: 'player', title: 'Now playing', icon: 'music', component: NowPlaying };
