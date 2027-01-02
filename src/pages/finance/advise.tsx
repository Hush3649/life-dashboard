/** The top of the Save tab: how much could be saved, where it would come from, and goals made from it. */
import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { daysBetween, fmtFull, fmtMonth, fmtShort, today } from '../../core/dates';
import { openMenu, Segmented, toast } from '../../core/ui';
import { Icon } from '../../core/icons';
import type { Part } from '../../core/Parts';
import { advice, goalFromCut, goalFromHabit, grow, hasHabitGoal, ideas, places, startGoal, type Advice, type Cut, type Habit, type Level } from './advice';
import { challenges, saved, whole } from './challenge';
import { dismiss, fin, goals, incomes, payPlan, putBy } from './data';
import { money, pounds } from './money';
import { nextExtra } from './pay';
import { Blocks, Card, importing, tab } from './parts';
import { BalanceChart } from './charts';
import { splitPart } from './split-view';

const level = signal<Level>('steady');
const LEVELS: { value: Level; label: string }[] = [{ value: 'easy', label: 'Easy' }, { value: 'steady', label: 'Steady' }, { value: 'bold', label: 'Bold' }];
const SAYS: Record<Level, string> = {
  easy: 'Half way from your usual week to your quieter ones.',
  steady: 'Spending like your quieter weeks, every week. You have already done it half the time.',
  bold: 'Spending like your quietest weeks. Hard to keep up for long.',
};
const made = (text: string, undo: () => void) => toast(text, { label: 'Undo', run: undo });

const Sums = ({ a }: { a: Advice }) => {
  const rows: [string, number][] = [['Money in', a.income], ['Bills and subscriptions', -a.bills], ['Debts', -a.debts], ['Regular payments to people', -a.steady], ['Everyday spending', -a.everyday], ['One-off buys, spread out', -a.oneOffs], ['Penny challenge', -a.challenge], ['Goals you have already', -a.saving]];
  return (
    <details><summary>How this is worked out</summary>
      <dl class="sum">{rows.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{money(v)}</dd></div>)}
        <div class="total"><dt>Spare now</dt><dd class={a.free < 0 ? 'late' : ''}>{money(a.free)}</dd></div>
        {a.free > 0 && <div><dt>Kept back for surprises</dt><dd>{money(-a.free * 0.1)}</dd></div>}
        <div><dt>From trimming, below</dt><dd>{money(a.trim)}</dd></div>
        <div class="total"><dt>You could save, rounded down</dt><dd>{money(a.best)}</dd></div></dl>
      <p class="muted small">An average month, from your last {a.spend.weeks} weeks of payments.{a.spend.oneOffs.length > 0 && ` One-offs: ${a.spend.oneOffs.slice(0, 4).map(o => o.shown).join(', ')}.`}</p>
    </details>
  );
};
const Trim = ({ c, a }: { c: Cut; a: Advice }) => (
  <li class="trim">
    <div class="trim-what"><b>{c.name}</b><small>{pounds(c.now)} a month now, {pounds(c.aim)} in your {level.value === 'bold' ? 'quietest' : 'quieter'} weeks{level.value === 'easy' ? ', half way' : ''}{c.shops.length > 0 && <span class="block">Mostly {c.shops.map(s => s.name).join(', ')}</span>}</small></div>
    <p class="trim-save"><b>{pounds(c.save)}</b><small>a month</small></p>
    {c.goal ? <span class="muted small trim-do">Goal set</span> : <button type="button" class="btn trim-do" aria-label={`Make a goal: ${c.name}`} onClick={() => { const undo = goalFromCut(today.peek(), c, a); made(`Goal made, with a limit of ${pounds(c.aim)} a month on ${c.name.toLowerCase()}`, undo); }}>Make a goal</button>}
    <button type="button" class="icon-btn" aria-label={`Leave ${c.name} alone`} title="Leave this alone" onClick={() => dismiss(c.id)}><Icon of="close" size={14} /></button>
  </li>
);
const Place = ({ h, a }: { h: Habit; a: Advice }) => {
  const menu = (e: MouseEvent) => openMenu(e, [{ label: 'Halve it, as a goal', off: hasHabitGoal(h), run: () => { const g = goalFromHabit(today.peek(), h, a); made(`Goal made: half as much at ${h.name}`, () => goals.remove(g.id)); } }, { label: 'Leave this alone', run: () => dismiss(`habit:${h.key}`) }], h.name);
  return <li class="line"><span class="grow">{h.name}<small class="block">{h.visits} times in {a.spend.weeks} weeks, about {money(h.each)} each</small></span><span class="place-sum"><b>{pounds(h.month)} a month</b><small>{pounds(h.month * 12)} a year</small></span><button type="button" class="icon-btn shrink" aria-label={`More for ${h.name}`} onClick={menu}><Icon of="dots" size={16} /></button></li>;
};
const ChallengeCard = () => {
  const t = today.value, list = challenges(t);
  if (!list.length) return null;
  return (
    <Card title="1p savings challenge">
      {list.map(c => (
        <div class="challenge" key={c.name}>
          <p class="goal-sum"><b>{money(saved(c))}</b> <span class="muted">of {money(whole(c))} into {c.name.trim()}</span></p>
          <Blocks part={c.today / c.length} label={`Day ${c.today} of ${c.length}`} />
          <p class="muted small">Day {c.today} of {c.length}. {c.last === t ? `${money(c.today)} went in today` : `The last one was ${money(c.today)} on ${fmtShort(c.last)}`}, and it finishes on {fmtFull(c.end)}, {daysBetween(t, c.end)} days from now.</p>
        </div>
      ))}
      <p class="muted small">{list.length > 1 ? `${list.length} pots are going up by a penny a day. ` : ''}It starts small and grows: the last month alone is about £105. Your forecast counts every day of it.</p>
    </Card>
  );
};

