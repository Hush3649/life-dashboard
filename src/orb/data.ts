/**
 * The orb on the Windows desktop (public/desktop-orb.ps1). Each time this device has synced, it files what was written there
 * and sends the orb a fresh summary. The orb itself never touches records.
 */
import { signal } from '@preact/signals';
import { gate, lastSync, orbFiled, orbInvite, orbRemove, orbShow, orbTake, session, syncAvailable } from '../core/sync';
import { saved } from '../core/store';
import { toast } from '../core/ui';
import { fileItem, type Item } from './file';
import { glance } from './glance';
import { orbSays } from './desk';

/** null: not looked up yet. `seen` is how many seconds ago the orb was last heard from. */
export const orb = signal<{ on: boolean; seen: number } | null>(null);
export const canOrb = () => syncAvailable && !!session.value && gate.value === 'open';

let sent = '', askAgain = 0, busy: Promise<void> | null = null;
const QUIET = 10 * 60_000; // how often to look when no orb is connected
const round = async () => {
  const r = await orbTake() as { on?: boolean; seen?: number; items?: Item[] } | null;
  if (!r) return;
  orb.value = { on: !!r.on, seen: r.seen ?? 0 };
  if (!r.on) { sent = ''; askAgain = Date.now() + QUIET; return; }
  askAgain = 0;
  const items = r.items ?? [], done: string[] = [];
  for (const i of items) try { fileItem(i); done.push(i.id); } catch (e) { console.error(e); }
  if (done.length) {
    await saved(); // on this device before the server lets go of them
    await orbFiled(done);
    const written = items.filter(i => i.what !== 'tick' && done.includes(i.id)).length;
    if (written) toast(written === 1 ? 'Added what you wrote on your desktop' : `Added ${written} things you wrote on your desktop`);
  }
  const now = glance(), key = JSON.stringify(now);
  if (key !== sent && await orbShow({ ...now, made: Date.now() })) sent = key;
};
export const lookNow = () => {
  if (!canOrb()) return Promise.resolve();
  return (busy ??= round().finally(() => { busy = null; }));
};
export const startOrb = () => {
  lastSync.subscribe(at => { if (at && Date.now() >= askAgain) void lookNow().catch(() => {}); });
  session.subscribe(s => { if (!s) { orb.value = null; sent = ''; askAgain = 0; } });
};
export const invite = async () => {
  const line = await orbInvite();
  if (!line) throw new Error('Please sign in again first.');
  return line;
};
export const disconnect = async () => { await lookNow(); await orbRemove(); orbSays(0); orb.value = { on: false, seen: 0 }; };
