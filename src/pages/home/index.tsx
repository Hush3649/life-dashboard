import './home.css';
import { useEffect } from 'preact/hooks';
import { definePage, getPage, groupName } from '../../core/registry';
import { fmtLong, now, today } from '../../core/dates';
import { currentLayout, setSetting, setting } from '../../core/settings';
import { allRecords, purge, revision } from '../../core/store';
import { go } from '../../core/nav';
import { Icon } from '../../core/icons';
import { Dialog, Empty, Tile, toast, Toggle } from '../../core/ui';
import { CheckIns } from '../../shell/CheckIns';
import { addCard, arranging, cardInfo, choosingCards, isOn, removeCard, resetCards, resetLooks } from './cards';
import { builtIn } from './builtin';
import { scaleOf } from './layout';
import { Slide } from './Sizes';
import { TodayLine } from './Happening';
import { Grid } from './Grid';
import { Banner } from './Banner';
import { addExamples, EXAMPLE } from './examples';

const CardChooser = () => {
  const Choice = ({ id }: { id: string }) => {
    const c = cardInfo(id)!, on = isOn(id);
    return <button type="button" class="app-tile choice" aria-pressed={on} onClick={() => (on ? removeCard : addCard)(id)}><Tile page={c.page} icon={c.icon} size={24} /><span>{c.title}</span>{on && <b class="badge"><Icon of="check" size={12} /></b>}</button>;
  };
  const groups = currentLayout().map(g => ({ ...g, tabs: g.tabs.filter(t => t !== 'home' && getPage(t)) })).filter(g => g.tabs.length);
  return (
    <Dialog title="Cards on Home" onClose={() => { choosingCards.value = false; }}>
      <div class="wide-set"><Slide label="Size of all cards" value={scaleOf(setting('homeScale'))} set={v => setSetting('homeScale', v)} /></div>
      <p class="muted">Tap a card to add it or take it off.</p>
      <div class="all-pages">
        <section><h3>Overviews</h3><div>{builtIn.map(c => <Choice key={c.id} id={`own:${c.id}`} />)}<Choice id="today" />{groups.filter(g => g.id !== 'system').map(g => <Choice key={g.id} id={`group:${g.id}`} />)}</div></section>
        {groups.map(g => <section key={g.id}><h3>{groupName(g.id)}</h3><div>{g.tabs.map(t => <Choice key={t} id={`page:${t}`} />)}</div></section>)}
      </div>
      <Toggle label="Daily questions" hint="Above the cards" on={setting('homeCheckins')} set={v => setSetting('homeCheckins', v)} />
      <Toggle label="What is in the calendar today" hint="One line above the cards, when there is something" on={setting('homeEvents')} set={v => setSetting('homeEvents', v)} />
      <footer><button type="button" class="btn" onClick={resetLooks}>Reset sizes and views</button><button type="button" class="btn" onClick={resetCards}>Put back the first layout</button><button type="button" class="btn primary" onClick={() => { choosingCards.value = false; }}>Done</button></footer>
    </Dialog>
  );
};
const Page = () => {
  useEffect(() => () => { arranging.value = choosingCards.value = false; }, []);
  const hour = new Date(now.value).getHours();
  const name = setting('name');
  const hello = hour < 5 ? 'Still up' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  revision.value;
  const mine = allRecords().filter(r => !r.purged && !r.deletedAt && !['setting', 'notice-state', 'checkin', 'card-picture', 'quick-link', 'name'].includes(r.kind));
  const examples = mine.filter(r => r.id.startsWith(EXAMPLE));
  return (
    <>
      <header class="hello"><div><h1>{hello}{name && `, ${name}`}</h1>{!isOn('own:weather') && <p>{fmtLong(today.value)}</p>}</div>
        <div class="actions"><button type="button" class="btn" onClick={() => { choosingCards.value = true; }}><Icon of="plus" size={16} />Add cards</button><button type="button" class={`btn ${arranging.value ? 'primary' : ''}`} aria-pressed={arranging.value} onClick={() => { arranging.value = !arranging.value; }}><Icon of={arranging.value ? 'check' : 'layout-grid'} size={16} />{arranging.value ? 'Done' : 'Arrange'}</button></div></header>
      <div class="home-scaled" style={{ '--card-scale': scaleOf(setting('homeScale')) }}>
      <TodayLine />
      {setting('homeCheckins') && <CheckIns />}
      {!mine.length && <Empty title="This is your dashboard"><p>Start with a task, or see it filled in first.</p><p><button type="button" class="btn primary" onClick={() => go('todo')}>Add a task</button> <button type="button" class="btn" onClick={addExamples}>Show me examples</button></p></Empty>}
      {examples.length > 0 && <p class="notice">Some of this is made-up example data. <button type="button" class="link" onClick={() => { purge(...examples.map(r => r.id)); toast('Examples removed'); }}>Remove the examples</button></p>}
      <Grid />
      </div>
      {choosingCards.value && <CardChooser />}
    </>
  );
};
export default definePage({ id: 'home', title: 'Home', icon: 'home', group: 'today', position: 1, keywords: 'dashboard start today', component: Page, banner: Banner,
  kinds: { 'card-picture': { label: 'Card picture', title: () => '', hidden: true }, name: { label: 'Name', title: d => d.text ?? '', hidden: true } } });
