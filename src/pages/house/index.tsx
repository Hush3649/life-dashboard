import { useEffect, useState } from 'preact/hooks';
import './style.css';
import { definePage } from '../../core/registry';
import { Icon } from '../../core/icons';
import { Parts } from '../../core/Parts';
import { clearFocus, go, route } from '../../core/nav';
import { syncAvailable } from '../../core/sync';
import { CardName, confirmBox, Dialog, Empty, Field, openMenu, PageHead, Segmented, toast, toastDeleted, Toggle, type MenuItem, renameItem } from '../../core/ui';
import {
  active, allSwitches, asksFirst, byRoom, choiceOf, colourOf, colourValue, coverOf, demo, deviceOf, devices, hueIn, isLight, isOn, keepsOnline, labelOf, levelOf, link, makerOf, patchDevice, readingsOf, readOnly, recordId,
  litIn, removeScene, roomKind, roomNames, renameRoom, routines, slotsIn, savedDevices, saveScene, say, scenes, settingsOf, statusOf, switchesOf, targetsIn, warns, type Control, type Device, type Live, type Routine, type Scene, type SceneRow, type Target, type Value,
} from './data';
import type { Rec } from '../../core/store';
import { HOUSE, iconOf } from './icons';
import { RoomArt } from './RoomArt';
import { canReach, control, controlMany, live, loading, plugProblem, problem, refresh, runScene, pressRoutine, SAY, sayWhy, startDemo, stopDemo } from './live';
import { Setup } from './setup';

/** Moves freely under the finger and sends once, on letting go. */
const Slider = ({ c, v, set, label, off }: { c: Control; v: Value | undefined; set: (n: number) => void; label: string; off?: boolean }) => {
  const [moving, setMoving] = useState<number | null>(null);
  const shown = moving ?? (typeof v === 'number' ? v : c.min!);
  return (
    <span class="hs-slide">
      <input type="range" aria-label={label} aria-valuetext={say(c, shown)} disabled={off} min={c.min} max={c.max} step={c.step} value={shown} data-no-drag style={{ '--p': `${((shown - c.min!) / (c.max! - c.min!)) * 100}%` }}
        onInput={e => setMoving(+e.currentTarget.value)} onChange={e => { const n = +e.currentTarget.value; setMoving(null); set(n); }} />
      <output>{say(c, shown)}</output>
    </span>
  );
};
const sure = (d: Device, values: Record<string, Value>) => {
  if (asksFirst(d)) return confirmBox({ title: `Change ${d.name}?`, body: 'This one opens or guards your home, so it asks first.', yes: 'Yes, change it' });
  const cut = switchesOf(d).find(c => values[c.code] === false && keepsOnline(d, c));
  return cut ? confirmBox({ title: `Turn off ${switchesOf(d).length > 1 ? labelOf(cut) : d.name}?`, body: 'This may cut your Wi-Fi. If it does, nothing here can turn it back on, and you would have to press the button on the socket.', yes: 'Turn it off', danger: true }) : Promise.resolve(true);
};
const send = async (d: Device, values: Record<string, Value>) => { if (await sure(d, values)) void control(d, values); };
const coverWords: Record<string, string> = { open: 'Open', stop: 'Stop', close: 'Close' };
const CoverButtons = ({ d, c, off }: { d: Device; c: Control; off: boolean }) => (
  <div class="hs-cover">{['open', 'stop', 'close'].filter(x => c.range!.includes(x)).map(x => <button type="button" class="btn" key={x} disabled={off} aria-label={`${coverWords[x]} ${d.name}`} onClick={() => void send(d, { [c.code]: x })}>{coverWords[x]}</button>)}</div>
);

const Switch = ({ on, set, label, off }: { on: boolean; set: () => void; label: string; off?: boolean }) => <button type="button" class="hs-switch" role="switch" aria-checked={on} aria-label={label} disabled={off} onClick={set}><i /></button>;
const lightsOn = (list: readonly Device[]) => list.filter(d => { const x = live.value.get(d.device); return isLight(d) && !!x?.online && isOn(d, x.values); });
const lightsOff = (list: readonly Device[], where: string) => {
  const on = lightsOn(list);
  if (on.length) void controlMany(on.map(d => ({ d, values: allSwitches(d, false) })), `${where} lights are off`);
};
/** An extension lead gets a switch for each socket, so one press never takes down everything plugged into it. */
const Sockets = ({ d, s }: { d: Device; s: Live | undefined }) => (
  <div class="hs-sockets">{switchesOf(d).map(c => { const on = !!s?.online && s.values[c.code] === true; return (
    <button type="button" role="switch" key={c.code} aria-checked={on} aria-label={`${labelOf(c)}, ${d.name}`} disabled={!s?.online} onClick={() => void send(d, { [c.code]: !on })}><i /><span>{labelOf(c)}</span></button>
  ); })}</div>
);

