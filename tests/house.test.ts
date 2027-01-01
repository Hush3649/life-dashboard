import { describe, expect, it } from 'vitest';
import { answer, controlsIn, regionOf, type Keys } from '../supabase/functions/smart-home/house';
import { asksFirst, colourOf, colourValue, hueIn, keepsOnline, labelOf, levelOf, readOnly, say, settingsOf, statusOf, switchesOf, targetsIn, type Control, type Device, litIn, roomKind, type Live } from '../src/pages/house/data';
import { H, light, W, weather } from '../src/pages/house/scene';

const KEY = 'sk-EUabcdef123456';
const store = (start: Record<string, string> = {}): Keys & { kept: Record<string, string> } => ({ kept: start, get: async w => start[w] ?? null, set: async (w, v) => { if (v === null) delete start[w]; else start[w] = v; } });
type Reply = [number, unknown];
const ok = (result: unknown): Reply => [200, { success: true, result }];
const fake = (routes: Record<string, Reply | (() => Reply)>) => {
  const calls: { url: string; body: any; auth: string }[] = [];
  const f = (async (url: string, init: any) => {
    calls.push({ url, body: init.body && JSON.parse(init.body), auth: init.headers.authorization });
    const hit = Object.entries(routes).find(([k]) => url.endsWith(k))?.[1] ?? [200, { success: false, code: 1108, msg: 'uri path invalid' }];
    const [status, body] = typeof hit === 'function' ? hit() : hit;
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { f, calls };
};

describe('the link to Smart Life', () => {
  it('only ever calls the address that matches the key', () => {
    expect(regionOf(KEY)).toBe('https://openapi.tuyaeu.com');
    expect(regionOf('sk-WEabcdef123456')).toBe('https://openapi-weaz.tuyaeu.com');
    for (const k of ['', 'hello', 'sk-ZZabcdef123456', 'sk-EU@evil.com/abc']) expect(regionOf(k)).toBeNull();
  });
  it('keeps a key only once it has worked', async () => {
    const keys = store();
    const no = fake({ '/homes/all': [200, { success: false, code: 1010, msg: 'token invalid' }] });
    await expect(answer({ do: 'connect', service: 'tuya', key: KEY }, keys, no.f)).rejects.toMatchObject({ why: 'key' });
    expect(keys.kept).toEqual({});
    const yes = fake({ '/homes/all': ok({ homes: [] }) });
    await answer({ do: 'connect', service: 'tuya', key: ` ${KEY} ` }, keys, yes.f);
    expect(keys.kept).toEqual({ tuya: KEY });
    expect(yes.calls[0]).toMatchObject({ url: 'https://openapi.tuyaeu.com/v1.0/end-user/homes/all', auth: `Bearer ${KEY}` });
  });
  it('puts devices in their rooms', async () => {
    const t = fake({ '/homes/all': ok({ homes: [{ home_id: '1', name: 'Flat' }] }), '/homes/1/rooms': ok({ rooms: [{ room_id: '9', name: 'Kitchen' }] }), '/homes/1/devices': ok({ devices: [{ device_id: 'd1', name: 'Lamp', category: 'dj', category_name: 'Light', online: true, room_id: '9' }, { device_id: 'd2', name: 'Plug', category: 'cz', online: false }] }) });
    expect(await answer({ do: 'devices' }, store({ tuya: KEY }), t.f)).toEqual({ devices: [
      { id: 'd1', name: 'Lamp', category: 'dj', type: 'Light', online: true, room: 'Kitchen', home: '' }, { id: 'd2', name: 'Plug', category: 'cz', type: '', online: false, room: '', home: '' }] });
  });
  it('one broken device does not spoil the rest, and a limit stops the asking', async () => {
    const t = fake({ '/a/detail': ok({ online: true, properties: { switch_led: true, big: 'x'.repeat(99), odd: {} } }), '/b/detail': [200, { success: false, code: 40000901 }], '/a/model': ok({ model: JSON.stringify({ services: [{ properties: [{ code: 'switch_led', name: 'Switch', accessMode: 'rw', typeSpec: { type: 'bool' } }] }] }) }) });
    expect(await answer({ do: 'read', ids: ['a', 'b'], learn: ['a'] }, store({ tuya: KEY }), t.f)).toEqual({ states: [
      { id: 'a', online: true, values: { switch_led: true }, controls: [{ code: 'switch_led', name: 'Switch', type: 'bool', write: true }] }, { id: 'b', error: 'gone' }] });
    const busy = fake({ '/detail': [429, {}] });
    await expect(answer({ do: 'read', ids: Array.from({ length: 30 }, (_, i) => `d${i}`) }, store({ tuya: KEY }), busy.f)).rejects.toMatchObject({ why: 'busy' });
    expect(busy.calls.length).toBeLessThanOrEqual(4);
  });
  it('sends settings the way the service wants them, and refuses nonsense', async () => {
    const t = fake({ '/issue': ok({}) }), keys = store({ tuya: KEY });
    await answer({ do: 'set', id: 'a', values: { switch_led: true, bright_value: 500 } }, keys, t.f);
    expect(t.calls[0]).toMatchObject({ url: 'https://openapi.tuyaeu.com/v1.0/end-user/devices/a/shadow/properties/issue', body: { properties: '{"switch_led":true,"bright_value":500}' } });
    for (const b of [null, {}, { do: 'set', id: '../x', values: { a: 1 } }, { do: 'set', id: 'a', values: {} }, { do: 'set', id: 'a', values: { a: {} } }, { do: 'read', ids: 'a' }]) await expect(answer(b, keys, t.f)).rejects.toMatchObject({ why: 'no' });
    expect(t.calls.length).toBe(1);
    await expect(answer({ do: 'devices' }, store(), t.f)).rejects.toMatchObject({ why: 'not-connected' });
  });
  it('lists and runs Alexa routines, and knows when the month is used up', async () => {
    const keys = store({ alexa: 'tok' });
    const t = fake({ '/devices': [200, { success: true, data: [{ id: 'r1', name: 'Goodnight', capability: 'routines' }, { id: 's', name: 'Echo', capability: 'speakers' }] }], '/trigger': [200, { success: true, data: 'OK' }] });
    expect(await answer({ do: 'routines' }, keys, t.f)).toEqual({ routines: [{ id: 'r1', name: 'Goodnight' }] });
    await answer({ do: 'routine', id: 'r1' }, keys, t.f);
    expect(t.calls[1]).toMatchObject({ url: 'https://api-v3.voicemonkey.io/trigger', body: { device: 'r1' }, auth: 'Bearer tok' });
    const over = fake({ '/trigger': [429, { success: false, error: { code: 'MONTHLY_QUOTA_EXCEEDED' } }] });
    await expect(answer({ do: 'routine', id: 'r1' }, keys, over.f)).rejects.toMatchObject({ why: 'busy', message: expect.stringContaining('month') });
  });
  it('reads a device description, leaving out what nobody could use', () => {
    expect(controlsIn('not json')).toEqual([]);
    expect(controlsIn({ services: [{ properties: [{ code: 't', accessMode: 'ro', typeSpec: { type: 'value', min: -200, max: 600, scale: 1, unit: '℃', step: 1 } }, { code: 'r', typeSpec: { type: 'raw' } }] }] }))
      .toEqual([{ code: 't', name: 't', type: 'value', write: false, min: -200, max: 600, step: 1, scale: 1, unit: '℃' }]);
  });
});

describe('what devices mean', () => {
  const b = (code: string, write = true): Control => ({ code, name: code, type: 'bool', write });
  const n = (code: string, min: number, max: number, unit = '', scale = 0, write = true): Control => ({ code, name: code, type: 'value', min, max, unit, scale, step: 1, write });
  const dev = (category: string, ...controls: Control[]): Device => ({ device: 'x', name: 'X', room: '', home: '', category, type: '', controls, star: false, hidden: false, gone: false });
  it('finds the switch and the slider', () => {
    const lamp = dev('dj', b('switch_led'), b('do_not_disturb'), n('bright_value_v2', 10, 1000), n('countdown_1', 0, 86400));
    expect(switchesOf(lamp).map(c => c.code)).toEqual(['switch_led']);
    expect(levelOf(lamp)?.code).toBe('bright_value_v2');
    expect(settingsOf(lamp)).toMatchObject({ usual: [], more: [{ code: 'do_not_disturb' }, { code: 'countdown_1' }] });
    expect(statusOf(lamp, { online: true, values: { switch_led: true, bright_value_v2: 450 } })).toBe('On, 45%');
    expect(statusOf(lamp, { online: false, values: {} })).toBe('Offline');
    expect(statusOf(lamp, undefined)).toBe('Checking');
  });
  it('counts the sockets on a strip and reads sensors', () => {
    const strip = dev('pc', b('switch_1'), b('switch_2'), b('switch_usb1'), b('switch_backlight_x'));
    expect(switchesOf(strip).length).toBe(3);
    expect(statusOf(strip, { online: true, values: { switch_1: true, switch_2: false } })).toBe('1 of 3 on');
    const room = dev('wsdcg', n('va_temperature', -200, 600, '℃', 1, false), n('va_humidity', 0, 100, '%', 0, false));
    expect(statusOf(room, { online: true, values: { va_temperature: 176, va_humidity: 52 } })).toBe('17.6°C, 52%');
    expect(say(n('cur_power', 0, 50000, 'W', 1), 843)).toBe('84.3 W');
  });
  it('never works a lock, and asks before a garage or an alarm', () => {
    const lock = dev('ms', b('switch'));
    expect(readOnly(lock)).toBe(true);
    expect(switchesOf(lock)).toEqual([]);
    expect(targetsIn(lock)).toEqual([]);
    for (const c of ['ckmkzq', 'mal']) { const d = dev(c, b('switch_1')); expect(asksFirst(d)).toBe(true); expect(targetsIn(d)).toEqual([]); }
  });
  it('puts Chinese names into English and keeps names people gave', () => {
    const c = (code: string, name: string): Control => ({ code, name, type: 'bool', write: true });
    expect([c('switch_led', '开关'), c('switch_2', 'Tv'), c('switch_1', '开关1'), c('switch_usb1', 'Alexa Bedroom '), c('SWKG', '水纹开关'), c('BRAND_NEW', '新'), c('countdown_usb1', 'USB倒计时')].map(labelOf))
      .toEqual(['Power', 'Tv', 'Socket 1', 'Alexa Bedroom', 'Ripples', 'Brand new', 'USB timer 1']);
  });
  it('treats each socket on a lead by itself and keeps the internet out of scenes', () => {
    const lead = dev('cz', { ...b('switch_1'), name: 'Xbox' }, { ...b('switch_2'), name: 'Internet' }, { ...b('switch_usb1'), name: 'Alexa' });
    expect(targetsIn(lead).map(t => t.name)).toEqual(['X: Xbox', 'X: Alexa']);
    expect(switchesOf(lead).map(c => keepsOnline(lead, c))).toEqual([false, true, false]);
    expect(keepsOnline({ ...dev('cz', b('switch_1')), name: 'Router plug' }, b('switch_1'))).toBe(true);
    expect(targetsIn({ ...dev('cz', b('switch_1')), name: 'Router plug' })).toEqual([]);
  });
  it('offers colour only in the format the device already speaks', () => {
    const c: Control = { code: 'colour_data_v2', name: 'Colour', type: 'string', write: true };
    expect(colourOf(dev('dj', c), { colour_data_v2: '001e03e803e8' })?.code).toBe('colour_data_v2');
    expect(colourOf(dev('dj', c), { colour_data_v2: '{"h":1}' })).toBeNull();
    expect(colourValue(225)).toBe('00e103e803e8');
    expect(hueIn(colourValue(225))).toBe(225);
  });
});

describe('the picture of a room', () => {
  const sw = (code: string, name: string) => ({ code, name, type: 'bool' as const, write: true });
  const thing = (device: string, name: string, category: string, controls: Device['controls']): Device => ({ device, name, room: 'x', home: '', category, type: '', controls, star: false, hidden: false, gone: false });
  const lamp = [sw('switch_led', 'Switch'), { code: 'bright_value_v2', name: 'Brightness', type: 'value' as const, write: true, min: 10, max: 1000 }, { code: 'colour_data_v2', name: 'Colour', type: 'string' as const, write: true }];
  it('picks the room from its name', () => {
    expect(['Kitchen', 'Living Room', 'Lounge', 'Master Bedroom', 'Bathroom', 'Outside', 'Hallway', 'Attic'].map(roomKind)).toEqual(['kitchen', 'living', 'living', 'bedroom', 'bathroom', 'outside', 'hall', 'other']);
  });
  it('shows only what is really on', () => {
    const list = [thing('a', 'Main light', 'dj', lamp), thing('b', 'Floor lamp', 'dj', lamp), thing('c', 'Star projector', 'dd', lamp), thing('d', 'Lead', 'pc', [sw('switch_1', 'Tv'), sw('switch_2', 'Internet'), sw('switch_3', 'Xbox')]), thing('e', 'Radiator', 'cz', [sw('switch_1', 'Switch')])];
    const at = (online: boolean) => new Map<string, Live>([
      ['a', { online, values: { switch_led: true, bright_value_v2: 500 } }], ['b', { online, values: { switch_led: true, work_mode: 'colour', colour_data_v2: '000003e803e8' } }], ['c', { online, values: { switch_led: false } }],
      ['d', { online, values: { switch_1: false, switch_2: true, switch_3: false } }], ['e', { online, values: { switch_1: true } }]]);
    const lit = litIn(list, at(true));
    expect(lit.main).toMatchObject({ on: true, bright: 0.5 });
    expect(lit.lamp!.colour[0]).toBeGreaterThan(200);
    expect(lit.lamp!.colour[2]).toBeLessThan(40);
    expect([lit.aurora, lit.tv, lit.heat, lit.leds]).toEqual([undefined, undefined, true, { router: true }]);
    expect(litIn(list, at(false))).toEqual({ leds: {} });
  });
  it('is brighter with the light on, and rain only touches the window', () => {
    const sum = (a: Uint8ClampedArray) => a.reduce((x, y) => x + y, 0);
    for (const kind of ['living', 'kitchen', 'bedroom', 'bathroom', 'office', 'hall', 'outside', 'other'] as const) {
      const off = light(kind, 'rain', {}, 0), on = light(kind, 'rain', { main: { on: true, bright: 1, colour: [255, 150, 72] } }, 0);
      expect(off.length).toBe(W * H * 4);
      expect(sum(on)).toBeGreaterThan(sum(off));
      const wet = off.slice(), r = weather(kind, 'rain', off, wet, 5);
      if (r) expect(wet.some((v, i) => v !== off[i] && ((i >> 2) % W < r[0] || (i >> 2) % W >= r[0] + r[2] || Math.floor((i >> 2) / W) < r[1] || Math.floor((i >> 2) / W) >= r[1] + r[3]))).toBe(false);
    }
  });
});
