import './style.css';
import { useEffect, useState } from 'preact/hooks';
import { definePage, type CheckIn, type DateItem, type Ending } from '../../core/registry';
import { emit } from '../../core/bus';
import { addDays, daysBetween, fmtFull, fmtShort, fmtWeekday, now, relative, relativeIn, today, weekStart, type Day } from '../../core/dates';
import { DaysLeft } from '../../core/DaysLeft';
import { Icon } from '../../core/icons';
import { Parts } from '../../core/Parts';
import { clearFocus, go, route } from '../../core/nav';
import { getRec, revision, type Rec } from '../../core/store';
import { CardName, confirmBox, Empty, openMenu, PageHead, Photo, Segmented, toast, toastDeleted } from '../../core/ui';
import { BarChart, LineChart, Ring } from './charts';
import {
  autoKcal, byNewest, exerciseNames, fmtMins, fmtNum, fmtPace, foods, foodsOn, goals, knownFoods, logSleep, logSteps, logWeight, mealAt, MEALS, onDay, pace, parseFood, perWeek, plans, sessions, setText, sleeps, SPORTS, steps, target, targetsChosen, totals, trackOf, volume, weekWorkouts, weights, workingSets, workouts,
  type Food, type Goal, type Meal, type Plan, type Session, type Workout,
} from './data';
import { EnergyCard, EnergyDays, ProfileForm, WeightForecast } from './calories';
import { addExamples, exampleRecords, removeExamples } from './examples';
import { blankSession, blankWorkout, DayForm, FoodForm, GoalForm, ImportForm, PlanForm, QUALITY, sessionFrom, SessionForm, sessionLine, SleepForm, TargetForm, WorkoutForm } from './forms';
import { GoalsHere } from '../goals/Glance';
import { currentValue, liftPoints, outlook, progress, show, smooth, weightPoints } from './goals';
import { activePlans, allTips, applyTip, isEmpty, kcalFor, liveSessions, log, matches, putAside, sessionDone, toggleSession, wantsStrength, watch } from './live';
import { offDays } from './nights';
import { DOW, dowOf, nextLoad } from './plan';
import { anyChanges, changedCard, CompareTab } from './against';
import { fitnessAnswers } from './answers';
import { RouteShape, WorkoutView } from './track';
import { linkOn } from '../connections/data';
import { SyncLine } from '../connections/line';

const ICON = 'dumbbell';
const TABS = [['today', 'Today'], ['workouts', 'Workouts'], ['compare', 'Compare'], ['plan', 'Plan'], ['goals', 'Goals'], ['food', 'Calories'], ['body', 'Body'], ['sleep', 'Sleep']] as const;
type Tab = (typeof TABS)[number][0];
type Form =
  | { f: 'workout'; rec?: Rec<Workout>; start: Workout } | { f: 'food'; rec?: Rec<Food>; day: Day; meal: Meal } | { f: 'weight' | 'steps' | 'sleep'; day: Day }
  | { f: 'targets' | 'import' | 'about' } | { f: 'goal'; rec?: Rec<Goal> } | { f: 'plan'; rec?: Rec<Plan>; preset?: Parameters<typeof PlanForm>[0]['preset'] } | { f: 'session'; rec?: Rec<Session>; start: Session };
type Open = (f: Form | { f: 'view'; id: string }) => void;
const count = (n: number, one: string, many = `${one}s`) => `${fmtNum(n)} ${n === 1 ? one : many}`;

/* ---------- Pieces ---------- */
const Rings = ({ open, small }: { open: Open; small?: boolean }) => {
  const t = today.value;
  const eaten = foodsOn(t), sum = totals(eaten);
  const night = onDay(sleeps.all, t)?.data.minutes ?? null;
  const done = weekWorkouts(workouts.all, t).length, walked = onDay(steps.all, t)?.data.steps ?? null;
  const kcal = kcalFor(t), log = linkOn('garmin') ? 'Not in from Garmin yet' : 'Tap to log';
  return (
    <div class="fit-rings">
      <Ring label="Steps" tone="steps" value={walked} target={target('steps')} show={n => fmtNum(n)} onClick={() => open({ f: 'steps', day: t })} note={walked === null ? log : `${fmtNum(target('steps') - walked)} to go`} />
      <Ring label="Calories" tone="eaten" value={eaten.length ? sum.kcal : null} target={kcal} show={n => fmtNum(n)} limit onClick={() => open({ f: 'food', day: t, meal: mealAt(new Date().getHours()) })} note={eaten.length ? `${fmtNum(kcal - sum.kcal)} left` : 'Tap to add food'} />
      {!small && <Ring label="Protein" tone="protein" value={eaten.length ? sum.protein : null} target={target('protein')} show={n => `${fmtNum(n)}g`} onClick={() => open({ f: 'food', day: t, meal: mealAt(new Date().getHours()) })} />}
      <Ring label="Sleep" tone="sleep" value={night} target={target('sleep') * 60} show={fmtMins} onClick={() => open({ f: 'sleep', day: t })} note={night === null ? log : undefined} />
      <Ring label="Workouts" tone="move" value={done} target={target('workouts')} show={n => String(n)} onClick={() => open({ f: 'workout', start: blankWorkout(t) })} note="This week" />
    </div>
  );
};

