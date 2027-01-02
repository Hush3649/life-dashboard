/** Keeps this device and the server in step. The app always works from the local copy, online or not. */
import { signal } from '@preact/signals';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { idb } from './idb';
import { applyRemote, dirtyRecords, getRec, incomingWins, markAllDirty, markSent, patchMany, purgeExpired, recordsOf, saved, wipeDevice, type Rec } from './store';
import { on } from './bus';
import { remoteFiles, type FileInfo } from './files';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
export const syncAvailable = !!(url && key) && import.meta.env.MODE !== 'preview';

export type SyncState = 'off' | 'signed-out' | 'syncing' | 'ok' | 'offline' | 'error';
export const syncState = signal<SyncState>(syncAvailable ? 'signed-out' : 'off');
export const syncError = signal('');
export const lastSync = signal<number | null>(null);
export const session = signal<Session | null>(null);
/** Why the sign-in screen is showing, when it was not the person's own choice. */
export const signedOutNote = signal('');

let client: SupabaseClient | null = null;
const api = () => client!;

interface Row { id: string; kind: string; data: any; created_at: number; updated_at: number; deleted_at: number | null; purged: boolean; seq: number }
export const toRow = (r: Rec) => ({ id: r.id, kind: r.kind, data: r.data, created_at: r.createdAt, updated_at: r.updatedAt, deleted_at: r.deletedAt, purged: !!r.purged });
export const fromRow = (r: Row): Rec => ({ id: r.id, kind: r.kind, data: r.data, createdAt: +r.created_at, updatedAt: +r.updated_at, deletedAt: r.deleted_at === null ? null : +r.deleted_at, purged: r.purged, dirty: 0 });

const check = <T>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

const push = async () => {
  const list = dirtyRecords();
  for (let i = 0; i < list.length; i += 200) {
    const part = list.slice(i, i + 200);
    check(await api().rpc('push_records', { rows: part.map(toRow) }));
    markSent(part);
  }
};
const pull = async () => {
  for (;;) {
    const cursor = (await idb.getMeta<number>('cursor')) ?? 0;
    const rows = check(await api().from('records').select('id,kind,data,created_at,updated_at,deleted_at,purged,seq').gt('seq', cursor).order('seq').limit(500)) as Row[];
    if (!rows.length) return;
    const wins = rows.map(fromRow).filter(r => incomingWins(getRec(r.id), r));
    for (const r of wins) if (r.purged && r.kind === 'file') void idb.deleteFile(r.id).catch(() => {});
    applyRemote(wins);
    await saved();
    await idb.setMeta('cursor', rows.at(-1)!.seq);
  }
};
const path = (id: string) => `${session.peek()!.user.id}/${id}`;
const pushFiles = async () => {
  for (const r of recordsOf<FileInfo>('file').filter(r => !r.data.uploaded)) {
    const blob = await idb.getFile(r.id);
    if (!blob) continue;
    const { error } = await api().storage.from('files').upload(path(r.id), blob, { upsert: true, contentType: r.data.type || 'application/octet-stream' });
    if (error) throw new Error(`${r.data.name} did not upload: ${error.message}`);
    patchMany([{ id: r.id, data: { uploaded: true } }]);
  }
};

let running: Promise<void> | null = null;
let again = false;
const round = async () => {
  if (await expired()) return askAgain();
  syncState.value = 'syncing';
  try {
    if (!check(await api().rpc('am_i_signed_in'))) return await forcedOut();
    await push();
    await pull();
    // Only now is this device up to date, so clearing out 30-day-old items is safe.
    purgeExpired();
    await pushFiles();
    await push();
    lastSync.value = Date.now();
    syncError.value = '';
    syncState.value = 'ok';
  } catch (e: any) {
    syncState.value = navigator.onLine ? 'error' : 'offline';
    syncError.value = e?.message ?? 'Something went wrong';
  }
};
export const syncNow = (): Promise<void> => {
  if (!client || !session.peek()) return Promise.resolve();
  if (running) { again = true; return running; }
  running = round().finally(() => {
    running = null;
    if (again) { again = false; void syncNow(); }
  });
  return running;
};

/** What the app shows: everything, or only the sign-in screen. */
export const gate = signal<'open' | 'sign-in'>('open');
/** How long a sign-in lasts. The server enforces the same limit: see supabase/migrations. */
export const SIGN_IN_DAYS = 30;
const expired = async () => Date.now() - ((await idb.getMeta<number>('signedInAt')) ?? 0) > SIGN_IN_DAYS * 864e5;
/** Time for the password again. The copy on this device stays, hidden, so nothing unsent is lost. */
const askAgain = async () => {
  signedOutNote.value = `It has been ${SIGN_IN_DAYS} days, so please enter your password again.`;
  session.value = null;
  syncState.value = 'signed-out';
  gate.value = 'sign-in';
  await api().auth.signOut({ scope: 'local' });
};
/**
 * The server would not renew this device. Usually it was signed out elsewhere, so its copy goes.
 * If changes are still waiting to be sent they are kept, hidden, until the person signs in again.
 */
const lostSession = async () => {
  if (!dirtyRecords().length) return forcedOut();
  signedOutNote.value = 'Please sign in again. Changes made on this device are still waiting to be sent.';
  session.value = null;
  syncState.value = 'signed-out';
  gate.value = 'sign-in';
};
/** Another device signed this one out: its copy of everything goes too. */
const forcedOut = async () => {
  session.value = null;
  gate.value = 'sign-in';
  signedOutNote.value = 'This device was signed out from another one, so its copy of your data was removed.';
  await wipeDevice();
  await api().auth.signOut({ scope: 'local' });
  syncState.value = 'signed-out';
};

