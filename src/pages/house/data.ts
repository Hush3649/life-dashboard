/** The devices, scenes and routines the page remembers, and what each device's raw settings mean. */
import { signal } from '@preact/signals';
import { collection, newId, put, purge, type Rec } from '../../core/store';
import type { Glow, Lit, RoomKind } from './scene';
import { demoDevices, demoScenes } from './demo';

export type Value = boolean | number | string;
/** One thing a device can do or report, as the device itself describes it. */
export interface Control { code: string; name: string; type: 'bool' | 'enum' | 'value' | 'string'; write: boolean; min?: number; max?: number; step?: number; scale?: number; unit?: string; range?: string[]; /** What the device calls it, once it has been renamed. */ first?: string }
/** What is kept: names and abilities. Whether something is on is always asked for afresh, never kept. */
export interface Device { device: string; name: string; room: string; home: string; category: string; type: string; controls: Control[] | null; star: boolean; hidden: boolean; gone: boolean; /** The room the person chose instead. */ place?: string; /** Their own name for it, and for its sockets and settings by code. */ called?: string; labels?: Record<string, string>; /** The name the service has for it, once `called` is shown instead. */ first?: string }
export interface Step { device: string; values: Record<string, Value> }
export interface Scene { name: string; steps: Step[] }
export interface Routine { name: string; routine: string; /** The person's own name for it. */ called?: string }
/** Which services have been connected. The keys themselves are only on the server. */
export interface Link { tuya: boolean; alexa: boolean; tplink?: boolean }
export type Maker = 'tuya' | 'tplink';
export const makerOf = (id: string): Maker => (/^tp-[kt]:/.test(id) ? 'tplink' : 'tuya');

export const savedDevices = collection<Device>('house-device');
export const savedScenes = collection<Scene>('house-scene');
/** Puts everything in one room under another name, hidden things included. */
export const renameRoom = (from: Pick<Device, 'room' | 'home'>, to: string) => { for (const d of devices()) if (d.room === from.room && d.home === from.home) patchDevice(d.device, { place: to }); };
export const routines = collection<Routine>('house-routine');
const links = collection<Link>('house-link');
export const link = (): Link => { links.all; return links.get('house-link')?.data ?? { tuya: false, alexa: false }; };
export const setLink = (p: Partial<Link>) => {
  const old = link(), next = { ...old, ...p };
  if (old.tuya !== next.tuya || old.alexa !== next.alexa || !!old.tplink !== !!next.tplink || !links.get('house-link')) put('house-link', 'house-link', next);
};

/** A pretend house to look round before connecting. Nothing in it is ever saved. */
export const demo = signal(false);

/** The service's names and rooms are kept as they came, because each refresh writes them again. Names given here go on top. */
const asNamed = (d: Device): Device => (d.place || d.called || d.labels ? {
  ...d, room: d.place || d.room, name: d.called || d.name, first: d.name,
  controls: d.labels && d.controls ? d.controls.map(c => (d.labels![c.code] ? { ...c, name: d.labels![c.code], first: labelOf(c) } : c)) : d.controls,
} : d);
export const devices = (): Device[] => (demo.value ? demoDevices.value : savedDevices.all.map(r => r.data)).filter(d => !d.gone).map(asNamed);
/** The devices of the services that are connected now. */
export const active = (): Device[] => devices().filter(d => demo.value || link()[makerOf(d.device)]);
export const roomNames = () => [...new Set(devices().map(d => d.room).filter(Boolean))].sort();
/** TP-Link knows no rooms, so a plug called “Bedroom fan” starts in the one bedroom there is. */
const guessRoom = (name: string) => { const kind = roomKind(name), fits = kind === 'other' ? [] : roomNames().filter(r => roomKind(r) === kind); return fits.length === 1 ? fits[0] : ''; };
export const deviceOf = (id: string) => devices().find(d => d.device === id);
export const recordId = (id: string) => `house:${id}`;
export const patchDevice = (id: string, p: Partial<Device>) => {
  if (demo.peek()) demoDevices.value = demoDevices.peek().map(d => (d.device === id ? { ...d, ...p } : d));
  else savedDevices.patch(recordId(id), p);
};
export interface SceneRow { id: string; data: Scene }
export const scenes = (): SceneRow[] => (demo.value ? demoScenes.value : [...savedScenes.all].sort((a, b) => a.createdAt - b.createdAt));
export const saveScene = (id: string | null, data: Scene) => {
  if (demo.peek()) demoScenes.value = id ? demoScenes.peek().map(s => (s.id === id ? { id, data } : s)) : [...demoScenes.peek(), { id: newId(), data }];
  else if (id) savedScenes.patch(id, data);
  else savedScenes.add(data);
};
export const removeScene = (id: string) => {
  if (demo.peek()) demoScenes.value = demoScenes.peek().filter(s => s.id !== id);
  else savedScenes.remove(id);
};

