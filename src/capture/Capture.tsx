import { useEffect, useRef, useState } from 'preact/hooks';
import { Dialog, Field, Tile, toast, Toggle } from '../core/ui';
import { today } from '../core/dates';
import { go } from '../core/nav';
import { parsePrice } from '../pages/wishlist/data';
import { dayIn, guess, priceIn, readThought, type Place } from './guess';
import { fileThought } from './file';
import { capturing, closeCapture } from './state';
import './capture.css';

const PLACES: { id: Place; name: string; page: string; icon: string }[] = [
  { id: 'todo', name: 'Task', page: 'todo', icon: 'todo' },
  { id: 'note', name: 'Note', page: 'notes', icon: 'note' },
  { id: 'bookmark', name: 'Bookmark', page: 'bookmarks', icon: 'bookmark' },
  { id: 'wish', name: 'Wishlist', page: 'wishlist', icon: 'gift' },
];

export const Capture = () => {
  const t = today.value;
  const [text, setText] = useState(capturing.value ?? '');
  const [picked, setPicked] = useState<Place | null>(null);
  // Null means "as read from the words"; anything typed here wins.
  const [dueText, setDue] = useState<string | null>(null);
  const [priceText, setPrice] = useState<string | null>(null);
  const [later, setLater] = useState(false);
  const [error, setError] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const b = box.current!; b.focus(); b.setSelectionRange(b.value.length, b.value.length); }, []);

  const thought = readThought(text);
  const choice = picked ?? guess(text, t);
  const place = choice === 'bookmark' && !thought.link ? 'note' : choice;
  const named = dayIn(thought.words, t);
  const due = dueText ?? named?.day ?? '';
  const found = priceIn(thought.words);
  const price = priceText ?? (found === null ? '' : String(found / 100));

  const save = () => {
    if (!text.trim()) return setError('Write something first.');
    const pence = parsePrice(price);
    if (place === 'wish' && pence === undefined) return setError('That price does not look right. Try 45 or 45.99.');
    // The day leaves the words only when it became the due date.
    const words = place === 'todo' && named && due === named.day ? [named.words, thought.link].filter(Boolean).join('\n') : text;
    const f = fileThought(words, place, { due: due || null, price: pence, later });
    closeCapture();
    toast(f.said, { label: 'Open', run: () => go(f.page, f.id) });
  };
  return (
    <Dialog title="Quick capture" onClose={closeCapture}>
      <form class="capture" onSubmit={e => { e.preventDefault(); save(); }}>
        <textarea ref={box} rows={3} aria-label="What is on your mind?" placeholder="A thought, a job, a link, something you want" enterkeyhint="done" value={text}
          onInput={e => { setText(e.currentTarget.value); setError(''); }}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); save(); } }} />
        <div class="capture-places" role="group" aria-label="Save it as">
          {PLACES.map(p => (
            <button type="button" key={p.id} aria-pressed={place === p.id} disabled={p.id === 'bookmark' && !thought.link} title={p.id === 'bookmark' && !thought.link ? 'Needs a link' : undefined}
              onClick={() => { setPicked(p.id); setError(''); }}><Tile page={p.page} icon={p.icon} /><span>{p.name}</span></button>
          ))}
        </div>
        {place === 'todo' && <Field label="Due (optional)"><input type="date" value={due} onInput={e => setDue(e.currentTarget.value)} /></Field>}
        {place === 'wish' && <Field label="Price in pounds (optional)"><input inputMode="decimal" value={price} onInput={e => { setPrice(e.currentTarget.value); setError(''); }} /></Field>}
        {place === 'bookmark' && <Toggle label="Read it later" on={later} set={setLater} />}
        {error && <p class="error" role="alert">{error}</p>}
        <footer><button type="button" class="btn" onClick={closeCapture}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};
