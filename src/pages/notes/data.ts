import { collection, getRec, newId, put, recordsOf, type Rec } from '../../core/store';
import { addDays, type Day } from '../../core/dates';
import { emit } from '../../core/bus';
import { songName, songUrl, type Song } from './song';

export type NoteType = 'quick' | 'daily' | 'diary';
export type PartType = 'long' | 'line' | 'checklist' | 'rating' | 'number' | 'song' | 'feelings' | 'habits' | 'tasks';
/** One section of a format. `off` means removed from the format while older notes still have something in it. */
export interface Part { id: string; label: string; type: PartType; off?: boolean }
export interface Check { id: string; text: string; done: boolean }
/** Feelings picked from a list. */
export interface Picks { picks: string[] }
export type Value = string | number | Check[] | Song | Picks | null;
export type Parts = Record<string, Value>;

/** Daily and diary notes. */
export interface Note { type: 'daily' | 'diary'; day: Day; title: string; parts: Parts; /** See tags.ts. */ tags?: string[]; /** What it mentions and was said not to be about. */ not?: string[] }
/** Quick notes. They also show in the inbox until cleared from it. */
export interface QuickNote { text: string; read: boolean; snoozedUntil: Day | null; parts?: Parts; pinned?: boolean; cleared?: boolean; /** The record this sticky is attached to. */ on?: string | null; tint?: string; tags?: string[]; not?: string[]; /** Saved from the one box and not sorted yet. */ sort?: boolean; /** What it was made into when it was sorted. The note keeps the words as they were written. */ made?: { page: string; id: string } | null }
export const notes = collection<Note>('note');
export const quickNotes = collection<QuickNote>('quick-note');

