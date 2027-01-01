/** Reads a bank's statement file. Nothing here touches storage. */
import { isDay, toDay, type Day } from '../../core/dates';
import { parseMoney, type Pence } from './money';

export const readText = (bytes: ArrayBuffer): string => {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
};
export const parseCsv = (text: string): string[][] => {
  const s = text.replace(/^\uFEFF/, '');
  const firstLines = s.split(/\r?\n/, 8).join('\n');
  const sep = [',', ';', '\t'].map(c => ({ c, n: firstLines.split(c).length })).sort((a, b) => b.n - a.n)[0].c;
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(c => c.trim())).filter(r => r.some(Boolean));
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** British order: day, month, year. */
export const parseDate = (text: string): Day | null => {
  const s = text.trim().toLowerCase();
  const pad = (n: number) => String(n).padStart(2, '0');
  const make = (y: number, m: number, d: number) => { const day = `${y < 100 ? 2000 + y : y}-${pad(m)}-${pad(d)}`; return isDay(day) ? day : null; };
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?![\d])/);
  // A time marked UTC can fall on the next day here in summer.
  if (m) return /t[\d:.]+z$/.test(s) && !Number.isNaN(Date.parse(s.toUpperCase())) ? toDay(new Date(s.toUpperCase())) : make(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?![\d])/);
  if (m) return make(+m[3], +m[2], +m[1]);
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[-\s/]([a-z]{3})[a-z]*[-\s/,]+(\d{4}|\d{2})(?![\d])/);
  return m && MONTHS.includes(m[2]) ? make(+m[3], MONTHS.indexOf(m[2]) + 1, +m[1]) : null;
};

/** Which column holds what. -1 means the file does not have it. */
export interface Columns {
  date: number; time: number; name: number; amount: number; paidOut: number; paidIn: number;
  category: number; id: number; type: number; notes: number; text: number; balance: number;
}
export const NO_COLUMNS: Columns = { date: -1, time: -1, name: -1, amount: -1, paidOut: -1, paidIn: -1, category: -1, id: -1, type: -1, notes: -1, text: -1, balance: -1 };
const NAMES: Record<keyof Columns, RegExp[]> = {
  date: [/^date$/, /^transaction date$/, /^(completed|created|started|booking|posted|value)? ?date\b/, /^created$/],
  time: [/^time$/],
  name: [/^name$/, /^counter ?party$/, /^(merchant|payee)( name)?$/, /^transaction description$/, /^description$/, /^(details|memo|narrative|reference)$/],
  amount: [/^amount$/, /^amount ?\(?(gbp|£)\)?$/, /^value$/],
  paidOut: [/^(money|paid) out$/, /^debit( amount)?$/, /^withdrawals?$/],
  paidIn: [/^(money|paid) in$/, /^credit( amount)?$/, /^deposits?$/],
  category: [/^category$/, /^spending category$/],
  id: [/^transaction id$/, /^id$/, /^fitid$/],
  type: [/^type$/, /^transaction type$/, /^subcategory$/],
  notes: [/^notes/, /^reference$/],
  text: [/^description$/, /^memo$/, /^reference$/],
  balance: [/^(account )?balance\b/],
};
const clean = (h: string) => h.toLowerCase().replace(/[£$]/g, '').replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').trim();
export const columnsFrom = (header: string[]): Columns => {
  const heads = header.map(clean);
  const out = { ...NO_COLUMNS };
  for (const key of Object.keys(NAMES) as (keyof Columns)[])
    for (const re of NAMES[key]) { const i = heads.findIndex(h => re.test(h)); if (i >= 0) { out[key] = i; break; } }
  if (out.amount >= 0) out.paidOut = out.paidIn = -1;
  return out;
};
export const columnsWork = (c: Columns) => c.date >= 0 && c.name >= 0 && (c.amount >= 0 || c.paidOut >= 0 || c.paidIn >= 0);

