/** Adding a stop, and changing one that is there. */
import { useEffect, useState } from 'preact/hooks';
import { now } from '../../core/dates';
import { Icon } from '../../core/icons';
import { Dialog, Field, Segmented, Tile, toast, toastDeleted, Toggle } from '../../core/ui';
import type { Rec } from '../../core/store';
import { addStop, boardKey, coming, far, ICON, metres, nameOf, search, stops, TINT, type Mode, type Place, type Spot, type Stop } from './data';
import { boards, busPlaces, linked, load, sayWhy, serviceOf, stations, useBoards, whyOf } from './live';
import { Rows } from './rows';

const WORD: Record<Mode, string> = { bus: 'Stop name or number', tram: 'Tram stop', rail: 'Station' };
const usePlaces = (mode: Mode) => {
  const [all, setAll] = useState<Place[] | null>(null), [problem, setProblem] = useState('');
  const ready = mode === 'rail' || !!linked.value?.bus;
  useEffect(() => {
    let gone = false;
    setAll(null);
    setProblem('');
    if (ready) void (mode === 'rail' ? stations() : busPlaces()).then(p => { if (!gone) setAll(p.filter(x => x.mode === mode)); }, e => { if (!gone) setProblem(`The list of stops could not be fetched. ${sayWhy(whyOf(e), serviceOf(mode))}`); });
    return () => { gone = true; };
  }, [mode, ready]);
  return { all, problem, ready };
};

const Finder = ({ mode, pick, here, auto }: { mode: Mode; pick: (p: Place) => void; here: Spot | null; auto?: boolean }) => {
  const [text, setText] = useState('');
  const { all, problem, ready } = usePlaces(mode);
  const found = all ? search(all, text, here) : [];
  if (!ready) return <p class="muted">Bus and tram stops can be searched once the council’s key is connected. Stations work already.</p>;
  return (<>
    <Field label={WORD[mode]}><input type="search" autofocus={auto} autocomplete="off" value={text} onInput={e => setText(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (found[0]) pick(found[0]); } }} /></Field>
    {problem && <p class="error" role="alert">{problem}</p>}
    {!all && !problem && <p class="muted">Fetching the list of stops.</p>}
    {all && !all.length && <p class="muted">The council’s service does not list any of these.</p>}
    {all && all.length > 0 && text.trim() && !found.length && <p class="muted">Nothing called “{text.trim()}” was found.</p>}
    <ul class="lines dp-found">{found.map(p => <li class="line" key={p.code}><Tile icon={ICON[mode]} tint={TINT[mode]} size={16} /><button type="button" onClick={() => pick(p)}><span>{p.name}</span><small>{[here && far(metres(here, p)), mode === 'rail' ? p.code : p.sms && `Stop ${p.sms}`].filter(Boolean).join(', ')}</small></button></li>)}</ul>
  </>);
};

/** A live look at the stop, which also tells the two sides of a road apart. */
const Options = ({ s, set }: { s: Stop; set: (s: Stop) => void }) => {
  const [choosing, setChoosing] = useState(false);
  useBoards([s]);
  const b = boards.value.get(boardKey(s)), t = now.value;
  const lines = [...new Set([...s.lines, ...(s.mode === 'bus' ? (b?.list ?? []).map(d => d.line) : [])])].sort((x, y) => x.localeCompare(y, 'en', { numeric: true }));
  const flip = (l: string) => set({ ...s, lines: s.lines.includes(l) ? s.lines.filter(x => x !== l) : [...s.lines, l] });
  return (<>
    <section class="dp-look" aria-label="Leaving from here now">
      <p class="eyebrow">Leaving from here now</p>
      {b?.list ? <Rows list={coming(b.list, s, t).slice(0, 4)} at={t} mode={s.mode} /> : <p class="muted">{b?.error ? sayWhy(b.error, serviceOf(s.mode)) : 'Looking.'}</p>}
      {s.mode === 'bus' && b?.list && <small>Not going your way? Stops on the two sides of a road often share a name, so try the other one.</small>}
    </section>
    {lines.length > 1 && <div class="field"><span>Only these buses</span><div class="dp-lines">{lines.map(l => <button type="button" class="chip" key={l} aria-pressed={s.lines.includes(l)} onClick={() => flip(l)}>{l}</button>)}</div><small>{s.lines.length ? 'Others are left out.' : 'Showing all. Press some to show only those.'}</small></div>}
    {s.mode === 'rail' && (s.to
      ? <div class="dp-bar"><p>Only trains that call at <b>{s.to.name}</b></p><button type="button" class="btn" onClick={() => set({ ...s, to: null })}>Show all trains</button></div>
      : choosing ? <div class="dp-to"><p class="eyebrow">Only trains that call at</p><Finder mode="rail" here={null} auto pick={p => { setChoosing(false); set({ ...s, to: { code: p.code, name: p.name } }); }} /></div>
        : <button type="button" class="link" onClick={() => setChoosing(true)}>Only show trains to one station</button>)}
    <Field label="Name" hint={s.called ? `Empty this to go back to ${s.name}` : 'Such as “To work”'}><input maxLength={60} value={s.called ?? ''} placeholder={s.name} onInput={e => set({ ...s, called: e.currentTarget.value })} /></Field>
    <Toggle label="Show on the home page" on={s.home} set={home => set({ ...s, home })} />
  </>);
};

