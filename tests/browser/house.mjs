// The smart home page in Chrome, signed in, with the real server code from supabase/functions/smart-home talking to a pretend Smart Life.
// Run: node tests/browser/house.mjs [folder for screenshots]
import { createServer } from 'node:http';
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { answer, HouseError } from '../../supabase/functions/smart-home/house.ts';

const shots = process.argv[2], PORT = 4226, KEY = 'sk-EUabcdef123456';
const wait = ms => new Promise(r => setTimeout(r, ms));

/* The pretend house */
const prop = (code, name, typeSpec, accessMode = 'rw') => ({ code, name, accessMode, typeSpec });
const lampModel = [prop('switch_led', 'Switch', { type: 'bool' }), prop('bright_value_v2', 'Brightness', { type: 'value', min: 10, max: 1000, step: 1, scale: 0, unit: '' })];
const things = {
  lamp: { name: 'Corner lamp', category: 'dj', room_id: '1', online: true, model: lampModel, properties: { switch_led: false, bright_value_v2: 500 } },
  plug: { name: 'Kettle plug', category: 'cz', room_id: '2', online: true, model: [prop('switch_1', 'Switch', { type: 'bool' })], properties: { switch_1: true } },
  sad: { name: 'Stubborn light', category: 'dj', room_id: '2', online: true, model: lampModel, properties: { switch_led: false, bright_value_v2: 500 }, refuses: true },
  lead: { name: 'Desk lead', category: 'cz', room_id: '2', online: true, model: [prop('switch_1', 'Xbox ', { type: 'bool' }), prop('switch_2', 'Internet', { type: 'bool' }), prop('relay_status', '上电状态设置', { type: 'enum', range: ['off', 'on', 'memory'] })], properties: { switch_1: true, switch_2: true, relay_status: 'memory' } },
  lock: { name: 'Front door', category: 'ms', online: true, model: [prop('switch', 'Unlock', { type: 'bool' })], properties: { switch: false } },
  off: { name: 'Shed light', category: 'dj', online: false, model: lampModel, properties: {} },
};
let expired = false, sets = 0;
const tuya = async (url, init) => {
  const say = result => new Response(JSON.stringify({ success: true, result }));
  const no = code => new Response(JSON.stringify({ success: false, code, msg: 'x' }));
  if (expired || init.headers.authorization !== `Bearer ${KEY}`) return no(1010);
  const p = new URL(url).pathname.replace('/v1.0/end-user', '');
  if (p === '/homes/all') return say({ homes: [{ home_id: 'h', name: 'Home' }] });
  if (p === '/homes/h/rooms') return say({ rooms: [{ room_id: '1', name: 'Living room' }, { room_id: '2', name: 'Kitchen' }] });
  if (p === '/homes/h/devices') return say({ devices: Object.entries(things).map(([device_id, { model, properties, ...t }]) => ({ device_id, ...t })) });
  const [, , id, what] = p.split('/'), t = things[id];
  if (what === 'detail') return say({ device_id: id, ...t, model: undefined });
  if (what === 'model') return say({ model: JSON.stringify({ services: [{ properties: t.model }] }) });
  sets++;
  if (t.refuses) return no(2008);
  Object.assign(t.properties, JSON.parse(JSON.parse(init.body).properties));
  return say({});
};

/* A pretend TP-Link: one Kasa plug, and a code asked for once */
const fan = { relay_state: 0 };
const tplink = { apps: { kasa: ['a', 'b'], tapo: ['c', 'd'] }, fetch: async (url, init) => {
  const u = new URL(url), b = JSON.parse(init.body), kasa = url.includes('Kasa'), say = (error_code, result) => new Response(JSON.stringify({ error_code, result }));
  if (u.pathname.endsWith('getAccountStatusAndUrl')) return say(0, {});
  if (u.pathname.endsWith('/login')) return b.cloudPassword !== 'right' ? say(-20601) : kasa ? say(-20677, {}) : say(0, { token: 't', refreshToken: 'r' });
  if (u.pathname.endsWith('checkMFACodeAndLogin')) return b.code === '123456' ? say(0, { token: 't', refreshToken: 'r' }) : say(-1);
  if (b.method === 'getDeviceList') return say(0, { deviceList: kasa ? [{ deviceId: 'F', alias: 'Kitchen fan', deviceType: 'IOT.SMARTPLUGSWITCH', deviceModel: 'HS100(UK)', status: 1 }] : [] });
  const q = JSON.parse(b.params.requestData).system;
  if (q.set_relay_state) fan.relay_state = q.set_relay_state.state;
  return say(0, { responseData: JSON.stringify({ system: q.set_relay_state ? { set_relay_state: { err_code: 0 } } : { get_sysinfo: fan } }) });
} };

