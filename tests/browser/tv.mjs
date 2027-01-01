// The television page and the code that lets it in, against a stand-in server. Run: node tests/browser/tv.mjs [folder for screenshots]
// The server's own rules are tested in supabase/tests/tv_test.sql.
import { createServer } from 'node:http';
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const PORT = 4251, shots = process.argv[2];
const user = { id: '00000000-0000-0000-0000-00000000000a', email: 'me@example.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2027-01-01T00:00:00Z' };
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const day = n => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let n = 0;
const rec = (kind, data, id = `r${++n}`) => ({ id, kind, data, createdAt: Date.now() - 9 * 864e5 });
const event = (title, on, time = null, endTime = null, more = {}) => rec('event', { title, day: day(on), endDay: null, time, endTime, repeat: null, ...more });
const records = [
  event('Late shift', 0, '14:00', '22:00', { shift: 'a' }), event('Late shift', 1, '14:00', '22:00', { shift: 'a' }), event('Boiler service', 0, '09:30', '10:30'), event('Dinner with friends at the Italian place round the corner', 1, '18:30'),
  rec('google-event', { title: 'Dentist', at: [[day(2), '11:15', null, '11:45']] }), rec('google-event', { title: 'Weekend away', at: [[day(4), null, day(6), null]] }), ...['Parcel', 'Call the bank', 'Quiz night', 'Film'].map((t, i) => event(t, 3, `1${i}:00`)),
  ...['Renew library books', 'Book the car in for its service', 'Water the plants', 'Order cat food', 'Sort the photos from the summer trip', 'Ring the surgery about the results', 'Find a good present for the wedding', 'Take the old paint to the recycling centre'].map((text, i) => rec('todo', { text, done: false, starred: false, due: i < 2 ? day(i) : null, order: i })),
  ...['Milk', 'Oats', 'Chicken thighs', 'Spinach', 'Coffee beans'].map((text, order) => rec('shopping-item', { text, bought: false, order })),
  ...[['Edinburgh half marathon', 146], ['Mum’s birthday', 23], ['Holiday', 58]].map(([title, d]) => rec('countdown', { title, day: day(d), time: null, repeat: null, from: day(-5) })),
  rec('fit-plan', { onCalendar: true }, 'plan'), rec('fit-session', { plan: 'plan', day: day(0), time: null, title: 'Easy run, 5 km', sport: 'run', km: 5, effort: 'easy', done: false, skipped: false }), rec('fit-workout', { day: day(0), sport: 'run', km: 5.1, minutes: 31 }),
  ...[9210, 7400, 11800, 6020, 8800, 10400, 5340].map((steps, i) => rec('fit-steps', { day: day(i - 6), steps })), rec('fit-sleep', { day: day(0), minutes: 437 }),
  rec('goal', { title: 'Run a half marathon under two hours', target: day(146), done: false, order: 0 }, 'g1'), rec('goal', { title: 'Read 20 books this year', target: null, done: false, order: 1 }, 'g2'), ...[true, true, false].map((done, order) => rec('milestone', { goal: 'g2', title: 'x', done, order })), rec('xp', { points: 340, day: day(-20) }), rec('xp', { points: 45, day: day(0) }),
  rec('maintenance', { title: 'Clean the washing machine filter', every: 3, unit: 'month', fixed: false, anchor: day(-100), due: day(2), dueFor: null }), rec('renewal', { sort: 'mot', title: 'MOT', expires: day(18), leads: [28, 7, 1], settled: null, renewedOn: null }),
  ...[8.1, 9.4, 7.7, 8.8, 12.9, 9.1].flatMap((kwh, i) => [rec('energy-day', { day: day(i - 6), fuel: 'elec', kwh, slots: 48 }), rec('energy-day', { day: day(i - 6), fuel: 'gas', kwh: kwh * 2, slots: 48 })]),
];
const kinds = { calendar: ['event', 'google-event'], todo: ['todo'], shopping: ['shopping-item'], countdowns: ['countdown'], fitness: ['fit-plan', 'fit-session', 'fit-workout'], health: ['fit-workout', 'fit-steps', 'fit-sleep', 'fit-target'], goals: ['goal', 'milestone', 'xp'], home: ['maintenance', 'maintenance-log', 'renewal'], energy: ['energy-day'] };
const tvs = new Map();
let down = false, sent = 0;
const api = createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  const p = new URL(req.url, 'http://x').pathname, b = body ? JSON.parse(body) : {};
  const send = (code, data) => { res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }); res.end(data === undefined ? '' : JSON.stringify(data)); };
  if (req.method === 'OPTIONS') return send(200);
  if (down) return send(503, {});
  if (p === '/auth/v1/token') return send(200, { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, session_id: 's', exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`, refresh_token: 'r', expires_in: 3600, token_type: 'bearer', user });
  if (p.endsWith('/am_i_signed_in')) return send(200, true);
  if (p.endsWith('/list_devices') || p.endsWith('/records')) return send(200, []);
  if (p.endsWith('/push_records')) return send(204);
  if (p.endsWith('/tv_ask')) { const code = String(100000 + tvs.size); tvs.set(b.secret, { id: code, code }); return send(200, code); }
  if (p.endsWith('/tv_read')) {
    const t = tvs.get(b.secret);
    if (!t) return send(200, { state: 'gone' });
    if (!t.parts) return send(200, { state: 'waiting' });
    if (b.have === 7) return send(200, { state: 'on', stamp: 7, parts: t.parts });
    sent++;
    return send(200, { state: 'on', stamp: 7, parts: t.parts, records: records.filter(r => t.parts.some(x => kinds[x].includes(r.kind))) });
  }
  if (p.endsWith('/tv_list')) return send(200, [...tvs.values()].filter(t => t.parts).map(t => ({ id: t.id, parts: t.parts, approved_at: new Date(), seen_at: new Date() })));
  if (p.endsWith('/tv_approve')) { const t = [...tvs.values()].find(x => x.code === b.digits && !x.parts); if (t) t.parts = b.parts; return send(200, !!t); }
  if (p.endsWith('/tv_remove')) { for (const [k, t] of tvs) if (t.id === b.tv) tvs.delete(k); return send(200, true); }
  send(404, { message: p });
}).listen(PORT);

process.env.VITE_SUPABASE_URL = `http://localhost:${PORT}`;
process.env.VITE_SUPABASE_KEY = 'test';
process.env.VITE_WEATHER = 'on';
const outDir = '/tmp/life-dashboard-tv-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const site = await preview({ build: { outDir }, preview: { port: 4250, strictPort: true }, logLevel: 'error' });
const browsers = await Promise.all([0, 1].map(() => puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] })));
const wait = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
const weather = url => {
  const H = 3600, now = Math.floor(Date.now() / 1e3), zero = Math.floor(now / (24 * H)) * 24 * H, hours = Array.from({ length: 144 }, (_, i) => zero + i * H), days = [0, 1, 2, 3, 4, 5];
  return { current: { temperature_2m: 3.4, apparent_temperature: 0, weather_code: 61, is_day: 0, wind_speed_10m: 11 }, hourly: { time: hours, temperature_2m: hours.map((_, i) => 4 + 3 * Math.sin(i / 4)), weather_code: hours.map((_, i) => [61, 63, 3, 2, 0, 1][i % 6]), is_day: hours.map(() => 0), precipitation_probability: hours.map(() => 65) },
    daily: { time: days.map(d => zero + d * 24 * H), weather_code: [2, 61, 71, 3, 0, 95], temperature_2m_max: [5, 6, 2, 4, 7, 8], temperature_2m_min: [1, 2, -3, -1, 2, 3], precipitation_probability_max: [65, 80, 70, 10, 0, 90], sunrise: days.map(d => zero + d * 24 * H + 8 * H), sunset: days.map(d => zero + d * 24 * H + 16 * H) } };
};
try {
  const open = async (b, size, url, before) => {
    const page = await b.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', e => errors.push(String(e)));
    await page.setBypassCSP(true); // the stand-in server is not in the security policy
    await page.setViewport(size);
    await page.setRequestInterception(true);
    page.on('request', r => (/open-meteo/.test(r.url()) ? r.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(weather(r.url())) }) : r.continue()));
    if (before) await page.evaluateOnNewDocument(before);
    await page.goto(url);
    return page;
  };
  const click = (page, text) => page.evaluate(t => { const b = [...document.querySelectorAll('button')].filter(x => x.getClientRects().length).reverse().find(x => x.textContent.trim() === t); if (!b) throw new Error(`no button ${t}`); b.click(); }, text);
  const text = (page, sel) => page.$eval(sel, e => e.innerText.replace(/\s+/g, ' '));
  const until = async (page, f) => { for (let i = 0; i < 80; i++) { if (await page.evaluate(f).catch(() => false)) return; await wait(100); } assert.fail(`never true: ${f}`); };
  const shot = async (page, name) => { if (shots) { await wait(700); await page.screenshot({ path: `${shots}/${name}.png` }); } };
  // Nothing may run off the screen or out of its card, at either width a Fire Stick's browser may report.
  const fits = async (page, name) => { for (const size of [{ width: 1920, height: 1080 }, { width: 960, height: 540 }, { width: 960, height: 480 }]) {
    await page.setViewport(size); await wait(150);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.tv-room, .tv-join, .tv-view, .tv-view .card, .tv-clock, .tv-week ol, .tv-week li, .tv-tile > *, .tv-two > div:not(.tv-line)')].filter(e => e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 2).map(e => `${e.className || e.tagName} ${e.scrollWidth}x${e.scrollHeight} in ${e.clientWidth}x${e.clientHeight}`)), [], `${name} at ${size.width}x${size.height}`);
  } await page.setViewport({ width: 1920, height: 1080 }); };

  const tv = await open(browsers[0], { width: 1920, height: 1080 }, 'http://localhost:4250/tv');
  await tv.waitForSelector('.tv-code');
  const code = (await text(tv, '.tv-code')).replace(/\D/g, '');
  assert.match(code, /^\d{6}$/);
  await fits(tv, 'code');
  await shot(tv, 'tv-code');

  // Approved from a phone that is signed in.
  const phone = await open(browsers[1], { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, 'http://localhost:4250/#preferences');
  await phone.waitForSelector('.sign-in');
  await phone.type('input[type=email]', user.email);
  await phone.type('input[type=password]', 'x');
  await phone.keyboard.press('Enter');
  await until(phone, () => [...document.querySelectorAll('button')].some(b => b.textContent === 'Add a TV'));
  await click(phone, 'Add a TV');
  await until(phone, () => !!document.activeElement.closest('.add-tv input')); // typing any sooner loses letters while the box is still opening
  await phone.type('.add-tv input', '999999');
  await until(phone, () => !document.querySelector('.add-tv .primary').disabled);
  await click(phone, 'Connect the TV');
  await until(phone, () => /That code is not right/.test(document.body.innerText));
  await phone.$eval('.add-tv input', e => e.select());
  await phone.type('.add-tv input', `${code.slice(0, 3)} ${code.slice(3)}`);
  await phone.evaluate(() => [...document.querySelectorAll('.add-tv .toggle')].filter(t => /To do|Shopping/.test(t.textContent)).forEach(t => t.querySelector('input').click()));
  await shot(phone, 'phone-add');
  await until(phone, () => !document.querySelector('.add-tv .primary').disabled);
  await click(phone, 'Connect the TV');
  await until(phone, () => /Shows calendar and shifts, to do list/.test(document.body.innerText));

  await tv.waitForSelector('.tv-now');
  await tv.waitForSelector('.tv-sky');
  assert.match(await text(tv, '.tv-two'), /Late shift 14:00 to 22:00.*Boiler service 09:30 to 10:30.*Tomorrow/);
  assert.match(await text(tv, '.tv-hero'), /(Starts|Ends) in/);
  assert.equal(await tv.$$eval('.tv-two .done', l => l.map(e => e.innerText.trim()).join()), 'Easy run, 5 km', 'the run that was done is crossed off');
  // Every card in turn, without waiting for the clock to bring it round.
  const seen = new Set();
  for (let i = 0; i < 4; i++) {
    await shot(tv, `tv-now-${i}`);
    await fits(tv, `now ${i}`);
    for (const id of await tv.$$eval('.tv-tile', l => l.map(e => e.dataset.tile))) seen.add(id);
    if (seen.size < 8) await wait(9000);
  }
  for (const id of ['health', 'goals', 'active', 'countdowns', 'home', 'todo', 'shopping', 'energy']) assert(seen.has(id), `a card for ${id}, saw ${[...seen]}`);
  await click(tv, 'Week');
  await tv.waitForSelector('.tv-week');
  assert.equal(await tv.$$eval('.tv-week li', l => l.length), 7);
  assert.match(await text(tv, '.tv-week'), /Dentist/);
  await fits(tv, 'week'); await shot(tv, 'tv-week');
  await click(tv, 'Lists');
  await tv.waitForSelector('.tv-lists');
  assert.match(await text(tv, '.tv-lists'), /Renew library books Today .*Coffee beans.*days Mum’s birthday/);
  assert(await tv.$eval('.tv-lists .late', e => e.getBoundingClientRect().bottom <= e.closest('li').getBoundingClientRect().bottom && !!document.elementsFromPoint(e.getBoundingClientRect().x + 5, e.getBoundingClientRect().y + 5).includes(e)), 'the due day can be seen');
  assert.deepEqual(await tv.$$eval('.tv-lists li span', l => l.filter(e => e.scrollHeight > e.clientHeight + 2 && getComputedStyle(e).overflowY !== 'hidden').map(e => e.textContent)), [], 'long tasks do not run into the next');
  await fits(tv, 'lists'); await shot(tv, 'tv-lists');

  // Hiding leaves the time and weather, and lasts through a reload. Nothing personal is kept on the television.
  await click(tv, 'Hide');
  await tv.reload();
  await tv.waitForSelector('.tv-room.hidden .tv-sky');
  assert.doesNotMatch(await text(tv, 'body'), /Dentist|Late shift|Milk/);
  await fits(tv, 'hidden'); await shot(tv, 'tv-hidden');
  assert.doesNotMatch(await tv.evaluate(() => JSON.stringify({ ...localStorage })), /Dentist|Late shift|Milk/);
  assert(!(await tv.evaluate(async () => (await indexedDB.databases()).length)), 'no records are saved on it');
  await click(tv, 'Show');
  await tv.waitForSelector('.tv-now');

  // Inside the Fire Stick app: his apps, and the remote's arrows.
  const box = await open(await browsers[0].createBrowserContext(), { width: 960, height: 540 }, 'http://localhost:4250/tv', () => {
    const pic = (w, h, c) => { const e = document.createElement('canvas'); e.width = w; e.height = h; const x = e.getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, w, h); return e.toDataURL(); };
    window.opened = [];
    window.LifeBox = { open: id => window.opened.push(id), apps: () => JSON.stringify(['Zoo', 'Netflix', 'BBC iPlayer', 'Prime Video', 'YouTube', 'Disney+', 'ITVX', 'Downloader', 'Silk'].map((name, i) => ({ id: `a.${name}`, name, picture: pic(i % 3 ? 320 : 96, i % 3 ? 180 : 96, `hsl(${i * 40} 60% 40%)`), wide: !!(i % 3) }))) };
  });
  await box.waitForSelector('.tv-code');
  [...tvs.values()].at(-1).parts = Object.keys(kinds);
  await box.evaluate(() => dispatchEvent(new Event('online')));
  await box.waitForSelector('.tv-dock');
  assert.deepEqual(await box.$$eval('.tv-dock .tv-app', l => l.map(e => e.ariaLabel)), ['Netflix', 'BBC iPlayer', 'Prime Video', 'YouTube', 'Disney+', 'ITVX']);
  await shot(box, 'tv-app-first'); await fits(box, 'in the app');
  await box.keyboard.press('ArrowDown'); // the first press puts the highlight on the page that is showing
  const at = () => box.evaluate(() => document.activeElement.ariaLabel ?? document.activeElement.textContent.trim());
  assert.equal(await at(), 'Now');
  await box.keyboard.press('ArrowRight'); assert.equal(await at(), 'Week');
  await box.keyboard.press('ArrowLeft'); await box.keyboard.press('ArrowLeft'); await box.keyboard.press('ArrowUp');
  assert.match(await at(), /Prime Video|ITVX/, 'the apps can be reached');
  await box.keyboard.press('ArrowUp'); await box.keyboard.press('ArrowLeft');
  await shot(box, 'tv-app');
  const name = await at();
  await box.keyboard.press('Enter');
  assert.deepEqual(await box.evaluate(() => window.opened), [`a.${name}`]);
  await box.evaluate(() => window.lifeApps()); // as when he comes back from it
  await click(box, 'All apps');
  await box.waitForSelector('.tv-apps');
  assert.equal(await box.$$eval('.tv-apps .tv-app', l => l.length), 9);
  assert(await box.evaluate(() => !!document.activeElement.closest('.tv-apps')), 'the highlight moves into the list');
  assert.equal(await box.$eval('.tv-apps .tv-app', e => e.ariaLabel), name, 'what he opens most comes first');
  await shot(box, 'tv-all-apps');
  assert.equal(await box.evaluate(() => window.lifeBack()), true); await box.waitForSelector('.tv-now');
  assert.equal(await box.evaluate(() => window.lifeBack()), false, 'then Back leaves the app');
  await box.close();

  // Nothing is sent twice, a lost connection keeps the picture, and a removed television goes back to a code.
  const before = sent, look = () => tv.evaluate(() => dispatchEvent(new Event('online')));
  await look(); await wait(300);
  assert.equal(sent, before);
  down = true; await look(); await wait(300);
  assert(await tv.$('.tv-now'), 'it keeps showing what it has');
  down = false;
  await click(phone, 'Remove');
  await wait(200);
  await phone.evaluate(() => [...document.querySelectorAll('dialog')].at(-1).querySelector('.danger').click());
  await wait(300);
  await look();
  await tv.waitForSelector('.tv-code');
  assert.doesNotMatch(await text(tv, 'body'), /Dentist|Late shift|Milk/);
  // The service worker, once the whole app was opened in the same browser, must not swallow the television's page.
  await phone.evaluate(() => navigator.serviceWorker.ready);
  await phone.goto('http://localhost:4250/tv');
  await phone.waitForSelector('.tv-code');
  assert.deepEqual(errors, []);
  console.log('ok');
} finally {
  await Promise.all(browsers.map(b => b.close()));
  await site.close();
  api.close();
}
