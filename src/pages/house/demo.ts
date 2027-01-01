/** A pretend house, held in memory only, for looking round before anything is connected. */
import { signal } from '@preact/signals';
import type { Control, Device, Live, SceneRow, Value } from './data';

const sw = (code = 'switch', name = 'Switch'): Control => ({ code, name, type: 'bool', write: true });
const num = (code: string, name: string, min: number, max: number, unit = '', scale = 0, write = true): Control => ({ code, name, type: 'value', write, min, max, step: 1, scale, unit });
const pick = (code: string, name: string, range: string[], write = true): Control => ({ code, name, type: 'enum', write, range });
const lamp = [sw('switch_led'), num('bright_value_v2', 'Brightness', 10, 1000), num('temp_value_v2', 'Warm to cool', 0, 1000), pick('work_mode', 'Mode', ['white', 'colour', 'scene']), { code: 'colour_data_v2', name: 'Colour', type: 'string', write: true } as Control, num('countdown_1', 'Countdown', 0, 86400, 's')];
const lit = (on: boolean, b = 600): Record<string, Value> => ({ switch_led: on, bright_value_v2: b, temp_value_v2: 300, work_mode: 'white', colour_data_v2: '001e03e803e8' });

const made: [string, string, string, string, Control[], Record<string, Value>, boolean?][] = [
  ['a', 'Corner lamp', 'Living room', 'dj', lamp, lit(true, 450), true],
  ['b', 'Ceiling light', 'Living room', 'dj', lamp, lit(false)],
  ['c', 'TV plug', 'Living room', 'cz', [sw('switch_1'), num('cur_power', 'Power', 0, 50000, 'W', 1, false)], { switch_1: true, cur_power: 843 }],
  ['d', 'Curtains', 'Living room', 'cl', [pick('control', 'Control', ['open', 'stop', 'close']), num('percent_control', 'Open', 0, 100, '%')], { control: 'close', percent_control: 0 }],
  ['e', 'Bedside lamp', 'Bedroom', 'dj', lamp, lit(false, 200), true],
  ['f', 'Heater', 'Bedroom', 'qn', [sw(), num('temp_set', 'Temperature wanted', 5, 35, '℃'), num('temp_current', 'Temperature', 0, 50, '℃', 0, false), pick('mode', 'Mode', ['low', 'high', 'auto'])], { switch: false, temp_set: 20, temp_current: 17, mode: 'auto' }],
  ['g', 'Room sensor', 'Bedroom', 'wsdcg', [num('va_temperature', 'Temperature', -200, 600, '℃', 1, false), num('va_humidity', 'Humidity', 0, 100, '%', 0, false), num('battery_percentage', 'Battery', 0, 100, '%', 0, false)], { va_temperature: 176, va_humidity: 52, battery_percentage: 81 }],
  ['k', 'Kitchen light', 'Kitchen', 'dj', lamp, lit(true, 800)],
  ['h', 'Extension lead', 'Kitchen', 'pc', [sw('switch_1', 'Toaster'), sw('switch_2', 'Internet'), sw('switch_usb1', 'USB')], { switch_1: false, switch_2: true, switch_usb1: false }],
  ['i', 'Back door', 'Kitchen', 'mcs', [{ code: 'doorcontact_state', name: 'Door', type: 'bool', write: false }], { doorcontact_state: false }],
  ['j', 'Porch light', 'Outside', 'dj', lamp, lit(true, 700)],
  ['l', 'Shed light', 'Outside', 'dj', lamp, {}],
];
export const demoDevices = signal<Device[]>(made.map(([id, name, room, category, controls, , star]) => ({ device: `demo-${id}`, name, room, home: '', category, type: '', controls, star: !!star, hidden: false, gone: false })));
export const demoLive = (): Map<string, Live> => new Map(made.map(([id, , , , , values]) => [`demo-${id}`, { online: Object.keys(values).length > 0, values }]));
export const demoScenes = signal<SceneRow[]>([
  { id: 'demo-film', data: { name: 'Film night', steps: [{ device: 'demo-a', values: { switch_led: true, bright_value_v2: 120 } }, { device: 'demo-b', values: { switch_led: false } }, { device: 'demo-d', values: { control: 'close' } }] } },
  { id: 'demo-bed', data: { name: 'Bedtime', steps: [{ device: 'demo-a', values: { switch_led: false } }, { device: 'demo-b', values: { switch_led: false } }, { device: 'demo-c', values: { switch_1: false } }, { device: 'demo-e', values: { switch_led: true, bright_value_v2: 200 } }] } },
]);
