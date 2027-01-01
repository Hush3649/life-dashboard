import { say, wait, type Departure, type Mode } from './data';

export const Rows = ({ list, at, mode }: { list: readonly Departure[]; at: number; mode: Mode }) => list.length ? (
  <ol class="dp-rows">{list.map(d => (
    <li key={d.id} class={`dp-row ${mode} is-${d.state}`}>
      {mode !== 'rail' && <b class="dp-line">{d.line}</b>}
      <span class="dp-to-name"><b>{d.to}</b><small>{[say(d), d.platform && `Platform ${d.platform}`, d.via, mode === 'rail' && d.line].filter(Boolean).join(' · ')}</small>{d.reason && d.state !== 'on' && <small>{d.reason}</small>}</span>
      <span class="dp-wait">{d.live && d.state !== 'cancelled' && <i title="Live" />}{wait(d, at)}</span>
    </li>
  ))}</ol>
) : <p class="muted">Nothing due in the next while.</p>;
