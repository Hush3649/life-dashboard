// The desktop orb seen from the dashboard: setting it up, filing what it sends, and the summary it gets back, against a stand-in server.
// Run: node tests/browser/orb.mjs [folder for screenshots]. The orb itself is tried in tests/desktop/orb.mjs, the server's rules in supabase/tests/orb_test.sql.
import { createServer } from 'node:http';
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const PORT = +(process.env.PORT ?? 4281), SITE = PORT - 1, shots = process.argv[2];
const user = { id: '00000000-0000-0000-0000-00000000000a', email: 'me@example.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2027-01-01T00:00:00Z' };
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
let on = false, invites = 0, tray = [], filed = [], glance = null, pushed = [];
const api = createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  const path = new URL(req.url, 'http://x').pathname, b = body ? JSON.parse(body) : {};
  const send = (code, data) => { res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }); res.end(data === undefined ? '' : JSON.stringify(data)); };
  if (req.method === 'OPTIONS') return send(200);
  if (path === '/auth/v1/token') return send(200, { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, session_id: 's', exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`, refresh_token: 'r', expires_in: 3600, token_type: 'bearer', user });
  if (path.endsWith('/am_i_signed_in')) return send(200, true);
  if (path.endsWith('/list_devices') || path.endsWith('/records')) return send(200, []);
  if (path.endsWith('/push_records')) { pushed.push(...b.rows); return send(204); }
  if (path.endsWith('/orb_invite')) { invites++; return send(200, 'abc123'); }
  if (path.endsWith('/orb_take')) { const items = on ? tray : []; if (on) tray = []; return send(200, on ? { on, seen: 5, items } : { on: false }); }
  if (path.endsWith('/orb_filed')) { filed.push(...b.ids); return send(204); }
  if (path.endsWith('/orb_show')) { glance = b.glance; return send(200, true); }
  if (path.endsWith('/orb_remove')) { on = false; return send(200, true); }
  if (path.endsWith('/player_now')) return send(200, { state: 'none' });
  send(404, { message: path });
}).listen(PORT);
process.env.VITE_SUPABASE_URL = `http://localhost:${PORT}`; process.env.VITE_SUPABASE_KEY = 'test';
const outDir = `/tmp/life-dashboard-orb-test-${PORT}`;
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const site = await preview({ build: { outDir }, preview: { port: SITE, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const wait = ms => new Promise(r => setTimeout(r, ms)), errors = [];
try {
  const page = await browser.newPage(); page.on('pageerror', e => errors.push(String(e)));
  await page.setUserAgent({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' });
  await browser.defaultBrowserContext().overridePermissions(`http://localhost:${SITE}`, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']);
  await page.setBypassCSP(true); await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 2 });
  const until = async (f, what = f) => { for (let i = 0; i < 150; i++) { if (await (typeof f === 'string' ? page.evaluate(f) : f())) return; await wait(100); } assert.fail(`never true: ${what}`); };
  const click = t => page.evaluate(t => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === t); if (!b) throw new Error(`no button ${t}`); b.click(); }, t);
  await page.goto(`http://localhost:${SITE}/#connections`); await page.waitForSelector('.sign-in');
  await page.type('input[type=email]', user.email); await page.type('input[type=password]', 'x'); await page.keyboard.press('Enter');
  await until(`/Copy the set-up line/.test(document.querySelector('[data-link=orb]')?.innerText)`); assert.equal(glance, null, 'nothing is sent while no orb is connected');
  const file = await page.$eval('[data-link=orb] a', a => a.href); assert.match(await (await fetch(file)).text(), /param\(\[switch\]\$Background, \[string\]\$Invite/);
  await click('Copy the set-up line'); await page.waitForSelector('[data-link=orb] code'); assert.equal(invites, 1);
  const line = await page.$eval('[data-link=orb] code', e => e.textContent); assert(line.startsWith(`irm http://localhost:${SITE}/desktop-orb.ps1 `) && line.endsWith(' -Invite abc123'), line);
  await page.bringToFront(); if (shots) { await wait(600); await (await page.$('[data-link=orb]')).screenshot({ path: `${shots}/orb-set-up.png` }); }
  const at = { day: '2027-01-02', time: '09:30', due: null }, id = n => `00000000-0000-4000-8000-00000000000${n}`;
  on = true; tray = [{ id: id(1), what: 'note', text: 'Meter reading 20418', ...at }, { id: id(2), what: 'todo', text: 'Ring the vet', ...at }, { id: id(3), what: 'diary', text: 'Quiet morning', ...at }];
  await until(() => filed.length === 3 && glance, 'everything is filed, without a reload'); await until(`/Connected/.test(document.querySelector('[data-link=orb] h2').innerText)`);
  assert(glance.tasks.some(t => t.t === 'Ring the vet') && glance.v === 1 && glance.made > 1e12, 'the summary already has the new task');
  await until(() => ['quick-note', 'todo', 'note'].every(k => pushed.some(r => r.kind === k)), 'and it goes to the other devices');
  if (shots) { await wait(600); await (await page.$('[data-link=orb]')).screenshot({ path: `${shots}/orb-connected.png` }); }
  // Cards on the desktop: not before the orb can draw them, then from this page, a card's menu, and by dragging one out of the window
  const box = n => page.evaluate(n => { const l = [...document.querySelectorAll('.desk-cards label')].find(x => x.textContent.trim() === n); return [l.querySelector('input').matches(':disabled'), l.querySelector('input').checked]; }, n);
  assert.deepEqual(await box('Diary'), [true, false]); tray = [{ id: id(4), what: 'tick', text: 'desk|v|2', ...at }, { id: id(5), what: 'tick', text: 'desk|on|diary', ...at }]; await page.evaluate(() => dispatchEvent(new Event('online')));
  await until(() => glance.cards.some(c => c.id === 'diary' && c.text === '09:30 Quiet morning'), 'what is on the diary card is sent'); assert.deepEqual(await box('Diary'), [false, true]);
  if (shots) { await wait(400); await (await page.$('[data-link=orb]')).screenshot({ path: `${shots}/orb-cards.png` }); }
  await page.evaluate(() => [...document.querySelectorAll('.desk-cards label')].find(x => x.textContent.trim() === 'Quick notes').querySelector('input').click()); await until(() => glance.cards.some(c => c.id === 'notes' && c.lines[0].t === 'Meter reading 20418'), 'quick notes');
  await page.goto(`http://localhost:${SITE}/#home`); await page.waitForSelector('.home-grid.settled [data-card="today"] h2'); await wait(600);
  await page.click('[data-card="today"] h2', { button: 'right' }); await wait(300); if (shots) await page.screenshot({ path: `${shots}/orb-menu.png` }); await click('Put on desktop'); await until(() => glance.cards.some(c => c.id === 'today' && !c.at), 'today, from its menu');
  const head = await page.$eval('[data-card="own:next"] h2', e => { const r = e.getBoundingClientRect(); return [r.right - 6, r.top + 6]; }); await page.mouse.move(...head); await page.mouse.down(); await page.mouse.move(900, 300, { steps: 4 }); await page.mouse.move(1500, 300, { steps: 4 }); await page.mouse.up();
  await until(() => glance.cards.some(c => c.id === 'todo' && c.at?.length === 2), 'tasks, dragged out'); assert(await page.$('[data-card="own:next"]'), 'and it stays on Home'); await page.goto(`http://localhost:${SITE}/#connections`); await page.waitForSelector('[data-link=orb] .desk-cards');
  await click('Disconnect'); await wait(200); await page.evaluate(() => [...document.querySelectorAll('dialog')].at(-1).querySelector('.danger').click());
  await until(`/Copy the set-up line/.test(document.querySelector('[data-link=orb]')?.innerText)`); assert.deepEqual(errors, []); console.log('ok');
} finally { await browser.close(); await site.close(); api.closeAllConnections(); api.close(); }
