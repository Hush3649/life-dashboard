/** The dashboard on a television: a separate, read-only page at /tv, made for a remote and for reading across a room. */
import { render } from 'preact';
import { register } from '../core/registry';
import { tick, today } from '../core/dates';
import { startTheme } from '../core/theme';
import { eventDates, googleDates } from '../pages/calendar/data';
import { countdownDates } from '../pages/countdowns/data';
import { plans, sessions } from '../pages/fitness/data';
import { matchSessions } from '../pages/fitness/plan';
import { workouts } from '../pages/fitness/data';
import { todos } from '../pages/todo/data';
import { allJobs } from '../pages/maintenance/data';
import { renewalDates } from '../pages/renewals/data';
import { readApps } from './box';
import { connect, wake } from './link';
import { Tv } from './Tv';
import '../styles/theme.css';
import '../styles/base.css';
import '../weather/style.css';
import './tv.css';

// Only the dates of the pages it can show, without the pages themselves.
const none = () => null;
register({ id: 'calendar', title: 'Calendar', icon: 'calendar', group: 'today', component: none, dates: (a, b) => [...eventDates(a, b), ...googleDates(a, b)] });
register({ id: 'countdowns', title: 'Countdowns', icon: 'hourglass', group: 'grow', component: none, dates: countdownDates });
register({ id: 'todo', title: 'To do', icon: 'todo', group: 'today', component: none, dates: (a, b) => todos.all.filter(r => !r.data.done && r.data.due && r.data.due >= a && r.data.due <= b).map(r => ({ id: r.id, title: r.data.text, day: r.data.due! })) });
register({ id: 'fitness', title: 'Fitness', icon: 'dumbbell', group: 'body', component: none, dates: (a, b) => {
  const plan = new Map(plans.all.map(p => [p.id, p.data])), live = sessions.all.filter(s => !s.data.plan || plan.has(s.data.plan));
  const list = live.map(s => ({ ...s, data: { ...s.data, exercises: [] } })), did = matchSessions(list, workouts.all.map(w => ({ ...w, data: { ...w.data, exercises: [] } })));
  return live.filter(s => !s.data.skipped && s.data.day >= a && s.data.day <= b && (plan.get(s.data.plan)?.onCalendar ?? true)).map(s => ({ id: s.id, title: s.data.title, day: s.data.day, time: s.data.time ?? undefined, done: s.data.done || did.has(s.id) }));
} });

register({ id: 'maintenance', title: 'Home jobs', icon: 'wrench', group: 'home', component: none, dates: (a, b) => allJobs(today.value).filter(j => j.due >= a && j.due <= b).map(j => ({ id: j.r.id, title: j.r.data.title, day: j.due })) });
register({ id: 'renewals', title: 'Renewals', icon: 'file', group: 'home', component: none, dates: renewalDates });

startTheme();
render(<Tv />, document.getElementById('app')!);
connect();
readApps();
setInterval(tick, 10_000);

// Browsers that allow it keep the screen on. It has to be asked for again after every time the page was hidden.
const stayOn = () => void (navigator as any).wakeLock?.request('screen').catch(() => {});
stayOn();
document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); wake(); stayOn(); readApps(); } });
addEventListener('online', wake);
// Left open for weeks, it picks up the newest version once a night.
const opened = Date.now();
setInterval(async () => {
  if (new Date().getHours() !== 4 || Date.now() - opened < 2 * 36e5) return;
  try { if ((await fetch(location.href, { cache: 'reload' })).ok) location.reload(); } catch { /* no connection: tomorrow, then */ }
}, 20 * 6e4);