const Row = ({ d, s, open, menu }: { d: Device; s: Live | undefined; open: () => void; menu?: (e: MouseEvent) => void }) => {
  const ready = !!s?.online, sw = switchesOf(d), on = ready && isOn(d, s!.values), cover = coverOf(d), level = levelOf(d), status = statusOf(d, s);
  const alert = ready && readingsOf(d, s!.values).some(r => warns(r.text));
  return (
    <li id={menu && `rec-${recordId(d.device)}`} class={`hs-dev ${on ? 'on' : ''} ${alert ? 'alert' : ''}`} onContextMenu={menu}>
      <button type="button" class="hs-name" onClick={open} aria-label={`${d.name}, ${status}. Open`}><b>{d.name}</b><small>{status}</small></button>
      {sw.length === 1 && <Switch on={on} off={!ready} label={d.name} set={() => void send(d, allSwitches(d, !on))} />}
      {sw.length > 1 && ready && <Sockets d={d} s={s} />}
      {ready && cover && <CoverButtons d={d} c={cover} off={false} />}
      {ready && !cover && level && on && <Slider c={level} v={s!.values[level.code]} label={`${labelOf(level)}, ${d.name}`} set={n => void send(d, { [level.code]: n })} />}
    </li>
  );
};
const RoomView = ({ name, list, open, menu }: { name: string; list: readonly Device[]; open: (id: string) => void; menu: (e: MouseEvent, d: Device) => void }) => {
  const states = live.value, slots = slotsIn(list), on = lightsOn(list).length, lights = list.filter(isLight).length;
  const roomMenu: MenuItem[] = [
    renameItem(list[0].room, to => renameRoom(list[0], to), { label: list[0].room ? 'Rename room' : 'Put these in a room', title: list[0].room ? 'Rename this room' : 'Which room are these in?' }),
    { label: 'Turn the lights off', off: !on, run: () => lightsOff(list, name) },
  ];
  /** Pressing a lamp in the picture works the real one. */
  const tap = (slot: 'main' | 'lamp') => {
    const mine = list.filter(d => slots.get(d.device) === slot && states.get(d.device)?.online);
    if (!mine.length) return undefined;
    const lit = mine.some(d => isOn(d, states.get(d.device)!.values));
    return () => { for (const d of mine) void send(d, allSwitches(d, !lit)); };
  };
  return (
    <section class="hs-room" aria-label={name} onContextMenu={e => openMenu(e, roomMenu, name)}>
      <RoomArt kind={roomKind(name)} lit={litIn(list, states)} tap={{ main: tap('main'), lamp: tap('lamp') }} />
      <header><h2>{name}</h2>{on > 0 ? <button type="button" class="link" aria-label={`Turn off the lights in ${name}`} onClick={() => lightsOff(list, name)}>{on > 1 ? 'Turn lights off' : 'Turn light off'}</button> : lights > 0 && <small>{lights > 1 ? 'Lights are off' : 'Light is off'}</small>}<button type="button" class="icon-btn" aria-label={`More for ${name}`} onClick={e => openMenu(e, roomMenu, name)}><Icon of="dots" size={16} /></button></header>
      <ul>{list.map(d => <Row key={d.device} d={d} s={states.get(d.device)} open={() => open(d.device)} menu={e => menu(e, d)} />)}</ul>
    </section>
  );
};

