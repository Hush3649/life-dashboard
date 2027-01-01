/** Live buses, trams and trains from chosen stops. */
import './style.css';
import { useEffect, useState } from 'preact/hooks';
import { definePage } from '../../core/registry';
import { now } from '../../core/dates';
import { Icon } from '../../core/icons';
import { clearFocus, go, route } from '../../core/nav';
import { reorder } from '../../core/order';
import { patchMany, type Rec } from '../../core/store';
import { CardName, Empty, openMenu, PageHead, renameItem, Tile, toastDeleted, useSortable, type MenuItem } from '../../core/ui';
import { allStops, boardKey, clockOf, coming, ICON, nameOf, stops, TINT, type Stop } from './data';
import { exampleBoards, exampleStops } from './example';
import { boards, canReach, checkLinks, linked, load, sayWhy, serviceOf, useBoards, type Board } from './live';
import { Editor, Picker } from './picker';
import { Rows } from './rows';
import { Setup } from './setup';

const about = (s: Stop) => [s.called && s.name, s.to && `to ${s.to.name}`, s.lines.length > 0 && `only ${s.lines.join(', ')}`].filter(Boolean).join(', ');
const trouble = (s: Stop, b: Board | undefined, t: number): string => {
  if (!canReach()) return sayWhy('signed-out', serviceOf(s.mode));
  if (b?.error) return `${sayWhy(b.error, serviceOf(s.mode))}${b.list ? ` These are from ${clockOf(b.at)}.` : ''}`;
  return b?.list && t - b.at > 3 * 6e4 ? `These are from ${clockOf(b.at)}.` : '';
};
const Credits = () => (
  <p class="dp-by">Train times <a href="https://www.nationalrail.co.uk/" target="_blank" rel="noopener noreferrer">powered by National Rail Enquiries</a>. Bus and tram data provided by City of Edinburgh Council. Station list by <a href="https://github.com/davwheat/uk-railway-stations" target="_blank" rel="noopener noreferrer">David Wheatley</a>, <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener noreferrer">ODbL</a>.</p>
);

const StopCard = ({ s, b, t, id, menu, setup }: { s: Stop; b: Board | undefined; t: number; id?: string; menu?: MenuItem[]; setup?: () => void }) => {
  const [more, setMore] = useState(false);
  const list = b?.list ? coming(b.list, s, t) : [], note = id ? trouble(s, b, t) : '', extra = about(s);
  return (
    <section class="card dp-stop" id={id && `rec-${id}`} data-sort-id={id} aria-label={nameOf(s)} onContextMenu={menu && (e => openMenu(e, menu, nameOf(s)))}>
      <header>{id && <span class="grip" data-grip aria-hidden="true"><Icon of="grip" size={16} /></span>}<Tile icon={ICON[s.mode]} tint={TINT[s.mode]} /><div><h2>{nameOf(s)}</h2>{extra && <small>{extra}</small>}</div>
        {menu && <button type="button" class="icon-btn" aria-label={`More for ${nameOf(s)}`} onClick={e => openMenu(e, menu, nameOf(s))}><Icon of="dots" size={16} /></button>}</header>
      {b?.list ? <Rows list={list.slice(0, more ? 30 : 5)} at={t} mode={s.mode} /> : !note && <p class="muted">Looking for the next ones.</p>}
      {list.length > 5 && <button type="button" class="link" onClick={() => setMore(!more)}>{more ? 'Show fewer' : `Show ${list.length - 5} more`}</button>}
      {b?.notes?.map(n => <p class="dp-note" key={n}><Icon of="info" size={16} />{n}</p>)}
      {note && <p class="dp-note"><Icon of="triangle-alert" size={16} /><span>{note}{setup && (b?.error === 'key' || b?.error === 'not-connected') && <> <button type="button" class="link" onClick={setup}>Connect</button></>}</span></p>}
    </section>
  );
};