export type Found = Pick<Device, 'name' | 'room' | 'home' | 'category' | 'type'> & { id: string };
/** Takes in the list from Smart Life, writing only what changed. Stars and hiding are the person's own and stay. */
export const takeDevices = (found: readonly Found[], missed: readonly Maker[] = []) => {
  const seen = new Set(found.map(f => f.id));
  for (const f of found) {
    const old = savedDevices.get(recordId(f.id))?.data;
    const fresh = { name: f.name, room: f.room, home: f.home, category: f.category, type: f.type, gone: false };
    if (!old) put<Device>('house-device', recordId(f.id), { device: f.id, controls: null, star: false, hidden: false, ...fresh, ...(makerOf(f.id) === 'tplink' && { place: guessRoom(f.name) }) });
    else if (Object.entries(fresh).some(([k, v]) => old[k as keyof Device] !== v)) savedDevices.patch(recordId(f.id), fresh);
  }
  for (const r of savedDevices.all) if (!seen.has(r.data.device) && !r.data.gone && !missed.includes(makerOf(r.data.device)) && link()[makerOf(r.data.device)]) savedDevices.patch(r.id, { gone: true });
};
export const takeRoutines = (found: readonly { id: string; name: string }[]) => {
  const old = new Map(routines.all.map(r => [r.data.routine, r] as [string, Rec<Routine>]));
  for (const f of found) {
    if (old.get(f.id)?.data.name !== f.name) put<Routine>('house-routine', `routine:${f.id}`, { ...old.get(f.id)?.data, name: f.name, routine: f.id });
    old.delete(f.id);
  }
  purge(...[...old.values()].map(r => r.id));
};

/* ---------- What the settings mean ---------- */
export type Look = 'light' | 'plug' | 'cover' | 'climate' | 'sensor' | 'lock' | 'alarm' | 'garage' | 'other';
const LOOKS: Record<Exclude<Look, 'other'>, string> = {
  light: 'dj dd fwd xdd dc gyd tyndj tgq tgkg hxd', plug: 'cz pc kg wkcz tdq dlq', cover: 'cl clkg', climate: 'wk wkf kt ktkzq qn rs cs jsq kj fs fsd',
  sensor: 'wsdcg mcs pir hps sj ywbj rqbj cobj co2bj pm2.5 ldcg zd znhjq qxj dgnbj', lock: 'ms jtmspro jtmsbh bxx videolock photolock', alarm: 'mal wg2', garage: 'ckmkzq',
};
const byCategory = new Map(Object.entries(LOOKS).flatMap(([look, list]) => list.split(' ').map(c => [c, look as Look])));
export const lookOf = (d: Device): Look => byCategory.get(d.category) ?? (d.controls?.some(c => c.code === 'switch_led') ? 'light' : 'other');
/** A lock is never worked from here, and things that open or guard the house ask first. */
export const readOnly = (d: Device) => lookOf(d) === 'lock';
export const asksFirst = (d: Device) => lookOf(d) === 'garage' || lookOf(d) === 'alarm';

