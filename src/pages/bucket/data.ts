import { collection, patchMany } from '../../core/store';
import { isDay, today, type Day } from '../../core/dates';
import { emit } from '../../core/bus';

export type Stage = 'dreaming' | 'motion' | 'achieved';
export type Priority = 'high' | 'medium' | 'low';
export interface Bucket { title: string; category: string; target: Day | null; priority: Priority; place: string; notes: string; stage: Stage; achievedOn: Day | null }
export const STAGES: { value: Stage; label: string }[] = [{ value: 'dreaming', label: 'Dreaming' }, { value: 'motion', label: 'In motion' }, { value: 'achieved', label: 'Achieved' }];
export const PRIORITIES: Priority[] = ['high', 'medium', 'low'];
export const bucket = collection<Bucket>('bucket-item');
export const blankItem = (title = ''): Bucket => ({ title, category: '', target: null, priority: 'medium', place: '', notes: '', stage: 'dreaming', achievedOn: null });
export const categories = () => [...new Set(bucket.all.map(r => r.data.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));
/** Renames a category on everything in it. An empty name leaves them with none. Returns the way back. */
export const changeCategory = (from: string, to: string) => {
  const ids = bucket.all.filter(r => r.data.category === from).map(r => r.id), put = (category: string) => patchMany(ids.map(id => ({ id, data: { category } })));
  put(to);
  return () => put(from);
};
export const setStage = (id: string, stage: Stage) => {
  const r = bucket.get(id);
  if (!r || r.data.stage === stage) return;
  bucket.patch(id, { stage, achievedOn: stage === 'achieved' ? today.peek() : null });
  if (stage !== 'dreaming') emit('activity', { type: stage === 'achieved' ? 'bucket.achieved' : 'bucket.started', label: r.data.title });
};

/* ---------- Duplicates ---------- */
const FILLER = new Set('a an the to my in of on at and for with go visit see do try get some'.split(' '));
const words = (s: string) => {
  const all = s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const key = all.filter(w => !FILLER.has(w));
  return new Set(key.length ? key : all);
};
/** "Visit Japan" and "Go to Japan!" are the same. One extra word in four still counts as a likely match. */
export const alike = (a: string, b: string) => {
  const x = words(a), y = words(b);
  if (!x.size || !y.size) return a.trim().toLowerCase() === b.trim().toLowerCase();
  const both = [...x].filter(w => y.has(w)).length;
  return both / (x.size + y.size - both) >= 0.75;
};
export const findAlike = (title: string, skip?: string) => bucket.all.find(r => r.id !== skip && alike(r.data.title, title));

/* ---------- Import ---------- */
/** Reads rows with quoted cells. */
export const splitRows = (text: string, by: string): string[][] => {
  const rows: string[][] = [[]];
  let cell = '', quoted = false;
  const endCell = () => { rows.at(-1)!.push(cell.trim()); cell = ''; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === by) endCell();
    else if (c === '\n') { endCell(); rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  endCell();
  return rows.filter(r => r.some(Boolean));
};
/** 2027-06-01, 01/06/2027 (day first) or just a year, which means its last day. */
export const readDate = (s: string): Day | null => {
  const v = s.trim();
  if (/^\d{4}$/.test(v)) return `${v}-12-31`;
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v);
  const day = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : v.slice(0, 10);
  return isDay(day) ? day : null;
};
const COLUMNS: Record<string, keyof Bucket> = {
  title: 'title', name: 'title', goal: 'title', item: 'title', category: 'category', type: 'category', date: 'target', target: 'target', 'target date': 'target', due: 'target', by: 'target',
  priority: 'priority', place: 'place', location: 'place', where: 'place', notes: 'notes', note: 'notes', description: 'notes', stage: 'stage', status: 'stage',
};
const readStage = (s: string): Stage => (/achieved|done|complete/i.test(s) ? 'achieved' : /motion|doing|progress|started/i.test(s) ? 'motion' : 'dreaming');
/** A table with a heading row (title, category, date, priority, place, notes, stage), or simply one goal per line. */
export const readImport = (raw: string): Bucket[] => {
  const text = raw.replace(/^\uFEFF/, '').trim();
  if (!text) return [];
  const first = text.split('\n')[0];
  const by = ['\t', ';', ','].find(c => first.includes(c)) ?? ',';
  const head = splitRows(first, by)[0]?.map(h => COLUMNS[h.toLowerCase()]) ?? [];
  if (head.includes('title')) {
    return splitRows(text, by).slice(1).flatMap(row => {
      const d: Record<string, string> = {};
      head.forEach((k, i) => { if (k && row[i]) d[k] ??= row[i]; });
      if (!d.title) return [];
      const stage = readStage(d.stage ?? '');
      const priority = PRIORITIES.find(p => d.priority?.toLowerCase().startsWith(p[0])) ?? 'medium';
      return [{ ...blankItem(d.title), category: d.category ?? '', target: readDate(d.target ?? ''), priority, place: d.place ?? '', notes: d.notes ?? '', stage, achievedOn: stage === 'achieved' ? today.peek() : null }];
    });
  }
  return text.split('\n').map(l => l.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, '').replace(/^\[[ x]?\]\s*/i, '').trim()).filter(Boolean).map(l => blankItem(l));
};
/** What is wrong with adding each row, if anything. */
export const importWarnings = (rows: Bucket[]): (string | null)[] =>
  rows.map((r, i) => {
    const mine = findAlike(r.title);
    if (mine) return `Looks like "${mine.data.title}", already on your list`;
    const twin = rows.slice(0, i).find(x => alike(x.title, r.title));
    return twin ? `Looks like "${twin.title}", higher up in this import` : null;
  });
