import { useEffect, useState } from 'preact/hooks';
import { addDays, fmtShort, fmtStamp, toDay } from '../../core/dates';
import { approveTv, listTvs, removeTv, SIGN_IN_DAYS, type Tv } from '../../core/sync';
import { attempt, confirmBox, Dialog, Field, toast, Toggle } from '../../core/ui';
import { PARTS } from '../../tv/parts';
import { ArrangeTv } from './ArrangeTv';

const address = () => `${location.host}${location.pathname.replace(/[^/]*$/, '')}tv`;
export const Parts = ({ parts, set }: { parts: string[]; set: (change: (l: string[]) => string[]) => void }) => <>{PARTS.map(p =>
  <Toggle key={p.id} label={p.name} hint={'hint' in p ? p.hint : undefined} on={parts.includes(p.id)} set={on => set(l => (on ? [...l, p.id] : l.filter(x => x !== p.id)))} />)}</>;
const AddTv = ({ close }: { close: (added: boolean) => void }) => {
  const [digits, setDigits] = useState(''), [busy, setBusy] = useState(false);
  const [parts, setParts] = useState<string[]>(['calendar', 'countdowns', 'fitness', 'health', 'goals', 'home', 'energy']);
  const save = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    const ok = await attempt(() => approveTv(digits, parts));
    setBusy(false);
    if (ok) { toast('Your TV is connected'); close(true); }
  };
  return (
    <Dialog title="Add a TV" onClose={() => close(false)}>
      <form onSubmit={save} class="add-tv">
        <p>On the TV, open the Life app, or <b>{address()}</b> in its web browser. It shows six digits.</p>
        <Field label="Code on the TV"><input autofocus required inputMode="numeric" autocomplete="off" pattern="[0-9]{6}" title="Six digits" maxLength={7} value={digits} onInput={e => setDigits(e.currentTarget.value.replace(/\D/g, '').slice(0, 6))} /></Field>
        <h3>What it may show</h3>
        <Parts parts={parts} set={setParts} />
        <p class="muted">Anyone who can see the TV can see these. It always shows the time and weather, and never gets money, notes or your diary. It cannot change any of it.</p>
        <footer><button type="button" class="btn" onClick={() => close(false)}>Cancel</button><button class="btn primary" disabled={busy || digits.length < 6 || !parts.length}>{busy ? 'Connecting…' : 'Connect the TV'}</button></footer>
      </form>
    </Dialog>
  );
};
export const Televisions = () => {
  const [list, setList] = useState<Tv[] | null>(null), [error, setError] = useState(''), [adding, setAdding] = useState(false), [arranging, setArranging] = useState<Tv | null>(null);
  const load = () => listTvs().then(l => { setList(l); setError(''); }, () => setError(navigator.onLine ? 'Your TVs could not be looked up just now.' : 'Connect to the internet to see your TVs.'));
  useEffect(() => { void load(); }, []);
  const drop = async (t: Tv) => {
    if (await confirmBox({ title: 'Remove this TV?', body: 'It stops showing your dashboard within a minute. You can connect it again with a new code.', yes: 'Remove', danger: true }) && await attempt(() => removeTv(t.id))) { toast('TV removed'); void load(); }
  };
  return (<>
    {error ? <p class="error">{error}</p> : list && list.length > 0 && <ul class="devices">{list.map(t => (
      <li key={t.id}><div><b>TV</b><small>Shows {PARTS.filter(p => t.parts.includes(p.id)).map(p => p.name.toLowerCase()).join(', ')}</small>
        <small>{t.seen_at ? `Last seen ${fmtStamp(+new Date(t.seen_at))}` : 'Not seen yet'}, needs a new code on {fmtShort(addDays(toDay(new Date(t.approved_at)), SIGN_IN_DAYS))}</small></div>
        <div class="buttons"><button type="button" class="btn" onClick={() => setArranging(t)}>Arrange</button><button type="button" class="btn" onClick={() => void drop(t)}>Remove</button></div></li>))}</ul>}
    {!error && <div class="buttons"><button type="button" class="btn" onClick={() => setAdding(true)}>Add a TV</button></div>}
    {arranging && <ArrangeTv tv={arranging} close={saved => { setArranging(null); if (saved) void load(); }} />}
    {adding && <AddTv close={added => { setAdding(false); if (added) void load(); }} />}
  </>);
};
