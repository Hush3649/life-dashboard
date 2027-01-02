/** The notes card on the home page, and the ways it can be shown. */
import { fmtShort, relative, toDay, today } from '../../core/dates';
import { go } from '../../core/nav';
import type { CardView } from '../../core/registry';
import { CardName, useCardView } from '../../core/ui';
import { dailyFor, notes, quickNotes, snippet, songOf, type Parts } from './data';
import { SongPlayer } from './parts';

export const noteViews: CardView[] = [
  { id: 'list', label: 'List of entries' },
  { id: 'song', label: 'Just the song or video' },
  { id: 'hidden', label: 'Hide what it says' },
];
const Latest = () => {
  const t = today.value;
  const all = [
    ...notes.all.filter(r => r.data.day <= t).map(r => ({ id: r.id, day: r.data.day, at: r.createdAt, text: r.data.title || snippet(r.data.parts), kind: r.data.type === 'diary' ? 'Diary' : 'Daily note', song: !!songOf(r.data.parts) })),
    ...quickNotes.all.map(r => ({ id: r.id, day: toDay(new Date(r.createdAt)), at: r.createdAt, text: r.data.text, kind: 'Quick note', song: !!songOf(r.data.parts) })),
  ].sort((a, b) => b.day.localeCompare(a.day) || b.at - a.at).slice(0, 10);
  return (
    <section class="card"><h2><CardName>Notes</CardName></h2>
      {all.length ? <ul class="lines">{all.map(n => <li class="line" key={n.id} data-rec={n.id}><button type="button" onClick={() => go('notes', n.id)}><span class="note-line">{n.text || (n.song ? 'A song' : n.kind)}</span><small>{n.kind}, {n.day === t ? relative(n.day, t).toLowerCase() : fmtShort(n.day)}</small></button></li>)}</ul> : <p class="muted">Nothing written yet.</p>}
      <button type="button" class="btn" onClick={() => go('notes')}>{dailyFor(t) ? "Open today's" : 'Start writing'}</button>
    </section>
  );
};
const LatestSong = ({ parts }: { parts?: Parts }) => {
  const t = today.value, now = songOf(parts);
  const last = now ? undefined : notes.all.filter(r => r.data.day <= t && songOf(r.data.parts)).sort((a, b) => b.data.day.localeCompare(a.data.day))[0];
  const song = now ?? songOf(last?.data.parts);
  return (
    <section class="card"><h2><CardName>Song of the day</CardName></h2>
      {last && <p class="muted">From {fmtShort(last.data.day)}</p>}
      {song ? <SongPlayer song={song} /> : <p class="muted">No song in your notes yet.</p>}
    </section>
  );
};
export const NotesCard = () => {
  const r = dailyFor(today.value), view = useCardView(), song = songOf(r?.data.parts);
  if (view === 'list') return <Latest />;
  if (view === 'song') return <LatestSong parts={r?.data.parts} />;
  const hide = view === 'hidden', text = r && snippet(r.data.parts);
  return (
    <section class="card"><h2><CardName>Today's note</CardName></h2>
      {hide ? <p class="muted">{r ? 'Written today.' : 'Nothing written yet.'}</p> : text ? <p class="note-peek">{text}</p> : <p class="muted">Nothing written yet.</p>}
      {song && !hide && <SongPlayer song={song} />}
      <button type="button" class="btn" onClick={() => go('notes')}>{r ? 'Open it' : 'Start writing'}</button>
    </section>
  );
};
