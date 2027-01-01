/**
 * Every piece of data in the app is a record: { id, kind, data, ...timestamps }.
 * Pages never touch storage. They use collection<T>('kind'), and get saving, sync between
 * devices, recently deleted, search and backup without writing any of it.
 */
import { batch, signal, type Signal } from '@preact/signals';
import { idb } from './idb';
import { emit } from './bus';

export interface Rec<T = any> {
  id: string;
  kind: string;
  data: T;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  /** Deleted forever. The empty record stays so that other devices drop their copy too. */
  purged?: boolean;
  /** Changed here and not yet sent to the server. */
  dirty?: 0 | 1;
}

export const KEEP_DELETED_DAYS = 30;

const all = new Map<string, Rec>();
const byKind = new Map<string, Map<string, Rec>>();
const live = new Map<string, Signal<readonly Rec[]>>();
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('life-dashboard');

/** Everything in recently deleted, newest first. */
export const trash = signal<readonly Rec[]>([]);
/**
 * Everything put in the archive, newest first. To the rest of the app, on the television and on the server
 * an archived record is a deleted one, so it is out of sight everywhere without any page knowing about it.
 * The mark `_archived` in its data keeps it out of recently deleted, and from ever being cleared away.
 */
export const archived = signal<readonly Rec[]>([]);
/** Goes up on every change, whatever the kind. */
export const revision = signal(0);
export const storageProblem = signal<string | null>(null);

const signalFor = (kind: string) => {
  let s = live.get(kind);
  if (!s) live.set(kind, (s = signal<readonly Rec[]>(liveOf(kind))));
  return s;
};
const liveOf = (kind: string) => [...(byKind.get(kind)?.values() ?? [])].filter(r => !r.deletedAt && !r.purged);

export interface ArchiveMark { at: number; /** It went along with this record, and comes back with it. */ by?: string }
export const archiveMark = (r: Rec): ArchiveMark | undefined => (r.deletedAt && !r.purged ? r.data._archived : undefined);
const sortGone = () => {
  const gone = [...all.values()].filter(r => r.deletedAt && !r.purged).sort((a, b) => b.deletedAt! - a.deletedAt!);
  trash.value = gone.filter(r => !archiveMark(r));
  archived.value = gone.filter(r => archiveMark(r));
};
const index = (recs: Rec[]) => {
  const kinds = new Set<string>();
  for (const r of recs) {
    all.set(r.id, r);
    let m = byKind.get(r.kind);
    if (!m) byKind.set(r.kind, (m = new Map()));
    m.set(r.id, r);
    kinds.add(r.kind);
  }
  for (const k of kinds) signalFor(k).value = liveOf(k);
  sortGone();
  revision.value = revision.peek() + 1;
};

let saving: Promise<unknown> = Promise.resolve();
const persist = (recs: Rec[]) => {
  saving = saving
    .then(() => idb.putRecords(recs))
    .then(() => channel?.postMessage(recs.map(r => r.id)))
    .catch(e => { storageProblem.value = `Changes are not being saved on this device (${e?.name ?? 'storage error'}).`; });
};
/** Resolves once everything changed so far is on disk. */
export const saved = () => saving;

/** Local changes: saved, and marked to be sent. */
const write = (recs: Rec[]) => {
  if (!recs.length) return;
  index(recs);
  persist(recs);
  emit('changed', undefined);
};
/** Changes that came from the server or a restore that sets its own flags. */
export const applyRemote = (recs: Rec[]) => {
  if (!recs.length) return;
  index(recs);
  persist(recs);
};

const stamp = (old?: Rec) => Math.max(Date.now(), (old?.updatedAt ?? 0) + 1);
export const newId = (): string => crypto.randomUUID();

export const getRec = (id: string) => all.get(id);
export const allRecords = () => [...all.values()];
/** Reads inside a component redraw it when records of that kind change. */
export const recordsOf = <T = any>(kind: string) => signalFor(kind).value as readonly Rec<T>[];

export const put = <T>(kind: string, id: string, data: T): Rec<T> => {
  const old = all.get(id);
  const r: Rec<T> = { id, kind, data, createdAt: old && !old.purged ? old.createdAt : Date.now(), updatedAt: stamp(old), deletedAt: null, dirty: 1 };
  write([r]);
  return r;
};
export const patchMany = (changes: { id: string; data: Record<string, unknown> }[]) =>
  write(changes.flatMap(c => {
    const r = all.get(c.id);
    return r && !r.purged ? [{ ...r, data: { ...r.data, ...c.data }, updatedAt: stamp(r), dirty: 1 as const }] : [];
  }));
