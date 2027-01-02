import { useEffect, useRef, useState } from 'preact/hooks';
import { definePage, getPage } from '../../core/registry';
import { addDays, fmtFull, fmtShort, fmtWeekday, fromDay, toDay, today, weekStart, type Day } from '../../core/dates';
import { clearFocus, go, route } from '../../core/nav';
import { Icon } from '../../core/icons';
import { Parts } from '../../core/Parts';
import { CardName, PageHead, Tile, toast, openMenu, renameItem, toastDeleted, type MenuItem } from '../../core/ui';
import { tintOf } from '../../core/looks';
import type { Rec } from '../../core/store';
import { money, pounds } from '../finance/money';
import { fmtMins, fmtNum } from '../fitness/data';
import { ahead, didIn, finish, freeSlot, ideas, priorities, prioritiesFor, priorityDone, reviewed, savePriority, setPriorityDone, SLOTS, spentIn, trainedIn, waiting, weekEnd, type Priority } from './data';
import { SortSection } from '../../capture/Pile';
import { toSort } from '../../capture/sort';
import './style.css';

const range = (week: Day) => {
  const end = weekEnd(week), year = end.slice(0, 4) !== today.value.slice(0, 4);
  return `${week.slice(0, 7) === end.slice(0, 7) ? fromDay(week).getDate() : fmtShort(week)} to ${year ? fmtFull(end) : fmtShort(end)}`;
};
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Seven small bars, Monday to Sunday. Days still to come are left faint. */
const DayBars = ({ week, values, say, what }: { week: Day; values: number[]; say: (n: number) => string; what: string }) => {
  const top = Math.max(...values, 0);
  const days = values.map((v, i) => ({ v: Math.max(0, v), day: addDays(week, i) }));
  return (
    <div class="rev-bars" role="img" aria-label={`${what}: ${days.map(d => `${fmtWeekday(d.day)} ${say(d.v)}`).join(', ')}`}>
      {days.map(d => <span key={d.day} class={d.day > today.value ? 'later' : ''} title={`${fmtWeekday(d.day)}: ${say(d.v)}`}><i><em style={{ height: top && d.v ? `${Math.max(8, (d.v / top) * 100)}%` : 0 }} /></i><small>{fmtWeekday(d.day)[0]}</small></span>)}
    </div>
  );
};
const Head = ({ page, title }: { page: string; title: string }) => <header class="rev-head"><Tile page={page} icon={getPage(page)!.icon} /><h2>{title}</h2><button type="button" class="link" aria-label={`Open ${getPage(page)!.title}`} onClick={() => go(page)}>Open</button></header>;
const Facts = ({ rows }: { rows: ([string, string] | null | false)[] }) => <dl class="rev-facts">{rows.map(r => r && <div key={r[0]}><dt>{r[0]}</dt><dd>{r[1]}</dd></div>)}</dl>;

