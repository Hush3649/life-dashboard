// The desktop cat on a real Windows desktop: dragged out of the dashboard with the mouse, among real icons, and back in.
// Windows only. It presses the real mouse, so it is meant for a spare machine: .github/workflows/desktop-cat.yml runs it. node tests/desktop/run.mjs <folder for pictures>
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const shots = resolve(process.argv[2] ?? 'pictures'), box = join(tmpdir(), 'life-cat-test'), SITE = 'http://localhost:4220';
mkdirSync(shots, { recursive: true }); mkdirSync(box, { recursive: true });
const wait = ms => new Promise(r => setTimeout(r, ms));
const PS = ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File'];
for (const n of ['Letters', 'Holiday', 'Budget', 'Recipes', 'Running', 'Music']) writeFileSync(join(homedir(), 'Desktop', `${n}.txt`), n);
const hand = spawn('powershell.exe', [...PS, 'tests/desktop/hand.ps1'], { stdio: ['pipe', 'pipe', 'inherit'] });
const lines = createInterface({ input: hand.stdout })[Symbol.asyncIterator]();
const do_ = async (...w) => { hand.stdin.write(`${w.join('|')}\n`); const { value } = await lines.next(); assert.equal(value, 'ok', w.join(' ')); };
const photo = n => do_('photo', join(shots, `${n}.jpg`));
const glide = async (a, b, steps = 12) => { for (let i = 1; i <= steps; i++) { await do_('move', Math.round(a.x + (b.x - a.x) * i / steps), Math.round(a.y + (b.y - a.y) * i / steps)); await wait(25); } };
const ask = async (what, body = {}, headers = { Origin: SITE }) => { const r = await fetch(`http://127.0.0.1:47315/${what}`, { method: 'POST', body: JSON.stringify(body), headers }); return r.ok ? r.json() : r.status; };
const until = async (what, f, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(120)) { const v = await f(); if (v) return v; } throw new Error(`never: ${what} ${JSON.stringify(await ask('hello').catch(() => null))?.slice(0, 900)}`); };
const cat = spawn('powershell.exe', [...PS, 'public/desktop-cat.ps1', '-Background', '-Trial', '-Folder', box, '-Site', SITE], { stdio: 'inherit' });
process.env.VITE_SUPABASE_URL = '';
const server = await createServer({ server: { port: 4220, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await puppeteer.launch({ headless: false, executablePath: process.env.CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', defaultViewport: null, args: ['--no-first-run', '--window-position=260,20', '--window-size=720,520'] });
const problems = () => (existsSync(join(box, 'problems.txt')) ? readFileSync(join(box, 'problems.txt'), 'utf8') : '');
try {
  await until('the helper answers', () => ask('hello').catch(() => cat.exitCode !== null && Promise.reject(new Error('it stopped'))), 40000);
  // Only the dashboard is answered, and only when it asks for this computer by number
  assert.equal(await ask('hello', {}, {}), 403); assert.equal(await ask('hello', {}, { Origin: 'https://example.com' }), 403);
  const [page] = await browser.pages();
  page.on('pageerror', e => console.log('page:', String(e)));
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]); // servers have animations off
  await page.goto(SITE); await page.waitForSelector('.creature');
  await page.evaluate(async () => { const s = await import('/src/core/store.ts'); s.put('xp', 'xp:test', { points: 9000, xp: 9000, amount: 9000, date: '2026-12-01' }); const g = await import('/src/core/settings.ts'); g.setSetting('creatureName', 'Biscuit'); (await import('/src/core/nav.ts')).go('preferences', 'cat'); await (await import('/src/creature/desktop.ts')).connect(); });
  await wait(1500); await photo('01-settings');
  const where = () => page.evaluate(() => { const r = document.querySelector('.creature-hold').getBoundingClientRect(); return { x: Math.round(screenX + (outerWidth - innerWidth) / 2 + r.left + r.width * .45), y: Math.round(screenY + outerHeight - innerHeight - (outerWidth - innerWidth) / 2 + r.top + r.height * .6) }; });
  // Dragged out with the mouse held down
  let at = await where();
  await do_('move', at.x, at.y); await wait(60); at = await where(); await do_('move', at.x, at.y); await do_('press'); await wait(120);
  const inside = { x: 600, y: 330 }, outside = { x: 150, y: 330 };
  await glide(at, inside); await wait(200); await photo('02-held-inside');
  await glide(inside, outside, 24);
  await until('he is out', async () => (await ask('hello')).out); await wait(500); await photo('03-held-outside');
  await glide(outside, { x: 120, y: 420 }); await do_('release'); await wait(2500); await photo('04-dropped');
  assert.equal(await page.$eval('.creature', e => getComputedStyle(e).visibility), 'hidden', 'not in two places at once');
  await do_('tidy'); await do_('bare'); await wait(1200);
  let now = await ask('hello');
  console.log('icons', JSON.stringify({ icons: now.icons.map(i => [i[0].split('\\').pop(), i[1], i[2]]), cell: now.cell, arranged: now.arranged, problem: now.problem, area: now.area, S: now.S }));
  assert(now.icons.length > 5, 'sees the icons');
  const seen = async (act, name, test, ms) => { await ask('do', { act }); await until(name, async () => test(await ask('hello')), ms); await wait(250); await photo(name); };
  await until('on the floor or an icon', async () => { const a = await ask('hello'); return a.on || Math.abs(a.y - a.area[3]) < 3; });
  if (now.on) { await ask('do', { act: 'down' }); await wait(3500); }
  await seen('wall', '05-climbs', a => a.pose === 'climb');
  for (let n = 0; n < 6 && !(await ask('hello')).on; n++) { await ask('do', { act: 'icon' }); await until('there', async () => (await ask('hello')).on, 14000).catch(() => {}); }
  now = await ask('hello'); assert(now.on, 'gets onto an icon'); await photo('06-on-an-icon');
  await seen('nap', '07-naps', a => a.pose === 'sleep' || a.pose === 'flop');
  await seen('hide', '08-hides', a => a.line > 0 && a.pose === 'look');
  await until('out again', async () => (await ask('hello')).pose === 'happy', 20000);
  const before = new Map(now.icons.map(i => [i[0], i]));
  await ask('do', { act: 'ride' }); await wait(2150); await photo('09-moving-an-icon');
  now = await until('an icon moved', async () => { const a = await ask('hello'); return Object.keys(a.moved).length && a; }, 15000); await wait(1000); await photo('09-moved-an-icon');
  const shifted = now.icons.filter(i => before.get(i[0])[1] !== i[1] || before.get(i[0])[2] !== i[2]);
  console.log('moved', JSON.stringify(shifted), JSON.stringify(now.moved)); assert.equal(shifted.length, 1, 'one icon, by itself');
  await ask('do', { act: 'back' }); await wait(600); now = await ask('hello');
  assert(now.icons.every(i => before.get(i[0])[1] === i[1] && before.get(i[0])[2] === i[2]), 'every icon is back'); assert.equal(Object.keys(now.moved).length, 0);
  await ask('do', { act: 'down' }); await until('on the floor', async () => { const a = await ask('hello'); return !a.on && Math.abs(a.y - a.area[3]) < 3 && a.pose !== 'leap'; });
  await seen('Tuna', '10-eats', a => a.pose === 'eat'); await seen('Ball of yarn', '11-plays', a => a.pose === 'bat');
  await seen('hide', '12-hides-below', a => a.line > 0 && a.pose === 'look'); await wait(5000);
  await ask('say', { text: 'One less thing.' }); await wait(300); await photo('13-speaks'); await ask('do', { act: 'stretch' }); await wait(2300); await photo('14-stretches');
  // His menu, by a right click on him
  now = await ask('hello'); await do_('move', Math.round(now.x), Math.round(now.y - 12 * now.S)); await do_('menu'); await wait(900); await photo('15-menu'); await do_('keys', '{ESC}'); await wait(700);
  // Back in: dragged over the dashboard
  await page.bringToFront(); const cdp = await page.createCDPSession(); const { windowId } = await cdp.send('Browser.getWindowForTarget'); await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } }); await wait(1500);
  await ask('do', { act: 'watch' }); await wait(600); now = await ask('hello'); at = { x: Math.round(now.x), y: Math.round(now.y - 12 * now.S) };
  await photo('16-window-back'); await do_('move', at.x, at.y); await wait(60); await do_('press'); await wait(150); await glide(at, { x: 620, y: 300 }, 24); await wait(300); await photo('17-over-the-window'); await do_('release');
  await until('he is in', async () => (await page.$eval('.creature', e => getComputedStyle(e).visibility)) === 'visible', 8000); await wait(300); await photo('18-back-in');
  assert.equal((await ask('hello')).out, false);
  // Left alone for a while
  await page.evaluate(async () => (await import('/src/creature/desktop.ts')).sendOut()); await do_('bare'); const poses = new Set(), spots = new Set();
  for (const end = Date.now() + 75000; Date.now() < end; await wait(150)) { const a = await ask('hello'); poses.add(a.pose); spots.add(Math.round(a.x / 40)); assert(a.x > a.area[0] && a.x < a.area[2] && a.y > a.area[1], `stays on the screen: ${a.x} ${a.y}`); }
  await photo('19-later'); console.log('poses', [...poses].join(' '), '| places', spots.size); assert(poses.size > 6 && spots.size > 2, 'lives his own life');
  writeFileSync(join(box, 'stop'), ''); await new Promise(r => { if (cat.exitCode !== null) r(); cat.on('exit', r); });
  assert.equal(problems(), '');
  console.log('Desktop cat test passed');
} catch (e) { await photo('failed').catch(() => {}); console.log('problems:', problems()); throw e; } finally { cat.kill(); hand.kill(); await browser.close(); await server.close();
  // The pictures again as text, for reading from the log
  if (process.env.PRINT_PICTURES) for (const f of readdirSync(shots)) console.log(`PICTURE ${f} ${readFileSync(join(shots, f), 'base64')}`);
}
