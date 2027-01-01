/** Pictures and attachments. Keep the returned id in your record and show it with <FileImage id>. */
import { idb } from './idb';
import { collection, newId } from './store';

export interface FileInfo { name: string; type: string; size: number; uploaded?: boolean }
export const files = collection<FileInfo>('file');
/** The server refuses anything bigger on the free plan. */
export const MAX_FILE = 50 * 1024 * 1024;

export const addFile = async (f: File): Promise<string> => {
  if (f.size > MAX_FILE) throw new Error('That file is over 50 MB, which is the limit for free storage.');
  const id = newId();
  await idb.putFile(id, new Blob([await f.arrayBuffer()], { type: f.type }));
  files.add({ name: f.name, type: f.type, size: f.size }, id);
  return id;
};
/** Set by sync: fetches a file this device has not seen yet. */
export const remoteFiles: { fetch: ((id: string) => Promise<Blob | null>) | null } = { fetch: null };
export const readFile = async (id: string): Promise<Blob | null> => {
  const here = await idb.getFile(id);
  if (here) return here;
  const got = (await remoteFiles.fetch?.(id)) ?? null;
  if (got) await idb.putFile(id, got);
  return got;
};
