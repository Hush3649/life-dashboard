/** The live links to Google Calendar, Garmin, Monzo and the smart meter. The work is done by supabase/functions/links; this is how the app talks to it. */
import { collection } from '../../core/store';
import { session, syncAvailable, syncNow } from '../../core/sync';
import type { Day } from '../../core/dates';

export type Service = 'google' | 'garmin' | 'monzo' | 'bright';
export interface GoogleCal { id: string; name: string; colour?: string; main: boolean; on: boolean }
/** Written by the server only. No record means the link was never set up. */
export interface LinkStatus {
  service: Service;
  /** signin: the person has to do something. approve: waiting for a tap in the Monzo app. */
  step: 'signin' | 'approve' | 'on';
  /** When it last brought something in. */
  at: number | null;
  error: string | null;
  expires: Day | null;
  info: { calendars?: GoogleCal[]; pushed?: number; /** The person allowed changes to their own events. */ canEdit?: boolean; back?: Day | null; done?: boolean; missed?: string[]; partial?: boolean };
}
const states = collection<LinkStatus>('link-status');
export const NAMES: Record<Service, string> = { google: 'Google Calendar', garmin: 'Garmin', monzo: 'Monzo', bright: 'Bright' };
export const SERVICES = Object.keys(NAMES) as Service[];
export const status = (s: Service): LinkStatus | undefined => { states.all; return states.get(`link:${s}`)?.data; };
export const linkOn = (s: Service) => status(s)?.step === 'on';

const ROOT = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/links`;
export const REDIRECT = `${ROOT}/callback`;
export const canLink = () => syncAvailable && !!session.value;
export interface Reply { url?: string; more?: boolean; changed?: number; busy?: boolean }
/** Asks the server to do something, then fetches whatever it wrote. Throws with a message fit to show. */
export const ask = async (service: Service, what: string, more: object = {}): Promise<Reply> => {
  const s = session.peek();
  if (!syncAvailable || !s) throw new Error('Sign in to the dashboard first.');
  let res: Response;
  try {
    res = await fetch(ROOT, {
      method: 'POST', body: JSON.stringify({ do: what, service, ...more }),
      headers: { 'content-type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_KEY as string, authorization: `Bearer ${s.access_token}` },
    });
  } catch { throw new Error('No connection. Try again when you are online.'); }
  const out = await res.json().catch(() => null);
  void syncNow();
  if (!res.ok || !out || out.error) throw new Error(out?.error ?? 'The server had a problem. Try again in a moment.');
  return out;
};
export const leave = (url?: string) => { if (!url) throw new Error('It is busy for a moment. Try again shortly.'); location.assign(url); };
export const signInAgain = async (service: Service) => leave((await ask(service, 'signin')).url);

/** Shows or hides one Google calendar. */
export const showCalendar = async (id: string, on: boolean) => {
  const r = await ask('google', 'calendars', { ids: (status('google')?.info.calendars ?? []).filter(c => (c.id === id ? on : c.on)).map(c => c.id) });
  if (r.busy) throw new Error('It is busy for a moment. Try again shortly.');
  await syncNow();
};
