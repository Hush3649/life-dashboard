/** Setting up the desktop orb, on the Connections page. */
import { useEffect, useState } from 'preact/hooks';
import { attempt, confirmBox, toast } from '../core/ui';
import { canOrb, disconnect, invite, lookNow, orb } from './data';

const FILE = 'desktop-orb.ps1';
const command = (key: string) => `irm ${new URL(FILE, location.href.split('#')[0]).href} -OutFile "$env:TEMP\\${FILE}"; powershell -NoProfile -STA -ExecutionPolicy Bypass -File "$env:TEMP\\${FILE}"${key && ` -Invite ${key}`}`;
const copy = (line: string) => attempt(async () => { await navigator.clipboard.writeText(line); toast('Copied'); });

const SetUp = () => {
  const [line, setLine] = useState(''), [busy, setBusy] = useState(false);
  // While the line is waiting to be used, look often, so that this page says so when the orb arrives.
  useEffect(() => {
    if (!line) return;
    const t = setInterval(() => void lookNow().catch(() => {}), 4000), end = setTimeout(() => setLine(''), 10 * 60_000);
    return () => { clearInterval(t); clearTimeout(end); };
  }, [line]);
  if (!navigator.userAgent.includes('Windows')) return <p class="muted">Open this page on your Windows laptop to set it up.</p>;
  const make = async () => { setBusy(true); await attempt(async () => { const l = command(await invite()); setLine(l); void copy(l); }); setBusy(false); };
  return (
    <ol class="link-steps">
      <li>{line ? <><code class="desk-line">{line}</code><button type="button" class="btn" style={{ margin: '10px 4px 0 0' }} onClick={() => void copy(line)}>Copy it again</button></> : <button type="button" class="btn primary" disabled={busy} onClick={() => void make()}>Copy the set-up line</button>} It works once, for ten minutes. It downloads <a href={`./${FILE}`} target="_blank" rel="noreferrer">a script you can read</a>.</li>
      <li>Open <b>Windows PowerShell</b> from the Start menu, paste the line and press Enter.</li>
      <li>The orb appears at the top right of your desktop. Drag it where you like.</li>
    </ol>
  );
};
export const DesktopOrb = () => {
  const ready = canOrb(), o = orb.value;
  useEffect(() => { if (ready) void lookNow().catch(() => {}); }, [ready]);
  const off = async () => {
    if (await confirmBox({ title: 'Disconnect the desktop orb?', body: 'It removes itself from the laptop the next time it is online. Everything you wrote with it stays here.', yes: 'Disconnect', danger: true }) && await attempt(disconnect)) toast('Desktop orb disconnected');
  };
  if (!ready) return null;
  return (
    <section class="card settings link-card" data-link="orb">
      <h2>Desktop orb {o?.on && <span class={`link-state ${o.seen < 1500 ? 'on' : ''}`}>{o.seen < 1500 ? 'Connected' : 'Asleep or off'}</span>}</h2>
      <p>A small glass globe for your Windows desktop. Click it to open the dashboard. Right click it to write a note, a task, a diary line or something to buy, to see what is on, and to call the cat out.</p>
      {!o ? <p class="muted">Looking…</p> : !o.on ? <SetUp /> : <>
        <p class="muted">A window lights up for each thing left today, up to three. It can read a short summary of your dates, tasks, shopping list and anything you marked as important, and nothing else. What you write there is filed here when a dashboard is next open.</p>
        <details class="link-more"><summary>Update the orb</summary><p>Paste this into Windows PowerShell. It stays connected.</p><code class="desk-line">{command('')}</code><button type="button" class="btn" onClick={() => void copy(command(''))}>Copy the line</button></details>
        <button type="button" class="link" onClick={() => void off()}>Disconnect</button></>}
    </section>
  );
};