/** Smart Life often names a setting only in Chinese, so the common ones are put into English here. */
const ENGLISH: [RegExp, string][] = [
  [/^switch_led$|^switch$/, 'Power'], [/^switch_(?:led_)?(\d+)$/, 'Socket $1'], [/^switch_usb(\d+)$/, 'USB $1'],
  [/^countdown_?(\d+)$/, 'Timer $1'], [/^countdown_usb(\d+)$/, 'USB timer $1'], [/^countdown/, 'Timer'],
  [/^bright_value/, 'Brightness'], [/^temp_value/, 'Warm to cool'], [/^(work_)?mode$/, 'Mode'], [/^temp_set$/, 'Temperature wanted'], [/^percent_control$/, 'How far open'],
  [/^relay_status$/, 'After a power cut'], [/^light_mode$/, 'Indicator light'], [/^child_lock$/, 'Child lock'], [/^overcharge_switch$/, 'Overcharge protection'], [/^do_not_disturb$/, 'Do not disturb'],
  // A star projector's own codes, which are shortened Chinese.
  [/^SWKG$/, 'Ripples'], [/^SWHXKG$/, 'Ripples fade in and out'], [/^SWZS$/, 'Ripple speed'], [/^JGKG$/, 'Laser'], [/^JGHXKG$/, 'Laser fades in and out'], [/^JGLD$/, 'Laser brightness'],
  [/^BDYYFG$/, 'Music style'], [/^MKFKG$/, 'Microphone'], [/^MKFLMD$/, 'Microphone sensitivity'], [/^BGDLKG$/, 'White light'], [/^CGDLKG$/, 'Coloured light'],
];
const CHINESE = /\p{Script=Han}/u;
/** A name the person gave always wins. */
export const labelOf = (c: Control): string => {
  if (c.first) return c.name;
  if (!CHINESE.test(c.name) && c.name !== c.code) return c.name.trim();
  for (const [re, text] of ENGLISH) { const m = re.exec(c.code); if (m) return text.replace('$1', m[1] ?? ''); }
  return words(c.code);
};
const CHOICES: Record<string, Record<string, string>> = {
  relay_status: { off: 'Stay off', on: 'Turn on', memory: 'As it was', last: 'As it was' },
  light_mode: { relay: 'On with the socket', pos: 'On when the socket is off', none: 'Always off', on: 'Always on' },
};
export const choiceOf = (c: Control, v: string) => CHOICES[c.code]?.[v] ?? words(v);
/** Renaming something never switches this warning off, so the first name counts too. Turning this off could cut the connection that would be needed to turn it on again. */
export const keepsOnline = (d: Device, c: Control) => /\b(internet|router|wi-?fi|broadband|modem|hub|mesh|bridge)\b/i.test(`${c.first ?? ''} ${labelOf(c)} ${switchesOf(d).length > 1 ? '' : `${d.first ?? ''} ${d.name}`}`);

const writable = (d: Device) => (readOnly(d) ? [] : (d.controls ?? []).filter(c => c.write));
/** The on and off switches: one for most things, several for a multi-way switch or strip. */
export const switchesOf = (d: Device): Control[] => {
  const bools = writable(d).filter(c => c.type === 'bool');
  const main = bools.find(c => c.code === 'switch_led') ?? bools.find(c => /^(switch|power|switch_on|fan_switch|start)$/i.test(c.code));
  return main ? [main] : bools.filter(c => /^switch(_led)?_(usb)?\d+$/.test(c.code));
};
export const coverOf = (d: Device) => writable(d).find(c => c.type === 'enum' && /^control(_\d)?$/.test(c.code) && !!c.range?.includes('open') && c.range.includes('close')) ?? null;
/** The one number worth having on the front: brightness, warmth wanted, or how far open. */
export const levelOf = (d: Device): Control | null => {
  const numbers = writable(d).filter(c => c.type === 'value' && c.max! > c.min!);
  for (const re of [/^bright_value(_v2|_1)?$/, /^temp_set$/, /^percent_control$/, /^fan_speed(_percent)?$/]) { const c = numbers.find(x => re.test(x.code)); if (c) return c; }
  return null;
};
/** Only when the device itself reports a colour in the one format this knows: hue, saturation, brightness as 4 hex digits each. */
export const colourOf = (d: Device, v: Record<string, Value>): Control | null =>
  writable(d).find(c => c.type === 'string' && /^colour_data(_v2)?$/.test(c.code) && /^[\da-f]{12}$/i.test(String(v[c.code] ?? ''))) ?? null;