const logFrom = (s: Session, t: Day): Workout => ({
  ...blankWorkout(s.day < t ? s.day : t), title: s.title, sport: s.sport, km: s.km, minutes: s.minutes,
  exercises: s.exercises.map(e => { const l = nextLoad(e, workouts.all); return { name: e.name, sets: Array.from({ length: e.sets }, () => ({ kg: l.kg, reps: null })) }; }),
});
const SessionRow = ({ s, open, flash, full }: { s: Rec<Session>; open: Open; flash?: boolean; full?: boolean }) => {
  const d = s.data, t = today.value;
  const by = matches().get(s.id), done = sessionDone(s);
  const late = d.day < t && !done && !d.skipped;
  const menu = [
    ...(done ? [] : [{ label: 'Log it', run: () => open({ f: 'workout', start: logFrom(d, t) }) }]),
    { label: 'Edit or rename', run: () => open({ f: 'session', rec: s, start: d }) },
    ...(done ? [] : [
      { label: 'Move', children: [0, 1, 2, 3].map(n => addDays(t, n)).filter(x => x !== d.day).map(day => ({ label: relative(day, t), run: () => sessions.patch(s.id, { day, skipped: false }) })) },
      { label: d.skipped ? 'Put it back' : 'Skip it', run: () => sessions.patch(s.id, { skipped: !d.skipped }) },
    ]),
    { label: 'Delete', danger: true, run: () => { sessions.remove(s.id); toastDeleted('Session', s.id); } },
  ];
  return (
    <li id={`rec-${s.id}`} class={`todo fit-session ${done || d.skipped ? 'done' : ''} ${flash ? 'flash' : ''}`} onContextMenu={e => openMenu(e, menu, d.title)}>
      <input type="checkbox" class="tick" aria-label={`Done: ${d.title}, ${fmtShort(d.day)}`} checked={done} onChange={() => toggleSession(s)} />
      <div class="todo-main">
        <button type="button" class="todo-text" onClick={() => open({ f: 'session', rec: s, start: d })}>{d.title}</button>
        <p class="meta"><span class={late ? 'late' : d.day === t && !done ? 'now' : ''}>{relative(d.day, t)}{d.time && ` at ${d.time}`}</span>{(d.km || d.minutes || d.exercises.length > 0) && <span>{sessionLine(d)}</span>}{d.skipped && <span>Skipped</span>}{by && <span>Ticked by {by.data.title}{by.data.day !== d.day && ` on ${fmtShort(by.data.day)}`}</span>}</p>
        {full && !done && d.note && <p class="fit-note">{d.note}</p>}
        {full && !done && d.exercises.length > 0 && <ul class="fit-loads">{d.exercises.map(e => { const l = nextLoad(e, workouts.all); return <li key={e.name}><b>{e.name}</b><span>{e.sets} × {e.lo} to {e.hi}{l.kg ? ` at ${fmtNum(l.kg, 1)} kg` : ''}</span><small>{l.text}</small></li>; })}</ul>}
        {full && !done && <button type="button" class="btn" onClick={() => open({ f: 'workout', start: logFrom(d, t) })}>Log it</button>}
      </div>
      <button type="button" class="icon-btn" aria-label={`More for ${d.title}`} onClick={e => openMenu(e, menu, d.title)}><Icon of="dots" size={16} /></button>
    </li>
  );
};
/** How long each running plan and dated goal has left. */
const endings = (t: Day): Ending[] => [
  ...activePlans(t).map(p => ({ id: p.id, title: p.data.name, from: p.data.start, to: p.data.end })),
  ...goals.all.filter(g => g.data.by && g.data.by >= t && !g.data.doneDay).map(g => ({ id: g.id, title: g.data.title, from: g.data.startDay, to: g.data.by! })),
].sort((a, b) => a.to.localeCompare(b.to));
const Endings = () => {
  const list = endings(today.value).slice(0, 3);
  return list.length ? <ul class="fit-ends">{list.map(e => <li key={e.id}><button type="button" onClick={() => go('fitness', e.id)}><span>{e.title}</span><DaysLeft to={e.to} small /></button></li>)}</ul> : null;
};
const Tips = () => <>{allTips(today.value).map(({ plan, tip }) => (
  <div class="stuck fit-tipbox" key={tip.key}><Icon of="clock" /><span><b>{tip.title}</b> {tip.why}</span>
    <span class="buttons"><button type="button" class="btn primary" onClick={() => applyTip(plan, tip)}>{tip.yes}</button><button type="button" class="btn" onClick={() => putAside(plan, tip)}>Leave it</button></span></div>
))}</>;

const workoutLine = (w: Workout) => [
  w.km && `${fmtNum(w.km, 2)} km`, w.minutes && fmtMins(w.minutes), w.sport === 'run' && pace(w) && fmtPace(pace(w)!),
  w.exercises.length > 0 && count(w.exercises.reduce((n, e) => n + workingSets(e).length, 0), 'set'), volume(w) > 0 && `${fmtNum(volume(w))} kg lifted`, w.kcal && `${fmtNum(w.kcal)} kcal`, w.hr && `${w.hr} bpm`,
].filter(Boolean) as string[];
const WorkoutRow = ({ w, open, flash }: { w: Rec<Workout>; open: Open; flash?: boolean }) => {
  const edit = () => open({ f: 'workout', rec: w, start: w.data }), view = () => open({ f: 'view', id: w.id }), line = trackOf(w)?.line;
  const menu = [{ label: 'Details', run: view }, { label: 'Edit or rename', run: edit }, { label: 'Do it again today', run: () => open({ f: 'workout', start: { ...w.data, day: today.value, time: null, minutes: null, kcal: null, hr: null, notes: '', source: 'manual' } }) }, { label: 'Delete', danger: true, run: () => { workouts.remove(w.id); toastDeleted('Workout', w.id); } }];
  return (
    <li id={`rec-${w.id}`} class={`todo fit-work ${flash ? 'flash' : ''}`} onContextMenu={e => openMenu(e, menu, w.data.title)}>
      {line && <RouteShape line={line} />}
      <div class="todo-main">
        <button type="button" class="todo-text" onClick={view}>{w.data.title}</button>
        <p class="meta"><span>{relative(w.data.day, today.value)}</span>{w.data.title !== SPORTS[w.data.sport] && <span>{SPORTS[w.data.sport]}</span>}{workoutLine(w.data).map(x => <span key={x}>{x}</span>)}{w.data.source === 'hevy' && <span>From Hevy</span>}</p>
        {w.data.exercises.length > 0 && <details class="fit-sets"><summary>{w.data.exercises.map(e => e.name).join(', ')}</summary><ul>{w.data.exercises.map((e, i) => <li key={i}><b>{e.name}</b><span>{e.sets.map(s => `${setText(s)}${s.warmup ? ' (warm-up)' : ''}`).join(', ')}</span></li>)}</ul></details>}
      </div>
      <button type="button" class="icon-btn" aria-label={`More for ${w.data.title}`} onClick={e => openMenu(e, menu, w.data.title)}><Icon of="dots" size={16} /></button>
    </li>
  );
};

