/** A very small IndexedDB wrapper: three stores, all keyed by id. */
import type { Rec } from './store';

const NAME = 'life-dashboard';
type Store = 'records' | 'meta' | 'files';
let opening: Promise<IDBDatabase> | null = null;

const open = () =>
  (opening ??= new Promise<IDBDatabase>((ok, no) => {
    const q = indexedDB.open(NAME, 1);
    q.onupgradeneeded = () => {
      q.result.createObjectStore('records', { keyPath: 'id' });
      q.result.createObjectStore('meta');
      q.result.createObjectStore('files');
    };
    q.onsuccess = () => ok(q.result);
    q.onerror = () => no(q.error);
  }));

const run = async <T>(store: Store, mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> => {
  const db = await open();
  return new Promise<T>((ok, no) => {
    const tx = db.transaction(store, mode);
    const q = work(tx.objectStore(store));
    tx.oncomplete = () => ok((q ? q.result : undefined) as T);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
};

export const idb = {
  loadRecords: () => run<Rec[]>('records', 'readonly', s => s.getAll()),
  getRecords: async (ids: string[]) => {
    const db = await open();
    return new Promise<Rec[]>((ok, no) => {
      const tx = db.transaction('records');
      const qs = ids.map(id => tx.objectStore('records').get(id));
      tx.oncomplete = () => ok(qs.map(q => q.result).filter(Boolean));
      tx.onerror = () => no(tx.error);
    });
  },
  putRecords: (recs: Rec[]) => run<void>('records', 'readwrite', s => { for (const r of recs) s.put(r); }),
  getMeta: <T>(key: string) => run<T | undefined>('meta', 'readonly', s => s.get(key)),
  setMeta: (key: string, value: unknown) => run<void>('meta', 'readwrite', s => { s.put(value, key); }),
  getFile: (id: string) => run<Blob | undefined>('files', 'readonly', s => s.get(id)),
  putFile: (id: string, blob: Blob) => run<void>('files', 'readwrite', s => { s.put(blob, id); }),
  deleteFile: (id: string) => run<void>('files', 'readwrite', s => { s.delete(id); }),
  wipe: async () => {
    for (const s of ['records', 'meta', 'files'] as const) await run<void>(s, 'readwrite', x => { x.clear(); });
  },
};
