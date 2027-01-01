/** The labels on the home banner: what each place stands for and how it is doing. */
import { getPage } from '../../core/registry';
import { datesBetween } from '../../core/feed';
import { daysBetween, now, today } from '../../core/dates';
import { upcoming } from '../countdowns/data';
import { allJobs } from '../maintenance/data';
import { pulsesOf, sortedAreas } from '../areas/data';
import { levelFor, totalXp } from '../goals/data';

export interface Place { name: string; status: string; page: string; focus?: string; /** Something is waiting there, so its light is on. */ lit?: boolean; light?: 'home' | 'money' | 'fit' }
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export const places = (): (Place | null)[] => {
  const t = today.value;
  const jobs = allJobs(t).filter(j => j.left <= 0).length;
  const open = (page: string) => datesBetween(t, t).filter(i => i.page.id === page && !i.done);
  const money = getPage('finance') ?? getPage('subscriptions');
  const bills = money ? [...open('finance'), ...open('subscriptions')].filter(i => i.mustDo).length : 0;
  const fit = open('fitness')[0];
  const area = sortedAreas()[0];
  const score = area && pulsesOf(area.id).at(-1)?.data.score;
  const next = upcoming(now.value)[0];
  const days = next ? daysBetween(t, next.s.day) : 0;
  return [
    { name: 'Home', status: jobs ? `${plural(jobs, 'job')} due` : 'all done', page: 'maintenance', lit: jobs > 0, light: 'home' },
    money ? { name: 'Finance', status: bills ? `${bills} due today` : 'nothing due', page: money.id, lit: bills > 0, light: 'money' } : null,
    { name: 'Fitness', status: fit ? fit.time ?? 'session today' : 'nothing planned', page: 'fitness', lit: !!fit, light: 'fit' },
    area ? { name: area.data.name, status: score ? `${score} of 5` : 'not rated yet', page: 'areas', focus: area.id } : { name: 'Life areas', status: 'add one', page: 'areas' },
    next ? { name: next.r.data.title, status: days ? plural(days, 'day') : 'today', page: 'countdowns', focus: next.r.id } : { name: 'Countdowns', status: 'add one', page: 'countdowns' },
    { name: 'Goals', status: `level ${levelFor(totalXp()).level}`, page: 'goals' },
  ];
};