export const Picker = ({ close }: { close: () => void }) => {
  const [mode, setMode] = useState<Mode>(linked.value?.bus ? 'bus' : 'rail');
  const [here, setHere] = useState<Spot | null>(null), [finding, setFinding] = useState(false);
  const [s, setS] = useState<Stop | null>(null);
  // The position stays on this device: it only sorts the list.
  const near = () => {
    setFinding(true);
    navigator.geolocation?.getCurrentPosition(p => { setFinding(false); setHere({ lat: p.coords.latitude, lon: p.coords.longitude }); }, () => { setFinding(false); toast('Your position was not available. Search by name instead.'); }, { timeout: 10e3, maximumAge: 6e4 });
  };
  const save = () => {
    const { order: _, ...rest } = s!;
    if (stops.all.some(r => boardKey(r.data) === boardKey(s!) && r.data.lines.join() === s!.lines.join())) return toast(`${s!.name} is already there`);
    addStop({ ...rest, called: s!.called?.trim() });
    toast(`${s!.called?.trim() || s!.name} added`);
    close();
  };
  if (s) return (
    <Dialog title={s.name} onClose={close}>
      <form onSubmit={e => { e.preventDefault(); save(); }}>
        <Options s={s} set={setS} />
        <footer><button type="button" class="btn" onClick={() => setS(null)}>Back</button><button class="btn primary">Add this {mode === 'rail' ? 'station' : 'stop'}</button></footer>
      </form>
    </Dialog>
  );
  return (
    <Dialog title="Add a stop" onClose={close}>
      <div class="dp-bar"><Segmented label="Kind" value={mode} options={[{ value: 'bus', label: 'Bus' }, { value: 'tram', label: 'Tram' }, { value: 'rail', label: 'Train' }]} set={setMode} />
        <button type="button" class="btn" aria-pressed={!!here} disabled={finding} onClick={() => (here ? setHere(null) : near())}><Icon of="map-pin" size={16} />{finding ? 'Finding you' : here ? 'Nearest first' : 'Near me'}</button></div>
      <Finder key={mode} mode={mode} here={here} auto pick={p => setS({ mode, code: p.code, name: p.name, lines: [], to: null, home: true, order: 0 })} />
    </Dialog>
  );
};
export const Editor = ({ r, close }: { r: Rec<Stop>; close: () => void }) => {
  const [s, setS] = useState(r.data);
  return (
    <Dialog title={nameOf(r.data)} onClose={close}>
      <form onSubmit={e => { e.preventDefault(); stops.patch(r.id, { lines: s.lines, to: s.to ?? null, home: s.home, called: s.called?.trim() ?? '' }); void load([s]); close(); }}>
        <Options s={s} set={setS} />
        <footer><button type="button" class="btn danger" onClick={() => { stops.remove(r.id); toastDeleted(nameOf(r.data), r.id); close(); }}>Delete</button><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};
