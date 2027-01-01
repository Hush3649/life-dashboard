import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { brief, hoursOn, isShift } from '../briefing/data';
import { addDays, daysBetween, fmtLong, fmtShort, fmtWeekday, now, relative, relativeIn, tick, toDay, today, type Day } from '../core/dates';
import { byDay, datesBetween, type FeedItem } from '../core/feed';
import { Icon } from '../core/icons';
import { byOrder } from '../core/order';
import { motionReduced } from '../core/theme';
import { startOf, upcoming as countdownsAhead } from '../pages/countdowns/data';
import { typeOf } from '../pages/calendar/types';
import { toBuy } from '../pages/shopping/data';
import { openTodos } from '../pages/todo/data';
import { Sky, WeatherIcon } from '../weather/art';
import { clockIn, current, describe, hoursFrom, outlook, phase, upcoming, useForecast } from '../weather/data';
import { moveHighlight } from './arrows';
import { apps, inBox, openApp, type BoxApp } from './box';
import { Cat } from './Cat';
import { connect, link } from './link';
import { Tiles } from './tiles';

const TURN = 30_000;
const deg = (n: number) => `${Math.round(n) || 0}°`;
const clock = (t: number) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(t);
const keep = { get: (k: string) => localStorage.getItem(`tv-${k}`) === '1', set: (k: string, v: boolean) => localStorage.setItem(`tv-${k}`, v ? '1' : '0') };
/** The first few, and how many did not fit. */
const Some = <T,>({ of, max, each, none }: { of: readonly T[]; max: number; each: (x: T) => ComponentChildren; none: string }) => {
  const fits = of.length > max ? max - 1 : max;
  return of.length ? <ul>{of.slice(0, fits).map(each)}{of.length > fits && <li class="tv-more">and {of.length - fits} more</li>}</ul> : <p class="tv-none">{none}</p>;
};
const COLOUR: Record<string, string> = { event: 'yellow', google: 'blue', exercise: 'green', countdown: 'pink', task: 'purple' };
const colour = (i: FeedItem) => `var(--${COLOUR[typeOf(i)] ?? 'grey'})`;
/** Shifts first, and what is already done last. */
const byWeight = (a: FeedItem, b: FeedItem) => +isShift(b) - +isShift(a) || +!!a.done - +!!b.done;
/** Shifts keep one colour everywhere, also when they come from a calendar. */
const tint = (i: FeedItem) => (isShift(i) ? 'var(--blue)' : colour(i));
const key = (i: FeedItem) => `${i.page.id}${i.id}${i.day}${i.time ?? ''}`;
const Row = ({ i, t }: { i: FeedItem; t: Day }) => {
  const when = i.time || i.endTime ? hoursOn(i, t) : '';
  return <li class={i.done ? 'done' : ''} style={{ '--tint': tint(i) }}><i /><span>{i.title}</span>{when && <small>{when}</small>}</li>;
};

