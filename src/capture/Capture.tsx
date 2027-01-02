import { useEffect, useRef, useState } from 'preact/hooks';
import { Dialog, Field, Tile, toast, Toggle } from '../core/ui';
import { addDays, today } from '../core/dates';
import { go } from '../core/nav';
import { parsePrice } from '../pages/wishlist/data';
import { PlaceSelect } from '../pages/goals/places';
import { dayIn, guess, priceIn, readThought, timeIn, type Place } from './guess';
import { fileThought } from './file';
import { capturing, closeCapture } from './state';
import './capture.css';

const PLACES: { id: Place; name: string; page: string; icon: string }[] = [
  { id: 'todo', name: 'Task', page: 'todo', icon: 'todo' },
  { id: 'note', name: 'Note', page: 'notes', icon: 'note' },
  { id: 'bookmark', name: 'Bookmark', page: 'bookmarks', icon: 'bookmark' },
  { id: 'wish', name: 'Wishlist', page: 'wishlist', icon: 'gift' },
  { id: 'reminder', name: 'Reminder', page: 'inbox', icon: 'bell' },
  { id: 'event', name: 'Event', page: 'calendar', icon: 'calendar' },
  { id: 'shopping', name: 'Shopping', page: 'shopping', icon: 'shopping-basket' },
];

export const Capture = () => {
  const t = today.value;
  const [text, setText] = useState(capturing.value ?? '');
  const [picked, setPicked] = useState<Place | null>(null);
  // Null means "as read from the words"; anything typed here wins.
  const [dueText, setDue] = useState<string | null>(null);
  const [priceText, setPrice] = useState<string | null>(null);
  const [timeText, setTime] = useState<string | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [later, setLater] = useState(false);
  const [error, setError] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const b = box.current!; b.focus(); b.setSelectionRange(b.value.length, b.value.length); }, []);

  const thought = readThought(text);
  const choice = picked ?? guess(text, t);
  const place = choice === 'bookmark' && !thought.link ? 'note' : choice;
  const dated = place === 'todo' || place === 'reminder' || place === 'event', timed = place === 'reminder' || place === 'event';
  const clock = timed ? timeIn(thought.words) : null;
  const named = dayIn(clock?.words ?? thought.words, t);
  const due = dueText ?? named?.day ?? (place === 'reminder' ? addDays(t, 1) : place === 'event' ? t : '');
  const time = timeText ?? clock?.time ?? '';
  const found = priceIn(thought.words);
  const price = priceText ?? (found === null ? '' : String(found / 100));

  const save = () => {
    if (!text.trim()) return setError('Write something first.');
    const pence = parsePrice(price);
    if (place === 'wish' && pence === undefined) return setError('That price does not look right. Try 45 or 45.99.');
    // The day leaves the words only when it became the due date.
    const kept = clock && time === clock.time ? clock.words : thought.words, day = dated ? dayIn(kept, t) : null;
    const words = dated ? [day && due === day.day ? day.words : kept, thought.link].filter(Boolean).join('\n') : text;
    const f = fileThought(words, place, { due: due || null, price: pence, later, time: time || null, at });
    closeCapture();
    toast(f.said, f.undo ? { label: 'Undo', run: f.undo } : { label: 'Open', run: () => go(f.page, f.id) });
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
        {timed && <div class="row"><Field label="Day"><input type="date" required value={due} onInput={e => setDue(e.currentTarget.value)} /></Field><Field label="Time (optional)"><input type="time" value={time} onInput={e => setTime(e.currentTarget.value)} /></Field></div>}
        {(place === 'todo' || place === 'reminder') && <Field label="Part of (optional)"><PlaceSelect value={at} set={setAt} /></Field>}
        {place === 'shopping' && <p class="muted">Each line goes on the list as its own item.</p>}
        {place === 'wish' && <Field label="Price in pounds (optional)"><input inputMode="decimal" value={price} onInput={e => { setPrice(e.currentTarget.value); setError(''); }} /></Field>}
        {place === 'bookmark' && <Toggle label="Read it later" on={later} set={setLater} />}
        {error && <p class="error" role="alert">{error}</p>}
        <footer><button type="button" class="btn" onClick={closeCapture}>Cancel</button><button class="btn primary">Save</button></footer>
      </form>
    </Dialog>
  );
};
