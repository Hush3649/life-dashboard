/** What opens when something from another page is tapped on the calendar: rename it, move it, tick it, delete it, or go to its page. */
import { useState } from 'preact/hooks';
import type { FeedItem } from '../../core/feed';
import { kindInfo } from '../../core/registry';
import { getRec, patchMany, remove } from '../../core/store';
import { fmtLong } from '../../core/dates';
import { go } from '../../core/nav';
import { confirmBox, Dialog, Field, toastDeleted } from '../../core/ui';
import { TYPES, typeOf } from './types';

/** Where each kind keeps its name and, if it happens once, its date. Anything not listed is edited on its own page. */
const FIELDS: Record<string, { name: string; day?: string }> = {
  todo: { name: 'text', day: 'due' }, reminder: { name: 'text', day: 'day' }, 'fit-session': { name: 'title', day: 'day' }, goal: { name: 'title', day: 'target' }, milestone: { name: 'title', day: 'due' }, 'bucket-item': { name: 'title', day: 'target' },
  countdown: { name: 'title' }, maintenance: { name: 'title' }, renewal: { name: 'title', day: 'expires' }, subscription: { name: 'name' }, 'fin-income': { name: 'name' }, 'fin-planned': { name: 'name' }, 'fin-debt': { name: 'name' }, 'fin-goal': { name: 'name' },
};
/** These stand for more than the one date, so deleting asks first. */
const WHOLE: Record<string, string> = {
  subscription: 'The whole subscription or bill goes, with every date it has.', 'fin-income': 'This pay goes, with every pay day it has.', 'fin-debt': 'The whole debt goes, with every payment it has.',
  'fin-goal': 'The whole savings goal goes.', goal: 'The whole goal goes, with the steps on its path.', maintenance: 'The whole repeating job goes.',
};
export const Peek = ({ it, close }: { it: FeedItem; close: () => void }) => {
  const r = getRec(it.id), f = r && FIELDS[r.kind], info = r && kindInfo(r.kind);
  const was = { name: f ? String(r.data[f.name] ?? '') : it.title, day: it.day };
  const [name, setName] = useState(was.name);
  const [day, setDay] = useState(was.day);
  const repeats = !!r?.data.repeat;
  const save = (e: Event) => {
    e.preventDefault();
    const data: Record<string, unknown> = {};
    if (f && name.trim() && name.trim() !== was.name) data[f.name] = name.trim();
    if (f?.day && !repeats && day && day !== was.day) data[f.day] = day;
    if (r && Object.keys(data).length) patchMany([{ id: r.id, data }]);
    close();
  };
  const drop = async () => {
    const all = WHOLE[r!.kind] ?? (repeats ? 'Every repeat of it goes.' : '');
    if (all && !(await confirmBox({ title: `Delete ${was.name || it.title}?`, body: all, yes: 'Delete', danger: true }))) return;
    remove(r!.id);
    toastDeleted(info?.label ?? 'Item', r!.id);
    close();
  };
  const type = typeOf(it);
  return (
    <Dialog title={f ? `Edit ${(info?.label ?? 'item').toLowerCase()}` : it.title} onClose={close}>
      <form onSubmit={save} class="peek">
        <p class="peek-type" data-type={type}><i />{TYPES[type]}, {fmtLong(it.day)}{it.time && ` at ${it.time}`}{it.endTime && ` to ${it.endTime}`}</p>
        {f && <Field label="Name"><input required value={name} onInput={e => setName(e.currentTarget.value)} /></Field>}
        {f?.day && !repeats && <Field label="Date"><input type="date" required value={day} onInput={e => setDay(e.currentTarget.value)} /></Field>}
        {it.note && <p class="google-notes">{it.note}</p>}
        <button type="button" class="link" onClick={() => { close(); if (it.open) it.open(); else go(it.page.id, it.id); }}>Open in {it.page.title} for everything else</button>
        <footer>
          {r && <button type="button" class="btn danger" onClick={() => void drop()}>Delete</button>}
          {it.toggle && <button type="button" class="btn" onClick={() => { it.toggle!(); close(); }}>{it.done ? 'Not done' : 'Done'}</button>}
          {f ? <button class="btn primary">Save</button> : <button type="button" class="btn primary" onClick={close}>Close</button>}
        </footer>
      </form>
    </Dialog>
  );
};