/** Something with a time, as two moments in milliseconds. Only what has an end is a stretch; the rest is a point. */
const span = (i: FeedItem) => { const from = startOf(i.day, i.time ?? null), to = i.endTime ? startOf(i.endDay ?? i.day, i.endTime) : from; return { from, to: Math.max(from, to) }; };
const inWords = (ms: number) => { const m = Math.max(1, Math.round(ms / 6e4)), h = Math.floor(m / 60); return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`; };
/** What is on now, or what comes next, with how long is left. */
const Hero = ({ list, t, calendar }: { list: FeedItem[]; t: Day; calendar: boolean }) => {
  const at = now.value, timed = list.filter(i => i.time && !i.done);
  const on = timed.filter(i => { const s = span(i); return s.from <= at && s.to > at; }).sort((a, b) => span(a).to - span(b).to)[0];
  const next = timed.filter(i => span(i).from > at).sort((a, b) => span(a).from - span(b).from)[0], main = on ?? next;
  if (!main) return calendar ? <section class="card tv-hero"><div><small>Next</small><b>Nothing with a time</b><span>The next two days are clear</span></div></section> : null;
  const s = span(main), done = on ? (at - s.from) / (s.to - s.from) : 0;
  return <section class="card tv-hero" style={{ '--tint': tint(main) }}>
    <div><small>{on ? 'Now' : 'Next'}</small><b>{main.title}</b><span>{main.day !== t && !on && `${relative(main.day, t)}, `}{hoursOn(main, on ? t : main.day)}</span></div>
    <p>{on ? 'Ends in' : 'Starts in'}<b>{inWords((on ? s.to : s.from) - at)}</b></p>
    {on && <span class="progress"><i style={{ width: `${done * 100}%` }} /></span>}
    {on && next && <em>Then {next.title}, {next.day !== t && `${relativeIn(next.day, t)} at `}{next.time}</em>}
  </section>;
};
/** The day from midnight to midnight, with a line where it is now. */
const Line = ({ list, t }: { list: FeedItem[]; t: Day }) => {
  const from = startOf(t, null), to = startOf(addDays(t, 1), null), at = (ms: number) => Math.max(0, Math.min(100, ((ms - from) / (to - from)) * 100));
  const timed = list.filter(i => i.time).map(i => ({ i, s: span(i) })).filter(x => x.s.to >= from && x.s.from < to);
  return <div class="tv-line" aria-hidden="true">
    {timed.map(({ i, s }) => <i key={key(i)} style={{ left: `${at(s.from)}%`, width: `${Math.max(.8, at(s.to) - at(s.from))}%`, '--tint': tint(i) }} />)}
    <b style={{ left: `${at(now.value)}%` }} />{[6, 12, 18].map(h => <small key={h} style={{ left: `${(h / 24) * 100}%` }}>{String(h).padStart(2, '0')}</small>)}
  </div>;
};
const Now = ({ parts }: { parts: string[] }) => {
  const t = today.value, b = brief(t), tomorrow = addDays(t, 1), all = datesBetween(addDays(t, -62), tomorrow);
  const on = (d: Day) => all.filter(i => i.day <= d && (i.endDay ?? i.day) >= d).sort(byWeight);
  const calendar = parts.includes('calendar'), dated = ['calendar', 'fitness', 'todo', 'countdowns', 'home'].some(p => parts.includes(p)), tiles = <Tiles />;
  return <div class="tv-now">
    {dated && <div class="tv-day">
      <Hero list={all} t={t} calendar={calendar} />
      <section class="card tv-two"><div><h2>Today{calendar && !b.shifts.length && b.nextShift && <small>Day off. Next shift {relativeIn(b.nextShift.day, t)}{b.nextShift.time && ` at ${b.nextShift.time}`}</small>}</h2><Some of={on(t)} max={5} each={i => <Row key={key(i)} i={i} t={t} />} none="Nothing planned. Enjoy it." /></div>
        {calendar && <Line list={all} t={t} />}
        <div class="tv-next"><h2>Tomorrow</h2><Some of={on(tomorrow)} max={3} each={i => <Row key={key(i)} i={i} t={tomorrow} />} none="Nothing planned" /></div></section>
    </div>}
    {tiles}
  </div>;
};
const Week = () => {
  const t = today.value, last = addDays(t, 6), on = byDay(datesBetween(addDays(t, -62), last), t, last);
  const { place, forecast: f } = useForecast(), sky = new Map((f ? upcoming(f, now.value, place.zone) : []).map(d => [d.day, d]));
  return <section class="card tv-week"><ol>{Array.from({ length: 7 }, (_, n) => addDays(t, n)).map(d => {
    const list = [...(on.get(d) ?? [])].sort(byWeight), w = sky.get(d), few = list.slice(0, 2);
    return <li key={d} class={d === t ? 'now' : ''}><div><b>{d === t ? 'Today' : fmtWeekday(d)}</b><small>{fmtShort(d)}</small></div>
      <p>{few.map(i => <span key={key(i)} class={i.done ? 'done' : isShift(i) ? 'shift' : ''} style={{ '--tint': tint(i) }}>{i.time && i.day === d && <small>{i.time}</small>}{i.title}</span>)}{list.length > few.length && <em>+{list.length - few.length}</em>}</p>
      {w && <aside><WeatherIcon sort={describe(w.code).sort} day />{deg(w.high)}</aside>}</li>;
  })}</ol></section>;
};
const Lists = ({ parts }: { parts: string[] }) => {
  const at = now.value, t = today.value, late = (due: Day | null) => !!due && due <= t;
  const tasks = [...openTodos()].sort((a, b) => +late(b.data.due) - +late(a.data.due) || +!!b.data.starred - +!!a.data.starred || byOrder(a, b));
  return <div class="tv-lists">
    {parts.includes('todo') && <section class="card"><h2><Icon of="todo" />To do</h2><Some of={tasks} max={7} none="All done" each={r => <li key={r.id} style={{ '--tint': 'var(--purple)' }}><i /><div><span>{r.data.text}</span>{r.data.due && <small class={late(r.data.due) ? 'late' : ''}>{r.data.due === t ? 'Today' : fmtShort(r.data.due)}</small>}</div></li>} /></section>}
    {parts.includes('shopping') && <section class="card"><h2><Icon of="shopping-basket" />Shopping</h2><Some of={toBuy()} max={9} none="Nothing to buy" each={r => <li key={r.id} style={{ '--tint': 'var(--green)' }}><i /><span>{r.data.text}</span></li>} /></section>}
    {parts.includes('countdowns') && <section class="card tv-count"><h2><Icon of="hourglass" />Countdowns</h2><Some of={countdownsAhead(at)} max={6} none="Nothing to count down to" each={({ r, s }) => {
      const n = daysBetween(toDay(new Date(at)), s.day);
      return <li key={r.id}><b>{s.here ? 'Now' : n <= 0 ? 'Today' : n}{!s.here && n > 0 && <small>{n === 1 ? 'day' : 'days'}</small>}</b><span>{r.data.title}</span></li>;
    }} /></section>}
  </div>;
};
const AppButton = ({ a }: { a: BoxApp }) => <button type="button" class={`tv-app ${a.wide ? 'wide' : ''}`} aria-label={a.name} onClick={() => openApp(a)}>{a.picture ? <img src={a.picture} alt="" /> : <span>{a.name}</span>}{!a.wide && a.picture && <span>{a.name}</span>}</button>;
const Apps = () => <section class="tv-apps" aria-label="Apps">{apps.value.map(a => <AppButton key={a.id} a={a} />)}</section>;
const VIEWS = [
  { id: 'now', name: 'Now', needs: null, of: Now },
  { id: 'week', name: 'Week', needs: ['calendar', 'fitness'], of: Week },
  { id: 'lists', name: 'Lists', needs: ['todo', 'shopping', 'countdowns'], of: Lists },
];

const Seconds = () => {
  const [s, setS] = useState(new Date().getSeconds());
  useEffect(() => { const t = setInterval(() => { const d = new Date(); setS(d.getSeconds()); if (!d.getSeconds()) tick(); }, 1000); return () => clearInterval(t); }, []);
  return <span class="tv-seconds"><i key={s ? 1 : 0} style={{ transform: `scaleX(${(s + 1) / 60})` }} /></span>;
};
const Clock = ({ big }: { big?: boolean }) => {
  const at = now.value, { place, forecast: f } = useForecast(), zone = place.zone, is = f && current(f, at), sky = is && describe(is.code, is.day), hour = new Date(at).getHours();
  const day = f && upcoming(f, at, zone)[0], sunUp = day && at < day.rise, sunDown = day && !sunUp && at < day.set;
  return <section class={`wx tv-clock ${big ? 'big' : 'card'}`}>
    <Sky sort={sky ? sky.sort : 'clear'} phase={f ? phase(f, at) : hour > 7 && hour < 17 ? 'day' : 'night'} />
    <time>{clock(at)}</time><Seconds /><p class="tv-date">{fmtLong(today.value)}</p>
    {is && sky && <><div class="tv-sky"><WeatherIcon sort={sky.sort} day={is.day} /><b>{deg(is.temp)}</b><span>{sky.text}<small>{place.name}</small></span></div>
      <p class="tv-outlook">{outlook(f, at, zone)}</p>
      {!big && <><ul class="tv-sun">{day && <li><Icon of="thermometer" />{deg(day.low)} to {deg(day.high)}</li>}{at - f.got < 2 * 36e5 && <li><Icon of="wind" />{Math.round(f.wind)} mph</li>}{day && (sunUp || sunDown) && <li><Icon of={sunUp ? 'sunrise' : 'sunset'} />{clockIn(sunUp ? day.rise : day.set, zone)}</li>}</ul>
        <ol class="tv-hours">{hoursFrom(f, at).filter((_, i) => i && i % 2 === 0).slice(0, 5).map(h => <li key={h.at}><small>{clockIn(h.at, zone).slice(0, 2)}</small><WeatherIcon sort={describe(h.code).sort} day={h.day} /><b>{deg(h.temp)}</b></li>)}</ol></>}
      <small class="tv-by">Weather by Open-Meteo</small></>}
  </section>;
};
const Full = () => {
  const [can, setCan] = useState(document.fullscreenEnabled && !document.fullscreenElement);
  useEffect(() => { const f = () => setCan(document.fullscreenEnabled && !document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  return can ? <button type="button" class="tv-icon" aria-label="Full screen" onClick={() => void document.documentElement.requestFullscreen().catch(() => {})}><Icon of="maximize" /></button> : null;
};
const On = ({ parts, got }: { parts: string[]; got: number }) => {
  const views = VIEWS.filter(v => !v.needs || v.needs.some(n => parts.includes(n)));
  const [n, setN] = useState(0), [held, setHeld] = useState(keep.get('held')), [hidden, setHidden] = useState(keep.get('hidden')), [all, setAll] = useState(false), [pressed, setPressed] = useState(0);
  const view = views[n % views.length], old = now.value - got > 10 * 6e4, some = apps.value, row = some.slice(0, 6), turning = !held && !hidden && !all && views.length > 1;
  const hold = (v: boolean) => { keep.set('held', v); setHeld(v); }, hide = (v: boolean) => { keep.set('hidden', v); setHidden(v); setAll(false); };
  // The first page has the most on it, so it stays longest. Anything pressed on the remote starts the wait again.
  const stay = view.id === 'now' ? TURN * 2 : TURN;
  useEffect(() => { if (!turning) return; const t = setTimeout(() => setN(n + 1), stay); return () => clearTimeout(t); }, [n, turning, stay, pressed]);
  // Silk moves a pointer and passes on only Play/Pause. The app, and other televisions, send the arrows as keys.
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      setPressed(x => x + 1);
      if (e.key === 'MediaPlayPause' || e.keyCode === 179) hold(!held);
      else if (!moveHighlight(e.key)) return;
      e.preventDefault();
    };
    addEventListener('keydown', press);
    // The app asks this first when Back is pressed. False means there is nothing to close here.
    (window as any).lifeBack = () => { if (all) setAll(false); return all; };
    return () => { removeEventListener('keydown', press); delete (window as any).lifeBack; };
  }, [held, all]);
  useEffect(() => { if (all) document.querySelector<HTMLElement>('.tv-apps .tv-app')?.focus(); }, [all]);
  return <div class={`tv-room ${hidden ? 'hidden' : ''}`}>
    <div class={`tv-side ${row.length && !hidden ? 'docked' : ''}`}><Clock big={hidden} />{row.length > 0 && !hidden && <section class="tv-dock" aria-label="Your apps">{row.map(a => <AppButton key={a.id} a={a} />)}</section>}</div>
    {!hidden && <main key={all ? 'apps' : view.id} class="tv-view" aria-label={all ? 'Apps' : view.name}>{all ? <Apps /> : <view.of parts={parts} />}</main>}
    <nav>
      <span class="tv-gap">{old && `Not connected. From ${clock(got)}.`}</span>
      {!hidden && views.map(v => <button type="button" key={v.id} aria-pressed={!all && v === view} onClick={() => { setAll(false); setN(views.indexOf(v)); }}>{v.name}{v === view && turning && !motionReduced() && <i key={`${n}-${pressed}`} style={{ animationDuration: `${stay}ms` }} />}</button>)}
      {!hidden && some.length > 0 && <button type="button" aria-pressed={all} onClick={() => setAll(!all)}>All apps</button>}
      {!hidden && views.length > 1 && <button type="button" class="tv-icon" aria-label={held ? 'Turn pages' : 'Stay on this page'} onClick={() => hold(!held)}><Icon of={held ? '<path d="M6 4.5v15l13-7.5z"/>' : '<path d="M8 5v14"/><path d="M16 5v14"/>'} /></button>}
      {!inBox && <Full />}
      <button type="button" onClick={() => hide(!hidden)}><Icon of="eye" />{hidden ? 'Show' : 'Hide'}</button>
    </nav>
    <Cat />
  </div>;
};
const Join = ({ code }: { code: string }) => <div class="tv-join">
  <section><h1>Connect this TV</h1><p class="tv-code" aria-label={code}>{code.slice(0, 3)}<span>{code.slice(3)}</span></p></section>
  <ol><li>Open your dashboard on your phone or computer.</li><li>Go to <b>Settings</b>, then <b>Account and sync</b>, then <b>Add a TV</b>.</li><li>Type this code and choose what the TV may show.</li></ol>
  <Cat />
</div>;
export const Tv = () => {
  const l = link.value;
  if (l.at === 'on') return <On parts={l.parts} got={l.got} />;
  if (l.at === 'code') return <Join code={l.code} />;
  return <div class="tv-join plain">{l.at === 'paused' ? <><h1>Still there?</h1><button type="button" class="btn primary" onClick={connect}>Show a new code</button></>
    : <p>{l.at === 'trouble' ? 'The dashboard cannot be reached. Trying again…' : 'One moment…'}</p>}</div>;
};
