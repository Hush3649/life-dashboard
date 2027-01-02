/** What Fitness knows when a question is typed into search. */
import { ended, lastDays, spanText, within, type Ask, type Reply } from '../../core/ask';
import { fmtFull, fmtShort } from '../../core/dates';
import { go } from '../../core/nav';
import { fmtMins, fmtNum, fmtPace, pace, sleeps, SPORTS, steps, weights, workouts, type Sport } from './data';

const WORDS: Partial<Record<Sport, string[]>> = { run: ['run', 'ran', 'running'], walk: ['walk'], cycle: ['cycl', 'bike'], swim: ['swim', 'swam'], strength: ['strength', 'gym', 'lift', 'weights'] };
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
export const fitnessAnswers = (q: Ask): Reply[] => {
  const out: Reply[] = [], t = q.today, span = ended(q.span ?? lastDays(t, 30), t), open = () => go('fitness');
  const sport = (Object.keys(WORDS) as Sport[]).find(s => q.has(...WORDS[s]!));
  // "Run a half marathon" is a goal, not a question, so there have to be few other words.
  const other = q.without(...Object.values(WORDS).flat(), 'workout', 'exercis', 'train', 'sleep', 'slept', 'step', 'weigh', 'average', 'km', 'hour', 'kilomet', 'mile', 'night', 'fast', 'pace', 'best', 'longest', 'far');
  if (other.length) return [];
  if (sport || q.has('workout', 'exercis', 'train')) {
    const list = workouts.all.map(w => w.data).filter(w => within(w.day, span) && (!sport || w.sport === sport));
    const km = list.reduce((n, w) => n + (w.km ?? 0), 0), mins = list.reduce((n, w) => n + (w.minutes ?? 0), 0), noun = sport ? SPORTS[sport].toLowerCase() : 'workout';
    if (list.length) out.push({ key: 'sport', title: `${km && sport ? `${fmtNum(km, 1)} km, ` : ''}${list.length} ${noun}${list.length === 1 ? '' : 's'} ${span.label}`.replace('strengths', 'strength sessions').replace('swims', 'swims'), why: `${mins ? `${fmtMins(mins)} in all, ` : ''}${spanText(span)}`, run: open });
    else if (workouts.all.length) out.push({ key: 'sport', title: `No ${noun}s ${span.label}`, why: spanText(span), run: open });
    const timed = list.filter(w => pace(w));
    if (sport === 'run' && timed.length) { const b = timed.reduce((a, w) => (pace(w)! < pace(a)! ? w : a)), far = list.reduce((a, w) => ((w.km ?? 0) > (a.km ?? 0) ? w : a)); out.push({ key: 'pace', title: `Fastest ${fmtPace(pace(b)!)}, longest ${fmtNum(far.km ?? 0, 1)} km`, why: `On ${fmtShort(b.day)} and ${fmtShort(far.day)}`, run: open }); }
  }
  if (q.has('sleep', 'slept')) {
    const l = sleeps.all.filter(s => within(s.data.day, span) && s.data.minutes).map(s => s.data.minutes!);
    if (l.length) out.push({ key: 'sleep', title: l.length === 1 ? `${fmtMins(l[0])} of sleep` : `${fmtMins(mean(l))} a night ${span.label}`, why: l.length === 1 ? spanText(span) : `Average of ${l.length} nights. Shortest ${fmtMins(Math.min(...l))}, longest ${fmtMins(Math.max(...l))}`, run: open });
  }
  if (q.has('step')) {
    const l = steps.all.filter(s => within(s.data.day, span)).map(s => s.data.steps);
    if (l.length) out.push({ key: 'steps', title: l.length === 1 ? `${fmtNum(l[0])} steps` : `${fmtNum(mean(l))} steps a day ${span.label}`, why: l.length === 1 ? spanText(span) : `${fmtNum(l.reduce((a, b) => a + b, 0))} in all over ${l.length} days`, run: open });
  }
  if (q.has('weigh') && !q.has('weights')) {
    const l = [...weights.all].sort((a, b) => a.data.day.localeCompare(b.data.day)), last = l.at(-1), from = l.find(w => within(w.data.day, q.span ?? { from: '', to: t, label: '' }));
    if (last) out.push({ key: 'weight', title: `${fmtNum(last.data.kg, 1)} kg on ${fmtFull(last.data.day)}`, why: from && from !== last ? `${fmtNum(from.data.kg, 1)} kg on ${fmtFull(from.data.day)}` : 'Your latest weight', run: open });
  }
  return out;
};
