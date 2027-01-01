/** The home page's weather card: the time, the date and the forecast for one place. */
import './style.css';
import { useEffect, useState } from 'preact/hooks';
import type { HomeCard } from '../core/registry';
import { fmtLong, fmtWeekday, now, today } from '../core/dates';
import { DEFAULTS, setSetting, setting } from '../core/settings';
import { Icon } from '../core/icons';
import { Dialog, Field, toast } from '../core/ui';
import { Sky, WeatherIcon } from './art';
import { clockIn, current, describe, elsewhere, findPlaces, hoursFrom, isToday, online, outlook, phase, refresh, trouble, upcoming, useForecast, type Place } from './data';

export const deg = (n: number) => `${Math.round(n) || 0}°`;

export const PlaceDialog = ({ close }: { close: () => void }) => {
  const [text, setText] = useState('');
  const [found, setFound] = useState<Place[] | null>(null);
  const [problem, setProblem] = useState('');
  const word = text.trim();
  useEffect(() => {
    setProblem('');
    if (word.length < 2) { setFound(null); return; }
    let gone = false;
    const wait = setTimeout(() => void findPlaces(word).then(p => { if (!gone) setFound(p); }, () => { if (!gone) { setFound(null); setProblem('Places could not be looked up. Check your connection and try again.'); } }), 300);
    return () => { gone = true; clearTimeout(wait); };
  }, [word]);
  const pick = (p: Place) => { setSetting('weatherPlace', p); toast(`Weather is now for ${p.name}`); close(); };
  const home = DEFAULTS.weatherPlace, here = setting('weatherPlace');
  const list = found ?? (here.lat === home.lat && here.lon === home.lon ? [] : [home]);
  return (
    <Dialog title="Weather location" onClose={close}>
      <Field label="Town or city" hint={`Now showing ${here.name}`}><input type="search" autofocus autocomplete="off" value={text} onInput={e => setText(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter' && found?.[0]) pick(found[0]); }} /></Field>
      {problem && <p class="muted" role="alert">{problem}</p>}
      {found && !found.length && <p class="muted">No place called "{word}" was found.</p>}
      <ul class="lines wx-places">{list.map(p => <li class="line" key={`${p.lat},${p.lon}`}><Icon of="map-pin" size={18} /><button type="button" onClick={() => pick(p)}><span>{p.name}</span><small>{p.region}</small></button></li>)}</ul>
    </Dialog>
  );
};

const Weather = () => {
  const { place, forecast: f } = useForecast();
  const [choosing, setChoosing] = useState(false);
  const t = now.value, is = f && current(f, t), zone = place.zone;
  const sky = is ? describe(is.code, is.day) : null;
  const days = f ? upcoming(f, t, zone) : [], first = days[0];
  const old = f ? Math.round((t - f.got) / 36e5) : 0;
  const hour = new Date(t).getHours();
  return (<>
    <section class="card wx" aria-label="Time and weather">
      <Sky sort={sky?.sort ?? 'clear'} phase={f ? phase(f, t) : hour > 7 && hour < 17 ? 'day' : 'night'} />
      <div class="wx-top">
        <div class="wx-when"><time class="wx-clock">{new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(t)}</time><p>{fmtLong(today.value)}</p></div>
        <div class="wx-now">
          <button type="button" class="wx-place" aria-label={`${place.name}, change location`} onClick={() => setChoosing(true)}><Icon of="map-pin" size={14} />{place.name}{elsewhere(t, zone) && <small>{clockIn(t, zone)} there</small>}<Icon of="down" size={14} /></button>
          {is && sky && <><div class="wx-temp"><WeatherIcon sort={sky.sort} day={is.day} size={64} /><b>{deg(is.temp)}</b></div>
            <p>{sky.text}{is.feels !== null && Math.round(is.feels) !== Math.round(is.temp) && `, feels like ${deg(is.feels)}`}</p></>}
        </div>
      </div>
      {f && is && first ? <>
        <ul class="wx-facts">
          <li><Icon of="umbrella" size={16} />{outlook(f, t, zone)}</li>
          {old < 2 && <li><Icon of="wind" size={16} />{Math.round(f.wind)} mph wind</li>}
          <li><Icon of={t < first.rise || t > first.set ? 'sunrise' : 'sunset'} size={16} />{t < first.rise ? `Sunrise ${clockIn(first.rise, zone)}` : t < first.set ? `Sunset ${clockIn(first.set, zone)}` : `Sunrise ${clockIn((days[1] ?? first).rise, zone)}`}</li>
        </ul>
        <ol class="wx-hours" tabIndex={0} aria-label="Next 12 hours">{hoursFrom(f, t).slice(0, 12).map((h, i) => { const d = describe(h.code, h.day); return (
          <li key={h.at}><small>{i ? clockIn(h.at, zone).slice(0, 2) : 'Now'}</small><WeatherIcon sort={d.sort} day={h.day} /><span class="wx-sr">{d.text}</span><b>{deg(i ? h.temp : is.temp)}</b><small class="wx-wet">{h.rain >= 20 ? `${h.rain}%` : ''}</small></li>); })}</ol>
        <ol class="wx-days" aria-label="Days ahead">{days.slice(0, 5).map(d => { const w = describe(d.code); return (
          <li key={d.day}><span>{isToday(d, t, zone) ? 'Today' : fmtWeekday(d.day)}</span><WeatherIcon sort={w.sort} day size={34} /><span class="wx-sr">{w.text}</span><div><b>{deg(d.high)}</b><small>{deg(d.low)}</small></div><small class="wx-wet">{d.rain >= 20 ? `${d.rain}%` : ''}</small></li>); })}</ol>
      </> : <p class="wx-none">{!online ? 'This copy does not fetch the weather.' : trouble.value ? <>The weather could not be fetched. <button type="button" class="link" onClick={() => void refresh(place)}>Try again</button></> : 'Fetching the weather…'}</p>}
      <p class="wx-by">{f && old >= 2 && `From ${old} hours ago. `}<a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Weather by Open-Meteo</a></p>
    </section>
    {choosing && <PlaceDialog close={() => setChoosing(false)} />}
  </>);
};
export const weatherCard: HomeCard = { id: 'weather', title: 'Weather', icon: 'cloud-sun', component: Weather, size: 2 };
