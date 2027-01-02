import { useEffect, useRef, useState } from 'preact/hooks';
import { definePage, type Answer } from '../../core/registry';
import { Icon } from '../../core/icons';
import { Parts } from '../../core/Parts';
import type { Rec } from '../../core/store';
import { addDays, fmtShort, today } from '../../core/dates';
import { clearFocus, go, route } from '../../core/nav';
import { DaysLeft } from '../../core/DaysLeft';
import { CardName, Dialog, Field, openMenu, PageHead, toast, toastDeleted } from '../../core/ui';
import { addGoal, addQuest, completeQuest, dealIdeas, deck, goals, levelFor, milestones, openGoals, openQuests, placeOf, QUEST_XP, questDone, quests, setGoalDone, setMilestoneDone, skipQuest, sweepGoals, totalXp, weeklyXp, type Goal, type Milestone, type Path, type Quest } from './data';
import { dayXp, EACH, MOST_A_DAY, watchEveryday } from './everyday';
import { GoalBoard } from './parts';

const icon = 'target';
const EVERY = { once: 'Once', day: 'Every day', week: 'Every week' };

const LevelMeter = () => {
  const { level, into, need } = levelFor(totalXp());
  const on = Math.floor((into / need) * 20);
  return (
    <>
      <div class="meter level-meter" role="img" aria-label={`${into} of ${need} XP towards level ${level + 1}`}>{Array.from({ length: 20 }, (_, i) => <i key={i} class={i < on ? 'on' : ''} />)}</div>
      <p class="level-line"><span>{into} of {need} XP</span><span>{need - into} to level {level + 1}</span></p>
    </>
  );
};
const LevelCard = () => {
  const total = totalXp();
  const weeks = weeklyXp(today.value), now = dayXp(today.value);
  const top = Math.max(...weeks.map(w => w.points), 1);
  return (
    <section class="card level-card">
      <p class="level-head"><span class="level">Level {levelFor(total).level}</span><small>{total} XP in all</small></p>
      <LevelMeter />
      <p class="muted small">{now.points ? `${now.title} today, +${now.points} XP. ` : ''}A task or habit is worth {EACH.task} XP, a workout {EACH.workout} and a milestone {EACH.milestone}, up to {MOST_A_DAY} a day.</p>
      <h3>XP each week</h3>
      <div class="bars" role="group" aria-label="XP earned in each of the last eight weeks">
        {weeks.map((w, i) => {
          const last = i === weeks.length - 1;
          const tip = `${last ? 'This week' : `Week of ${fmtShort(w.week)}`}: ${w.points} XP`;
          return (
            <div key={w.week} class={`bar ${i > 3 ? 'tip-left' : ''}`} tabIndex={0} role="img" aria-label={tip} data-tip={tip}>
              <b class={w.points ? '' : 'none'} style={{ height: `${(w.points / top) * 100}%` }}>{last && w.points > 0 && <em>{w.points}</em>}</b>
            </div>
          );
        })}
      </div>
      <p class="bar-ends"><small>{fmtShort(weeks[0].week)}</small><small>This week</small></p>
    </section>
  );
};

