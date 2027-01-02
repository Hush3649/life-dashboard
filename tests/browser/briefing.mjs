// The home page's weather and morning briefing, against a pretend weather service. Run: node tests/browser/briefing.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
process.env.VITE_WEATHER = 'on';
const outDir = '/tmp/life-dashboard-briefing-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4247, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [], asked = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
// What the service says. The time of day, the sky and whether it answers can be changed between loads.
const sky = { code: 2, day: 1, down: false };
const answer = url => {
  const q = url.searchParams;
  if (url.hostname.startsWith('geocoding')) return { results: [{ name: 'Tokyo', admin1: 'Tokyo', country: 'Japan', latitude: 35.69, longitude: 139.69, timezone: 'Asia/Tokyo' }] };
  const H = 3600, now = Math.floor(Date.now() / 1e3), zero = Math.floor(now / (24 * H)) * 24 * H, hours = Array.from({ length: 144 }, (_, i) => zero + i * H);
  assert.equal(q.get('timeformat'), 'unixtime');
  return {
    current: { temperature_2m: q.get('latitude') === '35.69' ? 11.2 : 3.4, apparent_temperature: -0.6, weather_code: sky.code, is_day: sky.day, wind_speed_10m: 11 },
    hourly: { time: hours, temperature_2m: hours.map((_, i) => 4 + 3 * Math.sin(i / 4)), weather_code: hours.map((t, i) => (t - now < 4 * H ? sky.code : [61, 63, 3, 2, 0, 1][i % 6])), is_day: hours.map(t => (sky.day ? +(t - now < 5 * H) : 0)), precipitation_probability: hours.map(t => (t - now < 4 * H ? 5 : 65)) },
    daily: { time: [0, 1, 2, 3, 4, 5].map(d => zero + d * 24 * H), weather_code: [2, 61, 71, 3, 0, 95], temperature_2m_max: [5, 6, 2, 4, 7, 8], temperature_2m_min: [1, 2, -3, -1, 2, 3], precipitation_probability_max: [65, 80, 70, 10, 0, 90],
      sunrise: [0, 1, 2, 3, 4, 5].map(d => (sky.day ? now - 4 * H : zero - 20 * H) + d * 24 * H), sunset: [0, 1, 2, 3, 4, 5].map(d => (sky.day ? now + 4 * H : zero - 12 * H) + d * 24 * H) },
  };
};
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => m.type() === 'error' && !(sky.down && /ERR_FAILED|503/.test(m.text())) && errors.push(m.text()));
  await page.setRequestInterception(true);
  page.on('request', r => {
    const url = new URL(r.url());
    if (/duckduckgo/.test(url.hostname)) return void r.respond({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' });
    if (!url.hostname.endsWith('open-meteo.com')) return void r.continue();
    asked.push(url.href);
    void r.respond(sky.down ? { status: 503, headers: { 'Access-Control-Allow-Origin': '*' }, body: '' } : { status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(answer(url)) });
  });
  const shot = async (n, sel) => { if (shots) { await wait(500); await (sel ? await page.$(sel) : page).screenshot({ path: `${shots}/${n}.png` }); } };
  const click = async text => {
    const h = await page.evaluateHandle(t => [...document.querySelectorAll('button,label')].filter(b => b.getClientRects().length).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t), text);
    assert(h.asElement(), `no button "${text}"`);
    await h.asElement().click();
    await wait(120);
  };
  const text = sel => page.$eval(sel, e => e.innerText.replace(/\s+/g, ' '));
  // The app's security policy stops puppeteer's own waitForFunction.
  const until = async f => { for (let i = 0; i < 60; i++) { if (await page.evaluate(f).catch(() => false)) return; await wait(100); } assert.fail(`never true: ${f}`); };
  const fits = async () => assert.deepEqual(await page.$$eval('.wx, .brief', l => l.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className)), [], 'nothing spills out');

  await page.setViewport({ width: 1360, height: 1500 });
  await page.goto('http://localhost:4247/');
  await page.waitForSelector('.hello');
  // This is about the cards at full width, which Home shows side by side on one board.
  await click('Customise Home'); await click('Choose cards'); await click('One board'); await click('Done');
  await page.waitForSelector('.wx-temp');
  assert.match(await text('.wx'), /\d\d:\d\d .*Edinburgh 3° Partly cloudy, feels like -1°/);
  assert.match(await text('.wx'), /Rain likely from \d\d:\d\d/);
  assert.equal(await page.$('.hello p'), null, 'the date is not shown twice');
  assert.deepEqual(await page.$$eval('.home-grid > .slot', l => l.map(e => e.dataset.card).filter(c => /weather|briefing/.test(c))), ['own:weather', 'own:briefing']);
  await click('Show me examples');

  // Shifts: none, then a pattern.
  assert.match(await text('.brief'), /No shifts in your calendar yet/);
  await click('Add shifts');
  await page.type('.brief-form input', 'Day shift');
  await page.$eval('.brief-form input[type=number]', e => { e.value = '4'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('.brief-form .toggle input');
  await wait(100);
  assert.match(await text('.brief-form'), /4 days of this shift, then 3 days without it/);
  await shot('shifts');
  await page.click('.brief-form .btn.primary');
  await wait(150);
  assert.match(await text('.brief'), /Day shift 09:00 to 17:00/);
  await click('Edit shifts');
  await click('Edit Day shift');
  await page.$eval('.brief-form input', e => e.select());
  await page.type('.brief-form input', 'Day shifts');
  await shot('shifts-edit');
  await click('Save');
  await click('Close');
  assert.match(await text('.brief'), /Day shifts 09:00 to 17:00/);
  await shot('desktop');
  await fits();

  // Another town, its own clock, and back.
  await click('Edinburgh, change location');
  await page.type('dialog input', 'Toky');
  await page.waitForSelector('.wx-places small');
  await shot('place');
  await page.click('.wx-places button');
  await until(() => /Tokyo.*there/s.test(document.querySelector('.wx').innerText) && /11°/.test(document.querySelector('.wx-temp').innerText));
  assert.match(await text('.brief'), /Weather in Tokyo 11°/);
  await click('Tokyo, change location');
  await page.click('.wx-places button');
  await until(() => /Edinburgh/.test(document.querySelector('.wx').innerText) && document.querySelector('.wx-temp'));

  // The place is kept, and a fresh forecast is not fetched again.
  const n = asked.length;
  await page.reload();
  await page.waitForSelector('.wx-temp');
  await wait(300);
  assert.equal(asked.length, n);

  // Offline it shows the last forecast; with none it says so.
  sky.down = true;
  await page.evaluate(() => { const f = JSON.parse(localStorage.weather); f.got -= 3 * 36e5; localStorage.weather = JSON.stringify(f); });
  await page.reload();
  await page.waitForSelector('.wx-temp');
  assert.match(await text('.wx-by'), /From 3 hours ago/);
  await page.evaluate(() => localStorage.removeItem('weather'));
  await page.reload();
  await until(() => /could not be fetched/.test(document.querySelector('.wx').innerText));
  sky.down = false;
  await click('Try again');
  await page.waitForSelector('.wx-temp');

  // Phone, and other skies.
  await page.setViewport({ width: 390, height: 1700, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  for (const [name, code, day] of [['rain-night', 63, 0], ['clear-night', 0, 0], ['sunny', 0, 1], ['snow', 73, 1]]) {
    Object.assign(sky, { code, day });
    await page.evaluate(() => localStorage.removeItem('weather'));
    await page.reload();
    await page.waitForSelector('.wx-temp');
    if (name === 'rain-night') { await shot('phone'); await fits(); }
    await shot(name, '.wx');
  }
  // The briefing filled in, in the light theme.
  await page.setViewport({ width: 1360, height: 2200 });
  for (const [id, label] of [['finance', /example/i], ['fitness', /example/i]]) {
    await page.evaluate(x => { location.hash = x; }, id);
    await wait(300);
    const h = await page.evaluateHandle(src => [...document.querySelectorAll('main button')].find(b => new RegExp(src, 'i').test(b.textContent) && !/remove/i.test(b.textContent)), label.source);
    assert(h.asElement(), `examples on ${id}`);
    await h.asElement().click();
    await wait(300);
  }
  await page.evaluate(() => { location.hash = 'home'; document.documentElement.dataset.theme = 'light'; });
  await wait(400);
  assert.match(await text('.brief'), /Bills .*£/);
  await shot('light', '.brief');
  await shot('light-weather', '.wx');
  await fits();
  assert(asked.every(u => !/day.shift|ring/i.test(u)), 'only the place is sent');
  assert.deepEqual(errors, []);
  console.log('briefing: all good');
} finally {
  await browser.close();
  await server.close();
}
