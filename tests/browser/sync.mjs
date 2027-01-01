// Two browsers, one account, against a stand-in server that follows the rules in supabase/migrations.
// It builds its own copy of the app, pointed at the stand-in. Run: node tests/browser/sync.mjs
import { createServer } from 'node:http';
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const PORT = 4201;
const user = { id: '00000000-0000-0000-0000-00000000000a', email: 'me@example.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2027-01-01T00:00:00Z' };
const rows = new Map(), sessions = new Map();
let seq = 0;
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = id => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, session_id: id, exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`;
const api = createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  const url = new URL(req.url, 'http://x');
  const send = (code, data) => { res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }); res.end(data === undefined ? '' : JSON.stringify(data)); };
  if (req.method === 'OPTIONS') return send(200);
  const sid = (() => { try { return JSON.parse(Buffer.from(req.headers.authorization.split('.')[1], 'base64url')).session_id; } catch { return null; } })();
  const alive = sessions.has(sid);
  const p = url.pathname;
  if (p === '/auth/v1/token') {
    const { password } = JSON.parse(body);
    if (password !== 'correct horse') return send(400, { code: 'invalid_credentials', msg: 'Invalid login credentials' });
    const id = crypto.randomUUID();
    sessions.set(id, { id, signed_in: new Date(), last_seen: new Date(), user_agent: req.headers['user-agent'] });
    return send(200, { access_token: token(id), refresh_token: id, expires_in: 3600, token_type: 'bearer', user });
  }
  if (p === '/auth/v1/logout') { sessions.delete(sid); return send(204); }
  if (p === '/auth/v1/user') return send(200, user);
  if (p.endsWith('/rpc/am_i_signed_in')) return send(200, alive);
  if (p.endsWith('/rpc/list_devices')) return send(200, [...sessions.values()].map(s => ({ ...s, this_one: s.id === sid })));
  if (p.endsWith('/rpc/sign_out_device')) return send(200, sessions.delete(JSON.parse(body).device));
  if (p.endsWith('/rpc/push_records')) {
    if (!alive) return send(403, { message: 'row-level security' });
    for (const r of JSON.parse(body).rows) if (!rows.has(r.id) || r.updated_at > rows.get(r.id).updated_at) rows.set(r.id, { ...r, seq: ++seq });
    return send(204);
  }
  if (p.endsWith('/functions/v1/link-info')) return alive ? send(200, { links: JSON.parse(body).urls.map(url => (url.includes('gone') ? { url, state: 'dead', why: 'Page not found' } : { url, state: 'ok', why: 'Works', title: 'A real page name' })) }) : send(401, {});
  if (p.endsWith('/records')) { const after = +url.searchParams.get('seq').slice(3); return send(200, alive ? [...rows.values()].filter(r => r.seq > after).sort((a, b) => a.seq - b.seq).slice(0, 500) : []); }
  send(404, { message: p });
}).listen(PORT);

process.env.VITE_SUPABASE_URL = `http://localhost:${PORT}`;
process.env.VITE_SUPABASE_KEY = 'test';
const outDir = '/tmp/life-dashboard-sync-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const site = await preview({ build: { outDir }, preview: { port: 4198, strictPort: true }, logLevel: 'error' });
const browsers = await Promise.all([0, 1].map(() => puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] })));
const wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const open = async b => {
    const page = await b.newPage();
    page.setDefaultTimeout(6000);
    await page.setBypassCSP(true);
    await page.setViewport({ width: 1300, height: 900 });
    await page.goto('http://localhost:4198/#todo');
    await page.waitForSelector('.sign-in');
    return page;
  };
  const signIn = async (page, password) => {
    await page.$$eval('.sign-in input', l => l.forEach(e => { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); }));
    await page.type('input[type=email]', user.email);
    await page.type('input[type=password]', password);
    await page.keyboard.press('Enter');
  };
  const click = (page, text) => page.evaluate(t => { const b = [...document.querySelectorAll('button')].reverse().find(x => x.textContent.trim() === t); if (!b) throw new Error(`no button ${t}`); b.click(); }, text);
  const add = async (page, text) => { await page.type('.add-bar input', text); await page.keyboard.press('Enter'); };
  const tasks = page => page.$$eval('.todo-text', l => l.map(e => e.textContent));
  const syncNow = async page => { await page.evaluate(() => window.dispatchEvent(new Event('online'))); await wait(400); };
  const [desk, phone] = [await open(browsers[0]), await open(browsers[1])];

  await signIn(desk, 'wrong');
  await desk.waitForSelector('.error');
  await signIn(desk, 'correct horse');
  await desk.waitForSelector('.add-bar');
  await add(desk, 'From the desktop');
  await wait(1700);
  assert([...rows.values()].some(r => r.data.text === 'From the desktop'), 'it reached the server by itself');

  await signIn(phone, 'correct horse');
  await phone.waitForSelector('.todo');
  assert.deepEqual(await tasks(phone), ['From the desktop']);

  // Made offline, sent on reconnecting.
  await phone.setOfflineMode(true);
  await add(phone, 'Made on the train');
  await wait(1500);
  await phone.setOfflineMode(false);
  await wait(600);
  await syncNow(phone);
  await syncNow(desk);
  assert.deepEqual(await tasks(desk), ['From the desktop', 'Made on the train']);

  // Opening with no connection still shows everything.
  await phone.evaluate(() => navigator.serviceWorker.ready);
  await wait(400);
  await phone.reload();
  await phone.waitForSelector('.todo');
  await phone.setOfflineMode(true);
  await phone.reload();
  await phone.waitForSelector('.todo');
  await phone.setOfflineMode(false);

  // After 30 days the password is needed again, and nothing on the device is lost.
  const age = days => phone.evaluate(d => new Promise(ok => { const q = indexedDB.open('life-dashboard'); q.onsuccess = () => { const t = q.result.transaction('meta', 'readwrite'); t.objectStore('meta').put(Date.now() - d * 864e5, 'signedInAt'); t.oncomplete = ok; }; }), days);
  await age(29);
  await phone.reload();
  await phone.waitForSelector('.todo');
  await age(31);
  await phone.reload();
  await phone.waitForSelector('.sign-in');
  assert.equal((await tasks(phone)).length, 0, 'nothing shows behind the sign-in screen');
  await signIn(phone, 'correct horse');
  await phone.waitForSelector('.todo');
  assert.equal((await tasks(phone)).length, 2);
  // Bookmarks: the server names a saved page and finds dead links.
  await desk.evaluate(() => { location.hash = 'bookmarks'; });
  await wait(150);
  await add(desk, 'example.com/page');
  await wait(300);
  await add(desk, 'example.com/gone');
  await wait(300);
  const marks = () => desk.$$eval('.mark-main > a', l => l.map(e => e.textContent));
  assert((await marks()).includes('A real page name'));
  await click(desk, 'Check links');
  await wait(300);
  await click(desk, 'Dead links 1');
  await wait(100);
  assert.deepEqual(await marks(), ['example.com']);

  // Sign the phone out from the desktop: it loses its copy.
  await desk.evaluate(() => { location.hash = 'preferences'; });
  await desk.waitForSelector('.devices li:nth-child(2)');
  await click(desk, 'Sign out');
  await desk.evaluate(() => [...document.querySelectorAll('.devices button')][0].click());
  await wait(150);
  await desk.evaluate(() => [...document.querySelectorAll('dialog')].at(-1).querySelector('.danger').click());
  await wait(400);
  await syncNow(phone);
  await phone.waitForSelector('.sign-in');
  const left = await phone.evaluate(() => new Promise(ok => { const q = indexedDB.open('life-dashboard'); q.onsuccess = () => { const c = q.result.transaction('records').objectStore('records').count(); c.onsuccess = () => ok(c.result); }; }));
  assert.equal(left, 0, 'nothing is left on the signed-out phone');
  assert(rows.size > 0);
  console.log('ok');
} finally {
  await Promise.all(browsers.map(b => b.close()));
  await site.close();
  api.close();
}