export const PART_NAMES: Record<PartType, string> = { long: 'Paragraph', line: 'Short answer', checklist: 'Checklist', rating: 'Rating, 1 to 5', number: 'Number', song: 'Song', feelings: 'Feelings', habits: 'Habits', tasks: 'Tasks' };
export const FEELINGS = ['Calm', 'Happy', 'Grateful', 'Proud', 'Excited', 'Hopeful', 'Loved', 'Focused', 'Tired', 'Anxious', 'Stressed', 'Overwhelmed', 'Sad', 'Angry', 'Lonely', 'Bored'];
/** Sections anyone can add, to one note or to every note of a kind. Their ids never change, so a note always knows what its sections are. */
export const SECTIONS: Part[] = [
  { id: 'habits', label: 'Habits', type: 'habits' },
  { id: 'tasks', label: 'To do today', type: 'tasks' },
  { id: 'thoughts', label: 'Thoughts', type: 'long' },
  { id: 'feelings', label: 'Feelings', type: 'feelings' },
  { id: 'energy', label: 'Energy', type: 'rating' },
  { id: 'calm', label: 'How calm I felt', type: 'rating' },
  { id: 'rest', label: 'How well I slept', type: 'rating' },
  { id: 'thanks', label: 'Grateful for', type: 'long' },
  { id: 'wins', label: 'Wins', type: 'long' },
  { id: 'learned', label: 'What I learned', type: 'long' },
  { id: 'mind', label: 'On my mind', type: 'long' },
  { id: 'ideas', label: 'Ideas', type: 'long' },
  { id: 'people', label: 'People I saw', type: 'line' },
  { id: 'food', label: 'Food and drink', type: 'line' },
  { id: 'tomorrow', label: 'For tomorrow', type: 'checklist' },
];
export const TYPE_NAMES: Record<NoteType, string> = { quick: 'Quick note', daily: 'Daily note', diary: 'Diary entry' };
export const STANDARD: Record<NoteType, Part[]> = {
  quick: [{ id: 'song', label: 'Song', type: 'song' }],
  daily: [
    SECTIONS[0],
    SECTIONS[1],
    { id: 'notes', label: 'Notes', type: 'long' },
    { id: 'good', label: 'One good thing', type: 'line' },
    { id: 'day', label: 'How was the day?', type: 'rating' },
    { id: 'song', label: 'Song of the day', type: 'song' },
  ],
  diary: [
    { id: 'story', label: 'What happened', type: 'long' },
    { id: 'felt', label: 'How it felt', type: 'long' },
    { id: 'mood', label: 'Mood', type: 'rating' },
    { id: 'song', label: 'Song of the day', type: 'song' },
  ],
};
/** "Top three" was a list of its own that nothing else knew about. The day's real tasks took its place; what was written in it stays. */
const OLD: Record<string, string> = { top: 'Top three' };
const modern = (parts: Part[]) => (parts.some(p => p.id === 'top' && !p.off) ? parts.flatMap(p => (p.id !== 'top' ? [p] : parts.some(x => x.type === 'tasks') ? [] : [SECTIONS[1]])) : parts);
const formatId = (t: NoteType) => `note-format:${t}`;
/** Every section of a format, removed ones included. */
export const formatOf = (t: NoteType): Part[] => {
  recordsOf('note-format');
  const r = getRec(formatId(t));
  return r && !r.deletedAt && !r.purged ? modern(r.data.parts) : STANDARD[t];
};
const allParts = (t: NoteType): Parts[] => (t === 'quick' ? quickNotes.all.map(r => r.data.parts ?? {}) : notes.all.filter(r => r.data.type === t).map(r => r.data.parts));
/** Saves a format. A removed section that older notes still use is kept, switched off, so those notes keep its name. */
export const saveFormat = (t: NoteType, parts: Part[]) => {
  const kept = new Set(parts.map(p => p.id));
  const used = allParts(t);
  const gone = formatOf(t).filter(p => !kept.has(p.id) && used.some(v => !isBlank(v[p.id]))).map(p => ({ ...p, off: true }));
  put('note-format', formatId(t), { parts: [...parts, ...gone] });
};
export const isPicks = (v: Value | undefined): v is Picks => !!v && typeof v === 'object' && 'picks' in v;
export const isSong = (v: Value | undefined): v is Song => !!v && typeof v === 'object' && 'service' in v;
export const isBlank = (v: Value | undefined) => v === null || v === undefined || (typeof v === 'string' ? !v.trim() : Array.isArray(v) ? !v.some(c => c.text.trim()) : isPicks(v) ? !v.picks.length : false);
const typeFrom = (v: Value): PartType => (typeof v === 'number' ? 'number' : Array.isArray(v) ? 'checklist' : isSong(v) ? 'song' : isPicks(v) ? 'feelings' : 'long');
/** What to show for one note: today's format, sections added to this note alone, and anything from sections since removed. `also` are added but still empty. */
export const partsFor = (t: NoteType, values: Parts, also: readonly string[] = []): Part[] => {
  const f = formatOf(t);
  const known = new Set(f.map(p => p.id));
  return [
    ...f.filter(p => !p.off || also.includes(p.id) || !isBlank(values[p.id])).map(p => (also.includes(p.id) ? { ...p, off: undefined } : p)),
    ...SECTIONS.filter(p => !known.has(p.id) && (also.includes(p.id) || !isBlank(values[p.id]))),
    ...Object.keys(values).filter(id => !known.has(id) && !isBlank(values[id]) && !SECTIONS.some(p => p.id === id)).map(id => ({ id, label: OLD[id] ?? 'From an earlier format', type: typeFrom(values[id]), off: true })),
  ];
};

const valueText = (v: Value | undefined): string =>
  isBlank(v) ? '' : Array.isArray(v) ? v.filter(c => c.text.trim()).map(c => `[${c.done ? 'x' : ' '}] ${c.text}`).join('\n') : isSong(v) ? `${songName(v)} ${songUrl(v)}` : isPicks(v) ? v.picks.join(', ') : String(v);
export const searchText = (parts: Parts = {}) => Object.values(parts).map(v => (isSong(v) ? v.title ?? '' : isPicks(v) ? v.picks.join(', ') : Array.isArray(v) ? v.map(c => c.text).join(' ') : typeof v === 'string' ? v : '')).join(' ');
export const snippet = (parts: Parts = {}) => searchText(parts).replace(/\s+/g, ' ').trim().slice(0, 160);
export const noteAsText = (t: NoteType, head: string, parts: Parts = {}) =>
  [head, ...partsFor(t, parts).filter(p => !isBlank(parts[p.id])).map(p => `${p.label}\n${p.type === 'rating' ? `${parts[p.id]} out of 5` : valueText(parts[p.id])}`)].filter(Boolean).join('\n\n');

export const addQuick = (text: string, more: Partial<QuickNote> = {}, id?: string) => {
  const r = quickNotes.add({ text: text.trim(), read: false, snoozedUntil: null, ...more }, id);
  emit('activity', { type: 'note.quick' });
  return r;
};
export const dailyFor = (day: Day) => notes.all.find(r => r.data.type === 'daily' && r.data.day === day);
/** The same id on every device, so writing on two of them offline still makes one note. Another id if that one is in recently deleted. */
export const dailyId = (day: Day) => dailyFor(day)?.id ?? (getRec(`daily:${day}`) ? newId() : `daily:${day}`);

