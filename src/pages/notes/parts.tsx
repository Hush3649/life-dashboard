/** The fields a note is made of, and the editor that saves as you type. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../../core/icons';
import { newId } from '../../core/store';
import { FEELINGS, isBlank, isPicks, isSong, notes, partsFor, SECTIONS, type Check, type NoteType, type Part, type Parts, type Picks, type Value } from './data';
import { embedUrl, isShortSpotify, parseSong, songName, songUrl, type Song } from './song';
import type { Day } from '../../core/dates';
import { TodayThree } from '../../today/TodayThree';
import { DayTasks } from './DayTasks';
import { addTodo } from '../todo/data';
import { purge } from '../../core/store';
import { toast } from '../../core/ui';
import { addDays, today } from '../../core/dates';
import { HabitTicks } from '../habits/Ticks';
import { habitsOn } from '../habits/data';
import { linkInfo } from '../bookmarks/check';

/** `data-keep-clear`: nothing may be drawn over these players, the creature included (a YouTube rule). */
export const SongPlayer = ({ song }: { song: Song }) => (
  <div class={`song-player ${song.service} ${song.type === 'track' || song.type === 'episode' ? 'short' : ''}`} data-keep-clear>
    <iframe src={embedUrl(song)} title={`Player: ${songName(song)}`} loading="lazy" allow="autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write" allowFullScreen referrerpolicy="strict-origin-when-cross-origin" />
  </div>
);
const SongField = ({ label, value, set }: { label: string; value: Value | undefined; set: (v: Song | null) => void }) => {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const latest = useRef(set);
  latest.current = set;
  const song = isSong(value) ? value : null;
  const take = (t: string, complain: boolean) => {
    const s = parseSong(t);
    if (!s) {
      if (complain && t.trim()) setError(isShortSpotify(t) ? 'That short link hides the song. In Spotify use Share, then Copy link, and paste that one.' : 'That is not a Spotify or YouTube link.');
      return;
    }
    setText(''); setError('');
    set(s);
    void linkInfo([songUrl(s)]).then(([i]) => { if (i?.title) latest.current({ ...s, title: i.title }); }).catch(() => {});
  };
  if (song) return (
    <div class="song">
      <SongPlayer song={song} />
      <p class="song-line"><a href={songUrl(song)} target="_blank" rel="noopener noreferrer">{song.title ?? `Open in ${song.service === 'spotify' ? 'Spotify' : 'YouTube'}`}</a><button type="button" class="link" onClick={() => set(null)}>Remove song</button></p>
    </div>
  );
  return (
    <div>
      <div class="song-add">
        <input aria-label={label} inputMode="url" placeholder="Paste a Spotify or YouTube link" value={text}
          onInput={e => { setText(e.currentTarget.value); setError(''); }}
          onPaste={e => { const t = e.clipboardData?.getData('text') ?? ''; if (parseSong(t)) { e.preventDefault(); take(t, false); } }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); take(text, true); } }} />
        <button type="button" class="btn" onClick={() => take(text, true)}>Add song</button>
      </div>
      {error && <p class="error" role="alert">{error}</p>}
    </div>
  );
};
const ChecklistField = ({ label, value, set, due }: { label: string; value: Check[]; /** When its items are due once they are tasks. */ due?: Day; set: (v: Check[]) => void }) => {
  const [text, setText] = useState('');
  const add = () => { if (text.trim()) { set([...value, { id: newId(), text: text.trim(), done: false }]); setText(''); } };
  const open = value.filter(c => !c.done && c.text.trim());
  const move = () => {
    const ids = open.map(c => addTodo(c.text, { due: due ?? null }).id);
    set(value.filter(c => !open.includes(c)));
    toast(ids.length === 1 ? 'Now a task in To do' : `${ids.length} tasks added to To do`, { label: 'Undo', run: () => { purge(...ids); set(value); } });
  };
  const edit = (id: string, c: Partial<Check>) => set(value.map(x => (x.id === id ? { ...x, ...c } : x)));
  return (
    <div class="note-checks">
      {value.map(c => (
        <div class={`step ${c.done ? 'done' : ''}`} key={c.id}>
          <input type="checkbox" aria-label={`Done: ${c.text}`} checked={c.done} onChange={e => edit(c.id, { done: e.currentTarget.checked })} />
          <input aria-label={`${label} item`} value={c.text} onInput={e => edit(c.id, { text: e.currentTarget.value })} />
          <button type="button" class="icon-btn" aria-label={`Remove ${c.text}`} onClick={() => set(value.filter(x => x.id !== c.id))}><Icon of="close" size={14} /></button>
        </div>
      ))}
      <div class="step"><Icon of="plus" size={14} /><input aria-label={`Add to ${label}`} placeholder="Add an item" value={text} onInput={e => setText(e.currentTarget.value)} onBlur={add} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /></div>
      {open.length > 0 && <button type="button" class="link" onClick={move}>{open.length === 1 ? 'Make this a task' : `Make these ${open.length} tasks`}</button>}
    </div>
  );
};
const NumberField = ({ label, value, set }: { label: string; value: Value | undefined; set: (v: number | null) => void }) => (
  <input type="number" step="any" aria-label={label} value={typeof value === 'number' ? value : ''} onChange={e => { const s = e.currentTarget.value; set(s === '' || !Number.isFinite(+s) ? null : +s); }} />
);
/** Feelings to tap, with the person's own beside the usual ones. */
const FeelingsField = ({ label, value, set }: { label: string; value: string[]; set: (v: Picks) => void }) => {
  const [text, setText] = useState<string | null>(null);
  const own = notes.all.flatMap(r => Object.values(r.data.parts)).flatMap(v => (isPicks(v) ? v.picks : []));
  const turn = (f: string) => set({ picks: value.includes(f) ? value.filter(x => x !== f) : [...value, f] });
  const add = () => { const t = text?.trim(); if (t) { const f = t[0].toUpperCase() + t.slice(1); if (!value.includes(f)) set({ picks: [...value, f] }); } setText(null); };
  return (
    <div class="choices" role="group" aria-label={label}>
      {[...new Set([...FEELINGS, ...own, ...value])].map(f => <button type="button" class="chip" key={f} aria-pressed={value.includes(f)} onClick={() => turn(f)}>{f}</button>)}
      {text === null ? <button type="button" class="chip new" onClick={() => setText('')}><Icon of="plus" size={12} />Other</button>
        : <input class="feel-own" autofocus aria-label="Another feeling" value={text} onInput={e => setText(e.currentTarget.value)} onBlur={add} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />}
    </div>
  );
};
const PartField = ({ p, value, set, day }: { p: Part; day?: Day; value: Value | undefined; set: (v: Value) => void }) => {
  const text = typeof value === 'string' ? value : '';
  return (
    <section class="note-part">
      <h3>{p.label}{p.off && <small> (no longer in your format)</small>}</h3>
      {p.type === 'long' && <textarea aria-label={p.label} rows={3} value={text} onInput={e => set(e.currentTarget.value)} />}
      {p.type === 'line' && <input aria-label={p.label} value={text} onInput={e => set(e.currentTarget.value)} />}
      {p.type === 'number' && <NumberField label={p.label} value={value} set={set} />}
      {p.type === 'checklist' && <ChecklistField label={p.label} value={Array.isArray(value) ? value : []} due={p.id === 'tomorrow' ? addDays(day ?? today.value, 1) : undefined} set={set} />}
      {p.type === 'feelings' && <FeelingsField label={p.label} value={isPicks(value) ? value.picks : []} set={set} />}
      {p.type === 'song' && <SongField label={p.label} value={value} set={set} />}
      {p.type === 'rating' && (
        <div class="note-rating" role="group" aria-label={p.label}>{[1, 2, 3, 4, 5].map(n => (
          <button type="button" key={n} class={typeof value === 'number' && n <= value ? 'on' : ''} aria-label={`${n} out of 5`} aria-pressed={value === n} onClick={() => set(value === n ? null : n)}>{n}</button>
        ))}</div>
      )}
    </section>
  );
};