const Page = () => {
  const [adding, setAdding] = useState(false), [setup, setSetup] = useState(false), [edit, setEdit] = useState<Rec<Stop> | null>(null), [example, setExample] = useState(0);
  const list = allStops(), t = now.value, reach = canReach(), focus = route.value.focus;
  useBoards(list.map(r => r.data));
  useEffect(() => { if (reach) void checkLinks(); }, [reach]);
  useEffect(() => { if (focus) { clearFocus(); document.getElementById(`rec-${focus}`)?.scrollIntoView({ block: 'center' }); } }, [focus]);
  const sort = useSortable((id, _, index) => patchMany(reorder(allStops(), id, index)));
  const menu = (r: Rec<Stop>): MenuItem[] => [
    { label: 'Edit', run: () => setEdit(r) },
    renameItem(nameOf(r.data), called => stops.patch(r.id, { called: called === r.data.name ? '' : called }), { first: r.data.name }),
    { label: r.data.home ? 'Take off the home card' : 'Show on the home card', run: () => stops.patch(r.id, { home: !r.data.home }) },
    { label: 'Delete', danger: true, run: () => { stops.remove(r.id); toastDeleted(nameOf(r.data), r.id); } },
  ];
  const l = linked.value, none = l && !l.bus && !l.rail;
  return (<>
    <PageHead title="Departures">
      {list.length > 0 && !example && <button type="button" class="btn" disabled={!reach} onClick={() => void load(list.map(r => r.data), true)}><Icon of="refresh-cw" size={14} />Refresh</button>}
      <button type="button" class="btn" onClick={() => setSetup(true)}><Icon of="gear" size={14} />Connections</button>
      <button type="button" class="btn primary" onClick={() => setAdding(true)}><Icon of="plus" size={14} />Add a stop</button>
    </PageHead>
    {example > 0 && <div class="notice dp-bar"><span>These stops and times are made up, to show how the page looks.</span><button type="button" class="btn" onClick={() => setExample(0)}>Close the example</button></div>}
    {!example && !list.length && <Empty title="Your usual stops, live"><p>{none ? 'Connect train or bus times with a free key, then pick the stops and stations you use.' : 'Pick the stops and stations you use and the next departures show here and on your home page.'}</p>
      <div class="buttons">{none ? <button type="button" class="btn primary" onClick={() => setSetup(true)}>Connect</button> : <button type="button" class="btn primary" onClick={() => setAdding(true)}>Add a stop</button>}<button type="button" class="btn" onClick={() => setExample(Date.now())}>Show me an example</button></div></Empty>}
    <div class="dp-grid" ref={sort} data-sort-list="stops">
      {example ? exampleBoards(example).map((b, i) => <StopCard key={b.key} s={exampleStops[i]} b={b} t={t} />)
        : list.map(r => <StopCard key={r.id} id={r.id} s={r.data} b={boards.value.get(boardKey(r.data))} t={t} menu={menu(r)} setup={() => setSetup(true)} />)}
    </div>
    <Credits />
    {adding && <Picker close={() => setAdding(false)} />}
    {setup && <Setup close={() => setSetup(false)} />}
    {edit && <Editor r={edit} close={() => setEdit(null)} />}
  </>);
};

const Widget = () => {
  const list = allStops().filter(r => r.data.home).slice(0, 4), t = now.value;
  useBoards(list.map(r => r.data));
  if (!list.length) return null;
  return (
    <section class="card dp-widget"><h2><CardName>Departures</CardName></h2>
      {list.map(r => {
        const s = r.data, b = boards.value.get(boardKey(s)), note = trouble(s, b, t);
        return (
          <div key={r.id} data-rec={r.id}>
            <button type="button" class="dp-head" onClick={() => go('departures', r.id)}><Icon of={ICON[s.mode]} size={16} /><b>{nameOf(s)}</b><small>{about(s)}</small></button>
            {b?.list ? <Rows list={coming(b.list, s, t).slice(0, 3)} at={t} mode={s.mode} /> : !note && <p class="muted">Looking for the next ones.</p>}
            {note && <small>{note}</small>}
          </div>
        );
      })}
    </section>
  );
};

export default definePage({
  id: 'departures', title: 'Departures', icon: 'bus', group: 'today', position: 4, keywords: 'bus buses tram trams train trains travel lothian scotrail stop station live times edinburgh', component: Page, widget: Widget,
  kinds: { 'travel-stop': { label: 'Stop', title: (d: Stop) => nameOf(d), text: (d: Stop) => `${d.name} ${d.to?.name ?? ''}` } },
});