/* ---------- Tabs ---------- */
type P = { open: Open; flash: string; setTab: (t: Tab) => void };
const TodayTab = ({ open, flash, setTab }: P) => {
  const t = today.value;
  const due = liveSessions().filter(s => s.data.day === t || (s.data.day < t && daysBetween(s.data.day, t) < 2 && !sessionDone(s) && !s.data.skipped)).sort((a, b) => a.data.day.localeCompare(b.data.day));
  const next = liveSessions().filter(s => s.data.day > t && !s.data.skipped && !sessionDone(s)).sort((a, b) => a.data.day.localeCompare(b.data.day)).slice(0, 3);
  const recent = [...workouts.all].sort(byNewest).slice(0, 3);
  return (
    <Parts page="fitness:today" list={[
      { id: 'targets', title: "Today's targets", el: <section class="card"><div class="fit-head"><h2>Today's targets</h2><button type="button" class="link" onClick={() => open({ f: 'targets' })}>Change targets</button></div>
        <Rings open={open} />{!targetsChosen() && <p class="muted">These are starter targets. Change them to suit you.</p>}</section> },
      { id: 'tips', title: 'Plan suggestions', el: <Tips /> },
      { id: 'train', title: 'Training', el: <div class="cards">
        <section class="card"><h2>{due.length ? 'To train today' : next.length ? 'Rest day' : 'Training plan'}</h2>
          {due.length > 0 && <ul class="todos">{due.map(s => <SessionRow key={s.id} s={s} open={open} flash={flash === s.id} full />)}</ul>}
          {next.length > 0 && <><h3>Coming up</h3><ul class="todos">{next.map(s => <SessionRow key={s.id} s={s} open={open} flash={flash === s.id} />)}</ul></>}
          <Endings />
          {!due.length && !next.length && <><p class="muted">A plan starts from what you have logged and ticks itself off as you train.</p><button type="button" class="btn primary" onClick={() => open({ f: 'plan' })}>Make a plan</button></>}
        </section>
        <section class="card"><div class="fit-head"><h2>Latest workouts</h2><button type="button" class="link" onClick={() => setTab('workouts')}>See all</button></div>
          {recent.length ? <ul class="todos">{recent.map(w => <WorkoutRow key={w.id} w={w} open={open} />)}</ul> : <p class="muted">No workouts yet.</p>}</section>
      </div> },
      { id: 'energy', title: 'Calories in and out', el: <EnergyCard about={() => open({ f: 'about' })} eat={() => open({ f: 'food', day: t, meal: mealAt(new Date().getHours()) })} /> },
    ]} />
  );
};

const WorkoutsTab = ({ open, flash }: P) => {
  const t = today.value, all = [...workouts.all].sort(byNewest);
  const [sport, setSport] = useState('');
  const [lift, setLift] = useState('');
  const [shown, setShown] = useState(30);
  const used = Object.keys(SPORTS).filter(s => all.some(w => w.data.sport === s));
  const list = all.filter(w => !sport || w.data.sport === sport);
  const lifts = exerciseNames(all).filter(n => liftPoints(all, n).length > 1);
  const pick = lifts.includes(lift) ? lift : lifts[0];
  const points = pick ? liftPoints(all, pick) : [];
  const km = perWeek(all.filter(w => w.data.sport === 'run'), t, 12, w => w.km ?? 0), hours = perWeek(all, t, 12, w => (w.minutes ?? 0) / 60);
  useEffect(() => { const i = list.findIndex(w => w.id === flash); if (i >= shown) setShown(i + 10); }, [flash]);
  if (!all.length) return <Empty title="No workouts yet"><p>Log one, or bring in your history from Hevy.</p><p class="buttons"><button type="button" class="btn primary" onClick={() => open({ f: 'workout', start: blankWorkout(t) })}>Log a workout</button><button type="button" class="btn" onClick={() => open({ f: 'import' })}>Import from Hevy</button></p></Empty>;
  return (
    <Parts page="fitness:workouts" list={[
      { id: 'charts', title: 'Charts', el: <div class="cards">
        {hours.some(b => b.value) && <section class="card"><h2>Time training each week</h2><BarChart name="Training time" bars={hours} show={n => fmtMins(n * 60)} axis={n => `${fmtNum(n, 1)}h`} /></section>}
        {km.some(b => b.value) && <section class="card"><h2>Running each week</h2><BarChart name="Distance" bars={km} show={n => `${fmtNum(n, 1)} km`} /></section>}
        {pick && <section class="card"><div class="fit-head"><h2>Strength</h2><select aria-label="Exercise" value={pick} onChange={e => setLift(e.currentTarget.value)}>{lifts.map(n => <option key={n}>{n}</option>)}</select></div>
          <p class="muted">Estimated most you could lift once.</p><LineChart key={pick} name={`${pick}, estimated best`} dots={points} show={n => `${fmtNum(n, 1)} kg`} /></section>}
      </div> },
      { id: 'log', title: 'Every workout', head: true, el: <>
      {used.length > 1 && <div class="chips fit-wrap"><button type="button" class="chip" aria-pressed={!sport} onClick={() => setSport('')}>All</button>{used.map(s => <button type="button" class="chip" key={s} aria-pressed={sport === s} onClick={() => setSport(s)}>{SPORTS[s as keyof typeof SPORTS]}</button>)}</div>}
      <ul class="todos">{list.slice(0, shown).map(w => <WorkoutRow key={w.id} w={w} open={open} flash={flash === w.id} />)}</ul>
      {list.length > shown && <button type="button" class="btn" onClick={() => setShown(shown + 50)}>Show more ({list.length - shown} left)</button>}</> },
    ]} />
  );
};

