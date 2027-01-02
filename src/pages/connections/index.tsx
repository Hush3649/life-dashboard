import './style.css';
import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { definePage, type Notice } from '../../core/registry';
import { addDays, daysBetween, fmtFull, fmtStamp, relativeIn, today } from '../../core/dates';
import { setSetting, setting } from '../../core/settings';
import { syncNow } from '../../core/sync';
import { attempt, confirmBox, Field, PageHead, toast, Toggle } from '../../core/ui';
import { ask, canLink, leave, signInAgain, NAMES, REDIRECT, SERVICES, status, type LinkStatus, type Service } from './data';
import { LaptopMedia } from '../../player/connect';
import { DesktopOrb } from '../../orb/connect';
import { refresh, senders, startLinks, working } from './live';

const ICON = 'link';

const Out = ({ to, children }: { to: string; children: ComponentChildren }) => <a href={to} target="_blank" rel="noreferrer">{children}</a>;
const Copy = ({ text }: { text: string }) => (
  <span class="copy-line"><code>{text}</code><button type="button" class="btn" onClick={() => void attempt(async () => { await navigator.clipboard.writeText(text); toast('Copied'); })}>Copy</button></span>
);

const KeyForm = ({ service, names, button, months, stay = !!months, done }: { service: Service; names: [string, string] | [string]; button: string; months?: boolean; /** There is no sign-in page to go to next. */ stay?: boolean; done?: () => void }) => {
  const [id, setId] = useState('');
  const [key, setKey] = useState('');
  const [days, setDays] = useState(365);
  const [busy, setBusy] = useState(false);
  const save = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    await attempt(async () => {
      const r = await ask(service, 'keys', { id: id.trim(), key: key.trim(), ...(months && { expires: addDays(today.peek(), days) }) });
      if (r.busy) throw new Error('It is busy for a moment. Try again shortly.');
      setId(''); setKey('');
      if (!stay) return leave(r.url);
      toast(`${NAMES[service]} is connected`);
      done?.();
      void refresh(service).catch(() => {});
    });
    setBusy(false);
  };
  return (
    <form onSubmit={save} class="key-form" autocomplete="off">
      {names.length === 2 && <Field label={names[0]}><input required value={id} onInput={e => setId(e.currentTarget.value)} autocomplete="off" spellcheck={false} /></Field>}
      <Field label={names.at(-1)!}><input type="password" required value={key} onInput={e => setKey(e.currentTarget.value)} autocomplete="off" /></Field>
      {months && <Field label="It lasts"><select value={days} onChange={e => setDays(+e.currentTarget.value)}><option value={365}>1 year</option><option value={180}>180 days</option><option value={90}>90 days</option><option value={30}>30 days</option></select></Field>}
      <button class="btn primary" disabled={busy}>{busy ? 'Checking…' : button}</button>
    </form>
  );
};
const SETUP: Record<Service, (done: () => void) => ComponentChildren> = {
  google: () => (
    <ol class="link-steps">
      <li><Out to="https://console.cloud.google.com/auth/overview/personal">Open Google's personal app page</Out>, signed in as the account your calendar is in. Choose <b>Web application</b> and add this as an authorised redirect URI, then press Continue. <Copy text={REDIRECT} /></li>
      <li>Google shows a client ID and a client secret, once. Keep that window open.</li>
      <li><Out to="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com">Switch on the Google Calendar API</Out> for the same project.</li>
      <li>Paste both here, and tick all the calendar boxes when Google asks. <KeyForm service="google" names={['Client ID', 'Client secret']} button="Sign in with Google" /></li>
    </ol>
  ),
  garmin: () => (
    <ol class="link-steps">
      <li><Out to="https://connect.garmin.com/app/settings/personalApiToken">Open your Garmin key page</Out>, press <b>Create Key</b> and choose the longest time offered.</li>
      <li>Garmin shows the key once. Paste it here. <KeyForm service="garmin" names={['Garmin key']} button="Connect Garmin" months /></li>
    </ol>
  ),
  monzo: () => (
    <ol class="link-steps">
      <li><Out to="https://developers.monzo.com/">Open Monzo for developers</Out> and sign in. Monzo emails you a link, then asks you to approve in the app.</li>
      <li>Under Clients, make a <b>New OAuth Client</b>. Call it Life dashboard, set Confidentiality to <b>Confidential</b>, and use this redirect URL. <Copy text={REDIRECT} /></li>
      <li>Paste its client ID and secret here. Monzo emails you once more, and then you approve it in the Monzo app. It is finished when this says Connected. <KeyForm service="monzo" names={['Client ID', 'Client secret']} button="Sign in with Monzo" /></li>
    </ol>
  ),
  bright: done => (
    <ol class="link-steps">
      <li>Get the free Bright app, by Hildebrand, for <Out to="https://play.google.com/store/apps/details?id=uk.co.hildebrand.brightionic">Android</Out>. Make an account with a password you use nowhere else.</li>
      <li>Add your meter in the app and wait until it shows some use. It can take a day or more.</li>
      <li>Type the same email and password here. <KeyForm service="bright" names={['Bright email', 'Bright password']} button="Connect smart meter" stay done={done} /></li>
    </ol>
  ),
};
const WHAT: Record<Service, string> = {
  google: 'Shows your Google events in the calendar here, and sends the ones you choose the other way.',
  garmin: 'Brings in workouts, steps, sleep and weight. Planned workouts tick themselves off when you have done them.',
  monzo: 'Brings in payments, your balance and your pots. It can look, and the dashboard never asks it to move money.',
  bright: 'Brings in the electricity and gas your smart meter measured, and about what it cost. It works with E.ON and every other supplier.',
};
const SAFE: Record<Service, string> = {
  google: 'What you send goes into its own calendar, called Life dashboard. It changes your other events only when you edit or delete them here.',
  garmin: 'The key can only read.',
  monzo: 'You can also keep importing statement files. The same payment is never counted twice.',
  bright: 'It only reads. Bright has no separate key, so your Bright password is kept on the server, where no web page can read it.',
};

