import './home.css';
import '../../core/parts.css';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { definePage, getPage, groupName } from '../../core/registry';
import { fmtLong, now, today } from '../../core/dates';
import { currentLayout, setSetting, setting } from '../../core/settings';
import { allRecords, purge, revision } from '../../core/store';
import { go } from '../../core/nav';
import { Icon } from '../../core/icons';
import { Dialog, Empty, Segmented, Tile, toast, Toggle } from '../../core/ui';
import { CheckIns } from '../../shell/CheckIns';
import { addCard, arranging, partOf, sizeOf, spots, emptyCards, cardInfo, choosingCards, homeShape, isOn, moveTo, removeCard, resetCards, resetLooks } from './cards';
import { builtIn } from './builtin';
import { columnsFor, scaleOf, spans } from './layout';
import { Slide } from './Sizes';
import { TodayLine } from './TodayLine';
import { Grid } from './Grid';
import { flip, orderParts, partsOf, setParts } from '../../core/arranging';
import { homeTabs, tabNow } from './tabs';
import { TabBody, TabRow } from './TabBar';
import { Think } from '../../capture/Think';
import { WeatherNow } from './WeatherNow';
import { Banner } from './Banner';
import { addExamples, EXAMPLE } from './examples';

const CardChooser = () => {
  const Choice = ({ id }: { id: string }) => {
    const c = cardInfo(id)!, tabs = homeShape() === 'tabs', spot = spots().find(s => s.id === id), at = tabs && spot && !emptyCards.value.includes(id) ? partOf(spot) : null;
    // With tabs, a tick means it is on this one. A card on another tab says which, and a tap brings it here.
    const on = tabs ? at === tabNow() : isOn(id), away = at && !on ? homeTabs().find(t => t.id === at)?.name : undefined;
    return <button type="button" class="app-tile choice" aria-pressed={on} onClick={() => (on ? removeCard(id) : away ? moveTo([id], tabNow()) : addCard(id))}><Tile page={c.page} icon={c.icon} size={24} /><span>{c.title}</span>{away && <small>{away}</small>}{on && <b class="badge"><Icon of="check" size={12} /></b>}</button>;
  };
  const groups = currentLayout().map(g => ({ ...g, tabs: g.tabs.filter(t => t !== 'home' && getPage(t)) })).filter(g => g.tabs.length);
  return (
    <Dialog title="Cards on Home" onClose={() => { choosingCards.value = false; }}>
      <div class="wide-set"><Slide label="Size of all cards" value={scaleOf(setting('homeScale'))} set={v => setSetting('homeScale', v)} /></div>
      <p class="muted">{homeShape() === 'tabs' ? `Tap a card to put it on ${homeTabs().find(t => t.id === tabNow())!.name} or take it off. A card is on one tab at a time.` : 'Tap a card to add it or take it off.'}</p>
      <div class="all-pages">
        <section><h3>Overviews</h3><div>{builtIn.map(c => <Choice key={c.id} id={`own:${c.id}`} />)}<Choice id="today" />{groups.filter(g => g.id !== 'system').map(g => <Choice key={g.id} id={`group:${g.id}`} />)}</div></section>
        {groups.map(g => <section key={g.id}><h3>{groupName(g.id)}</h3><div>{g.tabs.map(t => <Choice key={t} id={`page:${t}`} />)}</div></section>)}
      </div>
      <div class="set"><span>Show Home as<small>Each one keeps its own sizes and places</small></span><Segmented label="Show Home as" value={homeShape()} set={v => { setSetting('homeTabbed', v === 'tabs'); if (v !== 'tabs') setSetting('homeParts', v === 'parts'); }} options={[{ value: 'tabs', label: 'Tabs' }, { value: 'parts', label: 'Sections' }, { value: 'board', label: 'One board' }]} /></div>
      <Toggle label="Short banner" hint="Leaves more room for the cards" on={!setting('bannerTall')} set={v => setSetting('bannerTall', !v)} />
      <Toggle label="Say each thing once" hint="What the briefing shows is left out of Today and To do" on={setting('homeOnce')} set={v => setSetting('homeOnce', v)} />
      <Toggle label="Daily questions" hint="Above the cards" on={setting('homeCheckins')} set={v => setSetting('homeCheckins', v)} />
      <Toggle label="What is in the calendar today" hint="One line above the cards, when there is something" on={setting('homeEvents')} set={v => setSetting('homeEvents', v)} />
      <footer><button type="button" class="btn" onClick={resetLooks}>Reset sizes and views</button><button type="button" class="btn" onClick={resetCards}>Put back the first layout</button><button type="button" class="btn primary" onClick={() => { choosingCards.value = false; }}>Done</button></footer>
    </Dialog>
  );
};
/** The cards under the names of the sidebar's sections, in an order of their own. Small sections share a row. Folding is remembered apart for the phone. */
const Sections = () => {
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0), big = innerWidth > 720;
  useLayoutEffect(() => {
    let frame = 0;
    const see = () => setWidth(box.current!.clientWidth), o = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(see); });
    see(); o.observe(box.current!);
    return () => { cancelAnimationFrame(frame); o.disconnect(); };
  }, []);
  const key = big ? 'home' : 'home:phone', { order } = partsOf('home'), { folded } = partsOf(key), cards = spots(), none = emptyCards.value;
  const used = currentLayout().map(g => g.id).filter(id => cards.some(s => partOf(s) === id)), ids = orderParts(used, order);
  const move = (id: string, by: number) => { const next = ids.filter(x => x !== id); next.splice(ids.indexOf(id) + by, 0, id); setParts('home', { order: next }); };
  const cols = columnsFor(width, big ? scaleOf(setting('homeScale')) : 1), at = ids.map(id => cards.filter(s => partOf(s) === id && !none.includes(s.id)).map(sizeOf));
  const seen = ids.map((_, i) => i).filter(i => at[i].length), wide = spans(seen.map(i => ({ need: at[i].reduce((a, b) => a + b, 0), widest: Math.max(...at[i]) })), cols);
  return <div class="home-parts" ref={box} style={{ '--cols': cols }}>{width > 0 && ids.map((id, i) => {
    const mine = cards.filter(s => partOf(s) === id), shut = folded.includes(id), name = groupName(id);
    return (
      <section class={`home-part ${mine.every(s => none.includes(s.id)) && !shut ? 'bare' : ''}`} key={id} data-part={id} aria-label={name} style={{ gridColumn: `span ${seen.includes(i) ? wide[seen.indexOf(i)] : cols}` }}>
        <h2 class="pg-head"><button type="button" class="pg-fold" aria-expanded={!shut} title={shut ? 'Show this section' : 'Fold this section'} onClick={() => setParts(key, { folded: flip(folded, id) })}>{name}<Icon of={shut ? 'right' : 'down'} size={14} /></button>
          {arranging.value && <span class="home-part-tools"><button type="button" class="icon-btn pg-up" aria-label={`Move ${name} up`} disabled={!i} onClick={() => move(id, -1)}><Icon of="down" size={16} /></button><button type="button" class="icon-btn" aria-label={`Move ${name} down`} disabled={i === ids.length - 1} onClick={() => move(id, 1)}><Icon of="down" size={16} /></button></span>}</h2>
        {!shut && <Grid part={id} />}
      </section>
    );
  })}</div>;
};
const Page = () => {
  useEffect(() => () => { arranging.value = choosingCards.value = false; }, []);
  const hour = new Date(now.value).getHours();
  const name = setting('name');
  const hello = hour < 5 ? 'Still up' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  revision.value;
  const mine = allRecords().filter(r => !r.purged && !r.deletedAt && !['setting', 'notice-state', 'checkin', 'card-picture', 'quick-link', 'name'].includes(r.kind));
  const examples = mine.filter(r => r.id.startsWith(EXAMPLE));
  const empty = !mine.length && <Empty title="This is your dashboard"><p>Start with a task, or see it filled in first.</p><p><button type="button" class="btn primary" onClick={() => go('todo')}>Add a task</button> <button type="button" class="btn" onClick={addExamples}>Show me examples</button></p></Empty>;
  const made = examples.length > 0 && <p class="notice">Some of this is made-up example data. <button type="button" class="link" onClick={() => { purge(...examples.map(r => r.id)); toast('Examples removed'); }}>Remove the examples</button></p>;
  if (homeShape() === 'tabs') {
    const first = homeTabs()[0].id === tabNow();
    return (
      <div class="home-tabbed">
        <header class="hello unseen"><h1>{hello}{name && `, ${name}`}</h1></header>
        <Think hello={innerWidth > 720 ? `${hello}${name && `, ${name}`}` : undefined} />
        <TabRow><p class="home-day">{fmtLong(today.value)}<WeatherNow /></p></TabRow>
        <div class="home-scaled" style={{ '--card-scale': scaleOf(setting('homeScale')) }}>
          {first && <TodayLine />}
          {empty}{made}
          {first && setting('homeCheckins') && <CheckIns one />}
          <TabBody />
        </div>
        {choosingCards.value && <CardChooser />}
      </div>
    );
  }
  return (
    <>
      <header class="hello"><div><h1>{hello}{name && `, ${name}`}</h1>{!isOn('own:weather') && <p>{fmtLong(today.value)}</p>}</div>
        <div class="actions"><button type="button" class="btn" onClick={() => { choosingCards.value = true; }}><Icon of="plus" size={16} />Add cards</button><button type="button" class={`btn ${arranging.value ? 'primary' : ''}`} aria-pressed={arranging.value} onClick={() => { arranging.value = !arranging.value; }}><Icon of={arranging.value ? 'check' : 'layout-grid'} size={16} />{arranging.value ? 'Done' : 'Arrange'}</button></div></header>
      <div class="home-scaled" style={{ '--card-scale': scaleOf(setting('homeScale')) }}>
      <TodayLine />
      {setting('homeCheckins') && <CheckIns />}
      {empty}{made}
      {setting('homeParts') ? <Sections /> : <Grid key="all" />}
      </div>
      {choosingCards.value && <CardChooser />}
    </>
  );
};
export default definePage({ id: 'home', title: 'Home', icon: 'home', group: 'today', position: 1, keywords: 'dashboard start today', component: Page, banner: Banner,
  kinds: { 'card-picture': { label: 'Card picture', title: () => '', hidden: true }, name: { label: 'Name', title: d => d.text ?? '', hidden: true } } });
