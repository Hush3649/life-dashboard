import { now } from '../../core/dates';
import { deg } from '../../weather';
import { current, describe, useForecast } from '../../weather/data';

/** The weather in a few words, for the line with the greeting. Says nothing until there is a forecast. */
export const WeatherNow = () => {
  const { forecast } = useForecast(), is = forecast && current(forecast, now.value);
  return is ? <span class="hello-sky">{deg(is.temp)}, {describe(is.code, is.day).text.toLowerCase()}</span> : null;
};