const flag = (ids: string[], change: (r: Rec) => Partial<Rec>) =>
  write(ids.flatMap(id => {
    const r = all.get(id);
    return r && !r.purged ? [{ ...r, ...change(r), updatedAt: stamp(r), dirty: 1 as const }] : [];
  }));
/** Data without the archive's mark, so that a plain delete never lands in the archive. */
const unmarked = ({ _archived, ...data }: any) => data;
export const remove = (...ids: string[]) => flag(ids, r => ({ deletedAt: Date.now(), data: unmarked(r.data) }));
export const restore = (...ids: string[]) => flag(ids, r => ({ deletedAt: null, data: unmarked(r.data) }));
/** Puts a record away. Anything in `along` goes with it, and comes back with it. */
export const archive = (id: string, along: string[] = []) => {
  const at = Date.now();
  flag([id, ...along], r => ({ deletedAt: at, data: { ...r.data, _archived: { at, ...(r.id === id ? {} : { by: id }) } satisfies ArchiveMark } }));
};
const withIt = (id: string) => [id, ...archived.peek().filter(r => archiveMark(r)!.by === id).map(r => r.id)];
export const unarchive = (id: string) => restore(...withIt(id));
/** From the archive to recently deleted. */
export const removeArchived = (id: string) => remove(...withIt(id));
export const purge = (...ids: string[]) => {
  for (const id of ids) if (all.get(id)?.kind === 'file') void idb.deleteFile(id).catch(() => {});
  flag(ids, r => ({ deletedAt: r.deletedAt ?? Date.now(), purged: true, data: {} }));
};
/** Run only when this device is up to date, or it could destroy something restored on another device. */
export const purgeExpired = (at = Date.now()) =>
  purge(...trash.peek().filter(r => at - r.deletedAt! > KEEP_DELETED_DAYS * 864e5).map(r => r.id));

export const dirtyRecords = () => [...all.values()].filter(r => r.dirty);
/** Clears the unsent mark, unless the record changed again while it was being sent. */
export const markSent = (sent: Rec[]) => {
  const clean = sent.flatMap(s => {
    const r = all.get(s.id);
    return r && r.updatedAt === s.updatedAt ? [{ ...r, dirty: 0 as const }] : [];
  });
  for (const r of clean) {
    all.set(r.id, r);
    byKind.get(r.kind)?.set(r.id, r);
  }
  persist(clean);
};
export const markAllDirty = () => applyRemote([...all.values()].map(r => ({ ...r, dirty: 1 as const })));

/** Whether an incoming copy replaces ours. The later edit wins; a tie keeps whichever is already sent. */
export const incomingWins = (mine: Rec | undefined, theirs: Rec) => !mine || theirs.updatedAt > mine.updatedAt;

export const clearMemory = () => {
  all.clear();
  byKind.clear();
  for (const s of live.values()) s.value = [];
  trash.value = [];
  archived.value = [];
  revision.value++;
};
/** Shows exactly these records and keeps nothing on the device. For the television, which only ever reads. */
export const showOnly = (recs: Rec[]) => batch(() => {
  all.clear();
  byKind.clear();
  index(recs);
  for (const [kind, s] of live) if (!byKind.has(kind) && s.peek().length) s.value = [];
});
export const loadStore = async () => {
  try {
    index(await idb.loadRecords());
  } catch {
    storageProblem.value = 'This browser is blocking storage, so nothing will be kept after you close the page.';
  }
  channel?.addEventListener('message', async e => {
    if (e.data === 'wiped') return location.reload();
    index(await idb.getRecords(e.data as string[]));
    emit('changed', undefined);
  });
};
export const wipeDevice = async () => {
  await saving;
  await idb.wipe();
  clearMemory();
  channel?.postMessage('wiped');
};

/** The typed way for a page to use its own records. */
export const collection = <T extends object>(kind: string) => ({
  kind,
  get all() { return recordsOf<T>(kind); },
  get: (id: string) => {
    const r = all.get(id) as Rec<T> | undefined;
    return r && r.kind === kind && !r.deletedAt && !r.purged ? r : undefined;
  },
  add: (data: T, id = newId()) => put<T>(kind, id, data),
  patch: (id: string, data: Partial<T>) => patchMany([{ id, data: data as Record<string, unknown> }]),
  remove: (...ids: string[]) => remove(...ids),
});
