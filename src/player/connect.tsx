/** Connecting the laptop, on the Connections page. */
import { useState } from 'preact/hooks';
import { attempt, confirmBox, Field, toast } from '../core/ui';
import { approve, disconnect, laptop, lost, useLaptop } from './data';

const FILE = 'laptop-media.ps1';
const SetUp = () => {
  const [digits, setDigits] = useState(''), [busy, setBusy] = useState(false);
  const save = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    if (await attempt(() => approve(digits))) toast('Your laptop is connected');
    setBusy(false);
  };
  return (
    <ol class="link-steps">
      <li>On the laptop, <a href={`./${FILE}`} download={FILE}>download the helper</a>. It is a short script you can open and read.</li>
      <li>Right-click the downloaded file, choose <b>Properties</b>, tick <b>Unblock</b> and press OK. Without this, Windows may close it at once.</li>
      <li>Right-click it again and choose <b>Run with PowerShell</b>. It shows six digits.</li>
      <li>Type them here. <form onSubmit={save} class="key-form">
        <Field label="Code on the laptop"><input required inputMode="numeric" autocomplete="off" pattern="[0-9]{6}" title="Six digits" maxLength={7} value={digits} onInput={e => setDigits(e.currentTarget.value.replace(/\D/g, '').slice(0, 6))} /></Field>
        <button class="btn primary" disabled={busy || digits.length < 6}>{busy ? 'Connecting…' : 'Connect the laptop'}</button>
      </form></li>
    </ol>
  );
};
export const LaptopMedia = () => {
  useLaptop();
  const l = laptop.value, on = l?.state === 'on';
  const off = async () => {
    if (await confirmBox({ title: 'Disconnect the laptop?', body: 'The helper removes itself from the laptop the next time it is online.', yes: 'Disconnect', danger: true }) && await attempt(disconnect)) toast('Laptop disconnected');
  };
  return (
    <section class="card settings link-card" data-link="laptop">
      <h2>Laptop {on && <span class={`link-state ${l.awake ? 'on' : ''}`}>{l.awake ? 'Connected' : 'Asleep or off'}</span>}</h2>
      <p>Shows what is playing on your Windows laptop on the home page, from Spotify, a browser or most other players, with buttons that work from any of your devices. It can also open programs from your quick links. Only what is playing now is kept, never a history.</p>
      {on ? <><p class="muted" role="status">{!l.awake ? 'The laptop has not been heard from in the last minute.' : l.tracks.length ? `${l.tracks[0].playing ? 'Playing' : 'Paused'}: ${l.tracks[0].title}` : 'Nothing is playing just now.'}</p>
        {l.programs ? <p class="muted">{l.programs.length ? `Programs it can open: ${l.programs.join(', ')}.` : 'No programs to open yet.'} Put shortcuts in the folder <b>Life dashboard programs</b> on the laptop, then choose them when you add a quick link.</p>
          : <details class="link-more"><summary>Update the helper, so that it can open programs</summary><ol class="link-steps"><li>On the laptop, <a href={`./${FILE}`} download={FILE}>download the new helper</a>.</li><li>Right-click the file, choose <b>Properties</b>, tick <b>Unblock</b> and press OK.</li><li>Right-click it again and choose <b>Run with PowerShell</b>, then press Enter. It stays connected, so there is no code to type.</li><li>Put shortcuts of the programs you want in the folder that opens.</li></ol></details>}
        <button type="button" class="link" onClick={() => void off()}>Disconnect</button></>
        : l ? <SetUp /> : <p class="muted">{lost.value ? 'This could not be looked up just now.' : 'Looking…'}</p>}
    </section>
  );
};
