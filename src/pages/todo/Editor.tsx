/** Edits a task, wherever it was opened from: To do, a milestone, or a pinned card. */
import { useState } from 'preact/hooks';
import { Icon } from '../../core/icons';
import type { Rec } from '../../core/store';
import { byOrder } from '../../core/order';
import { Dialog, Field, toastDeleted, Toggle } from '../../core/ui';
import { Clips } from '../../pins/Pins';
import { PlaceSelect } from '../goals/places';
import { lists, newSubtask, todos, type Todo } from './data';

export const TaskEditor = ({ rec, close }: { rec: Rec<Todo>; close: () => void }) => {
  const [d, setD] = useState<Todo>(rec.data);
  const [step, setStep] = useState('');
  const set = (x: Partial<Todo>) => setD({ ...d, ...x });
  const withStep = () => (step.trim() ? [...d.subtasks, newSubtask(step)] : d.subtasks);
  const save = (e: Event) => {
    e.preventDefault();
    if (!d.text.trim()) return;
    todos.patch(rec.id, { text: d.text.trim(), notes: d.notes, due: d.due, list: d.list, at: d.at ?? null, starred: d.starred, subtasks: withStep().filter(s => s.text.trim()) });
    close();
  };
  return (
    <Dialog title="Edit task" onClose={close}>
      <form onSubmit={save}>
        <Field label="Task"><input required value={d.text} onInput={e => set({ text: e.currentTarget.value })} /></Field>
        <div class="row">
          <Field label="Due"><input type="date" value={d.due ?? ''} onInput={e => set({ due: e.currentTarget.value || null })} /></Field>
          <Field label="List"><select value={d.list ?? ''} onChange={e => set({ list: e.currentTarget.value || null })}><option value="">Tasks</option>{[...lists.all].sort(byOrder).map(l => <option key={l.id} value={l.id}>{l.data.name}</option>)}</select></Field>
        </div>
        <Field label="Part of"><PlaceSelect value={d.at ?? null} set={at => set({ at })} /></Field>
        <fieldset><legend>Subtasks</legend>
          {d.subtasks.map(s => (
            <div class="step" key={s.id}>
              <input type="checkbox" aria-label={`Done: ${s.text}`} checked={s.done} onChange={e => set({ subtasks: d.subtasks.map(x => (x.id === s.id ? { ...x, done: e.currentTarget.checked } : x)) })} />
              <input aria-label="Subtask" value={s.text} onInput={e => set({ subtasks: d.subtasks.map(x => (x.id === s.id ? { ...x, text: e.currentTarget.value } : x)) })} />
              <button type="button" class="icon-btn" aria-label={`Remove ${s.text}`} onClick={() => set({ subtasks: d.subtasks.filter(x => x.id !== s.id) })}><Icon of="close" size={14} /></button>
            </div>
          ))}
          <div class="step"><Icon of="plus" size={14} />
            <input aria-label="Add a subtask" placeholder="Add a subtask" value={step} onInput={e => setStep(e.currentTarget.value)}
              onKeyDown={e => { if (e.key === 'Enter' && step.trim()) { e.preventDefault(); set({ subtasks: withStep() }); setStep(''); } }} />
          </div>
        </fieldset>
        <Field label="Notes"><textarea rows={3} value={d.notes} onInput={e => set({ notes: e.currentTarget.value })} /></Field>
        <Toggle label="Starred" on={d.starred} set={v => set({ starred: v })} />
        <fieldset><legend>Stickies, checklists and reminders</legend><Clips id={rec.id} /></fieldset>
        <footer><button type="button" class="btn danger" onClick={() => { todos.remove(rec.id); toastDeleted('Task', rec.id); close(); }}>Delete</button><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};