const PlanCard = ({ p, open, flash }: { p: Rec<Plan>; open: Open; flash: string }) => {
  const t = today.value, d = p.data;
  const mine = sessions.all.filter(s => s.data.plan === p.id).sort((a, b) => a.data.day.localeCompare(b.data.day));
  const past = mine.filter(s => s.data.day < t || sessionDone(s)), done = mine.filter(sessionDone);
  const weeks = [...new Set(mine.map(s => weekStart(s.data.day)))];
  const here = weekStart(t);
  const [wk, setWk] = useState<Day | null>(null);
  const focused = mine.find(s => s.id === flash);
  useEffect(() => { if (focused) setWk(weekStart(focused.data.day)); }, [flash]);
  const shown = wk && weeks.includes(wk) ? wk : weeks.find(w => w >= here) ?? weeks.at(-1);
  const at = weeks.indexOf(shown!);
  const list = mine.filter(s => weekStart(s.data.day) === shown);
  const off = shown ? [...offDays(shown, addDays(shown, 6)).keys()].filter(x => weekStart(x) === shown).sort() : [];
  const edit = () => open({ f: 'plan', rec: p });
  const menu = [
    { label: 'Edit or rename', run: edit },
    { label: 'Add a session', run: () => open({ f: 'session', start: { ...blankSession(shown && shown > t ? shown : t, p.id), week: at + 1, time: d.time } }) },
    { label: d.onCalendar ? 'Take it off my calendar' : 'Put it on my calendar', run: () => plans.patch(p.id, { onCalendar: !d.onCalendar }) },
    { label: d.remind ? 'Stop reminders' : 'Remind me on the day', run: () => plans.patch(p.id, { remind: !d.remind, ...(d.remind ? {} : { onCalendar: true }) }) },
    { label: 'Delete plan', danger: true, run: () => void confirmBox({ title: `Delete ${d.name}?`, body: 'Its sessions go too. Your logged workouts stay. You can restore it for 30 days.', yes: 'Delete plan', danger: true }).then(ok => { if (ok) { plans.remove(p.id); toastDeleted('Plan', p.id); } }) },
  ];
  return (
    <section id={`rec-${p.id}`} class={`card ${flash === p.id ? 'flash' : ''}`} onContextMenu={e => openMenu(e, menu, d.name)}><Photo of="road" top />
      <div class="fit-head"><h2><button type="button" class="fit-name" onClick={edit}>{d.name}</button></h2><button type="button" class="icon-btn" aria-label={`More for ${d.name}`} onClick={e => openMenu(e, menu, d.name)}><Icon of="dots" size={16} /></button></div>
      <div class="fit-row"><p class="muted">{fmtShort(d.start)} to {fmtFull(d.end)}. {past.length ? `${done.length} of ${past.length} sessions done so far.` : `${count(mine.length, 'session')}.`}</p>{d.end >= t && <DaysLeft to={d.end} from={d.start} />}</div>
      <LastWeek mine={mine} />
      <ol class="fit-path" aria-label="Weeks">{weeks.map((w, i) => {
        const l = mine.filter(s => weekStart(s.data.day) === w && !s.data.skipped), n = l.filter(sessionDone).length;
        const state = l.length > 0 && n === l.length ? 'done' : w === here ? 'now' : w < here ? (n ? 'part' : 'miss') : '';
        return <li key={w}><button type="button" class={state} aria-pressed={w === shown} aria-label={`Week ${i + 1}, ${n} of ${l.length} done${w === here ? ', this week' : ''}`} onClick={() => setWk(w)}>{i + 1}</button></li>;
      })}</ol>
      <h3>Week {at + 1}{shown === here && ', this week'}</h3>
      {off.length > 0 && <p class="muted">Night shifts and rest: {off.map(x => DOW[dowOf(x)]).join(', ')}.</p>}
      <ul class="todos">{list.map(s => <SessionRow key={s.id} s={s} open={open} flash={flash === s.id} full={shown === here} />)}</ul>
      {d.notes.length > 0 && <details class="done-list"><summary>How this plan was made</summary><ul class="fit-facts">{d.notes.map(n => <li key={n}>{n}</li>)}</ul></details>}
    </section>
  );
};
/** Offers strength training beside a plan that is only running. */
const Beside = ({ open }: { open: Open }) => {
  const want = wantsStrength(today.value);
  if (!want) return null;
  const { plan, days, end } = want;
  return (
    <div class="stuck fit-tipbox"><Icon of="dumbbell" /><span><b>Add strength beside {plan.data.name}?</b> {days.map(d => DOW[d]).join(' and ')} would suit, clear of your runs. {workouts.all.some(w => w.data.exercises.length) ? 'It uses the exercises you already log.' : 'Import your Hevy file first and it uses the exercises and weights you already log.'}</span>
      <span class="buttons"><button type="button" class="btn primary" onClick={() => open({ f: 'plan', preset: { aim: 'strength', weekdays: days, end, name: `Strength beside ${plan.data.name}`, beside: plan.data.name } })}>Choose the days</button><button type="button" class="btn" onClick={() => plans.patch(plan.id, { aside: [...(plan.data.aside ?? []), 'strength'].slice(-50) })}>Leave it</button></span></div>
  );
};
/** What was planned last week and what was done. */
const LastWeek = ({ mine }: { mine: Rec<Session>[] }) => {
  const monday = weekStart(today.value), was = mine.filter(s => s.data.day >= addDays(monday, -7) && s.data.day < monday && !s.data.skipped);
  if (!was.length) return null;
  const km = was.reduce((n, s) => n + (s.data.km ?? 0), 0), ran = was.reduce((n, s) => n + (s.data.km ? matches().get(s.id)?.data.km ?? 0 : 0), 0);
  return <p class="muted">Last week you did {was.filter(sessionDone).length} of {was.length}{km > 0 && `, and ${fmtNum(ran, 1)} of ${fmtNum(km, 1)} km`}.</p>;
};
const PlanTab = ({ open, flash }: P) => {
  const t = today.value, on = activePlans(t), old = plans.all.filter(p => !on.includes(p)).sort((a, b) => b.data.end.localeCompare(a.data.end));
  const loose = sessions.all.filter(s => !s.data.plan).sort((a, b) => a.data.day.localeCompare(b.data.day));
  const soon = loose.filter(s => s.data.day >= t || !(sessionDone(s) || s.data.skipped));
  return (
    <>
      <div class="buttons"><button type="button" class="btn primary" onClick={() => open({ f: 'plan' })}><Icon of="plus" size={12} />New plan</button><button type="button" class="btn" onClick={() => open({ f: 'session', start: blankSession(t) })}>Plan one workout</button></div>
      <Tips />
      <Beside open={open} />
      {!on.length && !soon.length && <Empty title="No plan running"><p>Choose an aim and the days you can train. The plan starts from your own log.</p></Empty>}
      {on.map(p => <PlanCard key={p.id} p={p} open={open} flash={flash} />)}
      {soon.length > 0 && <section class="card"><h2>One-off workouts</h2><ul class="todos">{soon.map(s => <SessionRow key={s.id} s={s} open={open} flash={flash === s.id} />)}</ul></section>}
      {old.length > 0 && <details class="done-list" open={old.some(p => p.id === flash) || undefined}><summary>Finished plans ({old.length})</summary>{old.map(p => <PlanCard key={p.id} p={p} open={open} flash={flash} />)}</details>}
    </>
  );
};

