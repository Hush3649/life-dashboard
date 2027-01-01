import { allPages, definePage } from '../../core/registry';
import { byDay, datesBetween } from '../../core/feed';
import { addDays, fmtLong, now, relative, relativeIn, today } from '../../core/dates';
import { setting } from '../../core/settings';
import { allRecords, purge, revision } from '../../core/store';
import { go } from '../../core/nav';
import { photo, photoOf } from '../../core/looks';
import { Empty, Tile, toast } from '../../core/ui';
import { CheckIns } from '../../shell/CheckIns';
import { Banner } from './Banner';
import { addExamples, EXAMPLE } from './examples';

const Today = () => {
  const t = today.value;
  const late = datesBetween(addDays(t, -366), addDays(t, -1)).filter(i => i.mustDo && !i.done);
  const items = byDay(datesBetween(addDays(t, -366), t).filter(i => (i.endDay ?? i.day) >= t), t, t).get(t) ?? [];
  const done = items.filter(i => i.done).length;
  const soon = datesBetween(addDays(t, 1), addDays(t, 7)).filter(i => !i.done).slice(0, 5);
  const Line = (i: (typeof items)[number], when?: string) => (
    <li key={`${i.page.id}${i.id}${i.day}`} class={`line ${i.done ? 'done' : ''}`}>
      {i.toggle ? <input type="checkbox" class="tick" aria-label={`Done: ${i.title}`} checked={!!i.done} onChange={i.toggle} /> : <Tile page={i.page.id} icon={i.page.icon} size={16} />}
      <button type="button" onClick={() => (i.open ? i.open() : go(i.page.id, i.id))}><span>{i.title}</span><small>{when ?? i.time ?? i.page.title}</small></button>
    </li>
  );
  return (
    <section class="card today-card">
      <h2>Today</h2>
      {items.length > 0 && <div class="meter" role="img" aria-label={`${done} of ${items.length} done`}>{items.map((_, n) => <i key={n} class={n < done ? 'on' : ''} />)}</div>}
      <ul class="lines">{late.map(i => Line(i, `Due ${relativeIn(i.day, t)}`))}{items.map(i => Line(i))}</ul>
      {!items.length && !late.length && <p class="muted">Nothing planned. A clear day.</p>}
      {soon.length > 0 && <><h3>Coming up</h3><ul class="lines">{soon.map(i => Line(i, relative(i.day, t)))}</ul></>}
    </section>
  );
};
const Page = () => {
  const hour = new Date(now.value).getHours();
  const name = setting('name');
  const hello = hour < 5 ? 'Still up' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  revision.value;
  const mine = allRecords().filter(r => !r.purged && !r.deletedAt && !['setting', 'notice-state', 'checkin'].includes(r.kind));
  const examples = mine.filter(r => r.id.startsWith(EXAMPLE));
  return (
    <>
      <header class="hello"><h1>{hello}{name && `, ${name}`}</h1><p>{fmtLong(today.value)}</p></header>
      <CheckIns />
      {!mine.length && <Empty title="This is your dashboard"><p>Start with a task, or see it filled in first.</p><p><button type="button" class="btn primary" onClick={() => go('todo')}>Add a task</button> <button type="button" class="btn" onClick={addExamples}>Show me examples</button></p></Empty>}
      {examples.length > 0 && <p class="notice">Some of this is made-up example data. <button type="button" class="link" onClick={() => { purge(...examples.map(r => r.id)); toast('Examples removed'); }}>Remove the examples</button></p>}
      <div class="cards"><Today />{allPages().filter(p => p.widget).map(p => { const W = p.widget!; return <div class="slot" key={p.id} style={photoOf(p.id) ? { '--photo': `url("${photo(photoOf(p.id)!)}")` } : undefined}><W /></div>; })}</div>
    </>
  );
};
export default definePage({ id: 'home', title: 'Home', icon: 'home', group: 'today', position: 1, keywords: 'dashboard start today', component: Page, banner: Banner });
