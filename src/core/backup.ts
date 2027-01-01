import { idb } from './idb';
import { allRecords, applyRemote, getRec, incomingWins, type Rec } from './store';
import { emit } from './bus';
import { readFile } from './files';

export interface Backup { app: 'life-dashboard'; version: 1; savedAt: string; records: Rec[]; files: Record<string, string> }

const toBase64 = async (b: Blob) => {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
};
const fromBase64 = (s: string, type: string) => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type });

/** `missing` counts attachments that could not be read, so the person can be told. */
export const makeBackup = async (): Promise<{ backup: Backup; missing: number }> => {
  const records = allRecords().filter(r => !r.purged).map(({ dirty: _, ...r }) => r);
  const files: Record<string, string> = {};
  let missing = 0;
  for (const r of records.filter(r => r.kind === 'file')) {
    const b = await readFile(r.id).catch(() => null);
    if (b) files[r.id] = await toBase64(b);
    else missing++;
  }
  return { backup: { app: 'life-dashboard', version: 1, savedAt: new Date().toISOString(), records, files }, missing };
};

const isRec = (r: any): r is Rec =>
  !!r && typeof r.id === 'string' && typeof r.kind === 'string' && !!r.data && typeof r.data === 'object' &&
  Number.isFinite(r.createdAt) && Number.isFinite(r.updatedAt) && (r.deletedAt === null || Number.isFinite(r.deletedAt));
export const parseBackup = (text: string): Backup => {
  let b: any;
  try { b = JSON.parse(text); } catch { throw new Error('That file is not a backup: it could not be read.'); }
  if (b?.app !== 'life-dashboard' || !Array.isArray(b.records)) throw new Error('That file is not a Life Dashboard backup.');
  if (b.version !== 1) throw new Error('That backup was made by a newer version of the app.');
  if (!b.records.every(isRec)) throw new Error('That backup is damaged, so nothing was changed.');
  return { ...b, files: b.files ?? {} };
};

/**
 * merge: bring back what is missing and anything newer in the backup.
 * replace: make everything as it was. Things added since then go to recently deleted.
 */
export const restoreBackup = async (b: Backup, how: 'merge' | 'replace'): Promise<number> => {
  const now = Date.now();
  const inBackup = new Map(b.records.map(r => [r.id, r]));
  for (const r of b.records) if (b.files[r.id]) await idb.putFile(r.id, fromBase64(b.files[r.id], r.data.type ?? ''));
  const fresh = (r: Rec): Rec => ({
    ...r,
    // A file brought back from a backup has to be uploaded again: its old copy may be gone.
    data: r.kind === 'file' && b.files[r.id] ? { ...r.data, uploaded: false } : r.data,
    updatedAt: Math.max(now, (getRec(r.id)?.updatedAt ?? 0) + 1),
    dirty: 1,
  });
  const changes: Rec[] = [];
  for (const r of inBackup.values()) {
    const mine = getRec(r.id);
    if (how === 'replace' || mine?.purged || incomingWins(mine, r)) changes.push(fresh(r));
  }
  if (how === 'replace')
    for (const r of allRecords()) if (!inBackup.has(r.id) && !r.purged && !r.deletedAt) changes.push({ ...fresh(r), deletedAt: now });
  applyRemote(changes);
  emit('changed', undefined);
  return changes.length;
};