const GoogleOptions = ({ st }: { st: LinkStatus }) => {
  const [busy, setBusy] = useState(false);
  const cals = st.info.calendars ?? [], chosen = setting('googleSend');
  const pick = async (id: string, on: boolean) => {
    setBusy(true);
    await attempt(async () => {
      const r = await ask('google', 'calendars', { ids: cals.filter(c => (c.id === id ? on : c.on)).map(c => c.id) });
      if (r.busy) throw new Error('It is busy for a moment. Try again shortly.');
      await syncNow();
    });
    setBusy(false);
  };
  return (
    <>
      <fieldset disabled={busy}><legend>Show here</legend>{cals.map(c => <Toggle key={c.id} label={c.name} on={c.on} set={on => void pick(c.id, on)} />)}</fieldset>
      <fieldset><legend>Change your Google events here</legend>
        {st.info.canEdit ? <p class="muted">On. Open one in the calendar to edit, rename or delete it.</p>
          : <><p class="muted">Off. Google will ask you to sign in again and tick one more box, so you can edit, rename and delete them from your calendar here.</p><div class="buttons"><button type="button" class="btn" onClick={() => void attempt(() => signInAgain('google'))}>Allow changes</button></div></>}
      </fieldset>
      <fieldset><legend>Send to Google</legend>
        <Toggle label="New calendar events" hint="You can still choose for each one" on={setting('googleNewEvents')} set={v => setSetting('googleNewEvents', v)} />
        {senders().map(p => <Toggle key={p.id} label={p.title} on={chosen.includes(p.id)} set={v => setSetting('googleSend', v ? [...chosen, p.id] : chosen.filter(x => x !== p.id))} />)}
        <p class="muted">These go into a Google calendar called Life dashboard, for the next four months. Change them here, not there. Ones with a time remind your phone 30 minutes before.</p>
      </fieldset>
    </>
  );
};
const Link = ({ service }: { service: Service }) => {
  const st = status(service), busy = working.value.includes(service);
  const [again, setAgain] = useState(false);
  const typed = service === 'garmin' || service === 'bright';
  const signIn = () => void attempt(async () => leave((await ask(service, 'signin')).url));
  const off = async () => {
    const body = service === 'google' ? 'Your Google events leave this calendar. Anything already sent to Google stays there.' : 'What it has already brought in stays here. Nothing new will arrive.';
    if (await confirmBox({ title: `Disconnect ${NAMES[service]}?`, body, yes: 'Disconnect', danger: true })) await attempt(async () => {
      if ((await ask(service, 'off')).busy) throw new Error('It is busy for a moment. Try again shortly.');
      await syncNow(); toast(`${NAMES[service]} disconnected`);
    });
  };
  const line = !st ? null : st.step === 'on' ? (busy ? 'Updating…' : st.at ? `Updated ${fmtStamp(st.at)}` : 'Connected') : st.step === 'approve' ? 'Not connected yet. Open the Monzo app on your phone and approve the request there. This changes by itself when you have.' : 'Waiting for you';
  return (
    <section class="card settings link-card" data-link={service}>
      <h2>{service === 'bright' ? 'Smart meter' : NAMES[service]} {st && <span class={`link-state ${st.step}`}>{st.step === 'on' ? 'Connected' : st.step === 'approve' ? 'Nearly there' : 'Needs you'}</span>}</h2>
      <p>{WHAT[service]} {SAFE[service]}</p>
      {line && <p class="muted" role="status">{line}{st?.step === 'on' && st.expires && `. Needs renewing by ${fmtFull(st.expires)}`}</p>}
      {st?.error && <p class="error">{st.error}</p>}
      {st?.step === 'on' && service === 'garmin' && !st.info.done && <p class="muted">Fetching two years of history{st.info.back ? `, back to ${fmtFull(st.info.back)} so far` : ''}.</p>}
      {st?.step === 'on' && service === 'garmin' && !!st.info.missed?.length && <p class="notice">Garmin sent {st.info.missed.join(' and ')} in a form the dashboard could not read. Ask Claude to look at it.</p>}
      {st?.step === 'on' && st.info.partial && <p class="notice">Monzo only allowed the last 90 days. Import a statement file for anything older.</p>}
      {st?.step === 'on' && service === 'bright' && !st.info.done && <p class="muted">Fetching 13 months of history{st.info.back ? `, back to ${fmtFull(st.info.back)} so far` : ''}.</p>}
      {!st || again || (typed && st.step === 'signin')
        ? SETUP[service](() => setAgain(false))
        : <div class="buttons">
          {st.step === 'signin' && <button type="button" class="btn primary" onClick={signIn}>Sign in to {NAMES[service]}</button>}
          {st.step === 'on' && <button type="button" class="btn" disabled={busy} onClick={() => void attempt(() => refresh(service))}>Update now</button>}
          {(st.step === 'signin' || typed) && <button type="button" class="btn" onClick={() => setAgain(true)}>{service === 'garmin' ? 'Use a new key' : service === 'bright' ? 'Change the sign-in' : 'Use different keys'}</button>}
        </div>}
      {st?.step === 'on' && service === 'google' && <GoogleOptions st={st} />}
      {st && <button type="button" class="link" onClick={() => void off()}>Disconnect</button>}
    </section>
  );
};
const Page = () => (
  <>
    <PageHead title="Connections" />
    {canLink() ? <>{SERVICES.map(s => <Link key={`${s}${status(s)?.expires ?? ''}`} service={s} />)}<LaptopMedia /><DesktopOrb /></>
      : <p class="muted">Connections need the online dashboard. Sign in, or reconnect to the internet, to set them up.</p>}
  </>
);
const notices = (): Notice[] => SERVICES.flatMap(s => {
  const st = status(s), t = today.value;
  if (st?.step === 'approve') return [{ key: 'monzo:approve', title: 'Approve the dashboard in your Monzo app', body: 'Monzo is not connected until you do', since: t }];
  if (!st?.at) return [];
  if (st.step === 'signin') return [{ key: `${s}:signin:${st.at}`, title: `${NAMES[s]} needs you to sign in again`, body: st.error ?? undefined, since: t }];
  const left = st.expires ? daysBetween(t, st.expires) : 99, lead = s === 'garmin' ? 14 : 7;
  return st.expires && left <= lead ? [{ key: `${s}:renew:${st.expires}`, title: `Renew your ${NAMES[s]} connection`, body: left < 0 ? 'It has run out' : `It runs out ${relativeIn(st.expires, t)}`, since: addDays(st.expires, -lead) }] : [];
});

startLinks();
export default definePage({
  id: 'connections', title: 'Connections', icon: ICON, group: 'system', position: 1, component: Page, notices,
  keywords: 'google calendar garmin monzo bright smart meter energy bank watch live link sync connect key api laptop media music player spotify now playing',
  kinds: { 'link-status': { label: 'Connection', title: (d: LinkStatus) => NAMES[d.service] ?? 'Connection', hidden: true } },
});
