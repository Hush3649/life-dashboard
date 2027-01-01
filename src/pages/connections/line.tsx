import './style.css';
import { fmtStamp, now } from '../../core/dates';
import { go } from '../../core/nav';
import { attempt, toast } from '../../core/ui';
import { canLink, NAMES, status, type Service } from './data';
import { refresh, working } from './live';

const ago = (at: number, t: number) => {
  const m = Math.floor((t - at) / 60_000);
  return m < 1 ? 'just now' : m < 60 ? `${m} ${m === 1 ? 'minute' : 'minutes'} ago` : m < 1440 ? `${Math.floor(m / 60)} ${m < 120 ? 'hour' : 'hours'} ago` : fmtStamp(at);
};
/** For the top of a page fed by a live link: when it last updated, and a button to do it now. */
export const SyncLine = ({ service }: { service: Service }) => {
  const st = status(service), busy = working.value.includes(service), name = NAMES[service];
  if (!st && !canLink()) return null;
  const open = (text: string) => <button type="button" class="link" onClick={() => go('connections')}>{text}</button>;
  return (
    <div class={`sync-line ${st && st.step !== 'on' ? 'wait' : ''}`} role="status">
      {!st ? open(`Connect ${name} to fill this in by itself`)
        : st.step === 'approve' ? <><span>{name} is not connected yet: approve the request in the {name} app on your phone.</span>{open('See connection')}</>
        : st.step === 'signin' ? <><span>{st.error ?? `${name} needs you to sign in.`}</span>{open('Fix it')}</>
        : <>
          <span>{busy ? `Updating from ${name}…` : st.error ? `${name}: ${st.error}` : `${name} updated ${st.at ? ago(st.at, now.value) : 'soon'}, and by itself every ${service === 'garmin' || service === 'bright' ? 'hour' : 'half hour'}`}</span>
          <button type="button" class="btn" disabled={busy} title={service === 'garmin' ? 'The watch has to sync with the Garmin app on your phone first' : undefined} onClick={() => void attempt(async () => { await refresh(service); toast(`${name} is up to date`); })}>Update now</button>
        </>}
    </div>
  );
};
