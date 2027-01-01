import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { brief, hoursOn, isShift } from '../briefing/data';
import { addDays, daysBetween, fmtLong, fmtShort, fmtWeekday, now, toDay, today, type Day } from '../core/dates';
import { byDay, datesBetween, type FeedItem } from '../core/feed';
import { Icon } from '../core/icons';
import { byOrder } from '../core/order';
import { motionReduced } from '../core/theme';
import { upcoming as countdownsAhead } from '../pages/countdowns/data';
import { typeOf } from '../pages/calendar/types';
import { toBuy } from '../pages/shopping/data';
import { openTodos } from '../pages/todo/data';
import { WeatherIcon } from '../weather/art';
import { clockIn, current, describe, hoursFrom, outlook, upcoming, useForecast } from '../weather/data';
import { Cat } from './Cat';
import { connect, link } from './link';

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
const key = (i: FeedItem) => `${i.page.id}${i.id}${i.day}${i.time ?? ''}`;
const Row = ({ i, t }: { i: FeedItem; t: Day }) => {
  const when = i.time || i.endTime ? hoursOn(i, t) : '';
  return <li class={i.done ? 'done' : ''} style={{ '--tint': colour(i) }}><i /><span>{i.title}</span>{when && <small>{when}</small>}</li>;
};

