// What is playing on the laptop, against a stand-in server and laptop. Run: node tests/browser/player.mjs [folder for screenshots]
// With PWSH set to a PowerShell program, the real helper script runs too, with only its Windows part stood in for.
// The server's own rules are tested in supabase/tests/player_test.sql.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { oneBoard } from './one-board.mjs';

const PORT = +(process.env.PORT ?? 4261), SITE = PORT - 1, shots = process.argv[2], PWSH = process.env.PWSH;
const user = { id: '00000000-0000-0000-0000-00000000000a', email: 'me@example.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2027-01-01T00:00:00Z' };
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const COVER = `data:image/jpeg;base64,${readFileSync(new URL('./cover.jpg', import.meta.url)).toString('base64')}`;
let p = null, waiting = null, pressed = []; // p: the connected laptop
const api = createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  const path = new URL(req.url, 'http://x').pathname, b = body ? JSON.parse(body) : {}, now = Date.now();
  const send = (code, data) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }); res.end(data === undefined ? '' : JSON.stringify(data)); };
  if (req.method === 'OPTIONS') return send(200);
  if (path === '/auth/v1/token') return send(200, { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, session_id: 's', exp: Math.floor(now / 1000) + 3600 })}.c2ln`, refresh_token: 'r', expires_in: 3600, token_type: 'bearer', user });
  if (path.endsWith('/am_i_signed_in')) return send(200, true);
  if (path.endsWith('/list_devices') || path.endsWith('/records')) return send(200, []);
  if (path.endsWith('/push_records')) return send(204);
  if (path.endsWith('/player_ask')) { waiting = { secret: b.secret, code: '482913' }; return send(200, waiting.code); }
  if (path.endsWith('/player_beat')) {
    if (waiting?.secret === b.secret) return send(200, { state: 'waiting' });
    if (p?.secret !== b.secret) return send(200, { state: 'gone' });
    if (b.programs) p.programs = b.programs;
    if (b.playing) Object.assign(p, { playing: b.playing, at: now, art: b.art ?? (p.key === b.playing.art ? p.art : null), key: b.playing.art });
    p.seen = now;
    const presses = p.presses; p.presses = [];
    return send(200, { state: 'on', watched: true, presses });
  }
  if (path.endsWith('/player_approve')) { const ok = waiting?.code === b.digits; if (ok) { p = { secret: waiting.secret, presses: [], seen: now }; waiting = null; } return send(200, ok); }
  if (path.endsWith('/player_now')) return send(200, !p ? { state: 'none' } : { state: 'on', seen: (now - p.seen) / 1000, age: (now - p.at) / 1000, playing: p.playing ?? null, ...(p.programs && { programs: p.programs }), artKey: p.key ?? null, ...(p.key !== b.have && { art: p.art ?? null }) });
  if (path.endsWith('/player_press')) { pressed.push(b); p?.presses.push(b); return send(200, !!p && (b.button !== 'open' || !!p.programs?.includes(b.app))); }
  if (path.endsWith('/player_remove')) { p = null; return send(200, true); }
  send(404, { message: path });
}).listen(PORT);

// The laptop: the real helper in a folder of its own, or a few lines that say what it would say.
const box = mkdtempSync('/tmp/laptop-'), stage = `${box}/playing.json`, done = `${box}/pressed.txt`;
const track = (app, title, artist, playing, more = {}) => ({ app, title, artist, album: '', playing, length: 224, at: 75, seek: true, next: true, previous: true, ...more });
let scene = [];
const folder = `${box}/home/Life dashboard programs`; let programs = [];
const show = list => { scene = list; writeFileSync(stage, JSON.stringify(list)); };
show([track('Spotify.exe', 'Night Drive Home', 'The Quiet Lamps', true), track('Chrome', 'How canals work – a history', 'Waterways Channel', false, { next: false, previous: false })]);
let helper, output = '', timer;
const startLaptop = () => {
  if (!PWSH) {
    void fetch(`http://localhost:${PORT}/rpc/player_ask`, { method: 'POST', body: JSON.stringify({ secret: 'stand-in' }) });
    let last = '';
    timer = setInterval(async () => {
      const shape = JSON.stringify(scene), names = { 'Spotify.exe': 'Spotify' };
      const r = await (await fetch(`http://localhost:${PORT}/rpc/player_beat`, { method: 'POST', body: JSON.stringify({ secret: 'stand-in', ...(shape !== last && { playing: { v: 1, art: scene.length ? 'k' : null, sessions: scene.map(s => ({ ...s, name: names[s.app] ?? s.app })) }, art: scene.length ? COVER : null }), programs }) })).json();
      if (r.state === 'on') last = shape;
      for (const x of r.presses ?? []) { if (x.button === 'play' || x.button === 'pause') scene = scene.map(s => (s.app === x.app ? { ...s, playing: x.button === 'play' } : s)); writeFileSync(done, `${existsSync(done) ? readFileSync(done) : ''}${x.button} ${x.app ?? ''} ${x.seconds ?? ''}\n`); }
    }, 300);
    return;
  }
  const source = readFileSync(new URL('../../public/laptop-media.ps1', import.meta.url), 'utf8');
  const fake = `
$Shortcut = Join-Path $Folder 'startup.lnk'
$Programs = '${folder}'
function Open-Shortcut($file) { Add-Content '${done}' "opened $($file.Name)" }
function Show-Programs { }
function Add-Startup { Set-Content $Shortcut 'x' }
function Start-Background { Start-Process '${PWSH}' -ArgumentList '-NoProfile', '-File', $Installed, '-Background' }
function Open-Media { }
function Get-Playing { Get-Content '${stage}' -Raw | ConvertFrom-Json | ForEach-Object { $_ } | ForEach-Object { @{ app = $_.app; title = $_.title; artist = $_.artist; album = $_.album; playing = $_.playing; length = $_.length; at = $_.at; seek = $_.seek; next = $_.next; previous = $_.previous; cover = 'yes' } } }
function Get-Cover($r) { '${COVER}' }
function Invoke-Press($p) {
  Add-Content '${done}' "$($p.button) $($p.app) $($p.seconds)"
  if ($p.button -in 'play', 'pause') { $all = @(Get-Content '${stage}' -Raw | ConvertFrom-Json | ForEach-Object { $_ }); foreach ($s in $all) { if ($s.app -eq $p.app) { $s.playing = $p.button -eq 'play' } }; Set-Content '${stage}' (ConvertTo-Json $all) }
}
`;
  const at = source.indexOf('#region Windows'), end = source.indexOf('#endregion');
  const made = (source.slice(0, at) + fake + source.slice(end)).replace(/\$Server = '.*'/, `$Server = 'http://localhost:${PORT}'`);
  mkdirSync(`${box}/home`, { recursive: true });
  writeFileSync(`${box}/laptop-media.ps1`, made);
  helper = spawn(PWSH, ['-NoProfile', '-File', `${box}/laptop-media.ps1`], { env: { ...process.env, HOME: `${box}/home`, XDG_DATA_HOME: `${box}/home` } });
  helper.stdout.on('data', d => { output += d; }); helper.stderr.on('data', d => { output += d; });
  helper.stdin.write('\n');
};