/** The sections under the goals: how much more there could be, where from, and what for. */
export const useAdvice = (): Part[] => {
  const t = today.value, a = advice(t, level.value);
  const [all, setAll] = useState(false);
  const challenge: Part[] = challenges(t).length ? [{ id: 'challenge', title: '1p savings challenge', el: <ChallengeCard /> }] : [];
  if (!a) return [{ id: 'more', title: 'How much could you save?', el: <Card title="How much could you save?"><p class="muted">{incomes.all.length ? 'This needs at least four weeks of payments, so it can learn what is usual for you.' : 'Add your pay first, so there is something to plan with.'}</p>
      <p>{incomes.all.length ? <button type="button" class="btn primary" onClick={() => { importing.value = true; }}>Import a statement</button> : <button type="button" class="btn primary" onClick={() => { tab.value = 'earnings'; }}>Set my pay</button>}</p></Card> }, ...(goals.all.length || incomes.all.length ? [splitPart()] : []), ...challenge];
  const start = putBy(), now = grow(t, start, 0), then = grow(t, start, a.each), extra = payPlan() && nextExtra(payPlan()!, t);
  const spots = places(a.spend), list = ideas(t, a);
  return [
      { id: 'more', title: 'How much could you save?', el: <section class="card fin-card save-plan">
        <header><h2>How much could you save?</h2><Segmented label="How hard to try" value={level.value} options={LEVELS} set={v => { level.value = v; }} /></header>
        {a.each > 0 ? <p class="hero">{pounds(a.each)} <span class="hero-note">each {a.unit}</span></p> : <p class="hero">Nothing yet</p>}
        <p>{a.each > 0 ? <>That is about <b>{pounds(a.best)} a month</b>, or <b>{pounds(a.each * a.payDays)} in a year</b>, on top of what you save now. {a.free < 0 ? `You spend about ${pounds(-a.free)} a month more than comes in, so the first part of any trimming closes that gap.` : a.free < a.trim ? 'Nearly all of it comes from trimming, as little is spare now.' : `About ${pounds(a.free)} a month is already spare.`}</> : a.free < 0 ? <>About {pounds(-a.free)} a month more goes out than comes in. Trimming {pounds(a.trim)} {a.trim ? 'helps, but does not close the gap yet.' : 'is not possible from everyday spending at this level.'} Try a bolder level, or look at your bills.</> : 'Little is spare at this level. Try a bolder one.'}</p>
        <p class="muted small">{SAYS[level.value]}{fin('split') && ` ${money(fin('split')!.amount)} of it has a place in your plan below.`}</p>
        {extra && <p class="muted small">You are also paid twice in {fmtMonth(extra.month)}. That extra pay is spread through the year here.</p>}
        <Sums a={a} />
      </section> },
      { id: 'trim', title: 'Where it could come from', head: true, el: <div class="cards">
        <Card title="Where you could trim">
          {a.cuts.length ? <ul class="trims">{(all ? a.cuts : a.cuts.slice(0, 4)).map(c => <Trim key={c.id} c={c} a={a} />)}</ul> : <p class="muted">Nothing stands out. Your everyday spending is steady from week to week.</p>}
          {a.cuts.length > 4 && !all && <button type="button" class="link" onClick={() => setAll(true)}>Show {a.cuts.length - 4} more</button>}
        </Card>
        <Card title="Places you spend most, not bills" action={<button type="button" class="link" onClick={() => { tab.value = 'expenses'; }}>All spending</button>}>
          <ul class="lines">{spots.slice(0, 6).map(h => <Place key={h.key} h={h} a={a} />)}</ul>
          {!spots.length && <p class="muted">No place outside bills takes much.</p>}
          <p class="muted small">These are already inside the amounts to trim.</p>
        </Card>
      </div> },
      splitPart(),
      ...challenge,
      ...(a.each > 0 ? [{ id: 'future', title: 'What it could become', head: true, el: <div class="cards">
        <Card title="What that looks like">
          <BalanceChart label="Savings over the next year" from={t} lines={[{ name: 'With this plan', points: then }, { name: 'As you are now', points: now }]} />
          <dl class="sum">{[91, 182, 365].map((d, i) => <div key={d}><dt>In {['3 months', '6 months', 'a year'][i]}</dt><dd>{pounds(then[d])} <span class="muted">instead of {pounds(now[d])}</span></dd></div>)}</dl>
        </Card>
        <Card title="What is it for?">
          <ul class="ideas">{list.map(i => <li key={i.id}><div><b>{i.name}, {pounds(i.target)}</b><small>{i.why} {i.ready && `Ready in ${fmtMonth(i.ready)} at ${pounds(i.regular)} each ${a.unit}.`}</small></div><button type="button" class="btn" aria-label={`Start: ${i.name}`} onClick={() => { const g = startGoal(t, { name: i.name, target: i.target, regular: i.regular, by: i.ready, from: i.id }); made(`Goal made: ${i.name}`, () => goals.remove(g.id)); }}>Start</button></li>)}</ul>
          {!list.length && <p class="muted">You have started all of these. Add your own below.</p>}
          <p class="muted small">Starting one sets money aside in your forecast. It does not move anything in your bank.</p>
        </Card>
      </div> }] : []),
  ];
};
