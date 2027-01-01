/** What runs by itself while the dashboard is open: fresh data, sending to Google, and joining up doubles. */
import { effect, signal } from '@preact/signals';
import { addDays, now, today, type Day } from '../../core/dates';
import { everyPage, type DateItem } from '../../core/registry';
import { setting } from '../../core/settings';
import { patchMany, purge, remove, revision } from '../../core/store';
import { syncNow, syncState } from '../../core/sync';
import { eventDates, events } from '../calendar/data';
import { txs } from '../finance/data';
import { workouts } from '../fitness/data';
import { ask, linkOn, SERVICES, status, type Service } from './data';
import { gymTwins, typedTwins } from './tidy';

/** Which links are working right now, for the page to show. */
export const working = signal<Service[]>([]);
const MINUTES: Record<Service, number> = { google: 5, garmin: 20, monzo: 10, bright: 30 };
const quietUntil: Record<Service, number> = { google: 0, garmin: 0, monzo: 0, bright: 0 };

/** Brings a link up to date. The first history from Garmin and Bright takes several goes. */
export const refresh = async (s: Service) => {
  if (working.peek().includes(s)) return;
  working.value = [...working.peek(), s];
  try {
    for (let n = 0; n < 12; n++) { const r = await ask(s, 'sync'); if (!r.more) return; }
  } finally {
    working.value = working.peek().filter(x => x !== s);
    quietUntil[s] = Date.now() + MINUTES[s] * 60_000;
  }
};

/* ---------- Sending to Google ---------- */
export interface Sent { key: string; title: string; day: Day; endDay?: Day; time?: string; endTime?: string; note?: string }
const AHEAD = 120;
/** Pages other than the calendar that have dates to send. */
export const senders = () => everyPage().filter(p => p.dates && p.id !== 'calendar');
export const toSend = (from: Day, to: Day): Sent[] => {
  const out = new Map<string, Sent>();
  const add = (page: string, i: DateItem) => {
    const key = `${page}:${i.id}:${i.day}`;
    if (i.title.trim() && !i.id.startsWith('example:')) out.set(key, { key, title: `${i.done ? '✓ ' : ''}${i.title}`.slice(0, 900), day: i.day, endDay: i.endDay, time: i.time, endTime: i.endTime, note: i.note?.slice(0, 4000) });
  };
  for (const i of eventDates(from, to)) if (events.get(i.id)?.data.pushToGoogle) add('calendar', i);
  const chosen = setting('googleSend');
  for (const p of senders()) if (chosen.includes(p.id)) for (const i of p.dates!(from, to)) if (i.day >= from) add(p.id, i);
  return [...out.values()].sort((a, b) => a.day.localeCompare(b.day) || a.key.localeCompare(b.key)).slice(0, 1500);
};
const MARK = 'google-sent';
const send = async () => {
  if (!linkOn('google') || syncState.peek() !== 'ok' || Date.now() < pushAfter || working.peek().includes('google')) return;
  const from = today.peek(), to = addDays(from, AHEAD), items = toSend(from, to);
  if (!items.length && !status('google')?.info.pushed) return;
  const text = JSON.stringify([from, items]);
  const mark = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16)).join('');
  if (localStorage.getItem(MARK) === mark) return;
  pushAfter = Date.now() + 60_000;
  try {
    for (let n = 0; n < 10; n++) {
      const r = await ask('google', 'push', { items, from, to });
      if (r.busy) return;
      if (!r.more) { localStorage.setItem(MARK, mark); pushAfter = 0; return; }
    }
  } catch { /* said on the page; tried again in a minute */ }
};
let pushAfter = 0;

const tidy = () => {
  const pay = typedTwins(txs.all);
  const gym = gymTwins(workouts.all);
  if (!pay.length && !gym.length) return;
  queueMicrotask(() => {
    patchMany([
      ...pay.map(({ bank: b, typed: t }) => ({ id: b.id, data: { category: b.data.category ?? t.data.category, notes: [b.data.notes, t.data.notes].filter(Boolean).join(' · ') } })),
      ...gym.map(({ hevy: h, watch: w }) => ({ id: h.id, data: { minutes: h.data.minutes ?? w.data.minutes, kcal: h.data.kcal ?? w.data.kcal, hr: h.data.hr ?? w.data.hr, track: w.id.slice(7) } })),
    ]);
    if (pay.length) remove(...pay.map(p => p.typed.id));
    // Garmin still has it. Gone for good here, so it is not brought in again next time.
    if (gym.length) purge(...gym.map(g => g.watch.id));
  });
};
export const startLinks = () => {
  effect(tidy);
  let timer: ReturnType<typeof setTimeout> | undefined;
  effect(() => {
    revision.value; today.value; syncState.value; now.value;
    clearTimeout(timer);
    timer = setTimeout(() => void send(), 4000);
  });
  // Waiting for the tap in the Monzo app. The server looks for it too; this is so the screen changes at once.
  effect(() => {
    if (status('monzo')?.step !== 'approve') return;
    const t = setInterval(() => void syncNow(), 5000);
    return () => clearInterval(t);
  });
  effect(() => {
    const t = now.value;
    if (syncState.value !== 'ok' || document.hidden) return;
    for (const s of SERVICES) {
      const st = status(s);
      if (st?.step === 'on' && t - (st.at ?? 0) > MINUTES[s] * 60_000 && t > quietUntil[s]) queueMicrotask(() => void refresh(s).catch(() => {}));
    }
  });
};