/* The server the app signs in to */
const rows = new Map(), kept = {};
let seq = 0;
const user = { id: '00000000-0000-0000-0000-00000000000a', email: 'me@example.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2027-01-01T00:00:00Z' };
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const api = createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  const url = new URL(req.url, 'http://x'), p = url.pathname;
  const send = (code, data) => { res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }); res.end(data === undefined ? '' : JSON.stringify(data)); };
  if (req.method === 'OPTIONS') return send(200);
  if (p === '/auth/v1/token') return send(200, { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`, refresh_token: 'r', expires_in: 3600, token_type: 'bearer', user });
  if (p.endsWith('/rpc/am_i_signed_in')) return send(200, true);
  if (p.endsWith('/rpc/push_records')) { for (const r of JSON.parse(body).rows) rows.set(r.id, { ...r, seq: ++seq }); return send(204); }
  if (p.endsWith('/records')) return send(200, [...rows.values()].filter(r => r.seq > +url.searchParams.get('seq').slice(3)).sort((a, b) => a.seq - b.seq));
  if (p.endsWith('/functions/v1/smart-home')) {
    try { return send(200, await answer(JSON.parse(body), { get: async w => kept[w] ?? null, set: async (w, v) => { if (v) kept[w] = v; else delete kept[w]; } }, tuya, tplink)); } catch (e) {
      if (e instanceof HouseError) return send(200, { why: e.why, message: e.message });
      throw e;
    }
  }
  send(404, { message: p });
}).listen(PORT);

process.env.VITE_SUPABASE_URL = `http://localhost:${PORT}`;
process.env.VITE_SUPABASE_KEY = 'test';
const outDir = '/tmp/life-dashboard-house-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const site = await preview({ build: { outDir }, preview: { port: 4225, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror', e => errors.push(String(e)));
  await page.setBypassCSP(true);
  await page.setViewport({ width: 1360, height: 900 });
  const shot = async n => { if (shots) { await wait(300); await page.screenshot({ path: `${shots}/${n}.png` }); } };
  const click = async text => {
    const h = await page.evaluateHandle(t => [...document.querySelectorAll('button,summary')].filter(b => b.getClientRects().length && !b.disabled).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t), text);
    assert(h.asElement(), `no button "${text}"`);
    await h.asElement().click();
    await wait(120);
  };
  const status = name => page.$$eval('.hs-dev .hs-name', (l, n) => l.find(e => e.querySelector('b').textContent === n)?.querySelector('small').textContent, name);
  const toastText = () => page.$$eval('.toast', l => l.map(e => e.textContent).join(' '));
  const wide = () => page.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth > m.clientWidth; });

  await page.goto('http://localhost:4225/#house');
  await page.waitForSelector('.sign-in');
  await page.type('input[type=email]', user.email);
  await page.type('input[type=password]', 'x');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.empty');
  await shot('house-empty');

  // The example house works and leaves nothing behind.
  await click('Try an example house');
  assert.equal(await status('Corner lamp'), 'On, 45%');
  await shot('house-desktop');
  await click('Bedtime');
  assert.equal(await status('Corner lamp'), 'Off');
  await click('Corner lamp, Off. Open');
  await shot('house-device');
  await click('Close');
  await click('More for Film night');
  await click('Edit');
  await shot('house-scene');
  await click('Cancel');
  await page.evaluate(() => document.querySelector('.hs-room').scrollIntoView());
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await wait(200);
  assert(!(await wide()), 'nothing runs off the side of a phone');
  await shot('house-phone');
  await page.setViewport({ width: 1360, height: 900 });
  await click('Close the example');
  await wait(1500);
  assert(![...rows.values()].some(r => r.kind.startsWith('house')), 'the example was not saved');

  // Connecting: a wrong key is refused, a right one fills the page.
  await click('Connect Smart Life');
  await shot('house-setup');
  const first = async key => { await page.$eval('.hs-setup input', e => { e.value = ''; }); await page.type('.hs-setup input', key); await page.keyboard.press('Enter'); await wait(400); };
  await first('sk-EUwrongwrong');
  assert.match(await page.$eval('.error', e => e.textContent), /did not accept/);
  await first(KEY);
  await wait(500);
  await click('Close');
  assert.deepEqual(await page.$$eval('.hs-room h2', l => l.map(e => e.textContent)), ['Kitchen', 'Living room', 'No room']);
  assert.equal(await status('Corner lamp'), 'Off');
  assert.equal(await status('Shed light'), 'Offline');
  assert.equal(await page.$('[role=switch][aria-label="Front door"]'), null, 'a lock has no button');

  await click('Corner lamp');
  assert.equal(things.lamp.properties.switch_led, true, 'the lamp really came on');
  assert.equal(await status('Corner lamp'), 'On, 50%');
  await click('Stubborn light');
  await wait(200);
  assert.match(await toastText(), /Stubborn light did not change/);
  assert.equal(await status('Stubborn light'), 'Off', 'a refused change is put back');
  things.lamp.properties.switch_led = false;
  await wait(2800);
  assert.equal(await status('Corner lamp'), 'Off', 'it looked again and showed the truth');

  // The picture moves for what is on, and keeps still for what is off.
  const steam = () => page.evaluate(() => { const c = [...document.querySelectorAll('.hs-room')].find(r => r.textContent.includes('Kettle plug')).querySelector('canvas'); return [...c.getContext('2d').getImageData(113, 51, 12, 20).data].join(); });
  const moving = async () => { const a = await steam(); await wait(700); return a !== await steam(); };
  assert.equal(await moving(), true, 'the kettle steams while its plug is on');
  await click('Kettle plug');
  await wait(900);
  assert.equal(await moving(), false, 'and stops when it is off');

  // Each socket is its own switch, and the one the internet is on asks first.
  assert.equal(await page.$('[role=switch][aria-label="Desk lead"]'), null, 'no single button for a whole lead');
  await click('Xbox, Desk lead');
  await wait(150);
  assert.deepEqual([things.lead.properties.switch_1, things.lead.properties.switch_2], [false, true]);
  await click('Internet, Desk lead');
  assert.equal(things.lead.properties.switch_2, true, 'it asked before cutting the internet');
  await shot('house-real');
  await click('Cancel');
  await click('Desk lead, 1 of 2 on. Open');
  const words = await page.$eval('dialog[open]', e => e.textContent);
  assert(words.includes('After a power cut') && !/\p{Script=Han}/u.test(words), 'nothing is left in Chinese');
  await click('Close');

  // TP-Link plugs join the same rooms, after a code.
  await click('Connections');
  const fill = async (sel, text) => { await page.$eval(sel, e => { e.value = ''; }); await page.type(sel, text); };
  await fill('.hs-setup input[type=email]', 'me@example.com');
  await fill('.hs-setup:nth-of-type(2) input[type=password]', 'wrong');
  await click('Sign in to TP-Link');
  await wait(300);
  assert.match(await page.$eval('.hs-setup .error', e => e.textContent), /did not accept that email/);
  await fill('.hs-setup:nth-of-type(2) input[type=password]', 'right');
  await shot('house-tplink');
  await click('Sign in to TP-Link');
  await wait(300);
  await fill('.hs-setup input[inputmode=numeric]', '123456');
  await click('Send code');
  await wait(900);
  assert.doesNotMatch(JSON.stringify([kept, ...rows.values()]), /right"|me@example/, 'the password and email were not kept');
  await click('Close');
  assert.equal(await status('Kitchen fan'), 'Off');
  assert.deepEqual(await page.$$eval('.hs-room', l => l.filter(r => r.textContent.includes('Kitchen fan')).map(r => r.querySelector('h2').textContent)), ['Kitchen'], 'its name put it in the kitchen');
  await click('Kitchen fan');
  await wait(200);
  assert.equal(fan.relay_state, 1, 'the plug really came on');
  await click('Kitchen fan, On. Open');
  await shot('house-plug');
  await fill('dialog[open] input[list]', 'Living room');
  await page.keyboard.press('Tab');
  await click('Close');
  assert.deepEqual(await page.$$eval('.hs-room', l => l.filter(r => r.textContent.includes('Kitchen fan')).map(r => r.querySelector('h2').textContent)), ['Living room'], 'and it moved');

  // A scene, and a favourite on the home page.
  await click('New scene');
  await page.type('.dialog input', 'Evening');
  await page.evaluate(() => { const row = [...document.querySelectorAll('.dialog .hs-row')].find(r => r.textContent.includes('Corner lamp')); [...row.querySelectorAll('button')].find(b => b.textContent === 'On').click(); });
  await wait(50);
  await click('Save');
  await click('Evening');
  await wait(200);
  assert.equal(things.lamp.properties.switch_led, true);
  await page.evaluate(() => [...document.querySelectorAll('.hs-name')].find(e => e.textContent.includes('Corner lamp')).click());
  await wait(100);
  await page.evaluate(() => [...document.querySelectorAll('.dialog .toggle')].find(e => e.textContent.includes('Favourite')).querySelector('input').click());
  await click('Close');
  await page.evaluate(() => { location.hash = 'home'; });
  await page.waitForSelector('[data-tab=more]'); await page.click('[data-tab=more]');
  await wait(300);
  assert.match(await page.$eval('.hs-widget', e => e.textContent), /Corner lampOn, 50%/);

  // The key runs out: this page says so and the rest carries on.
  expired = true;
  await page.evaluate(() => { location.hash = 'house'; });
  await wait(200);
  await click('Refresh');
  await wait(300);
  assert.match(await page.$eval('[role=alert]', e => e.textContent), /new one is needed/);
  await page.evaluate(() => { location.hash = 'todo'; });
  await page.waitForSelector('.add-bar');
  await wait(1500);
  assert(!JSON.stringify([...rows.values()]).includes(KEY), 'the key is never in the saved records');
  const local = await page.evaluate(() => new Promise(ok => { const q = indexedDB.open('life-dashboard'); q.onsuccess = () => { const c = q.result.transaction('records').objectStore('records').getAll(); c.onsuccess = () => ok(JSON.stringify(c.result) + JSON.stringify(localStorage)); }; }));
  assert(!local.includes(KEY), 'nor on the device');
  assert(sets >= 3);
  assert.deepEqual(errors, []);
  console.log('ok');
} finally {
  await browser.close();
  await site.close();
  api.close();
}
