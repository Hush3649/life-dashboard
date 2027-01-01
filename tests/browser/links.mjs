// The Connections page and what it feeds, against a stand-in for the server. The server's own side is tested in tests/links.test.ts.
// Run: node tests/browser/links.mjs [folder for screenshots]
import { createServer } from 'node:http';
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const PORT = 4227;
const user = { id: '00000000-0000-0000-0000-00000000000a', email: 'me@example.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2027-01-01T00:00:00Z' };
const rows = new Map(), sessions = new Map();
let seq = 0;
const asked = [];
const day = n => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const put = (id, kind, data) => rows.set(id, { id, kind, data, created_at: Date.now(), updated_at: Date.now(), deleted_at: null, purged: false, seq: ++seq });
const link = (service, more) => put(`link:${service}`, 'link-status', { service, step: 'on', at: Date.now(), error: null, expires: null, info: {}, ...more });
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
  if (p.endsWith('/functions/v1/links')) {
    if (!alive) return send(401, { error: 'Not signed in' });
    const b = JSON.parse(body);
    asked.push(b);
    if (b.do === 'keys' && b.service === 'garmin' && b.key === 'bad') return send(200, { error: 'Garmin did not accept the key. Make a new one and paste it in.' });
    if (b.do === 'sync' && b.service === 'garmin') { link('garmin', { info: { done: true } }); put('steps:' + day(0), 'fit-steps', { day: day(0), steps: 6543, source: 'garmin' }); }
    if (b.do === 'keys' && b.service === 'bright') {
      if (b.key === 'bad') return send(200, { error: 'Bright did not accept that email and password.' });
      link('bright', { info: { done: true } });
      for (let n = 0; n < 75; n++) for (const fuel of ['elec', 'gas']) {
        const hours = Array.from({ length: 24 }, (_, h) => (fuel === 'gas' ? 0.6 : 0.2) * (h > 16 && h < 22 ? 3 : 1) * (1 + (n * 7 % 5) / 10)), kwh = hours.reduce((a, c) => a + c, 0);
        put(`energy:${fuel}:${day(-n)}`, 'energy-day', { day: day(-n), fuel, kwh, pence: Math.round(kwh * (fuel === 'gas' ? 6 : 26)), hours, slots: n ? 48 : 20 });
      }
    }
    if (b.do === 'edit') { const r = rows.get('gcal:1'); if (b.event.remove) put('gcal:1', 'google-event', { ...r.data, at: [] }); else put('gcal:1', 'google-event', { ...r.data, title: b.event.title }); }
    return send(200, b.do === 'push' ? { changed: b.items.length, more: false } : {});
  }
  if (p.endsWith('/records')) { const after = +url.searchParams.get('seq').slice(3); return send(200, alive ? [...rows.values()].filter(r => r.seq > after).sort((a, b) => a.seq - b.seq).slice(0, 500) : []); }
  send(404, { message: p });
}).listen(PORT);