const HUES: [string, number][] = [['Red', 0], ['Orange', 28], ['Yellow', 52], ['Green', 120], ['Teal', 170], ['Blue', 225], ['Purple', 275], ['Pink', 325]];
const ControlRow = ({ d, c, v, off }: { d: Device; c: Control; v: Value | undefined; off: boolean }) => {
  const set = (x: Value) => void send(d, { [c.code]: x });
  if (c.type === 'bool') return <div class="hs-row"><span>{labelOf(c)}</span><Switch on={v === true} off={off} label={labelOf(c)} set={() => set(v !== true)} /></div>;
  if (c.type === 'value') return <div class="hs-row"><span>{labelOf(c)}</span><Slider c={c} v={v} off={off} label={labelOf(c)} set={set} /></div>;
  const range = c.range ?? [];
  return <div class="hs-row"><span>{labelOf(c)}</span>{range.length <= 4 && range.map(r => choiceOf(c, r)).join('').length < 26
    ? <Segmented label={labelOf(c)} value={String(v ?? '')} options={range.map(r => ({ value: r, label: choiceOf(c, r) }))} set={x => { if (!off) set(x); }} />
    : <select aria-label={labelOf(c)} disabled={off} value={String(v ?? '')} onChange={e => set(e.currentTarget.value)}>{v === undefined && <option value="">Unknown</option>}{range.map(r => <option key={r} value={r}>{choiceOf(c, r)}</option>)}</select>}</div>;
};
/** An empty name, or its first one, goes back to what the device calls it. */
const nameSocket = (d: Device, c: Control, text: string) => {
  const { [c.code]: _, ...rest } = d.labels ?? {}, t = text.trim();
  patchDevice(d.device, { labels: t && t !== (c.first ?? labelOf(c)) ? { ...rest, [c.code]: t } : rest });
};
const DeviceDialog = ({ d, close }: { d: Device; close: () => void }) => {
  const s = live.value.get(d.device), v = s?.values ?? {}, off = !s?.online;
  const sw = switchesOf(d), level = levelOf(d), cover = coverOf(d), colour = colourOf(d, v), { usual, more } = settingsOf(d), facts = readingsOf(d, v);
  const mode = d.controls?.find(c => c.code === 'work_mode' && c.range?.includes('colour'));
  return (
    <Dialog title={d.name} onClose={close}>
      <p class="hs-where muted"><Icon of={iconOf(d)} size={18} />{[d.room, d.home, statusOf(d, s)].filter(Boolean).join(', ')}</p>
      {s && !s.online && <p class="notice">This is switched off at the wall or has lost its Wi-Fi, so it cannot be controlled.</p>}
      {readOnly(d) && <p class="notice">Locks can be looked at here but not worked. Use the Smart Life app for that.</p>}
      {d.controls?.length === 0 && <p class="notice">This device does not say what it can do, so it can only be worked from the {makerOf(d.device) === 'tplink' ? 'Kasa or Tapo' : 'Smart Life'} app.</p>}
      {facts.length > 0 && <dl class="hs-facts">{facts.map(f => <div key={f.code} class={warns(f.text) ? 'alert' : ''}><dt>{f.label}</dt><dd>{f.text}</dd></div>)}</dl>}
      <div class="hs-rows">
        {sw.map(c => <ControlRow key={c.code} d={d} c={sw.length === 1 ? { ...c, name: 'Power' } : c} v={v[c.code]} off={off} />)}
        {cover && <CoverButtons d={d} c={cover} off={off} />}
        {level && <ControlRow d={d} c={level} v={v[level.code]} off={off} />}
        {colour && <div class="hs-row"><span>Colour</span><div class="hs-hues">{HUES.map(([name, hue]) => (
          <button type="button" key={name} aria-label={name} title={name} disabled={off} style={{ background: `hsl(${hue} 85% 58%)` }}
            aria-pressed={v.work_mode === 'colour' && hueIn(v[colour.code]) === hue}
            onClick={() => void send(d, { ...(mode && { [mode.code]: 'colour' }), [colour.code]: colourValue(hue) })} />))}</div></div>}
        {usual.map(c => <ControlRow key={c.code} d={d} c={c} v={v[c.code]} off={off} />)}
        {more.length > 0 && <details><summary>More settings</summary><div class="hs-rows">{more.map(c => <ControlRow key={c.code} d={d} c={c} v={v[c.code]} off={off} />)}</div></details>}
      </div>
      <div class="row">
        <Field label="Name" hint={d.called ? `${makerOf(d.device) === 'tplink' ? 'TP-Link' : 'Smart Life'} calls it ${d.first}. Empty this to go back.` : 'Changes it here, not in its own app'}><input maxLength={60} value={d.name} onChange={e => { const name = e.currentTarget.value.trim(); patchDevice(d.device, { called: name === (d.first ?? d.name) ? '' : name }); }} /></Field>
        <Field label="Room" hint="Pick one of your rooms or type a new one"><input list="hs-room-names" maxLength={40} value={d.room} onChange={e => patchDevice(d.device, { place: e.currentTarget.value.trim() })} /></Field>
      </div>
      {sw.length > 1 && <details><summary>Name the sockets</summary><div class="hs-rows">{sw.map(c => <Field key={c.code} label={c.first ?? labelOf(c)}><input maxLength={40} value={labelOf(c)} onChange={e => nameSocket(d, c, e.currentTarget.value)} /></Field>)}</div></details>}
      <datalist id="hs-room-names">{roomNames().map(r => <option key={r} value={r} />)}</datalist>
      <Toggle label="Favourite" hint="Shown first, and on the home page" on={d.star} set={star => patchDevice(d.device, { star })} />
    </Dialog>
  );
};

