// The departures page in Chrome, signed in, with the real server code from supabase/functions/departures talking to pretend bus and train services.
// Run: node tests/browser/departures.mjs [folder for screenshots]
import { createServer } from 'node:http';
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { oneBoard } from './one-board.mjs';
import { answer, forget, TravelError } from '../../supabase/functions/departures/board.ts';

const shots = process.argv[2], PORT = 4252, BASE = 'https://buses.example.com/v1', KEY = 'council-key-1';
const wait = ms => new Promise(r => setTimeout(r, ms));
const london = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
const inMin = (m, utc) => (utc ? new Date(Date.now() + m * 6e4).toISOString().slice(11, 16) : london.format(Date.now() + m * 6e4));

/* The pretend services */
let down = false;
const outside = async (url, init) => {
  const u = new URL(url), say = (o, status = 200) => new Response(JSON.stringify(o), { status });
  if (down) return say({}, 503);
  if (u.hostname === 'api1.raildata.org.uk') {
    if (init.headers['x-apikey'] !== 'train-key-1') return say({}, 401);
    const to = u.searchParams.get('filterCrs'), t = (m, etd, name, more) => ({ std: inMin(m), etd, operator: 'ScotRail', serviceID: name, destination: [{ locationName: name }], ...more });
    return say({ crs: 'HYM', locationName: 'Haymarket', generatedAt: new Date().toISOString(), nrccMessages: [{ Value: '<p>Lifts are out of use.</p>' }],
      trainServices: [t(6, 'On time', 'Glasgow Queen Street', { platform: '4', destination: [{ locationName: 'Glasgow Queen Street', via: 'via Falkirk High' }] }), ...(to ? [] : [t(9, inMin(15), 'Dunblane', { platform: '2', delayReason: 'This train has been delayed by a signalling fault' }), t(20, 'Cancelled', 'North Berwick', { isCancelled: true })])] });
  }
  if (init.headers.User_Key !== KEY) return say({}, 401);
  if (u.pathname.endsWith('/GetFilteredStops')) {
    const tram = init.body.includes('PLT'), s = (atcocode, name, NaPTAN, latitude) => ({ atcocode, name, NaPTAN, coordinate: { latitude, longitude: -3.2 } });
    return say({ stops: tram ? [s('9400ZZEDSAS1', 'St Andrew Square', '', 55.954)] : [s('6200200770', 'Spylaw Bank Road', '36232323', 55.91), s('6200200771', 'Spylaw Bank Road', '36232324', 55.911), s('6200200900', 'High Street', '36232999', 55.95)] });
  }
  const e = (n, destination, m, live = true) => ({ publicservicename: n, destination, operator: 'LB', scheduledeparturetime: inMin(m, true), departuretime: live ? inMin(m, true) : null });
  return say({ time: new Date().toISOString(), name: 'x', events: [e('10', 'Western Harbour', 3), e('45', 'Riccarton', 8, false), e('10', 'Western Harbour', 14), e('400', 'Edinburgh Airport', 22), e('10', 'Western Harbour', 26), e('10', 'Western Harbour', 38)] });
};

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
  if (p.endsWith('/functions/v1/departures')) {
    try { return send(200, await answer(JSON.parse(body), { get: async w => kept[w] ?? null, set: async (w, v) => { if (v) kept[w] = v; else delete kept[w]; } }, outside)); } catch (e) {
      if (e instanceof TravelError) return send(200, { why: e.why, message: e.message });
      throw e;
    }
  }
  send(404, { message: p });
}).listen(PORT);