const GoalCard = ({ g, open, flash }: { g: Rec<Goal>; open: Open; flash: boolean }) => {
  const t = today.value, d = g.data, value = currentValue(d, log(), t), part = progress(d, value), o = d.doneDay ? null : outlook(d, log(), t);
  const late = !d.doneDay && d.by && d.by < t;
  const edit = () => open({ f: 'goal', rec: g });
  const menu = [{ label: 'Edit or rename', run: edit }, { label: 'Delete', danger: true, run: () => { goals.remove(g.id); toastDeleted('Goal', g.id); } }];
  return (
    <section id={`rec-${g.id}`} class={`card fit-goal ${flash ? 'flash' : ''}`} onContextMenu={e => openMenu(e, menu, d.title)}>
      <div class="fit-head"><h2><button type="button" class="fit-name" onClick={edit}>{d.title}</button></h2><button type="button" class="icon-btn" aria-label={`More for ${d.title}`} onClick={e => openMenu(e, menu, d.title)}><Icon of="dots" size={16} /></button></div>
      <span class="progress" role="img" aria-label={`${Math.round(part * 100)}% there`}><i style={{ width: `${part * 100}%` }} /></span>
      {d.doneDay ? <p class="fit-won"><Icon of="check" />Reached {relativeIn(d.doneDay, t)}</p> : (
        <>
          <div class="fit-row"><p><b>{value === null ? 'Nothing logged yet' : `${d.type === 'lift' ? 'About ' : ''}${show(d.type, value)}`}</b> <span class="muted">towards {show(d.type, d.target)}{d.by && `, by ${fmtFull(d.by)}`}</span></p>
          {d.by && <DaysLeft to={d.by} from={d.startDay} />}</div>
          <p class={o!.tone === 'warn' || late ? 'fit-careful' : 'muted'}>{late ? 'The date has passed. ' : ''}{o!.text}</p>
          {(d.type === 'distance' || d.type === 'pace' || d.type === 'lift') && <button type="button" class="link" onClick={() => open({ f: 'plan', preset: { aim: d.type === 'lift' ? 'strength' : 'run', km: d.type === 'distance' ? d.target : d.km, end: d.by && daysBetween(t, d.by) >= 7 ? d.by : null, name: d.title } })}>Make a plan for this</button>}
        </>
      )}
    </section>
  );
};
const GoalsTab = ({ open, flash }: P) => {
  const all = [...goals.all].sort((a, b) => (a.data.by ?? '9').localeCompare(b.data.by ?? '9') || a.createdAt - b.createdAt);
  const todo = all.filter(g => !g.data.doneDay), done = all.filter(g => g.data.doneDay).sort((a, b) => b.data.doneDay!.localeCompare(a.data.doneDay!));
  return (
    <>
      <div class="buttons"><button type="button" class="btn primary" onClick={() => open({ f: 'goal' })}><Icon of="plus" size={12} />New goal</button></div>
      {!all.length && <Empty title="No fitness goals yet"><p>Set one and it tracks itself from what you log, with an honest idea of how long it takes.</p></Empty>}
      <div class="cards">{todo.map(g => <GoalCard key={g.id} g={g} open={open} flash={flash === g.id} />)}</div>
      <GoalsHere page="fitness" />
      {done.length > 0 && <><h2>Reached</h2><div class="cards">{done.map(g => <GoalCard key={g.id} g={g} open={open} flash={flash === g.id} />)}</div></>}
    </>
  );
};

const FoodTab = ({ open, flash }: P) => {
  const t = today.value;
  const [day, setDay] = useState(t);
  const focused = foods.get(flash);
  useEffect(() => { if (focused) setDay(focused.data.day); }, [flash]);
  const list = foodsOn(day), sum = totals(list), known = knownFoods(foods.all).slice(0, 8);
  const meal = mealAt(new Date(now.value).getHours());
  const add = (f: Food) => { const r = foods.add({ ...f, day, meal }); emit('activity', { type: 'fitness.food' }); toast(`${f.name} added to ${meal.toLowerCase()}`, { label: 'Undo', run: () => foods.remove(r.id) }); };
  const copyFrom = foodsOn(addDays(day, -1));
  return (
    <Parts page="fitness:food" list={[
      { id: 'energy', title: 'Calories in and out', el: <EnergyCard about={() => open({ f: 'about' })} /> },
      { id: 'meals', title: 'What you ate', el: <>
      <div class="cal-nav"><button type="button" class="icon-btn" aria-label="Day before" onClick={() => setDay(addDays(day, -1))}><Icon of="left" /></button><h2>{relative(day, t)}</h2>
        <button type="button" class="icon-btn" aria-label="Day after" disabled={day >= t} onClick={() => setDay(addDays(day, 1))}><Icon of="right" /></button>{day !== t && <button type="button" class="btn" onClick={() => setDay(t)}>Today</button>}</div>
      <section class="card fit-sums"><p><b>{fmtNum(sum.kcal)}</b><small>{day < t && autoKcal() ? 'kcal' : `of ${fmtNum(kcalFor(day))} kcal`}</small></p><p><b>{fmtNum(sum.protein)}g</b><small>of {fmtNum(target('protein'))}g protein</small></p><p><b>{fmtNum(sum.carbs)}g</b><small>carbs</small></p><p><b>{fmtNum(sum.fat)}g</b><small>fat</small></p></section>
      {known.length > 0 && <div><p class="muted">Add again to {meal.toLowerCase()}</p><div class="chips fit-wrap">{known.map(f => <button type="button" class="chip" key={f.name} onClick={() => add(f)}>{f.name} {fmtNum(f.kcal)}</button>)}</div></div>}
      <div class="cards">{MEALS.map(m => {
        const l = list.filter(f => f.data.meal === m);
        return (
          <section class="card" key={m}><div class="fit-head"><h2>{m}</h2><small>{l.length > 0 && `${fmtNum(totals(l).kcal)} kcal`}</small></div>
            <ul class="lines">{l.map(f => <li class={`line ${flash === f.id ? 'flash' : ''}`} id={`rec-${f.id}`} key={f.id} onContextMenu={e => openMenu(e, [
              { label: 'Edit or rename', run: () => open({ f: 'food', rec: f, day, meal: m }) },
              { label: 'Move to', children: MEALS.filter(x => x !== m).map(x => ({ label: x, run: () => foods.patch(f.id, { meal: x }) })) },
              { label: 'Delete', danger: true, run: () => { foods.remove(f.id); toastDeleted('Food', f.id); } },
            ], f.data.name)}><button type="button" onClick={() => open({ f: 'food', rec: f, day, meal: m })}><span>{f.data.name}</span><small>{fmtNum(f.data.kcal)} kcal{f.data.protein ? `, ${fmtNum(f.data.protein)}g protein` : ''}</small></button></li>)}</ul>
            <button type="button" class="link" onClick={() => open({ f: 'food', day, meal: m })}>Add to {m.toLowerCase()}</button></section>
        );
      })}</div>
      {!list.length && copyFrom.length > 0 && <button type="button" class="btn" onClick={() => { const ids = copyFrom.map(f => foods.add({ ...f.data, day }).id); toast('Copied the day before', { label: 'Undo', run: () => foods.remove(...ids) }); }}>Copy everything from the day before</button>}</> },
      { id: 'days', title: 'Day by day', el: <EnergyDays /> },
      { id: 'forecast', title: 'Weight forecast', el: <WeightForecast about={() => open({ f: 'about' })} /> },
    ]} />
  );
};

