/** Everything the board can show. Each card is given its size and says nothing (null) when it has nothing to show. */
import type { ComponentChildren } from 'preact';
import { brief, hoursOn, isShift } from '../briefing/data';
import { addDays, daysBetween, fmtShort, fmtWeekday, monthStart, now, relative, relativeIn, toDay, today, weekStart, type Day } from '../core/dates';
import { byDay, datesBetween, type FeedItem } from '../core/feed';
import { byOrder } from '../core/order';
import { creatureName } from '../creature/state';
import { startOf, upcoming as countdownsAhead } from '../pages/countdowns/data';
import { typeOf } from '../pages/calendar/types';
import { days as energyDays } from '../pages/energy/data';
import { burns, fmtMins, fmtNum, onDay, perWeek, plans, sessions, sleeps, steps, target, weekWorkouts, workouts } from '../pages/fitness/data';
import { goals, levelFor, milestones, totalXp, weeklyXp } from '../pages/goals/data';
import { allJobs } from '../pages/maintenance/data';
import { allRenewals } from '../pages/renewals/data';
import { toBuy } from '../pages/shopping/data';
import { openTodos } from '../pages/todo/data';
import { WeatherIcon } from '../weather/art';
import { describe, upcoming, useForecast } from '../weather/data';
import { linesIn, VIEWS, viewPicture, type Size } from './layout';
import tree from '../art/cat-tree.png';

export const deg = (n: number) => `${Math.round(n) || 0}°`;
/** What a card knows about its own size: columns, rows, and how many lines of text fit. */
export interface Room { w: number; h: number; lines: number; view: string }
type Body = ComponentChildren | null;
type Line = { key: string; text: string; note?: string; hot?: boolean; tint?: string; done?: boolean };

const Lines = ({ of, room, none }: { of: Line[]; room: number; none?: string }) => {
  const fits = of.length > room ? Math.max(1, room - 1) : room;
  return of.length ? <ul>{of.slice(0, fits).map(l => <li key={l.key} class={l.done ? 'done' : ''} style={l.tint ? { '--tint': l.tint } : undefined}>{l.tint && <i />}<span>{l.text}</span>{l.note && <small class={l.hot ? 'late' : ''}>{l.note}</small>}</li>)}{of.length > fits && <li class="tv-more">and {of.length - fits} more</li>}</ul>
    : none ? <p class="tv-none">{none}</p> : null;
};
/** The last so many days as bars, with a dashed line at the target. A day with nothing measured is a faint stub. */
const Bars = ({ of, aim, tick }: { of: { day: Day; n: number | null }[]; aim?: number; tick?: (d: Day, i: number) => string }) => {
  const top = Math.max(aim ?? 0, ...of.map(d => d.n ?? 0), 1) * 1.04;
  return <div class="tv-chart">{aim && <hr style={{ bottom: `${(aim / top) * 100}%` }} />}<ol class={tick && of.length < 10 && tick(of[0].day, 0).length > 1 ? 'ends' : ''}>{of.map((d, i) => <li key={d.day} class={i === of.length - 1 ? 'now' : ''}><i class={d.n === null ? 'none' : aim && d.n >= aim ? 'met' : ''} style={{ height: `${Math.max(3, ((d.n ?? 0) / top) * 100)}%` }} />{tick && <small>{tick(d.day, i)}</small>}</li>)}</ol></div>;
};
/** A line over the last so many days, filled underneath. Gaps are joined. */
const Curve = ({ of }: { of: (number | null)[] }) => {
  const known = of.flatMap((n, i) => (n === null ? [] : [{ x: (i / (of.length - 1)) * 100, n }]));
  if (known.length < 2) return null;
  const lo = Math.min(...known.map(k => k.n)) * .96, hi = Math.max(...known.map(k => k.n)), y = (n: number) => 38 - ((n - lo) / (hi - lo || 1)) * 34, line = known.map(k => `${k.x},${y(k.n)}`).join(' L');
  return <svg class="tv-curve" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path d={`M${known[0].x},40 L${line} L${known.at(-1)!.x},40 Z`} /><path d={`M${line}`} /></svg>;
};
const back = (n: number, to = today.value) => Array.from({ length: n }, (_, i) => addDays(to, i - n + 1));
/** Days that fit across a card: a week in one column, a month or more in a wide one. */
const span = (r: Room) => (r.w > 2 ? 56 : r.w > 1 ? 28 : r.h > 1 ? 14 : 7);
const letters = (n: number) => (n <= 14 ? (d: Day) => fmtWeekday(d)[0] : (d: Day, i: number) => (i % 7 === 6 && i < n - 3 ? fmtShort(d) : ''));
const mean = (of: (number | null)[]) => { const l = of.filter(n => n !== null); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : null; };
const Figure = ({ big, small, also }: { big: ComponentChildren; small: ComponentChildren; also?: ComponentChildren }) => <div class="tv-figure"><b>{big}</b><small>{small}</small>{also && <p>{also}</p>}</div>;

