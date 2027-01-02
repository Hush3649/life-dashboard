/** Lets the night follow the real weather, when Settings ask for it. */
import { useEffect } from 'preact/hooks';
import { now } from '../core/dates';
import { outside, type NightId } from '../core/nights';
import { current, describe, useForecast, type Sort } from './data';

const FITS: Record<Sort, NightId> = { clear: 'stars', part: 'stars', cloud: 'still', fog: 'fog', drizzle: 'rain', rain: 'rain', sleet: 'snow', snow: 'snow', storm: 'storm' };
/** Dry and blowing, in miles an hour. */
const WINDY = 25;
export const nightFor = (sort: Sort, wind: number): NightId => (wind >= WINDY && ['clear', 'part', 'cloud'].includes(sort) ? 'autumn' : FITS[sort]);

export const Outside = () => {
  const { forecast } = useForecast(), is = forecast && current(forecast, now.value);
  const fits = forecast && is ? nightFor(describe(is.code, is.day).sort, forecast.wind) : null;
  useEffect(() => { if (fits) outside.value = fits; }, [fits]);
  return null;
};
