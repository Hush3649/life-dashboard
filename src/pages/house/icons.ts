import { asksFirst, lookOf, type Device } from './data';

export const HOUSE = 'house-plug';
const bulb = 'lightbulb';
const plug = 'plug';
const cover = 'blinds';
const climate = 'thermometer';
const sensor = 'radar';
const lock = 'lock';
const other = 'power';
const all = { light: bulb, plug, cover, climate, sensor, lock, alarm: lock, garage: HOUSE, other };
export const iconOf = (d: Device) => (asksFirst(d) && lookOf(d) === 'garage' ? HOUSE : all[lookOf(d)]);
