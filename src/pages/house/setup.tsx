import { useState } from 'preact/hooks';
import { confirmBox, Dialog, Field } from '../../core/ui';
import { link, routines } from './data';
import { canReach, connect, disconnect, findRoutines, HouseProblem, problem, SAY, sayAlexa } from './live';

const Out = ({ to, children }: { to: string; children: string }) => <a href={to} target="_blank" rel="noopener noreferrer">{children}</a>;

const Service = ({ id, on, name, label }: { id: 'tuya' | 'alexa'; on: boolean; name: string; label: string }) => {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try { await work(); setKey(''); } catch (e) {
      const why = e instanceof HouseProblem ? e.why : 'down';
      setError(id === 'alexa' ? (why === 'key' ? 'Voice Monkey did not accept that token. Check it was copied whole.' : sayAlexa(e)) : why === 'key' ? 'Smart Life did not accept that key. Check it was copied whole, starting with sk-.' : SAY[why]);
    }
    setBusy(false);
  };
  const entry = (
    <form onSubmit={e => { e.preventDefault(); if (key.trim()) void run(() => connect(id, key.trim())); }}>
      {/* One-time-code stops browsers offering to save the key as a password. */}
      <Field label={label}><input type="password" autocomplete="one-time-code" spellcheck={false} required value={key} onInput={e => setKey(e.currentTarget.value)} /></Field>
      <div class="buttons"><button class="btn primary" disabled={busy || !canReach()}>{busy ? 'Checking' : on ? 'Replace it' : 'Connect'}</button></div>
    </form>
  );
  return (
    <>
      {on && <div class="hs-bar"><p><b>Connected.</b>{id === 'alexa' && ` ${routines.all.length} ${routines.all.length === 1 ? 'routine' : 'routines'} found.`}</p>
        <div class="buttons">
          {id === 'alexa' && <button type="button" class="btn" disabled={busy} onClick={() => void run(findRoutines)}>Look for new routines</button>}
          <button type="button" class="btn danger" disabled={busy} onClick={async () => { if (await confirmBox({ title: `Disconnect ${name}?`, body: 'The saved key is deleted. Your favourites and scenes are kept in case you connect again.', yes: 'Disconnect' })) void run(() => disconnect(id)); }}>Disconnect</button>
        </div></div>}
      {on && !(id === 'tuya' && problem.value === 'key') ? <details><summary>Use a different key</summary>{entry}</details> : entry}
      {id === 'alexa' && on && !routines.all.length && <p class="muted">Nothing to press yet. Add a Routine Trigger at voicemonkey.io, pick it as the “when” of a routine in the Alexa app, then press Look for new routines.</p>}
      {error && <p class="error" role="alert">{error}</p>}
    </>
  );
};

export const Setup = ({ close }: { close: () => void }) => {
  const l = link();
  return (
    <Dialog title="Connections" onClose={close}>
      {!canReach() && <p class="notice">{navigator.onLine ? SAY['signed-out'] : SAY.offline}</p>}
      <section class="hs-setup">
        <h3>Smart Life</h3>
        {!l.tuya && <ol><li>Open <Out to="https://tuya.ai/developer">tuya.ai/developer</Out> and press Get API Key.</li><li>Sign in with the same account as your Smart Life app.</li><li>Copy the key, which starts with sk-, and paste it here.</li></ol>}
        <Service id="tuya" on={l.tuya} name="Smart Life" label="Smart Life key" />
        <small>Free, but Tuya calls it a trial, so it could change. If it stops, only this page is affected.</small>
      </section>
      <section class="hs-setup">
        <h3>Alexa routines (optional)</h3>
        <p class="muted">For things that only Alexa can reach. Free for 3 routines and 200 presses a month.</p>
        {!l.alexa && <ol><li>Sign up at <Out to="https://voicemonkey.io">voicemonkey.io</Out> and link your Amazon account.</li><li>Add a Routine Trigger there, then pick it as the “when” of a routine in the Alexa app.</li><li>Copy your API token and paste it here.</li></ol>}
        <Service id="alexa" on={l.alexa} name="Alexa" label="Voice Monkey token" />
      </section>
      <small>Keys go straight to your private server and are never shown again or kept on this device.</small>
    </Dialog>
  );
};