const SceneEditor = ({ row, close }: { row: SceneRow | null; close: () => void }) => {
  const [name, setName] = useState(row?.data.name ?? '');
  const [steps, setSteps] = useState(() => new Map((row?.data.steps ?? []).map(s => [s.device, s.values])));
  const rooms = byRoom(active()).map(r => ({ name: r.name, list: r.list.flatMap(targetsIn) })).filter(r => r.list.length);
  const codesOf = (t: Target) => [...t.switches, t.cover, t.level].flatMap(c => (c ? [c.code] : []));
  /** Changes one target and leaves the other sockets of the same lead alone. */
  const withTarget = (m: Map<string, Record<string, Value>>, t: Target, v: Record<string, Value> | null) => {
    const mine = codesOf(t), next = { ...Object.fromEntries(Object.entries(m.get(t.d.device) ?? {}).filter(([k]) => !mine.includes(k))), ...v };
    if (Object.keys(next).length) m.set(t.d.device, next); else m.delete(t.d.device);
    return m;
  };
  const put = (t: Target, v: Record<string, Value> | null) => setSteps(withTarget(new Map(steps), t, v));
  const valuesFor = (t: Target, on: boolean, level?: Value): Record<string, Value> => t.cover
    ? { [t.cover.code]: on ? 'open' : 'close' }
    : { ...Object.fromEntries(t.switches.map(c => [c.code, on])), ...(on && t.level && { [t.level.code]: level ?? t.level.max! }) };
  const stateIn = (t: Target, v: Record<string, Value> | undefined): boolean | null => {
    const x = v?.[t.cover?.code ?? t.switches[0].code];
    return x === true || x === 'open' ? true : x === false || x === 'close' ? false : null;
  };
  const now = () => {
    const m = new Map<string, Record<string, Value>>();
    for (const t of rooms.flatMap(r => r.list)) {
      const s = live.peek().get(t.d.device), on = s?.online ? stateIn(t, s.values) : null;
      if (on !== null) withTarget(m, t, valuesFor(t, on, t.level ? s!.values[t.level.code] : undefined));
    }
    setSteps(m);
  };
  const save = (e: Event) => {
    e.preventDefault();
    if (!name.trim() || !steps.size) return;
    saveScene(row?.id ?? null, { name: name.trim(), steps: [...steps].map(([device, values]) => ({ device, values })) });
    close();
  };
  return (
    <Dialog title={row ? 'Edit scene' : 'New scene'} onClose={close} wide>
      <form onSubmit={save}>
        <Field label="Name"><input required autofocus={!row} placeholder="Film night" value={name} onInput={e => setName(e.currentTarget.value)} /></Field>
        <div class="hs-scene-head"><p class="muted">Choose what changes. Anything left alone stays as it is.</p><button type="button" class="btn" onClick={now}>Copy how things are now</button></div>
        {rooms.map(r => (
          <fieldset key={r.name}><legend>{r.name}</legend>
            {r.list.map(t => {
              const v = steps.get(t.d.device), on = stateIn(t, v), level = t.level;
              return (
                <div class="hs-row" key={t.key}><span>{t.name}</span>
                  {on && level && <Slider c={level} v={v![level.code]} label={`${labelOf(level)}, ${t.name}`} set={n => put(t, valuesFor(t, true, n))} />}
                  <Segmented label={t.name} value={on === null ? 'leave' : on ? 'on' : 'off'} options={[{ value: 'leave', label: 'Leave' }, { value: 'on', label: t.cover ? 'Open' : 'On' }, { value: 'off', label: t.cover ? 'Close' : 'Off' }]} set={x => put(t, x === 'leave' ? null : valuesFor(t, x === 'on', level ? live.peek().get(t.d.device)?.values[level.code] : undefined))} />
                </div>
              );
            })}
          </fieldset>
        ))}
        {!steps.size && <p class="muted">Choose at least one thing to change.</p>}
        <footer>
          {row && <button type="button" class="btn danger" onClick={() => { removeScene(row.id); if (!demo.peek()) toastDeleted(row.data.name, row.id); close(); }}>Delete</button>}
          <button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary" disabled={!steps.size}>Save</button>
        </footer>
      </form>
    </Dialog>
  );
};