export const colourValue = (hue: number, sat = 1000, bright = 1000) => [hue, sat, bright].map(n => Math.round(n).toString(16).padStart(4, '0')).join('');
export const hueIn = (v: Value | undefined) => parseInt(String(v).slice(0, 4), 16) || 0;
export const isOn = (d: Device, v: Record<string, Value>) => switchesOf(d).some(c => v[c.code] === true);
export const allSwitches = (d: Device, on: boolean) => Object.fromEntries(switchesOf(d).map(c => [c.code, on])) as Record<string, Value>;

const unitOf = (u = '') => u.replace('℃', '°C').replace('℉', '°F').trim();
const real = (c: Control, n: number) => n / 10 ** (c.scale ?? 0);
/** Brightness is shown as a share of full, because its raw numbers mean nothing to anyone. */
export const say = (c: Control, v: Value | undefined): string => {
  if (v === undefined) return 'Unknown';
  if (typeof v === 'boolean') return v ? 'On' : 'Off';
  if (c.type === 'enum') return choiceOf(c, String(v));
  if (typeof v !== 'number') return String(v);
  if (/^(bright|temp_value)/.test(c.code)) return `${Math.max(1, Math.round((v / c.max!) * 100))}%`;
  const u = unitOf(c.unit);
  return `${+real(c, v).toFixed(c.scale ?? 0)}${/^[a-z]/i.test(u) ? ' ' : ''}${u}`;
};
export const words = (s: string) => { const t = s.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim().toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };

const READINGS: [RegExp, string, ((v: Value) => string)?][] = [
  [/^doorcontact_state$/, 'Contact', v => (v ? 'Open' : 'Closed')],
  [/^(watersensor_state)$/, 'Water', v => (v === 'alarm' || v === '1' || v === true ? 'Water found' : 'Dry')],
  [/^(smoke_sensor_state|smoke_sensor_status)$/, 'Smoke', v => (v === 'alarm' || v === '1' || v === true ? 'Smoke found' : 'Clear')],
  [/^(pir|presence_state)$/, 'Movement', v => (v === 'pir' || v === 'presence' || v === true ? 'Movement' : 'Quiet')],
  [/^(temp_current|va_temperature)$/, 'Temperature'],
  [/^(humidity_value|va_humidity|humidity_current)$/, 'Humidity'],
  [/^cur_power$/, 'Using'],
  [/^(battery_percentage|va_battery)$/, 'Battery'],
  [/^battery_state$/, 'Battery'],
];
export const readingsOf = (d: Device, v: Record<string, Value>) =>
  READINGS.flatMap(([re, label, tell]) => {
    const c = d.controls?.find(x => re.test(x.code));
    return c && v[c.code] !== undefined ? [{ code: c.code, label, text: tell ? tell(v[c.code]) : say(c, v[c.code]) }] : [];
  });
export const warns = (text: string) => text === 'Water found' || text === 'Smoke found';