export interface Statement { header: string[] | null; rows: string[][]; columns: Columns; bank: string | null }
const bankOf = (h: string[]) => {
  const s = h.map(clean).join('|');
  if (s.includes('notes and #tags') && s.includes('transaction id')) return 'Monzo';
  if (s.includes('counter party') && s.includes('spending category')) return 'Starling';
  return null;
};
/** Finds the heading row, past any title lines. A file with no headings has its columns worked out from what is in them. */
export const readStatement = (text: string): Statement => {
  const all = parseCsv(text);
  for (let i = 0; i < Math.min(all.length, 12); i++) {
    const columns = columnsFrom(all[i]);
    if (columnsWork(columns)) return { header: all[i], rows: all.slice(i + 1), columns, bank: bankOf(all[i]) };
  }
  const width = Math.max(0, ...all.slice(0, 50).map(r => r.length));
  const sample = all.slice(0, 50);
  const share = (i: number, ok: (s: string) => boolean) => sample.filter(r => ok(r[i] ?? '')).length / (sample.length || 1);
  const cols = [...Array(width).keys()];
  const columns = { ...NO_COLUMNS };
  columns.date = cols.find(i => share(i, s => !!parseDate(s)) > 0.6) ?? -1;
  columns.amount = cols.find(i => i !== columns.date && share(i, s => parseMoney(s) !== null) > 0.6) ?? -1;
  const words = cols.filter(i => i !== columns.date && i !== columns.amount).map(i => ({ i, n: share(i, s => /[a-z]{2}/i.test(s)) })).sort((a, b) => b.n - a.n)[0];
  columns.name = words && words.n > 0.5 ? words.i : -1;
  const headed = all.length > 1 && columns.date >= 0 && !parseDate(all[0][columns.date] ?? '');
  return { header: headed ? all[0] : null, rows: headed ? all.slice(1) : all, columns, bank: null };
};

export interface Line { day: Day; time: string; name: string; text: string; amount: Pence; bankCategory: string; bankId: string; type: string; notes: string; balance: Pence | null }
/** `skipped` is how many rows had no readable date or amount, so the person can be told. */
export const readLines = (s: Statement, flip = false): { lines: Line[]; skipped: number } => {
  const c = s.columns;
  const lines: Line[] = [];
  let skipped = 0;
  for (const r of s.rows) {
    const at = (i: number) => (i >= 0 ? r[i] ?? '' : '');
    const day = parseDate(at(c.date));
    let amount: Pence | null;
    if (c.amount >= 0) amount = parseMoney(at(c.amount));
    else {
      const out = parseMoney(at(c.paidOut)), into = parseMoney(at(c.paidIn));
      amount = out === null && into === null ? null : Math.abs(into ?? 0) - Math.abs(out ?? 0);
    }
    if (!day || amount === null) { skipped++; continue; }
    if (amount === 0) continue; // card checks that never took any money
    const text = at(c.text);
    lines.push({
      day, amount: flip ? -amount : amount, text, time: at(c.time).match(/^\d{2}:\d{2}/)?.[0] ?? '', name: at(c.name) || text || 'Unknown',
      bankCategory: at(c.category), bankId: at(c.id), type: at(c.type), notes: at(c.notes), balance: c.balance >= 0 ? parseMoney(at(c.balance)) : null,
    });
  }
  return { lines, skipped };
};
/** The balance after the newest line. Banks list a day's lines in either order, so the file's own direction decides. */
export const lastBalance = (lines: Line[]): { day: Day; balance: Pence } | null => {
  if (!lines.length) return null;
  const upwards = lines[0].day < lines.at(-1)!.day;
  const last = lines.reduce((m, l) => (l.day > m ? l.day : m), lines[0].day);
  const same = lines.filter(l => l.day === last);
  const l = upwards ? same.at(-1)! : same[0];
  return l.balance === null ? null : { day: l.day, balance: l.balance };
};