const begin = async (s: Session) => {
  const owner = await idb.getMeta<string>('owner');
  if (owner && owner !== s.user.id) await wipeDevice();
  if (owner !== s.user.id) {
    await idb.setMeta('owner', s.user.id);
    markAllDirty(); // whatever was made here before signing in joins the account
  }
  session.value = s;
  gate.value = 'open';
  await syncNow();
};

export const startSync = async () => {
  if (!syncAvailable) { purgeExpired(); return; }

  client = createClient(url!, key!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  remoteFiles.fetch = async id => {
    if (!session.peek()) return null;
    const { data, error } = await api().storage.from('files').download(path(id));
    return error ? null : data;
  };
  client.auth.onAuthStateChange((event, s) => {
    // Supabase asks for no awaiting inside this callback.
    if (event === 'TOKEN_REFRESHED' && s) session.value = s;
    if (event === 'SIGNED_OUT' && session.peek()) setTimeout(() => void lostSession(), 0);
  });
  const resume = async () => {
    const { data, error } = await client!.auth.getSession();
    const owner = await idb.getMeta<string>('owner');
    if (owner && (await expired())) return askAgain();
    if (data.session) return begin(data.session);
    if (!owner) gate.value = 'sign-in';
    else if (error?.name === 'AuthRetryableFetchError' || !navigator.onLine) {
      syncState.value = 'offline'; // no connection: carry on with the copy on this device
    } else await lostSession();
  };
  await resume();
  let timer: ReturnType<typeof setTimeout> | undefined;
  on('changed', () => { clearTimeout(timer); timer = setTimeout(syncNow, 1200); });
  addEventListener('online', () => void (session.peek() || syncState.peek() !== 'offline' ? syncNow() : resume()));
  addEventListener('offline', () => { if (session.peek()) syncState.value = 'offline'; });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void syncNow(); });
  setInterval(() => { if (!document.hidden) void syncNow(); }, 60_000);
};

export const signIn = async (email: string, password: string) => {
  const { data, error } = await api().auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'That email and password do not match.' : error.message);
  // A different account's copy goes first, or wiping it would take the new sign-in date with it.
  const owner = await idb.getMeta<string>('owner');
  if (owner && owner !== data.session.user.id) await wipeDevice();
  await idb.setMeta('signedInAt', Date.now());
  signedOutNote.value = '';
  await begin(data.session);
};
export const unsentCount = () => dirtyRecords().length;
/** Signs this device out and removes its copy of the data. Call after warning about unsent changes. */
export const signOut = async () => {
  await syncNow();
  const s = session.peek();
  session.value = null;
  if (s) await api().auth.signOut({ scope: 'local' });
  await wipeDevice();
  syncState.value = 'signed-out';
  gate.value = 'sign-in';
};
export const changePassword = async (password: string) => { check(await api().auth.updateUser({ password }) as any); };

export interface Device { id: string; signed_in: string; last_seen: string; user_agent: string | null; this_one: boolean }
export const listDevices = async () => check(await api().rpc('list_devices')) as Device[];
export const signOutDevice = async (id: string) => {
  if (!check(await api().rpc('sign_out_device', { device: id }))) throw new Error('That device was already signed out.');
};
/** Televisions read a few chosen parts with a key of their own, and are not signed in. See supabase/migrations/20270101060000_tv.sql. */
export interface Tv { id: string; parts: string[]; approved_at: string; seen_at: string | null; layout: unknown }
export const listTvs = async () => check(await api().rpc('tv_list')) as Tv[];
export const approveTv = async (digits: string, parts: string[]) => {
  if (!check(await api().rpc('tv_approve', { digits, parts }))) throw new Error('That code is not right, or it has run out. Use the one on the TV now.');
};
export const arrangeTv = async (id: string, parts: string[], layout: object) => {
  if (!check(await api().rpc('tv_arrange', { tv: id, parts, layout }))) throw new Error('That TV is no longer connected. Add it again with a new code.');
};
export const removeTv = async (id: string) => {
  if (!check(await api().rpc('tv_remove', { tv: id }))) throw new Error('That TV was already removed.');
};
/** What is playing on the laptop. Its helper has a key of its own and is not signed in. See supabase/migrations/20270101110000_player.sql. */
export const playerNow = async (have: string | null) => check(await api().rpc('player_now', { have })) as unknown;
export const playerPress = async (button: string, app: string | null, seconds: number | null) => check(await api().rpc('player_press', { button, app, seconds })) as boolean;
export const approvePlayer = async (digits: string) => {
  if (!check(await api().rpc('player_approve', { digits }))) throw new Error('That code is not right, or it has run out. Use the one on the laptop now.');
};
export const removePlayer = async () => { check(await api().rpc('player_remove')); };
/** The orb on the Windows desktop. It has a key of its own and is not signed in. See supabase/migrations/20270102080000_orb.sql. */
export const orbInvite = async () => check(await api().rpc('orb_invite')) as string | null;
export const orbTake = async () => check(await api().rpc('orb_take')) as unknown;
export const orbFiled = async (ids: string[]) => { check(await api().rpc('orb_filed', { ids })); };
export const orbShow = async (glance: object) => check(await api().rpc('orb_show', { glance })) as boolean;
export const orbRemove = async () => { check(await api().rpc('orb_remove')); };
export const deviceName = (ua: string | null) => {
  if (!ua) return 'Unknown device';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'unknown system';
  const app = /Edg/.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox/.test(ua) ? 'Firefox' : /Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Browser';
  return `${app} on ${os}`;
};