/** Settings that only make sense inside the Smart Life app. */
const NOISE = /countdown|do_not_disturb|control_data|scene_data|music_data|_time$|inching|test_bit|_coe$|factory|rhythm|wakeup|fault|debug|calibrat/i;
/** Everything else the device lets you change, useful things first. */
export const settingsOf = (d: Device) => {
  const front = new Set([...switchesOf(d), coverOf(d), levelOf(d)].map(c => c?.code));
  const rest = writable(d).filter(c => c.type !== 'string' && !front.has(c.code) && (c.type !== 'value' || c.max! > c.min!) && (c.type !== 'enum' || c.range!.length > 1));
  return { usual: rest.filter(c => !NOISE.test(c.code)), more: rest.filter(c => NOISE.test(c.code)) };
};
export interface Live { online: boolean; values: Record<string, Value> }
export const statusOf = (d: Device, s: Live | undefined): string => {
  if (!s) return 'Checking';
  if (!s.online) return 'Offline';
  const sw = switchesOf(d), on = sw.filter(c => s.values[c.code] === true).length, level = levelOf(d), cover = coverOf(d);
  const facts = readingsOf(d, s.values).slice(0, 2).map(r => (r.label === 'Battery' ? `Battery ${r.text}` : r.text));
  if (cover) return [level && s.values[level.code] !== undefined ? `${say(level, s.values[level.code])} open` : words(String(s.values[cover.code] ?? 'Ready')), ...facts].join(', ');
  if (!sw.length) return facts.join(', ') || (readOnly(d) ? 'Use the Smart Life app' : 'Online');
  const first = sw.length > 1 ? (on ? `${on} of ${sw.length} on` : 'All off') : on ? 'On' : 'Off';
  return [first, ...(on && level && s.values[level.code] !== undefined ? [say(level, s.values[level.code])] : []), ...facts].join(', ');
};
/** A plug named after the lamp in it counts as a light. */
const LAMP = /\b(lamps?|lights?|lantern)\b/i;
export const isLight = (d: Device) => (lookOf(d) === 'light' && switchesOf(d).length > 0) || (lookOf(d) === 'plug' && switchesOf(d).length === 1 && LAMP.test(d.name) && !keepsOnline(d, switchesOf(d)[0]));
/** What a scene can change: each socket of an extension lead by itself, and never the one the internet is on. */
export interface Target { key: string; name: string; d: Device; switches: Control[]; cover: Control | null; level: Control | null }
export const targetsIn = (d: Device): Target[] => {
  if (d.hidden || asksFirst(d)) return [];
  const all = switchesOf(d), cover = coverOf(d), switches = all.filter(c => !keepsOnline(d, c));
  if (cover) return [{ key: d.device, name: d.name, d, switches: [], cover, level: null }];
  if (all.length > 1) return switches.map(c => ({ key: `${d.device} ${c.code}`, name: `${d.name}: ${labelOf(c)}`, d, switches: [c], cover: null, level: null }));
  return switches.length ? [{ key: d.device, name: d.name, d, switches, cover: null, level: levelOf(d) }] : [];
};
/** Rooms in order, things with no room last, starred things first. */
export const byRoom = (list: readonly Device[]) => {
  const rooms = new Map<string, Device[]>();
  for (const d of list) { const r = [d.home, d.room || 'No room'].filter(Boolean).join(', '); rooms.set(r, [...(rooms.get(r) ?? []), d]); }
  return [...rooms].map(([name, l]) => ({ name, list: l.sort((a, b) => +b.star - +a.star || a.name.localeCompare(b.name)) }))
    .sort((a, b) => +!a.list[0].room - +!b.list[0].room || a.name.localeCompare(b.name));
};

