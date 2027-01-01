import { useState } from 'preact/hooks';
import { confirmBox, Dialog, Field, toast } from '../../core/ui';
import { canReach, connect, disconnect, linked, sayWhy, TravelProblem, whyOf, type Service } from './live';

const Out = ({ to, children }: { to: string; children: string }) => <a href={to} target="_blank" rel="noopener noreferrer">{children}</a>;
const NAME: Record<Service, string> = { bus: 'Buses and trams', rail: 'Trains' };

const Part = ({ id }: { id: Service }) => {
  const [key, setKey] = useState(''), [base, setBase] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const on = !!linked.value?.[id];
  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setError('');
    try { await work(); setKey(''); setBase(''); toast(done); } catch (e) {
      const why = whyOf(e);
      setError(why === 'key' ? 'That key was not accepted. Check it was copied whole.' : why === 'gone' ? 'Nothing answered at that address. Check it was copied whole.' : why === 'no' && e instanceof TravelProblem && e.message ? e.message : sayWhy(why, id));
    }
    setBusy(false);
  };
  const form = (
    <form onSubmit={e => { e.preventDefault(); void run(() => connect(id, key.trim(), base.trim()), `${NAME[id]} connected`); }}>
      {id === 'bus' && <Field label="Address from the council’s email" hint="Called BaseURL in their guide"><input required autocomplete="off" spellcheck={false} inputMode="url" value={base} onInput={e => setBase(e.currentTarget.value)} /></Field>}
      {/* One-time-code stops browsers offering to save the key as a password. */}
      <Field label={id === 'bus' ? 'Key from the council' : 'Consumer key'}><input type="password" required autocomplete="one-time-code" spellcheck={false} value={key} onInput={e => setKey(e.currentTarget.value)} /></Field>
      <div class="buttons"><button class="btn primary" disabled={busy || !canReach()}>{busy ? 'Checking' : on ? 'Replace it' : 'Connect'}</button></div>
    </form>
  );
  return (
    <section class="dp-setup">
      <h3>{NAME[id]}</h3>
      {on ? <>
        <div class="dp-bar"><p><b>Connected.</b></p><button type="button" class="btn danger" disabled={busy} onClick={async () => { if (await confirmBox({ title: `Disconnect ${NAME[id].toLowerCase()}?`, body: 'The saved key is deleted. Your stops are kept.', yes: 'Disconnect' })) void run(() => disconnect(id), 'Disconnected'); }}>Disconnect</button></div>
        <details><summary>Use a different key</summary>{form}</details>
      </> : <>
        {id === 'bus'
          ? <ol><li>Open the <Out to="https://www.edinburghtraveltracker.com/#/liveDepartures">council’s Travel Tracker</Out> and press API Keys at the bottom.</li><li>Fill in the short form. The council replies by email.</li><li>Paste the address and the key from that email here.</li></ol>
          : <ol><li>Register at the <Out to="https://raildata.org.uk/registerPartner">Rail Data Marketplace</Out> as an individual.</li><li>Find the product called Live Departure Board and subscribe. It is free.</li><li>Open it under your subscriptions, then Specification, and paste the Consumer key here.</li></ol>}
        {form}
      </>}
      {error && <p class="error" role="alert">{error}</p>}
    </section>
  );
};
export const Setup = ({ close }: { close: () => void }) => (
  <Dialog title="Where the times come from" onClose={close}>
    {!canReach() && <p class="notice">{sayWhy(navigator.onLine ? 'signed-out' : 'offline', 'bus')}</p>}
    <Part id="rail" /><Part id="bus" />
    <small>Keys are kept on your own server and never shown again.</small>
  </Dialog>
);
