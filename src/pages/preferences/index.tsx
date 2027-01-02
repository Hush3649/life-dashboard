import { NIGHTS } from '../../core/nights';
import { useEffect, useRef, useState } from 'preact/hooks';
import { allPages, definePage } from '../../core/registry';
import { Icon } from '../../core/icons';
import { currentPins, DEFAULTS, setSetting, setting } from '../../core/settings';
import { makeBackup, parseBackup, restoreBackup, type Backup } from '../../core/backup';
import { saveFile } from '../../core/download';
import { changePassword, deviceName, lastSync, listDevices, session, signOut, signOutDevice, syncAvailable, syncError, syncNow, syncState, unsentCount, type Device } from '../../core/sync';
import { fmtStamp, today } from '../../core/dates';
import { clearFocus, route } from '../../core/nav';
import { addFile, files } from '../../core/files';
import { ANIMAL, COATS, sheetOf } from '../../creature/state';
import { OnDesktop } from '../../creature/OnDesktop';
import { editingSidebar } from '../../shell/sections';
import { Televisions } from './Tv';
import { attempt, confirmBox, Dialog, Field, FileImage, PageHead, Segmented, toast, Toggle } from '../../core/ui';

const ACCENTS = ['#f2b066', '#ff9d5c', '#e8c547', '#6fcf7c', '#4fc4cf', '#6fa8ff', '#b08cff', '#f08ad8'];

const Devices = () => {
  const [list, setList] = useState<Device[] | null>(null);
  const [error, setError] = useState('');
  const load = () => listDevices().then(l => { setList(l); setError(''); }, e => setError(navigator.onLine ? e.message : 'Connect to the internet to see your devices.'));
  useEffect(() => { void load(); }, []);
  if (error) return <p class="error">{error}</p>;
  if (!list) return <p class="muted">Looking…</p>;
  return (
    <ul class="devices">{list.map(d => (
      <li key={d.id}><div><b>{deviceName(d.user_agent)}</b><small>{d.this_one ? 'This device' : `Last seen ${fmtStamp(+new Date(d.last_seen))}`}, signed in {fmtStamp(+new Date(d.signed_in))}</small></div>
        {!d.this_one && <button type="button" class="btn" onClick={async () => {
          if (await confirmBox({ title: `Sign out ${deviceName(d.user_agent)}?`, body: 'It loses access straight away, and its copy of your data is removed the next time it connects.', yes: 'Sign out', danger: true }) && await attempt(() => signOutDevice(d.id))) { toast('Signed out'); void load(); }
        }}>Sign out</button>}</li>
    ))}</ul>
  );
};
const Account = () => {
  const [pass, setPass] = useState('');
  if (!syncAvailable) return <p class="muted">This copy keeps everything on this device only. Syncing between your phone and desktop comes with the hosted app.</p>;
  if (!session.value) return syncState.value === 'offline'
    ? <p class="muted">You are offline. Changes are saved here and will sync when you reconnect.</p>
    : null;
  return (
    <>
      <p>{session.value.user.email}<br /><small>{syncState.value === 'error' ? `Sync problem: ${syncError.value}` : syncState.value === 'offline' ? 'Offline. Changes will sync when you reconnect.' : lastSync.value ? `Last synced ${fmtStamp(lastSync.value)}` : 'Syncing…'}</small></p>
      <div class="buttons"><button type="button" class="btn" disabled={syncState.value === 'syncing'} onClick={() => void syncNow()}>Sync now</button>
        <button type="button" class="btn" onClick={async () => {
          await syncNow();
          const n = unsentCount();
          if (await confirmBox({ title: 'Sign out of this device?', body: n ? `${n} changes have not been sent and will be lost. Connect to the internet first to keep them.` : 'Your data is removed from this device and stays safe in your account.', yes: n ? 'Sign out and lose them' : 'Sign out', danger: !!n })) await attempt(signOut);
        }}>Sign out</button></div>
      <h3>Signed-in devices</h3><Devices />
      <h3>TV</h3><Televisions />
      <details><summary>Change password</summary>
        <form class="add-bar" onSubmit={async e => { e.preventDefault(); if (await attempt(() => changePassword(pass))) { setPass(''); toast('Password changed'); } }}>
          <input type="password" minLength={12} required autocomplete="new-password" aria-label="New password" placeholder="At least 12 characters" value={pass} onInput={e => setPass(e.currentTarget.value)} /><button class="btn">Change</button></form></details>
    </>
  );
};
const BackupBox = () => {
  const [found, setFound] = useState<Backup | null>(null);
  const [busy, setBusy] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const save = async () => {
    setBusy(true);
    await attempt(async () => {
      const { backup, missing } = await makeBackup();
      await saveFile(`life-dashboard-${today.peek()}.json`, JSON.stringify(backup), 'application/json');
      toast(missing ? `Backup made, but ${missing} attached files could not be reached and are not in it.` : 'Backup made');
    });
    setBusy(false);
  };
  const bring = async (how: 'merge' | 'replace') => {
    const b = found!;
    setFound(null);
    if (how === 'replace' && !(await confirmBox({ title: 'Replace everything?', body: 'Your dashboard goes back to how it was in the backup. Anything added since moves to recently deleted.', yes: 'Replace', danger: true }))) return;
    await attempt(async () => { const n = await restoreBackup(b, how); toast(n ? `${n} items restored` : 'Nothing to restore: you already have it all'); });
  };
  const count = found?.records.filter(r => !r.deletedAt && !notCounted(r.kind)).length ?? 0;
  return (
    <>
      <p class="muted">The file holds everything, including attachments. It is not locked, so keep it somewhere private.</p>
      <div class="buttons"><button type="button" class="btn primary" disabled={busy} onClick={() => void save()}><Icon of="save" size={14} />{busy ? 'Making it…' : 'Download a backup'}</button>
        <button type="button" class="btn" onClick={() => pick.current?.click()}>Restore from a backup</button>
        <input ref={pick} type="file" accept=".json,application/json" hidden aria-label="Backup file" onChange={e => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void attempt(async () => setFound(parseBackup(await f.text()))); }} /></div>
      {found && <Dialog title="Restore this backup?" onClose={() => setFound(null)}>
        <p>Made {fmtStamp(+new Date(found.savedAt))}, with {count} {count === 1 ? 'item' : 'items'}.</p>
        <footer><button type="button" class="btn" onClick={() => void bring('replace')}>Replace everything</button><button type="button" class="btn primary" onClick={() => void bring('merge')}>Bring back what is missing</button></footer>
      </Dialog>}
    </>
  );
};
const BannerPicture = () => {
  const pick = useRef<HTMLInputElement>(null);
  const id = setting('bannerPicture');
  return (
    <div class="set"><span>Your picture<small>Wide ones work best, such as 2580 by 552</small></span>
      <div class="buttons">{id && <FileImage id={id} alt="Your banner" class="banner-thumb" />}
        <button type="button" class="btn" onClick={() => pick.current?.click()}>{id ? 'Change' : 'Choose a picture'}</button></div>
      <input ref={pick} type="file" accept="image/*" hidden aria-label="Banner picture" onChange={e => {
        const f = e.currentTarget.files?.[0]; e.currentTarget.value = '';
        if (f) void attempt(async () => { const next = await addFile(f); setSetting('bannerPicture', next); if (id) files.remove(id); });
      }} /></div>
  );
};
const notCounted = (kind: string) => ['setting', 'notice-state', 'checkin', 'file'].includes(kind);