/** Every reading, to put right or take out. */
const Readings = ({ what, open }: { what: 'weight' | 'steps'; open: Open }) => {
  const [shown, setShown] = useState(30);
  const c = what === 'weight' ? weights : steps;
  const list = [...new Map([...c.all].sort((a, b) => a.updatedAt - b.updatedAt).map(r => [r.data.day, r])).values()].sort((a, b) => b.data.day.localeCompare(a.data.day));
  if (!list.length) return null;
  return (
    <details class="done-list"><summary>Edit {what === 'weight' ? 'weights' : 'steps'}</summary>
      <ul class="lines">{list.slice(0, shown).map(r => {
        const edit = () => open({ f: what, day: r.data.day }), text = 'kg' in r.data ? `${fmtNum(r.data.kg, 1)} kg` : fmtNum(r.data.steps);
        return <li class="line" key={r.id} onContextMenu={e => openMenu(e, [{ label: 'Edit', run: edit }, { label: 'Delete', danger: true, run: () => { c.remove(r.id); toastDeleted(what === 'weight' ? 'Weight' : 'Steps', r.id); } }], `${fmtFull(r.data.day)}, ${text}`)}><button type="button" onClick={edit}><span>{fmtFull(r.data.day)}</span><small>{text}</small></button></li>;
      })}</ul>
      {list.length > shown && <button type="button" class="btn" onClick={() => setShown(shown + 60)}>Show more</button>}
    </details>
  );
};
const RANGES = [['30', '30 days'], ['90', '3 months'], ['365', 'Year'], ['0', 'All']] as const;
const BodyTab = ({ open }: P) => {
  const t = today.value;
  const [range, setRange] = useState('90');
  const n = +range || 99999;
  const all = weightPoints(weights.all), from = all.filter(p => daysBetween(p.day, t) < n);
  const line = smooth(all).filter(p => daysBetween(p.day, t) < n);
  const aim = goals.all.find(g => g.data.type === 'weight' && !g.data.doneDay)?.data.target;
  const span = Math.min(30, n);
  const bars = Array.from({ length: span }, (_, i) => addDays(t, i - span + 1)).map(d => ({ day: d, value: onDay(steps.all, d)?.data.steps ?? 0 }));
  const walked = bars.filter(b => b.value);
  const change = line.length > 1 ? line.at(-1)!.value - line[0].value : null;
  return (
    <>
      <div class="fit-head"><div class="chips fit-wrap">{RANGES.map(([v, l]) => <button type="button" class="chip" key={v} aria-pressed={range === v} onClick={() => setRange(v)}>{l}</button>)}</div>
        <div class="buttons"><button type="button" class="btn" onClick={() => open({ f: 'weight', day: t })}>Log weight</button><button type="button" class="btn" onClick={() => open({ f: 'steps', day: t })}>Log steps</button></div></div>
      <Parts page="fitness:body" list={[
      { id: 'weight', title: 'Weight', el: <section class="card"><h2>Weight</h2>
        {from.length ? <><p class="muted">Latest {fmtNum(from.at(-1)!.value, 1)} kg.{change !== null && ` The seven-day average ${Math.abs(change) < 0.1 ? 'is steady' : `is ${change < 0 ? 'down' : 'up'} ${fmtNum(Math.abs(change), 1)} kg`} over this time.`} Each dot is one reading.</p>
          <LineChart name="Weight" dots={from} line={line} goal={aim ? { value: aim, label: `Goal ${fmtNum(aim, 1)} kg` } : undefined} show={x => `${fmtNum(x, 1)} kg`} /></> : <p class="muted">{all.length ? 'No readings in this time.' : 'Log your weight to start the chart.'}</p>}
        <Readings what="weight" open={open} /></section> },
      { id: 'forecast', title: 'Weight forecast', el: <WeightForecast about={() => open({ f: 'about' })} /> },
      { id: 'steps', title: 'Steps', el: <section class="card"><h2>Steps, last {span} days</h2>
        {walked.length ? <><p class="muted">{fmtNum(walked.reduce((a, b) => a + b.value, 0) / walked.length)} a day on average, over {count(walked.length, 'logged day')}.</p><BarChart name="Steps" bars={bars} goal={{ value: target('steps'), label: `Target ${fmtNum(target('steps'))}` }} show={x => fmtNum(x)} tip={p => (p.value ? '' : 'Not logged')} /></> : <p class="muted">No steps logged in this time.</p>}
        <Readings what="steps" open={open} /></section> },
      ]} />
    </>
  );
};

const SleepTab = ({ open, flash }: P) => {
  const t = today.value;
  const [more, setMore] = useState(false);
  const bars = Array.from({ length: 30 }, (_, i) => addDays(t, i - 29)).map(d => ({ day: d, value: (onDay(sleeps.all, d)?.data.minutes ?? 0) / 60 }));
  const list = [...sleeps.all].sort((a, b) => b.data.day.localeCompare(a.data.day));
  const avg = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
  const week = list.filter(s => daysBetween(s.data.day, t) < 7), hours = avg(week.flatMap(s => s.data.minutes ?? [])), quality = avg(week.flatMap(s => s.data.quality ?? []));
  return (
    <>
      <div class="buttons"><button type="button" class="btn primary" onClick={() => open({ f: 'sleep', day: t })}>Log last night</button></div>
      {!list.length && <Empty title="No sleep logged yet"><p>Log it here, or answer the morning question on your home page.</p></Empty>}
      <Parts page="fitness:sleep" list={[
      list.length > 0 && { id: 'sums', title: 'The last week', el: <section class="card fit-sums"><Photo of="stars" /><p><b>{hours === null ? '–' : fmtMins(hours)}</b><small>average, last 7 days</small></p><p><b>{quality === null ? '–' : QUALITY[Math.round(quality)]}</b><small>usual quality</small></p><p><b>{week.filter(s => (s.data.minutes ?? 0) >= target('sleep') * 60).length}</b><small>nights on target</small></p></section> },
      bars.some(b => b.value) && { id: 'chart', title: 'Last 30 nights', el: <section class="card"><h2>Sleep, last 30 nights</h2><BarChart name="Sleep" bars={bars} goal={{ value: target('sleep'), label: `Target ${target('sleep')}h` }} show={h => fmtMins(h * 60)} axis={h => `${fmtNum(h, 1)}h`} tip={p => { const q = onDay(sleeps.all, p.day)?.data.quality; return q ? QUALITY[q] : p.value ? '' : 'Not logged'; }} /></section> },
      list.length > 0 && { id: 'nights', title: 'Nights', el: <section class="card"><h2>Nights</h2><ul class="lines">{list.slice(0, more ? 200 : 14).map(s => (
        <li class={`line ${flash === s.id ? 'flash' : ''}`} id={`rec-${s.id}`} key={s.id} onContextMenu={e => openMenu(e, [{ label: 'Edit', run: () => open({ f: 'sleep', day: s.data.day }) }, { label: 'Delete', danger: true, run: () => { sleeps.remove(s.id); toastDeleted('Sleep', s.id); } }], fmtFull(s.data.day))}><button type="button" onClick={() => open({ f: 'sleep', day: s.data.day })}><span>{fmtWeekday(s.data.day)} {fmtShort(s.data.day)}{s.data.notes && <small class="fit-block">{s.data.notes}</small>}</span>
          <span class="fit-night">{s.data.minutes ? fmtMins(s.data.minutes) : ''}{s.data.quality && <span class="fit-pips" role="img" aria-label={QUALITY[s.data.quality]}>{[1, 2, 3, 4, 5].map(q => <i key={q} class={q <= s.data.quality! ? 'on' : ''} />)}</span>}</span></button></li>
      ))}</ul>{list.length > 14 && <button type="button" class="link" onClick={() => setMore(!more)}>{more ? 'Show fewer' : `Show all ${Math.min(200, list.length)}`}</button>}</section> },
      ]} />
    </>
  );
};