export interface Draft { title?: string; text?: string; parts?: Parts }
/** Keeps what is being typed and saves it half a second later, when leaving, or when the app goes to the background. */
export const useAutosave = (save: (d: Draft) => void) => {
  const waiting = useRef<Draft>({});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cb = useRef(save);
  cb.current = save;
  const [, redraw] = useState(0);
  const flush = () => {
    clearTimeout(timer.current);
    const d = waiting.current;
    waiting.current = {};
    if (Object.keys(d).length) cb.current(d);
  };
  const change = (d: Draft) => {
    waiting.current = { ...waiting.current, ...d, parts: { ...waiting.current.parts, ...d.parts } };
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 500);
    redraw(n => n + 1);
  };
  useEffect(() => {
    const hide = () => { if (document.hidden) flush(); };
    document.addEventListener('visibilitychange', hide);
    addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', hide); removeEventListener('pagehide', flush); flush(); };
  }, []);
  return { waiting: waiting.current, change, flush };
};
export const PartFields = ({ type, saved, waiting, change, day }: { type: NoteType; /** The day its habits are for. */ day?: Day; saved: Parts; waiting: Draft; change: (d: Draft) => void }) => {
  const [also, setAlso] = useState<string[]>([]);
  const values = { ...saved, ...waiting.parts };
  // A removed section stays on screen while it is being emptied, so it does not vanish mid-word.
  const parts = partsFor(type, Object.fromEntries(Object.entries(values).map(([k, v]) => [k, isBlank(v) && !isBlank(saved[k]) ? saved[k] : v])), also);
  // Offered for this note only. "Change format" adds them to every note.
  const more = type === 'quick' ? [] : SECTIONS.filter(s => !parts.some(p => p.id === s.id) && (s.type !== 'habits' || (!!day && habitsOn(day).length > 0)));
  return (
    <>
      {parts.map(p => (p.type === 'tasks' ? day && <section class="note-part with-three" key={p.id}><TodayThree key={day} day={day} quiet /><h3>{p.label === 'To do today' && day !== today.value ? 'Tasks that day' : p.label}</h3><DayTasks day={day} /></section> : p.type === 'habits' ? day && habitsOn(day).length > 0 && <section class="note-part" key={p.id}><h3>{p.label}</h3><HabitTicks day={day} /></section> : <PartField key={p.id} p={p} day={day} value={values[p.id]} set={v => change({ parts: { [p.id]: v } })} />))}
      {more.length > 0 && <section class="note-more"><h3>Add a section</h3><div class="choices">{more.map(s => <button type="button" class="chip new" key={s.id} onClick={() => setAlso([...also, s.id])}><Icon of="plus" size={11} />{s.label}</button>)}</div></section>}
    </>
  );
};