const COLOUR: Record<string, string> = { event: 'yellow', google: 'blue', exercise: 'green', countdown: 'pink', task: 'purple' };
/** Shifts keep one colour everywhere, also when they come from a calendar. */
const tint = (i: FeedItem) => (isShift(i) ? 'var(--blue)' : `var(--${COLOUR[typeOf(i)] ?? 'grey'})`);
/** Shifts first, and what is already done last. */
const byWeight = (a: FeedItem, b: FeedItem) => +isShift(b) - +isShift(a) || +!!a.done - +!!b.done;
const key = (i: FeedItem) => `${i.page.id}${i.id}${i.day}${i.time ?? ''}`;
const row = (i: FeedItem, t: Day): Line => ({ key: key(i), text: i.title, note: i.time || i.endTime ? hoursOn(i, t) : undefined, tint: tint(i), done: i.done });
const inDays = (n: number) => (n < 0 ? `${-n} ${n === -1 ? 'day' : 'days'} late` : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${n} days`);

/** Something with a time, as two moments in milliseconds. Only what has an end is a stretch; the rest is a point. */
const when = (i: FeedItem) => { const from = startOf(i.day, i.time ?? null), to = i.endTime ? startOf(i.endDay ?? i.day, i.endTime) : from; return { from, to: Math.max(from, to) }; };
const inWords = (ms: number) => { const m = Math.max(1, Math.round(ms / 6e4)), h = Math.floor(m / 60); return h >= 48 ? `${Math.round(h / 24)} days` : h ? `${h} h${m % 60 && h < 10 ? ` ${m % 60} min` : ''}` : `${m} min`; };
const soon = () => { const t = today.value; return datesBetween(addDays(t, -62), addDays(t, 6)); };

const Next = ({ room }: { room: Room }) => {
  const at = now.value, t = today.value, timed = soon().filter(i => i.time && !i.done);
  const on = timed.filter(i => { const s = when(i); return s.from <= at && s.to > at; }).sort((a, b) => when(a).to - when(b).to)[0];
  const next = timed.filter(i => when(i).from > at).sort((a, b) => when(a).from - when(b).from)[0], main = on ?? next;
  if (!main) { const b = brief(t); return <div class="tv-hero"><div><small>This week</small><b>Nothing with a time</b><span>{b.nextShift ? `Next shift ${relativeIn(b.nextShift.day, t)}` : 'The week ahead is clear'}</span></div></div>; }
  const s = when(main), done = on ? (at - s.from) / (s.to - s.from) : 0;
  return <div class="tv-hero" style={{ '--tint': tint(main) }}>
    <div><small>{on ? 'Now' : 'Next'}</small><b>{main.title}</b><span>{main.day !== t && !on && `${relative(main.day, t)}, `}{hoursOn(main, on ? t : main.day)}</span></div>
    <p>{on ? 'Ends in' : 'Starts in'}<b>{inWords((on ? s.to : s.from) - at)}</b></p>
    {on && <span class="progress"><i style={{ width: `${done * 100}%` }} /></span>}
    {on && next && room.h > 1 && <em>Then {next.title}, {next.day !== t && `${relativeIn(next.day, t)} at `}{next.time}</em>}
  </div>;
};
/** The day from midnight to midnight, with a line where it is now. */
const Hours = ({ list, t }: { list: FeedItem[]; t: Day }) => {
  const from = startOf(t, null), to = startOf(addDays(t, 1), null), at = (ms: number) => Math.max(0, Math.min(100, ((ms - from) / (to - from)) * 100));
  const timed = list.filter(i => i.time).map(i => ({ i, s: when(i) })).filter(x => x.s.to >= from && x.s.from < to);
  return <div class="tv-line" aria-hidden="true">
    {timed.map(({ i, s }) => <i key={key(i)} style={{ left: `${at(s.from)}%`, width: `${Math.max(.8, at(s.to) - at(s.from))}%`, '--tint': tint(i) }} />)}
    <b style={{ left: `${at(now.value)}%` }} />{[6, 12, 18].map(h => <small key={h} style={{ left: `${(h / 24) * 100}%` }}>{String(h).padStart(2, '0')}</small>)}
  </div>;
};
const Today = ({ room }: { room: Room }) => {
  const t = today.value, all = soon(), tomorrow = addDays(t, 1), on = (d: Day) => all.filter(i => i.day <= d && (i.endDay ?? i.day) >= d).sort(byWeight).map(i => row(i, d));
  if (room.lines < 6) return <Lines of={on(t)} room={room.lines} none="Nothing planned today" />;
  const left = room.lines - 2, a = on(t), b = on(tomorrow), few = Math.min(Math.max(1, b.length), Math.max(2, Math.floor(left * .4), left - Math.max(1, a.length)));
  return <div class="tv-two"><Lines of={a} room={left - few} none="Nothing planned today" /><Hours list={all} t={t} /><div><h3>Tomorrow</h3><Lines of={b} room={few} none="Nothing planned" /></div></div>;
};
const Week = ({ room }: { room: Room }) => {
  const t = today.value, last = addDays(t, 6), on = byDay(soon(), t, last), { place, forecast: f } = useForecast(), sky = new Map((f ? upcoming(f, now.value, place.zone) : []).map(d => [d.day, d]));
  const n = Math.min(7, Math.max(2, Math.floor(room.lines / 1.35)));
  return <ol class="tv-week">{Array.from({ length: n }, (_, i) => addDays(t, i)).map(d => {
    const list = [...(on.get(d) ?? [])].sort(byWeight), w = sky.get(d), few = list.slice(0, room.w > 2 ? 3 : room.w);
    return <li key={d} class={d === t ? 'now' : ''}><b>{d === t ? 'Today' : fmtWeekday(d)}</b>
      <p>{few.map(i => <span key={key(i)} class={`${i.done ? 'done' : ''} ${isShift(i) ? 'shift' : ''}`} style={{ '--tint': tint(i) }}>{i.time && i.day === d && <small>{i.time}</small>}{i.title}</span>)}{list.length > few.length && <em>+{list.length - few.length}</em>}</p>
      {w && <aside><WeatherIcon sort={describe(w.code).sort} day />{deg(w.high)}</aside>}</li>;
  })}</ol>;
};
const Month = () => {
  const t = today.value, first = monthStart(t), from = weekStart(first), n = Math.ceil(daysBetween(from, monthStart(addDays(first, 31))) / 7) * 7, all = datesBetween(addDays(from, -31), addDays(from, n));
  const on = (d: Day) => [...new Set(all.filter(i => i.day <= d && (i.endDay ?? i.day) >= d).sort(byWeight).map(tint))].slice(0, 3);
  return <div class="tv-month">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((l, i) => <small key={i}>{l}</small>)}{Array.from({ length: n }, (_, i) => addDays(from, i)).map(d =>
    <span key={d} class={d === t ? 'now' : d.slice(0, 7) !== t.slice(0, 7) ? 'out' : ''}>{+d.slice(8)}<u>{on(d).map(c => <i key={c} style={{ background: c }} />)}</u></span>)}</div>;
};
const Forecast = ({ room }: { room: Room }) => {
  const { place, forecast: f } = useForecast();
  if (!f) return null;
  const list = upcoming(f, now.value, place.zone).slice(0, Math.min(6, room.lines)), lo = Math.min(...list.map(d => d.low)), hi = Math.max(...list.map(d => d.high)), at = (n: number) => ((n - lo) / (hi - lo || 1)) * 100;
  return <ul class="tv-ahead">{list.map((d, i) => <li key={d.day}><span>{i ? fmtWeekday(d.day) : 'Today'}</span><WeatherIcon sort={describe(d.code).sort} day /><small>{deg(d.low)}</small><u><i style={{ left: `${at(d.low)}%`, right: `${100 - at(d.high)}%` }} /></u><small>{deg(d.high)}</small></li>)}</ul>;
};

const Steps = ({ room }: { room: Room }) => {
  if (!steps.all.length) return null;
  const t = today.value, walked = onDay(steps.all, t)?.data.steps ?? null, was = onDay(steps.all, addDays(t, -1))?.data.steps ?? null, aim = target('steps'), n = span(room), part = Math.min(1, (walked ?? was ?? 0) / aim), round = 2 * Math.PI * 42;
  const list = back(n).map(d => ({ day: d, n: onDay(steps.all, d)?.data.steps ?? null })), usual = mean(list.slice(0, -1).map(d => d.n));
  return <div class="tv-data"><svg class="tv-ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42" /><circle cx="50" cy="50" r="42" class="part" stroke-dasharray={`${part * round} ${round}`} /></svg>
    <Figure big={fmtNum(walked ?? was ?? 0)} small={walked === null && was !== null ? 'yesterday' : `of ${fmtNum(aim)}`} also={usual !== null && `Usually ${fmtNum(Math.round(usual / 100) * 100)}`} /><Bars of={list} aim={aim} tick={letters(n)} /></div>;
};
const Sleep = ({ room }: { room: Room }) => {
  const t = today.value, n = span(room), list = back(n).map(d => ({ day: d, n: onDay(sleeps.all, d)?.data.minutes ?? null })), last = [...list].reverse().find(d => d.n), usual = mean(list.map(d => d.n));
  return last ? <div class="tv-data"><Figure big={fmtMins(last.n!)} small={last.day === t ? 'last night' : fmtWeekday(last.day)} also={usual !== null && `${fmtMins(usual)} on average`} /><Bars of={list} aim={target('sleep') * 60} tick={letters(n)} /></div> : null;
};
const Burn = ({ room }: { room: Room }) => {
  const t = today.value, n = Math.max(14, span(room)), list = back(n, addDays(t, -1)).map(d => onDay(burns.all, d)?.data.total ?? null), first = list.findIndex(x => x !== null), at = list.findLastIndex(x => x !== null);
  if (at < 0) return null;
  const usual = mean(list), day = addDays(t, at - n);
  return <div class="tv-data"><Figure big={fmtNum(list[at]!)} small={`kcal, ${day === addDays(t, -1) ? 'yesterday' : fmtWeekday(day)}`} also={usual !== null && `Usually ${fmtNum(Math.round(usual / 10) * 10)}`} /><Curve of={list.slice(first)} /></div>;
};
const Runs = ({ room }: { room: Room }) => {
  const t = today.value, n = room.w > 1 ? 9 : 8, list = perWeek(workouts.all, t, n, w => w.km ?? 0);
  if (!list.some(w => w.value)) return null;
  return <div class="tv-data"><Figure big={fmtNum(list.at(-1)!.value, 1)} small="km this week" also={`${fmtNum(list.at(-2)!.value, 1)} km last week`} /><Bars of={list.map(w => ({ day: w.day, n: w.value }))} tick={(_, i) => (i === n - 1 ? 'Now' : i === 0 ? `${n - 1}w` : '')} /></div>;
};
const Activity = () => {
  const list = weekWorkouts(workouts.all, today.value), km = list.reduce((n, w) => n + (w.data.km ?? 0), 0), mins = list.reduce((n, w) => n + (w.data.minutes ?? 0), 0);
  return list.length ? <dl class="tv-facts"><div><dt>{list.length}</dt><dd>of {target('workouts')} workouts</dd></div><div><dt>{fmtMins(mins)}</dt><dd>active</dd></div>{km > 0 && <div><dt>{fmtNum(km, 1)}</dt><dd>km</dd></div>}</dl> : null;
};
const Training = ({ room }: { room: Room }) => {
  const t = today.value, live = plans.all.filter(p => p.data.end && p.data.end >= t).sort((a, b) => a.data.end.localeCompare(b.data.end))[0];
  const list = sessions.all.filter(s => s.data.day >= t && !s.data.done && !s.data.skipped && (!s.data.plan || plans.get(s.data.plan))).sort((a, b) => a.data.day.localeCompare(b.data.day));
  if (!list.length && !live) return null;
  const left = live ? daysBetween(t, live.data.end) : 0;
  return <>{live && <p class="tv-note"><b>{left}</b> {left === 1 ? 'day' : 'days'} to {live.data.raceKm ? `${fmtNum(live.data.raceKm, 1)} km race day` : `the end of ${live.data.name ?? 'the plan'}`}</p>}<Lines of={list.map(s => ({ key: s.id, text: s.data.title, note: s.data.day === t ? 'Today' : s.data.day === addDays(t, 1) ? 'Tomorrow' : daysBetween(t, s.data.day) < 7 ? fmtWeekday(s.data.day) : fmtShort(s.data.day), tint: 'var(--orange)' }))} room={room.lines - (live ? 1 : 0)} /></>;
};
const Goals = ({ room }: { room: Room }) => {
  const open = goals.all.filter(g => !g.data.done).sort(byOrder), { into, need, level } = levelFor(totalXp()), points = weeklyXp(today.value, 1)[0].points;
  return open.length ? <><span class="progress"><i style={{ width: `${(into / need) * 100}%` }} /></span><p class="tv-note">Level {level}, {need - into} XP to go{points > 0 && room.w > 1 && `, ${points} this week`}</p>
    <Lines room={room.lines - 1} of={open.map(g => { const stops = milestones.all.filter(m => m.data.goal === g.id), done = stops.filter(m => m.data.done).length, left = g.data.target ? daysBetween(today.value, g.data.target) : null; return { key: g.id, text: g.data.title, note: left !== null ? inDays(left) : stops.length ? `${done} of ${stops.length}` : undefined, hot: left !== null && left < 0 }; })} /></> : null;
};
const Countdowns = ({ room }: { room: Room }) => {
  const at = now.value, list = countdownsAhead(at);
  return list.length ? <ul class="tv-big">{list.slice(0, Math.max(2, Math.floor(room.lines / 1.25))).map(({ r, s }) => { const n = daysBetween(toDay(new Date(at)), s.day); return <li key={r.id}><b>{s.here ? 'Now' : n <= 0 ? 'Today' : n}</b><span>{r.data.title}</span></li>; })}</ul> : null;
};
const Home = ({ room }: { room: Room }) => {
  const t = today.value, list = [...allJobs(t).filter(j => j.left <= 30).map(j => ({ key: j.r.id, text: j.r.data.title, left: j.left })), ...allRenewals(t).filter(r => !r.inHand && r.left <= 60).map(r => ({ key: r.r.id, text: r.r.data.title, left: r.left }))].sort((a, b) => a.left - b.left);
  return list.length ? <Lines room={room.lines} of={list.map(l => ({ ...l, note: inDays(l.left), hot: l.left <= 0 }))} /> : null;
};
const Todo = ({ room }: { room: Room }) => {
  const t = today.value, due = (d: Day | null) => !!d && d <= t, list = [...openTodos()].sort((a, b) => +due(b.data.due) - +due(a.data.due) || +!!b.data.starred - +!!a.data.starred || byOrder(a, b));
  return list.length ? <Lines room={room.lines} of={list.map(r => ({ key: r.id, text: r.data.text, note: r.data.due ? (r.data.due === t ? 'Today' : fmtShort(r.data.due)) : undefined, hot: due(r.data.due) }))} /> : null;
};
const Shopping = ({ room }: { room: Room }) => {
  const list = toBuy(), fits = room.lines * (room.w > 1 ? 5 : 2);
  return list.length ? <p class="tv-words">{list.slice(0, fits).map(r => <span key={r.id}>{r.data.text}</span>)}{list.length > fits && <em>+{list.length - fits}</em>}</p> : null;
};
const Energy = ({ room }: { room: Room }) => {
  const t = today.value, n = span(room), list = back(n, addDays(t, -1)).map(d => { const l = energyDays.all.filter(r => r.data.day === d); return { day: d, n: l.length ? l.reduce((s, r) => s + r.data.kwh, 0) : null }; }), last = [...list].reverse().find(d => d.n !== null), usual = mean(list.map(d => d.n));
  return last ? <div class="tv-data"><Figure big={fmtNum(last.n!, 1)} small={`kWh, ${last.day === addDays(t, -1) ? 'yesterday' : fmtShort(last.day)}`} also={usual !== null && `${fmtNum(usual, 1)} on average`} /><Bars of={list} tick={letters(n)} /></div> : null;
};
const Photo = ({ room }: { room: Room }) => <><img src={viewPicture(room.view || 'dusk')} alt="" /><em>{VIEWS.find(v => v.id === (room.view || 'dusk'))?.name}</em></>;
/** His corner: Cat.tsx brings him here to eat, play and nap on the tree. */
const Corner = () => <><p class="tv-note">{creatureName() ? 'Feed him, play, or send him up for a nap' : 'Feed, play, or a nap up the tree'}</p><img class="tv-tree" src={tree} alt="" /></>;

const BODY: Record<string, (p: { room: Room }) => Body> = { next: Next, today: Today, week: Week, month: Month, forecast: Forecast, steps: Steps, sleep: Sleep, burn: Burn, runs: Runs, activity: Activity, training: Training, goals: Goals, countdowns: Countdowns, home: Home, todo: Todo, shopping: Shopping, energy: Energy, photo: Photo, cat: Corner };
/** Whether a card has anything to show. Called with the same signals it draws from, so the board packs again when that changes. */
export const has = (id: string): boolean => {
  const t = today.value;
  switch (id) {
    case 'steps': return steps.all.length > 0;
    case 'sleep': return sleeps.all.some(r => r.data.minutes && daysBetween(r.data.day, t) < 7);
    case 'burn': return burns.all.some(r => daysBetween(r.data.day, t) < 14);
    case 'runs': return workouts.all.some(r => r.data.km);
    case 'activity': return weekWorkouts(workouts.all, t).length > 0;
    case 'training': return sessions.all.some(s => s.data.day >= t && !s.data.done && !s.data.skipped && (!s.data.plan || plans.get(s.data.plan))) || plans.all.some(p => p.data.end >= t);
    case 'goals': return goals.all.some(g => !g.data.done);
    case 'countdowns': return countdownsAhead(now.value).length > 0;
    case 'home': return allJobs(t).some(j => j.left <= 30) || allRenewals(t).some(r => !r.inHand && r.left <= 60);
    case 'todo': return openTodos().length > 0;
    case 'shopping': return toBuy().length > 0;
    case 'energy': return energyDays.all.some(r => daysBetween(r.data.day, t) < 7);
    default: return true;
  }
};
export const CardBody = ({ id, w, h, size, view }: { id: string; w: number; h: number; size: Size; view: string }) => { const Of = BODY[id]; return <Of room={{ w, h, lines: linesIn(size, h), view }} />; };
