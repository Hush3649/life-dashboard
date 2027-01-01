/** The small cards down the right of the Now page. Each place shows several in turn, so a big screen keeps saying something new. */
import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { addDays, daysBetween, fmtShort, fmtWeekday, now, toDay, today, type Day } from '../core/dates';
import { Icon } from '../core/icons';
import { byOrder } from '../core/order';
import { upcoming as countdownsAhead } from '../pages/countdowns/data';
import { days as energyDays } from '../pages/energy/data';
import { fmtMins, fmtNum, onDay, sleeps, steps, target, weekWorkouts, workouts } from '../pages/fitness/data';
import { goals, levelFor, milestones, totalXp, weeklyXp } from '../pages/goals/data';
import { allJobs } from '../pages/maintenance/data';
import { allRenewals } from '../pages/renewals/data';
import { toBuy } from '../pages/shopping/data';
import { openTodos } from '../pages/todo/data';

type Made = { id: string; icon: string; name: string; tint: string; body: ComponentChildren } | null;
const inDays = (n: number) => (n < 0 ? `${-n} ${n === -1 ? 'day' : 'days'} late` : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${n} days`);
const Lines = ({ of }: { of: { key: string; text: string; note?: string; hot?: boolean }[] }) => <ul>{of.slice(0, of.length > 4 ? 3 : 4).map(l => <li key={l.key}><span>{l.text}</span>{l.note && <small class={l.hot ? 'late' : ''}>{l.note}</small>}</li>)}{of.length > 4 && <li class="tv-more">and {of.length - 3} more</li>}</ul>;
/** Seven days as bars, the last one today. A day with nothing measured is a faint stub. */
const Bars = ({ of, max }: { of: { day: Day; n: number | null }[]; max?: number }) => {
  const top = Math.max(max ?? 0, ...of.map(d => d.n ?? 0), 1);
  return <ol class="tv-bars">{of.map(d => <li key={d.day} class={d.day === today.value ? 'now' : ''}><i class={d.n === null ? 'none' : ''} style={{ height: `${Math.max(4, ((d.n ?? 0) / top) * 100)}%` }} /><small>{fmtWeekday(d.day)[0]}</small></li>)}</ol>;
};
const week = () => Array.from({ length: 7 }, (_, i) => addDays(today.value, i - 6));

const health = (): Made => {
  const t = today.value, walked = onDay(steps.all, t)?.data.steps ?? null, goal = target('steps'), slept = onDay(sleeps.all, t)?.data.minutes ?? null;
  if (!steps.all.length && !sleeps.all.length) return null;
  const part = Math.min(1, (walked ?? 0) / goal), round = 2 * Math.PI * 42;
  return { id: 'health', icon: 'footprints', name: 'Steps and sleep', tint: 'green', body: <div class="tv-health">
    <svg viewBox="0 0 100 100" role="img" aria-label={`${walked ?? 0} of ${goal} steps`}><circle cx="50" cy="50" r="42" /><circle cx="50" cy="50" r="42" class="done" stroke-dasharray={`${part * round} ${round}`} /></svg>
    <div><b>{walked === null ? 'None yet' : fmtNum(walked)}</b><small>of {fmtNum(goal)}</small>{slept !== null && <p><Icon of="moon" />{fmtMins(slept)}</p>}</div>
    <Bars max={goal} of={week().map(d => ({ day: d, n: onDay(steps.all, d)?.data.steps ?? null }))} /></div> };
};
const active = (): Made => {
  const t = today.value, list = weekWorkouts(workouts.all, t), km = list.reduce((n, w) => n + (w.data.km ?? 0), 0), mins = list.reduce((n, w) => n + (w.data.minutes ?? 0), 0);
  if (!list.length || !mins) return null;
  return { id: 'active', icon: 'activity', name: 'This week', tint: 'orange', body: <dl class="tv-facts"><div><dt>{list.length}</dt><dd>{list.length === 1 ? 'workout' : 'workouts'}</dd></div><div><dt>{fmtMins(mins)}</dt><dd>active</dd></div>{km > 0 && <div><dt>{fmtNum(km, 1)}</dt><dd>km</dd></div>}</dl> };
};
const ahead = (): Made => {
  const at = now.value, list = countdownsAhead(at);
  if (!list.length) return null;
  return { id: 'countdowns', icon: 'hourglass', name: 'Counting down', tint: 'pink', body: <ul class="tv-big">{list.slice(0, 3).map(({ r, s }) => { const n = daysBetween(toDay(new Date(at)), s.day); return <li key={r.id}><b>{s.here ? 'Now' : n <= 0 ? 'Today' : n}</b><span>{r.data.title}</span></li>; })}</ul> };
};
const aims = (): Made => {
  const open = goals.all.filter(g => !g.data.done).sort(byOrder);
  if (!open.length) return null;
  const { level, into, need } = levelFor(totalXp()), points = weeklyXp(today.value, 1)[0].points;
  return { id: 'goals', icon: 'target', name: `Level ${level}`, tint: 'yellow', body: <><span class="progress"><i style={{ width: `${(into / need) * 100}%` }} /></span><p class="tv-note">{need - into} XP to level {level + 1}{points > 0 && `, ${points} earned this week`}</p>
    <ul>{open.slice(0, 2).map(g => { const stops = milestones.all.filter(m => m.data.goal === g.id), done = stops.filter(m => m.data.done).length, left = g.data.target ? daysBetween(today.value, g.data.target) : null; return <li key={g.id}><span>{g.data.title}</span><small class={left !== null && left < 0 ? 'late' : ''}>{left !== null ? inDays(left) : stops.length ? `${done} of ${stops.length}` : ''}</small></li>; })}</ul></> };
};
const house = (): Made => {
  const t = today.value;
  const list = [...allJobs(t).filter(j => j.left <= 30).map(j => ({ key: j.r.id, text: j.r.data.title, left: j.left })), ...allRenewals(t).filter(r => !r.inHand && r.left <= 60).map(r => ({ key: r.r.id, text: r.r.data.title, left: r.left }))].sort((a, b) => a.left - b.left);
  return list.length ? { id: 'home', icon: 'wrench', name: 'Around the home', tint: 'teal', body: <Lines of={list.map(l => ({ ...l, note: inDays(l.left), hot: l.left <= 0 }))} /> } : null;
};
const tasks = (): Made => {
  const t = today.value, due = (d: Day | null) => !!d && d <= t, list = [...openTodos()].sort((a, b) => +due(b.data.due) - +due(a.data.due) || +!!b.data.starred - +!!a.data.starred || byOrder(a, b));
  return list.length ? { id: 'todo', icon: 'todo', name: `To do, ${list.length}`, tint: 'purple', body: <Lines of={list.map(r => ({ key: r.id, text: r.data.text, note: r.data.due ? (r.data.due === t ? 'Today' : fmtShort(r.data.due)) : undefined, hot: due(r.data.due) }))} /> } : null;
};
const buy = (): Made => {
  const list = toBuy();
  return list.length ? { id: 'shopping', icon: 'shopping-basket', name: `Shopping, ${list.length}`, tint: 'green', body: <p class="tv-words">{list.slice(0, 9).map(r => <span key={r.id}>{r.data.text}</span>)}{list.length > 9 && <em>+{list.length - 9}</em>}</p> } : null;
};
const energy = (): Made => {
  const t = today.value, sum = (d: Day) => { const l = energyDays.all.filter(r => r.data.day === d); return l.length ? l.reduce((n, r) => n + r.data.kwh, 0) : null; };
  const list = week().map(d => ({ day: d, n: sum(d) })), last = [...list].reverse().find(d => d.n !== null && d.day < t);
  if (!last) return null;
  const others = list.filter(d => d.n !== null && d.day < last.day), usual = others.length > 2 ? others.reduce((n, d) => n + d.n!, 0) / others.length : null;
  const than = usual ? Math.round((last.n! / usual - 1) * 100) : null;
  return { id: 'energy', icon: 'zap', name: 'Energy', tint: 'yellow', body: <div class="tv-energy"><div><b>{fmtNum(last.n!, 1)}</b><small>kWh, {daysBetween(last.day, t) === 1 ? 'yesterday' : fmtShort(last.day)}</small>{than !== null && Math.abs(than) >= 5 && <p>{Math.abs(than)}% {than > 0 ? 'more' : 'less'} than this week's usual</p>}</div><Bars of={list} /></div> };
};

const SLOTS = [[health, aims, active], [ahead, house], [tasks, buy, energy]], EACH = 12_000;
/** One place that shows its cards in turn. The places change one after another, never all at once. */
const Slot = ({ cards, offset }: { cards: NonNullable<Made>[]; offset: number }) => {
  const [n, setN] = useState(0), many = cards.length > 1;
  useEffect(() => {
    if (!many) return;
    let t = 0;
    const first = setTimeout(() => { setN(x => x + 1); t = window.setInterval(() => setN(x => x + 1), EACH); }, EACH / 2 + offset);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [many, offset]);
  const c = cards[n % cards.length];
  return <section key={c.id} class="card tv-tile" style={{ '--tint': `var(--${c.tint})` }} data-tile={c.id}><h2><Icon of={c.icon} />{c.name}{many && <span>{cards.map(x => <i key={x.id} class={x === c ? 'on' : ''} />)}</span>}</h2>{c.body}</section>;
};
export const Tiles = () => {
  const made = SLOTS.map(s => s.map(f => f()).filter(c => c !== null));
  // A place with nothing of its own borrows from the fullest one, so there are no holes while there is something to show.
  for (const m of made) if (!m.length) { const full = [...made].sort((a, b) => b.length - a.length)[0]; if (full.length > 1) m.push(full.pop()!); }
  const shown = made.filter(m => m.length);
  return shown.length ? <aside class="tv-tiles">{shown.map((m, i) => <Slot key={i} cards={m} offset={i * 4000} />)}</aside> : null;
};