const Today = ({ parts }: { parts: string[] }) => {
  const t = today.value, b = brief(t), tomorrow = addDays(t, 1);
  const list = datesBetween(addDays(t, -62), tomorrow).filter(i => !isShift(i));
  const on = (d: Day) => list.filter(i => i.day <= d && (i.endDay ?? i.day) >= d).sort(byWeight);
  const shift = parts.includes('calendar') && (b.shifts.length > 0 || !!b.nextShift), now_ = on(t), next = on(tomorrow);
  return <div class="tv-today">
    {shift && <section class="card tv-shift"><Icon of="briefcase" />{b.shifts.length ? b.shifts.slice(0, 2).map(i => <div key={key(i)}><b>{i.title}</b><span>{hoursOn(i, t)}</span></div>)
      : <div><b>Day off</b><span>Next: {b.nextShift!.title}, {fmtWeekday(b.nextShift!.day)}{daysBetween(t, b.nextShift!.day) > 6 && ` ${fmtShort(b.nextShift!.day)}`}{b.nextShift!.time && ` at ${b.nextShift!.time}`}</span></div>}</section>}
    <section class="card"><h2>Today</h2><Some of={now_} max={shift ? 5 : 7} each={i => <Row key={key(i)} i={i} t={t} />} none="Nothing planned. Enjoy it." /></section>
    <section class="card tv-next"><h2>Tomorrow</h2><Some of={next} max={3} each={i => <Row key={key(i)} i={i} t={tomorrow} />} none="Nothing planned" /></section>
  </div>;
};
const Week = () => {
  const t = today.value, last = addDays(t, 6), on = byDay(datesBetween(addDays(t, -62), last), t, last);
  const { place, forecast: f } = useForecast(), sky = new Map((f ? upcoming(f, now.value, place.zone) : []).map(d => [d.day, d]));
  return <section class="card tv-week"><ol>{Array.from({ length: 7 }, (_, n) => addDays(t, n)).map(d => {
    const list = [...(on.get(d) ?? [])].sort(byWeight), w = sky.get(d), few = list.slice(0, 2);
    return <li key={d} class={d === t ? 'now' : ''}><div><b>{d === t ? 'Today' : fmtWeekday(d)}</b><small>{fmtShort(d)}</small></div>
      <p>{few.map(i => <span key={key(i)} class={i.done ? 'done' : isShift(i) ? 'shift' : ''} style={{ '--tint': isShift(i) ? 'var(--blue)' : colour(i) }}>{i.time && i.day === d && <small>{i.time}</small>}{i.title}</span>)}{list.length > few.length && <em>+{list.length - few.length}</em>}</p>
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
const VIEWS = [
  { id: 'today', name: 'Today', needs: ['calendar', 'fitness', 'todo', 'countdowns'], of: Today },
  { id: 'week', name: 'Week', needs: ['calendar', 'fitness'], of: Week },
  { id: 'lists', name: 'Lists', needs: ['todo', 'shopping', 'countdowns'], of: Lists },
];

const Clock = ({ big }: { big?: boolean }) => {
  const at = now.value, { place, forecast: f } = useForecast(), is = f && current(f, at), sky = is && describe(is.code, is.day);
  return <section class={`tv-clock ${big ? 'big' : ''}`}>
    <time>{clock(at)}</time><p class="tv-date">{fmtLong(today.value)}</p>
    {is && sky && <><div class="tv-sky"><WeatherIcon sort={sky.sort} day={is.day} /><b>{deg(is.temp)}</b><span>{sky.text}<small>{place.name}</small></span></div>
      <p class="tv-outlook">{outlook(f, at, place.zone)}</p>
      <ol class="tv-hours">{hoursFrom(f, at).filter((_, i) => i && i % 2 === 0).slice(0, 5).map(h => <li key={h.at}><small>{clockIn(h.at, place.zone).slice(0, 2)}</small><WeatherIcon sort={describe(h.code).sort} day={h.day} /><b>{deg(h.temp)}</b></li>)}</ol>
      <small class="tv-by">Weather by Open-Meteo</small></>}
  </section>;
};
const Full = () => {
  const [can, setCan] = useState(document.fullscreenEnabled && !document.fullscreenElement);
  useEffect(() => { const f = () => setCan(document.fullscreenEnabled && !document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  return can ? <button type="button" onClick={() => void document.documentElement.requestFullscreen().catch(() => {})}><Icon of="maximize" />Full screen</button> : null;
};
const On = ({ parts, got }: { parts: string[]; got: number }) => {
  const views = VIEWS.filter(v => v.needs.some(n => parts.includes(n)));
  const [n, setN] = useState(0), [held, setHeld] = useState(keep.get('held')), [hidden, setHidden] = useState(keep.get('hidden'));
  const view = views[n % views.length], old = now.value - got > 10 * 6e4;
  const hold = (v: boolean) => { keep.set('held', v); setHeld(v); }, hide = (v: boolean) => { keep.set('hidden', v); setHidden(v); };
  // Choosing a page restarts the wait, so it never turns away just after it was chosen.
  useEffect(() => { if (held || hidden || views.length < 2) return; const t = setTimeout(() => setN(n + 1), TURN); return () => clearTimeout(t); }, [n, held, hidden, views.length]);
  // The Fire Stick's browser moves a pointer and passes on only Play/Pause. Other televisions send the arrows as keys.
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.key === 'MediaPlayPause' || e.keyCode === 179) hold(!held);
      else if (e.key === 'ArrowRight' && !hidden) setN(n + 1);
      else if (e.key === 'ArrowLeft' && !hidden) setN(n - 1 + views.length);
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  }, [n, held, hidden, views.length]);
  return <div class={`tv-room ${hidden ? 'hidden' : ''}`}>
    <Clock big={hidden} />
    {!hidden && <main key={view.id} class="tv-view" aria-label={view.name}><view.of parts={parts} /></main>}
    <nav>
      {!hidden && views.map(v => <button type="button" key={v.id} aria-pressed={v === view} onClick={() => setN(views.indexOf(v))}>{v.name}{v === view && !held && views.length > 1 && !motionReduced() && <i key={n} style={{ animationDuration: `${TURN}ms` }} />}</button>)}
      <span class="tv-gap">{old && `Not connected. From ${clock(got)}.`}</span>
      {!hidden && views.length > 1 && <button type="button" onClick={() => hold(!held)}>{held ? 'Turn pages' : 'Stay here'}</button>}
      <Full />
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
