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
  rec('fit-plan', { onCalendar: true, name: 'Half marathon', end: day(146), raceKm: 21.1 }, 'plan'), rec('fit-session', { plan: 'plan', day: day(0), time: null, title: 'Easy run, 5 km', sport: 'run', km: 5, effort: 'easy', done: false, skipped: false }), rec('fit-workout', { day: day(0), sport: 'run', km: 5.1, minutes: 31 }),
  ...[9210, 7400, 11800, 6020, 8800, 10400, 5340].map((steps, i) => rec('fit-steps', { day: day(i - 6), steps })), ...[437, 402, 465, 391, 448, 420, 475, 433].map((minutes, i) => rec('fit-sleep', { day: day(-i), minutes })), ...[2710, 2450, 2980, 2300, 2640, 2810, 2390].map((total, i) => rec('fit-burn', { day: day(-i), total })), ...[9, 14, 12, 18, 16, 21].map((km, i) => rec('fit-workout', { day: day(-7 * i - 1), sport: 'run', km, minutes: km * 6 })),
  rec('setting', { value: 'Biscuit' }, 'setting:creatureName'),
  rec('goal', { title: 'Run a half marathon under two hours', target: day(146), done: false, order: 0 }, 'g1'), rec('goal', { title: 'Read 20 books this year', target: null, done: false, order: 1 }, 'g2'), ...[true, true, false].map((done, order) => rec('milestone', { goal: 'g2', title: 'x', done, order })), rec('xp', { points: 340, day: day(-20) }), rec('xp', { points: 45, day: day(0) }),
  rec('maintenance', { title: 'Clean the washing machine filter', every: 3, unit: 'month', fixed: false, anchor: day(-100), due: day(2), dueFor: null }), rec('renewal', { sort: 'mot', title: 'MOT', expires: day(18), leads: [28, 7, 1], settled: null, renewedOn: null }),
  ...[8.1, 9.4, 7.7, 8.8, 12.9, 9.1].flatMap((kwh, i) => [rec('energy-day', { day: day(i - 6), fuel: 'elec', kwh, slots: 48 }), rec('energy-day', { day: day(i - 6), fuel: 'gas', kwh: kwh * 2, slots: 48 })]),
];
const kinds = { calendar: ['event', 'google-event'], todo: ['todo'], shopping: ['shopping-item'], countdowns: ['countdown'], fitness: ['fit-plan', 'fit-session', 'fit-workout'], health: ['fit-workout', 'fit-steps', 'fit-sleep', 'fit-burn', 'fit-target'], goals: ['goal', 'milestone', 'xp'], home: ['maintenance', 'maintenance-log', 'renewal'], energy: ['energy-day'] };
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
    if (b.have === 7) return send(200, { state: 'on', stamp: 7, parts: t.parts, layout: t.layout ?? null });
    sent++;
    return send(200, { state: 'on', stamp: 7, parts: t.parts, layout: t.layout ?? null, records: records.filter(r => r.kind === 'setting' || t.parts.some(x => kinds[x].includes(r.kind))) });
  }
  if (p.endsWith('/tv_list')) return send(200, [...tvs.values()].filter(t => t.parts).map(t => ({ id: t.id, parts: t.parts, approved_at: new Date(), seen_at: new Date(), layout: t.layout ?? null })));
  if (p.endsWith('/tv_approve')) { const t = [...tvs.values()].find(x => x.code === b.digits && !x.parts); if (t) t.parts = b.parts; return send(200, !!t); }
  if (p.endsWith('/tv_layout')) { const t = tvs.get(b.secret); if (t) t.layout = b.layout; return send(200, !!t); }
  if (p.endsWith('/tv_arrange')) { const t = [...tvs.values()].find(x => x.id === b.tv); if (t) Object.assign(t, { parts: b.parts, layout: b.layout }); return send(200, !!t); }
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
const errors = [], misfits = [];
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
  const until = async (page, f) => { for (let i = 0; i < 120; i++) { if (await page.evaluate(f).catch(() => false)) return; await wait(100); } assert.fail(`never true: ${f}`); };
  const shot = async (page, name) => { if (shots) { await wait(700); await page.screenshot({ path: `${shots}/${name}.png` }); } };
  // Nothing may run off the screen or out of its card, at either width a Fire Stick's browser may report.
  const fits = async (page, name) => { for (const size of [{ width: 1920, height: 1080 }, { width: 960, height: 540 }, { width: 960, height: 480 }]) {
    await page.setViewport(size); await wait(150);
    for (const e of await page.evaluate(() => [...document.querySelectorAll('.tv-room, .tv-room nav, .tv-join, .tv-view, .tv-view .card, .tv-clock, .tv-week li, .tv-tile > *:not(img, .tv-pick, .tv-tree), .tv-two > div:not(.tv-line), .tv-data, .tv-figure, .tv-sheet > section')].filter(e => e.scrollHeight > e.clientHeight + 2 || (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).textOverflow !== 'ellipsis')).map(e => `${e.className || e.tagName} ${e.scrollWidth}x${e.scrollHeight} in ${e.clientWidth}x${e.clientHeight}`))) misfits.push(`${name} at ${size.width}x${size.height}: ${e}`);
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

  await tv.waitForSelector('.tv-board');
  await tv.waitForSelector('.tv-sky');
  const t1 = [...tvs.values()].at(-1), saved = async f => { for (let i = 0; i < 40; i++) { if (t1.layout && f(t1.layout)) return; await wait(100); } assert.fail(`not saved: ${f}, ${JSON.stringify(t1.layout)}`); };
  const pages = page => page.$$eval('nav .tv-icon[aria-label^=Page]', l => l.length);
  const every = async (page, each) => { const n = Math.max(1, await pages(page)); for (let i = 0; i < n; i++) { if (n > 1) { await page.evaluate(x => document.querySelector(`nav [aria-label="Page ${x}"]`).click(), i + 1); await until(page, `document.querySelector('nav [aria-label="Page ${i + 1}"]').ariaPressed === 'true'`); } await each(i); } };
  const seen = new Set();
  await every(tv, async i => {
    await shot(tv, `tv-page-${i + 1}`);
    await fits(tv, `page ${i + 1}`);
    for (const id of await tv.$$eval('.tv-tile', l => l.map(e => e.dataset.card))) seen.add(id);
    if (!i) {
      assert.match(await text(tv, '.tv-hero'), /(Starts|Ends) in|Tomorrow|Today|Now/i);
      assert.match(await text(tv, '[data-card=today]'), /Late shift 14:00 to 22:00/);
      assert.equal(await tv.$$eval('[data-card=today] .done', l => l.map(e => e.innerText.trim()).join()), 'Easy run, 5 km', 'the run that was done is crossed off');
    }
  });
  assert.equal(seen.size, 19, `every card, saw ${[...seen]}`);

  // Arranging on the television itself: bigger text, fewer columns, another view, a card moved, resized and taken off.
  await click(tv, 'Arrange');
  await tv.waitForSelector('.editing');
  await tv.evaluate(() => document.querySelector('nav [aria-label="Page 1"]').click()); await tv.waitForSelector('[data-card=sleep]');
  await shot(tv, 'tv-arrange');
  await tv.click('[data-card=sleep] .tv-pick'); await until(tv, () => !!document.querySelector('.picked'));
  await click(tv, 'Earlier'); await click(tv, 'Wider'); await shot(tv, 'tv-arrange-card'); await fits(tv, 'a card being moved');
  await saved(l => l.cards.findIndex(c => c.id === 'sleep') === 2 && l.cards.find(c => c.id === 'sleep').w === 2);
  await click(tv, 'Take off'); await saved(l => !l.cards.some(c => c.id === 'sleep'));
  await click(tv, 'Add'); await tv.waitForSelector('.tv-sheet'); await click(tv, 'Sleep'); await saved(l => l.cards[0].id === 'sleep');
  await click(tv, 'Done');
  await click(tv, 'Background'); await tv.waitForSelector('.tv-views'); await shot(tv, 'tv-views'); await fits(tv, 'the views'); await click(tv, 'Snow'); await click(tv, 'Close');
  assert.match(await tv.$eval('.tv-back', e => e.style.backgroundImage), /snow/);
  for (const size of ['Medium', 'Small']) { await until(tv, `[...document.querySelectorAll('nav button')].some(b => b.textContent === '${size}')`); await click(tv, size); }
  await saved(l => l.size === 'large' && l.view === 'snow');
  await click(tv, 'Done');
  await every(tv, async i => { await fits(tv, `large, page ${i + 1}`); if (!i) await shot(tv, 'tv-large'); });
  t1.layout = { ...t1.layout, size: 'small', cols: 4 }; await tv.evaluate(() => dispatchEvent(new Event('online'))); // as a phone would change it
  await until(tv, () => document.querySelector('.tv-room').style.getPropertyValue('--u') === '0.65rem');
  await every(tv, async i => { await fits(tv, `small, page ${i + 1}`); if (!i) await shot(tv, 'tv-small'); });

  // From the phone: what it may show, the dim hours and the cards, without a new code.
  await phone.reload(); await until(phone, () => [...document.querySelectorAll('button')].some(b => b.textContent === 'Arrange'));
  await click(phone, 'Arrange'); await phone.waitForSelector('.tv-plan');
  const toggle = label => phone.evaluate(t => [...document.querySelectorAll('.dialog .toggle')].find(x => x.textContent.includes(t)).querySelector('input').click(), label);
  await toggle('Dim the screen'); await until(phone, () => document.querySelectorAll('.dialog input[type=time]').length === 2);
  await toggle('Shopping list');
  await shot(phone, 'phone-arrange');
  assert(await phone.evaluate(() => document.querySelector('dialog').scrollWidth <= document.querySelector('dialog').clientWidth), 'nothing sticks out on a phone');
  const keep = t1.layout;
  await click(phone, 'Save'); await until(phone, () => !document.querySelector('dialog'));
  assert(!t1.parts.includes('shopping') && t1.layout.dim.on && t1.layout.size === 'small');
  // Dark now, until something is pressed.
  t1.layout = { ...keep, size: 'medium', cols: 3, dim: { on: true, from: '00:00', to: '23:59', level: .55 } };
  await tv.evaluate(() => { const n = Date.now; Date.now = () => n() + 9e4; dispatchEvent(new Event('online')); });
  await tv.waitForSelector('.tv-dim', { timeout: 20_000 });
  assert(!(await tv.$('[data-card=shopping]')));
  await shot(tv, 'tv-dim');
  await tv.keyboard.press('ArrowDown'); await until(tv, () => !document.querySelector('.tv-dim'));
  t1.layout = { ...t1.layout, dim: { ...t1.layout.dim, on: false } }; await tv.evaluate(() => dispatchEvent(new Event('online')));

  // The cat: comes to the tree when asked to nap there, and stays on the screen.
  await tv.evaluate(() => document.querySelector('[aria-label="Feed or play with the cat"]').click()); await tv.waitForSelector('.tv-sheet');
  assert.match(await text(tv, '.tv-sheet'), /Biscuit.*Feed.*Play.*Nap on the cat tree/); await shot(tv, 'tv-cat-menu'); await fits(tv, 'the cat’s menu');
  await tv.evaluate(() => document.querySelector('.tv-sheet footer button')?.click());
  for (let i = 1; !(await tv.$('.tv-tree')); i++) await tv.evaluate(x => document.querySelector(`nav [aria-label="Page ${x}"]`).click(), i), await wait(200);
  await tv.evaluate(() => document.querySelector('[aria-label="Feed or play with the cat"]').click()); await tv.waitForSelector('.tv-sheet');
  await click(tv, 'Nap on the cat tree');
  await until(tv, () => { if (document.querySelector('.tv-cat').dataset.pose !== 'sleep') return false; const c = document.querySelector('.tv-cat').getBoundingClientRect(), t = document.querySelector('.tv-tree').getBoundingClientRect(); return c.left > t.left && c.left < t.right && c.top > t.top && c.top < t.bottom; }); // he may have been asleep somewhere else when asked
  await shot(tv, 'tv-cat-tree');

  // Hiding leaves the time and weather, and lasts through a reload. Nothing personal is kept on the television.
  await click(tv, 'Hide');
  await tv.reload();
  await tv.waitForSelector('.tv-room.hidden .tv-sky');
  assert.doesNotMatch(await text(tv, 'body'), /Dentist|Late shift|Milk/);
  await fits(tv, 'hidden'); await shot(tv, 'tv-hidden');
  assert.doesNotMatch(await tv.evaluate(() => JSON.stringify({ ...localStorage })), /Dentist|Late shift|Milk/);
  assert(!(await tv.evaluate(async () => (await indexedDB.databases()).length)), 'no records are saved on it');
  await click(tv, 'Show');
  await tv.waitForSelector('.tv-board');

  // Inside the Fire Stick app: his apps, and the remote's arrows.
  const box = await open(await browsers[0].createBrowserContext(), { width: 960, height: 540 }, 'http://localhost:4250/tv', () => {
    const pic = (w, h, c) => { const e = document.createElement('canvas'); e.width = w; e.height = h; const x = e.getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, w, h); return e.toDataURL(); };
    window.opened = [];
    window.auto = true;
    window.LifeBox = { info: () => JSON.stringify({ version: 2, sdk: 28, auto: window.auto }), autostart: on => { window.auto = on; }, open: id => window.opened.push(id), apps: () => JSON.stringify(['Zoo', 'Netflix', 'BBC iPlayer', 'Prime Video', 'YouTube', 'Disney+', 'ITVX', 'Downloader', 'Silk'].map((name, i) => ({ id: `a.${name}`, name, picture: pic(i % 3 ? 320 : 96, i % 3 ? 180 : 96, `hsl(${i * 40} 60% 40%)`), wide: !!(i % 3) }))) };
  });
  await box.waitForSelector('.tv-code');
  [...tvs.values()].at(-1).parts = Object.keys(kinds);
  await box.evaluate(() => dispatchEvent(new Event('online')));
  await box.waitForSelector('.tv-dock');
  assert.deepEqual(await box.$$eval('.tv-dock .tv-app', l => l.map(e => e.ariaLabel)), ['Netflix', 'BBC iPlayer', 'Prime Video', 'YouTube', 'Disney+', 'ITVX']);
  await shot(box, 'tv-app-first'); await fits(box, 'in the app');
  await box.keyboard.press('ArrowDown'); // the first press puts the highlight on the page that is showing
  const at = () => box.evaluate(() => document.activeElement.ariaLabel ?? document.activeElement.textContent.trim());
  assert.equal(await at(), 'Page 1');
  await box.keyboard.press('ArrowRight'); assert.equal(await at(), 'Page 2');
  await box.keyboard.press('ArrowLeft'); await box.keyboard.press('ArrowLeft'); await box.keyboard.press('ArrowUp');
  assert.match(await at(), /Prime Video|ITVX/, 'the apps can be reached');
  await box.keyboard.press('ArrowUp'); await box.keyboard.press('ArrowLeft');
  await shot(box, 'tv-app');
  const name = await at();
  await box.keyboard.press('Enter');
  assert.deepEqual(await box.evaluate(() => window.opened), [`a.${name}`]);
  // Holding OK puts an app where he wants it, and does not open it.
  const dock = () => box.$$eval('.tv-dock .tv-app', l => l.map(e => e.ariaLabel)), was = await dock();
  // A stick sends a held OK as many presses that are not marked as repeats, and one release.
  await box.evaluate(async () => { const key = type => document.activeElement.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', bubbles: true, cancelable: true })) && type === 'keydown' && document.activeElement.click(); for (let i = 0; i < 24; i++) { key('keydown'); await new Promise(r => setTimeout(r, i ? 50 : 450)); } key('keyup'); });
  await box.waitForSelector('.tv-places'); await shot(box, 'tv-app-place');
  await until(box, () => !!document.activeElement.closest('.tv-sheet'));
  assert.equal(await box.evaluate(() => window.opened.length), 1);
  await box.evaluate(() => document.querySelectorAll('.tv-places button')[5].click());
  await until(box, () => !document.querySelector('.tv-sheet'));
  const want = [...was], from = was.indexOf(name); [want[from], want[5]] = [want[5], want[from]];
  assert.deepEqual(await dock(), want, 'the two apps change places');
  await click(box, 'Arrange'); await box.waitForSelector('.editing'); await shot(box, 'tv-app-arrange'); await fits(box, 'arranging in the app');
  // One normal press is enough here, for a remote that does not report a long one.
  await box.evaluate(() => document.querySelector('.tv-dock .tv-app').focus()); await box.keyboard.press('Enter');
  await box.waitForSelector('.tv-places'); assert.equal(await box.evaluate(() => window.opened.length), 1);
  assert.equal(await box.evaluate(() => window.lifeBack()), true); await until(box, () => !document.querySelector('.tv-sheet'));
  await click(box, 'Start-up: on'); await until(box, () => window.auto === false && [...document.querySelectorAll('button')].some(b => b.textContent === 'Start-up: off'));
  assert.equal(await box.evaluate(() => window.lifeBack()), true);
  await box.evaluate(() => window.lifeApps()); // as when he comes back from it
  await click(box, 'All apps');
  await box.waitForSelector('.tv-apps');
  assert.equal(await box.$$eval('.tv-apps .tv-app', l => l.length), 9);
  await until(box, () => !!document.activeElement.closest('.tv-apps')); // the highlight moves into the list
  assert.equal(await box.$eval('.tv-apps .tv-app', e => e.ariaLabel), name, 'what he opens most comes first');
  await shot(box, 'tv-all-apps');
  await click(box, 'Move apps'); await until(box, () => !!document.activeElement.closest('.tv-apps'));
  await shot(box, 'tv-move-apps'); await fits(box, 'moving apps');
  const mover = await at(), count = await box.evaluate(() => window.opened.length);
  await box.keyboard.press('Enter'); await box.waitForSelector('.tv-places'); await until(box, () => !!document.activeElement.closest('.tv-sheet'));
  await box.keyboard.press('ArrowRight'); await box.keyboard.press('Enter'); await until(box, () => !document.querySelector('.tv-sheet'));
  assert.equal((await dock())[1], mover); assert.equal(await box.evaluate(() => window.opened.length), count);
  assert.equal(await box.evaluate(() => window.lifeBack()), true, 'Back first ends the moving');
  assert.equal(await box.evaluate(() => window.lifeBack()), true); await box.waitForSelector('.tv-board');
  assert.equal(await box.evaluate(() => window.lifeBack()), false, 'then Back leaves the app');
  await box.close();

  // Nothing is sent twice, a lost connection keeps the picture, and a removed television goes back to a code.
  const before = sent, look = () => tv.evaluate(() => dispatchEvent(new Event('online')));
  await look(); await wait(300);
  assert.equal(sent, before);
  down = true; await look(); await wait(300);
  assert(await tv.$('.tv-board'), 'it keeps showing what it has');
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
  assert.deepEqual(misfits, []);
  assert.deepEqual(errors, []);
  console.log('ok');
} finally {
  if (misfits.length) console.log(misfits.join('\n'));
  await Promise.all(browsers.map(b => b.close()));
  await site.close();
  api.close();
}
