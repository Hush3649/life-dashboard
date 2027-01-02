// The desktop orb on a real Windows desktop, pressed with the real mouse, against a stand-in for the server and for the cat's helper.
// Windows only, for a spare machine: .github/workflows/desktop-orb.yml runs it. node tests/desktop/orb.mjs <folder for pictures>
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const shots = resolve(process.argv[2] ?? 'pictures'), box = join(tmpdir(), 'life-orb-test'), PORT = 4271, SERVER = `http://127.0.0.1:${PORT}`;
rmSync(box, { recursive: true, force: true }); mkdirSync(shots, { recursive: true }); mkdirSync(box, { recursive: true });
const wait = ms => new Promise(r => setTimeout(r, ms));
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const line = (t, on, more = {}) => ({ t, p: 'todo', d: on, id: t, on, ...more });
const glance = { v: 1, made: Date.now() - 1000, cat: 'Negan', night: 'rain', accent: '', calm: false,
  days: [line('Return the library books', day(-2), { tick: true, must: true }), line('Dentist', day(0), { p: 'calendar', at: '14:30' }), line('Council tax', day(0), { p: 'finance', tick: true, must: true }), line('5 km easy run', day(0), { p: 'fitness', tick: true }), line('Caf\u00e9 with Sam', day(1), { p: 'calendar', at: '11:00' }), line('Car insurance renewal', day(4), { p: 'renewals' })],
  tasks: [{ t: 'Fix the shelf', p: 'todo', d: '', id: 'a', tick: true }, { t: 'Book the MOT', p: 'todo', d: '', id: 'b', tick: true, due: day(6) }], shopping: [{ t: 'Oat milk', p: 'shopping', d: '', id: 's', tick: true }], keep: [{ t: 'Boiler reference 4417 302', p: 'notes', d: '', id: 'k' }] };
let at = 5.5, online = true, gone = false, secret = null, got = [];
const server = createServer(async (q, r) => {
  let text = ''; for await (const c of q) text += c; const b = JSON.parse(text || '{}'), name = q.url.split('/').pop();
  if (!online) return q.socket.destroy();
  const answer = name === 'orb_join' ? b.invite === 'good' && !!(secret = b.secret) : gone || b.secret !== secret ? { state: 'gone' } : name === 'orb_add' ? (got.push(...b.items), { state: 'on' }) : { state: 'on', at, ...(b.have !== at && { glance }) };
  r.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }); r.end(JSON.stringify(answer));
}).listen(PORT, '127.0.0.1');
let catOut = false; const catHeard = [];
const cat = createServer((q, r) => { catHeard.push([q.url, q.headers.origin, q.headers.host]); if (q.url === '/out') catOut = true; if (q.url === '/home') catOut = false; r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ v: 1, out: catOut, fed: 0 })); }).listen(47315, '127.0.0.1');

const PS = ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File'];
const hand = spawn('powershell.exe', [...PS, 'tests/desktop/hand.ps1'], { stdio: ['pipe', 'pipe', 'inherit'] });
const lines = createInterface({ input: hand.stdout })[Symbol.asyncIterator]();
const do_ = async (...w) => { hand.stdin.write(`${w.join('|')}\n`); const { value } = await lines.next(); assert.equal(value, 'ok', w.join(' ')); };
const photo = n => do_('photo', join(shots, `${n}.jpg`));
let last = null; const now = () => { const f = join(box, 'trial.json'); if (!existsSync(f)) return (last &&= Date.now() - last.read < 1500 ? last : null); try { last = { ...JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, '')), read: Date.now() }; } catch { /* It is just being written: as it was a moment ago. */ } return last; };
const problems = () => (existsSync(join(box, 'problems.txt')) ? readFileSync(join(box, 'problems.txt'), 'utf8') : '');
const until = async (what, f, ms = 12000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(100)) { const v = await f(); if (v) return v; } throw new Error(`never: ${what} ${JSON.stringify(now())}`); };
const press = async ([x, y]) => { await do_('move', x, y); await wait(120); await do_('press'); await wait(60); await do_('release'); await wait(200); };
const button = async name => { await wait(800); return press((await until(`button ${name}`, () => now()?.at[name] && now())).at[name]); }; // where things are is written down every 0.7 seconds
const openPanel = async () => { const s = now(); if (s.open) return; await do_('move', ...s.orb); await wait(100); await do_('menu'); await until('the panel opens', () => now()?.open && Object.keys(now().at).length > 5); await wait(700); };
// The bare desktop, in front: windows away, any message of the spare machine's own closed, and a click on the wallpaper
const bare = async () => { await do_('bare'); await wait(700); await press([250, 110]); };
const type = async t => { await do_('keys', t); await wait(300); };