process.env.VITE_SUPABASE_URL = `http://localhost:${PORT}`;
process.env.VITE_SUPABASE_KEY = 'test';
const outDir = `/tmp/life-dashboard-player-test-${PORT}`;
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const site = await preview({ build: { outDir }, preview: { port: SITE, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const wait = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', e => errors.push(String(e)));
  await page.setBypassCSP(true); // the stand-in server is not in the security policy
  await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 2 });
  const until = async (f, what = f) => { for (let i = 0; i < 150; i++) { if (await (typeof f === 'string' ? page.evaluate(f) : f())) return; await wait(100); } assert.fail(`never true: ${what}\n${output}`); };
  const click = label => page.evaluate(t => { const b = [...document.querySelectorAll('button')].find(x => x.ariaLabel === t || x.textContent.trim() === t); if (!b) throw new Error(`no button ${t}`); b.click(); }, label);
  const shot = async (name, sel) => { if (shots) { await wait(600); await (sel ? await page.$(sel) : page).screenshot({ path: `${shots}/${name}.png` }); } };
  const did = () => (existsSync(done) ? readFileSync(done, 'utf8') : '');

  await page.goto(`http://localhost:${SITE}/#connections`);
  await page.waitForSelector('.sign-in');
  await page.type('input[type=email]', user.email); await page.type('input[type=password]', 'x'); await page.keyboard.press('Enter');
  await page.waitForSelector('[data-link=laptop] form');
  assert.equal((await fetch(`http://localhost:${SITE}/${await page.$eval('[data-link=laptop] a[download]', a => a.getAttribute('href'))}`)).status, 200, 'the helper can be downloaded');
  startLaptop();
  await until(() => !!waiting, 'the laptop asks for a code');
  if (PWSH) await until(() => /482 913/.test(output), 'the helper shows its code');
  await shot('connect', '[data-link=laptop]');
  await page.type('[data-link=laptop] input', '111111'); await click('Connect the laptop');
  await until(`/That code is not right/.test(document.body.innerText)`);
  await page.$eval('[data-link=laptop] input', e => e.select()); await page.type('[data-link=laptop] input', '482 913'); await click('Connect the laptop');
  await until(`/Playing: Night Drive Home/.test(document.querySelector('[data-link=laptop]').innerText)`);
  await shot('connected', '[data-link=laptop]');

  await page.evaluate(() => { location.hash = 'home'; });
  await oneBoard(page);
  await page.waitForSelector('.np img');
  assert.match(await page.$eval('.np', e => e.innerText.replace(/\s+/g, ' ')), /Now playing Spotify Night Drive Home The Quiet Lamps 1:\d\d 3:44 How canals work – a history Chrome/);
  await shot('card', '.np');
  await click('Pause'); await page.waitForSelector('.np [aria-label=Play]');
  await until(() => /pause Spotify.exe/.test(did()), 'the laptop paused');
  await wait(4500); assert(await page.$('.np [aria-label=Play]'), 'and it stays paused');
  await click('Next'); await click('Louder');
  await page.$eval('.np input[type=range]', e => { e.value = 120; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
  await until(() => /next Spotify.exe/.test(did()) && /louder/.test(did()) && /seek Spotify.exe 120/.test(did()), 'every button arrived');
  await click('Play How canals work – a history'); await until(() => /play Chrome/.test(did()), 'the other player too');
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.waitForSelector('.np'); assert.deepEqual(await page.$eval('.np', e => { const right = e.getBoundingClientRect().right; return [...e.querySelectorAll('*:not(.np-back)')].filter(x => x.getBoundingClientRect().right > right + 1).map(x => x.className); }), [], 'nothing sticks out on a phone'); await shot('phone', '.np');

  // Programs: what is in the laptop's folder can be a quick link, and only that.
  await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 2 });
  await page.waitForSelector('[aria-label="Add a quick link"]');
  mkdirSync(folder, { recursive: true }); for (const f of ['Word.lnk', 'Caf\u00e9 [1].url', 'notes.txt', 'run.bat']) writeFileSync(`${folder}/${f}`, 'x');
  programs = ['Café [1]', 'Word'];
  const link = n => page.evaluate(n => [...document.querySelectorAll('.quick-list .link-name')].find(x => x.textContent === n).closest('button').click(), n);
  const choices = () => page.$$eval('dialog optgroup[label*=laptop] option', l => l.map(o => o.textContent));
  await click('Add a quick link'); await click('Program'); await until(async () => (await choices()).length === 2, 'the programs are listed');
  assert.deepEqual(await choices(), ['Café [1]', 'Word']);
  for (const n of ['Café [1]', 'Word']) { if (!(await page.$('dialog select'))) { await click('Add a quick link'); await click('Program'); await until(async () => (await choices()).length === 2, 'listed again'); } await page.select('dialog select', `laptop:${encodeURIComponent(n)}`); await click('Save'); await wait(200); }
  await shot('programs', '.top-bar');
  await link('Word'); await until(`/Opening Word on your laptop/.test(document.body.innerText)`); await link('Café [1]');
  if (PWSH) await until(() => /opened Word.lnk/.test(did()) && /opened Café \[1\].url/.test(did()), 'the helper opened them'); else await until(() => /open Word/.test(did()), 'the laptop was asked');
  programs = ['Café [1]']; rmSync(`${folder}/Word.lnk`); await wait(6000);
  await link('Word'); await until(`/Word could not be opened/.test(document.body.innerText)`);
  if (PWSH) {
    // Running a newer file over a connected helper keeps the connection.
    const key = p.secret, again = spawn(PWSH, ['-NoProfile', '-File', `${box}/laptop-media.ps1`], { env: { ...process.env, HOME: `${box}/home`, XDG_DATA_HOME: `${box}/home` } });
    let said = ''; again.stdout.on('data', d => { said += d; }); again.stdin.write('\n'); await until(() => /still connected/.test(said), `the update: ${said}`);
    const seen = p.seen; await until(() => p.seen > seen + 1000, 'and it runs again'); assert.equal(p.secret, key); again.kill();
  }
  show([]); await until(`!document.querySelector('.np')`, 'the card goes when nothing is open');

  await page.evaluate(() => { location.hash = 'connections'; });
  await until(`/Nothing is playing/.test(document.querySelector('[data-link=laptop]')?.innerText)`);
  await page.evaluate(() => document.querySelector('[data-link=laptop] .link').click()); await wait(200);
  await page.evaluate(() => [...document.querySelectorAll('dialog')].at(-1).querySelector('.danger').click());
  await page.waitForSelector('[data-link=laptop] form');
  if (PWSH) { await until(() => !existsSync(`${box}/home/LifeDashboardMedia`), 'the helper removed itself'); assert(existsSync(folder), 'and left the shortcuts alone'); }
  assert.deepEqual(errors, []);
  console.log(`ok${PWSH ? ', with the real helper' : ''}`);
} finally {
  if (process.env.SHOW) console.log(output, existsSync(done) ? readFileSync(done, 'utf8') : '');
  clearInterval(timer); helper?.kill();
  await browser.close(); await site.close(); api.closeAllConnections(); api.close();
}