const Page = () => {
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ row: SceneRow | null } | null>(null);
  const [setup, setSetup] = useState(false);
  const l = link(), isDemo = demo.value, reach = canReach(), focus = route.value.focus;
  useEffect(() => {
    void refresh();
    const back = () => { if (!document.hidden) void refresh(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [l.tuya, l.tplink, reach]);
  useEffect(() => {
    if (!focus) return;
    clearFocus();
    const d = savedDevices.get(focus);
    if (d) { if (demo.peek()) stopDemo(); setOpen(d.data.device); }
  }, [focus]);

  const all = active(), shown = all.filter(d => !d.hidden), hidden = all.filter(d => d.hidden), rooms = byRoom(shown);
  const lit = lightsOn(shown).length, lamps = shown.filter(isLight).length;
  const joined = l.tuya || !!l.tplink, connected = joined || isDemo;
  const sceneMenu = (s: SceneRow): MenuItem[] => [{ label: 'Edit', run: () => setEdit({ row: s }) }, { label: 'Delete', danger: true, run: () => { removeScene(s.id); if (!isDemo) toastDeleted(s.data.name, s.id); } }];
  const routineName = (r: Rec<Routine>) => r.data.called || r.data.name;
  const routineMenu = (r: Rec<Routine>): MenuItem[] => [renameItem(routineName(r), n => routines.patch(r.id, { called: n === r.data.name ? '' : n }), { first: r.data.name })];
  const menu = (d: Device): MenuItem[] => [
    { label: 'Open', run: () => setOpen(d.device) },
    renameItem(d.name, called => patchDevice(d.device, { called: called === (d.first ?? d.name) ? '' : called }), { first: d.first ?? d.name }),
    { label: d.star ? 'Remove from favourites' : 'Add to favourites', run: () => patchDevice(d.device, { star: !d.star }) },
    { label: 'Hide', run: () => { patchDevice(d.device, { hidden: true }); toast(`${d.name} hidden`, { label: 'Undo', run: () => patchDevice(d.device, { hidden: false }) }); } },
  ];
  const opened = open ? deviceOf(open) : undefined;
  return (
    <>
      <PageHead title="Smart home">
        {connected && lit > 0 && <button type="button" class="btn" onClick={() => lightsOff(shown, 'All')}>All lights off</button>}
        {joined && !isDemo && <button type="button" class="btn" disabled={loading.value || !reach} onClick={() => void refresh({ force: true })}>{loading.value ? 'Refreshing' : 'Refresh'}</button>}
        <button type="button" class="btn" onClick={() => setSetup(true)}><Icon of="gear" size={14} />Connections</button>
      </PageHead>
      {connected && lamps > 0 && live.value.size > 0 && <p class="hs-sum">{lit ? `${lit} ${lit === 1 ? 'light' : 'lights'} on` : 'Every light is off'}</p>}
      {isDemo && <div class="notice hs-bar"><span>This is a pretend house to try out. Nothing here is real or saved.</span><button type="button" class="btn" onClick={() => { setOpen(null); stopDemo(); }}>Close the example</button></div>}
      {!isDemo && joined && !reach && <p class="notice">{syncAvailable ? SAY.offline : SAY['signed-out']} This is the last list of devices.</p>}
      {!isDemo && l.tuya && reach && problem.value && <div class="notice hs-bar" role="alert"><span>{SAY[problem.value]}</span>{problem.value === 'key' && <button type="button" class="btn primary" onClick={() => setSetup(true)}>Enter a new key</button>}</div>}

      {!isDemo && l.tplink && reach && plugProblem.value && <div class="notice hs-bar" role="alert"><span>{sayWhy(plugProblem.value, 'tplink')}</span>{plugProblem.value === 'key' && <button type="button" class="btn primary" onClick={() => setSetup(true)}>Sign in again</button>}</div>}

      {!connected && (
        <Empty title={devices().length ? 'Smart Life is disconnected' : 'Your home, from here'}>
          <p>Connect Smart Life once and every light, plug and sensor in it appears here, sorted by room.</p>
          <div class="buttons"><button type="button" class="btn primary" onClick={() => setSetup(true)}>Connect Smart Life</button><button type="button" class="btn" onClick={startDemo}>Try an example house</button></div>
        </Empty>
      )}

      <Parts page="house" list={[
      ((connected && shown.length > 0) || (l.alexa && !isDemo)) && { id: 'scenes', title: 'Scenes and routines', el:
        <section class="hs-scenes" aria-label="Scenes and routines">
          {connected && scenes().map(s => (
            <div class="hs-scene" key={s.id} onContextMenu={e => openMenu(e, sceneMenu(s), s.data.name)}>
              <button type="button" disabled={!isDemo && !reach} onClick={() => void runScene(s.data)}>{s.data.name}</button>
              <button type="button" class="icon-btn" aria-label={`More for ${s.data.name}`} onClick={e => openMenu(e, sceneMenu(s), s.data.name)}><Icon of="dots" size={14} /></button>
            </div>
          ))}
          {l.alexa && !isDemo && routines.all.map(r => <div class="hs-scene alexa" key={r.id} onContextMenu={e => openMenu(e, routineMenu(r), routineName(r))}><button type="button" disabled={!reach} title="Alexa routine" onClick={() => void pressRoutine(r.data.routine, routineName(r))}>{routineName(r)}<small>Alexa</small></button><button type="button" class="icon-btn" aria-label={`More for ${routineName(r)}`} onClick={e => openMenu(e, routineMenu(r), routineName(r))}><Icon of="dots" size={14} /></button></div>)}
          {connected && shown.some(d => targetsIn(d).length > 0) && <button type="button" class="chip new" onClick={() => setEdit({ row: null })}><Icon of="plus" size={12} />New scene</button>}
        </section> },
      connected && rooms.length > 0 && { id: 'rooms', title: 'Rooms', el:
        <div class={`hs-rooms ${rooms.length === 1 ? 'one' : ''}`}>{rooms.map(r => <RoomView key={r.name} name={r.name} list={r.list} open={setOpen} menu={(e, d) => openMenu(e, menu(d), d.name)} />)}</div> },
      ]} />
      {joined && !isDemo && !all.length && !loading.value && !problem.value && !plugProblem.value && <Empty title="No devices found"><p>Your account answered, but it has no devices in it that can be shown here.</p></Empty>}
      {connected && !all.length && loading.value && <p class="muted">Looking for your devices.</p>}
      {connected && hidden.length > 0 && (
        <details class="done-list"><summary>Hidden ({hidden.length})</summary><ul class="lines">{hidden.map(d => <li class="line" key={d.device}><span>{d.name}</span><button type="button" class="link" onClick={() => patchDevice(d.device, { hidden: false })}>Show again</button></li>)}</ul></details>
      )}
      {opened && <DeviceDialog d={opened} close={() => setOpen(null)} />}
      {edit && <SceneEditor row={edit.row} close={() => setEdit(null)} />}
      {setup && <Setup close={() => setSetup(false)} />}
    </>
  );
};

/** Favourites only, so opening the home page asks the house about a handful of things, not all of them. */
const Widget = () => {
  const l = link(), reach = canReach();
  const stars = active().filter(d => d.star && !d.hidden).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 8);
  const ids = stars.map(d => d.device).join(' ');
  const ready = (l.tuya || l.tplink) && !demo.value && stars.length > 0;
  useEffect(() => { if (ready && reach) void refresh({ only: ids.split(' ') }); }, [ready, reach, ids]);
  if (!ready) return null;
  return (
    <section class="card hs-widget"><h2><button type="button" onClick={() => go('house')}><CardName>Smart home</CardName></button></h2>
      <ul>{stars.map(d => <Row key={d.device} d={d} s={live.value.get(d.device)} open={() => go('house', recordId(d.device))} />)}</ul>
      {problem.value && <small>{SAY[problem.value]}</small>}
    </section>
  );
};

export default definePage({
  id: 'house', title: 'Smart home', icon: HOUSE, group: 'home', position: 1, keywords: 'lights plugs smart life tuya tp-link kasa tapo alexa routines scenes heating curtains devices', component: Page, widget: Widget,
  kinds: {
    'house-device': { label: 'Device', title: (d: Device) => (d.gone ? '' : d.called || d.name), text: (d: Device) => `${d.place ?? ''} ${d.room} ${d.name} ${d.type}` },
    'house-scene': { label: 'Scene', title: (d: Scene) => d.name },
    'house-routine': { label: 'Alexa routine', title: d => d.called || d.name },
    'house-link': { label: 'Smart home link', title: () => '', hidden: true },
  },
});