const DidCard = ({ week }: { week: Day }) => {
  const [all, setAll] = useState(false);
  const list = didIn(week), shown = all ? list : list.slice(-5);
  return (
    <section class="card rev-card" style={{ '--tint': tintOf('todo') }}>
      <Head page="todo" title="What you did" />
      <p class="figure">{list.length}<small>{list.length === 1 ? 'thing' : 'things'} done</small></p>
      <DayBars week={week} what="Done each day" say={n => String(n)} values={Array.from({ length: 7 }, (_, i) => list.filter(d => d.day === addDays(week, i)).length)} />
      {list.length === 0 && <p class="muted">Tasks, milestones, side quests and home jobs you tick off show here.</p>}
      {shown.length > 0 && <ul class="lines">{shown.map(d => <li class="line" key={d.id}><Tile page={d.page} icon={getPage(d.page)!.icon} size={14} /><span class="rev-name">{d.title}</span><small>{fmtWeekday(d.day)}</small></li>)}</ul>}
      {list.length > 5 && <button type="button" class="link" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${list.length}`}</button>}
    </section>
  );
};
const SpentCard = ({ week }: { week: Day }) => {
  const t = today.value, s = spentIn(week, t);
  const gap = s && s.usual !== null ? s.everyday - s.usual : null;
  return (
    <section class="card rev-card" style={{ '--tint': tintOf('finance') }}>
      <Head page="finance" title="What you spent" />
      {!s ? <p class="muted">Connect Monzo or import a statement in Finance, and your week's spending shows here.</p> : <>
        <p class="figure">{money(s.total)}{gap !== null && <small>{Math.abs(gap) < 100 ? 'everyday spending about as usual' : `${pounds(Math.abs(gap))} ${gap > 0 ? 'more' : 'less'} than usual on everyday things`}</small>}</p>
        <DayBars week={week} what="Everyday spending each day" say={pounds} values={s.days} />
        <Facts rows={[s.bills !== 0 && ['Everyday', money(s.everyday)], ...s.cats.slice(0, 3).map((c): [string, string] => [c.name, money(c.amount)]), s.bills !== 0 && ['Bills and subscriptions', money(s.bills)]]} />
        {s.upTo && <p class="muted">Payments are known up to {fmtShort(s.upTo)}.</p>}
      </>}
    </section>
  );
};
const TrainedCard = ({ week }: { week: Day }) => {
  const r = trainedIn(week, today.value);
  return (
    <section class="card rev-card" style={{ '--tint': tintOf('fitness') }}>
      <Head page="fitness" title="What you trained" />
      {!r ? <p class="muted">Connect Garmin or log a workout in Fitness, and your training shows here.</p> : <>
        <p class="figure">{r.list.length}<small>{r.list.length === 1 ? 'workout' : 'workouts'}, aiming for {r.aim}</small></p>
        <DayBars week={week} what="Minutes trained each day" say={fmtMins} values={r.days} />
        <Facts rows={[
          r.minutes > 0 && ['Time', fmtMins(r.minutes)], r.km > 0 && ['Distance', `${fmtNum(r.km, 1)} km`], r.planned > 0 && ['Planned sessions kept', `${r.kept} of ${r.planned}`],
          r.steps !== null && ['Steps a day', fmtNum(Math.round(r.steps))], r.sleep !== null && ['Sleep a night', fmtMins(r.sleep)],
          r.weight !== null && ['Weight', r.weight === 0 ? 'No change' : `${r.weight > 0 ? '+' : '−'}${Math.abs(r.weight)} kg`],
        ]} />
      </>}
    </section>
  );
};

const Ticks = ({ list }: { list: readonly Rec<Priority>[] }) => {
  const menu = (r: Rec<Priority>): MenuItem[] => [
    renameItem(r.data.text, text => savePriority(r.data.week, r.data.slot, text), { label: 'Edit', title: 'Change this priority' }),
    { label: 'Delete', danger: true, run: () => { priorities.remove(r.id); toastDeleted('Priority', r.id); } },
  ];
  return (
  <ul class="lines">{list.map(r => { const done = priorityDone(r.data); return <li key={r.id} id={`rec-${r.id}`} class={`line ${done ? 'done' : ''}`} onContextMenu={e => openMenu(e, menu(r), r.data.text)}><label class="rev-tick"><input type="checkbox" class="tick" aria-label={`Done: ${r.data.text}`} checked={done} onChange={e => setPriorityDone(r.id, e.currentTarget.checked)} /><span>{r.data.text}</span></label><button type="button" class="icon-btn" aria-label={`More for ${r.data.text}`} onClick={e => openMenu(e, menu(r), r.data.text)}><Icon of="dots" size={16} /></button></li>; })}</ul>
  );
};
/** Saves shortly after typing stops, and at once on leaving, so nothing typed on a phone is lost. */
const Slot = ({ week, slot }: { week: Day; slot: number }) => {
  const stored = prioritiesFor(week).find(r => r.data.slot === slot)?.data.text ?? '';
  const [text, setText] = useState(stored);
  const pending = useRef<{ timer: number; text: string } | null>(null);
  const flush = () => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    savePriority(week, slot, p.text);
  };
  useEffect(() => { if (!pending.current && stored !== text.trim()) setText(stored); }, [stored]);
  useEffect(() => { addEventListener('pagehide', flush); return () => { removeEventListener('pagehide', flush); flush(); }; }, []);
  const type = (v: string) => {
    setText(v);
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = { text: v, timer: window.setTimeout(flush, 500) };
  };
  return <label class="rev-slot"><b aria-hidden="true">{slot}</b><input aria-label={`Priority ${slot}`} placeholder={['The one that matters most', 'Then this', 'And this, if there is room'][slot - 1]} value={text} onInput={e => type(e.currentTarget.value)} onBlur={flush} /></label>;
};
const Choose = ({ week, when }: { week: Day; when: string }) => {
  const next = addDays(week, 7), list = ideas(week);
  return (
    <section class="card rev-card rev-choose">
      <h2>Three priorities for {when}</h2>
      <div class="rev-slots">{SLOTS.map(s => <Slot key={`${next}${s}`} week={next} slot={s} />)}</div>
      {list.length > 0 && <><p class="eyebrow">Or pick from what you have</p>
        <div class="rev-ideas">{list.map(i => <button type="button" key={i.from ?? i.text} onClick={() => { const s = freeSlot(next); if (s) savePriority(next, s, i.text, i.from); else toast('All three are taken. Clear one first.'); }}><Icon of="plus" size={14} /><span>{i.text}</span><small>{i.why}</small></button>)}</div></>}
    </section>
  );
};
const Ahead = ({ week, when }: { week: Day; when: string }) => {
  const list = ahead(week, today.value), shown = list.slice(0, 8);
  return (
    <section class="card rev-card">
      <header class="rev-head"><h2>Already on for {when}</h2><button type="button" class="link" onClick={() => go('calendar')}>Calendar</button></header>
      {!list.length && <p class="muted">Nothing planned yet.</p>}
      {shown.length > 0 && <ul class="lines">{shown.map(i => <li class="line" key={`${i.page.id}${i.id}${i.day}`}><Tile page={i.page.id} icon={i.page.icon} size={14} /><button type="button" onClick={() => (i.open ? i.open() : go(i.page.id, i.id))}><span>{i.title}</span><small>{fmtWeekday(i.day)}{i.time && ` ${i.time}`}</small></button></li>)}</ul>}
      {list.length > shown.length && <p class="muted">And {list.length - shown.length} more.</p>}
    </section>
  );
};

const Page = () => {
  const t = today.value, now = weekStart(t);
  const [week, setWeek] = useState(() => waiting(t) ?? now);
  const focus = route.value.focus;
  useEffect(() => {
    if (!focus) return;
    clearFocus();
    const p = priorities.get(focus);
    if (p) setWeek(p.data.week > now ? addDays(p.data.week, -7) : p.data.week);
  }, [focus]);
  const next = addDays(week, 7), mine = prioritiesFor(week), done = reviewed(week);
  const when = next === addDays(now, 7) ? 'next week' : next === now ? 'this week' : `the week of ${fmtShort(next)}`;
  return (
    <>
      <PageHead title="Weekly review">
        <div class="rev-nav">
          <button type="button" class="icon-btn" aria-label="Week before" onClick={() => setWeek(addDays(week, -7))}><Icon of="left" /></button>
          <span aria-live="polite">{range(week)}</span>
          <button type="button" class="icon-btn" aria-label="Week after" disabled={week >= now} onClick={() => setWeek(next)}><Icon of="right" /></button>
        </div>
      </PageHead>
      <Parts page="review" list={[
      mine.length > 0 && { id: 'priorities', title: 'Your priorities', el: <section class="card rev-card"><header class="rev-head"><h2>{week === now ? 'Your priorities this week' : 'Your priorities that week'}</h2><span class="muted">{mine.filter(r => priorityDone(r.data)).length} of {mine.length} done</span></header><Ticks list={mine} /></section> },
      { id: 'back', title: 'How the week went', head: true, el: <div class="rev-row three"><DidCard key={week} week={week} /><SpentCard week={week} /><TrainedCard week={week} /></div> },
      toSort().length > 0 && { id: 'sort', title: 'Thoughts still to sort', el: <SortSection title="Thoughts still to sort" /> },
      { id: 'ahead', title: 'What comes next', head: true, el: <div class="rev-row"><Choose week={week} when={when} /><Ahead week={week} when={when} /></div> },
      ]} />
      <footer class="rev-end">
        {done ? <p class="muted"><Icon of="check" size={16} />Reviewed on {fmtShort(toDay(new Date(done.doneAt)))}. You can still change anything here.</p>
          : t >= weekEnd(week) ? <button type="button" class="btn primary" onClick={() => { finish(week); toast('Week reviewed'); }}>Finish review</button>
          : <p class="muted">This week so far. Your review will be in the inbox on Sunday.</p>}
      </footer>
    </>
  );
};

const Widget = () => {
  const t = today.value, week = weekStart(t), due = waiting(t), mine = prioritiesFor(week);
  const did = didIn(week).length, spent = spentIn(week, t), trained = trainedIn(week, t);
  if (!due && !mine.length && !did && !spent && !trained) return null;
  return (
    <section class="card rev-card">
      <header class="rev-head"><h2><CardName>Your week</CardName></h2><button type="button" class="link" aria-label="Open the weekly review" onClick={() => go('review')}>Open</button></header>
      {mine.length > 0 && <Ticks list={mine} />}
      <p class="muted">{[`${did} done`, spent && `${pounds(spent.total)} spent`, trained && many(trained.list.length, 'workout')].filter(Boolean).join(' · ')}</p>
      {due && <button type="button" class="btn primary" onClick={() => go('review')}>{due === week ? 'Review your week' : 'Review last week'}</button>}
    </section>
  );
};

export default definePage({
  id: 'review', title: 'Weekly review', icon: 'book-open', group: 'today', position: 5, keywords: 'sunday week priorities look back summary', component: Page, widget: Widget,
  kinds: {
    priority: { label: 'Priority', title: (d: Priority) => d.text },
    review: { label: 'Weekly review', title: d => `Week of ${d.week}`, hidden: true },
  },
  badge: () => (waiting(today.value) ? 1 : 0),
  notices: () => {
    const week = waiting(today.value);
    return week ? [{ key: `ready:${week}`, title: 'Your weekly review is ready', body: 'What you did, spent and trained, and three priorities for next week', since: weekEnd(week) }] : [];
  },
});