// The key is made the way the set-up makes it
secret = 'f'.repeat(64);
spawn('powershell.exe', ['-NoProfile', '-Command', `ConvertTo-SecureString '${secret}' -AsPlainText -Force | ConvertFrom-SecureString | Set-Content '${join(box, 'key.txt')}' -Encoding Ascii`], { stdio: 'inherit' }).on('exit', () => {});
await until('the key', () => existsSync(join(box, 'key.txt')), 60000); await wait(500);
const start = () => spawn('powershell.exe', [...PS, 'public/desktop-orb.ps1', '-Background', '-Trial', '-Folder', box, '-Server', SERVER], { stdio: 'inherit' });
let orb = start();
const browser = await puppeteer.launch({ headless: false, executablePath: process.env.CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', defaultViewport: null, args: ['--no-first-run', '--window-position=40,40', '--window-size=700,520'] });
try {
  const [page] = await browser.pages(); await page.setContent('<title>Home \u00b7 Life</title><body style="background:#223">The dashboard'); 
  await do_('bare'); await wait(600); await do_('keys', '{ENTER}'); await wait(400); await bare();
  await until('the orb is there', () => now() || (orb.exitCode !== null && Promise.reject(new Error('it stopped'))), 40000);
  let s = await until('it has read the summary', () => /left for today/.test(now()?.sum) && now()); assert.equal(s.sum, '4 left for today'); await until('in sight on the bare desktop', () => now().above === true);
  for (const l of ['night', 'dawn', 'day', 'dusk']) { writeFileSync(join(box, 'light.txt'), l); await wait(1600); await photo(`01-${l}`); }
  writeFileSync(join(box, 'light.txt'), 'night');
  // Dragged, and still there next time
  const to = [420, 300]; await do_('move', ...s.orb); await wait(100); await do_('press'); await wait(100);
  for (let i = 1; i <= 12; i++) { await do_('move', Math.round(s.orb[0] + (to[0] - s.orb[0]) * i / 12), Math.round(s.orb[1] + (to[1] - s.orb[1]) * i / 12)); await wait(25); }
  await do_('release'); await until('it was dragged', () => Math.abs(now().orb[0] - to[0]) < 12 && Math.abs(now().orb[1] - to[1]) < 12);
  assert.equal(await page.evaluate(() => document.visibilityState), 'hidden', 'a drag opens nothing');
  // The panel
  await openPanel(); await wait(600); await photo('02-panel'); assert.equal(catHeard.at(-1)[0], '/hello'); assert.equal(catHeard.at(-1)[1], 'https://hush3649.github.io'); assert.match(catHeard.at(-1)[2], /^127\.0\.0\.1:/);
  await type('Meter reading 20418'); await type('{ENTER}'); await until('the note arrives', () => got.some(i => i.what === 'note' && i.text === 'Meter reading 20418' && i.due === null)); await photo('03-saved');
  await button('Task'); await type('Ring the vet'); await button('Due: Tomorrow'); await photo('04-task'); await button('Save'); await until('the task arrives', () => got.some(i => i.what === 'todo' && i.text === 'Ring the vet' && i.due === day(1)));
  await button('Diary'); await type('Quiet morning'); await type('{ENTER}'); await until('the diary line arrives', () => got.some(i => i.what === 'diary' && /^\d\d:\d\d$/.test(i.time)));
  await button('Shopping'); await type('Eggs'); await type('+{ENTER}'); await type('Rice'); await type('{ENTER}'); await until('both things to buy arrive', () => got.some(i => i.what === 'shopping' && i.text.split(/\r?\n/).join() === 'Eggs,Rice'));
  await button('Done: Council tax'); await until('the tick arrives', () => got.some(i => i.what === 'tick' && i.text === `finance|${day(0)}|Council tax`)); await until('one fewer', () => now().sum === '3 left for today');
  for (const [n, t] of [['05-week', 'Next 7 days'], ['06-tasks', 'Tasks'], ['07-to-buy', 'To buy'], ['08-important', 'Important']]) { await button(`Show: ${t}`); await wait(900); assert(now().rows > 0); await photo(n); }
  await button('Call Negan'); await until('the cat was called', () => catHeard.some(h => h[0] === '/out')); await until('and can be sent in', () => now().at['Send Negan in']); await photo('09-cat');
  await button('Options'); await wait(800); await photo('10-options'); await button('Large'); await wait(900); await photo('11-large'); await button('Medium');
  // Without a connection, what is written waits, even through a restart
  await button('Note'); online = false; await type('Written offline'); await type('{ENTER}'); await until('it waits', () => now().tray === 1 && /waiting/.test(now().sum)); assert(!readFileSync(join(box, 'unsent.txt'), 'utf8').includes('offline'), 'locked while it waits');
  await type('{ESC}'); await until('Escape closes it', () => !now().open);
  writeFileSync(join(box, 'stop'), ''); await new Promise(r => { if (orb.exitCode !== null) r(); orb.on('exit', r); }); rmSync(join(box, 'trial.json')), last = null; online = true; orb = start();
  await until('it comes back', now, 40000); await until('what waited arrives', () => got.some(i => i.text === 'Written offline')); assert(Math.abs(now().orb[0] - to[0]) < 4, `where it was left: ${now().orb}`); assert(!existsSync(join(box, 'unsent.txt')));
  // Cards: put there from the options, and by the dashboard; written on, ticked, moved and taken off
  const card = id => now()?.cards[id], inCard = async (id, name) => { await wait(800); await press((await until(`${name} on ${id}`, () => card(id)?.at[name])).slice()); };
  await bare(); await openPanel(); await button('Options'); await button('Diary'); await until('the diary card', () => card('diary')); await until('the dashboard hears of it', () => got.some(i => i.text === 'desk|on|diary')); assert(got.some(i => i.text === 'desk|v|2')); await type('{ESC}');
  await inCard('diary', 'Write a line for today'); await type('Frost on the canal'); await type('{ENTER}'); await until('the line arrives', () => got.some(i => i.what === 'diary' && i.text === 'Frost on the canal')); await until('and shows', () => card('diary').rows === 2 && card('diary').words === ''); // the quiet morning is there too
  Object.assign(glance, { made: Date.now() + 1, cards: [{ id: 'diary', t: 'Diary', p: 'notes', day: day(0), text: '09:10 Quiet morning\n11:40 Frost on the canal' }, { id: 'notes', t: 'Quick notes', p: 'notes', lines: [{ t: 'Meter reading 20418', p: 'notes', d: '', id: 'n1' }, { t: 'Ask about the longer lease', p: 'notes', d: '', id: 'n2' }] }, { id: 'today', t: 'Today', p: '' }, { id: 'shopping', t: 'Shopping', p: 'shopping' }, { id: 'page:countdowns', t: 'Countdowns', p: 'countdowns', at: [60, 420], lines: [{ t: 'Half marathon', p: 'countdowns', d: day(1), id: 'c1', on: day(1) }] }] }); at = 6.5;
  await page.bringToFront(); await until('five cards, soon after the dashboard is in front', () => Object.keys(now().cards).length === 5, 20000); await wait(900); assert(Math.abs(card('page:countdowns').head[0] - 60) < 60, 'where it was dropped');
  await bare(); await until('cards in sight on the bare desktop', () => card('notes').above); await wait(700); await photo('14-cards');
  await inCard('notes', 'A thought, a number, anything'); await type('Left unfinished'); await inCard('shopping', 'Done: Oat milk'); await until('the tick arrives', () => got.some(i => i.text === 'shopping||s'));
  await inCard('today', 'Take off the desktop'); await until('taken off', () => !card('today') && got.some(i => i.text === 'desk|off|today'));
  const from = card('notes').head, over = [from[0] - 330, from[1] + 30]; await do_('move', ...from); await wait(100); await do_('press'); await wait(100); for (let i = 1; i <= 12; i++) { await do_('move', Math.round(from[0] + (over[0] - from[0]) * i / 12), Math.round(from[1] + (over[1] - from[1]) * i / 12)); await wait(25); } await do_('release');
  await until('the card was moved', () => Math.abs(card('notes').head[0] - over[0]) < 12);
  const c = card('notes').corner, h = card('notes').h; await do_('move', ...c); await wait(100); await do_('press'); for (const n of [20, 40, 60]) { await do_('move', c[0] + n, c[1] + n); await wait(40); } await do_('release'); await until('and resized', () => card('notes').h > h + 40);
  await wait(900); await photo('15-moved'); const stood = card('notes').head;
  writeFileSync(join(box, 'stop'), ''); await new Promise(r => { if (orb.exitCode !== null) r(); orb.on('exit', r); }); rmSync(join(box, 'trial.json')), last = null; for (const f of ['drafts.txt', 'state.json']) assert(!/unfinished|canal/.test(readFileSync(join(box, f), 'utf8')), f); orb = start();
  await until('they come back', () => card('notes')?.words === 'Left unfinished', 40000); await wait(900); assert(Math.abs(card('notes').head[0] - stood[0]) < 4 && Math.abs(card('notes').head[1] - stood[1]) < 4 && !card('today'));
  // A click brings the dashboard that is already open to the front, and it goes beneath that
  const count = (await browser.pages()).length; await press(now().orb); await until('the dashboard is in front', async () => (await page.evaluate(() => document.visibilityState)) === 'visible', 8000); await wait(1500); await photo('12-beneath');
  assert.equal((await browser.pages()).length, count, 'no second tab'); assert.equal(now().above, false, 'beneath the window'); assert.equal(card('notes').above, false);
  await bare(); await until('in sight again on the desktop', () => now().above === true); await wait(600);
  await openPanel(); await button('Options'); await button('Keep above my windows'); await wait(400); await photo('13-options'); await until('it is ticked', () => JSON.parse(readFileSync(join(box, 'state.json'), 'utf8')).above === true); await type('{ESC}'); await press(now().orb); await wait(1800); assert.equal(now().above, true); await photo('13-above');
  assert.equal(problems(), '');
  // Disconnected on the dashboard: it takes itself off
  gone = true; await do_('move', ...now().orb); await do_('menu'); await new Promise(r => { if (orb.exitCode !== null) r(); orb.on('exit', r); setTimeout(r, 15000); }); assert(!existsSync(join(box, 'key.txt')), 'nothing left behind');
  assert.equal(new Set(got.map(i => i.id)).size, got.length);
  console.log('Desktop orb test passed');
} catch (e) { await photo('failed').catch(() => {}); console.log('got', JSON.stringify(got)); throw e; } finally {
  console.log('problems:', problems()); orb.kill(); hand.kill(); await browser.close(); server.close(); cat.close();
  if (process.env.PRINT_PICTURES) for (const f of readdirSync(shots)) console.log(`PICTURE ${f} ${readFileSync(join(shots, f), 'base64')}`);
}