process.env.VITE_SUPABASE_URL = `http://localhost:${PORT}`;
process.env.VITE_SUPABASE_KEY = 'test';
const outDir = '/tmp/life-dashboard-departures-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const site = await preview({ build: { outDir }, preview: { port: 4251, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror', e => errors.push(String(e)));
  await page.setBypassCSP(true);
  await page.setViewport({ width: 1360, height: 900, deviceScaleFactor: shots ? 2 : 1 });
  const shot = async n => { if (shots) { await wait(400); await page.screenshot({ path: `${shots}/${n}.png` }); } };
  const click = async text => {
    const h = await page.evaluateHandle(t => [...document.querySelectorAll('button,summary,.toggle')].filter(b => b.getClientRects().length && !b.disabled).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t), text);
    assert(h.asElement(), `no button "${text}"`);
    await h.asElement().click();
    await wait(200);
  };
  const text = sel => page.$$eval(sel, l => l.map(e => e.innerText.replace(/\s+/g, ' ')).join(' | '));
  const until = async (sel, re) => { let t = ''; for (let i = 0; i < 50; i++) { t = await text(sel); if (re.test(t)) return; await wait(100); } assert.fail(`${sel} never said ${re}: ${t}`); };
  const fits = async () => assert.equal(await page.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth > m.clientWidth; }), false, 'nothing spills out');
  const fill = async (label, value) => { const h = await page.evaluateHandle(l => [...document.querySelectorAll('dialog .field')].filter(f => f.getClientRects().length).find(f => f.querySelector('span').textContent === l)?.querySelector('input'), label); await h.asElement().evaluate(i => { i.focus(); i.select(); }); await h.asElement().type(value); };

  await page.goto('http://localhost:4251/#departures');
  await page.waitForSelector('.sign-in');
  await page.type('input[type=email]', user.email);
  await page.type('input[type=password]', 'x');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.empty');

  // The example shows and leaves nothing behind.
  await click('Show me an example');
  await until('.dp-stop', /Ocean Terminal.*Glasgow/);
  await shot('example');
  await fits();
  await click('Close the example');
  assert(![...rows.values()].some(r => r.kind === 'travel-stop'));

  // A wrong key is refused, a right one works, and neither is ever sent back.
  await click('Connections');
  await fill('Consumer key', 'wrong-key-1');
  await click('Connect');
  await shot('setup');
  const forms = await page.$$('.dp-setup form');
  await forms[0].evaluate(f => f.requestSubmit());
  await until('.dp-setup .error', /not accepted/);
  await fill('Consumer key', 'train-key-1');
  await (await page.$$('.dp-setup form'))[0].evaluate(f => f.requestSubmit());
  await until('.dp-setup', /Connected/);
  await click('Close');

  // A station, limited to one destination.
  await click('Add a stop');
  await fill('Station', 'haymar');
  await until('.dp-found', /Haymarket/);
  await shot('find-station');
  await page.click('.dp-found button');
  await until('.dp-look', /Glasgow Queen Street.*Dunblane/);
  await shot('station-options');
  await click('Only show trains to one station');
  await fill('Station', 'GLQ');
  await until('.dp-to .dp-found', /Glasgow Queen Street/);
  await page.click('.dp-to .dp-found button');
  await until('.dp-look', /^(?!.*Dunblane).*Glasgow/);
  await click('Show all trains');
  await click('Add this station');
  await until('.dp-stop', /Haymarket.*Glasgow Queen Street.*on time · Platform 4 · via Falkirk High.*Dunblane.*, now .*signalling fault.*Cancelled.*Lifts are out of use/);

  // Buses say what is missing, then connect.
  await click('Add a stop');
  await click('Bus');
  await until('dialog', /once the council’s key is connected/);
  await click('Close');
  await click('Connections');
  await fill('Address from the council’s email', `${BASE}/`);
  await fill('Key from the council', KEY);
  await (await page.$$('.dp-setup'))[1].$eval('form', f => f.requestSubmit());
  await until('.dp-setup:last-of-type', /Connected/);
  await click('Close');
  await click('Add a stop');
  await fill('Stop name or number', '36232323');
  await until('.dp-found', /Spylaw Bank Road Stop 36232323$/);
  await page.click('.dp-found button');
  await until('.dp-look', /10 Western Harbour/);
  await click('10');
  await fill('Name', 'To town');
  await shot('stop-options');
  await click('Add this stop');
  await until('.dp-stop', /To town Spylaw Bank Road, only 10/);
  assert.doesNotMatch((await text('.dp-stop')).split(' | ').find(x => /To town/.test(x)), /Riccarton/);
  await click('Add a stop');
  await click('Tram');
  await fill('Tram stop', 'st andrew');
  await until('.dp-found', /St Andrew Square/);
  await page.click('.dp-found button');
  await until('.dp-look', /Riccarton/);
  await click('Add this stop');
  await until('.dp-stop', /St Andrew Square.*45 Riccarton.*timetable/);
  await shot('desktop');
  await fits();

  // Editing and deleting.
  await click('More for St Andrew Square');
  await click('Delete');
  await until('.toast', /recently deleted/);
  await click('Undo');
  await click('More for To town');
  await click('Edit');
  await click('10');
  await click('Save');
  await until('.dp-stop', /To town Spylaw Bank Road 10/);

  // The last times stay when the service stops.
  forget();
  down = true;
  await wait(100);
  await click('Refresh');
  await until('.dp-stop', /Glasgow Queen Street.*National Rail is not answering right now\. These are from \d\d:\d\d/);
  down = false;
  await click('Refresh');
  await until('.dp-stop', /^(?!.*not answering)/);

  // Home, then a phone.
  await page.evaluate(() => { location.hash = 'home'; });
  await oneBoard(page);
  await until('.dp-widget', /Haymarket.*Glasgow.*To town.*St Andrew Square/);
  if (shots) await (await page.$('.dp-widget')).screenshot({ path: `${shots}/home-card.png` });
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: shots ? 2 : 1, isMobile: true, hasTouch: true });
  await page.evaluate(() => { location.hash = 'departures'; });
  await page.waitForSelector('.dp-stop');
  await shot('phone');
  await fits();
  await click('Add a stop');
  await shot('phone-add');
  assert(![...rows.values()].some(r => JSON.stringify(r).includes(KEY)), 'keys never reach the records');
  assert.deepEqual(errors, []);
  console.log('departures: all good');
} finally {
  await browser.close();
  await site.close();
  api.close();
}