/* ---------- Page ---------- */
/** Survives leaving the page, so a form can be opened from the home page card. */
const Forms = ({ form, close, made }: { form: Form | null; close: () => void; made: () => void }) => {
  if (!form) return null;
  switch (form.f) {
    case 'workout': return <WorkoutForm rec={form.rec} start={form.start} close={close} />;
    case 'food': return <FoodForm rec={form.rec} day={form.day} meal={form.meal} close={close} />;
    case 'weight': case 'steps': return <DayForm what={form.f} day={form.day} close={close} />;
    case 'sleep': return <SleepForm day={form.day} close={close} />;
    case 'targets': return <TargetForm close={close} />;
    case 'about': return <ProfileForm close={close} />;
    case 'import': return <ImportForm close={close} />;
    case 'goal': return <GoalForm rec={form.rec} close={close} />;
    case 'plan': return <PlanForm rec={form.rec} preset={form.preset} close={close} made={made} />;
    case 'session': return <SessionForm rec={form.rec} start={form.start} close={close} />;
  }
};
const KIND_TAB: Record<string, Tab> = { 'fit-workout': 'workouts', 'fit-food': 'food', 'fit-weight': 'body', 'fit-steps': 'body', 'fit-sleep': 'sleep', 'fit-goal': 'goals', 'fit-plan': 'plan', 'fit-session': 'plan' };
const Page = () => {
  const [tab, setTab] = useState<Tab>('today');
  const [form, setForm] = useState<Form | null>(null);
  const [flash, setFlash] = useState('');
  const [view, setView] = useState<string | null>(null);
  const t = today.value;
  const open: Open = f => { if (f.f === 'view') setView(f.id); else setForm(f); };
  const focus = route.value.focus;
  useEffect(() => {
    if (!focus) return;
    clearFocus();
    if (focus === 'tips') { setTab('plan'); return; }
    if (focus === 'compare') { setView(null); setTab('compare'); return; }
    const r = getRec(focus), to = r && KIND_TAB[r.kind];
    if (!to) return;
    setView(null);
    setTab(to);
    setFlash(focus);
    setTimeout(() => document.getElementById(`rec-${focus}`)?.scrollIntoView({ block: 'center' }), 80);
    setTimeout(() => setFlash(''), 1800);
  }, [focus]);
  const View = { today: TodayTab, workouts: WorkoutsTab, compare: CompareTab, plan: PlanTab, goals: GoalsTab, food: FoodTab, body: BodyTab, sleep: SleepTab }[tab];
  revision.value;
  const seen = view ? workouts.get(view) : undefined;
  return (
    <div class="fit">
      <PageHead title="Fitness">
        <button type="button" class="btn" onClick={() => setForm({ f: 'import' })}><Icon of="save" size={14} />Import from Hevy</button>
        <button type="button" class="btn primary" onClick={e => openMenu(e, [
          { label: 'Workout', run: () => setForm({ f: 'workout', start: blankWorkout(t) }) }, { label: 'Food', run: () => setForm({ f: 'food', day: t, meal: mealAt(new Date().getHours()) }) },
          { label: 'Weight', run: () => setForm({ f: 'weight', day: t }) }, { label: 'Steps', run: () => setForm({ f: 'steps', day: t }) }, { label: 'Sleep', run: () => setForm({ f: 'sleep', day: t }) },
        ], 'Log')}><Icon of="plus" size={12} />Log</button>
      </PageHead>
      <SyncLine service="garmin" />
      <nav class="fit-tabs" aria-label="Fitness sections"><Segmented label="Show" value={tab} options={TABS.map(([value, label]) => ({ value, label }))} set={id => { setView(null); setTab(id); }} /></nav>
      {isEmpty() && <div class="notice"><p>Nothing here yet. Log something, import your Hevy history, or look around with made-up data first.</p><button type="button" class="link" onClick={addExamples}>Show me examples</button></div>}
      {exampleRecords().length > 0 && <p class="notice">Some of this is made-up example data. <button type="button" class="link" onClick={() => { removeExamples(); toast('Examples removed'); }}>Remove the examples</button></p>}
      {seen ? <WorkoutView key={seen.id} w={seen} back={() => setView(null)} see={setView} edit={() => setForm({ f: 'workout', rec: seen, start: seen.data })} /> : <View key={tab} open={open} flash={flash} setTab={setTab} />}
      <Forms form={form} close={() => setForm(null)} made={() => setTab('plan')} />
    </div>
  );
};

const Widget = () => {
  const [form, setForm] = useState<Form | null>(null);
  if (isEmpty()) return null;
  const t = today.value, due = liveSessions().filter(s => s.data.day === t && !s.data.skipped);
  return (
    <section class="card fit"><div class="fit-head"><h2><CardName>Fitness</CardName></h2><button type="button" class="link" onClick={() => go('fitness')}>Open</button></div>
      <Rings open={f => f.f !== 'view' && setForm(f)} small />
      <Endings />
      {due.length > 0 && <ul class="todos">{due.map(s => <SessionRow key={s.id} s={s} open={f => f.f !== 'view' && setForm(f)} />)}</ul>}
      <Forms form={form} close={() => setForm(null)} made={() => go('fitness')} />
    </section>
  );
};