/** Drag the card, use the buttons, or press the left and right arrows. */
const SwipeCard = ({ q, decide }: { q: Rec<Quest>; decide: (done: boolean) => void }) => {
  const ref = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; at: number } | null>(null);
  const gone = useRef(false);
  const place = (dx: number, settle = false) => {
    const el = ref.current;
    if (!el) return;
    el.style.transition = settle ? 'transform .18s ease-out' : 'none';
    el.style.transform = dx ? `translateX(${dx}px) rotate(${dx / 24}deg)` : '';
    el.style.setProperty('--yes', String(Math.max(0, Math.min(1, dx / 90))));
    el.style.setProperty('--no', String(Math.max(0, Math.min(1, -dx / 90))));
  };
  const leave = (done: boolean) => {
    if (gone.current) return;
    gone.current = true;
    if (document.documentElement.dataset.motion === 'reduced') return decide(done);
    place(done ? 460 : -460, true);
    setTimeout(() => decide(done), 170);
  };
  const end = (e: PointerEvent) => {
    if (!from.current) return;
    const dx = e.clientX - from.current.x, fast = Math.abs(dx) > 40 && Math.abs(dx) / (e.timeStamp - from.current.at) > 0.6;
    from.current = null;
    if (e.type === 'pointerup' && (Math.abs(dx) > 90 || fast)) leave(dx > 0);
    else place(0, true);
  };
  return (
    <>
      <div
        class="quest-card" ref={ref} tabIndex={0} role="group" aria-label={`Side quest: ${q.data.title}. Right arrow completes it, left arrow skips it.`}
        onPointerDown={e => { if (e.button === 0 && !gone.current) { from.current = { x: e.clientX, at: e.timeStamp }; e.currentTarget.setPointerCapture(e.pointerId); } }}
        onPointerMove={e => { if (from.current) place(e.clientX - from.current.x); }}
        onPointerUp={end} onPointerCancel={end}
        onKeyDown={e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); leave(e.key === 'ArrowRight'); } }}
      >
        <span class="stamp yes" aria-hidden="true">Done</span><span class="stamp no" aria-hidden="true">Skip</span>
        <small>{q.data.every === 'once' ? 'Side quest' : EVERY[q.data.every]}</small>
        <p>{q.data.title}</p>
        <b>{QUEST_XP} XP</b>
      </div>
      <div class="quest-buttons">
        <button type="button" class="btn" onClick={() => leave(false)}><Icon of="left" size={12} />Skip</button>
        <button type="button" class="btn primary" onClick={() => leave(true)}>Complete<Icon of="right" size={12} /></button>
      </div>
    </>
  );
};
const QuestEditor = ({ rec, close }: { rec: Rec<Quest>; close: () => void }) => {
  const [title, setTitle] = useState(rec.data.title);
  const [every, setEvery] = useState(rec.data.every);
  return (
    <Dialog title="Edit side quest" onClose={close}>
      <form onSubmit={e => { e.preventDefault(); if (title.trim()) { quests.patch(rec.id, { title: title.trim(), every }); close(); } }}>
        <Field label="Side quest"><input required value={title} onInput={e => setTitle(e.currentTarget.value)} /></Field>
        <EverySelect value={every} set={setEvery} />
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};
const EverySelect = ({ value, set }: { value: Quest['every']; set: (v: Quest['every']) => void }) => (
  <select aria-label="How often" value={value} onChange={e => set(e.currentTarget.value as Quest['every'])}>{Object.entries(EVERY).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
);
const QuestDeck = ({ shown }: { shown: string | null }) => {
  const t = today.value;
  const [title, setTitle] = useState('');
  const [every, setEvery] = useState<Quest['every']>('once');
  const [editing, setEditing] = useState<string | null>(null);
  const cards = deck(t), skipped = openQuests(t).length - cards.length;
  const sorted = [...quests.all].sort((a, b) => Number(questDone(a.data, t)) - Number(questDone(b.data, t)) || a.data.order - b.data.order);
  const rec = editing ? quests.get(editing) : undefined;
  return (
    <section class="card quest-deck">
      <div class="board-head"><h2>Side quests</h2>{cards.length > 0 && <small>{cards.length} left today</small>}</div>
      <div class={`deck ${cards.length > 1 ? 'more' : ''}`}>
        {cards[0]
          ? <SwipeCard key={`${cards[0].id}${cards[0].updatedAt}`} q={cards[0]} decide={done => (done ? completeQuest : skipQuest)(cards[0].id)} />
          : (
            <div class="empty"><h3>{quests.all.length ? 'Deck clear for today' : 'No side quests yet'}</h3>
              <p>{quests.all.length ? 'Nice work. Add another, or come back tomorrow.' : 'Small things, worth 50 XP each. Write your own or be dealt some.'}</p>
              <p class="buttons">
                <button type="button" class="btn" onClick={() => dealIdeas()}><Icon of="shuffle" size={14} />Deal me five ideas</button>
                {skipped > 0 && <button type="button" class="btn" onClick={() => { for (const q of openQuests(t)) quests.patch(q.id, { skippedDay: null }); }}>Bring back {skipped} skipped</button>}
              </p>
            </div>
          )}
      </div>
      <form class="add-bar quest-add" onSubmit={e => { e.preventDefault(); if (title.trim()) { addQuest(title, every); setTitle(''); toast('Side quest added'); } }}>
        <input aria-label="New side quest" placeholder="Add a side quest" value={title} onInput={e => setTitle(e.currentTarget.value)} />
        <EverySelect value={every} set={setEvery} />
        <button class="btn">Add</button>
      </form>
      {sorted.length > 0 && (
        <details class="done-list" open={!!shown || undefined}><summary>All side quests ({sorted.length})</summary>
          <ul class="lines">{sorted.map(q => {
            const done = questDone(q.data, t);
            const items = [{ label: 'Edit', run: () => setEditing(q.id) }, { label: 'Complete', off: done, run: () => completeQuest(q.id) }, { label: 'Delete', danger: true, run: () => { quests.remove(q.id); toastDeleted('Side quest', q.id); } }];
            return <li key={q.id} id={`rec-${q.id}`} class={`line ${done ? 'done' : ''} ${shown === q.id ? 'flash' : ''}`} onContextMenu={e => openMenu(e, items, q.data.title)}><button type="button" onClick={() => setEditing(q.id)}><span>{q.data.title}</span><small>{done ? 'Done' : EVERY[q.data.every]}</small></button><div class="line-end"><button type="button" class="icon-btn" aria-label={`More for ${q.data.title}`} onClick={e => openMenu(e, items, q.data.title)}><Icon of="dots" size={16} /></button></div></li>;
          })}</ul>
        </details>
      )}
      {rec && <QuestEditor key={rec.id} rec={rec} close={() => setEditing(null)} />}
    </section>
  );
};

const Page = () => {
  const [goal, setGoal] = useState<string | null>(null);
  const [quest, setQuest] = useState<string | null>(null);
  const focus = route.value.focus;
  useEffect(sweepGoals, []);
  useEffect(() => {
    if (!focus) return;
    clearFocus();
    const stop = milestones.get(focus), id = focus;
    setGoal(null);
    setQuest(null);
    if (placeOf(id)?.goal) setTimeout(() => setGoal(id));
    else if (quests.get(id)) {
      setQuest(id);
      setTimeout(() => document.getElementById(`rec-${id}`)?.scrollIntoView({ block: 'center' }), 60);
    } else if (stop) toast('That milestone belongs to a goal you deleted');
  }, [focus]);
  return (
    <>
      <PageHead title="Goals" />
      <Parts page="goals" list={[
        { id: 'game', title: 'Side quests and level', el: <div class="game"><QuestDeck shown={quest} /><LevelCard /></div> },
        { id: 'goals', title: 'Big goals', el: <GoalBoard heading="Big goals" focus={goal} /> },
      ]} />
    </>
  );
};
const Widget = () => {
  const ending = openGoals().filter(g => g.data.target).sort((a, b) => a.data.target!.localeCompare(b.data.target!)).slice(0, 3);
  const q = deck(today.value)[0];
  return (
    <section class="card">
      <h2><button type="button" onClick={() => go('goals')}><CardName also={`level ${levelFor(totalXp()).level}`}>{`Level ${levelFor(totalXp()).level}`}</CardName></button></h2>
      <LevelMeter />
      {ending.length > 0 && <ul class="widget-goals">{ending.map(g => <li key={g.id}><button type="button" onClick={() => go('goals', g.id)}><span>{g.data.title}</span><DaysLeft to={g.data.target!} small /></button></li>)}</ul>}
      {q && <div class="widget-quest"><span>{q.data.title}</span><button type="button" class="btn" aria-label={`Complete: ${q.data.title}`} onClick={() => completeQuest(q.id)}>+{QUEST_XP}</button></div>}
    </section>
  );
};

watchEveryday();

export default definePage({
  id: 'goals', title: 'Goals', icon, group: 'grow', position: 1, keywords: 'side quests xp level game milestones path target', component: Page, widget: Widget,
  endings: () => openGoals().filter(g => g.data.target).map(g => ({ id: g.id, title: g.data.title, from: g.data.start, to: g.data.target! })),
  kinds: {
    goal: { label: 'Goal', title: (d: Goal) => d.title, text: (d: Goal) => d.why },
    'goal-path': { label: 'Path', title: (d: Path) => d.name },
    milestone: { label: 'Milestone', title: (d: Milestone) => d.title, text: (d: Milestone) => `${d.notes} ${d.steps.map(s => s.text).join(' ')}` },
    quest: { label: 'Side quest', title: (d: Quest) => d.title },
    xp: { label: 'XP', title: d => d.title, hidden: true },
  },
  dates: (from, to) => {
    const inside = (d: string | null): d is string => !!d && d >= from && d <= to;
    const live = new Map(goals.all.map(g => [g.id, g.data]));
    return [
      ...goals.all.filter(g => inside(g.data.target)).map(g => ({ id: g.id, title: g.data.title, day: g.data.target!, note: 'Goal target', done: g.data.done, mustDo: true, remind: [0, 7], toggle: () => setGoalDone(g.id, !g.data.done) })),
      // An unfinished milestone of a finished goal is no longer wanted.
      ...milestones.all.filter(m => { const p = inside(m.data.due) && placeOf(m.id); return p && (m.data.done || (!p.goal!.data.done && p.stops.every(s => !s.data.done))); }).map(m => ({
        id: m.id, title: m.data.title, day: m.data.due!, note: `Milestone for ${live.get(m.data.goal)!.title}`, done: m.data.done, mustDo: true, remind: [0, 3], toggle: () => setMilestoneDone(m.id, !m.data.done),
      })),
    ];
  },
  checkins: () => {
    const t = today.value;
    const due = openGoals().filter(g => g.data.target && g.data.target <= t)[0];
    const q = deck(t)[0];
    return [
      ...(due ? [{
        id: `goal:${due.id}`, question: `Did you reach "${due.data.title}"?`, weight: 15,
        input: { type: 'choice' as const, options: [{ label: 'Yes', value: 'yes' }, { label: 'Two more weeks', value: 'later' }, { label: 'Not yet', value: 'no' }] },
        save: (a: Answer) => { if (a === 'yes') setGoalDone(due.id, true); if (a === 'later') goals.patch(due.id, { target: addDays(t, 14) }); },
      }] : []),
      ...(q ? [{
        id: 'quest', question: `Side quest: ${q.data.title}`, weight: 3,
        input: { type: 'choice' as const, options: [{ label: `Done, +${QUEST_XP} XP`, value: 'yes' }, { label: 'Skip it', value: 'skip' }] },
        save: (a: Answer) => (a === 'yes' ? completeQuest : skipQuest)(q.id),
      }] : []),
    ];
  },
  quickAdd: [{ label: 'Add goal', run: text => { addGoal(text); } }, { label: 'Add side quest', run: text => { addQuest(text); } }],
  addOnDay: { label: 'Goal', run: (title, day) => { addGoal(title, { target: day, start: day < today.peek() ? day : today.peek() }); } },
});
