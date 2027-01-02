import { useState } from 'preact/hooks';
import { addDays, fmtMonth, fmtShort, relative, today } from '../../core/dates';
import { go } from '../../core/nav';
import { Parts } from '../../core/Parts';
import { definePage } from '../../core/registry';
import { CardName, Empty, PageHead, Segmented } from '../../core/ui';
import { status } from '../connections/data';
import { SyncLine } from '../connections/line';
import { Card, Stat } from '../finance/parts';
import { money, pounds } from '../finance/money';
import { BarChart } from '../fitness/charts';
import { byMonth, days, energyPayments, FUEL, fuels, hourly, kwh, latest, onCourse, usual, whole, type EnergyDay, type Fuel } from './data';
import './energy.css';

const SPAN = 30;
const clock = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;
const compare = (now: number, normal: number | null) => {
  if (!normal) return '';
  const pct = Math.round((now / normal - 1) * 100);
  return Math.abs(pct) < 5 ? 'About usual' : `${Math.abs(pct)}% ${pct > 0 ? 'more' : 'less'} than usual`;
};
const Hours = ({ list, fuel }: { list: EnergyDay[]; fuel: Fuel }) => {
  const avg = hourly(list, fuel, today.value);
  if (!avg) return null;
  const top = Math.max(...avg) || 1, peak = avg.indexOf(Math.max(...avg));
  return (
    <Card title="Through the day">
      <p class="muted">Average {FUEL[fuel].toLowerCase()} in each hour over four weeks. Most is used from {clock(peak)} to {clock(peak + 1)}.</p>
      <div class="energy-hours" role="img" aria-label={avg.map((v, h) => `${clock(h)} ${v.toFixed(2)} kWh`).join(', ')}>{avg.map((v, h) => <i key={h} class={h === peak ? 'top' : ''} title={`${clock(h)}: ${v.toFixed(2)} kWh`} style={{ height: `${Math.max(2, (v / top) * 100)}%` }} />)}</div>
      <div class="energy-clock" aria-hidden="true"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div>
    </Card>
  );
};
const Page = () => {
  const t = today.value, list = days.all.map(r => r.data), have = fuels(list);
  const [want, setFuel] = useState<Fuel>('elec'), [unit, setUnit] = useState<'cost' | 'kwh'>('cost');
  const fuel = have.includes(want) ? want : have[0] ?? 'elec';
  const mine = list.filter(d => d.fuel === fuel), from = addDays(t, -SPAN + 1);
  const priced = mine.some(d => d.pence !== null), showCost = unit === 'cost' && priced;
  const byDay = new Map(mine.map(d => [d.day, d]));
  const bars = Array.from({ length: SPAN }, (_, i) => { const day = addDays(from, i), d = byDay.get(day); return { day, value: (showCost ? d?.pence : d?.kwh) ?? 0 }; });
  const months = byMonth(list, energyPayments(addDays(t, -400), t), t), now = months[0];
  const last = latest(list, t), course = onCourse(list, t), paid = months.some(m => m.paid !== null);
  return (
    <>
      <PageHead title="Energy" />
      <SyncLine service="bright" />
      {!list.length ? (
        <Empty title={status('bright')?.step === 'on' ? 'No readings yet' : 'See what your home uses'}>
          {status('bright')?.step === 'on' ? <p>Your meter is connected. Readings can take a day or more to start arriving.</p>
            : <><p>Your smart meter can fill this in through the free Bright app, whoever your supplier is.</p><button type="button" class="btn primary" onClick={() => go('connections')}>Connect smart meter</button></>}
        </Empty>
      ) : (
        <>
          <div class="stats">
            {last && <Stat label={relative(last.day, t)} value={last.pence === null ? kwh(last.kwh) : money(last.pence)} note={<>{last.pence !== null && `${kwh(last.kwh)}. `}{compare(last.kwh, usual(list, last.day, d => d.kwh))}</>} />}
            {now && (now.elec ?? now.gas) !== null && <Stat label="This month so far" value={now.cost === null ? kwh((now.elec ?? 0) + (now.gas ?? 0)) : money(now.cost)} note={now.cost === null ? undefined : kwh((now.elec ?? 0) + (now.gas ?? 0))} />}
            {course !== null && <Stat label="On course for" value={pounds(course)} note="this month, going by the last four weeks" />}
          </div>
          <Parts page="energy" list={[
          { id: 'days', title: 'Each day', el: <Card title="Each day" action={<div class="energy-pick">
            {have.length > 1 && <Segmented label="Fuel" value={fuel} options={have.map(value => ({ value, label: FUEL[value] }))} set={setFuel} />}
            {priced && <Segmented label="Show" value={unit} options={[{ value: 'cost', label: 'Cost' }, { value: 'kwh', label: 'kWh' }]} set={setUnit} />}
          </div>}>
            <BarChart name={`${FUEL[fuel]} ${showCost ? 'cost' : 'used'}`} bars={bars} show={showCost ? money : kwh} axis={showCost ? (Math.max(...bars.map(b => b.value)) < 300 ? money : pounds) : n => String(n)}
              tip={p => { const d = byDay.get(p.day); return !d ? 'No readings' : !whole(d) ? (p.day === t ? 'So far' : 'Some readings missing') : showCost ? kwh(d.kwh) : ''; }} />
          </Card> },
          { id: 'hours', title: 'Through the day', el: <Hours list={list} fuel={fuel} /> },
          { id: 'months', title: 'Month by month', el: <Card title={paid ? 'Use beside your bills' : 'Each month'}>
            <div class="energy-table"><table>
              <thead><tr><th>Month</th>{have.map(f => <th key={f}>{FUEL[f]}</th>)}<th>Estimated cost</th>{paid && <th>Paid</th>}</tr></thead>
              <tbody>{months.map(m => <tr key={m.month}><td>{fmtMonth(m.month)}{m.missing > 2 && <small class="block muted">{m.missing} days missing</small>}</td>{have.map(f => <td key={f}>{m[f] === null ? '–' : kwh(m[f]!)}</td>)}<td>{m.cost === null ? '–' : money(m.cost)}</td>{paid && <td>{m.paid === null ? '–' : money(m.paid)}</td>}</tr>)}</tbody>
            </table></div>
            <p class="muted">The cost is Bright's estimate from the tariff it holds, and may not count the standing charge the way your bill does.{paid && ' Paid is what left your bank that month. A fixed direct debit usually runs ahead of use in summer and behind it in winter.'}</p>
          </Card> },
          ]} />
        </>
      )}
    </>
  );
};
const Widget = () => {
  const t = today.value, list = days.all.map(r => r.data), last = latest(list, t), course = onCourse(list, t);
  if (!last) return null;
  return (
    <section class="card fin-card">
      <header><h2><CardName>Energy</CardName></h2><button type="button" class="link" onClick={() => go('energy')}>Open</button></header>
      <p class="hero">{last.pence === null ? kwh(last.kwh) : money(last.pence)}</p>
      <p class="muted">{[`Used on ${fmtShort(last.day)}`, compare(last.kwh, usual(list, last.day, d => d.kwh)).toLowerCase()].filter(Boolean).join(', ')}{course !== null && `. On course for ${pounds(course)} this month`}</p>
    </section>
  );
};

export default definePage({
  id: 'energy', title: 'Energy', icon: 'zap', group: 'money', position: 3, component: Page, widget: Widget,
  keywords: 'electricity gas smart meter eon e.on bright power kwh bill usage',
  kinds: { 'energy-day': { label: 'Energy reading', title: (d: EnergyDay) => `${FUEL[d.fuel]} ${fmtShort(d.day)}`, hidden: true } },
});
