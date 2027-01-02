/** In Settings: letting the cat out onto the Windows desktop. */
import { useState } from 'preact/hooks';
import { attempt, toast } from '../core/ui';
import { comeBack, connect, desk, helper, NEWEST, sendOut } from './desktop';
import { callIt } from './state';

const command = () => `irm ${new URL('desktop-cat.ps1', location.href.split('#')[0]).href} -OutFile "$env:TEMP\\desktop-cat.ps1"; powershell -NoProfile -ExecutionPolicy Bypass -File "$env:TEMP\\desktop-cat.ps1"`;
export const OnDesktop = () => {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  if (!navigator.userAgent.includes('Windows')) return null;
  const at = desk.value, him = callIt();
  const join = async () => { setBusy(true); if (await attempt(connect)) toast('Connected. Drag him out of the window.'); setBusy(false); };
  return (
    <div class="desk-cat">
      <h3>On your Windows desktop</h3>
      {at === 'out' ? <p>He is out on the desktop. Drag him back over this window, or <button type="button" class="link" onClick={() => void comeBack()}>call him in</button>.</p>
        : at === 'home' ? <p>Drag him out of this window and let go, or <button type="button" class="link" onClick={() => void sendOut()}>send him out</button>. Right click him out there for food, games and his rules.</p>
          : <p>He can live among your desktop icons: nap on them, climb, hide and now and then nudge one along. <button type="button" class="link" aria-expanded={open} onClick={() => setOpen(!open)}>Set it up</button></p>}
      {(at === 'none' ? open : helper.value < NEWEST) && <>
        {at !== 'none' && <p>There is a newer helper. Run the line below to change over.</p>}
        <ol class="link-steps">
          <li>Open <b>Windows PowerShell</b> from the Start menu, paste this line and press Enter. It downloads <a href="./desktop-cat.ps1" target="_blank" rel="noreferrer">a script you can read</a>, which starts with Windows, needs no administrator rights and stays on this computer.
            <code class="desk-line">{command()}</code>
            <button type="button" class="btn" onClick={() => void attempt(async () => { await navigator.clipboard.writeText(command()); toast('Copied'); })}>Copy the line</button></li>
          {at === 'none' && <li>When it says {him} is ready, connect. The browser may ask whether this site may reach apps on this device. Allow it.
            <button type="button" class="btn primary" disabled={busy} onClick={() => void join()}>{busy ? 'Connecting…' : 'Connect'}</button></li>}
        </ol>
      </>}
    </div>
  );
};
