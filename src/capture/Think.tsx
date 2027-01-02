/** The one box: type or dictate a thought, press Save, done. Deciding what it is can wait. */
import './sort.css';
import { useState } from 'preact/hooks';
import { remove } from '../core/store';
import { toast } from '../core/ui';
import { saveThought } from './sort';

export const keepThought = (text: string) => {
  const { id } = saveThought(text);
  toast('Saved. Sort it whenever you like', { label: 'Undo', run: () => remove(id) });
};
/** `hello` greets the person in the empty box. */
export const Think = ({ hello }: { hello?: string }) => {
  const [text, setText] = useState('');
  const save = () => { if (text.trim()) { keepThought(text); setText(''); } };
  return (
    <form class="think" onSubmit={e => { e.preventDefault(); save(); }}>
      <textarea rows={1} aria-label="What is on your mind?" placeholder={`${hello ? `${hello}. ` : ''}What's on your mind?`} enterkeyhint="done" value={text} onInput={e => setText(e.currentTarget.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); save(); } }} />
      <button class="btn primary">Save</button>
    </form>
  );
};