process.env.VITE_SUPABASE_URL = `http://localhost:${PORT}`;
process.env.VITE_SUPABASE_KEY = 'test';
const outDir = '/tmp/life-dashboard-links-test', shots = process.argv[2];
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const site = await preview({ build: { outDir }, preview: { port: 4228, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(6000);
  await page.setBypassCSP(true);
  await page.setViewport({ width: 1300, height: 1000, deviceScaleFactor: 2 });
  const shot = async name => { if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: false }); };
  const sync = async () => { await page.evaluate(() => window.dispatchEvent(new Event('online'))); await wait(500); };
  const go = async id => { await page.evaluate(x => { location.hash = x; }, id); await wait(200); };
  const text = sel => page.$eval(sel, e => e.textContent);
  await page.goto('http://localhost:4228/#connections');
  await page.waitForSelector('.sign-in');
  await page.type('input[type=email]', user.email);
  await page.type('input[type=password]', 'correct horse');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-link=google] .link-steps');
  await shot('connections-new');

  // Garmin: a refused key says so, a good one connects and its steps arrive.
  const key = async k => { await page.$eval('[data-link=garmin] input', e => { e.value = ''; }); await page.type('[data-link=garmin] input', k); await page.click('[data-link=garmin] .key-form .btn'); await wait(500); };
  await key('bad');
  assert.match(await text('.toasts'), /did not accept/);
  await key('good');
  assert.equal(asked.find(b => b.key === 'good').expires.length, 10);
  await sync();
  assert.match(await text('[data-link=garmin] h2'), /Connected/);
  await go('fitness');
  assert.match(await text('main'), /6,543/);

  // Google: its events show on the calendar and can be changed there once that is allowed; a chosen event goes back the other way.
  link('google', { info: { calendars: [{ id: 'me', name: 'James', main: true, on: true }, { id: 'fam', name: 'Family', main: false, on: false }], pushed: 0 } });
  put('gcal:1', 'google-event', { title: 'Dinner with Sam', notes: 'Table for two', place: 'The Lantern', link: 'https://calendar.google.com/x', cal: 'me', calName: 'James', colour: '', at: [[day(0), '19:00', null, '21:00']] });
  await sync();
  await go('calendar');
  assert.match(await text('.day-panel'), /Dinner with Sam/);
  await page.evaluate(() => [...document.querySelectorAll('.day-panel .line button')].find(b => b.textContent.includes('Dinner')).click());
  await wait(150);
  assert.match(await text('dialog'), /The Lantern/);
  assert.match(await text('dialog'), /Allow changes/);
  await page.click('dialog header button');
  link('google', { info: { calendars: [{ id: 'me', name: 'James', main: true, on: true }, { id: 'fam', name: 'Family', main: false, on: false }], pushed: 0, canEdit: true } });
  put('gcal:1', 'google-event', { ...rows.get('gcal:1').data, gid: 'g1', series: false, can: 'edit', guests: false });
  await sync();
  await page.click('.cell.today .pip[data-type=google]');
  await wait(150);
  await shot('google-edit');
  await page.$eval('dialog input', e => { e.value = 'Supper with Sam'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('dialog footer .primary');
  await wait(600);
  assert.deepEqual(asked.find(b => b.do === 'edit').event, { cal: 'me', id: 'g1', title: 'Supper with Sam' }, 'only what changed is sent');
  await sync();
  assert.match(await text('.day-panel'), /Supper with Sam/);
  await page.evaluate(() => [...document.querySelectorAll('.page-head button')].find(b => b.textContent.trim() === 'Event').click());
  await wait(150);
  await page.type('dialog input', 'Dentist');
  await page.evaluate(() => { const l = [...document.querySelectorAll('dialog .toggle')].find(x => x.textContent.includes('Google')); l.querySelector('input').click(); });
  await page.keyboard.press('Enter');
  await wait(200);
  assert.equal(await page.$('dialog'), null);
  await wait(6500);
  const sent = asked.filter(b => b.do === 'push');
  assert.deepEqual(sent.map(b => b.items.map(i => i.title)), [['Dentist']], 'sent once, and not the event that came from Google');
  await shot('calendar');

  // Monzo signed in but not approved in its app says so where it matters, and changes by itself.
  link('monzo', { step: 'approve', at: null });
  await sync();
  await go('finance');
  assert.match(await text('.sync-line'), /not connected yet: approve/);
  await shot('finance-wait');
  link('monzo', {});
  await wait(6000);
  assert.match(await text('.sync-line'), /updated just now/);
  await page.click('.sync-line .btn');
  await wait(300);
  assert(asked.some(b => b.do === 'sync' && b.service === 'monzo'));
  await go('fitness');
  await shot('fitness-line');

  // Monzo: a typed payment gives way to the bank's own.
  put('account:monzo:1', 'fin-account', { name: 'Monzo', balance: 84210, balanceDay: day(-1), type: 'everyday' });
  const pay = (id, source, more) => put(id, 'fin-transaction', { day: day(0), time: '', name: 'Lunch', text: '', amount: -850, account: 'account:monzo:1', bankCategory: '', category: null, notes: '', source, batch: null, ...more });
  pay('t1', 'typed', { category: 'eating_out' });
  await sync(); await wait(20);
  pay('tx:9', 'bank', { name: 'Noodle Lantern' });
  link('monzo', { expires: day(5) });
  await sync(); await wait(1800);
  assert(rows.get('t1').deleted_at && rows.get('tx:9').data.category === 'eating_out');
  // The smart meter: a wrong password says so, then the page fills in beside what was paid.
  await go('energy');
  await page.click('.empty .btn');
  await wait(200);
  const meter = async k => { for (const [n, v] of [[1, 'me@example.com'], [2, k]]) { await page.$eval(`[data-link=bright] .field:nth-of-type(${n}) input`, e => { e.value = ''; }); await page.type(`[data-link=bright] .field:nth-of-type(${n}) input`, v); } await page.click('[data-link=bright] .key-form .btn'); await wait(500); };
  await meter('bad');
  assert.match(await text('.toasts'), /Bright did not accept/);
  await meter('good');
  pay('tx:10', 'bank', { name: 'E.ON Next', day: day(-35), amount: -11200, category: 'bills' });
  await sync();
  assert.match(await text('[data-link=bright] h2'), /Connected/);
  assert.equal(await page.$('[data-link=bright] .key-form'), null);
  await go('energy');
  assert.match(await text('main'), /Use beside your bills/);
  assert.match(await text('.energy-table'), /£112\.00/);
  assert.match(await text('main'), /On course for£\d+/);
  await shot('energy');
  await page.$eval('.energy-table', e => e.scrollIntoView({ block: 'end' }));
  await shot('energy-bills');
  await page.evaluate(() => [...document.querySelectorAll('.energy-pick button')].find(b => b.textContent === 'Gas').click());
  await wait(100);
  assert.match(await text('main'), /Average gas/);
  await go('inbox');
  assert.match(await text('main'), /Renew your Monzo connection/);
  await go('connections');
  await shot('connections-on');
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await wait(200);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a phone');
  await shot('connections-phone');
  await go('energy');
  await page.evaluate(() => scrollTo(0, 0));
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'energy fits a phone');
  await shot('energy-phone');
  assert.deepEqual(errors, []);
  console.log('ok');
} finally {
  await browser.close();
  await site.close();
  api.close();
}
