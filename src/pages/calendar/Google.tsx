/** An event that lives in Google Calendar. Changes go to Google first, so what shows here is always what is there. */
import { useState } from 'preact/hooks';
import { fmtLong, type Day } from '../../core/dates';
import { attempt, confirmBox, Dialog, Field, safeUrl, Segmented, toast } from '../../core/ui';
import { ask, signInAgain, status } from '../connections/data';
import type { GoogleEvent } from './data';

const FULL = 1000; // the server keeps this much of the notes
const send = async (event: object) => {
  for (let n = 0; n < 6; n++) {
    if (!(await ask('google', 'edit', { event })).busy) return;
    await new Promise(r => setTimeout(r, 2500));
  }
  throw new Error('Google is busy for a moment. Try again shortly.');
};
export const GoogleEditor = ({ e, day, close }: { e: GoogleEvent; day: Day; close: () => void }) => {
  const at = e.at.find(w => w[0] <= day && (w[2] ?? w[0]) >= day) ?? e.at.find(w => w[0] >= day) ?? e.at.at(-1)!;
  const was = { title: e.title, notes: e.notes, place: e.place, day: at[0], time: at[1] ?? '', endDay: at[2] ?? '', endTime: at[3] ?? '' };
  const [d, setD] = useState(was);
  const [all, setAll] = useState<'one' | 'all'>('one');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (x: Partial<typeof was>) => setD({ ...d, ...x });
  const link = safeUrl(e.link), allowed = !!status('google')?.info.canEdit, whole = !!e.series && all === 'all';
  const can = allowed && e.gid && (!e.series || at[4]) ? e.can : null;
  const base = { cal: e.cal, id: e.gid, ...(e.series && !whole && { on: at[4] }) };
  const run = async (event: object, done: string) => {
    setBusy(true);
    await attempt(async () => { await send(event); close(); toast(done); });
    setBusy(false);
  };
  const save = (x: Event) => {
    x.preventDefault();
    if (d.endDay && d.endDay < d.day) return setError('The last day is before the first day.');
    if (d.time && d.endTime && !d.endDay && d.endTime < d.time) return setError('It ends before it starts.');
    setError('');
    const moved = (['day', 'time', 'endDay', 'endTime'] as const).some(k => d[k] !== was[k]);
    const change = {
      ...(d.title.trim() !== was.title && d.title.trim() && { title: d.title.trim() }), ...(d.notes !== was.notes && { notes: d.notes }), ...(d.place !== was.place && { place: d.place }),
      ...(moved && (whole ? { clock: { time: d.time, endTime: d.endTime || d.time } } : { when: { day: d.day, ...(d.endDay && d.endDay !== d.day && { endDay: d.endDay }), ...(d.time && { time: d.time, ...(d.endTime && { endTime: d.endTime }) }) } })),
    };
    if (!Object.keys(change).length) return close();
    void run({ ...base, ...change }, 'Changed in Google Calendar');
  };
  const drop = async () => {
    const body = `${whole ? 'Every date of it goes. ' : ''}It is removed from Google Calendar too, where you can get it back from the bin for about 30 days.${e.guests ? ' Guests are not told.' : ''}`;
    if (await confirmBox({ title: `Delete ${e.title}?`, body, yes: 'Delete', danger: true })) await run({ ...base, remove: true }, 'Deleted from Google Calendar');
  };
  const edits = can === 'edit';
  return (
    <Dialog title={edits ? 'Edit Google event' : e.title} onClose={close}>
      <form onSubmit={save}>
        {e.series && can && <Segmented label="Which dates" value={all} set={v => { setAll(v); setD({ ...d, day: was.day, endDay: was.endDay, time: d.time && was.time ? d.time : was.time }); }} options={[{ value: 'one', label: 'Just this one' }, { value: 'all', label: 'All of them' }]} />}
        {edits ? <>
          <Field label="Title"><input required value={d.title} onInput={x => set({ title: x.currentTarget.value })} /></Field>
          {!whole && <div class="row">
            <Field label="Date"><input type="date" required value={d.day} onInput={x => x.currentTarget.value && set({ day: x.currentTarget.value })} /></Field>
            <Field label="Last day (optional)"><input type="date" value={d.endDay} min={d.day} onInput={x => set({ endDay: x.currentTarget.value })} /></Field>
          </div>}
          {(!whole || was.time) && <div class="row">
            <Field label={whole ? 'Starts' : 'Starts (optional)'}><input type="time" required={whole} value={d.time} onInput={x => set({ time: x.currentTarget.value })} /></Field>
            {d.time && <Field label={whole ? 'Ends' : 'Ends (optional)'}><input type="time" required={whole} value={d.endTime} onInput={x => set({ endTime: x.currentTarget.value })} /></Field>}
          </div>}
          <Field label="Place"><input value={d.place} onInput={x => set({ place: x.currentTarget.value })} /></Field>
          {e.notes.length < FULL ? <Field label="Notes"><textarea rows={3} value={d.notes} onInput={x => set({ notes: x.currentTarget.value })} /></Field> : <p class="google-notes">{e.notes}…</p>}
        </> : <>
          <p>{fmtLong(at[0])}{at[2] && ` to ${fmtLong(at[2])}`}{at[1] && `, ${at[1]}`}{at[3] && ` to ${at[3]}`}</p>
          {e.place && <p>{e.place}</p>}
          {e.notes && <p class="google-notes">{e.notes}</p>}
        </>}
        <p class="muted">From your Google calendar "{e.calName}". {!allowed ? 'To edit, rename or delete it here, Google needs you to sign in again and tick one more box.' : can === 'edit' ? 'Changes are made in Google too.' : can === 'delete' ? 'Someone else set it up, so you can only take it off your calendar.' : e.gid ? 'Google only lets you look at this one.' : 'It can be changed here after the next update, in a few minutes.'}</p>
        {error && <p class="error" role="alert">{error}</p>}
        <footer>
          {can && <button type="button" class="btn danger" disabled={busy} onClick={() => void drop()}>Delete</button>}
          {link && <a class="btn" href={link} target="_blank" rel="noreferrer">Open in Google</a>}
          {!allowed && <button type="button" class="btn primary" onClick={() => void attempt(() => signInAgain('google'))}>Allow changes</button>}
          {edits && <button class="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>}
        </footer>
      </form>
    </Dialog>
  );
};