const Page = () => {
  const pins = currentPins();
  const focus = route.value.focus;
  const sync = useRef<HTMLElement>(null), cat = useRef<HTMLElement>(null);
  useEffect(() => { if (focus) { clearFocus(); (focus === 'cat' ? cat : sync).current?.scrollIntoView(); } }, [focus]);
  const accent = setting('accent');
  return (
    <>
      <PageHead title="Settings" />
      <section class="card settings"><h2>Appearance</h2>
        <div class="set"><span>Theme</span><Segmented label="Theme" value={setting('mode')} set={v => setSetting('mode', v)} options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'system', label: 'System' }]} /></div>
        <fieldset class="nights"><legend>Night</legend>{NIGHTS.map(n => <button type="button" key={n.id} data-of={n.id} aria-pressed={setting('night') === n.id} onClick={() => setSetting('night', n.id)}><i />{n.name}</button>)}
          <button type="button" data-of="real" aria-pressed={setting('night') === 'real'} onClick={() => setSetting('night', 'real')}><i />Match the weather</button></fieldset>
        <div class="set"><span>Home banner</span><Segmented label="Home banner" value={setting('banner')} set={v => setSetting('banner', v)} options={[{ value: 'map', label: 'Map' }, { value: 'street', label: 'Street' }, { value: 'own', label: 'My picture' }, { value: 'none', label: 'Off' }]} /></div>
        {setting('banner') === 'own' && <BannerPicture />}
        <div class="set"><span>Accent colour</span><div class="swatches">
          <button type="button" class="swatch auto" aria-pressed={!accent} onClick={() => setSetting('accent', '')}>Default</button>
          {ACCENTS.map(a => <button type="button" key={a} class="swatch" style={{ background: a }} aria-label={`Accent ${a}`} aria-pressed={accent === a} onClick={() => setSetting('accent', a)} />)}
          <input type="color" aria-label="Your own accent colour" value={accent || '#f2b066'} onChange={e => setSetting('accent', e.currentTarget.value)} /></div></div>
        <div class="set"><span>Font</span><Segmented label="Font" value={setting('font')} set={v => setSetting('font', v)} options={[{ value: 'clean', label: 'Clean' }, { value: 'mono', label: 'Mono' }]} /></div>
        <label class="set"><span>Text size</span><span class="slide"><input type="range" min={85} max={140} step={5} value={setting('textSize')} onChange={e => setSetting('textSize', +e.currentTarget.value)} /><output>{setting('textSize')}%</output></span></label>
        <label class="set"><span>Corner roundness</span><span class="slide"><input type="range" min={0} max={20} step={2} value={setting('corners')} onChange={e => setSetting('corners', +e.currentTarget.value)} /><output>{setting('corners')}</output></span></label>
        <div class="set"><span>Lists</span><Segmented label="Lists" value={setting('rows')} set={v => setSetting('rows', v)} options={[{ value: 'compact', label: 'Compact' }, { value: 'roomy', label: 'Roomy' }]} /></div>
        <Toggle label="Reduce motion" on={setting('reduceMotion')} set={v => setSetting('reduceMotion', v)} />
        <Toggle label="High contrast" on={setting('highContrast')} set={v => setSetting('highContrast', v)} />
        <button type="button" class="link" onClick={() => { for (const k of ['mode', 'night', 'banner', 'accent', 'font', 'textSize', 'corners', 'reduceMotion', 'highContrast'] as const) setSetting(k, DEFAULTS[k]); }}>Put the appearance back to default</button>
      </section>
      <section class="card settings" ref={cat}><h2>Your {ANIMAL}</h2>
        <Field label="Name"><input value={setting('creatureName')} maxLength={24} placeholder="Not named yet" onChange={e => setSetting('creatureName', e.currentTarget.value.trim())} /></Field>
        <fieldset><legend>Coat</legend><div class="coats">{COATS.map(c => (
          <button type="button" key={c.id} aria-pressed={setting('creatureCoat') === c.id} onClick={() => setSetting('creatureCoat', c.id)}><i style={{ backgroundImage: `url(${sheetOf(c.id)})` }} />{c.name}</button>
        ))}</div></fieldset>
        <Toggle label="Give me room" hint="It sleeps at home and stays off your other pages. Right click it, or press and hold on a phone, to feed it or play." on={setting('creatureRoom')} set={v => setSetting('creatureRoom', v)} />
        <OnDesktop />
      </section>
      <section class="card settings"><h2>Layout</h2>
        <Field label="Your name"><input value={setting('name')} placeholder="Used in the greeting" onChange={e => setSetting('name', e.currentTarget.value.trim())} /></Field>
        <Field label="Page to open on start"><select value={setting('startPage')} onChange={e => setSetting('startPage', e.currentTarget.value)}>{allPages().map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></Field>
        <fieldset><legend>Pages within reach</legend><p class="muted small">All four are at the top of the sidebar. The bar on a phone has the first three, then Find and All pages.</p><div class="row">{pins.map((id, i) => (
          <select key={i} aria-label={`Within reach, place ${i + 1}`} value={id} onChange={e => { const v = e.currentTarget.value, next = [...pins]; const j = next.indexOf(v); if (j >= 0) next[j] = id; next[i] = v; setSetting('pins', next); }}>{allPages().map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select>
        ))}</div></fieldset>
        <div class="set"><span>Sidebar<small>Sections, order and size</small></span><button type="button" class="btn" onClick={() => { editingSidebar.value = true; }}>Edit the sidebar</button></div>
      </section>
      <section class="card settings" ref={sync}><h2>Account and sync</h2><Account /></section>
      <section class="card settings"><h2>Backup</h2><BackupBox /></section>
    </>
  );
};
export default definePage({ id: 'preferences', title: 'Settings', icon: 'gear', group: 'system', position: 2, keywords: 'appearance theme dark light accent font backup restore devices sign out sync accessibility tv television fire stick', component: Page });
