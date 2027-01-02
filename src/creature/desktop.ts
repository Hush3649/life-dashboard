/**
 * The cat on the Windows desktop. A page cannot draw outside its window, so a small helper (public/desktop-cat.ps1) draws him there.
 * It listens on this computer only, and is sent his pictures and movements from here, so new ones need no new helper.
 */
import { effect, signal } from '@preact/signals';
import propSheet from '../art/cat-props.png';
import { setSetting, setting } from '../core/settings';
import { motionReduced } from '../core/theme';
import { ACTS, GAMES, MEALS, PROPS, scene, STROKE, type Ask } from './acts';
import { BETWEEN, FRAMES, MOVES, PASSING } from './moves';
import { callIt, creatureName, sheetOf, stage } from './state';

export const PORT = 47315, NEWEST = 1;
const KEY = 'desktopCat';
/** none: no helper here. home: the helper is there, and he is in the dashboard. out: he is on the desktop. */
export const desk = signal<'none' | 'home' | 'out'>('none');
/** Where he was let go over this window, as a share of its width and height. */
export const landed = signal<{ x: number; y: number } | null>(null);
/** The helper's version, for telling when there is a newer one. */
export const helper = signal(0);
const used = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };

interface Answer { v: number; out: boolean; fed?: number; over?: { x: number; y: number; title: string } }
const call = async (what: string, body: object = {}, patience = 4000): Promise<Answer> => {
  const answer = await fetch(`http://127.0.0.1:${PORT}/${what}`, {
    method: 'POST', body: JSON.stringify({ title: document.title, ...body }), headers: { 'Content-Type': 'text/plain' }, signal: AbortSignal.timeout(patience),
    // Chrome asks the person once whether this site may reach programs on the computer.
    targetAddressSpace: 'loopback',
  } as RequestInit);
  if (!answer.ok) throw new Error(`The cat's helper answered ${answer.status}.`);
  return answer.json() as Promise<Answer>;
};
let order = 0, busy = 0;
/** Asks the helper something and takes in how things stand. Only the latest answer counts. */
const talkTo = async (what: string, body?: object, patience?: number) => {
  const mine = ++order, a = await call(what, body, patience);
  if (mine !== order) return;
  helper.value = a.v;
  if (a.fed && a.fed > setting('creatureFed')) setSetting('creatureFed', a.fed);
  if (!a.out && desk.peek() === 'out') landed.value = a.over ?? null;
  desk.value = a.out ? 'out' : 'home';
};

const dataUrl = async (url: string) => {
  if (url.startsWith('data:')) return url;
  const blob = await (await fetch(url)).blob();
  return new Promise<string>((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result as string); r.onerror = () => fail(r.error); r.readAsDataURL(blob); });
};
/** Everything the helper needs to draw him and to know what he does. */
export const look = async () => {
  const asks = (group: string, list: Ask[]) => list.filter(a => a.prop !== 'box').map(a => ({ group, label: a.label, prop: a.prop ?? '', chase: a.chase ?? 0, steps: scene(a), after: a.after }));
  return {
    name: creatureName() || 'Your cat', sheet: await dataUrl(sheetOf(setting('creatureCoat'))), props: await dataUrl(propSheet), row: stage(),
    frames: FRAMES, propNames: PROPS, moves: MOVES, between: BETWEEN, passing: PASSING, calm: motionReduced(),
    acts: ACTS.filter(a => a.prop !== 'box').map(a => ({ id: a.id, weight: a.weight, prop: a.prop ?? '', steps: a.steps() })),
    asks: [...asks('Feed', MEALS), ...asks('Play', GAMES), ...asks('', [STROKE])],
  };
};
let ready: Awaited<ReturnType<typeof look>> | null = null;

const quietly = async (f: () => Promise<void>) => { busy++; try { await f(); } catch { if (desk.peek() !== 'none') { order++; desk.value = 'none'; } } finally { busy--; } };
/** He is being carried out of the window: the helper shows him under the pointer from now on. */
export const carry = () => (desk.peek() === 'none' ? Promise.resolve() : quietly(async () => talkTo('carry', { look: ready ?? await look(), fed: setting('creatureFed') })));
export const comeBack = () => quietly(() => talkTo('home'));
/** Sends him out without a drag. */
export const sendOut = () => quietly(async () => talkTo('out', { look: await look(), fed: setting('creatureFed') }));
export const tell = (text: string) => quietly(() => talkTo('say', { text }));

/** First time: from a press of a button, so that the browser may ask. */
export const connect = async () => {
  // Long enough to read and answer the browser's question
  try { await talkTo('hello', {}, 90_000); } catch { throw new Error(`No answer from the helper. Check that the blue window said ${callIt()} is ready, and that the browser was allowed to reach apps on this device.`); }
  try { localStorage.setItem(KEY, '1'); } catch { /* He is found again by pressing the button. */ }
};

/** Runs for as long as the dashboard is open. Asks nothing unless the helper was connected in this browser. */
export const watchDesktop = () => {
  let timer = 0, over = false;
  const beat = async () => {
    clearTimeout(timer);
    if (over) return;
    if (used() && !document.hidden && !busy) await quietly(() => talkTo('hello'));
    if (!over) timer = window.setTimeout(() => void beat(), desk.peek() === 'out' ? 700 : desk.peek() === 'home' ? 5000 : 20_000);
  };
  const seen = () => { if (!document.hidden) void beat(); };
  document.addEventListener('visibilitychange', seen);
  void beat();
  // A new coat, name or stage reaches him wherever he is.
  let later = 0;
  const stop = effect(() => {
    void [desk.value === 'none', setting('creatureCoat'), setting('creatureName'), stage(), motionReduced()];
    clearTimeout(later);
    if (desk.peek() === 'none') return;
    later = window.setTimeout(() => void quietly(async () => { ready = await look(); if (desk.peek() === 'out') await talkTo('look', { look: ready }); }), 600);
  });
  return () => { over = true; clearTimeout(timer); clearTimeout(later); stop(); document.removeEventListener('visibilitychange', seen); };
};