/* ---------- What the picture of a room shows ---------- */
const ROOMS: [RegExp, RoomKind][] = [
  [/kitchen|dining|utility|laundry/i, 'kitchen'], [/bath|shower|toilet|\bwc\b|en.?suite|cloakroom/i, 'bathroom'], [/bed|nursery|guest/i, 'bedroom'], [/office|study|desk|work/i, 'office'],
  [/hall|landing|stairs|entrance|porch/i, 'hall'], [/garden|outside|outdoor|patio|drive|yard|garage|shed|balcony/i, 'outside'], [/living|lounge|sitting|family|tv|snug|den\b/i, 'living'],
];
export const roomKind = (name: string): RoomKind => ROOMS.find(([re]) => re.test(name))?.[1] ?? 'other';
/** The colour a lamp is giving off, as red, green and blue. Warm amber unless it says otherwise. */
export const glowOf = (d: Device, v: Record<string, Value>): Glow => {
  const level = levelOf(d), colour = colourOf(d, v), warm = [255, 150, 74], cool = [196, 216, 255];
  const on = isOn(d, v);
  if (colour && v.work_mode === 'colour') {
    const raw = String(v[colour.code]), h = hueIn(raw), sat = Math.min(1, parseInt(raw.slice(4, 8), 16) / 1000), bright = Math.min(1, parseInt(raw.slice(8, 12), 16) / 1000);
    return { on, bright, colour: [5, 3, 1].map(n => { const k = (n + h / 60) % 6; return Math.round(255 * (1 - sat * 0.92 * Math.max(0, Math.min(k, 4 - k, 1)))); }) as Glow['colour'] };
  }
  const c = d.controls?.find(x => /^temp_value/.test(x.code)), t = c && typeof v[c.code] === 'number' ? ((v[c.code] as number) / c.max!) ** 1.7 : 0.05;
  const now = level && /^bright/.test(level.code) ? v[level.code] : undefined;
  return { on, bright: typeof now === 'number' ? now / level!.max! : 0.8, colour: warm.map((w, i) => Math.round(w + (cool[i] - w) * t)) as Glow['colour'] };
};
export type Slot = 'main' | 'lamp' | 'aurora';
/** Which light in the picture stands for which real one. */
export const slotsIn = (list: readonly Device[]): Map<string, Slot> => {
  const out = new Map<string, Slot>();
  for (const d of list.filter(isLight)) {
    const said: Slot | null = /aurora|galaxy|star|projector|strip|led/i.test(d.name) || d.category === 'dd' ? 'aurora' : /lamp|bedside|table|floor|desk|reading/i.test(d.name) ? 'lamp' : null;
    out.set(d.device, said ?? ([...out.values()].includes('main') ? 'lamp' : 'main'));
  }
  return out;
};
export const litIn = (list: readonly Device[], states: ReadonlyMap<string, Live>): Lit => {
  const lit: Lit = { leds: {} }, slots = slotsIn(list);
  for (const d of list) {
    const s = states.get(d.device);
    if (!s?.online) continue;
    const slot = slots.get(d.device), cover = coverOf(d);
    if (slot) { const g = glowOf(d, s.values); if (slot === 'aurora' && !(colourOf(d, s.values) && s.values.work_mode === 'colour')) g.colour = [80, 225, 190]; if (g.on && (!lit[slot]?.on || g.bright > lit[slot]!.bright)) lit[slot] = g; continue; }
    if (cover) { const level = levelOf(d), open = level ? s.values[level.code] : undefined; if (typeof open === 'number' ? open < 20 : s.values[cover.code] === 'close') lit.curtain = true; continue; }
    const sw = switchesOf(d);
    for (const c of sw) {
      if (s.values[c.code] !== true) continue;
      const name = sw.length > 1 ? labelOf(c) : `${d.name} ${d.type}`;
      if (/blanket/i.test(name)) lit.blanket = true;
      else if (/radiator|heat|fire/i.test(name) || lookOf(d) === 'climate') lit.heat = true;
      else if (keepsOnline(d, c)) lit.leds!.router = true;
      else if (/\b(xbox|playstation|ps\s?\d|nintendo|switch console|console)\b/i.test(name)) lit.console = true;
      else if (/\b(tv|telly|television|monitor)\b/i.test(name)) lit.tv = true;
      else if (/laptop|computer|\bpc\b|\bmac/i.test(name)) lit.laptop = true;
      else if (/\b(i?phone|mobile|tablet|ipad|charger)\b/i.test(name)) lit.phone = true;
      else if (/kettle|coffee/i.test(name)) lit.kettle = true;
      else if (LAMP.test(name)) lit.lamp ??= { on: true, bright: 0.8, colour: [255, 153, 81] };
      else lit.leds![/alexa|echo|google|homepod/i.test(name) ? 'echo' : /speaker|sound|hi-?fi|music/i.test(name) ? 'speaker' : 'plug'] = true;
    }
  }
  return lit;
};