export interface NoteChange { title?: string; day?: Day; parts?: Parts; tags?: string[] }
/** Saves changes to a daily or diary note, making it first if this is the first thing written. */
export const writeNote = (id: string, type: Note['type'], day: Day, c: NoteChange) => {
  const was = getRec(id);
  if (was?.deletedAt) return;
  const old = notes.get(id);
  if (old) {
    notes.patch(id, { ...c, parts: { ...old.data.parts, ...c.parts } });
    return;
  }
  if (!c.title?.trim() && !c.tags?.length && !Object.values(c.parts ?? {}).some(v => !isBlank(v))) return;
  notes.add({ type, day, title: '', ...c, parts: c.parts ?? {} }, id);
  emit('activity', { type: `note.${type}` });
};
export const writeQuick = (id: string, c: { text?: string; parts?: Parts }) => {
  const old = quickNotes.get(id);
  if (old) quickNotes.patch(id, { ...c, parts: { ...old.data.parts, ...c.parts } });
};
export const writeDaily = (day: Day, parts: Parts) => writeNote(dailyId(day), 'daily', day, { parts });
/** Adds a line to the day's first diary entry, or starts one with this id. Says how to take it back, or nothing when the line was there already. */
export const appendDiary = (day: Day, line: string, id: string = newId()): (() => void) | null => {
  const old = notes.all.find(r => r.data.type === 'diary' && r.data.day === day);
  const part = formatOf('diary').find(p => p.type === 'long' && !p.off)?.id ?? 'story', was = old?.data.parts[part];
  const text = typeof was === 'string' ? was.trimEnd() : '';
  if (`\n${text}\n`.includes(`\n${line}\n`)) return null;
  const at = old?.id ?? id, next = text ? `${text}\n${line}` : line;
  writeNote(at, 'diary', day, { parts: { [part]: next } });
  return () => {
    // Anything written there since then stays.
    if (notes.get(at)?.data.parts[part] !== next) return;
    if (old) writeNote(at, 'diary', day, { parts: { [part]: was ?? '' } }); else notes.remove(at);
  };
};
/** What a day's first diary entry says, where appendDiary writes. */
export const diaryText = (day: Day): string => {
  const v = notes.all.find(r => r.data.type === 'diary' && r.data.day === day)?.data.parts[formatOf('diary').find(p => p.type === 'long' && !p.off)?.id ?? 'story'];
  return typeof v === 'string' ? v.trim() : '';
};
/** Adds a line to the first paragraph section of today's note. */
export const appendDaily = (day: Day, text: string) => {
  let part = formatOf('daily').find(p => p.type === 'long' && !p.off);
  if (!part) saveFormat('daily', [...formatOf('daily').filter(p => !p.off), (part = { id: newId(), label: 'Notes', type: 'long' })]);
  const old = dailyFor(day)?.data.parts[part.id];
  writeDaily(day, { [part.id]: typeof old === 'string' && old.trim() ? `${old.trimEnd()}\n${text}` : text });
};

const firstOf = (type: PartType, n: Rec<Note>) => formatOf(n.data.type).filter(p => p.type === type).map(p => n.data.parts[p.id]).find(v => !isBlank(v));
export const ratingOf = (n: Rec<Note>) => firstOf('rating', n) as number | undefined;
export const songOf = (parts: Parts = {}) => Object.values(parts).find(isSong);
/** Each day with something written, and how it was rated. The daily note's rating comes before the diary's. */
export const daysWritten = () => {
  const out = new Map<Day, number | null>();
  for (const r of [...notes.all].sort((a, b) => (a.data.type === b.data.type ? a.createdAt - b.createdAt : a.data.type === 'daily' ? -1 : 1))) out.set(r.data.day, out.get(r.data.day) ?? ratingOf(r) ?? null);
  return out;
};
export const feelingsIn = (list: readonly Rec<Note>[]): [string, number][] => {
  const n = new Map<string, number>();
  for (const r of list) for (const v of Object.values(r.data.parts)) if (isPicks(v)) for (const f of v.picks) n.set(f, (n.get(f) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};
/** Days in a row up to today. Today not being written yet does not break it. */
export const streak = (days: ReadonlyMap<Day, unknown>, today: Day) => {
  let d = days.has(today) ? today : addDays(today, -1), n = 0;
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
};