watch();

const checkins = (): CheckIn[] => {
  const t = today.value, hour = new Date(now.value).getHours(), yesterday = addDays(t, -1);
  const night = onDay(sleeps.all, t)?.data;
  const lastWeight = weightPoints(weights.all).at(-1)?.day;
  const walks = steps.all.some(s => s.data.source === 'manual' && daysBetween(s.data.day, t) <= 14);
  const ask = liveSessions().filter(s => !s.data.skipped && !sessionDone(s) && (s.data.day === yesterday || (s.data.day === t && hour >= 18))).sort((a, b) => a.data.day.localeCompare(b.data.day))[0];
  return [
    ...(night?.quality ? [] : [{ id: 'sleep', question: 'How did you sleep?', weight: 30, input: { type: 'rating' as const, low: 'Awful', high: 'Great' }, save: (a: string | number) => logSleep(t, { quality: +a }) }]),
    // A linked watch gets the morning to send them first.
    ...(night?.minutes || (linkOn('garmin') && hour < 12) ? [] : [{ id: 'sleep-hours', question: 'How many hours did you sleep?', weight: 8, input: { type: 'number' as const, unit: 'hours', placeholder: '7.5' }, save: (a: string | number) => logSleep(t, { minutes: Math.round(+a * 60) }) }]),
    ...(ask ? [{
      id: `session:${ask.id}`, question: `Did you do ${ask.data.title} ${ask.data.day === t ? 'today' : 'yesterday'}?`, weight: 25,
      input: { type: 'choice' as const, options: [{ label: 'Yes', value: 'yes' }, { label: ask.data.day === t ? 'Move to tomorrow' : 'Move to today', value: 'move' }, { label: 'Skip it', value: 'skip' }] },
      save: (a: string | number) => { if (a === 'yes') toggleSession(ask); if (a === 'move') sessions.patch(ask.id, { day: ask.data.day === t ? addDays(t, 1) : t }); if (a === 'skip') sessions.patch(ask.id, { skipped: true }); },
    }] : []),
    ...(walks && !onDay(steps.all, yesterday) ? [{ id: 'steps', question: 'How many steps did you do yesterday?', weight: 7, input: { type: 'number' as const, unit: 'steps' }, save: (a: string | number) => logSteps(yesterday, +a) }] : []),
    ...(lastWeight && daysBetween(lastWeight, t) >= 7 ? [{ id: 'weight', question: 'What do you weigh today?', weight: 6, input: { type: 'number' as const, unit: 'kg' }, save: (a: string | number) => logWeight(t, +a) }] : []),
  ];
};
const dates = (from: Day, to: Day): DateItem[] => {
  const on = new Map(plans.all.map(p => [p.id, p.data]));
  return [
    ...liveSessions().filter(s => s.data.day >= from && s.data.day <= to && !s.data.skipped && (on.get(s.data.plan)?.onCalendar ?? true)).map(s => ({
      id: s.id, title: s.data.title, day: s.data.day, time: s.data.time ?? undefined, note: [s.data.km && `${s.data.km} km`, s.data.note].filter(Boolean).join('. ') || undefined,
      done: sessionDone(s), remind: on.get(s.data.plan)?.remind ?? true ? [0] : undefined, toggle: () => toggleSession(s),
    })),
    ...goals.all.filter(g => g.data.by && g.data.by >= from && g.data.by <= to).map(g => ({ id: g.id, title: `Goal: ${g.data.title}`, day: g.data.by!, done: !!g.data.doneDay, remind: [0, 7] })),
  ];
};

export default definePage({
  id: 'fitness', title: 'Fitness', icon: ICON, group: 'body', position: 1, keywords: 'compare better worse progress map route forecast burnt workouts gym running steps calories food weight sleep training plan hevy garmin health', component: Page, widget: Widget,
  answers: fitnessAnswers, homeCards: () => (anyChanges() ? [changedCard] : []),
  kinds: {
    'fit-workout': { label: 'Workout', title: (d: Workout) => d.title, text: (d: Workout) => `${SPORTS[d.sport] ?? ''} ${d.notes ?? ''} ${(d.exercises ?? []).map(e => e.name).join(' ')}` },
    'fit-plan': { label: 'Training plan', title: (d: Plan) => d.name },
    'fit-goal': { label: 'Fitness goal', title: (d: Goal) => d.title },
    'fit-session': { label: 'Planned workout', title: (d: Session) => `${d.title}, ${d.day ? fmtShort(d.day) : ''}`, hidden: true },
    'fit-food': { label: 'Food', title: (d: Food) => d.name, hidden: true },
    'fit-weight': { label: 'Weight', title: d => `${d.kg} kg, ${fmtShort(d.day)}`, hidden: true },
    'fit-steps': { label: 'Steps', title: d => `${fmtNum(d.steps)} steps, ${fmtShort(d.day)}`, hidden: true },
    'fit-sleep': { label: 'Sleep', title: d => `Sleep, ${fmtShort(d.day)}`, hidden: true },
    'fit-burn': { label: 'Calories burnt', title: d => `${fmtNum(d.total)} kcal burnt, ${fmtShort(d.day)}`, hidden: true },
    'fit-track': { label: 'Route', title: () => 'Route', hidden: true },
    'fit-profile': { label: 'About you', title: () => 'About you', hidden: true },
    'fit-target': { label: 'Fitness target', title: () => 'Target', hidden: true },
  },
  dates, checkins, endings: () => endings(today.value),
  notices: () => allTips(today.value).map(({ tip }) => ({ key: tip.key, title: tip.title, body: tip.why, since: today.value, recordId: 'tips' })),
  quickAdd: [{ label: 'Log food', run: text => {
    const f = parseFood(text);
    if (!f) { toast('Write the food and its calories, such as "Porridge 350"'); return; }
    const old = knownFoods(foods.all).find(k => k.name.toLowerCase() === f.name.toLowerCase() && k.kcal === f.kcal);
    foods.add({ protein: null, carbs: null, fat: null, ...old, ...f, day: today.value, meal: mealAt(new Date().getHours()) });
    emit('activity', { type: 'fitness.food' });
    toast(`${f.name} logged`);
  } }],
  addOnDay: { label: 'Workout', run: (title, day) => { sessions.add(sessionFrom(title, day)); } },
});
